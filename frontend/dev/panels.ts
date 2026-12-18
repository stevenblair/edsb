import { mount, tick } from 'svelte'
import '../src/style.css'
import { app } from '../src/lib/app/store.svelte'
import type { BackendState, BackupInfo } from '../src/lib/backend/types'
import PanelsHarness from './PanelsHarness.svelte'

const p = new URLSearchParams(location.search)
const view = p.get('view') ?? 'actions'
const width = Number(p.get('w') ?? 380)

const CAN_ALL = {
  applyInPlace: true,
  backups: true,
  restore: true,
  buttonMaps: true,
  detectGame: true,
  chooseDirs: true,
  openFolder: true,
}

function fakeState(kind: string): BackendState | null {
  if (kind === 'desktop')
    return {
      kind: 'desktop',
      platform: 'windows',
      bindingsDir: 'C:\\Users\\pilot\\AppData\\Local\\Frontier Developments\\Elite Dangerous\\Options\\Bindings',
      backupDir: 'C:\\Users\\pilot\\Documents\\ED Sidebinder\\Backups',
      gameRunning: false,
      can: CAN_ALL,
    }
  if (kind === 'folder' || kind === 'folder-nodir')
    return {
      kind: 'folder',
      platform: 'web',
      bindingsDir: 'Bindings',
      backupDir: kind === 'folder' ? 'ED backups' : '',
      gameRunning: false,
      can: { ...CAN_ALL, detectGame: false, openFolder: false },
    }
  return null
}

function fakeBackups(kind: string): BackupInfo[] {
  const now = Date.now()
  const at = (mins: number) => new Date(now - mins * 60_000).toISOString()
  const root = kind === 'desktop' ? 'C:\\Users\\pilot\\Documents\\ED Sidebinder\\Backups\\' : 'ED backups/'
  const files = kind === 'desktop' ? 14 : 6
  const mk = (mins: number, label: string, reason: string, bytes: number): BackupInfo => {
    const id = `${at(mins).slice(0, 19).replace(/[-:]/g, '').replace('T', '_')}_${label.replace(/\s+/g, '-') || reason}`
    return { id, created: at(mins), label, reason, fileCount: files, bytes, path: root + id }
  }
  return [
    mk(3, 'before apply', 'auto-apply', 412_330),
    mk(95, 'new throttle layout', 'manual', 409_118),
    mk(60 * 26, 'before restore', 'auto-restore', 401_002),
    mk(60 * 24 * 9, '', 'manual', 398_771),
  ]
}

async function setup() {
  const kind = p.get('backend') ?? ''
  if (view === 'start') {
    if (p.has('starting')) return
    await app.start()
    if (app.backends && p.has('desktop')) app.backends = { ...app.backends, desktop: true, folderSupported: false }
    if (p.has('err')) app.errorMessage = p.get('err')!
    app.status = 'empty'
    return
  }

  await app.start()
  await app.openSample()
  if (app.backends) {
    if (p.has('nofolder')) app.backends = { ...app.backends, folderSupported: false }
    if (p.has('remembered')) app.backends = { ...app.backends, folderRemembered: true }
  }

  if (p.has('edit')) {
    app.bind('UseShieldCell', { device: '231D0200', key: 'Joy_2' })
    app.unbind('FireChaffLauncher', 'secondary')
    app.setInverted('YawAxisRaw', false)
    app.bind('DeployHeatSink', { device: '231D0200', key: 'Joy_27' }, { slot: 'primary' })
    app.setDeadzone('ThrottleAxis', 0.05)
  }
  if (p.has('conflict')) {
    app.bind('UseShieldCell', { device: '4098BD64', key: 'Joy_54' }, { slot: 'secondary' })
  }

  const st = fakeState(kind)
  if (st) {
    app.backendState = st
    app.backups = fakeBackups(kind)
    app.refreshState = async () => {}
    app.refreshBackups = async () => {}
    if (kind === 'folder-nodir') app.backups = []
  }
  if (p.has('nobackups')) app.backups = []

  const realCheck = app.checkApply.bind(app)
  app.checkApply = async () => {
    const c = await realCheck()
    return { ...c, gameRunning: p.has('running') || c.gameRunning, changedOnDisk: p.has('ondisk') || c.changedOnDisk }
  }

  if (p.has('assign')) app.startAssign(p.get('assign')!, 'primary')
  if (p.has('nochanges')) app.discardChanges()

  if (view === 'apply' || view === 'backups' || view === 'settings' || view === 'help' || view === 'open') app.dialog = view
  if (view === 'toasts') {
    // Inserted directly so their timers do not expire during a screenshot.
    app.toasts = [
      { id: 101, kind: 'info', text: 'Reloaded from disk.' },
      { id: 102, kind: 'warn', text: 'Deploy Heat Sink: replaced Throttle · Boat switch Fwd.', action: { label: 'Undo', run: () => app.undo() } },
      { id: 103, kind: 'success', text: 'Saved to Custom.4.2.binds. Restart Elite Dangerous, or reopen its Controls menu, to load it.' },
      { id: 104, kind: 'error', text: 'Not applied. The file could not be written: access denied. Close any program that has it open and try again.' },
    ]
  }
}

mount(PanelsHarness, { target: document.getElementById('app')!, props: { view, width } })

await setup()
await tick()

// Drive the actions browser like a user would.
if (view === 'actions') {
  const q = p.get('q')
  const input = document.getElementById('actions-search') as HTMLInputElement | null
  // `tab=general|ship|srv|onfoot|all`: the list follows the situation chosen at the top.
  const tab = p.get('tab')
  if (tab) {
    app.context = tab as typeof app.context
    await tick()
  }
  for (const f of (p.get('filter') ?? '').split(',').filter(Boolean)) {
    const label: Record<string, string> = { hotas: 'On HOTAS', unbound: 'Unbound', changed: 'Changed', conflicts: 'Conflicts' }
    ;[...document.querySelectorAll<HTMLButtonElement>('.fchip')].find((b) => b.textContent?.trim().startsWith(label[f]))?.click()
  }
  if (q && input) {
    input.value = q
    input.dispatchEvent(new Event('input', { bubbles: true }))
  }
  if (p.has('scroll')) {
    await tick()
    document.querySelector('.list')?.scrollTo(0, Number(p.get('scroll')))
  }
}
