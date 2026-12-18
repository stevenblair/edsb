// Package api holds the DTOs exchanged with the frontend. Field names and JSON tags mirror
// frontend/src/lib/backend/types.ts exactly; keep the two in sync.
package api

// BindsFileInfo describes one <Preset>.<major>.<minor>.binds file.
type BindsFileInfo struct {
	Name     string `json:"name"`
	Preset   string `json:"preset"`
	Major    int    `json:"major"`
	Minor    int    `json:"minor"`
	Modified string `json:"modified"` // ISO 8601 / RFC 3339
	Size     int64  `json:"size"`
}

// BindsListing is the content of the Bindings folder relevant to the UI.
type BindsListing struct {
	Dir         string          `json:"dir"`
	Files       []BindsFileInfo `json:"files"`
	StartPreset []string        `json:"startPreset"`
	Active      string          `json:"active"`
}

// BackupInfo describes one backup folder.
type BackupInfo struct {
	ID        string `json:"id"`
	Created   string `json:"created"` // ISO 8601 / RFC 3339
	Label     string `json:"label"`
	Reason    string `json:"reason"`
	FileCount int    `json:"fileCount"`
	Bytes     int64  `json:"bytes"`
	Path      string `json:"path"`
}

// Capabilities is BackendState.can.
type Capabilities struct {
	ApplyInPlace bool `json:"applyInPlace"`
	Backups      bool `json:"backups"`
	Restore      bool `json:"restore"`
	ButtonMaps   bool `json:"buttonMaps"`
	DetectGame   bool `json:"detectGame"`
	ChooseDirs   bool `json:"chooseDirs"`
	OpenFolder   bool `json:"openFolder"`
}

// BackendState is the overall backend status.
type BackendState struct {
	Kind        string       `json:"kind"`
	Platform    string       `json:"platform"`
	BindingsDir string       `json:"bindingsDir"`
	BackupDir   string       `json:"backupDir"`
	GameRunning bool         `json:"gameRunning"`
	Can         Capabilities `json:"can"`
	// BindingsDirFixedBy and BackupDirFixedBy name the environment variable that sets the
	// folder, when one does (EDHOTAS_BINDINGS_DIR, EDHOTAS_BACKUP_DIR); the folder cannot be
	// chosen in the app then. Absent when the folder can be chosen.
	BindingsDirFixedBy string `json:"bindingsDirFixedBy,omitempty"`
	BackupDirFixedBy   string `json:"backupDirFixedBy,omitempty"`
}
