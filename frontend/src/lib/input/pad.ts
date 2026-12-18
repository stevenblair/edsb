// The game controller (an XInput pad: Xbox 360, One or Series), read through the page's Gamepad
// API and handed on with the names the game gives it: one device, "GamePad", whose buttons arrive as
// named keys ("GamePad_FaceDown") and whose sticks and triggers arrive as axes. The desktop app's
// window (WebView2) has the same API as the website, so this one reader serves both.
//
// Browsers show a pad to a page only after one of its buttons has been pressed while the page is
// open (a privacy rule), so a pad that is plugged in appears at its first press.
//
// Signs follow XInput, which is what the game reads: a stick pushed up or to the right is +1 (the
// Gamepad API has down as +1 on the Y axes, so those are turned over); a trigger runs 0 at rest to
// +1 pulled fully.
import { GAMEPAD_DEVICE } from '../devices/xbox360'
import { Listeners } from './emitter'
import { GRIPS } from '../devices/steam-controller-2'
import { isSteamControllerName, steamPadReaderAvailable, steamPads } from './steampad'
import { TiltFilter, type Motion } from './tilt'
import type { InputSnapshot } from './types'

/** What the reader needs of a browser Gamepad (a plain object will do, for tests and the demo). */
export interface PadLike {
  readonly connected: boolean
  readonly mapping: string
  readonly id: string
  readonly buttons: readonly { readonly pressed: boolean; readonly value: number }[]
  readonly axes: readonly number[]
  /** A motion sensor's reading (the Steam Controller's, from its own readers): tilts the model. */
  readonly motion?: Motion
}

/**
 * The Gamepad API's standard layout, button by index, as the game names it. The triggers (6, 7)
 * are axes; the Guide button (16, when the browser reports it at all) the game cannot see, so it
 * only moves the model (DeviceDef.stateKeys).
 */
export const PAD_BUTTONS: readonly (string | null)[] = [
  'GamePad_FaceDown', // 0: A
  'GamePad_FaceRight', // 1: B
  'GamePad_FaceLeft', // 2: X
  'GamePad_FaceUp', // 3: Y
  'GamePad_LBumper', // 4
  'GamePad_RBumper', // 5
  null, // 6: left trigger, an axis
  null, // 7: right trigger, an axis
  'GamePad_Back', // 8
  'GamePad_Start', // 9
  'GamePad_LThumb', // 10: left stick click
  'GamePad_RThumb', // 11: right stick click
  'GamePad_DPadUp', // 12
  'GamePad_DPadDown', // 13
  'GamePad_DPadLeft', // 14
  'GamePad_DPadRight', // 15
  'GamePad_Guide', // 16
]

/**
 * A Steam Controller's grip buttons, after the standard ones (as both of its readers report them,
 * steampad.ts): what the device definition calls them (devices/steam-controller-2.ts, GRIPS). Read
 * only from a pad that is a Steam Controller: another pad's extra buttons mean something else.
 */
export const STEAM_GRIP_BUTTONS: readonly string[] = GRIPS.map((g) => g.live)
/** After the grips, the Quick Access button: a state key (the model shows it; the game never sees it). */
export const STEAM_EXTRA_BUTTONS: readonly string[] = [...STEAM_GRIP_BUTTONS, 'SteamQAM']

const clamp1 = (v: number | undefined) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(-1, Math.min(1, v)) : 0)
const round3 = (v: number) => Math.round(v * 1000) / 1000

/** The pad's state as the game names it. Pure. */
export function padSnapshot(pad: PadLike, t = 0): InputSnapshot {
  const keys: string[] = []
  const steam = isSteamControllerName(pad.id)
  pad.buttons.forEach((b, i) => {
    const k = PAD_BUTTONS[i] ?? (steam ? STEAM_EXTRA_BUTTONS[i - PAD_BUTTONS.length] : undefined)
    if (k && b?.pressed) keys.push(k)
  })
  const trigger = (i: number) => round3(Math.max(0, clamp1(pad.buttons[i]?.value)))
  return {
    device: GAMEPAD_DEVICE,
    buttons: [],
    axes: {
      GamePad_LStickX: round3(clamp1(pad.axes[0])),
      GamePad_LStickY: round3(-clamp1(pad.axes[1])),
      GamePad_RStickX: round3(clamp1(pad.axes[2])),
      GamePad_RStickY: round3(-clamp1(pad.axes[3])),
      GamePad_LTrigger: trigger(6),
      GamePad_RTrigger: trigger(7),
    },
    pov: [],
    keys,
    t,
  }
}

