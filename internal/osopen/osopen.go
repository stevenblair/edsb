// Package osopen reveals a folder or file in the OS file manager.
package osopen

import (
	"fmt"
	"os"
	"path/filepath"
)

// Reveal opens a folder, or the folder containing a file with the file selected where the
// platform supports it. path must be absolute and exist.
func Reveal(path string) error {
	if !filepath.IsAbs(path) {
		return fmt.Errorf("not an absolute path: %s", path)
	}
	fi, err := os.Stat(path)
	if err != nil {
		return err
	}
	return reveal(path, fi.IsDir())
}
