package fsutil

import (
	"errors"
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestReadOnlyFileIsNotReportedAsInUse(t *testing.T) {
	dir := t.TempDir()
	p := filepath.Join(dir, "Custom.4.2.binds")
	if err := os.WriteFile(p, []byte("old"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := CheckWritable(p); err != nil {
		t.Fatalf("writable file: %v", err)
	}
	if err := CheckWritable(filepath.Join(dir, "missing")); err != nil {
		t.Fatalf("missing file: %v", err)
	}
	if err := os.Chmod(p, 0o444); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = os.Chmod(p, 0o644) })

	if err := CheckWritable(p); !errors.Is(err, ErrNotWritable) {
		t.Fatalf("CheckWritable on a read-only file: %v", err)
	}
	start := time.Now()
	err := AtomicWriteFile(p, []byte("new"), 0o644)
	if !errors.Is(err, ErrNotWritable) || errors.Is(err, ErrInUse) {
		t.Fatalf("AtomicWriteFile on a read-only file: %v", err)
	}
	if time.Since(start) > 100*time.Millisecond {
		t.Errorf("a read-only file was retried (%v)", time.Since(start))
	}
	if got, _ := os.ReadFile(p); string(got) != "old" {
		t.Fatalf("read-only file changed to %q", got)
	}
	if m, _ := filepath.Glob(filepath.Join(dir, TempPrefix+"*")); len(m) != 0 {
		t.Fatalf("temp files left: %v", m)
	}
}

func TestAtomicWriteFileReplaces(t *testing.T) {
	p := filepath.Join(t.TempDir(), "a.binds")
	for _, want := range []string{"one", "two"} {
		if err := AtomicWriteFile(p, []byte(want), 0o644); err != nil {
			t.Fatal(err)
		}
		if got, _ := os.ReadFile(p); string(got) != want {
			t.Fatalf("got %q want %q", got, want)
		}
	}
}
