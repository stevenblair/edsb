// Live hardware input state: one reactive instance (`liveInput`, also `app.input`) shared by the
// toggle, the 3D view, the lists and the monitor. Snapshots from whichever backend is active are
// coalesced to at most one update per animation frame.
//
// Two layers, see derive.ts: activity (what just changed: bright glow, monitor, follow, assign) and
// state (what is held right now, including toggles resting in a position: a calm indication).
import { CONTROLLERS, deviceById, resolveInput, stillWanted, withoutOtherHand } from '../devices'
import type { ControlInput, ControlKind, DeviceDef } from '../devices/types'
import { DECISIVE, DeviceTracker, FRESH_MS, InputLog, axisAmount, isAxisBase, type StepResult } from './derive'
import { GAMEPAD_DEVICE } from '../devices/xbox360'
import { devParams, diag } from './desktop'
import { pickInputSource, simFreeze } from './index'
import { pageSwitches } from '../devswitch'
import { KbmCapture, type KbmEnd, type KbmStartOptions } from './kbm'
import { KEYBOARD_DEVICE, MOUSE_DEVICE } from './kbm-keys'
import { PadReader, padApiAvailable, scriptedPadReader, scriptedSteamPadReader } from './pad'
import { connectSteamPad, startSteamPad, stopSteamPad, webSteamPadAvailable, webSteamStatus } from './steampad'
import { poseFromSnapshot } from './pose'
import type { DeviceInputState } from '../three/types'
import { readPrefs, writePrefs } from './prefs'
import type { WebHidSource } from './webhid'
import type { ActiveKey, InputEvent, InputSnapshot, InputSource, InputStatus, PovDir } from './types'

/**
 * Drop buttons the device definition marks as state-only (DeviceDef.stateKeys): they drive the
 * model's pose but are not inputs the player can bind, so they must not glow, log or be flagged.
 */
function withoutStateKeys(s: InputSnapshot): InputSnapshot {
  const hidden = deviceById(s.device)?.stateKeys
  if (!hidden) return s
  const buttons = s.buttons.some((b) => `Joy_${b}` in hidden)
  const keys = !!s.keys?.some((k) => k in hidden)
  if (!buttons && !keys) return s
  return {
    ...s,
    buttons: buttons ? s.buttons.filter((b) => !(`Joy_${b}` in hidden)) : s.buttons,
    ...(keys ? { keys: s.keys!.filter((k) => !(k in hidden)) } : {}),
  }
}

export interface LiveControl {
  deviceId: string
  controlId: string
  /** 1 for buttons and hats, axis deflection 0..1 for analogue controls. */
  amount: number
  /**
   * Made live by a press (a button, hat direction, key or switch position), not by an axis being
   * moved. The 3D view opens the callout of every pressed control in full.
   */
  pressed?: boolean
}

/** A control with an input held but no current activity (the calm "held" mark). */
export interface HeldControl {
  deviceId: string
  controlId: string
  /**
   * Held down on a control that springs back when let go (a button, trigger, hat, encoder or
   * mini-stick push): still being pressed, unlike a switch or lever resting in a position.
   */
  down?: boolean
}

/** Controls that spring back when let go: one held down is still being pressed. */
const SPRINGS_BACK: ReadonlySet<ControlKind> = new Set<ControlKind>(['button', 'trigger', 'hat', 'encoder', 'ministick'])

/** An input the hardware sent that the device definition does not know. */
export interface LiveUnmapped {
  device: string
  key: string
  count: number
  last: number
}

/**
 * A deliberate input: a button / hat press, a resting or long-held input released (a switch
 * moved), or an axis moved decisively (> 50 %).
 */
export interface LivePress {
  device: string
  key: string
  kind: 'button' | 'pov' | 'axis'
  /** The input turned off (only reported for resting / long-held inputs). Never assigned. */
  released?: boolean
  /** For axes: position -1..1 and the half-axis key in the direction of the move. */
  value?: number
  halfKey?: string
}

export type LivePhase = 'unsupported' | 'needs-permission' | 'off' | 'starting' | 'on'

export interface MissingInput {
  input: ControlInput
  controlId: string
  controlName: string
}

export interface SeenSummary {
  device: DeviceDef
  total: number
  seen: number
  /** Not seen yet (and could be). */
  missing: MissingInput[]
  /** Inputs this device / backend does not report at all (e.g. POV on a throttle without a hat). */
  notReported: MissingInput[]
  notReportedWhy: string
}

const IDS = CONTROLLERS.map((d) => d.id)
/** The keyboard and the mouse: read from the page's own events (./kbm.ts), never unplugged. */
const KBM_IDS: readonly string[] = [KEYBOARD_DEVICE, MOUSE_DEVICE]
const isKbm = (id: string) => id === KEYBOARD_DEVICE || id === MOUSE_DEVICE
/** Devices the page reads itself, not the capture backend: the keyboard and mouse, and the game controller. */
const isPageDevice = (id: string) => isKbm(id) || id === GAMEPAD_DEVICE

/** A backend's status with the sticks and throttles the player has another of left out of its "not connected" note. */
function tidyStatus(s: InputStatus): InputStatus {
  const present = new Set(s.devices.filter((d) => d.connected).map((d) => d.device))
  const note = withoutOtherHand(s.note, present)
  return note === s.note ? s : { ...s, note }
}
/** How a keyboard and mouse capture is running (LiveInput.kbm). */
export type KbmState = 'off' | 'full' | 'keys' | 'assign'
const INITIAL: InputStatus = { kind: 'none', supported: false, running: false, devices: [], note: '' }
const isHalf = (k: string) => k.startsWith('Pos_') || k.startsWith('Neg_')

