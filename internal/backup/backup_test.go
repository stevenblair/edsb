package backup

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"ed-hotas/internal/fsutil"
	"ed-hotas/internal/testutil"
)

func TestCreateFullConfigAndManifest(t *testing.T) {
	_, b := testutil.FakeOptions(t)
	root := filepath.Join(t.TempDir(), "backups")
	now := time.Date(2026, 11, 11, 1, 45, 0, 0, time.Local)
	info, err := Create(b, root, Options{Label: "Before Apply!", AppVersion: "test", Now: now})
	if err != nil {
		t.Fatal(err)
	}
	if info.ID != "2026-11-11_014500_before-apply" || info.Reason != "manual" || info.Label != "Before Apply!" {
		t.Fatalf("info = %+v", info)
	}
	for _, rel := range []string{
		"Bindings/Custom.4.2.binds", "Bindings/Custom.4.1.binds", "Bindings/StartPreset.4.start",
		"Bindings/DeviceButtonMaps/231D0200.buttonMap", "Options/Graphics/Settings.xml", "Options/Player/Player.log",
	} {
		if _, err := os.Stat(filepath.Join(info.Path, filepath.FromSlash(rel))); err != nil {
			t.Errorf("missing %s: %v", rel, err)
		}
	}
	if _, err := os.Stat(filepath.Join(info.Path, "Options", "Bindings")); err == nil {
		t.Error("Bindings duplicated under Options/")
	}
	var m Manifest
	data, err := os.ReadFile(filepath.Join(info.Path, ManifestName))
	if err != nil {
		t.Fatal(err)
	}
	if err := json.Unmarshal(data, &m); err != nil {
		t.Fatal(err)
	}
	if m.ID != info.ID || m.AppVersion != "test" || m.Source != b || len(m.Files) != 7 || m.FileCount != 7 || info.FileCount != 7 {
		t.Fatalf("manifest = %+v", m)
	}
	var total int64
	for _, f := range m.Files {
		n, sum, err := fsutil.HashFile(filepath.Join(info.Path, filepath.FromSlash(f.Path)))
		if err != nil || n != f.Size || sum != f.SHA256 {
			t.Errorf("%s: %d %s vs %+v (%v)", f.Path, n, sum, f, err)
		}
		_, srcSum, _ := fsutil.HashFile(filepath.Join(filepath.Dir(b), filepath.FromSlash(strings.TrimPrefix(f.Path, "Options/"))))
		if srcSum != f.SHA256 {
			t.Errorf("%s: hash differs from source", f.Path)
		}
		total += f.Size
	}
	if total != info.Bytes {
		t.Errorf("bytes %d vs %d", info.Bytes, total)
	}
}

func TestNeverOverwrite(t *testing.T) {
	_, b := testutil.FakeOptions(t)
	root := t.TempDir()
	now := time.Date(2026, 11, 11, 1, 45, 0, 0, time.Local)
	a, err := Create(b, root, Options{Label: "x", Now: now})
	if err != nil {
		t.Fatal(err)
	}
	marker := filepath.Join(a.Path, "marker")
	os.WriteFile(marker, []byte("keep"), 0o644)
	c, err := Create(b, root, Options{Label: "x", Now: now})
	if err != nil {
		t.Fatal(err)
	}
	d, err := Create(b, root, Options{Label: "x", Now: now})
	if err != nil {
		t.Fatal(err)
	}
	if a.ID == c.ID || c.ID != a.ID+"_2" || d.ID != a.ID+"_3" {
		t.Fatalf("ids %s %s %s", a.ID, c.ID, d.ID)
	}
	if _, err := os.Stat(marker); err != nil {
		t.Fatal("first backup was touched")
	}
	list, err := List(root)
	if err != nil || len(list) != 3 || list[0].ID != d.ID {
		t.Fatalf("list %+v %v", list, err)
	}
	// A folder without a manifest is skipped.
	os.Mkdir(filepath.Join(root, "random"), 0o755)
	if list, _ := List(root); len(list) != 3 {
		t.Fatalf("list %d", len(list))
	}
}

