// Package backup makes, lists and restores full-config backups. A backup is a new folder
// <root>/<id>/ holding Bindings/, optionally Options/ (the rest of the game's Options folder)
// and manifest.json. Existing backups are never overwritten, merged into or deleted.
package backup

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"time"

	"ed-hotas/internal/api"
	"ed-hotas/internal/fsutil"
)

// ManifestName is the manifest file inside each backup folder.
const ManifestName = "manifest.json"

// Reasons used by the app.
const (
	ReasonManual      = "manual"
	ReasonAutoApply   = "auto-apply"
	ReasonAutoRestore = "auto-restore"
)

var (
	ErrBadID    = errors.New("invalid backup id")
	ErrNotFound = errors.New("backup not found")

	idRe     = regexp.MustCompile(`^[A-Za-z0-9_\-]+$`)
	reasonRe = regexp.MustCompile(`^[a-z0-9\-]{1,32}$`)
	slugRe   = regexp.MustCompile(`[^a-z0-9]+`)
)

// FileEntry is one copied file in the manifest. Path is slash-separated and starts with
// "Bindings/" or "Options/".
type FileEntry struct {
	Path   string `json:"path"`
	Size   int64  `json:"size"`
	SHA256 string `json:"sha256"`
}

// Manifest is manifest.json.
type Manifest struct {
	ID            string      `json:"id"`
	Created       string      `json:"created"`
	Label         string      `json:"label"`
	Reason        string      `json:"reason"`
	Source        string      `json:"source"`
	OptionsSource string      `json:"optionsSource,omitempty"`
	AppVersion    string      `json:"appVersion"`
	FileCount     int         `json:"fileCount"`
	Bytes         int64       `json:"bytes"`
	Files         []FileEntry `json:"files"`
}

// Options for Create.
type Options struct {
	Label      string
	Reason     string // defaults to "manual"
	AppVersion string
	Now        time.Time // defaults to time.Now()
}

// Slug turns a label into the folder-name suffix: lower-case [a-z0-9-], at most 48 chars.
func Slug(label string) string {
	s := strings.Trim(slugRe.ReplaceAllString(strings.ToLower(label), "-"), "-")
	if len(s) > 48 {
		s = strings.TrimRight(s[:48], "-")
	}
	return s
}

// ValidID checks a backup id is a plain folder name.
func ValidID(id string) error {
	if id == "" || len(id) > 128 || !idRe.MatchString(id) {
		return fmt.Errorf("%w: %q", ErrBadID, id)
	}
	return nil
}

// optionsParent returns the parent Options folder of bindingsDir, or "".
func optionsParent(bindingsDir string) string {
	parent := filepath.Dir(bindingsDir)
	if parent != bindingsDir && strings.EqualFold(filepath.Base(parent), "Options") {
		return parent
	}
	return ""
}

// CheckRoot rejects a backup root that lies inside the config being backed up.
func CheckRoot(bindingsDir, root string) error {
	if bindingsDir == "" || root == "" {
		return nil
	}
	b, err1 := filepath.Abs(bindingsDir)
	r, err2 := filepath.Abs(root)
	if err1 != nil || err2 != nil {
		return nil
	}
	if fsutil.Within(b, r) {
		return errors.New("the backup folder must not be inside the Bindings folder")
	}
	if p := optionsParent(b); p != "" && fsutil.Within(p, r) {
		return errors.New("the backup folder must not be inside the game's Options folder")
	}
	if fsutil.Within(r, b) {
		return errors.New("the backup folder must not contain the Bindings folder")
	}
	return nil
}

