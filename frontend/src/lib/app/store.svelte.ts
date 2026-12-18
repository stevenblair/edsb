// Central application state. One instance (`app`) drives every screen.
// All edits go through `commit`, which gives undo/redo and keeps derived views in sync.
import {
  assignAxis,
  assignButton,
  bindInput,
  clearAllBindings,
  clearInput,
  describeKey,
  diffDocs,
  findConflicts,
  halfAxisKeys,
  isAxisKey,
  keyId,
  moveKey,
  parseBinds,
  serializeBinds,
  setAxisOptions,
  setToggle,
  swapSlots,
  usageIndex,
  validateDoc,
  validateXml,
} from '../core'
import type { BindingsDoc, ButtonBinding, Change, Conflict, KeyRef, Slot, Usage } from '../core/types'
import { CONTEXTS, actionMeta, contextsOf } from '../catalog'
import type { ActionMeta, ContextId } from '../catalog/types'
import { DEVICES, buttonMapEntries, buttonMapXml, deviceById, gameKey, gripKey, hardwareName, hardwareNameWithDevice, isKnownDevice, isSupportedDevice, parseButtonMap, resolveInput, setGripKey } from '../devices'
import { isGripId, type GripId } from '../devices/steam-controller-2'
import { KEYBOARD_DEVICE } from '../input/kbm-keys'
import type { ControlInput, DeviceControl, DeviceDef } from '../devices/types'
import type { ControlLabel, LabelTone } from '../three/types'
import { desktopAvailable, fileOnlyBackends, initBackends, type Backend, type BackendSet } from '../backend'
import type { BackendState, BackupInfo, BindsListing } from '../backend/types'
import sampleBinds from '../../assets/sample.binds?raw'
import { liveInput } from '../input/live.svelte'
import { diag } from '../input/desktop'
import { relatedOffer, type RelatedItem, type RelatedOffer } from './related'
import { rig } from './rig.svelte'
import { mobile } from './mobile.svelte'
import { GAMEPAD_DEVICE } from '../devices/xbox360'
import { padAngles, type TiltAngles, type TiltStick } from '../ship/tilt-steer'
import type { ShipKind } from '../three/ship'
import { applyLayout, builtinLayouts, frontierPadContextLayout, inputChanges, onRig, openedLayout, type InputChange, type Layout, type LayoutScope, type Skipped } from '../layouts'
import type { RigId } from '../devices/rigs'

export type Status = 'starting' | 'empty' | 'ready' | 'error'

/** A device's button names for the game's Controls menu (App.buttonMapStatus). */
export interface ButtonMapStatus {
  device: DeviceDef
  /** The game's file: none, the same as this app's, or different. */
  state: 'missing' | 'current' | 'different'
  /** What would be written: [ED key, name]. */
  names: [string, string][]
  /** The game's current name for each input whose name would change ('' when it has none). */
  now: Record<string, string>
}
/** 'all' shows every binding regardless of game situation. */
export type ViewContext = ContextId | 'all'

/** Whether a stored or linked value names a situation the app knows (prefs and links are not trusted). */
export function isViewContext(v: unknown): v is ViewContext {
  return v === 'all' || CONTEXTS.some((c) => c.id === v)
}
export interface Selection {
  deviceId: string
  controlId: string
}
export interface Toast {
  id: number
  kind: 'info' | 'success' | 'warn' | 'error'
  text: string
  /** Optional one-click follow-up, e.g. Undo. */
  action?: { label: string; run: () => void }
}

/** One binding of one physical input, ready to display. */
export interface InputBinding {
  /** The exact ED key bound (may be a Pos_/Neg_ half of the input's axis). */
  key: KeyRef
  /** '+' / '-' for half-axis bindings, else null. */
  half: '+' | '-' | null
  usage: Usage
  meta: ActionMeta
  /** True when the action is live in the context being viewed. */
  inContext: boolean
}

export interface ApplyCheck {
  /** Problems that block applying. */
  errors: string[]
  gameRunning: boolean
  /** The file on disk differs from what was loaded (the game or another tool rewrote it). */
  changedOnDisk: boolean
  changes: Change[]
}

/** A layout as it would land on the working copy: everything the preview shows. */
export interface LayoutPreview {
  layout: Layout
  scope: LayoutScope
  /** The working copy with the layout applied. Equal to the working copy when nothing changes. */
  doc: BindingsDoc
  /** Per input: what leaves and what arrives. */
  inputs: InputChange[]
  /** Every change, worded as in the apply review. */
  changes: Change[]
  /** Bindings of the layout that could not be placed. */
  skipped: Skipped[]
  /** Clashes on the stick and throttle that it would bring (with bindings in situations it leaves alone). */
  conflicts: Conflict[]
}

const PREFS_KEY = 'ed-hotas:prefs'
const HISTORY_LIMIT = 200

/**
 * The game controller has a bindings file of its own, apart from the one the stick and throttle
 * (and keyboard and mouse) use: a clean set of controls, nothing to share slots with. This is its
 * preset name (the file is "<name>.<major>.<minor>.binds"); in the game it is chosen like any
 * preset, in the Controls menu.
 */
export const PAD_PRESET = 'XboxController'
/** The same for the Steam Controller: a file of its own, though the game sees the same GamePad. */
export const STEAM_PRESET = 'SteamController'

/** Which file is open: the controller's own, or the one the other rigs share. */
type FileKind = 'main' | 'pad' | 'steam'

/** The preset name (and file stem) of each controller's own file. */
const PRESET_OF: Record<Exclude<FileKind, 'main'>, string> = { pad: PAD_PRESET, steam: STEAM_PRESET }

/** An open file with its edits and history, set aside while the other kind is in view. */
interface FileSession {
  kind: FileKind
  fileName: string
  originalXml: string
  baseDoc: BindingsDoc
  doc: BindingsDoc
  undoStack: { doc: BindingsDoc; what: string }[]
  redoStack: { doc: BindingsDoc; what: string }[]
  newFile: boolean
}

const kindOfRig = (id: RigId): FileKind => (id === 'pad' || id === 'steam' ? id : 'main')

function loadPrefs(): Record<string, unknown> {
  try {
    return JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}')
  } catch {
    return {}
  }
}

function errText(e: unknown): string {
  return e instanceof Error ? e.message : String(e)
}

const ALL_CONTEXT_IDS = CONTEXTS.map((c) => c.id)

/**
 * Contexts used for clash detection. Some game situations overlap: "general" actions are live
 * everywhere, and landing overrides are live while flying the ship.
 */