/**
 * A device's report with the inputs operated on the model laid over it (LiveInput.operate). A
 * control being operated is wholly the model's: what the device reports for its inputs is left
 * out, so a switch is never in two positions at once.
 */
function overlay(s: InputSnapshot, m: Manual): InputSnapshot {
  const own = (k: string) => m.owned.has(k)
  const buttons = new Set(s.buttons.filter((b) => !own(`Joy_${b}`)))
  const pov = new Set(s.pov.filter((d) => !own(`Joy_POV1${d}`)))
  const keys = new Set((s.keys ?? []).filter((k) => !own(k)))
  const axes: Record<string, number> = {}
  for (const k in s.axes) if (!own(k)) axes[k] = s.axes[k]
  for (const k of m.keys) {
    const b = /^Joy_(\d+)$/.exec(k)
    const p = /^Joy_POV1(Up|Right|Down|Left)$/.exec(k)
    if (b) buttons.add(Number(b[1]))
    else if (p) pov.add(p[1] as PovDir)
    else keys.add(k)
  }
  return {
    ...s,
    buttons: [...buttons].sort((a, b) => a - b),
    pov: POV_ORDER.filter((d) => pov.has(d)),
    keys: [...keys],
    axes: { ...axes, ...m.axes },
    t: Date.now(),
  }
}

/** What is operated on the model for one device: held inputs, axis positions, and the inputs of the controls being operated. */
interface Manual {
  keys: Set<string>
  axes: Record<string, number>
  /** Inputs whose device report is left out while their control is operated. */
  owned: Set<string>
}
const POV_ORDER: readonly PovDir[] = ['Up', 'Right', 'Down', 'Left']

/**
 * Next animation frame, with a timer as a fallback: rAF does not run while the page is hidden or
 * not painting, and releases must still be processed then.
 */
function nextFrame(cb: () => void): void {
  let done = false
  const run = () => {
    if (done) return
    done = true
    cb()
  }
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(run)
  setTimeout(run, 50)
}

function sameKeys(a: ActiveKey[] | undefined, b: ActiveKey[]): boolean {
  if (!a || a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) if (a[i].key !== b[i].key || Math.abs(a[i].amount - b[i].amount) > 0.025) return false
  return true
}