// Create copies the full config into a new backup folder under root.
func Create(bindingsDir, root string, o Options) (info api.BackupInfo, err error) {
	if bindingsDir == "" {
		return info, errors.New("no Bindings folder is configured")
	}
	if root == "" {
		return info, errors.New("no backup folder is configured")
	}
	if bindingsDir, err = filepath.Abs(bindingsDir); err != nil {
		return info, err
	}
	if root, err = filepath.Abs(root); err != nil {
		return info, err
	}
	if fi, e := os.Stat(bindingsDir); e != nil || !fi.IsDir() {
		return info, fmt.Errorf("Bindings folder not accessible: %s", bindingsDir)
	}
	if err = CheckRoot(bindingsDir, root); err != nil {
		return info, err
	}
	if o.Reason == "" {
		o.Reason = ReasonManual
	}
	if !reasonRe.MatchString(o.Reason) {
		return info, fmt.Errorf("invalid backup reason %q", o.Reason)
	}
	if o.Now.IsZero() {
		o.Now = time.Now()
	}
	if err = os.MkdirAll(root, 0o755); err != nil {
		return info, fmt.Errorf("cannot create backup folder: %w", err)
	}

	base := o.Now.Format("2006-01-02_150405")
	if s := Slug(o.Label); s != "" {
		base += "_" + s
	}
	id, folder := "", ""
	for i := 1; i < 10000; i++ {
		cand := base
		if i > 1 {
			cand = fmt.Sprintf("%s_%d", base, i)
		}
		p := filepath.Join(root, cand)
		if e := os.Mkdir(p, 0o755); e == nil {
			id, folder = cand, p
			break
		} else if !errors.Is(e, fs.ErrExist) {
			return info, fmt.Errorf("cannot create backup folder: %w", e)
		}
	}
	if folder == "" {
		return info, errors.New("cannot find a free backup folder name")
	}
	ok := false
	defer func() {
		if !ok {
			_ = os.RemoveAll(folder) // only the folder this call created
		}
	}()

	m := Manifest{
		ID: id, Created: o.Now.Format(time.RFC3339), Label: o.Label, Reason: o.Reason,
		Source: bindingsDir, AppVersion: o.AppVersion, Files: []FileEntry{},
	}
	if m.Files, err = copyTree(bindingsDir, filepath.Join(folder, "Bindings"), "Bindings", "", m.Files); err != nil {
		return info, fmt.Errorf("backup failed: %w", err)
	}
	if p := optionsParent(bindingsDir); p != "" {
		m.OptionsSource = p
		if m.Files, err = copyTree(p, filepath.Join(folder, "Options"), "Options", bindingsDir, m.Files); err != nil {
			return info, fmt.Errorf("backup failed: %w", err)
		}
	}
	for _, f := range m.Files {
		m.FileCount++
		m.Bytes += f.Size
	}
	if err = verify(folder, m.Files); err != nil {
		return info, fmt.Errorf("backup verification failed: %w", err)
	}
	data, err := json.MarshalIndent(m, "", "  ")
	if err != nil {
		return info, err
	}
	if err = writeNew(filepath.Join(folder, ManifestName), data); err != nil {
		return info, fmt.Errorf("cannot write backup manifest: %w", err)
	}
	ok = true
	return toInfo(m, folder), nil
}

func writeNew(path string, data []byte) error {
	f, err := os.OpenFile(path, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o644)
	if err != nil {
		return err
	}
	_, err = f.Write(data)
	if err == nil {
		err = f.Sync()
	}
	if cerr := f.Close(); err == nil {
		err = cerr
	}
	return err
}

// copyTree copies regular files under src into dst (which must not exist yet), skipping the
// directory skip (if non-empty), symlinks and our own temp files.
func copyTree(src, dst, prefix, skip string, files []FileEntry) ([]FileEntry, error) {
	err := filepath.WalkDir(src, func(p string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if skip != "" && d.IsDir() && fsutil.Within(skip, p) {
			return filepath.SkipDir
		}
		rel, err := filepath.Rel(src, p)
		if err != nil {
			return err
		}
		target := filepath.Join(dst, rel)
		switch {
		case d.IsDir():
			return os.MkdirAll(target, 0o755)
		case !d.Type().IsRegular() || fsutil.IsTempName(d.Name()):
			return nil
		}
		n, sum, err := fsutil.CopyFileExclusive(p, target)
		if err != nil {
			return fmt.Errorf("copy %s: %w", rel, err)
		}
		files = append(files, FileEntry{Path: prefix + "/" + filepath.ToSlash(rel), Size: n, SHA256: sum})
		return nil
	})
	return files, err
}

