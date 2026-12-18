package service

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"ed-hotas/internal/edpaths"
	"ed-hotas/internal/settings"
	"ed-hotas/internal/testutil"
)

type clock struct{ t time.Time }

func (c *clock) now() time.Time { return c.t }

func newSvc(t *testing.T) (*Service, string, string, *clock, *[]string) {
	_, b := testutil.FakeOptions(t)
	backups := filepath.Join(t.TempDir(), "backups")
	t.Setenv(edpaths.EnvBindingsDir, b)
	t.Setenv(edpaths.EnvBackupDir, backups)
	t.Setenv(settings.EnvConfigDir, t.TempDir())
	c := &clock{time.Date(2026, 11, 11, 12, 0, 0, 0, time.Local)}
	revealed := &[]string{}
	s, err := New(Config{
		AppVersion: "test", Now: c.now,
		DetectBindingsDir: func() string { t.Fatal("detection must not run"); return "" },
		DefaultBackupDir:  func() string { return "" },
		GameRunning:       func() bool { return false },
		Reveal:            func(p string) error { *revealed = append(*revealed, p); return nil },
	})
	if err != nil {
		t.Fatal(err)
	}
	return s, b, backups, c, revealed
}

func TestStateAndList(t *testing.T) {
	s, b, k, _, _ := newSvc(t)
	st, err := s.State()
	if err != nil || st.Kind != "desktop" || st.BindingsDir != b || st.BackupDir != k || !st.Can.Backups {
		t.Fatalf("%+v %v", st, err)
	}
	l, err := s.List()
	if err != nil || l.Active != "Custom.4.2.binds" {
		t.Fatalf("%+v %v", l, err)
	}
}

func TestAutoBackupOnce(t *testing.T) {
	s, b, k, c, _ := newSvc(t)
	content, _ := s.Read("Custom.4.2.binds")
	if err := s.Write("Custom.4.2.binds", "broken"); err == nil {
		t.Fatal("malformed accepted")
	}
	if l, _ := s.ListBackups(); len(l) != 0 {
		t.Fatal("backup taken for a rejected write")
	}
	for i := 0; i < 3; i++ {
		if err := s.Write("Custom.4.2.binds", content); err != nil {
			t.Fatal(err)
		}
		c.t = c.t.Add(10 * time.Second)
	}
	if err := s.WriteButtonMap("231D0200", "<Root/>"); err != nil {
		t.Fatal(err)
	}
	l, _ := s.ListBackups()
	if len(l) != 1 || l[0].Reason != "auto-apply" {
		t.Fatalf("backups %+v", l)
	}
	// After the window a new one is taken.
	c.t = c.t.Add(2 * time.Minute)
	if err := s.Write("Custom.4.2.binds", content); err != nil {
		t.Fatal(err)
	}
	if l, _ := s.ListBackups(); len(l) != 2 {
		t.Fatalf("backups %d", len(l))
	}
	_ = b
	_ = k
}

func TestRestoreTakesBackup(t *testing.T) {
	s, b, _, c, _ := newSvc(t)
	info, err := s.CreateBackup("snap", "")
	if err != nil || info.Reason != "manual" {
		t.Fatal(err, info)
	}
	c.t = c.t.Add(time.Second)
	if err := s.Write("Custom.4.2.binds", "<Root/>"); err != nil {
		t.Fatal(err)
	}
	c.t = c.t.Add(time.Second)
	if err := s.RestoreBackup(info.ID); err != nil {
		t.Fatal(err)
	}
	got, _ := os.ReadFile(filepath.Join(b, "Custom.4.2.binds"))
	want, _ := os.ReadFile(filepath.Join(testutil.FixtureDir(t), "Custom.4.2.binds"))
	if string(got) != string(want) {
		t.Fatal("not restored")
	}
	l, _ := s.ListBackups()
	if len(l) != 3 || l[0].Reason != "auto-restore" {
		t.Fatalf("%+v", l)
	}
	if err := s.RestoreBackup("nope"); err == nil {
		t.Fatal("unknown id accepted")
	}
}

func TestOpenFolder(t *testing.T) {
	s, b, k, _, revealed := newSvc(t)
	for _, ok := range []string{b, filepath.Join(b, "DeviceButtonMaps"), k} {
		if err := s.OpenFolder(ok); err != nil {
			t.Errorf("%s: %v", ok, err)
		}
	}
	for _, bad := range []string{"", filepath.Dir(b), filepath.Join(b, "..", "Graphics"), os.TempDir()} {
		if err := s.OpenFolder(bad); !errors.Is(err, ErrPathNotAllowed) {
			t.Errorf("%q: %v", bad, err)
		}
	}
	if len(*revealed) != 3 {
		t.Fatalf("revealed %v", *revealed)
	}
}

