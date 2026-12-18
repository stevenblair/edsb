// Package settings persists the user's chosen folders as JSON in
// os.UserConfigDir()/ed-hotas/settings.json (or $EDHOTAS_CONFIG_DIR/settings.json).
package settings

import (
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"time"

	"ed-hotas/internal/fsutil"
)

// EnvConfigDir overrides the settings folder (tests, dev runs).
const EnvConfigDir = "EDHOTAS_CONFIG_DIR"

// FileName is the settings file inside the config dir.
const FileName = "settings.json"

// Settings is the persisted state.
type Settings struct {
	BindingsDir string `json:"bindingsDir,omitempty"`
	BackupDir   string `json:"backupDir,omitempty"`
}

// Dir returns the folder that holds settings.json.
func Dir() (string, error) {
	if d := os.Getenv(EnvConfigDir); d != "" {
		return filepath.Abs(d)
	}
	base, err := os.UserConfigDir()
	if err != nil {
		return "", err
	}
	return filepath.Join(base, "ed-hotas"), nil
}

// ErrCorrupt is returned (wrapped) by Load when settings.json is not valid JSON.
var ErrCorrupt = errors.New("the settings file is not valid")

// Load reads settings from dir. A missing file yields zero settings.
func Load(dir string) (Settings, error) {
	var s Settings
	data, err := os.ReadFile(filepath.Join(dir, FileName))
	if errors.Is(err, fs.ErrNotExist) {
		return s, nil
	}
	if err != nil {
		return s, err
	}
	if err := json.Unmarshal(data, &s); err != nil {
		return Settings{}, fmt.Errorf("%w: %v", ErrCorrupt, err)
	}
	return s, nil
}

// SetAside renames settings.json in dir to settings.json.bad-<time>, so that saving new settings
// does not destroy a file that could not be read (it may hold folders the user wants back). It
// returns the new path; a missing file is not an error and yields "".
func SetAside(dir string, now time.Time) (string, error) {
	src := filepath.Join(dir, FileName)
	if _, err := os.Lstat(src); errors.Is(err, fs.ErrNotExist) {
		return "", nil
	}
	base := src + ".bad-" + now.Format("20060102-150405")
	for i := 1; i < 1000; i++ {
		dst := base
		if i > 1 {
			dst = fmt.Sprintf("%s-%d", base, i)
		}
		if _, err := os.Lstat(dst); err == nil {
			continue
		} else if !errors.Is(err, fs.ErrNotExist) {
			return "", err
		}
		if err := os.Rename(src, dst); err != nil {
			return "", err
		}
		return dst, nil
	}
	return "", errors.New("cannot find a free name to set the old settings file aside")
}

// Save writes settings to dir atomically, creating dir if needed.
func Save(dir string, s Settings) error {
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return err
	}
	data, err := json.MarshalIndent(s, "", "  ")
	if err != nil {
		return err
	}
	return fsutil.AtomicWriteFile(filepath.Join(dir, FileName), append(data, '\n'), 0o644)
}
