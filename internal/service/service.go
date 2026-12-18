// Package service is the whole desktop backend minus Wails: folder resolution, settings,
// guarded reads/writes with automatic backups, backups and folder reveal. main.App is a thin
// facade over it so all of this is unit-testable.
package service

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"runtime"
	"sync"
	"time"

	"ed-hotas/internal/api"
	"ed-hotas/internal/backup"
	"ed-hotas/internal/bindstore"
	"ed-hotas/internal/edpaths"
	"ed-hotas/internal/fsutil"
	"ed-hotas/internal/osopen"
	"ed-hotas/internal/proc"
	"ed-hotas/internal/settings"
)

// AutoBackupWindow: an automatic backup for the same reason, of the same Bindings folder into
// the same backup folder, is not repeated within this window.
const AutoBackupWindow = 60 * time.Second

// ErrPathNotAllowed is returned by OpenFolder for paths outside the bindings/backup folders.
var ErrPathNotAllowed = errors.New("path is outside the Bindings and backup folders")

// ErrDirFixed is returned (wrapped) when a folder is chosen while an environment variable sets
// it: the choice would be saved but have no effect.
var ErrDirFixed = errors.New("folder is set by an environment variable")

// Config injects dependencies; zero fields get the real implementations.
type Config struct {
	ConfigDir         string // "" → settings.Dir()
	AppVersion        string
	Now               func() time.Time
	DetectBindingsDir func() string
	DefaultBackupDir  func() string
	GameRunning       func() bool
	Reveal            func(path string) error
	GOOS              string
}

// Service is safe for concurrent use.
type Service struct {
	mu       sync.Mutex
	cfg      Config
	settings settings.Settings
	lastAuto map[autoKey]time.Time
	loadErr  error
	// badSettings: settings.json could not be read at start-up; it is set aside before new
	// settings are written over it.
	badSettings bool
}

// autoKey says what an automatic backup covered.
type autoKey struct{ reason, bindings, backups string }

// New creates a Service and loads settings. A corrupt settings file is ignored (and
// reported by LoadError) rather than preventing start-up.
func New(cfg Config) (*Service, error) {
	if cfg.ConfigDir == "" {
		d, err := settings.Dir()
		if err != nil {
			return nil, fmt.Errorf("cannot locate the settings folder: %w", err)
		}
		cfg.ConfigDir = d
	}
	if cfg.Now == nil {
		cfg.Now = time.Now
	}
	if cfg.DetectBindingsDir == nil {
		cfg.DetectBindingsDir = edpaths.DetectBindingsDir
	}
	if cfg.DefaultBackupDir == nil {
		cfg.DefaultBackupDir = edpaths.DefaultBackupDir
	}
	if cfg.GameRunning == nil {
		cfg.GameRunning = proc.GameRunning
	}
	if cfg.Reveal == nil {
		cfg.Reveal = osopen.Reveal
	}
	if cfg.GOOS == "" {
		cfg.GOOS = runtime.GOOS
	}
	s := &Service{cfg: cfg, lastAuto: map[autoKey]time.Time{}}
	s.settings, s.loadErr = settings.Load(cfg.ConfigDir)
	s.badSettings = s.loadErr != nil
	return s, nil
}

// saveSettings writes next as the settings file, first setting aside a file that could not be
// read at start-up. The caller holds s.mu.
func (s *Service) saveSettings(next settings.Settings) error {
	if s.badSettings {
		if _, err := settings.SetAside(s.cfg.ConfigDir, s.cfg.Now()); err != nil {
			return fmt.Errorf("cannot set aside the unreadable settings file: %w", err)
		}
		s.badSettings = false
	}
	if err := settings.Save(s.cfg.ConfigDir, next); err != nil {
		return fmt.Errorf("cannot save settings: %w", err)
	}
	s.settings = next
	return nil
}

// BindingsDirFixed returns an error (ErrDirFixed) while EDHOTAS_BINDINGS_DIR sets the Bindings
// folder, nil when it can be chosen.
func (s *Service) BindingsDirFixed() error {
	return dirFixed(edpaths.EnvBindingsDir, "Bindings")
}

// BackupDirFixed returns an error (ErrDirFixed) while EDHOTAS_BACKUP_DIR sets the backup
// folder, nil when it can be chosen.
func (s *Service) BackupDirFixed() error {
	return dirFixed(edpaths.EnvBackupDir, "backup")
}