func TestSettingsPersist(t *testing.T) {
	cfg := t.TempDir()
	t.Setenv(settings.EnvConfigDir, cfg)
	t.Setenv(edpaths.EnvBindingsDir, "")
	t.Setenv(edpaths.EnvBackupDir, "")
	_, b := testutil.FakeOptions(t)
	k := t.TempDir()
	mk := func() *Service {
		s, err := New(Config{DetectBindingsDir: func() string { return "" }, DefaultBackupDir: func() string { return "" }, GameRunning: func() bool { return false }})
		if err != nil {
			t.Fatal(err)
		}
		return s
	}
	s := mk()
	if s.BindingsDir() != "" {
		t.Fatal("expected no bindings dir")
	}
	if err := s.SetBindingsDir(b); err != nil {
		t.Fatal(err)
	}
	if err := s.SetBackupDir(k); err != nil {
		t.Fatal(err)
	}
	if err := s.SetBackupDir(filepath.Join(b, "DeviceButtonMaps")); err == nil {
		t.Fatal("backup dir inside Bindings accepted")
	}
	if _, err := os.Stat(filepath.Join(cfg, settings.FileName)); err != nil {
		t.Fatal("settings not written under EDHOTAS_CONFIG_DIR")
	}
	s2 := mk()
	if s2.BindingsDir() != b || s2.BackupDir() != k {
		t.Fatalf("%q %q", s2.BindingsDir(), s2.BackupDir())
	}
	// Env still wins over the saved setting.
	other := t.TempDir()
	t.Setenv(edpaths.EnvBindingsDir, other)
	if s2.BindingsDir() != other {
		t.Fatal("env override ignored")
	}
}

func TestAutoBackupAfterSwitchingBindingsFolder(t *testing.T) {
	s, _, _, c, _ := newSvc(t)
	content, _ := s.Read("Custom.4.2.binds")
	if err := s.Write("Custom.4.2.binds", content); err != nil {
		t.Fatal(err)
	}
	// Another Bindings folder, ten seconds later: its first change is backed up too.
	_, other := testutil.FakeOptions(t)
	t.Setenv(edpaths.EnvBindingsDir, other)
	c.t = c.t.Add(10 * time.Second)
	if err := s.Write("Custom.4.2.binds", content); err != nil {
		t.Fatal(err)
	}
	l, _ := s.ListBackups()
	if len(l) != 2 {
		t.Fatalf("want a backup of each Bindings folder, got %d", len(l))
	}
	// A second change to the same folder within the window is not.
	c.t = c.t.Add(10 * time.Second)
	if err := s.Write("Custom.4.2.binds", content); err != nil {
		t.Fatal(err)
	}
	if l, _ := s.ListBackups(); len(l) != 2 {
		t.Fatalf("backups %d", len(l))
	}
}

func TestChoosingAFolderSetByTheEnvironmentFails(t *testing.T) {
	s, _, _, _, _ := newSvc(t)
	if err := s.SetBindingsDir(t.TempDir()); !errors.Is(err, ErrDirFixed) || !strings.Contains(err.Error(), edpaths.EnvBindingsDir) {
		t.Fatalf("SetBindingsDir: %v", err)
	}
	if err := s.SetBackupDir(t.TempDir()); !errors.Is(err, ErrDirFixed) || !strings.Contains(err.Error(), edpaths.EnvBackupDir) {
		t.Fatalf("SetBackupDir: %v", err)
	}
	st, _ := s.State()
	if st.BindingsDirFixedBy != edpaths.EnvBindingsDir || st.BackupDirFixedBy != edpaths.EnvBackupDir {
		t.Fatalf("state %+v", st)
	}
	t.Setenv(edpaths.EnvBackupDir, "")
	if err := s.BackupDirFixed(); err != nil {
		t.Fatal(err)
	}
	if st, _ := s.State(); st.BackupDirFixedBy != "" {
		t.Fatalf("backup folder still reported fixed: %+v", st)
	}
}

func TestUnreadableSettingsAreSetAsideNotOverwritten(t *testing.T) {
	cfg := t.TempDir()
	t.Setenv(settings.EnvConfigDir, cfg)
	t.Setenv(edpaths.EnvBindingsDir, "")
	t.Setenv(edpaths.EnvBackupDir, "")
	bad := []byte(`{"bindingsDir": "D:\\Games\\Bind`)
	if err := os.WriteFile(filepath.Join(cfg, settings.FileName), bad, 0o644); err != nil {
		t.Fatal(err)
	}
	c := &clock{time.Date(2026, 11, 11, 12, 0, 0, 0, time.Local)}
	s, err := New(Config{Now: c.now, DetectBindingsDir: func() string { return "" }, DefaultBackupDir: func() string { return "" }, GameRunning: func() bool { return false }})
	if err != nil {
		t.Fatal(err)
	}
	if !errors.Is(s.LoadError(), settings.ErrCorrupt) {
		t.Fatalf("load error %v", s.LoadError())
	}
	k := t.TempDir()
	if err := s.SetBackupDir(k); err != nil {
		t.Fatal(err)
	}
	aside := filepath.Join(cfg, settings.FileName+".bad-20261111-120000")
	if got, err := os.ReadFile(aside); err != nil || string(got) != string(bad) {
		t.Fatalf("the unreadable file was not kept: %q %v", got, err)
	}
	if got, err := settings.Load(cfg); err != nil || got.BackupDir != k {
		t.Fatalf("new settings %+v %v", got, err)
	}
	// Only once: later saves just replace the (now valid) file.
	if err := s.SetBackupDir(t.TempDir()); err != nil {
		t.Fatal(err)
	}
	if m, _ := filepath.Glob(filepath.Join(cfg, settings.FileName+".bad-*")); len(m) != 1 {
		t.Fatalf("set aside %d times", len(m))
	}
}
