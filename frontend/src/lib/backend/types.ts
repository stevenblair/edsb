// Storage abstraction. The whole app talks to a Backend; three implementations exist:
//   desktop  - Wails Go bindings (auto-detects the game folder, native dialogs, real backups)
//   folder   - browser File System Access API (user grants the Bindings folder once)
//   file     - browser fallback: open a .binds file, download the edited copy / a backup zip
// The Go method set in app.go mirrors this one-to-one (PascalCase).

export interface BindsFileInfo {
  /** File name only, e.g. "Custom.4.2.binds". */
  name: string
  /** "Custom" */
  preset: string
  major: number
  minor: number
  /** ISO 8601 */
  modified: string
  size: number
}

export interface BindsListing {
  /** Absolute folder path (desktop) or a display name (browser). Empty when not located. */
  dir: string
  files: BindsFileInfo[]
  /** Lines of StartPreset.4.start (preset per category: general, ship, SRV, on foot), or []. */
  startPreset: string[]
  /** Name of the file the game will load: highest version of the active preset. "" if none. */
  active: string
}

export interface BackupInfo {
  /** Folder (or zip) name, unique, sortable by time: "2026-11-11_014500_before-apply". */
  id: string
  /** ISO 8601 */
  created: string
  label: string
  /** "manual" | "auto-apply" | "auto-restore" */
  reason: string
  fileCount: number
  bytes: number
  /** Absolute path on desktop, display name in the browser. */
  path: string
}

export interface BackendState {
  kind: 'desktop' | 'folder' | 'file'
  platform: string // "windows" | "linux" | "darwin" | "web"
  bindingsDir: string
  backupDir: string
  gameRunning: boolean
  /**
   * Desktop, development only: the environment variable (EDHOTAS_BINDINGS_DIR / EDHOTAS_BACKUP_DIR)
   * that fixes the folder. While one is set, choosing that folder in the app is refused.
   */
  bindingsDirFixedBy?: string
  backupDirFixedBy?: string
  /** What this backend can do; the UI hides or re-words actions accordingly. */
  can: {
    applyInPlace: boolean
    backups: boolean
    restore: boolean
    buttonMaps: boolean
    detectGame: boolean
    chooseDirs: boolean
    openFolder: boolean
  }
}

export interface Backend {
  state(): Promise<BackendState>
  /** Let the user pick the game's Bindings folder. Resolves to the new state. */
  chooseBindingsDir(): Promise<BackendState>
  chooseBackupDir(): Promise<BackendState>
  list(): Promise<BindsListing>
  read(name: string): Promise<string>
  /** Atomic replace. Implementations take an automatic backup first when they can. */
  write(name: string, content: string): Promise<void>
  /** Contents of DeviceButtonMaps/<deviceId>.buttonMap, or "" when absent. */
  readButtonMap(deviceId: string): Promise<string>
  writeButtonMap(deviceId: string, content: string): Promise<void>
  /** Copy the full config to a new, never-overwriting backup. */
  createBackup(label: string, reason?: string): Promise<BackupInfo>
  listBackups(): Promise<BackupInfo[]>
  /** Backs up the current state first, then restores. */
  restoreBackup(id: string): Promise<void>
  openFolder(path: string): Promise<void>
}