export function conflictContexts(action: string): string[] {
  const own = contextsOf(action)
  if (own.includes('general')) return ALL_CONTEXT_IDS
  // The SRV turret view has its own aiming axes; sharing a stick axis with steering is normal.
  if (/^BuggyTurret(Yaw|Pitch)/.test(action)) return ['srv-turret']
  return own
}

/** Hardware-aware key name: "Stick · A4 hat up", falling back to "Key F", "Joy 22". */
export function keyLabel(k: KeyRef | null | undefined): string {
  if (!k) return 'Unbound'
  return hardwareNameWithDevice(k) ?? describeKey(k)
}

/** Key name without the device prefix, for use where the device is already obvious. */
export function keyLabelShort(k: KeyRef | null | undefined): string {
  if (!k) return 'Unbound'
  return hardwareName(k) ?? describeKey(k)
}

class AppStore {
  // --- environment ---------------------------------------------------------------------------
  status = $state<Status>('starting')
  errorMessage = $state('')
  backends = $state.raw<BackendSet | null>(null)
  backendState = $state.raw<BackendState | null>(null)
  listing = $state.raw<BindsListing | null>(null)
  backups = $state.raw<BackupInfo[]>([])
  busy = $state('')

  // --- document ------------------------------------------------------------------------------
  fileName = $state('')
  /** Text of the file as last read from / written to storage. */
  originalXml = $state.raw('')
  /** Parsed state of originalXml: what the game has now. */
  baseDoc = $state.raw<BindingsDoc | null>(null)
  /** Working copy with the user's unsaved edits. */
  doc = $state.raw<BindingsDoc | null>(null)
  private undoStack = $state.raw<{ doc: BindingsDoc; what: string }[]>([])
  private redoStack = $state.raw<{ doc: BindingsDoc; what: string }[]>([])
  /** The open file is the controller's own, or the shared one. */
  fileKind = $state<FileKind>('main')
  /** The open file is not on disk yet (the controller's, just started): Apply creates it. */
  newFile = $state(false)
  /** The other kind of file, with its unsaved edits, while this one is in view. */
  private parked = $state.raw<ReadonlyMap<FileKind, FileSession>>(new Map())
  private switching = false

  // --- view ----------------------------------------------------------------------------------
  context = $state<ViewContext>('ship')
  selection = $state<Selection | null>(null)
  hovered = $state<Selection | null>(null)
  /** Which device(s) the 3D view frames. */
  focus = $state<'all' | string>('all')
  labelMode = $state<'bound' | 'all' | 'selected' | 'none'>('bound')
  /** Settings: show the frames-per-second counter on the 3D view. */
  showFps = $state(false)
  /** Settings: show the Mandalay beyond the HOTAS, flying to the controls. */
  showShip = $state(true)
  /** Settings: which ship flies there (three/ship.ts SHIP_KINDS). Saved. */
  shipKind = $state<ShipKind>('mandalay')
  /**
   * Tilting the Steam Controller steers the ship preview as this stick (ship/tilt-steer.ts), as
   * Steam's gyro set to that stick would steer the game. Off unless chosen (saved).
   */
  tiltStick = $state<TiltStick>('off')
  /**
   * The throttle's two levers move together when one is worked on the model with the right mouse
   * button, as with the lever lock engaged (DeviceDef.pairedLevers). On unless turned off (saved).
   */
  leversLocked = $state(true)
  /** How the controller was held when tilt steering was levelled; null: level at the next reading. */
  tiltLevel = $state.raw<TiltAngles | null>(null)
  toasts = $state<Toast[]>([])
  private toastSeq = 0
  /** Which modal dialog is open. */
  dialog = $state<'none' | 'apply' | 'backups' | 'settings' | 'help' | 'open' | 'files' | 'close'>('none')
  /** The Settings dialog's tab. */
  settingsTab = $state<'devices' | 'lights' | 'view'>('devices')
  /** The Help dialog's tab. */
  helpTab = $state<'basics' | 'shortcuts' | 'check'>('basics')
  /** Desktop: the review dialog was opened from "Unsaved changes" on closing; applying closes the window. */
  closeAfterApply = $state(false)
  /**
   * Left side panel: the list of hardware controls, or ED's full action list. 'layouts' is not a
   * tab of its own: "Start from a layout" (the file menu, the overview) shows the layouts there.
   */
  sideTab = $state<'controls' | 'actions' | 'layouts'>('controls')
  /** The tab "Start from a layout" was opened from, to go back to. */
  private layoutsFrom: 'controls' | 'actions' = 'controls'
  /** The left side panel is shown (it folds away to give the 3D view the room). Saved. */
  sideOpen = $state(true)
  /** The right (details) panel is shown; it folds away like the left one. Saved. */
  detailsOpen = $state(true)
  /** The hardware list's quick filter: every control, only bound ones, or only free ones (in the situation shown). */
  controlFilter = $state<'all' | 'bound' | 'free'>('all')
  /**
   * "Pick a control" mode, started from the action list: the next input the user chooses on the
   * hardware gets bound to this action.
   */
  assigning = $state<{ action: string; slot?: Slot } | null>(null)
  /**
   * The input whose action picker is open in the inspector (the reverse of `assigning`).
   * `key` is the input's ED key, or a Pos_/Neg_ half of an analogue input.
   */
  picking = $state<{ deviceId: string; key: string } | null>(null)
  /**
   * "Fill in the rest": what else could go on the control that just got a binding. Made for one
   * state of the document; any other edit (or an undo) withdraws it.
   */
  private related = $state.raw<{ offer: RelatedOffer; doc: BindingsDoc } | null>(null)
  readonly relatedOffer = $derived(this.related && this.related.doc === this.doc ? this.related.offer : null)
  /** The layout being previewed (left panel, Layouts) and how much of it. */
  layoutChoice = $state<{ id: string; scope: LayoutScope; rig: RigId } | null>(null)
  /** Live input was off and was turned on just for a capture: turned off again afterwards. */
  private captureStartedInput = false
  /** The file on disk as the review screen (checkApply) saw it; apply() checks it has not changed since. */
  private reviewedDisk: { name: string; xml: string } | null = null

  constructor() {
    const p = loadPrefs()
    if (isViewContext(p.context)) this.context = p.context
    this.loadViewPrefs(mobile.on, p)
    if (typeof p.showFps === 'boolean') this.showFps = p.showFps
    if (p.shipKind === 'mandalay' || p.shipKind === 'sidewinder') this.shipKind = p.shipKind
    if (typeof p.sideOpen === 'boolean') this.sideOpen = p.sideOpen
    if (typeof p.detailsOpen === 'boolean') this.detailsOpen = p.detailsOpen
    if (p.tiltStick === 'left' || p.tiltStick === 'right') this.tiltStick = p.tiltStick
    if (typeof p.leversLocked === 'boolean') this.leversLocked = p.leversLocked
    if (p.steamGrips && typeof p.steamGrips === 'object')
      for (const [id, key] of Object.entries(p.steamGrips as Record<string, unknown>))
        if (isGripId(id) && typeof key === 'string') setGripKey(id, key)
  }