function sameList(a: string[] | undefined, b: string[]): boolean {
  if (!a || a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false
  return true
}

/**
 * The inputs of a device that are positions of a switch that stays put (the same test as dragging
 * it on the model: a 'switch' its notes do not call momentary or self-centring).
 */
function switchKeys(device: string): Set<string> {
  const out = new Set<string>()
  for (const c of deviceById(device)?.controls ?? [])
    if (c.kind === 'switch' && !/momentary|auto-centr|self-centr|spring/i.test(c.notes ?? '')) for (const i of c.inputs) out.add(i.key)
  return out
}

export class LiveInput {
  // --- user-facing state ----------------------------------------------------------------------
  status = $state.raw<InputStatus>(INITIAL)
  /** The player's choice (persisted). */
  on = $state(false)
  busy = $state(false)
  /** "Select what I press". */
  follow = $state(true)
  monitorOpen = $state(true)
  simulated = $state(false)
  ready = $state(false)
  /**
   * The keyboard and mouse are being read (startKbm): 'full' with the pointer locked to the 3D
   * view, 'keys' the keyboard alone, 'assign' the keyboard for one press in "pick a control" mode
   * (which does not count as live input being on). Esc ends any of them.
   */
  kbm = $state<KbmState>('off')
  /**
   * The game controller's reader is running: it is whenever live input is wanted (the player's
   * switch), whatever the stick and throttle's backend can do. Read through the page's Gamepad API.
   */
  padOn = $state(false)
  /** A game controller is there: it has been pressed since the page opened and is still plugged in. */
  padPresent = $state(false)
  /** That controller's own name ("Xbox 360 Controller (XInput STANDARD GAMEPAD)", "Steam Controller (Valve 28DE:1304)"). */
  padName = $state('')
  /**
   * On the website, the Steam Controller read through WebHID: how many of its channels the page
   * has opened (none until the player picks it in the browser's chooser) and whether one is reporting.
   */
  steamWeb = $state<{ open: number; reporting: boolean }>({ open: 0, reporting: false })

  // --- derived from snapshots (replaced at most once per frame) ------------------------------
  /** Activity: keys that just changed (bright), per device. */
  active = $state.raw<Map<string, ActiveKey[]>>(new Map())
  /** State: every key currently held, per device (fresh or resting). */
  held = $state.raw<Map<string, string[]>>(new Map())
  /** "<device>:<key>" of active (bright) keys. */
  keySet = $state.raw<Set<string>>(new Set())
  /** "<device>:<key>" of held keys. */
  heldSet = $state.raw<Set<string>>(new Set())
  /** Controls with activity, for the bright glow. */
  controls = $state.raw<LiveControl[]>([])
  /** "<device>:<controlId>" of `controls`. */
  controlSet = $state.raw<Set<string>>(new Set())
  /** Controls with something held but no current activity (calm "held" mark). */
  heldControls = $state.raw<HeldControl[]>([])
  heldControlSet = $state.raw<Set<string>>(new Set())
  /** Raw axis positions per device. */
  axes = $state.raw<Record<string, Record<string, number>>>({})
  /**
   * Raw current state per device for posing the 3D models: every key down in the latest snapshot
   * (resting toggles and buttons held since before capture started included) and the latest axis
   * values. A device's entry keeps its identity while its content is unchanged and is absent while
   * capture is off or the device is unplugged.
   */
  poses = $state.raw<Record<string, DeviceInputState>>({})
  log = $state.raw<InputEvent[]>([])
  /** Id of the most recent deliberate input in `log`. */
  lastId = $state<number | null>(null)
  unmapped = $state.raw<LiveUnmapped[]>([])
  /** Definition input keys seen this session, per device. */
  seen = $state.raw<Map<string, Set<string>>>(new Map())
  /** Devices that have sent anything since capture started. */
  heard = $state.raw<Set<string>>(new Set())

  /** The keyboard and mouse are captured as live input (not just for one assign press). */
  readonly kbmOn = $derived(this.kbm === 'full' || this.kbm === 'keys')
  /** Controllers the backend reports as plugged in (the stick and throttle). */
  readonly hotasConnected = $derived(new Set(this.status.devices.filter((d) => d.connected).map((d) => d.device)))
  /** The game controller is being read: its reader runs and a pad is there. */
  readonly padLive = $derived(this.padOn && this.padPresent)
  /**
   * Everything being read now: the plugged-in controllers, the keyboard and mouse while captured,
   * and the game controller while its reader runs.
   */
  readonly connected = $derived(
    this.kbmOn || this.padLive
      ? new Set([...this.hotasConnected, ...(this.kbmOn ? KBM_IDS : []), ...(this.padLive ? [GAMEPAD_DEVICE] : [])])
      : this.hotasConnected,
  )
  readonly granted = $derived(new Set(this.status.devices.map((d) => d.device)))
  readonly phase = $derived.by<LivePhase>(() => {
    if (!this.ready) return 'off'
    if (!this.status.supported) return 'unsupported'
    if (this.busy) return 'starting'
    if (this.on && (this.status.running || this.simulated)) return 'on'
    if (this.status.kind === 'webhid' && this.granted.size === 0) return 'needs-permission'
    return 'off'
  })
  /** The stick and throttle are being read. */
  readonly hotasLive = $derived(this.phase === 'on')
  /**
   * A control has been operated on the model (right mouse button, ./manual.ts) this session: the
   * view shows live input from then on, even with no hardware being read.
   */
  manualUsed = $state(false)
  /**
   * Something is being read: the stick and throttle, the keyboard and mouse, or the game
   * controller; or a control has been operated on the model.
   */
  readonly live = $derived(this.hotasLive || this.kbmOn || this.padLive || this.manualUsed)
  readonly lastEvent = $derived(this.lastId === null ? null : (this.log.find((e) => e.id === this.lastId) ?? null))
  readonly seenSummary = $derived.by<SeenSummary[]>(() =>
    // The sticks are one place on the desk, and so are the throttles: the usual one stands for the
    // place until another has been heard.
    CONTROLLERS.filter((d) => this.heard.has(d.id) || stillWanted(d.id, this.heard)).map((device) => {
      const got = this.seen.get(device.id) ?? new Set<string>()
      const info = this.status.devices.find((d) => d.device === device.id)
      // POV only counts as "not reported" once the device has actually reported (its info is filled).
      const noPov = !!info && info.hasPov === false && this.heard.has(device.id)
      const missing: MissingInput[] = []
      const notReported: MissingInput[] = []
      let total = 0
      for (const c of device.controls)
        for (const input of c.inputs) {
          total++
          if (got.has(input.key)) continue
          const m = { input, controlId: c.id, controlName: c.name }
          if (noPov && input.key.startsWith('Joy_POV')) notReported.push(m)
          else missing.push(m)
        }
      const why =
        this.status.kind === 'gamepad'
          ? 'not reported by this browser (no hat directions through the Gamepad API)'
          : 'not reported by this device with its current profile (it declares no hat switch)'
      return { device, total, seen: total - missing.length - notReported.length, missing, notReported, notReportedWhy: why }
    }),
  )

  // --- internals --------------------------------------------------------------------------------
  private source: InputSource | null = null
  private trackers = new Map<string, DeviceTracker>()
  private lastSnap = new Map<string, InputSnapshot>()
  /** What each device reported last itself, before what is operated on the model is laid over it. */
  private reported = new Map<string, InputSnapshot>()
  /** Inputs operated on the model (right mouse button), by device. */
  private manual = new Map<string, Manual>()
  private pending = new Map<string, InputSnapshot>()
  private scheduled = false
  private refreshTimer: ReturnType<typeof setTimeout> | null = null
  private lastDiag = ''
  private stateDiag = new Map<string, string>()
  private logger = new InputLog()
  private unmappedMap = new Map<string, LiveUnmapped>()
  private pressCbs = new Set<(p: LivePress[]) => void>()
  private kbmSource: KbmCapture | null = null
  private kbmOffs: (() => void)[] = []
  private padSource: PadReader | null = null
  private padOffs: (() => void)[] = []
  /** The pad is the scripted one (`simpad`): no real controller is read. */
  private padScripted = false
  private steamTimer: ReturnType<typeof setInterval> | null = null
  private kbmEndCbs = new Set<(why: KbmEnd, was: Exclude<KbmState, 'off'>) => void>()
  private offs: (() => void)[] = []
  /** How long a change glows; Infinity holds the glow (simulator freeze, for screenshots). */
  private freshMs = FRESH_MS

  /** Subscribe to deliberate inputs (once per frame, in order). */
  onPress(cb: (p: LivePress[]) => void): () => void {
    this.pressCbs.add(cb)
    return () => this.pressCbs.delete(cb)
  }

  /** Being operated right now (bright). */
  isKeyActive(device: string, key: string): boolean {
    return this.keySet.has(`${device}:${key}`)
  }

  /** Currently held (fresh or resting): state. */
  isKeyHeld(device: string, key: string): boolean {
    return this.heldSet.has(`${device}:${key}`)
  }

  isControlActive(device: string, controlId: string): boolean {
    return this.controlSet.has(`${device}:${controlId}`)
  }

  isControlHeld(device: string, controlId: string): boolean {
    return this.heldControlSet.has(`${device}:${controlId}`)
  }

  axisValue(device: string, key: string): number | undefined {
    return this.axes[device]?.[key]
  }

  /** Pick the backend and resume capture if the player left it on. Safe to call more than once. */
  async init(source: InputSource = pickInputSource()): Promise<void> {
    if (this.source) return
    this.source = source
    this.simulated = 'simulated' in source
    const search = pageSwitches().toString()
    if (this.simulated && simFreeze(search) !== null) this.freshMs = Infinity
    const p = readPrefs()
    if (typeof p.liveFollow === 'boolean') this.follow = p.liveFollow
    if (typeof p.liveMonitor === 'boolean') this.monitorOpen = p.liveMonitor
    this.offs.push(
      source.onSnapshot((s) => this.ingest(s)),
      source.onStatus((s) => this.setStatus(s)),
    )
    this.status = tidyStatus(await source.status())
    this.ready = true
    const forcedOff = new URLSearchParams(search).get('liveforce') === 'off'
    // On by default: the player should see their presses without hunting for a switch. Only an
    // explicit "off" is remembered. (WebHID still needs its one-time grant before it can start.)
    const want = !forcedOff && (this.simulated || p.liveOn !== false)
    diag(`init kind=${source.kind} supported=${this.status.supported} devices=${this.status.devices.map((d) => `${d.device}:${d.connected}`).join(',')} prefs=${JSON.stringify(p)} want=${want}`)
    // The game controller is read by the page itself, whatever the backend can do. `simpad` plays a
    // scripted one through the same reader (a development switch, like `simkbm`).
    const sim = (await devParams()).get('simpad')
    if (sim && sim !== '0') {
      this.padSource = sim === 'steam' ? scriptedSteamPadReader() : scriptedPadReader(sim === 'hold')
      this.padScripted = true
    }
    if (want) this.startPad(false)
    if (!want || !this.status.supported) return
    if (source.kind === 'webhid' && !(await (source as WebHidSource).canResumeSilently(IDS))) return
    await this.start(false)
    diag(`auto-start on=${this.on} running=${this.status.running} note=${this.status.note}`)
  }

  /** Turn capture on. From a click for WebHID (the browser may show its chooser). */
  async start(persist = true): Promise<void> {
    if (!this.source || this.busy) return
    this.busy = true
    try {
      this.resetDerived()
      const s = await this.source.start(IDS)
      this.status = tidyStatus(s)
      this.on = s.running || (s.supported && s.kind === 'desktop')
      if (persist && this.on) writePrefs({ liveOn: true })
    } finally {
      this.busy = false
    }
    this.startPad(false)
  }

  async stop(): Promise<void> {
    if (!this.source) return
    this.on = false
    writePrefs({ liveOn: false })
    this.stopPad(false)
    await this.source.stop()
    this.status = tidyStatus(await this.source.status())
    this.resetDerived()
  }

  toggle(): Promise<void> {
    return this.on ? this.stop() : this.start()
  }

  // --- keyboard and mouse -------------------------------------------------------------------
  /**
   * Start reading the keyboard and mouse as live input. Call from a click or key press: the
   * browser locks the pointer (to `lockTarget`, the 3D view) only on the player's own action.
   * `assign` takes the keyboard alone, with the pointer left free, for "pick a control" mode.
   * Esc releases; `onKbmEnd` says when and why.
   */
  async startKbm(opts: { lockTarget?: KbmStartOptions['lockTarget']; assign?: boolean; source?: KbmCapture } = {}): Promise<void> {
    // `source` replaces the capture (the scripted demonstration plays into its own).
    if (!this.kbmSource || (opts.source && opts.source !== this.kbmSource)) {
      this.kbmSource?.stop('stopped')
      for (const off of this.kbmOffs.splice(0)) off()
      const src = opts.source ?? new KbmCapture()
      this.kbmOffs.push(
        src.onSnapshot((s) => this.ingest(s)),
        src.onEnd((why) => this.kbmEnded(why)),
      )
      this.kbmSource = src
    }
    this.kbm = opts.assign ? 'assign' : 'full'
    const got = await this.kbmSource.start({ mode: opts.assign ? 'keys' : 'full', lockTarget: opts.lockTarget })
    // Not possible here, or already released (Esc) while the browser was deciding.
    if (!got || this.kbmSource.mode === null) {
      this.kbm = 'off'
      return
    }
    this.kbm = opts.assign ? 'assign' : got
    diag(`kbm capture on mode=${this.kbm} pointerLock=${this.kbmSource.pointerLocked}`)
  }

  /** Release the keyboard and mouse (the same as the player pressing Esc). */
  stopKbm(): void {
    this.kbmSource?.stop('stopped')
  }

  /** Subscribe to the end of a keyboard and mouse capture: why it ended and which kind it was. */
  onKbmEnd(cb: (why: KbmEnd, was: Exclude<KbmState, 'off'>) => void): () => void {
    this.kbmEndCbs.add(cb)
    return () => this.kbmEndCbs.delete(cb)
  }

  private kbmEnded(why: KbmEnd): void {
    const was = this.kbm
    if (was === 'off') return
    diag(`kbm capture off (${why})`)
    // The source has sent its all-released snapshots: take them in, then forget the two devices
    // so their models go back to rest and nothing stays marked as held.
    this.flush()
    this.kbm = 'off'
    for (const id of KBM_IDS) {
      this.trackers.get(id)?.reset()
      this.trackers.delete(id)
      this.lastSnap.delete(id)
      this.pending.delete(id)
    }
    const others = <T,>(m: Map<string, T>) => new Map([...m].filter(([id]) => !isKbm(id)))
    const poses: Record<string, DeviceInputState> = {}
    for (const id in this.poses) if (!isKbm(id)) poses[id] = this.poses[id]
    this.poses = poses
    const axes: Record<string, Record<string, number>> = {}
    for (const id in this.axes) if (!isKbm(id)) axes[id] = this.axes[id]
    this.axes = axes
    this.rebuild(others(this.active), others(this.held), new Map())
    for (const cb of this.kbmEndCbs) cb(why, was)
  }

  // --- game controller -----------------------------------------------------------------------
  /**
   * Start reading the game controller. `persist`: the player's own switch (with the controller in
   * view), remembered as live input on. Does nothing where the page cannot read game controllers.
   */
  startPad(persist = true): void {
    if (!this.padSource) {
      if (!padApiAvailable()) return
      this.padSource = new PadReader()
    }
    if (!this.padOffs.length)
      this.padOffs.push(
        this.padSource.onSnapshot((s) => this.ingest(s)),
        this.padSource.onPresence((present) => this.padPresence(present)),
      )
    if (persist) writePrefs({ liveOn: true })
    if (this.padOn) return
    this.padOn = true
    // The desktop app reads a Steam Controller itself (the page cannot see one outside Steam).
    if (!this.padScripted) {
      startSteamPad()
      if (webSteamPadAvailable() && !this.steamTimer) this.steamTimer = setInterval(() => this.noteSteamWeb(), 500)
    }
    this.padSource.start()
    diag('pad reader on')
  }

  /** Stop reading the game controller; `persist` remembers live input as off. */
  stopPad(persist = true): void {
    if (persist) writePrefs({ liveOn: false })
    if (!this.padSource || !this.padOn) return
    this.padOn = false
    this.padSource.stop()
    stopSteamPad()
    if (this.steamTimer) clearInterval(this.steamTimer)
    this.steamTimer = null
    this.steamWeb = { open: 0, reporting: false }
    diag('pad reader off')
  }

  /** From a click, on the website: the browser's chooser for the Steam Controller. */
  async connectSteamPad(): Promise<void> {
    await connectSteamPad()
    this.noteSteamWeb()
  }

  private noteSteamWeb(): void {
    const s = webSteamStatus()
    if (s.open !== this.steamWeb.open || s.reporting !== this.steamWeb.reporting) this.steamWeb = s
  }

  /** A pad came (its first press since the page opened) or went: when it goes, nothing of it stays held. */
  private padPresence(present: boolean): void {
    this.padPresent = present
    this.padName = present ? (this.padSource?.name ?? '') : ''
    diag(present ? `pad connected: ${this.padSource?.name ?? ''}` : 'pad gone')
    if (present) return
    this.flush()
    this.trackers.get(GAMEPAD_DEVICE)?.reset()
    this.trackers.delete(GAMEPAD_DEVICE)
    this.lastSnap.delete(GAMEPAD_DEVICE)
    this.pending.delete(GAMEPAD_DEVICE)
    const others = <T,>(m: Map<string, T>) => new Map([...m].filter(([id]) => id !== GAMEPAD_DEVICE))
    const poses: Record<string, DeviceInputState> = {}
    for (const id in this.poses) if (id !== GAMEPAD_DEVICE) poses[id] = this.poses[id]
    this.poses = poses
    const axes: Record<string, Record<string, number>> = {}
    for (const id in this.axes) if (id !== GAMEPAD_DEVICE) axes[id] = this.axes[id]
    this.axes = axes
    this.rebuild(others(this.active), others(this.held), new Map())
  }

  setFollow(v: boolean): void {
    this.follow = v
    writePrefs({ liveFollow: v })
  }

  setMonitorOpen(v: boolean): void {
    this.monitorOpen = v
    writePrefs({ liveMonitor: v })
  }

  clearHistory(): void {
    this.logger.clear()
    this.log = []
    this.lastId = null
  }

  /**
   * Development switch (unknown=1): record an input the hardware "sent" that matches no control,
   * so the hardware check's warning can be seen without a device that sends one.
   */
  simulateUnmapped(device: string, key: string): void {
    const id = `${device}:${key}`
    const u = this.unmappedMap.get(id)
    this.unmappedMap.set(id, { device, key, count: (u?.count ?? 0) + 1, last: Date.now() })
    this.unmapped = [...this.unmappedMap.values()].sort((a, b) => b.last - a.last)
  }

  resetNumberingCheck(): void {
    this.seen = new Map()
    this.unmappedMap.clear()
    this.unmapped = []
  }

  dispose(): void {
    for (const off of this.offs.splice(0)) off()
    if (this.refreshTimer) clearTimeout(this.refreshTimer)
    void this.source?.stop()
    this.source = null
    this.kbmSource?.stop('stopped')
    this.padSource?.stop()
    for (const off of this.padOffs.splice(0)) off()
  }

  // --- pipeline ---------------------------------------------------------------------------------
  private setStatus(s: InputStatus): void {
    this.status = tidyStatus(s)
    if (this.simulated) return
    // Devices that went away release everything they had down (backends also send an
    // all-released snapshot; this covers those that do not) and relearn rest when they return.
    const connected = new Set(s.devices.filter((d) => d.connected).map((d) => d.device))
    let changed = false
    for (const id of [...this.reported.keys()]) if (!connected.has(id) && !isPageDevice(id)) this.reported.delete(id)
    for (const [id, t] of this.trackers)
      if (!connected.has(id) && !isPageDevice(id) && !this.manual.has(id)) {
        t.reset()
        this.trackers.delete(id)
        this.lastSnap.delete(id)
        this.pending.delete(id)
        changed = true
      }
    // An unplugged device that never sent a snapshot after capture started has no tracker yet.
    for (const id in this.poses) if (!connected.has(id) && !isPageDevice(id) && !this.manual.has(id)) changed = true
    if (changed) {
      const stays = (id: string) => connected.has(id) || isPageDevice(id) || this.manual.has(id)
      const poses: Record<string, DeviceInputState> = {}
      for (const id in this.poses) if (stays(id)) poses[id] = this.poses[id]
      this.poses = poses
      this.rebuild(
        new Map([...this.active].filter(([id]) => stays(id))),
        new Map([...this.held].filter(([id]) => stays(id))),
        new Map(),
      )
    }
  }

  ingest(s: InputSnapshot): void {
    if (!deviceById(s.device)) return
    this.reported.set(s.device, s)
    const m = this.manual.get(s.device)
    this.take(m ? overlay(s, m) : s)
  }

  /**
   * Operate a control on the model (./manual.ts): its inputs (`own`) now hold `held` and sit at
   * `axes`, laid over what the device itself reports (or over a device at rest when it reports
   * nothing). Goes through the same pipeline as a device's own report.
   */
  operate(device: string, own: readonly string[], held: readonly string[], axes: Readonly<Record<string, number>>): void {
    if (!deviceById(device)) return
    const m = this.manual.get(device) ?? { keys: new Set<string>(), axes: {}, owned: new Set<string>() }
    for (const k of own) {
      m.keys.delete(k)
      delete m.axes[k]
    }
    for (const k of held) m.keys.add(k)
    Object.assign(m.axes, axes)
    // While the control holds or sets anything, its inputs are the model's alone; let go of
    // entirely, the device's own report shows again.
    const active = held.length > 0 || Object.keys(axes).length > 0
    for (const k of own) {
      if (active) m.owned.add(k)
      else m.owned.delete(k)
    }
    if (m.keys.size || Object.keys(m.axes).length) this.manual.set(device, m)
    else this.manual.delete(device)
    this.manualUsed = true
    const rest: InputSnapshot = { device, buttons: [], axes: {}, pov: [], keys: [], t: Date.now() }
    // A device heard for the first time: its resting state comes first, so the change is activity.
    if (!this.trackers.has(device) && !this.pending.has(device)) this.take(this.reported.get(device) ?? rest)
    const base = this.reported.get(device) ?? rest
    this.take(this.manual.has(device) ? overlay(base, m) : { ...base, t: Date.now() })
  }

  /** The device reports itself (it is plugged in and being read). */
  reports(device: string): boolean {
    return this.reported.has(device)
  }

  private take(s: InputSnapshot): void {
    // A device's first snapshot defines its resting state: never let a later one coalesce it away.
    if (this.pending.has(s.device) && !this.trackers.has(s.device)) this.flush()
    this.pending.set(s.device, s)
    this.lastSnap.set(s.device, s)
    if (this.scheduled) return
    this.scheduled = true
    nextFrame(() => this.flush())
  }

  private resetDerived(): void {
    // A keyboard and mouse capture in progress, and a game controller being read, are not the
    // controllers' business: restarting or stopping their backend leaves them exactly as they are
    // (their resting state included).
    const stays = (id: string) => (this.kbm !== 'off' && isKbm(id)) || (this.padOn && id === GAMEPAD_DEVICE)
    for (const [id, t] of this.trackers)
      if (!stays(id)) {
        t.reset()
        this.trackers.delete(id)
      }
    for (const id of [...this.lastSnap.keys()]) if (!stays(id)) this.lastSnap.delete(id)
    for (const id of [...this.reported.keys()]) if (!stays(id)) this.reported.delete(id)
    for (const id of [...this.pending.keys()]) if (!stays(id)) this.pending.delete(id)
    if (this.refreshTimer) clearTimeout(this.refreshTimer)
    this.refreshTimer = null
    const kept = <T,>(m: Map<string, T>) => new Map([...m].filter(([id]) => stays(id)))
    const active = kept(this.active)
    const held = kept(this.held)
    const only = <T,>(r: Record<string, T>) => {
      const out: Record<string, T> = {}
      for (const id in r) if (stays(id)) out[id] = r[id]
      return out
    }
    this.active = new Map()
    this.held = new Map()
    this.keySet = new Set()
    this.heldSet = new Set()
    this.controls = []
    this.controlSet = new Set()
    this.heldControls = []
    this.heldControlSet = new Set()
    this.axes = only(this.axes)
    this.poses = only(this.poses)
    this.heard = new Set([...this.heard].filter(stays))
    if (active.size || held.size) this.rebuild(active, held, new Map())
  }

  /** Re-evaluate without new input when a glow is due to decay. */
  private scheduleRefresh(at: number | null, now: number): void {
    if (this.refreshTimer) clearTimeout(this.refreshTimer)
    this.refreshTimer = null
    if (at === null) return
    this.refreshTimer = setTimeout(
      () => {
        this.refreshTimer = null
        for (const [id, s] of this.lastSnap) if (!this.pending.has(id)) this.pending.set(id, s)
        this.flush()
      },
      Math.max(16, at - now + 5),
    )
  }

  /** Process everything that arrived since the last frame. Public for tests (and `now` too). */
  flush(now?: number): void {
    this.scheduled = false
    if (!this.pending.size) return
    const wall = Date.now()
    const t = now ?? (typeof performance !== 'undefined' ? performance.now() : wall)
    const presses: LivePress[] = []
    const axisPresses: LivePress[] = []
    let logChanged = false
    let seenChanged = false
    let unmappedChanged = false
    const seen = this.seen
    const nextActive = new Map(this.active)
    const nextHeld = new Map(this.held)
    const flash = new Map<string, string[]>()
    let axesChanged = false
    const nextAxes = { ...this.axes }
    let nextChange: number | null = null
    let nextPoses: Record<string, DeviceInputState> | null = null

    for (const [device, s] of this.pending) {
      const prevPose = this.poses[device]
      const pose = poseFromSnapshot(s, prevPose)
      if (pose !== prevPose) (nextPoses ??= { ...this.poses })[device] = pose
      let tr = this.trackers.get(device)
      if (!tr) this.trackers.set(device, (tr = new DeviceTracker(device, this.freshMs, switchKeys(device))))
      if (!this.heard.has(device)) {
        this.heard = new Set([...this.heard, device])
        diag(`first snapshot from ${device}`)
      }
      const hidden = deviceById(device)?.stateKeys
      if (hidden) {
        const on = s.buttons.filter((b) => `Joy_${b}` in hidden).join(',')
        if (on !== (this.stateDiag.get(device) ?? '')) {
          this.stateDiag.set(device, on)
          diag(`state keys ${device}: [${on}]`)
        }
      }
      const r: StepResult = tr.step(withoutStateKeys(s), t)
      if (r.nextChange !== null && (nextChange === null || r.nextChange < nextChange)) nextChange = r.nextChange
      if (!sameKeys(nextActive.get(device), r.active)) nextActive.set(device, r.active)
      if (!sameList(nextHeld.get(device), r.held)) nextHeld.set(device, r.held)
      if (r.flash.length) flash.set(device, r.flash)
      const prevAxes = this.axes[device]
      let axisDiff = !prevAxes
      if (prevAxes) for (const k in r.axes) if (prevAxes[k] !== r.axes[k]) axisDiff = true
      if (axisDiff) {
        nextAxes[device] = r.axes
        axesChanged = true
      }

      /** Mark a definition input as seen; returns false for inputs the model does not have. */
      const noteSeen = (key: string): boolean => {
        const res = resolveInput({ device, key })
        if (!res) return false
        const set = seen.get(device)
        const base = res.input.key
        if (!set?.has(base)) {
          seenChanged = true
          const copy = new Set(set ?? [])
          copy.add(base)
          seen.set(device, copy)
        }
        return true
      }
      const noteUnmapped = (key: string) => {
        // A key that is not on the keyboard model is not a numbering fault to report, and the game
        // names a pad's inputs itself.
        if (isPageDevice(device)) return
        const id = `${device}:${key}`
        const u = this.unmappedMap.get(id)
        this.unmappedMap.set(id, { device, key, count: (u?.count ?? 0) + 1, last: wall })
        unmappedChanged = true
      }

      // Resting inputs prove they exist (and where the switch sits), so they count as seen; only
      // inputs that change are reported as unknown.
      for (const key of r.held) if (!isHalf(key)) noteSeen(key)
      for (const key of r.pressed) {
        if (isHalf(key)) continue
        if (!noteSeen(key)) noteUnmapped(key)
        const ev = this.logger.press(device, key, wall)
        this.lastId = ev.id
        logChanged = true
        presses.push({ device, key, kind: key.startsWith('Joy_POV') ? 'pov' : 'button' })
      }
      const long = new Set(r.releasedLong)
      for (const key of r.released) {
        if (isHalf(key)) continue
        const ev = this.logger.release(device, key, wall)
        logChanged = true
        if (!long.has(key)) continue
        // A switch moved out of a resting position: activity, even with no new position.
        if (!noteSeen(key)) noteUnmapped(key)
        if (!presses.some((p) => p.device === device)) this.lastId = ev.id
        presses.unshift({ device, key, kind: key.startsWith('Joy_POV') ? 'pov' : 'button', released: true })
      }
      for (const a of r.active) {
        if (!isAxisBase(a.key)) continue
        if (this.logger.axis(device, a.key, round3(r.axes[a.key]), wall, a.amount)) logChanged = true
      }
      for (const key of r.axisOn) noteSeen(key)
      // An axis movement becomes the last input once it is more than a wobble (AXIS_NOTE), so a
      // stick resting under a hand does not keep replacing what was just pressed.
      // While the last input is an axis still being moved, another moving with it (the two levers
      // pushed together) does not take its place: the readout would flick between them.
      for (const id of this.logger.takeNoticed()) if (!presses.length && !this.logger.isOpen(this.lastId)) this.lastId = id
      for (const key of r.axisOff) if (this.logger.closeAxis(device, key)) logChanged = true
      for (const key of r.decisive) {
        const v = r.axes[key]
        const rest = tr.restOf(key) ?? 0
        if (axisAmount(v, rest) <= DECISIVE) continue
        // An axis the model lacks (e.g. the stick's idle U/V) is only reported once it really moves.
        if (!resolveInput({ device, key })) noteUnmapped(key)
        axisPresses.push({ device, key, kind: 'axis', value: v, halfKey: `${v >= rest ? 'Pos' : 'Neg'}_${key}` })
        const ev = this.logger.entries.find((e) => e.device === device && e.key === key && e.kind === 'axis')
        if (ev && !presses.length && !this.logger.isOpen(this.lastId)) this.lastId = ev.id
      }
    }
    this.pending.clear()

    if (logChanged) this.log = this.logger.entries.slice()
    if (seenChanged) this.seen = new Map(seen)
    if (unmappedChanged) this.unmapped = [...this.unmappedMap.values()].sort((a, b) => b.last - a.last)
    if (axesChanged) this.axes = nextAxes
    if (nextPoses) this.poses = nextPoses
    this.rebuild(nextActive, nextHeld, flash)
    this.scheduleRefresh(nextChange, t)

    // Axis moves first, then releases, then presses: the newest position wins in follow mode
    // and assign-by-press takes the position that turned on.
    const all = [...axisPresses, ...presses]
    if (all.length) for (const cb of this.pressCbs) cb(all)
  }

  private rebuild(nextActive: Map<string, ActiveKey[]>, nextHeld: Map<string, string[]>, flash: Map<string, string[]>): void {
    let changed = nextActive.size !== this.active.size || nextHeld.size !== this.held.size || flash.size > 0 || this.hadFlash
    if (!changed) for (const [id, list] of nextActive) if (this.active.get(id) !== list) changed = true
    if (!changed) for (const [id, list] of nextHeld) if (this.held.get(id) !== list) changed = true
    this.hadFlash = flash.size > 0
    if (!changed) return
    this.active = nextActive
    this.held = nextHeld

    const keys = new Set<string>()
    const byControl = new Map<string, LiveControl>()
    const bump = (device: string, key: string, amount: number) => {
      const r = resolveInput({ device, key })
      // Half-axis keys ride on their axis, which is active too and carries the amount.
      if (!r || r.half) return
      const k = `${device}:${r.control.id}`
      // A button, hat direction, key or switch position, as opposed to an axis being moved; and a
      // game controller's trigger pulled past half way, which is a press too.
      const pressed = r.input.type === 'digital' || (r.control.kind === 'trigger' && amount >= 0.5)
      const prev = byControl.get(k)
      if (!prev) byControl.set(k, pressed ? { deviceId: device, controlId: r.control.id, amount, pressed } : { deviceId: device, controlId: r.control.id, amount })
      else {
        if (amount > prev.amount) prev.amount = amount
        if (pressed) prev.pressed = true
      }
    }
    for (const [device, list] of nextActive)
      for (const a of list) {
        keys.add(`${device}:${a.key}`)
        bump(device, a.key, a.amount)
      }
    for (const [device, list] of flash) for (const k of list) bump(device, k, 0.6)
    this.keySet = keys

    const heldKeys = new Set<string>()
    const heldCtl = new Map<string, HeldControl>()
    for (const [device, list] of nextHeld)
      for (const key of list) {
        heldKeys.add(`${device}:${key}`)
        const r = resolveInput({ device, key })
        // A lever parked past half travel holds a half-axis key in ED's eyes, but on the model that
        // is just where the lever sits, not something held.
        if (!r || r.half) continue
        const k = `${device}:${r.control.id}`
        if (byControl.has(k) || heldCtl.has(k)) continue
        const ref = { deviceId: device, controlId: r.control.id }
        heldCtl.set(k, SPRINGS_BACK.has(r.control.kind) ? { ...ref, down: true } : ref)
      }
    this.heldSet = heldKeys

    const list = [...byControl.values()]
    for (const c of list) c.amount = Math.round(c.amount * 20) / 20
    const sig = (l: LiveControl[]) => l.map((c) => `${c.deviceId}/${c.controlId}/${c.amount}${c.pressed ? '/p' : ''}`).join('|')
    if (sig(list) !== sig(this.controls)) {
      this.controls = list
      this.controlSet = new Set(byControl.keys())
      const names = list.map((c) => `${c.deviceId}/${c.controlId}`).join(' ')
      if (names !== this.lastDiag) {
        this.lastDiag = names
        diag(`live on model: [${names}]`)
      }
    }
    const hsig = [...heldCtl.keys()].join('|')
    if (hsig !== [...this.heldControlSet].join('|')) {
      this.heldControls = [...heldCtl.values()]
      this.heldControlSet = new Set(heldCtl.keys())
      diag(`held on model: ${heldCtl.size} controls`)
    }
  }

  private hadFlash = false
}

function round3(v: number): number {
  return Math.round(v * 1000) / 1000
}

export const liveInput = new LiveInput()