/**
 * The pad to read, among those the browser lays out in the standard way (any XInput pad is): the
 * one already being read (`prefer`, by name), else one in use, else the first. A wireless receiver
 * with no controller switched on shows as a pad forever at rest, and must not hide one in use.
 */
export function choosePad(pads: readonly (PadLike | null | undefined)[], prefer = ''): PadLike | null {
  const ok = pads.filter((p): p is PadLike => !!p && p.connected && p.mapping === 'standard')
  return (prefer && ok.find((p) => p.id === prefer)) || ok.find((p) => hasInput(padSnapshot(p))) || ok[0] || null
}

/** Something on the pad is in use: a button held, a trigger pulled or a stick moved off centre. */
const hasInput = (s: InputSnapshot) => (s.keys?.length ?? 0) > 0 || Object.values(s.axes).some((v) => Math.abs(v) > 0.25)

/** The controller is being turned (picked up, say), which counts as using it. */
const turning = (m: Motion | undefined) => !!m && Math.hypot(m.gyro[0], m.gyro[1], m.gyro[2]) > 30

const signature = (s: InputSnapshot) => `${(s.keys ?? []).join(',')}|${Object.values(s.axes).join(',')}|${s.tilt?.join(',') ?? ''}|${s.turn ?? ''}`

/**
 * Polls the pad while started and sends a snapshot whenever its state changes (and one with
 * nothing held when it goes away). Tells when a pad comes and goes.
 */
export class PadReader {
  private readonly snapshots = new Listeners<InputSnapshot>()
  private readonly presence = new Listeners<boolean>()
  private timer: ReturnType<typeof setTimeout> | null = null
  private last = ''
  private readonly tilt = new TiltFilter()
  private tiltAt = 0
  /** A pad is there (it has been pressed since the page opened, and is still plugged in). */
  present = false
  /** The pad's own name, as the browser gives it ("Xbox 360 Controller (XInput STANDARD GAMEPAD)"). */
  name = ''

  constructor(private readonly getPads: () => readonly (PadLike | null | undefined)[] = browserPads) {}

  onSnapshot(cb: (s: InputSnapshot) => void): () => void {
    return this.snapshots.add(cb)
  }

  onPresence(cb: (present: boolean) => void): () => void {
    return this.presence.add(cb)
  }

  get running(): boolean {
    return this.timer !== null
  }

  start(): void {
    if (this.timer) return
    const tick = () => {
      this.timer = setTimeout(tick, 16)
      this.poll()
    }
    tick()
  }

  stop(): void {
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    this.gone()
  }

  /** Read the pad once. Public for tests. */
  poll(now = Date.now()): void {
    let pad: PadLike | null = null
    try {
      pad = choosePad(this.getPads(), this.present ? this.name : '')
    } catch {
      pad = null
    }
    if (!pad) return this.gone()
    const s = padSnapshot(pad, now)
    if (pad.motion) {
      // How it is held, for the model (tilt.ts): carried on the snapshot, not an input.
      s.tilt = this.tilt.update(pad.motion, this.tiltAt ? (now - this.tiltAt) / 1000 : 0)
      s.turn = this.tilt.turn
      this.tiltAt = now
    } else this.resetTilt()
    if (!this.present) {
      // A wireless receiver shows as a pad with no controller switched on, its state forever at
      // rest. A pad counts from its first input: a button, a trigger or a stick moved, or the
      // controller turned (one with a motion sensor).
      if (!hasInput(s) && !turning(pad.motion)) return
      this.present = true
      this.name = pad.id
      this.presence.emit(true)
    }
    const sig = signature(s)
    if (sig === this.last) return
    this.last = sig
    this.snapshots.emit(s)
  }

  private resetTilt(): void {
    this.tilt.reset()
    this.tiltAt = 0
  }

  private gone(): void {
    this.resetTilt()
    if (!this.present) return
    this.present = false
    this.last = ''
    this.presence.emit(false)
  }
}

/** The browser's pads, then a Steam Controller the desktop app reads itself (steampad.ts). */
function browserPads(): readonly (PadLike | null)[] {
  const own = typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function' ? (navigator.getGamepads() as unknown as readonly (PadLike | null)[]) : []
  const steam = steamPads()
  return steam.length ? [...own, ...steam] : own
}

