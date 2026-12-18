//go:build windows

package edpaths

import (
	"os"
	"path/filepath"

	"golang.org/x/sys/windows"
)

func localAppData() string {
	if d := os.Getenv("LOCALAPPDATA"); d != "" {
		return d
	}
	d, _ := windows.KnownFolderPath(windows.FOLDERID_LocalAppData, 0)
	return d
}

func documentsDir() string {
	if d, err := windows.KnownFolderPath(windows.FOLDERID_Documents, 0); err == nil && d != "" {
		return d
	}
	if p := os.Getenv("USERPROFILE"); p != "" {
		return filepath.Join(p, "Documents")
	}
	return ""
}
