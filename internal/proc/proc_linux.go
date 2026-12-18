//go:build linux

package proc

import (
	"os"
	"path/filepath"
)

const supported = true

func gameRunning() bool { return scanProc("/proc") }

// scanProc looks for the game under Proton/Wine: /proc/<pid>/comm holds the (15-char
// truncated) image name, /proc/<pid>/cmdline the Windows path of the exe.
func scanProc(root string) bool {
	entries, err := os.ReadDir(root)
	if err != nil {
		return false
	}
	for _, e := range entries {
		name := e.Name()
		if name == "" || name[0] < '0' || name[0] > '9' {
			continue
		}
		if comm, err := os.ReadFile(filepath.Join(root, name, "comm")); err == nil && MatchComm(string(comm)) {
			return true
		}
		if cmd, err := os.ReadFile(filepath.Join(root, name, "cmdline")); err == nil && MatchCmdline(cmd) {
			return true
		}
	}
	return false
}