  /** Bumped when a grip button's key changes, so that what reads the bindings reads them again. */
  private gripRev = $state(0)

  /** The keyboard key Steam sends for a Steam Controller grip button (Key_Numpad_Divide…). */
  gripKey(id: GripId): string {
    void this.gripRev
    return gripKey(id)
  }

  /**
   * Change the key Steam sends for a grip button. The actions on the grip go with it: they move
   * from the old key to the new one (one undoable change). Saved with the preferences.
   */
  setGripKey(id: GripId, key: string): boolean {
    const old = gripKey(id)
    if (old === key || !setGripKey(id, key)) return false
    try {
      const prev = loadPrefs().steamGrips
      localStorage.setItem(PREFS_KEY, JSON.stringify({ ...loadPrefs(), steamGrips: { ...(prev && typeof prev === 'object' ? prev : {}), [id]: key } }))
    } catch {
      // Preferences are a convenience only.
    }
    this.gripRev++
    const from = { device: KEYBOARD_DEVICE, key: old }
    if (this.doc && (this.usage.get(keyId(from))?.length ?? 0) > 0)
      this.attempt(`Move ${id.toUpperCase()} to ${describeKey({ device: KEYBOARD_DEVICE, key })}`, (doc) => moveKey(doc, from, { device: KEYBOARD_DEVICE, key }))
    return true
  }

  /** Steer the ship preview by tilting, as `stick` (or not). Levels at the controller's next reading. */
  setTiltStick(stick: TiltStick): void {
    this.tiltStick = stick
    this.tiltLevel = null
    this.savePrefs()
  }

  /** Take how the controller is held now as level for tilt steering. */
  levelTilt(): void {
    this.tiltLevel = padAngles(this.input.poses[GAMEPAD_DEVICE])
  }

  /** The labels and ship choices below were read for the phone layout (they are kept apart). */
  private viewPrefsMobile = false

  /**
   * Labels and the ship are remembered separately for the phone layout (app/mobile), where they
   * start as "Selected only" and off: forty callouts and a ship do not fit a phone's view.
   */
  loadViewPrefs(onPhone: boolean, p: Record<string, unknown> = loadPrefs()): void {
    this.viewPrefsMobile = onPhone
    const lm = onPhone ? p.mobileLabelMode : p.labelMode
    const ship = onPhone ? p.mobileShowShip : p.showShip
    this.labelMode = typeof lm === 'string' ? (lm as typeof this.labelMode) : onPhone ? 'selected' : 'bound'
    this.showShip = typeof ship === 'boolean' ? ship : !onPhone
  }

  savePrefs(): void {
    try {
      const view = this.viewPrefsMobile ? { mobileLabelMode: this.labelMode, mobileShowShip: this.showShip } : { labelMode: this.labelMode, showShip: this.showShip }
      // Merge: other modules (live input) keep their own keys in the same entry.
      localStorage.setItem(
        PREFS_KEY,
        JSON.stringify({ ...loadPrefs(), context: this.context, ...view, showFps: this.showFps, shipKind: this.shipKind, sideOpen: this.sideOpen, detailsOpen: this.detailsOpen, tiltStick: this.tiltStick, leversLocked: this.leversLocked }),
      )
    } catch {
      // Preferences are a convenience only.
    }
  }

  /** Live hardware input (capture backend, active keys, monitor log). */
  readonly input = liveInput

  // --- derived -------------------------------------------------------------------------------
  /** Which rig is in view (stick and throttle, or keyboard and mouse) and the switch between them. */
  readonly rig = rig
  /** The devices in view: those of that rig. */
  get devices(): DeviceDef[] {
    return rig.devices
  }
  readonly isDesktop = $derived(this.backends?.desktop ?? false)
  /** Showing the bundled sample rather than the user's own bindings. */
  readonly isSample = $derived(this.backendState?.kind === 'file' && (this.backends?.file.isSample ?? false))
  readonly canUndo = $derived(this.undoStack.length > 0)
  readonly canRedo = $derived(this.redoStack.length > 0)
  readonly undoLabel = $derived(this.undoStack.at(-1)?.what ?? '')
  readonly redoLabel = $derived(this.redoStack.at(-1)?.what ?? '')

  readonly usage = $derived(this.doc ? usageIndex(this.doc) : new Map<string, Usage[]>())
  readonly changes = $derived<Change[]>(
    this.doc && this.baseDoc && this.doc !== this.baseDoc ? diffDocs(this.baseDoc, this.doc, keyLabel) : [],
  )
  readonly dirty = $derived(this.changes.length > 0)
  /** The file set aside (the other rig's) has edits not applied to the game: its name, else ''. */
  readonly parkedDirtyFile = $derived(
    [...this.parked.values()]
      .filter((p) => p.doc !== p.baseDoc && diffDocs(p.baseDoc, p.doc, keyLabel).length)
      .map((p) => p.fileName)
      .join(', '),
  )
  readonly conflicts = $derived<Conflict[]>(this.doc ? findConflicts(this.doc, conflictContexts) : [])
  /** Conflicts that involve the stick or throttle, and those on the keyboard and mouse while they are the rig in view. */
  readonly hotasConflicts = $derived.by(() => {
    void this.gripRev
    // A keyboard key a Steam Controller grip sends counts as the controller's while it is in view.
    return this.conflicts.filter((c) => isSupportedDevice(c.key.device) || rig.has(c.key.device) || rig.has(resolveInput(c.key)?.device.id ?? ''))
  })
  /** Devices referenced by the file that this app has no model for. */
  readonly unknownDevices = $derived.by(() => {
    const seen = new Set<string>()
    for (const id of this.usage.keys()) {
      const device = id.slice(0, id.indexOf(':'))
      if (!isKnownDevice(device)) seen.add(device)
    }
    return [...seen]
  })

  /** Contexts with at least one binding on the devices in view, in catalogue order, with counts. */
  readonly contextCounts = $derived.by(() => {
    const counts = new Map<ContextId, number>()
    for (const [id, uses] of this.usage) {
      if (!rig.has(id.slice(0, id.indexOf(':')))) continue
      for (const u of uses) for (const c of contextsOf(u.action)) counts.set(c, (counts.get(c) ?? 0) + 1)
    }
    return CONTEXTS.map((c) => ({ ...c, count: counts.get(c.id) ?? 0 }))
  })

