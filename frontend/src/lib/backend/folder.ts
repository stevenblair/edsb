// Browser backend using the File System Access API (Chromium browsers). The user grants the
// game's Bindings folder once; the handle is remembered in IndexedDB so later visits only need a
// one-click permission prompt. Nothing leaves the machine.
import { zipSync } from 'fflate'
import type { Backend, BackendState, BackupInfo, BindsFileInfo, BindsListing } from './types'
import {
  backupId,
  downloadBlob,
  isSafeBindsName,
  isSafeDeviceId,
  makeListing,
  parseBindsName,
  parseStartPreset,
  pickStartPresetFile,
  uniqueName,
} from './util'

type DirHandle = FileSystemDirectoryHandle
type PermState = 'granted' | 'denied' | 'prompt'

// The File System Access API is not in every TS DOM lib version; declare the bits we use.
interface FsaDir extends FileSystemDirectoryHandle {
  entries(): AsyncIterableIterator<[string, FileSystemHandle]>
  queryPermission(opts: { mode: 'read' | 'readwrite' }): Promise<PermState>
  requestPermission(opts: { mode: 'read' | 'readwrite' }): Promise<PermState>
}
declare global {
  interface Window {
    showDirectoryPicker?: (opts?: { id?: string; mode?: 'read' | 'readwrite'; startIn?: string }) => Promise<FileSystemDirectoryHandle>
  }
}

const DB_NAME = 'ed-hotas'
const STORE = 'handles'
const BUTTON_MAPS = 'DeviceButtonMaps'
const MANIFEST = 'manifest.json'

export function folderAccessSupported(): boolean {
  return typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function'
}

function idb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1)
    req.onupgradeneeded = () => req.result.createObjectStore(STORE)
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

async function idbGet<T>(key: string): Promise<T | undefined> {
  try {
    const db = await idb()
    return await new Promise((resolve, reject) => {
      const req = db.transaction(STORE).objectStore(STORE).get(key)
      req.onsuccess = () => resolve(req.result as T | undefined)
      req.onerror = () => reject(req.error)
    })
  } catch {
    return undefined
  }
}

async function idbSet(key: string, value: unknown): Promise<void> {
  try {
    const db = await idb()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite')
      tx.objectStore(STORE).put(value, key)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
  } catch {
    // Remembering the folder is a convenience only.
  }
}

async function ensurePermission(dir: DirHandle, ask: boolean): Promise<boolean> {
  const h = dir as FsaDir
  if ((await h.queryPermission({ mode: 'readwrite' })) === 'granted') return true
  if (!ask) return false
  return (await h.requestPermission({ mode: 'readwrite' })) === 'granted'
}

async function readText(dir: DirHandle, name: string): Promise<string> {
  const fh = await dir.getFileHandle(name)
  return await (await fh.getFile()).text()
}

async function writeBytes(dir: DirHandle, name: string, data: string | Uint8Array): Promise<void> {
  const fh = await dir.getFileHandle(name, { create: true })
  // createWritable writes to a temporary file and swaps it in on close, so a failed write
  // leaves the original intact.
  const w = await fh.createWritable()
  try {
    await w.write(data as FileSystemWriteChunkType)
    await w.close()
  } catch (e) {
    await w.abort().catch(() => {})
    throw e
  }
}

interface WalkedFile {
  path: string
  file: File
}

async function walk(dir: DirHandle, prefix = ''): Promise<WalkedFile[]> {
  const out: WalkedFile[] = []
  for await (const [name, handle] of (dir as FsaDir).entries()) {
    const path = prefix ? `${prefix}/${name}` : name
    if (handle.kind === 'file') out.push({ path, file: await (handle as FileSystemFileHandle).getFile() })
    else out.push(...(await walk(handle as DirHandle, path)))
  }
  return out
}

async function ensureDir(root: DirHandle, path: string): Promise<DirHandle> {
  let d = root
  for (const part of path.split('/').filter(Boolean)) d = await d.getDirectoryHandle(part, { create: true })
  return d
}

async function childNames(dir: DirHandle): Promise<Set<string>> {
  const names = new Set<string>()
  for await (const [name] of (dir as FsaDir).entries()) names.add(name)
  return names
}

interface Manifest {
  id: string
  created: string
  label: string
  reason: string
  source: string
  files: { path: string; size: number }[]
}

