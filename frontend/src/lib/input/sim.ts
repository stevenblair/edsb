// Simulated capture for development, demos and tests: `?siminput=1` (or `#siminput`).
// Plays a scripted loop of realistic activity on both devices, or holds one scripted moment with
// `&simfreeze=<n>` (for screenshots). `window.__simInput` lets a tester drive it by hand. Snapshots
// go through exactly the same pipeline as a real backend's.
import { STECS_VARIANTS } from '../devices/vkb-stecs'
import { SourceEvents, now } from './emitter'
import type { InputDeviceInfo, InputSnapshot, InputSource, InputStatus, PovDir } from './types'

export const SIM_STICK = '231D0200'
export const SIM_THROTTLE = '4098BD64'

interface DevState {
  buttons: Set<number>
  axes: Record<string, number>
  pov: PovDir[]
}

/**
 * The real throttle's idle state (from the author's unit): maintained toggle positions and lever
 * detents rest held, both levers at +1, the slider paddle at +1 and the dial at -0.68.
 */
export const THROTTLE_IDLE_BUTTONS = [4, 23, 30, 31, 58, 65, 67, 71, 73, 75, 79, 88, 91, 95]

/** Stick base throttle wheel and the throttle's white knob as they rest on the author's units. */
export const STICK_REST_Z = -0.354
export const THROTTLE_REST_RZ = 0.27

/** Resting positions: centred stick, the throttle as it really idles. */
function restState(): Record<string, DevState> {
  return {
    [SIM_STICK]: {
      buttons: new Set(),
      axes: { Joy_XAxis: 0, Joy_YAxis: 0, Joy_ZAxis: STICK_REST_Z, Joy_RXAxis: 0, Joy_RYAxis: 0, Joy_RZAxis: 0 },
      pov: [],
    },
    [SIM_THROTTLE]: {
      buttons: new Set(THROTTLE_IDLE_BUTTONS),
      axes: {
        Joy_XAxis: 0,
        Joy_YAxis: 0,
        Joy_ZAxis: 0,
        Joy_RXAxis: 1,
        Joy_RYAxis: 1,
        Joy_RZAxis: THROTTLE_REST_RZ,
        Joy_UAxis: 1,
        Joy_VAxis: -0.68,
      },
      pov: [],
    },
  }
}

/** The simulated Omni Throttles (`&simomni=left|right`), in the throttle's place. */
export const SIM_OMNI = { left: '231D3201', right: '231D3200' } as const

/**
 * The same script with an Omni Throttle where the WinWing throttle was: `other` is the stick's own
 * part of the script at another moment, so that the two grips do not move as one.
 */
export function withOmni(s: Record<string, DevState>, omni: string, other: Record<string, DevState>): Record<string, DevState> {
  return { [SIM_STICK]: s[SIM_STICK], [omni]: other[SIM_STICK] }
}

/**
 * The same with a STECS in the throttle's place: its levers go as the throttle's do, and its buttons
 * and small axes as the other half of the stick's script.
 */
export function withStecs(s: Record<string, DevState>, id: string, other: Record<string, DevState>): Record<string, DevState> {
  const { Joy_RXAxis: r, Joy_RYAxis: l } = s[SIM_THROTTLE].axes
  const o = other[SIM_STICK]
  const { Joy_XAxis: x, Joy_YAxis: y, Joy_RXAxis: rx, Joy_RYAxis: ry } = o.axes
  const axes =
    STECS_VARIANTS[id].grip === 'space'
      ? { Joy_XAxis: x, Joy_YAxis: y, Joy_ZAxis: r, Joy_RXAxis: rx, Joy_RYAxis: ry }
      : { Joy_XAxis: r, Joy_YAxis: l, Joy_ZAxis: 0, Joy_RXAxis: rx, Joy_RYAxis: ry }
  // The mode knob sits in its first position.
  const buttons = new Set([...o.buttons].filter((n) => n < 3 || n > 7).concat(3))
  return { [SIM_STICK]: s[SIM_STICK], [id]: { buttons, axes, pov: [] } }
}

export const LOOP_MS = 22000

const between = (t: number, a: number, b: number) => t >= a && t < b
const ease = (x: number) => 0.5 - 0.5 * Math.cos(Math.PI * Math.max(0, Math.min(1, x)))
/** 0 → 1 → 0 over [a, b], eased at both ends (0 outside). */
const bump = (t: number, a: number, b: number) => (between(t, a, b) ? Math.sin((Math.PI * (t - a)) / (b - a)) ** 2 : 0)