  /**
   * The layouts to start from, for the rig in view: the file as opened, then the built-in ones (the
   * original and the recommended ones for the stick and throttle, the game's own preset for the
   * keyboard and mouse).
   */
  readonly layouts = $derived<Layout[]>(this.baseDoc ? [openedLayout(this.baseDoc, rig.id), ...builtinLayouts(rig.id)] : builtinLayouts(rig.id))

  /** The chosen layout applied to the working copy, without committing it. */
  readonly layoutPreview = $derived.by<LayoutPreview | null>(() => {
    const c = this.layoutChoice
    if (!c || !this.doc) return null
    // A layout chosen for the other rig is not previewed on this one (both have "Your file as opened").
    if (c.rig !== rig.id) return null
    const layout = this.layouts.find((l) => l.id === c.id)
    if (!layout) return null
    const res = applyLayout(this.doc, layout, c.scope)
    const same = res.doc === this.doc
    // Only clashes the layout would bring: the ones the file already has are not its doing.
    const sig = (x: Conflict) => `${keyId(x.key)}|${[...x.actions].sort().join(',')}`
    const had = new Set(this.hotasConflicts.map(sig))
    return {
      layout,
      scope: c.scope,
      doc: res.doc,
      inputs: same ? [] : inputChanges(this.doc, res.doc, layout.rig),
      changes: same ? [] : diffDocs(this.doc, res.doc, keyLabel),
      skipped: res.skipped,
      conflicts: same ? [] : findConflicts(res.doc, conflictContexts).filter((x) => onRig(layout.rig, x.key.device) && !had.has(sig(x))),
    }
  })

  /** Callouts for the 3D view, for the current context. A previewed layout shows as a diff. */
  readonly labels = $derived.by<ControlLabel[]>(() => {
    const pv = this.layoutPreview
    const proposed = pv && pv.doc !== this.doc ? usageIndex(pv.doc) : null
    const linesOf = (deviceId: string, control: DeviceControl, usage: Map<string, Usage[]>) => {
      const lines: (ControlLabel['lines'][number] & { id: string })[] = []
      const seen = new Set<string>()
      for (const input of control.inputs) {
        for (const b of this.bindingsOfInput(deviceId, input, usage)) {
          if (!b.inContext) continue
          const glyph = b.half ? `${input.glyph ?? input.label}${b.half === '+' ? '+' : '−'}` : (input.glyph ?? '')
          const text = b.usage.asModifier ? `${b.meta.short} (held)` : b.meta.short
          const id = `${glyph}|${text}`
          if (seen.has(id)) continue
          seen.add(id)
          lines.push({ id, glyph, text, tone: b.meta.tone as LabelTone })
        }
      }
      return lines
    }
    const out: ControlLabel[] = []
    for (const device of this.devices) {
      for (const control of device.controls) {
        const now = linesOf(device.id, control, this.usage)
        const label: ControlLabel = { deviceId: device.id, controlId: control.id, title: control.name, lines: [] }
        if (!proposed) label.lines = now.map(({ glyph, text, tone }) => ({ glyph, text, tone }))
        else {
          // What the control would do, with what arrives and what goes marked. The changes come
          // first, so that a callout squeezed down to one line still shows one.
          const next = linesOf(device.id, control, proposed)
          const had = new Set(now.map((l) => l.id))
          const has = new Set(next.map((l) => l.id))
          for (const { id, glyph, text, tone } of next) if (!had.has(id)) label.lines.push({ glyph, text, tone, change: 'added' })
          for (const { id, glyph, text, tone } of now) if (!has.has(id)) label.lines.push({ glyph, text, tone, change: 'removed' })
          if (label.lines.length) label.changed = true
          for (const { id, glyph, text, tone } of next) if (had.has(id)) label.lines.push({ glyph, text, tone })
        }
        out.push(label)
      }
    }
    return out
  })

  readonly selectedControl = $derived.by<{ device: DeviceDef; control: DeviceControl } | null>(() => {
    if (!this.selection) return null
    const device = deviceById(this.selection.deviceId)
    const control = device?.controls.find((c) => c.id === this.selection!.controlId)
    return device && control ? { device, control } : null
  })

  // --- lookups -------------------------------------------------------------------------------
  inContext(action: string): boolean {
    if (this.context === 'all') return true
    const own = contextsOf(action)
    // "general" actions (pause, mic mute…) are live in every situation.
    return own.includes(this.context) || own.includes('general')
  }

  /** Every binding on one physical input (an analogue input also reports its +/- halves). */
  bindingsOfInput(deviceId: string, input: ControlInput, usage: Map<string, Usage[]> = this.usage): InputBinding[] {
    void this.gripRev
    // A Steam Controller grip button is bound as the keyboard key Steam sends for it.
    const device = input.bind?.device ?? deviceId
    const keys: { key: string; half: '+' | '-' | null }[] = [{ key: input.bind?.key ?? input.key, half: null }]
    if (input.type === 'analog' && isAxisKey(input.key)) {
      const [pos, neg] = halfAxisKeys(input.key)
      keys.push({ key: pos, half: '+' }, { key: neg, half: '-' })
    }
    const out: InputBinding[] = []
    for (const { key, half } of keys) {
      const ref = { device, key }
      for (const u of usage.get(keyId(ref)) ?? []) {
        out.push({ key: ref, half, usage: u, meta: actionMeta(u.action), inContext: this.inContext(u.action) })
      }
    }
    return out
  }

  /** Every binding of one exact ED key (a button, POV direction, axis or Pos_/Neg_ half). */
  bindingsOfKey(key: KeyRef): InputBinding[] {
    void this.gripRev
    const k = gameKey(key)
    const half = k.key.startsWith('Pos_') ? '+' : k.key.startsWith('Neg_') ? '-' : null
    return (this.usage.get(keyId(k)) ?? []).map((usage) => ({
      key: k,
      half,
      usage,
      meta: actionMeta(usage.action),
      inContext: this.inContext(usage.action),
    }))
  }

  /** How many bindings a control has in total and in the current context. */
  controlCounts(deviceId: string, control: DeviceControl): { total: number; inContext: number } {
    let total = 0
    let inContext = 0
    for (const input of control.inputs)
      for (const b of this.bindingsOfInput(deviceId, input)) {
        total++
        if (b.inContext) inContext++
      }
    return { total, inContext }
  }

