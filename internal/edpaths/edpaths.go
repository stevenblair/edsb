// Package edpaths locates the Elite Dangerous Bindings folder and the default backup folder.
// It only looks; it never writes.
package edpaths

import (
	"os"
	"path/filepath"
	"regexp"
	"runtime"
	"strings"
)

// Environment overrides (always checked first by callers).
const (
	EnvBindingsDir = "EDHOTAS_BINDINGS_DIR"
	EnvBackupDir   = "EDHOTAS_BACKUP_DIR"
)

// BackupFolderName is the default backup folder inside Documents.
const BackupFolderName = "Elite Dangerous HOTAS Backups"

// Steam app id of Elite Dangerous.
const edAppID = "359320"

var frontierTail = filepath.Join("Frontier Developments", "Elite Dangerous", "Options", "Bindings")

var vdfPathRe = regexp.MustCompile(`"path"\s+"((?:[^"\\]|\\.)*)"`)

// Candidates lists possible Bindings folders for goos, most likely first. localAppData is only
// used on Windows; readFile reads Steam's libraryfolders.vdf (may be nil).
func Candidates(goos, home, localAppData string, readFile func(string) ([]byte, error)) []string {
	switch goos {
	case "windows":
		if localAppData == "" && home != "" {
			localAppData = filepath.Join(home, "AppData", "Local")
		}
		if localAppData == "" {
			return nil
		}
		return []string{filepath.Join(localAppData, frontierTail)}
	case "darwin":
		if home == "" {
			return nil
		}
		return []string{filepath.Join(home, "Library", "Application Support", frontierTail)}
	default:
		if home == "" {
			return nil
		}
		roots := []string{
			filepath.Join(home, ".steam", "steam"),
			filepath.Join(home, ".steam", "root"),
			filepath.Join(home, ".local", "share", "Steam"),
			filepath.Join(home, ".var", "app", "com.valvesoftware.Steam", ".local", "share", "Steam"),
			filepath.Join(home, ".var", "app", "com.valvesoftware.Steam", "data", "Steam"),
		}
		libs := []string{}
		seen := map[string]bool{}
		add := func(p string) {
			p = filepath.Clean(p)
			if !seen[p] {
				seen[p] = true
				libs = append(libs, p)
			}
		}
		for _, r := range roots {
			add(r)
		}
		if readFile != nil {
			for _, r := range roots {
				data, err := readFile(filepath.Join(r, "steamapps", "libraryfolders.vdf"))
				if err != nil {
					continue
				}
				for _, m := range vdfPathRe.FindAllStringSubmatch(string(data), -1) {
					add(strings.ReplaceAll(m[1], `\\`, `\`))
				}
			}
		}
		out := make([]string, 0, len(libs))
		for _, lib := range libs {
			out = append(out, filepath.Join(lib, "steamapps", "compatdata", edAppID, "pfx", "drive_c",
				"users", "steamuser", "AppData", "Local", frontierTail))
		}
		return out
	}
}

// DetectBindingsDir returns the first existing candidate Bindings folder, or "".
// It does not consult EDHOTAS_BINDINGS_DIR; callers do that first.
func DetectBindingsDir() string {
	home, _ := os.UserHomeDir()
	for _, c := range Candidates(runtime.GOOS, home, localAppData(), os.ReadFile) {
		if fi, err := os.Stat(c); err == nil && fi.IsDir() {
			return c
		}
	}
	return ""
}

// DocumentsDir returns the user's Documents folder (not necessarily existing).
func DocumentsDir() string {
	if d := documentsDir(); d != "" {
		return d
	}
	home, _ := os.UserHomeDir()
	if home == "" {
		return ""
	}
	return filepath.Join(home, "Documents")
}

// DefaultBackupDir is <Documents>/Elite Dangerous HOTAS Backups.
func DefaultBackupDir() string {
	d := DocumentsDir()
	if d == "" {
		return ""
	}
	return filepath.Join(d, BackupFolderName)
}