func dirFixed(env, what string) error {
	if os.Getenv(env) == "" {
		return nil
	}
	return fmt.Errorf("%w: the %s folder is set by %s; unset it to choose a folder", ErrDirFixed, what, env)
}

func fixedBy(env string) string {
	if os.Getenv(env) == "" {
		return ""
	}
	return env
}

// LoadError is the error (if any) from reading settings.json at start-up.
func (s *Service) LoadError() error { return s.loadErr }

func abs(p string) string {
	if p == "" {
		return ""
	}
	if a, err := filepath.Abs(p); err == nil {
		return a
	}
	return p
}

// BindingsDir resolves: EDHOTAS_BINDINGS_DIR, saved setting, auto-detect, "".
func (s *Service) BindingsDir() string {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.bindingsDir()
}

func (s *Service) bindingsDir() string {
	if d := os.Getenv(edpaths.EnvBindingsDir); d != "" {
		return abs(d)
	}
	if s.settings.BindingsDir != "" {
		return abs(s.settings.BindingsDir)
	}
	return abs(s.cfg.DetectBindingsDir())
}

// BackupDir resolves: EDHOTAS_BACKUP_DIR, saved setting, <Documents>/Elite Dangerous HOTAS Backups.
func (s *Service) BackupDir() string {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.backupDir()
}

func (s *Service) backupDir() string {
	if d := os.Getenv(edpaths.EnvBackupDir); d != "" {
		return abs(d)
	}
	if s.settings.BackupDir != "" {
		return abs(s.settings.BackupDir)
	}
	return abs(s.cfg.DefaultBackupDir())
}

// State reports folders, game status and capabilities.
func (s *Service) State() (api.BackendState, error) {
	s.mu.Lock()
	b, k := s.bindingsDir(), s.backupDir()
	s.mu.Unlock()
	return api.BackendState{
		Kind:        "desktop",
		Platform:    s.cfg.GOOS,
		BindingsDir: b,
		BackupDir:   k,
		GameRunning: s.cfg.GameRunning(),
		Can: api.Capabilities{
			ApplyInPlace: true, Backups: true, Restore: true, ButtonMaps: true,
			DetectGame: s.cfg.GOOS != "darwin" && proc.Supported,
			ChooseDirs: true, OpenFolder: true,
		},
		BindingsDirFixedBy: fixedBy(edpaths.EnvBindingsDir),
		BackupDirFixedBy:   fixedBy(edpaths.EnvBackupDir),
	}, nil
}

func checkDir(p string) (string, error) {
	p = abs(p)
	fi, err := os.Stat(p)
	if err != nil {
		return "", fmt.Errorf("folder not accessible: %w", err)
	}
	if !fi.IsDir() {
		return "", fmt.Errorf("not a folder: %s", p)
	}
	return p, nil
}

