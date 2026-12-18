// Desktop backend: a thin adapter over the generated Wails bindings (wailsjs/go/main/App).
// All file I/O, backups and game detection happen in Go; this file only reshapes values and
// turns Go errors (rejected promises carrying a string) into Error objects.

import * as App from '../../../wailsjs/go/main/App'
import type { api } from '../../../wailsjs/go/models'
import type { Backend, BackendState, BackupInfo, BindsFileInfo, BindsListing } from './types'
import { EventsOn } from '../../../wailsjs/runtime/runtime'

/** Mirrors CloseRequestedEvent in app.go. */
const CLOSE_REQUESTED_EVENT = 'window:close-requested'

interface WailsWindow {
  go?: { main?: { App?: unknown } }
}

/** True when running inside the Wails webview with the Go App bound. */
export function desktopAvailable(): boolean {
  if (typeof window === 'undefined') return false
  return Boolean((window as unknown as WailsWindow).go?.main?.App)
}

function toError(e: unknown): Error {
  if (e instanceof Error) return e
  let msg: string
  if (typeof e === 'string') msg = e
  else if (e && typeof e === 'object' && 'message' in e && typeof (e as { message: unknown }).message === 'string') {
    msg = (e as { message: string }).message
  } else {
    try {
      msg = JSON.stringify(e) ?? String(e)
    } catch {
      msg = String(e)
    }
  }
  msg = msg.trim()
  return new Error(msg ? msg.charAt(0).toUpperCase() + msg.slice(1) : 'Unknown desktop backend error')
}

async function call<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn()
  } catch (e) {
    throw toError(e)
  }
}

/** Generated Wails models, tolerating null/undefined anywhere (Go nil slices, zero values). */
type Raw<T> = { [K in keyof T]?: T[K] | null } | null | undefined

function state(s: Raw<api.BackendState>): BackendState {
  const c = s?.can ?? undefined
  return {
    kind: 'desktop',
    platform: s?.platform ?? '',
    bindingsDir: s?.bindingsDir ?? '',
    backupDir: s?.backupDir ?? '',
    gameRunning: Boolean(s?.gameRunning),
    can: {
      applyInPlace: Boolean(c?.applyInPlace),
      backups: Boolean(c?.backups),
      restore: Boolean(c?.restore),
      buttonMaps: Boolean(c?.buttonMaps),
      detectGame: Boolean(c?.detectGame),
      chooseDirs: Boolean(c?.chooseDirs),
      openFolder: Boolean(c?.openFolder),
    },
  }
}

function fileInfo(f: Raw<api.BindsFileInfo>): BindsFileInfo {
  return {
    name: f?.name ?? '',
    preset: f?.preset ?? '',
    major: f?.major ?? 0,
    minor: f?.minor ?? 0,
    modified: f?.modified ?? '',
    size: f?.size ?? 0,
  }
}

function listing(l: Raw<api.BindsListing>): BindsListing {
  return {
    dir: l?.dir ?? '',
    files: (l?.files ?? []).map(fileInfo),
    startPreset: [...(l?.startPreset ?? [])],
    active: l?.active ?? '',
  }
}

function backupInfo(b: Raw<api.BackupInfo>): BackupInfo {
  return {
    id: b?.id ?? '',
    created: b?.created ?? '',
    label: b?.label ?? '',
    reason: b?.reason ?? '',
    fileCount: b?.fileCount ?? 0,
    bytes: b?.bytes ?? 0,
    path: b?.path ?? '',
  }
}

/** Desktop only: native "Save as" for a PNG. Resolves to the saved path, or "" if cancelled. */
export async function saveImageDesktop(name: string, blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer())
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return (await call(() => App.SaveImage(name, btoa(binary)))) ?? ''
}

/** Desktop only: tell the window whether closing it should ask about unsaved edits. */
export function setDirtyDesktop(dirty: boolean): void {
  if (!desktopAvailable()) return
  try {
    void App.SetDirty(dirty).catch(() => {})
  } catch {
    // An older desktop build without SetDirty: closing simply does not ask.
  }
}

/** Desktop only: close the window now, without asking about unsaved edits again. */
export function closeWindowNow(): void {
  if (!desktopAvailable()) return
  void App.CloseNow().catch(() => {})
}

/**
 * Desktop only: the window was asked to close (its close button, Alt+F4, the taskbar) while it
 * holds unsaved edits. Go keeps it open and leaves the question to the app. Returns an unsubscribe.
 */
export function onCloseRequested(handler: () => void): () => void {
  if (!desktopAvailable()) return () => {}
  return EventsOn(CLOSE_REQUESTED_EVENT, handler)
}

export function createDesktopBackend(): Backend {
  return {
    state: () => call(App.State).then(state),
    chooseBindingsDir: () => call(App.ChooseBindingsDir).then(state),
    chooseBackupDir: () => call(App.ChooseBackupDir).then(state),
    list: () => call(App.List).then(listing),
    read: (name) => call(() => App.Read(name)).then((s) => s ?? ''),
    write: (name, content) => call(() => App.Write(name, content)),
    readButtonMap: (deviceId) => call(() => App.ReadButtonMap(deviceId)).then((s) => s ?? ''),
    writeButtonMap: (deviceId, content) => call(() => App.WriteButtonMap(deviceId, content)),
    createBackup: (label, reason) => call(() => App.CreateBackup(label ?? '', reason ?? 'manual')).then(backupInfo),
    listBackups: () => call(App.ListBackups).then((list) => (list ?? []).map(backupInfo)),
    restoreBackup: (id) => call(() => App.RestoreBackup(id)),
    openFolder: (path) => call(() => App.OpenFolder(path)),
  }
}