/** The page can read game controllers at all (through the browser, or the desktop app's own Steam Controller reader). */
export function padApiAvailable(): boolean {
  return (typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function') || steamPadReaderAvailable()
}

// --- a scripted pad, for development, demos and checking a packaged build -----------------------
// `?simpad=1` plays a loop, `?simpad=hold` holds one moment still (for a screenshot). In the desktop
// app the same switches come from EDHOTAS_DEV_PARAMS (see devParams in ./desktop.ts). The script
// goes through the same reader as a real pad, so everything after it runs as it does for one.

type Held = { buttons?: number[]; axes?: [number, number, number, number]; lt?: number; rt?: number }

/** One still moment: A and the right bumper held, the left stick pushed up and right, the right trigger half pulled. */
export const PAD_HOLD: Held = { buttons: [0, 5], axes: [0.55, -0.7, 0, 0], rt: 0.5 }

/** The loop: [start ms, what is held until the next step]. */
export const PAD_LOOP: readonly (readonly [number, Held])[] = [
  [0, {}],
  [600, { buttons: [0] }],
  [1100, {}],
  [1500, { axes: [0, -0.9, 0, 0] }],
  [2300, { axes: [0.8, 0, 0, 0] }],
  [3100, { axes: [0, 0, 0.7, 0.4] }],
  [3900, { rt: 1 }],
  [4600, { lt: 0.6, buttons: [4] }],
  [5400, { buttons: [12] }],
  [5900, { buttons: [15] }],
  [6400, { buttons: [3, 1] }],
  [7200, {}],
]
export const PAD_LOOP_MS = 8000

function scriptedPad(h: Held): PadLike {
  const buttons = Array.from({ length: 17 }, (_, i) => {
    const value = i === 6 ? (h.lt ?? 0) : i === 7 ? (h.rt ?? 0) : h.buttons?.includes(i) ? 1 : 0
    return { pressed: value > 0.5 || !!h.buttons?.includes(i), value }
  })
  return { connected: true, mapping: 'standard', id: 'Scripted Xbox 360 Controller (STANDARD GAMEPAD)', buttons, axes: h.axes ?? [0, 0, 0, 0] }
}

/**
 * `?simpad=steam`: a Steam Controller with A and the R4 grip button held (its grips come after the
 * standard buttons, as from its own readers), rocked slowly from side to side and tipped towards
 * the player, as its motion sensor would report it.
 */
export function scriptedSteamPadReader(): PadReader {
  const buttons = Array.from({ length: PAD_BUTTONS.length + STEAM_GRIP_BUTTONS.length }, (_, i) => {
    const on = i === 0 || i === PAD_BUTTONS.length + 2
    return { pressed: on, value: on ? 1 : 0 }
  })
  const t0 = Date.now()
  return new PadReader(() => [{ connected: true, mapping: 'standard', id: 'Steam Controller (scripted)', buttons, axes: [0, 0, 0, 0], motion: scriptedMotion((Date.now() - t0) / 1000) }])
}

/**
 * The scripted rocking at `t` seconds: rolled ±25° every 4 s, tipped 30° towards the player, and
 * twisted ±20° about the vertical every 6 s.
 */
export function scriptedMotion(t: number): Motion {
  const DEG = Math.PI / 180
  const w = (2 * Math.PI) / 4
  const roll = 25 * DEG * Math.sin(w * t)
  const rollRate = 25 * w * Math.cos(w * t) // degrees a second
  const tip = 30 * DEG
  // Gravity's reaction (up) in the sensor's frame (x right, y forward, z out of the face): tipped
  // about x so the front rises, then rolled about y (right side down for a positive roll).
  const up: [number, number, number] = [-Math.sin(roll) * Math.cos(tip), Math.sin(tip), Math.cos(roll) * Math.cos(tip)]
  const r2 = (v: number) => Math.round(v * 100) / 100 || 0
  // Twisting turns it about the vertical, which is `up` in the sensor's frame (+ = to the left).
  const w2 = (2 * Math.PI) / 6
  const twistRate = -20 * w2 * Math.cos(w2 * t)
  const gyro = [twistRate * up[0], rollRate + twistRate * up[1], twistRate * up[2]].map((v) => Math.round(v) || 0) as [number, number, number]
  return { accel: [r2(up[0]), r2(up[1]), r2(up[2])], gyro }
}

/** A reader of the scripted pad: still (`hold`) or playing the loop from when it is created. */
export function scriptedPadReader(hold: boolean): PadReader {
  const t0 = Date.now()
  return new PadReader(() => {
    if (hold) return [scriptedPad(PAD_HOLD)]
    const at = (Date.now() - t0) % PAD_LOOP_MS
    let step = PAD_LOOP[0][1]
    for (const [ms, h] of PAD_LOOP) if (at >= ms) step = h
    return [scriptedPad(step)]
  })
}