  conflictsFor(key: KeyRef): Conflict[] {
    void this.gripRev
    const k = gameKey(key)
    return this.conflicts.filter((c) => c.key.device === k.device && c.key.key === k.key)
  }

  // --- startup and loading -------------------------------------------------------------------
  async start(): Promise<void> {
    try {
      this.backends = await initBackends()
      await this.refreshState()
      const s = this.backendState!
      const opened = (s.kind === 'desktop' || s.kind === 'folder') && !!s.bindingsDir && (await this.loadActive())
      if (!opened) await this.startEmpty()
    } catch (e) {
      this.fail(e)
    }
  }

  /**
   * Nothing of the user's could be opened at start. The desktop app says so (its Bindings folder
   * was not found). The website opens the bundled sample, so a visitor lands in the app itself;
   * their own file or folder is one click away under Open in the top bar.
   */
  private async startEmpty(): Promise<void> {
    if (this.backends?.desktop ?? desktopAvailable()) {
      this.status = 'empty'
      return
    }
    const why = this.errorMessage
    this.backends ??= fileOnlyBackends()
    if ((await this.openSample()) && why) this.toast('info', `${why} Showing the sample bindings instead.`)
  }

  private recovering = false

  private fail(e: unknown): void {
    this.errorMessage = errText(e)
    this.toast('error', this.errorMessage)
    if (this.doc) {
      this.status = 'ready'
      return
    }
    // No document yet: the desktop app shows its "not found" screen, the website the sample.
    if (this.recovering || (this.backends?.desktop ?? desktopAvailable())) {
      this.status = 'empty'
      return
    }
    this.recovering = true
    this.errorMessage = ''
    void this.startEmpty().finally(() => (this.recovering = false))
  }

  async refreshState(): Promise<void> {
    if (!this.backends) return
    this.backendState = await this.backends.current.state()
  }

  /**
   * Read the folder listing and open the file the game will load. False when the folder has no
   * such file; errorMessage then says why and the document that was open stays open.
   */
  async loadActive(): Promise<boolean> {
    const b = this.backends!.current
    this.busy = 'Reading bindings…'
    try {
      const listing = await b.list()
      if (!listing.active) {
        this.errorMessage = listing.files.length
          ? 'The game is set to a built-in preset. Change any binding once in game to create a Custom preset, then reload.'
          : 'No .binds files found in that folder.'
        return false
      }
      this.listing = listing
      // A fresh start from the folder: anything set aside goes, then the controller's own file
      // comes into view if the controller is.
      this.parked = new Map()
      await this.openFile(listing.active)
      void this.followRig(rig.id)
      return true
    } finally {
      this.busy = ''
    }
  }

  /** A folder had nothing to open: go back to the backend the open document came from. */
  private async backTo(prev: Backend, say = true): Promise<void> {
    const set = this.backends!
    if (!set.desktop) set.current = prev
    await this.refreshState().catch(() => {})
    if (!this.doc) await this.startEmpty()
    else if (say && this.errorMessage) this.toast('error', this.errorMessage)
  }

  async openFile(name: string): Promise<void> {
    const xml = await this.backends!.current.read(name)
    const doc = parseBinds(xml)
    this.fileName = name
    this.originalXml = xml
    this.baseDoc = doc
    this.doc = doc
    this.undoStack = []
    this.redoStack = []
    this.fileKind = doc.presetName === PAD_PRESET ? 'pad' : doc.presetName === STEAM_PRESET ? 'steam' : 'main'
    this.newFile = false
    this.errorMessage = ''
    this.status = 'ready'
    await this.refreshState()
    void this.refreshBackups()
  }

  private capture(): FileSession | null {
    if (!this.doc || !this.baseDoc) return null
    return {
      kind: this.fileKind,
      fileName: this.fileName,
      originalXml: this.originalXml,
      baseDoc: this.baseDoc,
      doc: this.doc,
      undoStack: this.undoStack,
      redoStack: this.redoStack,
      newFile: this.newFile,
    }
  }

  private restore(s: FileSession): void {
    this.fileName = s.fileName
    this.originalXml = s.originalXml
    this.baseDoc = s.baseDoc
    this.doc = s.doc
    this.undoStack = s.undoStack
    this.redoStack = s.redoStack
    this.fileKind = s.kind
    this.newFile = s.newFile
  }

  /**
   * Open the file that belongs to the rig in view: the game controller has its own (made clean
   * from the game's console preset the first time), the stick and throttle and the keyboard and
   * mouse share the other. The file not in view keeps its unsaved edits and history.
   */
  async followRig(id: RigId): Promise<void> {
    const want = kindOfRig(id)
    if (this.switching || this.status !== 'ready' || !this.doc || want === this.fileKind) return
    this.switching = true
    try {
      const here = this.capture()
      const waiting = this.parked.get(want)
      if (waiting) this.restore(waiting)
      else if (want !== 'main') await this.openPadFile(want)
      else if (this.listing?.active) await this.openFile(this.listing.active)
      else return
      const parked = new Map(this.parked)
      parked.delete(want)
      if (here) parked.set(here.kind, here)
      this.parked = parked
      this.layoutChoice = null
      this.selection = null
      this.related = null
      diag(`file: ${this.fileName} for ${id}${this.newFile ? ' (new)' : ''}; set aside: ${here?.fileName ?? 'none'}`)
    } catch (e) {
      this.fail(e)
    } finally {
      this.switching = false
    }
  }

  /** A controller's own file: the newest on disk, else a new one started from the game's preset. */
  private async openPadFile(kind: Exclude<FileKind, 'main'>): Promise<void> {
    const name = PRESET_OF[kind]
    const b = this.backends!.current
    try {
      this.listing = await b.list()
    } catch {
      // Keep the listing there was.
    }
    const own = this.listing?.files.find((f) => f.preset === name)
    if (own) {
      await this.openFile(own.name)
      return
    }
    // A new file: the shared one's structure and options, every binding cleared, under its own
    // preset name; then the game's console preset (everything on the controller) as an edit, so
    // that Apply creates the file.
    const template = this.originalXml
    const clean = { ...clearAllBindings(parseBinds(template)), presetName: name }
    const xml = serializeBinds(clean, template)
    const base = parseBinds(xml)
    this.fileName = `${name}.${base.majorVersion}.${base.minorVersion}.binds`
    this.originalXml = xml
    this.baseDoc = base
    this.doc = base
    this.undoStack = []
    this.redoStack = []
    this.fileKind = kind
    this.newFile = true
    const preset = frontierPadContextLayout()
    this.commit(applyLayout(base, preset, 'all').doc, `Start from ${preset.name}`)
    this.toast(
      'info',
      `The ${rig.rig.name} has its own bindings file, ${this.fileName}, started from the game's ${preset.name} preset. Apply to game creates it; choose “${name}” in the game's Controls menu to use it.`,
    )
  }

