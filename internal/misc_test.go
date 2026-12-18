package internal_test

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"ed-hotas/internal/edpaths"
	"ed-hotas/internal/fsutil"
	"ed-hotas/internal/proc"
)

func TestIsGameExe(t *testing.T) {
	for in, want := range map[string]bool{
		"EliteDangerous64.exe": true, `C:\Games\ED\EliteDangerous64.exe`: true, "elitedangerous32.EXE": true,
		"EDLaunch.exe": false, "EliteDangerous64": false, "": false,
	} {
		if proc.IsGameExe(in) != want {
			t.Errorf("IsGameExe(%q) != %v", in, want)
		}
	}
	if !proc.MatchComm("EliteDangerous6\n") || proc.MatchComm("EDLaunch.exe\n") || proc.MatchComm("Elite") {
		t.Error("MatchComm")
	}
	if !proc.MatchCmdline([]byte("wine64-preloader\x00Z:\\x\\EliteDangerous64.exe\x00-x\x00")) ||
		proc.MatchCmdline([]byte("grep\x00foo\x00EliteDangerous64.exe\x00")) {
		t.Error("MatchCmdline")
	}
}

func TestCandidates(t *testing.T) {
	w := edpaths.Candidates("windows", `C:\Users\u`, `C:\Users\u\AppData\Local`, nil)
	if len(w) != 1 || !strings.HasSuffix(w[0], filepath.Join("Elite Dangerous", "Options", "Bindings")) {
		t.Fatal(w)
	}
	m := edpaths.Candidates("darwin", "/Users/u", "", nil)
	if len(m) != 1 || !strings.Contains(m[0], "Application Support") {
		t.Fatal(m)
	}
	vdf := `"libraryfolders" { "0" { "path" "/home/u/.local/share/Steam" } "1" { "path" "/mnt/games/SteamLibrary" } }`
	l := edpaths.Candidates("linux", "/home/u", "", func(p string) ([]byte, error) {
		if strings.Contains(p, ".local") && !strings.Contains(p, ".var") {
			return []byte(vdf), nil
		}
		return nil, os.ErrNotExist
	})
	want := filepath.Join("/mnt/games/SteamLibrary", "steamapps", "compatdata", "359320", "pfx", "drive_c")
	found := false
	for _, c := range l {
		if strings.HasPrefix(c, want) {
			found = true
		}
	}
	if !found || len(l) != 6 {
		t.Fatalf("%v", l)
	}
	if !strings.HasSuffix(edpaths.DefaultBackupDir(), edpaths.BackupFolderName) {
		t.Fatal(edpaths.DefaultBackupDir())
	}
}

func TestWithin(t *testing.T) {
	base := filepath.Join(t.TempDir(), "a")
	if !fsutil.Within(base, base) || !fsutil.Within(base, filepath.Join(base, "b", "c")) ||
		fsutil.Within(base, base+"b") || fsutil.Within(base, filepath.Dir(base)) || fsutil.Within(base, filepath.Join(base, "..", "x")) {
		t.Fatal("Within")
	}
}