export class FolderBackend implements Backend {
  private bindings: DirHandle | null = null
  private backups: DirHandle | null = null
  private lastAuto = 0

  /** Try to reuse folders remembered from a previous visit, without prompting. */
  async restore(): Promise<{ remembered: boolean; needsPermission: boolean }> {
    const b = await idbGet<DirHandle>('bindings')
    const k = await idbGet<DirHandle>('backups')
    let needsPermission = false
    if (b) {
      if (await ensurePermission(b, false)) this.bindings = b
      else needsPermission = true
    }
    if (k && (await ensurePermission(k, false))) this.backups = k
    return { remembered: !!b, needsPermission }
  }

  /** Re-grant access to the remembered folder. Must be called from a click. */
  async reconnect(): Promise<boolean> {
    const b = await idbGet<DirHandle>('bindings')
    if (!b || !(await ensurePermission(b, true))) return false
    this.bindings = b
    const k = await idbGet<DirHandle>('backups')
    if (k && (await ensurePermission(k, true))) this.backups = k
    return true
  }

  async state(): Promise<BackendState> {
    return {
      kind: 'folder',
      platform: 'web',
      bindingsDir: this.bindings?.name ?? '',
      backupDir: this.backups?.name ?? '',
      gameRunning: false,
      can: {
        applyInPlace: true,
        backups: true,
        restore: true,
        buttonMaps: true,
        detectGame: false,
        chooseDirs: true,
        openFolder: false,
      },
    }
  }

  async chooseBindingsDir(): Promise<BackendState> {
    try {
      const dir = await window.showDirectoryPicker!({ id: 'ed-bindings', mode: 'readwrite' })
      this.bindings = dir
      await idbSet('bindings', dir)
    } catch (e) {
      if ((e as DOMException).name !== 'AbortError') throw e
    }
    return this.state()
  }

  async chooseBackupDir(): Promise<BackendState> {
    try {
      const dir = await window.showDirectoryPicker!({ id: 'ed-backups', mode: 'readwrite', startIn: 'documents' })
      if (this.bindings && (await dir.isSameEntry(this.bindings)))
        throw new Error('Pick a backup folder outside the game’s Bindings folder.')
      this.backups = dir
      await idbSet('backups', dir)
    } catch (e) {
      if ((e as DOMException).name !== 'AbortError') throw e
    }
    return this.state()
  }

  private need(): DirHandle {
    if (!this.bindings) throw new Error('No Bindings folder connected yet.')
    return this.bindings
  }

  async list(): Promise<BindsListing> {
    if (!this.bindings) return makeListing('', [], [])
    const files: BindsFileInfo[] = []
    const names: string[] = []
    for await (const [name, handle] of (this.bindings as FsaDir).entries()) {
      if (handle.kind !== 'file') continue
      names.push(name)
      const parsed = parseBindsName(name)
      if (!parsed) continue
      const f = await (handle as FileSystemFileHandle).getFile()
      files.push({ name, ...parsed, modified: new Date(f.lastModified).toISOString(), size: f.size })
    }
    const startName = pickStartPresetFile(names)
    const startPreset = startName ? parseStartPreset(await readText(this.bindings, startName)) : []
    return makeListing(this.bindings.name, files, startPreset)
  }

  async read(name: string): Promise<string> {
    if (!isSafeBindsName(name)) throw new Error(`Not a bindings file name: ${name}`)
    return readText(this.need(), name)
  }

  async write(name: string, content: string): Promise<void> {
    if (!isSafeBindsName(name)) throw new Error(`Not a bindings file name: ${name}`)
    const dir = this.need()
    if (Date.now() - this.lastAuto > 60_000) {
      if (this.backups) {
        await this.createBackup('before apply', 'auto-apply')
      } else {
        // No backup folder granted: keep the previous version beside the original, under a new
        // name each time (the game does the same with its own *.backup files).
        const previous = await readText(dir, name).catch(() => null)
        if (previous !== null) {
          const safety = uniqueName(`${name}.${backupId(new Date(), '')}.edhotas.backup`, await childNames(dir))
          await writeBytes(dir, safety, previous)
        }
      }
      this.lastAuto = Date.now()
    }
    await writeBytes(dir, name, content)
  }