func TestFailureRemovesOnlyPartial(t *testing.T) {
	_, b := testutil.FakeOptions(t)
	root := t.TempDir()
	if _, err := Create(b, filepath.Join(b, "inside"), Options{}); err == nil {
		t.Fatal("backup inside Bindings accepted")
	}
	if _, err := Create(filepath.Join(b, "nope"), root, Options{}); err == nil {
		t.Fatal("missing source accepted")
	}
	if entries, _ := os.ReadDir(root); len(entries) != 0 {
		t.Fatalf("left %d entries", len(entries))
	}
	if _, err := Create(b, root, Options{Reason: "Bad Reason"}); err == nil {
		t.Fatal("bad reason accepted")
	}
}

func TestRestoreRoundTrip(t *testing.T) {
	_, b := testutil.FakeOptions(t)
	root := t.TempDir()
	info, err := Create(b, root, Options{Label: "r"})
	if err != nil {
		t.Fatal(err)
	}
	orig, _ := os.ReadFile(filepath.Join(b, "Custom.4.2.binds"))
	os.WriteFile(filepath.Join(b, "Custom.4.2.binds"), []byte("<Root/>"), 0o644)
	os.Remove(filepath.Join(b, "DeviceButtonMaps", "231D0200.buttonMap"))
	os.WriteFile(filepath.Join(b, "Extra.1.0.binds"), []byte("<Root/>"), 0o644)
	if err := Restore(root, info.ID, b); err != nil {
		t.Fatal(err)
	}
	if got, _ := os.ReadFile(filepath.Join(b, "Custom.4.2.binds")); string(got) != string(orig) {
		t.Fatal("binds not restored")
	}
	if _, err := os.Stat(filepath.Join(b, "DeviceButtonMaps", "231D0200.buttonMap")); err != nil {
		t.Fatal("button map not restored")
	}
	if _, err := os.Stat(filepath.Join(b, "Extra.1.0.binds")); err != nil {
		t.Fatal("restore deleted a file absent from the backup")
	}
	for _, id := range []string{"..", "../x", "a/b", ""} {
		if err := Restore(root, id, b); err == nil {
			t.Errorf("Restore(%q) accepted", id)
		}
	}
	// Damaged backup is refused before writing anything.
	os.WriteFile(filepath.Join(info.Path, "Bindings", "Custom.4.2.binds"), []byte("<Root/>"), 0o644)
	os.WriteFile(filepath.Join(b, "Custom.4.2.binds"), []byte("<Root>live</Root>"), 0o644)
	if err := Restore(root, info.ID, b); err == nil {
		t.Fatal("damaged backup restored")
	}
	if got, _ := os.ReadFile(filepath.Join(b, "Custom.4.2.binds")); string(got) != "<Root>live</Root>" {
		t.Fatal("damaged restore wrote files")
	}
}

func TestSlug(t *testing.T) {
	for in, want := range map[string]string{"": "", "Before apply": "before-apply", "  ..Hi/There\\..": "hi-there", "ÄÖ": ""} {
		if got := Slug(in); got != want {
			t.Errorf("Slug(%q) = %q want %q", in, got, want)
		}
	}
}