  /**
   * Desktop: native folder picker. Browser: grant the Bindings folder.
   * True when a bindings file from the chosen folder is now open.
   */
  async chooseBindingsDir(): Promise<boolean> {
    const set = this.backends!
    const prev = set.current
    try {
      if (!set.desktop && set.folder) set.current = set.folder
      this.backendState = await set.current.chooseBindingsDir()
      // An empty folder name means the picker was cancelled before any folder was connected.
      const picked = !!this.backendState.bindingsDir
      if (picked && (await this.loadActive())) return true
      if (set.desktop && !this.doc) this.status = 'empty'
      else await this.backTo(prev, picked)
    } catch (e) {
      if (!set.desktop) set.current = prev
      await this.refreshState().catch(() => {})
      this.fail(e)
    }
    return false
  }

  /** Browser: re-grant the folder remembered from a previous visit. True when its file is now open. */
  async reconnectFolder(): Promise<boolean> {
    const set = this.backends!
    const prev = set.current
    try {
      if (!set.folder || !(await set.folder.reconnect())) return false
      set.current = set.folder
      set.folderRemembered = false
      await this.refreshState()
      if (await this.loadActive()) return true
      await this.backTo(prev)
    } catch (e) {
      set.current = prev
      await this.refreshState().catch(() => {})
      this.fail(e)
    }
    return false
  }

  /** Browser: open a .binds file the user picked or dropped. True when it is now open. */
  async openLocalFile(file: File): Promise<boolean> {
    try {
      const text = await file.text()
      parseBinds(text)
      const set = this.backends!
      set.current = set.file
      const name = set.file.load(file.name, text)
      await this.refreshState()
      this.listing = await set.file.list()
      this.parked = new Map()
      await this.openFile(name)
      void this.followRig(rig.id)
      return true
    } catch (e) {
      this.fail(new Error(`That file could not be read as Elite Dangerous bindings. ${errText(e)}`))
      return false
    }
  }

  /** Explore the app with the bundled example bindings. Nothing on disk is touched. */
  async openSample(): Promise<boolean> {
    try {
      const set = this.backends!
      set.current = set.file
      const name = set.file.load('Custom.4.2.binds', sampleBinds, { sample: true })
      await this.refreshState()
      this.listing = await set.file.list()
      this.parked = new Map()
      await this.openFile(name)
      void this.followRig(rig.id)
      return true
    } catch (e) {
      this.fail(e)
      return false
    }
  }

  /** Re-read the file from storage, discarding unsaved edits. */
  async reload(): Promise<void> {
    try {
      if (await this.loadActive()) this.toast('info', 'Reloaded from disk.')
      else if (this.errorMessage) this.toast('error', this.errorMessage)
    } catch (e) {
      this.fail(e)
    }
  }

  // --- editing -------------------------------------------------------------------------------
  private commit(next: BindingsDoc, what: string): void {
    if (!this.doc || next === this.doc) return
    this.undoStack = [...this.undoStack.slice(-HISTORY_LIMIT + 1), { doc: this.doc, what }]
    this.redoStack = []
    this.doc = next
  }

  private attempt(what: string, fn: (doc: BindingsDoc) => BindingsDoc): boolean {
    if (!this.doc) return false
    try {
      this.commit(fn(this.doc), what)
      return true
    } catch (e) {
      this.toast('error', errText(e))
      return false
    }
  }

  /**
   * Bind a physical input to an action. Picks a free slot; if both slots are taken it replaces
   * one and offers Undo. `key` may be a button, POV direction, axis, or Pos_/Neg_ half-axis key.
   */
  bind(action: string, input: KeyRef, opts: { slot?: Slot; modifiers?: KeyRef[]; hold?: boolean } = {}): boolean {
    if (!this.doc) return false
    const meta = actionMeta(action)
    // A Steam Controller grip button (as live input or the inspector names it) is its keyboard key.
    const key = gameKey(input)
    try {
      const binding: KeyRef & Partial<ButtonBinding> = { ...key }
      if (meta.kind === 'button') {
        binding.modifiers = (opts.modifiers ?? []).map(gameKey)
        if (opts.hold) binding.hold = true
      }
      const res = bindInput(this.doc, action, binding, opts.slot ? { slot: opts.slot } : undefined)
      if (res.doc === this.doc) {
        this.toast('info', `${meta.label} is already on ${keyLabelShort(key)}.`)
        return false
      }
      this.commit(res.doc, `Bind ${meta.label}`)
      // With a held modifier the rest of the control is anybody's guess: no offer.
      const offer = opts.modifiers?.length || opts.hold ? null : relatedOffer(res.doc, action, key)
      this.related = offer ? { offer, doc: res.doc } : null
      diag(`bind ${action} on ${key.device}:${key.key}; offer: ${offer ? offer.items.map((i) => `${i.action}@${i.key.key}`).join(' ') : 'none'}`)
      if (res.displaced) {
        this.toast('warn', `${meta.label}: replaced ${keyLabel(res.displaced)}.`, this.undoOffer())
      }
      return true
    } catch (e) {
      this.toast('error', errText(e))
      return false
    }
  }

  /** Clear one slot of an action. */
  unbind(action: string, slot: Slot | 'axis'): boolean {
    const label = actionMeta(action).label
    return this.attempt(`Unbind ${label}`, (doc) =>
      slot === 'axis' ? assignAxis(doc, action, null) : assignButton(doc, action, slot, null),
    )
  }

  /** Remove every binding that uses this input. */
  clearKey(key: KeyRef): boolean {
    return this.attempt(`Clear ${keyLabelShort(key)}`, (doc) => clearInput(doc, gameKey(key)))
  }

  /** Remove every binding on every input of a control. */
  clearControl(deviceId: string, control: DeviceControl): boolean {
    return this.attempt(`Clear ${control.name}`, (doc) =>
      control.inputs.reduce((d, input) => clearInput(d, input.bind ?? { device: deviceId, key: input.key }), doc),
    )
  }

  setInverted(action: string, inverted: boolean): boolean {
    return this.attempt(`${inverted ? 'Invert' : 'Un-invert'} ${actionMeta(action).label}`, (doc) =>
      setAxisOptions(doc, action, { inverted }),
    )
  }

  setDeadzone(action: string, deadzone: number): boolean {
    return this.attempt(`Deadzone for ${actionMeta(action).label}`, (doc) => setAxisOptions(doc, action, { deadzone }))
  }