// SetBindingsDir saves a chosen Bindings folder. It fails (ErrDirFixed) while
// EDHOTAS_BINDINGS_DIR is set, as that would still take precedence.
func (s *Service) SetBindingsDir(dir string) error {
	if err := s.BindingsDirFixed(); err != nil {
		return err
	}
	dir, err := checkDir(dir)
	if err != nil {
		return err
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := backup.CheckRoot(dir, s.backupDir()); err != nil {
		return err
	}
	next := s.settings
	next.BindingsDir = dir
	return s.saveSettings(next)
}

// SetBackupDir saves a chosen backup folder. It fails (ErrDirFixed) while EDHOTAS_BACKUP_DIR is
// set, as that would still take precedence.
func (s *Service) SetBackupDir(dir string) error {
	if err := s.BackupDirFixed(); err != nil {
		return err
	}
	dir, err := checkDir(dir)
	if err != nil {
		return err
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := backup.CheckRoot(s.bindingsDir(), dir); err != nil {
		return err
	}
	next := s.settings
	next.BackupDir = dir
	return s.saveSettings(next)
}

func (s *Service) store() bindstore.Store { return bindstore.Store{Dir: s.bindingsDir()} }

// List lists the Bindings folder.
func (s *Service) List() (api.BindsListing, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.store().List()
}

// Read reads a .binds file.
func (s *Service) Read(name string) (string, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.store().Read(name)
}

// Write validates, takes an automatic backup if due, then atomically writes a .binds file.
func (s *Service) Write(name, content string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	st := s.store()
	if err := st.ValidateWrite(name, content); err != nil {
		return err
	}
	if err := s.autoBackup(backup.ReasonAutoApply, "before-apply"); err != nil {
		return err
	}
	return st.Write(name, content)
}

// ReadButtonMap reads DeviceButtonMaps/<id>.buttonMap ("" when absent).
func (s *Service) ReadButtonMap(id string) (string, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.store().ReadButtonMap(id)
}

// WriteButtonMap validates, takes an automatic backup if due, then writes the button map.
func (s *Service) WriteButtonMap(id, content string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	st := s.store()
	if err := st.ValidateButtonMap(id, content); err != nil {
		return err
	}
	if err := s.autoBackup(backup.ReasonAutoApply, "before-apply"); err != nil {
		return err
	}
	return st.WriteButtonMap(id, content)
}

// autoBackup takes a backup unless one for the same reason, of the same Bindings folder into the
// same backup folder, was taken within AutoBackupWindow. (After switching to another Bindings
// folder its first change is backed up even inside the window.) The caller holds s.mu.
func (s *Service) autoBackup(reason, label string) error {
	now := s.cfg.Now()
	key := autoKey{reason, s.bindingsDir(), s.backupDir()}
	if t, ok := s.lastAuto[key]; ok && now.Sub(t) < AutoBackupWindow && now.Sub(t) >= 0 {
		return nil
	}
	if _, err := s.createBackup(label, reason, now); err != nil {
		return fmt.Errorf("automatic backup failed, nothing was changed: %w", err)
	}
	s.lastAuto[key] = now
	return nil
}

func (s *Service) createBackup(label, reason string, now time.Time) (api.BackupInfo, error) {
	return backup.Create(s.bindingsDir(), s.backupDir(), backup.Options{
		Label: label, Reason: reason, AppVersion: s.cfg.AppVersion, Now: now,
	})
}

// CreateBackup makes a new backup (reason "" → "manual").
func (s *Service) CreateBackup(label, reason string) (api.BackupInfo, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.createBackup(label, reason, s.cfg.Now())
}

// ListBackups lists backups newest first.
func (s *Service) ListBackups() ([]api.BackupInfo, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	return backup.List(s.backupDir())
}

// RestoreBackup verifies the backup, backs up the current state, then restores Bindings.
func (s *Service) RestoreBackup(id string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := backup.ValidID(id); err != nil {
		return err
	}
	root := s.backupDir()
	if fi, err := os.Stat(filepath.Join(root, id, "Bindings")); err != nil || !fi.IsDir() {
		return fmt.Errorf("%w: %s", backup.ErrNotFound, id)
	}
	if err := backup.Verify(root, id); err != nil {
		return err
	}
	if _, err := s.createBackup("before-restore", backup.ReasonAutoRestore, s.cfg.Now()); err != nil {
		return fmt.Errorf("automatic backup failed, nothing was restored: %w", err)
	}
	return backup.Restore(root, id, s.bindingsDir())
}

// OpenFolder reveals path in the file manager; only the Bindings folder, the backup folder or
// paths inside them are allowed.
func (s *Service) OpenFolder(path string) error {
	if path == "" {
		return fmt.Errorf("%w: empty path", ErrPathNotAllowed)
	}
	p := abs(path)
	s.mu.Lock()
	b, k := s.bindingsDir(), s.backupDir()
	s.mu.Unlock()
	if !(b != "" && fsutil.Within(b, p)) && !(k != "" && fsutil.Within(k, p)) {
		return fmt.Errorf("%w: %s", ErrPathNotAllowed, path)
	}
	if real, err := filepath.EvalSymlinks(p); err == nil {
		rb, _ := filepath.EvalSymlinks(b)
		rk, _ := filepath.EvalSymlinks(k)
		if !(rb != "" && fsutil.Within(rb, real)) && !(rk != "" && fsutil.Within(rk, real)) {
			return fmt.Errorf("%w: %s", ErrPathNotAllowed, path)
		}
	}
	if p == k {
		if err := os.MkdirAll(k, 0o755); err != nil {
			return err
		}
	}
	return s.cfg.Reveal(p)
}