func verify(folder string, files []FileEntry) error {
	for _, f := range files {
		p := filepath.Join(folder, filepath.FromSlash(f.Path))
		fi, err := os.Stat(p)
		if err != nil {
			return err
		}
		if fi.Size() != f.Size {
			return fmt.Errorf("%s: size %d, expected %d", f.Path, fi.Size(), f.Size)
		}
		if strings.HasSuffix(strings.ToLower(f.Path), ".binds") {
			if _, sum, err := fsutil.HashFile(p); err != nil {
				return err
			} else if sum != f.SHA256 {
				return fmt.Errorf("%s: checksum mismatch", f.Path)
			}
		}
	}
	return nil
}

func toInfo(m Manifest, folder string) api.BackupInfo {
	return api.BackupInfo{
		ID: m.ID, Created: m.Created, Label: m.Label, Reason: m.Reason,
		FileCount: m.FileCount, Bytes: m.Bytes, Path: folder,
	}
}

func readManifest(folder string) (Manifest, error) {
	var m Manifest
	data, err := os.ReadFile(filepath.Join(folder, ManifestName))
	if err != nil {
		return m, err
	}
	err = json.Unmarshal(data, &m)
	return m, err
}

// List returns the backups under root, newest first. Folders without a readable manifest are
// skipped. A missing root yields an empty list.
func List(root string) ([]api.BackupInfo, error) {
	out := []api.BackupInfo{}
	if root == "" {
		return out, nil
	}
	root, err := filepath.Abs(root)
	if err != nil {
		return out, err
	}
	entries, err := os.ReadDir(root)
	if errors.Is(err, fs.ErrNotExist) {
		return out, nil
	}
	if err != nil {
		return out, err
	}
	type item struct {
		info api.BackupInfo
		t    time.Time
	}
	items := []item{}
	for _, e := range entries {
		if !e.IsDir() || ValidID(e.Name()) != nil {
			continue
		}
		folder := filepath.Join(root, e.Name())
		m, err := readManifest(folder)
		if err != nil {
			continue
		}
		m.ID = e.Name() // the folder name is authoritative
		t, _ := time.Parse(time.RFC3339, m.Created)
		items = append(items, item{toInfo(m, folder), t})
	}
	sort.SliceStable(items, func(i, j int) bool {
		if !items[i].t.Equal(items[j].t) {
			return items[i].t.After(items[j].t)
		}
		return items[i].info.ID > items[j].info.ID
	})
	for _, it := range items {
		out = append(out, it.info)
	}
	return out, nil
}

// writeFile replaces one file during a restore; tests swap it to fail part-way.
var writeFile = fsutil.AtomicWriteFile

// ErrNoManifest means a backup folder has no manifest.json. Such a folder was not made by this
// app (or its making was cut short), so what it holds cannot be checked, and it is not restored.
var ErrNoManifest = errors.New("backup has no manifest")

// restoreFile is one Bindings file of a backup, read and checked against the manifest.
type restoreFile struct {
	rel  string // slash-separated, relative to Bindings/
	data []byte
}

// bindingsFiles reads the Bindings files the manifest of backup <root>/<id> lists, checking each
// against its size and sha256. Only listed files are returned: anything else in the backup's
// Bindings folder was not put there by the backup and is ignored.
func bindingsFiles(root, id string) ([]restoreFile, error) {
	folder := filepath.Join(root, id)
	m, err := readManifest(folder)
	if errors.Is(err, fs.ErrNotExist) {
		return nil, fmt.Errorf("%w: %s", ErrNoManifest, id)
	}
	if err != nil {
		return nil, fmt.Errorf("backup %s has an unreadable manifest: %w", id, err)
	}
	var out []restoreFile
	for _, f := range m.Files {
		rel, ok := strings.CutPrefix(f.Path, "Bindings/")
		if !ok {
			continue
		}
		if !validRel(rel) {
			return nil, fmt.Errorf("backup %s has an invalid manifest entry %q", id, f.Path)
		}
		data, err := os.ReadFile(filepath.Join(folder, "Bindings", filepath.FromSlash(rel)))
		if err != nil {
			return nil, fmt.Errorf("backup %s is incomplete: %w", id, err)
		}
		sum := sha256.Sum256(data)
		if int64(len(data)) != f.Size || hex.EncodeToString(sum[:]) != f.SHA256 {
			return nil, fmt.Errorf("backup %s is damaged: %s does not match its manifest", id, f.Path)
		}
		out = append(out, restoreFile{rel: rel, data: data})
	}
	return out, nil
}