func TestRestoreOnlyWhatTheManifestLists(t *testing.T) {
	_, b := testutil.FakeOptions(t)
	root := t.TempDir()
	info, err := Create(b, root, Options{Label: "r"})
	if err != nil {
		t.Fatal(err)
	}
	// A file dropped into the backup afterwards is not part of it.
	if err := os.WriteFile(filepath.Join(info.Path, "Bindings", "Planted.1.0.binds"), []byte("<Root/>"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := Restore(root, info.ID, b); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(filepath.Join(b, "Planted.1.0.binds")); err == nil {
		t.Fatal("a file the manifest does not list was restored")
	}

	// A backup without a manifest is refused, by Verify and by Restore.
	if err := os.Remove(filepath.Join(info.Path, ManifestName)); err != nil {
		t.Fatal(err)
	}
	if err := Verify(root, info.ID); !errors.Is(err, ErrNoManifest) {
		t.Fatalf("Verify without a manifest: %v", err)
	}
	os.WriteFile(filepath.Join(b, "Custom.4.2.binds"), []byte("<Root>live</Root>"), 0o644)
	if err := Restore(root, info.ID, b); !errors.Is(err, ErrNoManifest) {
		t.Fatalf("Restore without a manifest: %v", err)
	}
	if got, _ := os.ReadFile(filepath.Join(b, "Custom.4.2.binds")); string(got) != "<Root>live</Root>" {
		t.Fatal("a backup without a manifest was restored")
	}
}

func TestRestoreWritesNothingWhenATargetIsReadOnly(t *testing.T) {
	_, b := testutil.FakeOptions(t)
	root := t.TempDir()
	info, err := Create(b, root, Options{Label: "r"})
	if err != nil {
		t.Fatal(err)
	}
	live := map[string]string{"Custom.4.1.binds": "<Root>a</Root>", "Custom.4.2.binds": "<Root>b</Root>"}
	for name, body := range live {
		os.WriteFile(filepath.Join(b, name), []byte(body), 0o644)
	}
	ro := filepath.Join(b, "Custom.4.2.binds")
	if err := os.Chmod(ro, 0o444); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = os.Chmod(ro, 0o644) })
	err = Restore(root, info.ID, b)
	if !errors.Is(err, fsutil.ErrNotWritable) || errors.Is(err, fsutil.ErrInUse) || !strings.Contains(err.Error(), "Custom.4.2.binds") {
		t.Fatalf("want a read-only error naming the file, got %v", err)
	}
	for name, body := range live {
		if got, _ := os.ReadFile(filepath.Join(b, name)); string(got) != body {
			t.Errorf("%s was changed although the restore could not complete", name)
		}
	}
}

func TestRestorePutsBackWhatItWroteWhenAWriteFails(t *testing.T) {
	_, b := testutil.FakeOptions(t)
	root := t.TempDir()
	info, err := Create(b, root, Options{Label: "r"})
	if err != nil {
		t.Fatal(err)
	}
	// Current state: one file changed, one button map deleted (the restore will create it).
	os.WriteFile(filepath.Join(b, "Custom.4.1.binds"), []byte("<Root>a</Root>"), 0o644)
	os.WriteFile(filepath.Join(b, "Custom.4.2.binds"), []byte("<Root>b</Root>"), 0o644)
	os.Remove(filepath.Join(b, "DeviceButtonMaps", "231D0200.buttonMap"))

	failOn := func(name string, putBack bool) {
		writeFile = func(p string, data []byte, perm os.FileMode) error {
			if filepath.Base(p) == name {
				return errors.New("disk on fire")
			}
			if !putBack && filepath.Base(p) == "Custom.4.1.binds" && strings.Contains(string(data), "<Root>a</Root>") {
				return errors.New("still on fire")
			}
			return fsutil.AtomicWriteFile(p, data, perm)
		}
	}
	t.Cleanup(func() { writeFile = fsutil.AtomicWriteFile })

	// The last file in the manifest fails: everything before it is put back.
	failOn("StartPreset.4.start", true)
	err = Restore(root, info.ID, b)
	if err == nil || !strings.Contains(err.Error(), "StartPreset.4.start") || !strings.Contains(err.Error(), "as it was before") {
		t.Fatalf("got %v", err)
	}
	if got, _ := os.ReadFile(filepath.Join(b, "Custom.4.1.binds")); string(got) != "<Root>a</Root>" {
		t.Error("Custom.4.1.binds was not put back")
	}
	if got, _ := os.ReadFile(filepath.Join(b, "Custom.4.2.binds")); string(got) != "<Root>b</Root>" {
		t.Error("Custom.4.2.binds was not put back")
	}
	if _, err := os.Stat(filepath.Join(b, "DeviceButtonMaps", "231D0200.buttonMap")); err == nil {
		t.Error("a file the restore created was left behind")
	}

	// And when putting one back fails too, the error names it.
	failOn("StartPreset.4.start", false)
	err = Restore(root, info.ID, b)
	if err == nil || !strings.Contains(err.Error(), "could not be put back: Custom.4.1.binds") {
		t.Fatalf("got %v", err)
	}
}
