package bindstore

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"ed-hotas/internal/testutil"
)

func fixtureStore(t *testing.T) Store {
	_, b := testutil.FakeOptions(t)
	return Store{Dir: b}
}

func TestListFixture(t *testing.T) {
	s := fixtureStore(t)
	l, err := s.List()
	if err != nil {
		t.Fatal(err)
	}
	if l.Active != "Custom.4.2.binds" {
		t.Fatalf("active = %q", l.Active)
	}
	if len(l.Files) != 2 || l.Files[0].Name != "Custom.4.2.binds" || l.Files[0].Major != 4 || l.Files[0].Minor != 2 || l.Files[0].Preset != "Custom" {
		t.Fatalf("files = %+v", l.Files)
	}
	if strings.Join(l.StartPreset, ",") != "Custom,Custom,Custom,Custom" {
		t.Fatalf("startPreset = %v", l.StartPreset)
	}
}

func TestListRules(t *testing.T) {
	dir := t.TempDir()
	w := func(n, c string) { os.WriteFile(filepath.Join(dir, n), []byte(c), 0o644) }
	w("Custom.4.2.binds", "<Root/>")
	w("Custom.4.2.binds.backup", "<Root/>")
	w("Other.4.0.binds", "<Root/>")
	w("Other.3.9.binds", "<Root/>")
	w("StartPreset.start", "Custom\n")
	w("StartPreset.4.start", "Custom\r\nOther\r\nCustom\r\nCustom\r\n")
	l, err := Store{Dir: dir}.List()
	if err != nil {
		t.Fatal(err)
	}
	if len(l.Files) != 3 {
		t.Fatalf("files = %+v", l.Files)
	}
	if l.Active != "Other.4.0.binds" {
		t.Fatalf("active = %q (ship line is line 2)", l.Active)
	}
	// Built-in preset with no file → "".
	w("StartPreset.5.start", "KeyboardMouseOnly")
	l, _ = Store{Dir: dir}.List()
	if l.Active != "" || len(l.StartPreset) != 1 {
		t.Fatalf("active = %q start=%v", l.Active, l.StartPreset)
	}
	// Unconfigured: empty, no error, non-nil slices.
	l, err = Store{}.List()
	if err != nil || l.Files == nil || l.StartPreset == nil {
		t.Fatalf("empty listing: %+v %v", l, err)
	}
}

func TestNamesRejected(t *testing.T) {
	s := fixtureStore(t)
	for _, n := range []string{"", "..", "../Custom.4.2.binds", `..\Custom.4.2.binds`, "a/b.binds", `a\b.binds`,
		"C:Custom.binds", "Custom.4.2.txt", "Custom..binds", "CON.binds", " x.binds", "x.binds\x00"} {
		if _, err := s.Read(n); !errors.Is(err, ErrBadName) {
			t.Errorf("Read(%q) err = %v", n, err)
		}
		if err := s.Write(n, "<Root/>"); !errors.Is(err, ErrBadName) {
			t.Errorf("Write(%q) err = %v", n, err)
		}
	}
	for _, id := range []string{"", "..", "../x", "a/b", "a.b", "a b", "NUL"} {
		if _, err := s.ReadButtonMap(id); !errors.Is(err, ErrBadName) {
			t.Errorf("ReadButtonMap(%q) err = %v", id, err)
		}
		if err := s.WriteButtonMap(id, "<Root/>"); !errors.Is(err, ErrBadName) {
			t.Errorf("WriteButtonMap(%q) err = %v", id, err)
		}
	}
	if _, err := s.Read("Missing.1.0.binds"); !errors.Is(err, ErrNotFound) {
		t.Errorf("missing: %v", err)
	}
	if _, err := (Store{}).Read("Custom.4.2.binds"); !errors.Is(err, ErrNoDir) {
		t.Errorf("no dir: %v", err)
	}
}

func TestWriteExactAndValidated(t *testing.T) {
	s := fixtureStore(t)
	orig, err := s.Read("Custom.4.2.binds")
	if err != nil {
		t.Fatal(err)
	}
	for _, bad := range []string{"", "not xml", "<Root>", "<Other/>", "<Root/><Root/>", "<Root></Other>", "<Root/>trailing", "<?xml version=\"1.0\"?>"} {
		if err := s.Write("Custom.4.2.binds", bad); !errors.Is(err, ErrBadContent) {
			t.Errorf("Write(%q) err = %v", bad, err)
		}
	}
	if got, _ := s.Read("Custom.4.2.binds"); got != orig {
		t.Fatal("rejected write modified the file")
	}
	content := "\xEF\xBB\xBF<?xml version=\"1.0\" encoding=\"UTF-8\" ?>\r\n<Root PresetName=\"Custom\">\n\t<A/>\r\n</Root>\n\n"
	if err := s.Write("Custom.4.2.binds", content); err != nil {
		t.Fatal(err)
	}
	data, _ := os.ReadFile(filepath.Join(s.Dir, "Custom.4.2.binds"))
	if string(data) != content {
		t.Fatalf("bytes differ: %q", data)
	}
	if err := s.Write("New.1.0.binds", orig); err != nil {
		t.Fatal(err)
	}
	entries, _ := os.ReadDir(s.Dir)
	for _, e := range entries {
		if strings.HasSuffix(e.Name(), ".tmp") {
			t.Fatalf("temp file left behind: %s", e.Name())
		}
	}
}

func TestButtonMaps(t *testing.T) {
	s := fixtureStore(t)
	c, err := s.ReadButtonMap("231D0200")
	if err != nil || !strings.Contains(c, "Trigger 1st stage") {
		t.Fatalf("read: %v %q", err, c)
	}
	if c, err := s.ReadButtonMap("ABCD0000"); err != nil || c != "" {
		t.Fatalf("absent: %v %q", err, c)
	}
	if err := s.WriteButtonMap("ABCD0000", "<Root><Joy_1>Fire</Joy_1></Root>"); err != nil {
		t.Fatal(err)
	}
	if c, _ := s.ReadButtonMap("ABCD0000"); c != "<Root><Joy_1>Fire</Joy_1></Root>" {
		t.Fatalf("round trip %q", c)
	}
	// Folder is created on write.
	dir := t.TempDir()
	if err := (Store{Dir: dir}).WriteButtonMap("X1", "<Root/>"); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(filepath.Join(dir, ButtonMapDir, "X1.buttonMap")); err != nil {
		t.Fatal(err)
	}
	if err := s.WriteButtonMap("X1", "garbage"); !errors.Is(err, ErrBadContent) {
		t.Fatal(err)
	}
}
