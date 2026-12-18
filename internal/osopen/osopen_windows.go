//go:build windows

package osopen

import (
	"os"
	"os/exec"
	"path/filepath"
	"syscall"
)

func reveal(path string, isDir bool) error {
	exe := filepath.Join(os.Getenv("WINDIR"), "explorer.exe")
	if os.Getenv("WINDIR") == "" {
		exe = "explorer.exe"
	}
	cmd := exec.Command(exe)
	// explorer.exe parses its own command line; pass it raw so paths with spaces work.
	if isDir {
		cmd.SysProcAttr = &syscall.SysProcAttr{CmdLine: `explorer.exe "` + path + `"`}
	} else {
		cmd.SysProcAttr = &syscall.SysProcAttr{CmdLine: `explorer.exe /select,"` + path + `"`}
	}
	// explorer.exe returns exit code 1 even on success, so only start it.
	if err := cmd.Start(); err != nil {
		return err
	}
	go func() { _ = cmd.Wait() }()
	return nil
}
