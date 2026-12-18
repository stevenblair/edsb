// Browser fallback backend: works everywhere, touches nothing on disk by itself.
// The user opens a .binds file (or the built-in sample); "writing" downloads the edited file,
// which the user copies into the game's Bindings folder.
import { zipSync } from 'fflate'
import type { Backend, BackendState, BackupInfo, BindsListing } from './types'
import { backupId, downloadBlob, isSafeDeviceId, makeListing, parseBindsName } from './util'

interface Loaded {
  name: string
  content: string
  /** Content as first opened, kept so a "backup" can hand back the untouched original. */
  original: string
  modified: string
}

export class FileBackend implements Backend {
  private files = new Map<string, Loaded>()
  private buttonMaps = new Map<string, string>()
  private source = ''
  /** True while showing the bundled sample rather than the user's own file. */
  isSample = false

  async state(): Promise<BackendState> {
    return {
      kind: 'file',
      platform: 'web',
      bindingsDir: this.source,
      backupDir: 'Downloads',
      gameRunning: false,
      can: {
        applyInPlace: false,
        backups: true,
        restore: false,
        buttonMaps: true,
        detectGame: false,
        chooseDirs: false,
        openFolder: false,
      },
    }
  }

  /** Load a file the user picked or dropped. Non-standard names are accepted as "Custom". */
  load(name: string, content: string, opts: { sample?: boolean } = {}): string {
    const safe = parseBindsName(name) ? name : 'Custom.4.2.binds'
    this.files.clear()
    this.files.set(safe, { name: safe, content, original: content, modified: new Date().toISOString() })
    this.source = opts.sample ? 'Built-in sample' : name
    this.isSample = !!opts.sample
    return safe
  }

  async chooseBindingsDir(): Promise<BackendState> {
    return this.state()
  }

  async chooseBackupDir(): Promise<BackendState> {
    return this.state()
  }

  async list(): Promise<BindsListing> {
    const files = [...this.files.values()].map((f) => ({
      name: f.name,
      ...parseBindsName(f.name)!,
      modified: f.modified,
      size: f.content.length,
    }))
    const listing = makeListing(this.source, files, [])
    return { ...listing, active: files[0]?.name ?? '' }
  }

  async read(name: string): Promise<string> {
    const f = this.files.get(name)
    if (!f) throw new Error(`${name} is not open.`)
    return f.content
  }

  async write(name: string, content: string): Promise<void> {
    const f = this.files.get(name)
    if (!f) throw new Error(`${name} is not open.`)
    f.content = content
    f.modified = new Date().toISOString()
    downloadBlob(name, content, 'application/xml')
  }

  async readButtonMap(deviceId: string): Promise<string> {
    return this.buttonMaps.get(deviceId) ?? ''
  }

  async writeButtonMap(deviceId: string, content: string): Promise<void> {
    if (!isSafeDeviceId(deviceId)) throw new Error(`Bad device id: ${deviceId}`)
    this.buttonMaps.set(deviceId, content)
    downloadBlob(`${deviceId}.buttonMap`, content, 'application/xml')
  }

  async createBackup(label: string, reason = 'manual'): Promise<BackupInfo> {
    const created = new Date()
    const id = backupId(created, label)
    const enc = new TextEncoder()
    const entries: Record<string, Uint8Array> = {}
    let bytes = 0
    for (const f of this.files.values()) {
      const data = enc.encode(f.original)
      entries[`${id}/Bindings/${f.name}`] = data
      bytes += data.length
    }
    downloadBlob(`ED-HOTAS-backup_${id}.zip`, zipSync(entries, { level: 6 }), 'application/zip')
    return { id, created: created.toISOString(), label, reason, fileCount: this.files.size, bytes, path: 'Downloads' }
  }

  async listBackups(): Promise<BackupInfo[]> {
    return []
  }

  async restoreBackup(): Promise<void> {
    throw new Error('Open the backed-up .binds file instead.')
  }

  async openFolder(): Promise<void> {
    throw new Error('A web page cannot open folders.')
  }
}
