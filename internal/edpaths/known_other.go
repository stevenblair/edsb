//go:build !windows

package edpaths

func localAppData() string { return "" }

// documentsDir: "" means use ~/Documents.
func documentsDir() string { return "" }