  setToggle(action: string, on: boolean): boolean {
    return this.attempt(`${actionMeta(action).label}: ${on ? 'toggle' : 'hold'}`, (doc) => setToggle(doc, action, on))
  }

  swap(action: string): boolean {
    return this.attempt(`Swap slots of ${actionMeta(action).label}`, (doc) => swapSlots(doc, action))
  }

  /**
   * A toast's Undo for the edit just committed. It stays on screen for a few seconds, so by the time
   * it is clicked the player may have made another edit (or opened another file): then it undoes
   * nothing rather than whatever happens to be on top of the history.
   */
  private undoOffer(): NonNullable<Toast['action']> {
    const after = this.doc
    return {
      label: 'Undo',
      run: () => {
        if (this.doc === after) this.undo()
        else this.toast('info', 'Something else has changed since. Use Undo at the top to step back.')
      },
    }
  }

  undo(): void {
    const last = this.undoStack.at(-1)
    if (!last || !this.doc) return
    this.redoStack = [...this.redoStack, { doc: this.doc, what: last.what }]
    this.undoStack = this.undoStack.slice(0, -1)
    this.doc = last.doc
  }

  redo(): void {
    const next = this.redoStack.at(-1)
    if (!next || !this.doc) return
    this.undoStack = [...this.undoStack, { doc: this.doc, what: next.what }]
    this.redoStack = this.redoStack.slice(0, -1)
    this.doc = next.doc
  }

  /** Drop all unsaved edits (itself undoable). */
  discardChanges(): void {
    if (this.baseDoc && this.dirty) this.commit(this.baseDoc, 'Discard all changes')
  }

  // --- applying to the game ------------------------------------------------------------------
  /** Gather everything the review screen needs before writing. Writes nothing. */
  async checkApply(): Promise<ApplyCheck> {
    diag(`apply check: ${this.fileName}${this.newFile ? ' (new)' : ''}`)
    const errors = this.doc ? validateDoc(this.doc) : ['Nothing is loaded.']
    let gameRunning = false
    let changedOnDisk = false
    try {
      await this.refreshState()
      diag(`apply check: state read, ${errors.length} errors`)
      gameRunning = this.backendState?.gameRunning ?? false
      // A file not on disk yet has nothing to compare (it is created by the write).
      if (this.backendState?.kind !== 'file' && !this.newFile) {
        const onDisk = await this.backends!.current.read(this.fileName)
        changedOnDisk = onDisk !== this.originalXml
        this.reviewedDisk = { name: this.fileName, xml: onDisk }
      }
    } catch (e) {
      errors.push(errText(e))
    }
    diag(`apply check: done, ${errors.length} errors, ${this.changes.length} changes`)
    return { errors, gameRunning, changedOnDisk, changes: this.changes }
  }

  /**
   * Write the edits. In place on desktop / connected folder (an automatic backup is taken first);
   * a download in the plain-file browser mode. Returns true on success.
   */
  async apply(): Promise<boolean> {
    if (!this.doc || !this.backends) return false
    this.busy = 'Applying…'
    try {
      const problems = validateDoc(this.doc)
      if (problems.length) throw new Error(problems[0])
      const xml = serializeBinds(this.doc, this.originalXml)
      const bad = validateXml(xml)
      if (bad) throw new Error(`Refusing to write a malformed file: ${bad}`)
      // The review screen showed the file as it was then. If the game (or anything else) has saved
      // it since, writing now would throw that away unseen: stop, and let the review show it.
      const seen = this.reviewedDisk
      this.reviewedDisk = null
      if (seen && seen.name === this.fileName && (await this.backends.current.read(this.fileName)) !== seen.xml) {
        throw new Error('The file was changed on disk after the review (the game may have saved it). Review again before applying.')
      }
      await this.backends.current.write(this.fileName, xml)
      this.originalXml = xml
      this.baseDoc = this.doc
      this.newFile = false
      await this.refreshState()
      try {
        this.listing = await this.backends.current.list()
      } catch {
        // Keep the listing there was.
      }
      void this.refreshBackups()
      // A preset the game is not set to: say how to switch to it there.
      const notActive = !!this.listing?.active && this.listing.active !== this.fileName
      const pick = notActive ? ` To use it, choose “${this.doc.presetName}” in the game's Controls menu.` : ''
      this.toast(
        'success',
        this.backendState?.can.applyInPlace
          ? `Saved to ${this.fileName}. Restart Elite Dangerous, or reopen its Controls menu, to load it.${pick}`
          : `Downloaded ${this.fileName}. Copy it into the game's Bindings folder.${pick}`,
      )
      return true
    } catch (e) {
      this.toast('error', `Not applied. ${errText(e)}`)
      return false
    } finally {
      this.busy = ''
    }
  }

  // --- backups -------------------------------------------------------------------------------
  async refreshBackups(): Promise<void> {
    try {
      this.backups = (await this.backends?.current.listBackups()) ?? []
    } catch {
      this.backups = []
    }
  }

  async createBackup(label: string): Promise<BackupInfo | null> {
    this.busy = 'Backing up…'
    try {
      const info = await this.backends!.current.createBackup(label, 'manual')
      await this.refreshBackups()
      this.toast('success', `Backup saved: ${info.path}`)
      return info
    } catch (e) {
      this.toast('error', `Backup failed. ${errText(e)}`)
      return null
    } finally {
      this.busy = ''
    }
  }

  /** Restore a backup over the live bindings (the current state is backed up first). */
  async restoreBackup(id: string): Promise<boolean> {
    this.busy = 'Restoring…'
    try {
      await this.backends!.current.restoreBackup(id)
      await this.loadActive()
      this.toast('success', 'Backup restored. The previous state was backed up first.')
      return true
    } catch (e) {
      this.toast('error', `Restore failed. ${errText(e)}`)
      return false
    } finally {
      this.busy = ''
    }
  }

  async chooseBackupDir(): Promise<void> {
    try {
      const set = this.backends!
      const target = !set.desktop && set.folder && set.current === set.file ? set.folder : set.current
      const next = await target.chooseBackupDir()
      if (target === set.current) this.backendState = next
      await this.refreshBackups()
    } catch (e) {
      this.toast('error', errText(e))
    }
  }

  async openFolder(path: string): Promise<void> {
    try {
      await this.backends!.current.openFolder(path)
    } catch (e) {
      this.toast('error', errText(e))
    }
  }

