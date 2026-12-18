// Picks the storage backend for the environment the app is running in.
import type { Backend } from './types'
import { createDesktopBackend, desktopAvailable } from './desktop'
import { FileBackend } from './file'
import { FolderBackend, folderAccessSupported } from './folder'

export type { Backend, BackendState, BackupInfo, BindsFileInfo, BindsListing } from './types'
export { FileBackend } from './file'
export { FolderBackend, folderAccessSupported } from './folder'
export { desktopAvailable } from './desktop'

export interface BackendSet {
  /** True inside the Wails desktop app. */
  desktop: boolean
  /** True when the browser can edit a folder in place (Chromium File System Access API). */
  folderSupported: boolean
  /** The backend in use right now. Swapped by connectFolder / useFile. */
  current: Backend
  folder: FolderBackend | null
  file: FileBackend
  /** A folder was granted on an earlier visit and only needs a one-click re-grant. */
  folderRemembered: boolean
}

/** Web without folder access: open a file, download the result. Nothing on disk is touched. */
export function fileOnlyBackends(): BackendSet {
  const file = new FileBackend()
  return { desktop: false, folderSupported: false, current: file, folder: null, file, folderRemembered: false }
}

/**
 * Desktop: the Wails backend, ready immediately.
 * Web: start on the file backend (nothing on disk is touched); if the user granted a folder on a
 * previous visit and the permission is still live, switch to it straight away.
 */
export async function initBackends(): Promise<BackendSet> {
  if (desktopAvailable()) {
    const file = new FileBackend()
    return { desktop: true, folderSupported: false, current: createDesktopBackend(), folder: null, file, folderRemembered: false }
  }
  if (!folderAccessSupported()) return fileOnlyBackends()
  const file = new FileBackend()
  const folder = new FolderBackend()
  const { remembered, needsPermission } = await folder.restore()
  const live = remembered && !needsPermission
  return {
    desktop: false,
    folderSupported: true,
    current: live ? folder : file,
    folder,
    file,
    folderRemembered: remembered && needsPermission,
  }
}