/**
 * Sets a throttle lever (+1 = fully aft at IDLE) and its IDLE detent button, which the real
 * hardware holds only while the lever sits in the detent.
 */
function lever(th: DevState, axis: 'Joy_RXAxis' | 'Joy_RYAxis', v: number): void {
  th.axes[axis] = v
  const idle = axis === 'Joy_RXAxis' ? 30 : 31
  if (v < 0.95) th.buttons.delete(idle)
  else th.buttons.add(idle)
}

/** A maintained toggle moved out of its resting position: release one key, press the other. */
function toggle(d: DevState, from: number, to: number): void {
  d.buttons.delete(from)
  d.buttons.add(to)
}

/** Short encoder clicks: `n` pulses of `on` ms every `period` ms starting at `a`. */
function pulses(t: number, a: number, n: number, period = 160, on = 60): boolean {
  if (t < a || t >= a + n * period) return false
  return (t - a) % period < on
}

/** Pure: the scripted state at time `t` (ms) within the loop. */
export function scriptAt(t: number): Record<string, DevState> {
  const s = restState()
  const st = s[SIM_STICK]
  const th = s[SIM_THROTTLE]
  t = ((t % LOOP_MS) + LOOP_MS) % LOOP_MS
  // Trigger taps.
  if (between(t, 0, 220) || between(t, 900, 1100)) st.buttons.add(1)
  // Throttle thumb button tap.
  if (between(t, 1400, 1650)) th.buttons.add(11)
  // A3 hat up held for two seconds.
  if (between(t, 2000, 4000)) st.buttons.add(6)
  // A1 thumb hat: up, a diagonal, right.
  if (between(t, 4500, 5300)) st.pov = ['Up']
  else if (between(t, 5300, 5900)) st.pov = ['Up', 'Right']
  else if (between(t, 5900, 6400)) st.pov = ['Right']
  // Landing gear toggle: from UP (73, resting) to DOWN (74) and back later.
  if (between(t, 6600, 12800)) toggle(th, 73, 74)
  // Throttle levers: the right one pulled forward to 70 % of its travel and back, the left one a
  // little later all the way forward (both rest aft at +1, in the IDLE detent).
  lever(th, 'Joy_RXAxis', 1 - 1.4 * bump(t, 7000, 10000))
  lever(th, 'Joy_RYAxis', 1 - 1.9 * bump(t, 7600, 11200))
  // Stick: a slow circle with the grip twisting back and forth as it goes.
  if (between(t, 10500, 12500)) {
    const a = ((t - 10500) / 2000) * Math.PI * 2
    const r = 0.8 * ease((t - 10500) / 400) * ease((12500 - t) / 400)
    st.axes.Joy_XAxis = r * Math.sin(a)
    st.axes.Joy_YAxis = -r * Math.cos(a)
    st.axes.Joy_RZAxis = 0.6 * r * Math.sin(2 * a)
  }
  // Boat switch forward, then a button the model does not know.
  if (between(t, 13000, 13300)) toggle(th, 23, 22) // the boat switch rests in the middle (23)
  if (between(t, 13700, 14000)) th.buttons.add(63)
  // Castle switch up, held.
  if (between(t, 14500, 15700)) th.buttons.add(12)
  // Twist, a quick decisive flick.
  if (between(t, 16000, 16700)) st.axes.Joy_RZAxis = 0.75 * Math.sin((Math.PI * (t - 16000)) / 700)
  // Encoders: HDG clicked + four times, then − twice; the stick's En1 up three times.
  if (pulses(t, 16900, 4)) th.buttons.add(98)
  if (pulses(t, 17700, 2)) th.buttons.add(97)
  if (pulses(t, 17000, 3, 200)) st.buttons.add(23)
  // Base: slider paddle and dial swept, the white knob turned, the stick's throttle wheel rolled.
  th.axes.Joy_UAxis = 1 - 1.6 * bump(t, 18000, 20500)
  th.axes.Joy_VAxis = -0.68 + 1.5 * bump(t, 18400, 20800)
  th.axes.Joy_RZAxis = THROTTLE_REST_RZ - 1.1 * bump(t, 18200, 20200)
  st.axes.Joy_ZAxis = STICK_REST_Z + 1.2 * bump(t, 18600, 21000)
  // MASTER ARM from SIM (95, resting) to ARM (93) while the knobs move.
  if (between(t, 18000, 21000)) toggle(th, 95, 93)
  // The ministick on the right grip nudged around.
  if (between(t, 19000, 20600)) {
    const a = ((t - 19000) / 1600) * Math.PI * 2
    const r = 0.7 * bump(t, 19000, 20600) ** 0.5
    th.axes.Joy_XAxis = r * Math.cos(a)
    th.axes.Joy_YAxis = r * Math.sin(a)
  }
  return s
}

