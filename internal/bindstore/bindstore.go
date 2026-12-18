// Package bindstore reads and writes files in the game's Bindings folder. It knows file names
// and XML well-formedness only; all bindings semantics live in the TypeScript frontend.
package bindstore

import (
	"bufio"
	"bytes"
	"encoding/xml"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"

	"ed-hotas/internal/api"
	"ed-hotas/internal/fsutil"
)

// Errors the UI may want to recognise (messages are stable).
var (
	ErrNoDir      = errors.New("no Bindings folder is configured")
	ErrBadName    = errors.New("invalid file name")
	ErrNotFound   = errors.New("file not found")
	ErrBadContent = errors.New("content is not a well-formed XML document with a <Root> element")
)

// ButtonMapDir is the sub-folder holding <deviceId>.buttonMap files.
const ButtonMapDir = "DeviceButtonMaps"

// MaxContentBytes caps what Write accepts (real .binds files are ~60 KB).
const MaxContentBytes = 16 << 20

var (
	bindsNameRe   = regexp.MustCompile(`^[\w .()\-]+\.binds$`)
	bindsParseRe  = regexp.MustCompile(`^(.+)\.(\d+)\.(\d+)\.binds$`)
	deviceIDRe    = regexp.MustCompile(`^[A-Za-z0-9_\-]+$`)
	startPresetRe = regexp.MustCompile(`^StartPreset(?:\.(\d+))?\.start$`)
	reservedRe    = regexp.MustCompile(`(?i)^(con|prn|aux|nul|com[0-9]|lpt[0-9])$`)
)

func singleElement(s string) bool {
	return s != "" && s != "." && s != ".." && !strings.Contains(s, "..") &&
		!strings.ContainsAny(s, `/\:`+"\x00") && strings.TrimSpace(s) == s && len(s) <= 200
}

// ValidBindsName checks that name is a plain "<something>.binds" file name.
func ValidBindsName(name string) error {
	if !singleElement(name) || !bindsNameRe.MatchString(name) {
		return fmt.Errorf("%w: %q (expected a file name like Custom.4.2.binds)", ErrBadName, name)
	}
	stem := name[:strings.IndexByte(name, '.')]
	if stem == "" || reservedRe.MatchString(stem) {
		return fmt.Errorf("%w: %q", ErrBadName, name)
	}
	return nil
}

// ValidDeviceID checks a device id such as "231D0200".
func ValidDeviceID(id string) error {
	if !singleElement(id) || !deviceIDRe.MatchString(id) || reservedRe.MatchString(id) {
		return fmt.Errorf("%w: device id %q", ErrBadName, id)
	}
	return nil
}

// CheckRootXML verifies content is a single well-formed XML document whose root element is Root.
func CheckRootXML(content string) error {
	if len(content) > MaxContentBytes {
		return fmt.Errorf("%w: content is larger than %d bytes", ErrBadContent, MaxContentBytes)
	}
	body := strings.TrimPrefix(content, "\xEF\xBB\xBF")
	dec := xml.NewDecoder(strings.NewReader(body))
	dec.Strict = true
	depth, roots := 0, 0
	for {
		tok, err := dec.Token()
		if err == io.EOF {
			break
		}
		if err != nil {
			return fmt.Errorf("%w: %v", ErrBadContent, err)
		}
		switch t := tok.(type) {
		case xml.StartElement:
			if depth == 0 {
				roots++
				if roots > 1 {
					return fmt.Errorf("%w: more than one top-level element", ErrBadContent)
				}
				if t.Name.Local != "Root" || t.Name.Space != "" {
					return fmt.Errorf("%w: root element is <%s>", ErrBadContent, t.Name.Local)
				}
			}
			depth++
		case xml.EndElement:
			depth--
		case xml.CharData:
			if depth == 0 && len(bytes.TrimSpace(t)) > 0 {
				return fmt.Errorf("%w: text outside the root element", ErrBadContent)
			}
		}
	}
	if roots == 0 {
		return fmt.Errorf("%w: no root element", ErrBadContent)
	}
	if depth != 0 {
		return fmt.Errorf("%w: unclosed element", ErrBadContent)
	}
	return nil
}

// Store is a Bindings folder.
type Store struct{ Dir string }

func (s Store) dir() (string, error) {
	if s.Dir == "" {
		return "", ErrNoDir
	}
	fi, err := os.Stat(s.Dir)
	if err != nil {
		return "", fmt.Errorf("Bindings folder not accessible: %w", err)
	}
	if !fi.IsDir() {
		return "", fmt.Errorf("Bindings folder is not a directory: %s", s.Dir)
	}
	return s.Dir, nil
}