// validRel accepts a plain relative slash path that stays inside its folder.
func validRel(rel string) bool {
	if rel == "" || strings.Contains(rel, `\`) || strings.HasPrefix(rel, "/") || strings.Contains(rel, ":") {
		return false
	}
	for _, part := range strings.Split(rel, "/") {
		if part == "" || part == "." || part == ".." {
			return false
		}
	}
	return true
}

// Restore copies the Bindings files listed in the manifest of <root>/<id> back over bindingsDir,
// file by file (each atomic). Files absent from the backup are left alone; Options/ is not
// restored. A backup without a manifest is refused (ErrNoManifest).
//
// Every file is checked against the manifest, and every target for being writable (not
// read-only, not held open by the game), before anything is written. If a write still fails
// part-way, the files already restored are put back as they were; the error says which files,
// if any, could not be put back.
func Restore(root, id, bindingsDir string) error {
	if err := ValidID(id); err != nil {
		return err
	}
	if bindingsDir == "" {
		return errors.New("no Bindings folder is configured")
	}
	if fi, err := os.Stat(bindingsDir); err != nil || !fi.IsDir() {
		return fmt.Errorf("Bindings folder not accessible: %s", bindingsDir)
	}
	folder := filepath.Join(root, id)
	if fi, err := os.Lstat(filepath.Join(folder, "Bindings")); err != nil || !fi.IsDir() {
		return fmt.Errorf("%w: %s (no Bindings folder in it)", ErrNotFound, id)
	}
	files, err := bindingsFiles(root, id)
	if err != nil {
		return err
	}
	targets := make([]string, len(files))
	var blocked []error
	for i, f := range files {
		targets[i] = filepath.Join(bindingsDir, filepath.FromSlash(f.rel))
		if !fsutil.Within(bindingsDir, targets[i]) {
			return fmt.Errorf("backup %s has an invalid manifest entry %q", id, f.rel)
		}
		if err := fsutil.CheckWritable(targets[i]); err != nil {
			blocked = append(blocked, err)
		}
	}
	if len(blocked) > 0 {
		return fmt.Errorf("nothing was restored: %w", errors.Join(blocked...))
	}

	type before struct {
		data    []byte
		existed bool
	}
	var done []int
	prev := make([]before, len(files))
	for i, f := range files {
		err := func() error {
			data, err := os.ReadFile(targets[i])
			switch {
			case err == nil:
				prev[i] = before{data, true}
			case !errors.Is(err, fs.ErrNotExist):
				return err
			}
			if err := os.MkdirAll(filepath.Dir(targets[i]), 0o755); err != nil {
				return err
			}
			return writeFile(targets[i], f.data, 0o644)
		}()
		if err == nil {
			done = append(done, i)
			continue
		}
		// Put back what was already restored, newest first.
		var kept []string
		for k := len(done) - 1; k >= 0; k-- {
			j := done[k]
			var perr error
			if prev[j].existed {
				perr = writeFile(targets[j], prev[j].data, 0o644)
			} else {
				perr = os.Remove(targets[j])
			}
			if perr != nil {
				kept = append(kept, files[j].rel)
			}
		}
		stopped := fmt.Errorf("restoring backup %s stopped at %s: %w", id, f.rel, err)
		if len(kept) == 0 {
			return fmt.Errorf("%w; the Bindings folder is as it was before the restore", stopped)
		}
		sort.Strings(kept)
		return fmt.Errorf("%w; these files hold the backup's version and could not be put back: %s "+
			"(the backup taken just before the restore holds their previous version)", stopped, strings.Join(kept, ", "))
	}
	return nil
}

// Verify checks the Bindings files a backup's manifest lists (size and sha256). A backup
// without a manifest fails (ErrNoManifest): it cannot be checked, so it is not restored.
func Verify(root, id string) error {
	_, err := bindingsFiles(root, id)
	return err
}