/** Fixed moments for screenshots (`&simfreeze=<n>`). */
export function momentState(n: number): Record<string, DevState> {
  const s = restState()
  const st = s[SIM_STICK]
  const th = s[SIM_THROTTLE]
  switch (n) {
    case 1: // trigger pulled
      st.buttons.add(1)
      break
    case 2: // A1 hat diagonal
      st.pov = ['Up', 'Right']
      break
    case 3: // A3 hat held up + pitch at 70 % + the boat switch pushed forward
      th.buttons.delete(23)
      th.buttons.add(22)
      st.axes.Joy_YAxis = 0.7
      st.buttons.add(6)
      break
    case 4: // the stick deflected (an analogue control, for the inspector's live bar)
      st.axes.Joy_XAxis = 0.42
      st.axes.Joy_YAxis = -0.7
      break
    case 5: // a throttle button that is not on the model
      th.buttons.add(63)
      break
    case 6: // right throttle lever pushed to 70 % of its travel (out of the IDLE detent)
      lever(th, 'Joy_RXAxis', -0.4)
      break
    case 7: // landing gear toggle moved from UP to DOWN
      toggle(th, 73, 74)
      break
    case 8: // posed: stick hard right and pulled back, twisted clockwise; left lever forward, right aft
      st.axes.Joy_XAxis = 0.95
      st.axes.Joy_YAxis = 0.85
      st.axes.Joy_RZAxis = 0.6
      lever(th, 'Joy_RYAxis', -0.9)
      toggle(th, 73, 74)
      th.buttons.add(12) // castle up, held
      break
    case 9: // posed: stick forward-left twisted anticlockwise, A1 hat up; both levers part forward
      st.axes.Joy_XAxis = -0.7
      st.axes.Joy_YAxis = -0.8
      st.axes.Joy_RZAxis = -0.5
      st.pov = ['Up']
      lever(th, 'Joy_RXAxis', 0.1)
      lever(th, 'Joy_RYAxis', -0.3)
      toggle(th, 23, 22) // boat forward
      toggle(th, 95, 93) // master arm ARM
      th.axes.Joy_UAxis = -0.4
      th.axes.Joy_VAxis = 0.6
      break
    case 10: // everything at once: trigger, A3 hat right, stick back-right, levers split, wheel rolled
      st.buttons.add(1)
      st.buttons.add(7)
      st.axes.Joy_XAxis = 0.5
      st.axes.Joy_YAxis = 0.5
      st.axes.Joy_ZAxis = 0.7
      lever(th, 'Joy_RXAxis', -0.8)
      lever(th, 'Joy_RYAxis', 0.4)
      th.axes.Joy_XAxis = 0.6
      th.axes.Joy_YAxis = -0.5
      th.axes.Joy_RZAxis = -0.7
      toggle(th, 79, 77) // flap AUTO
      break
  }
  return s
}

function toSnapshot(device: string, d: DevState, t: number): InputSnapshot {
  return { device, buttons: [...d.buttons].sort((a, b) => a - b), axes: { ...d.axes }, pov: [...d.pov], t }
}

function sig(d: DevState): string {
  let s = [...d.buttons].sort((a, b) => a - b).join(',') + '|' + d.pov.join(',')
  for (const k in d.axes) s += `|${Math.round(d.axes[k] * 1000)}`
  return s
}

export interface SimHook {
  press(device: string, n: number): void
  release(device: string, n: number): void
  axis(device: string, key: string, value: number): void
  pov(device: string, dirs: PovDir[] | string): void
  /** Hold a scripted moment (0 = rest). */
  moment(n: number): void
  play(): void
  pause(): void
}

/** "stick" | "throttle" | ED id -> ED id. */
function devId(d: string): string {
  const l = d.toLowerCase()
  if (l === 'stick') return SIM_STICK
  if (l === 'throttle') return SIM_THROTTLE
  return d.toUpperCase()
}