// List returns the .binds files, the StartPreset lines and the active file name.
// An unconfigured store yields an empty listing, not an error.
func (s Store) List() (api.BindsListing, error) {
	out := api.BindsListing{Dir: s.Dir, Files: []api.BindsFileInfo{}, StartPreset: []string{}}
	if s.Dir == "" {
		return out, nil
	}
	dir, err := s.dir()
	if err != nil {
		return out, err
	}
	entries, err := os.ReadDir(dir)
	if err != nil {
		return out, err
	}
	bestStart, bestStartN := "", -2
	for _, e := range entries {
		name := e.Name()
		if !e.Type().IsRegular() {
			continue
		}
		if m := startPresetRe.FindStringSubmatch(name); m != nil {
			n := -1
			if m[1] != "" {
				n, _ = strconv.Atoi(m[1])
			}
			if n > bestStartN {
				bestStart, bestStartN = name, n
			}
			continue
		}
		if ValidBindsName(name) != nil {
			continue
		}
		m := bindsParseRe.FindStringSubmatch(name)
		if m == nil {
			continue
		}
		major, err1 := strconv.Atoi(m[2])
		minor, err2 := strconv.Atoi(m[3])
		if err1 != nil || err2 != nil {
			continue
		}
		info, err := e.Info()
		if err != nil {
			continue
		}
		out.Files = append(out.Files, api.BindsFileInfo{
			Name: name, Preset: m[1], Major: major, Minor: minor,
			Modified: info.ModTime().Format(time.RFC3339), Size: info.Size(),
		})
	}
	sort.Slice(out.Files, func(i, j int) bool {
		a, b := out.Files[i], out.Files[j]
		if a.Preset != b.Preset {
			return strings.ToLower(a.Preset) < strings.ToLower(b.Preset)
		}
		if a.Major != b.Major {
			return a.Major > b.Major
		}
		return a.Minor > b.Minor
	})
	if bestStart != "" {
		if data, err := os.ReadFile(filepath.Join(dir, bestStart)); err == nil {
			out.StartPreset = parseStartPreset(data)
		}
	}
	out.Active = activeFile(out.Files, out.StartPreset)
	return out, nil
}

func parseStartPreset(data []byte) []string {
	lines := []string{}
	sc := bufio.NewScanner(bytes.NewReader(bytes.TrimPrefix(data, []byte("\xEF\xBB\xBF"))))
	for sc.Scan() {
		lines = append(lines, strings.TrimSpace(sc.Text()))
	}
	for len(lines) > 0 && lines[len(lines)-1] == "" {
		lines = lines[:len(lines)-1]
	}
	return lines
}

// activeFile picks the highest-version file for the ship preset (line 2 of a four-line
// StartPreset, else line 1). Files are already sorted newest version first per preset.
func activeFile(files []api.BindsFileInfo, start []string) string {
	if len(start) == 0 {
		return ""
	}
	preset := start[0]
	if len(start) == 4 {
		preset = start[1]
	}
	if preset == "" {
		return ""
	}
	for _, f := range files {
		if f.Preset == preset {
			return f.Name
		}
	}
	for _, f := range files {
		if strings.EqualFold(f.Preset, preset) {
			return f.Name
		}
	}
	return ""
}

func readRegular(path string) (string, error) {
	fi, err := os.Lstat(path)
	if err != nil {
		if errors.Is(err, fs.ErrNotExist) {
			return "", fmt.Errorf("%w: %s", ErrNotFound, filepath.Base(path))
		}
		return "", err
	}
	if !fi.Mode().IsRegular() {
		return "", fmt.Errorf("%s is not a regular file", filepath.Base(path))
	}
	data, err := os.ReadFile(path)
	if err != nil {
		return "", err
	}
	return string(data), nil
}

// Read returns a .binds file's content.
func (s Store) Read(name string) (string, error) {
	if err := ValidBindsName(name); err != nil {
		return "", err
	}
	dir, err := s.dir()
	if err != nil {
		return "", err
	}
	return readRegular(filepath.Join(dir, name))
}

// ValidateWrite checks a Write would be accepted, without touching the disk.
func (s Store) ValidateWrite(name, content string) error {
	if err := ValidBindsName(name); err != nil {
		return err
	}
	if _, err := s.dir(); err != nil {
		return err
	}
	return CheckRootXML(content)
}

// Write atomically replaces (or creates) a .binds file with exactly the given bytes.
func (s Store) Write(name, content string) error {
	if err := s.ValidateWrite(name, content); err != nil {
		return err
	}
	return fsutil.AtomicWriteFile(filepath.Join(s.Dir, name), []byte(content), 0o644)
}

// ReadButtonMap returns DeviceButtonMaps/<id>.buttonMap, or "" when absent.
func (s Store) ReadButtonMap(id string) (string, error) {
	if err := ValidDeviceID(id); err != nil {
		return "", err
	}
	dir, err := s.dir()
	if err != nil {
		return "", err
	}
	c, err := readRegular(filepath.Join(dir, ButtonMapDir, id+".buttonMap"))
	if errors.Is(err, ErrNotFound) {
		return "", nil
	}
	return c, err
}

// ValidateButtonMap checks a WriteButtonMap would be accepted.
func (s Store) ValidateButtonMap(id, content string) error {
	if err := ValidDeviceID(id); err != nil {
		return err
	}
	if _, err := s.dir(); err != nil {
		return err
	}
	return CheckRootXML(content)
}

// WriteButtonMap atomically writes DeviceButtonMaps/<id>.buttonMap, creating the folder.
func (s Store) WriteButtonMap(id, content string) error {
	if err := s.ValidateButtonMap(id, content); err != nil {
		return err
	}
	dir := filepath.Join(s.Dir, ButtonMapDir)
	if fi, err := os.Lstat(dir); err == nil && !fi.IsDir() {
		return fmt.Errorf("%s exists but is not a folder", ButtonMapDir)
	}
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return err
	}
	return fsutil.AtomicWriteFile(filepath.Join(dir, id+".buttonMap"), []byte(content), 0o644)
}
