// Package testutil builds temp copies of testdata/Bindings for tests. Never used at runtime.
package testutil

import (
	"io/fs"
	"os"
	"path/filepath"
	"runtime"
	"testing"
)

// FixtureDir is the absolute path of testdata/Bindings (read-only!).
func FixtureDir(t testing.TB) string {
	_, file, _, _ := runtime.Caller(0)
	return filepath.Join(filepath.Dir(file), "..", "..", "testdata", "Bindings")
}

// CopyDir copies src into dst recursively.
func CopyDir(t testing.TB, src, dst string) {
	t.Helper()
	err := filepath.WalkDir(src, func(p string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		rel, _ := filepath.Rel(src, p)
		target := filepath.Join(dst, rel)
		if d.IsDir() {
			return os.MkdirAll(target, 0o755)
		}
		data, err := os.ReadFile(p)
		if err != nil {
			return err
		}
		return os.WriteFile(target, data, 0o644)
	})
	if err != nil {
		t.Fatal(err)
	}
}

// FakeOptions creates <tmp>/Options/{Bindings (fixture copy), Graphics/Settings.xml,
// Player/Player.log} and returns (optionsDir, bindingsDir).
func FakeOptions(t testing.TB) (string, string) {
	t.Helper()
	opt := filepath.Join(t.TempDir(), "Options")
	b := filepath.Join(opt, "Bindings")
	CopyDir(t, FixtureDir(t), b)
	for name, body := range map[string]string{
		filepath.Join("Graphics", "Settings.xml"): "<GraphicsConfig/>",
		filepath.Join("Player", "Player.log"):     "hello",
	} {
		p := filepath.Join(opt, name)
		if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(p, []byte(body), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	return opt, b
}