export class SimSource extends SourceEvents implements InputSource {
  readonly kind = 'desktop' as const // behaves like the desktop backend (no permission step)
  readonly simulated = true
  private running = false
  private timer: ReturnType<typeof setInterval> | null = null
  private t0 = 0
  private state = restState()
  private sigs = new Map<string, string>()
  private manual = false
  private wanted: string[] = []

  constructor(
    private freeze: number | null = null,
    /** An Omni Throttle's or a STECS's id: simulated in place of the throttle. */
    private omni: string | null = null,
  ) {
    super()
    this.state = this.dress(restState(), restState())
  }

  private dress(s: Record<string, DevState>, other: Record<string, DevState>): Record<string, DevState> {
    if (!this.omni) return s
    return (STECS_VARIANTS[this.omni] ? withStecs : withOmni)(s, this.omni, other)
  }

  private info(): InputDeviceInfo[] {
    return [SIM_STICK, this.omni ?? SIM_THROTTLE]
      .filter((d) => !this.wanted.length || this.wanted.includes(d))
      .map((device) => ({
        device,
        name: device === SIM_STICK ? 'Simulated VKB Gladiator EVO' : this.omni ? `Simulated VKB ${STECS_VARIANTS[this.omni] ? 'STECS' : 'Omni Throttle'}` : 'Simulated WinWing Orion 2 throttle',
        connected: this.running,
        buttons: 128,
        axes: Object.keys(this.state[device].axes),
        // Like the real throttle, whose descriptor has no hat switch.
        hasPov: device !== SIM_THROTTLE && !STECS_VARIANTS[device],
      }))
  }

  async status(): Promise<InputStatus> {
    return {
      kind: 'desktop',
      supported: true,
      running: this.running,
      devices: this.info(),
      note: 'Simulated input (siminput): scripted activity, not your hardware.',
    }
  }

  private emit(force = false): void {
    if (!this.running) return
    const t = now()
    for (const [id, d] of Object.entries(this.state)) {
      if (this.wanted.length && !this.wanted.includes(id)) continue
      const s = sig(d)
      if (!force && this.sigs.get(id) === s) continue
      this.sigs.set(id, s)
      this.snapshots.emit(toSnapshot(id, d, t))
    }
  }

  private tick = () => {
    if (this.manual) return
    const t = now() - this.t0
    this.state = this.dress(scriptAt(t), scriptAt(t + LOOP_MS / 2))
    this.emit()
  }

  async start(devices: string[]): Promise<InputStatus> {
    this.wanted = devices
    this.running = true
    this.sigs.clear()
    this.state = this.dress(restState(), restState())
    this.emit(true) // the resting state first, so rest positions are learned
    if (this.freeze !== null) {
      const n = this.freeze
      this.manual = true
      this.state = this.dress(momentState(n), momentState(n))
      this.emit()
    } else if (!this.manual) {
      this.t0 = now() + 600
      // 60 Hz, like the real backends at their fastest, so motion in demos is as smooth as live.
      this.timer = setInterval(this.tick, 16)
    }
    this.install()
    return this.status()
  }

  async stop(): Promise<void> {
    this.running = false
    if (this.timer) clearInterval(this.timer)
    this.timer = null
  }

  private takeOver(): void {
    this.manual = true
  }

  /** The tester hook on window.__simInput. */
  readonly hook: SimHook = {
    press: (device, n) => {
      this.takeOver()
      this.state[devId(device)]?.buttons.add(n)
      this.emit()
    },
    release: (device, n) => {
      this.takeOver()
      this.state[devId(device)]?.buttons.delete(n)
      this.emit()
    },
    axis: (device, key, value) => {
      this.takeOver()
      const d = this.state[devId(device)]
      if (d) d.axes[key.startsWith('Joy_') ? key : `Joy_${key}Axis`] = Math.max(-1, Math.min(1, value))
      this.emit()
    },
    pov: (device, dirs) => {
      this.takeOver()
      const d = this.state[devId(device)]
      if (d) d.pov = (typeof dirs === 'string' ? dirs.split(/[+, ]+/).filter(Boolean) : dirs) as PovDir[]
      this.emit()
    },
    moment: (n) => {
      this.takeOver()
      this.state = this.dress(momentState(n), momentState(n))
      this.emit()
    },
    play: () => {
      this.manual = false
      this.t0 = now()
      if (!this.timer && this.running) this.timer = setInterval(this.tick, 16)
    },
    pause: () => this.takeOver(),
  }

  private install(): void {
    if (typeof window !== 'undefined') (window as unknown as { __simInput?: SimHook }).__simInput = this.hook
  }
}