  async readButtonMap(deviceId: string): Promise<string> {
    if (!isSafeDeviceId(deviceId)) throw new Error(`Bad device id: ${deviceId}`)
    try {
      const maps = await this.need().getDirectoryHandle(BUTTON_MAPS)
      return await readText(maps, `${deviceId}.buttonMap`)
    } catch {
      return ''
    }
  }

  async writeButtonMap(deviceId: string, content: string): Promise<void> {
    if (!isSafeDeviceId(deviceId)) throw new Error(`Bad device id: ${deviceId}`)
    const maps = await this.need().getDirectoryHandle(BUTTON_MAPS, { create: true })
    await writeBytes(maps, `${deviceId}.buttonMap`, content)
  }

  async createBackup(label: string, reason = 'manual'): Promise<BackupInfo> {
    const src = this.need()
    const files = await walk(src)
    const created = new Date()
    const manifestFor = (id: string): Manifest => ({
      id,
      created: created.toISOString(),
      label,
      reason,
      source: src.name,
      files: files.map((f) => ({ path: `Bindings/${f.path}`, size: f.file.size })),
    })
    const bytes = files.reduce((n, f) => n + f.file.size, 0)

    if (!this.backups) {
      // No backup folder granted: hand the user a zip instead. Each download has a unique name.
      const id = backupId(created, label)
      const entries: Record<string, Uint8Array> = {}
      for (const f of files) entries[`${id}/Bindings/${f.path}`] = new Uint8Array(await f.file.arrayBuffer())
      entries[`${id}/${MANIFEST}`] = new TextEncoder().encode(JSON.stringify(manifestFor(id), null, 2))
      downloadBlob(`ED-HOTAS-backup_${id}.zip`, zipSync(entries, { level: 6 }), 'application/zip')
      return { id, created: created.toISOString(), label, reason, fileCount: files.length, bytes, path: 'Downloads' }
    }

    // A new, uniquely named folder every time: existing backups are never touched.
    const id = uniqueName(backupId(created, label), await childNames(this.backups))
    const root = await this.backups.getDirectoryHandle(id, { create: true })
    try {
      for (const f of files) {
        const parts = f.path.split('/')
        const leaf = parts.pop()!
        const dir = await ensureDir(root, ['Bindings', ...parts].join('/'))
        await writeBytes(dir, leaf, new Uint8Array(await f.file.arrayBuffer()))
        const written = await (await dir.getFileHandle(leaf)).getFile()
        if (written.size !== f.file.size) throw new Error(`Backup of ${f.path} is incomplete.`)
      }
      await writeBytes(root, MANIFEST, JSON.stringify(manifestFor(id), null, 2))
    } catch (e) {
      // Remove only the partial folder we just created.
      await this.backups.removeEntry(id, { recursive: true }).catch(() => {})
      throw e
    }
    return {
      id,
      created: created.toISOString(),
      label,
      reason,
      fileCount: files.length,
      bytes,
      path: `${this.backups.name}/${id}`,
    }
  }

  async listBackups(): Promise<BackupInfo[]> {
    if (!this.backups) return []
    const out: BackupInfo[] = []
    for await (const [name, handle] of (this.backups as FsaDir).entries()) {
      if (handle.kind !== 'directory') continue
      try {
        const m = JSON.parse(await readText(handle as DirHandle, MANIFEST)) as Manifest
        out.push({
          id: name,
          created: m.created,
          label: m.label ?? '',
          reason: m.reason ?? 'manual',
          fileCount: m.files?.length ?? 0,
          bytes: (m.files ?? []).reduce((n, f) => n + (f.size ?? 0), 0),
          path: `${this.backups.name}/${name}`,
        })
      } catch {
        // Not one of our backups; leave it alone.
      }
    }
    return out.sort((a, b) => b.created.localeCompare(a.created))
  }

  async restoreBackup(id: string): Promise<void> {
    if (!this.backups) throw new Error('No backup folder connected.')
    const live = this.need()
    const root = await this.backups.getDirectoryHandle(id)
    const saved = await root.getDirectoryHandle('Bindings')
    await this.createBackup('before restore', 'auto-restore')
    for (const f of await walk(saved)) {
      const parts = f.path.split('/')
      const leaf = parts.pop()!
      const dir = await ensureDir(live, parts.join('/'))
      await writeBytes(dir, leaf, new Uint8Array(await f.file.arrayBuffer()))
    }
  }

  async openFolder(): Promise<void> {
    throw new Error('A web page cannot open folders. Use your file manager.')
  }
}
