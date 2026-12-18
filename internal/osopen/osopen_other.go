//go:build !windows

package osopen

import (
	"os/exec"
	"path/filepath"
	"runtime"
)

func reveal(path string, isDir bool) error {
	var cmd *exec.Cmd
	switch {
	case runtime.GOOS == "darwin" && isDir:
		cmd = exec.Command("open", path)
	case runtime.GOOS == "darwin":
		cmd = exec.Command("open", "-R", path)
	case isDir:
		cmd = exec.Command("xdg-open", path)
	default:
		cmd = exec.Command("xdg-open", filepath.Dir(path))
	}
	if err := cmd.Start(); err != nil {
		return err
	}
	go func() { _ = cmd.Wait() }()
	return nil
}