  // --- hardware names in the game's own menu -------------------------------------------------
  /**
   * For each device: the names this app would write, and the button-name file the game has now:
   * none, the same, or different (an older version, or names from another tool). `now` holds the
   * game's current name for each input whose name would change.
   */
  async buttonMapStatus(): Promise<ButtonMapStatus[]> {
    const out: ButtonMapStatus[] = []
    for (const device of rig.controllers) {
      const have = await this.backends!.current.readButtonMap(device.id).catch(() => '')
      const want = buttonMapXml(device)
      const names = buttonMapEntries(device)
      const current = have ? parseButtonMap(have) : {}
      const now: Record<string, string> = {}
      if (have) for (const [key, name] of names) if (current[key] !== name) now[key] = current[key] ?? ''
      out.push({ device, state: !have ? 'missing' : have.trim() === want.trim() ? 'current' : 'different', names, now })
    }
    return out
  }

  /** Write DeviceButtonMaps/<id>.buttonMap so ED's Controls menu shows hardware names. */
  async writeButtonMaps(): Promise<boolean> {
    this.busy = 'Writing button names…'
    try {
      for (const device of rig.controllers) await this.backends!.current.writeButtonMap(device.id, buttonMapXml(device))
      this.toast('success', 'Hardware names written. They appear next time you open Controls in game.')
      return true
    } catch (e) {
      this.toast('error', `Button names not written. ${errText(e)}`)
      return false
    } finally {
      this.busy = ''
    }
  }

  /**
   * Take up the "fill in the rest" offer for the chosen items: one undo step for all of them.
   * Returns how many bindings were added.
   */
  fillRelated(items: readonly RelatedItem[]): number {
    const offer = this.relatedOffer
    this.related = null
    if (!offer || !this.doc || !items.length) return 0
    let doc = this.doc
    let added = 0
    const replaced: string[] = []
    try {
      for (const it of items) {
        const binding: KeyRef & Partial<ButtonBinding> = { ...it.key }
        if (actionMeta(it.action).kind === 'button') binding.modifiers = []
        const res = bindInput(doc, it.action, binding)
        if (res.doc === doc) continue
        doc = res.doc
        added++
        if (res.displaced) replaced.push(`${it.label}: ${keyLabel(res.displaced)}`)
      }
    } catch (e) {
      this.toast('error', errText(e))
      return 0
    }
    if (!added) return 0
    this.commit(doc, `Fill ${offer.controlName}`)
    diag(`fill ${offer.controlName}: ${added} added`)
    const undo = this.undoOffer()
    if (replaced.length) this.toast('warn', `Filled ${offer.controlName}. Replaced ${replaced.join('; ')}.`, undo)
    else this.toast('success', `${added} more binding${added === 1 ? '' : 's'} on ${offer.controlName}.`, undo)
    return added
  }

  dismissRelated(): void {
    this.related = null
  }

  // --- layouts -------------------------------------------------------------------------------
  /**
   * Preview a layout for one situation or for all it covers: the model and the Layouts tab show
   * what would change. Nothing is edited until `useLayout`.
   */
  previewLayout(id: string, scope: LayoutScope): void {
    this.endCapture()
    this.related = null
    this.layoutChoice = { id, scope, rig: rig.id }
    // Look at the situation being changed.
    if (scope !== 'all' && this.context !== 'all' && this.context !== scope) this.setContext(scope)
  }

  cancelLayoutPreview(): void {
    this.layoutChoice = null
  }

  /** Show "Start from a layout" in the side panel, in place of the tab in view. */
  openLayouts(): void {
    if (this.sideTab !== 'layouts') this.layoutsFrom = this.sideTab
    this.sideTab = 'layouts'
  }

  /** Back from "Start from a layout" to the tab it was opened from. */
  closeLayouts(): void {
    if (this.sideTab === 'layouts') this.sideTab = this.layoutsFrom
  }

  /**
   * Put the previewed layout into the working copy, as one undo step. The game's file is not
   * written here: that is still Apply, which backs the file up first.
   */
  useLayout(): boolean {
    const p = this.layoutPreview
    if (!p || !this.doc || p.doc === this.doc) return false
    const where = p.scope === 'all' ? '' : ` (${CONTEXTS.find((c) => c.id === p.scope)?.label ?? p.scope})`
    this.commit(p.doc, `Layout: ${p.layout.name}${where}`)
    this.layoutChoice = null
    // Taken: the layouts have done their job, so the panel goes back to where it was.
    this.closeLayouts()
    diag(`layout ${p.layout.id} scope=${p.scope}: ${p.inputs.length} inputs changed, ${p.skipped.length} skipped, ${p.conflicts.length} clashes`)
    this.toast(
      'success',
      `${p.layout.name}${where} is in your working copy: ${p.inputs.length} input${p.inputs.length === 1 ? '' : 's'} changed. Nothing is written to the game until you apply it.`,
      this.undoOffer(),
    )
    return true
  }

  // --- assign-from-action flow ---------------------------------------------------------------
  /**
   * Capture mode: the next input the user presses, moves or clicks on the model gets `action`.
   * On the desktop, live input is switched on for the capture if it was off.
   */
  startAssign(action: string, slot?: Slot): void {
    this.assigning = { action, slot }
    this.related = null
    diag(`capture: waiting for an input for ${action}${slot ? ` (${slot})` : ''}; live input ${this.input.live ? 'on' : 'off'}`)
    const input = this.input
    if (input.ready && !input.on && !input.busy && input.status.supported && input.status.kind === 'desktop') {
      this.captureStartedInput = true
      void input.start(false)
    }
  }

  private endCapture(): void {
    this.assigning = null
    if (!this.captureStartedInput) return
    this.captureStartedInput = false
    void this.input.stop()
  }

  cancelAssign(): void {
    this.endCapture()
  }

  /** Finish "pick a control" mode by binding the chosen input. */
  completeAssign(key: KeyRef): boolean {
    const a = this.assigning
    if (!a) return false
    this.endCapture()
    return this.bind(a.action, key, a.slot ? { slot: a.slot } : {})
  }

  // --- selection and toasts ------------------------------------------------------------------
  select(sel: Selection | null): void {
    this.selection = sel
  }

  setContext(c: ViewContext): void {
    if (!isViewContext(c)) return
    this.context = c
    this.savePrefs()
  }

  toast(kind: Toast['kind'], text: string, action?: Toast['action']): void {
    const id = ++this.toastSeq
    this.toasts = [...this.toasts.slice(-3), { id, kind, text, action }]
    const ttl = kind === 'error' ? 9000 : action ? 8000 : 4500
    setTimeout(() => this.dismissToast(id), ttl)
  }

  dismissToast(id: number): void {
    this.toasts = this.toasts.filter((t) => t.id !== id)
  }
}

export const app = new AppStore()
