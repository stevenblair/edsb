// Package proc detects whether Elite Dangerous (the game, not the launcher) is running.
package proc

import (
	"bytes"
	"strings"
)

var gameExes = []string{"elitedangerous64.exe", "elitedangerous32.exe"}

// IsGameExe reports whether a process image name or path is the game executable.
// EDLaunch.exe (the launcher alone) does not count.
func IsGameExe(name string) bool {
	if i := strings.LastIndexAny(name, `/\`); i >= 0 {
		name = name[i+1:]
	}
	n := strings.ToLower(strings.TrimSpace(name))
	for _, g := range gameExes {
		if n == g {
			return true
		}
	}
	return false
}

// MatchComm matches a Linux /proc/<pid>/comm value, which the kernel truncates to 15
// characters ("EliteDangerous6").
func MatchComm(comm string) bool {
	c := strings.ToLower(strings.TrimSpace(comm))
	if IsGameExe(c) {
		return true
	}
	if len(c) < 15 {
		return false
	}
	for _, g := range gameExes {
		if strings.HasPrefix(g, c) {
			return true
		}
	}
	return false
}

// MatchCmdline matches a NUL-separated Linux cmdline whose argv[0] or argv[1] is the game exe
// (argv[1] covers "wine64-preloader C:\...\EliteDangerous64.exe").
func MatchCmdline(cmdline []byte) bool {
	args := bytes.Split(bytes.TrimRight(cmdline, "\x00"), []byte{0})
	for i := 0; i < len(args) && i < 2; i++ {
		if IsGameExe(string(args[i])) {
			return true
		}
	}
	return false
}

// Supported reports whether GameRunning can actually detect the game on this OS.
const Supported = supported

// GameRunning reports whether the game is running. Always false where unsupported.
func GameRunning() bool { return gameRunning() }
