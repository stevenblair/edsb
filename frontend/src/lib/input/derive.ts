// Pure derivations from raw snapshots: which ED keys are "on", what changed, and a bounded,
// coalesced event log. No Svelte, no DOM.
//
// Activity vs state. Real hardware rests with inputs held: maintained toggles sit in a position,
// lever detents are closed, levers rest at full travel. So:
//   - inputs already held in the first snapshot after capture starts are "resting": state only,
//     no glow, no log entry, no follow;
//   - a change (press, release, decisive axis move) is activity: it glows brightly and drives the
//     monitor, follow mode and assign-by-press;
//   - a held input whose last change is older than FRESH_MS decays from the bright glow to a calm
//     "held" indication;
//   - releasing a resting (or long-held) input is activity too: the player moved a switch.
import { isAxisKey } from '../core/keys'
import type { ActiveKey, InputEvent, InputSnapshot, PovDir } from './types'

/** Axis is "active" past this fraction of its travel from rest… */
export const AXIS_ON = 0.08
/** …and stays active until it falls back under this… */
export const AXIS_OFF = 0.05
/**
 * …for this long: an axis swept through its centre (stick from left to right) passes under
 * AXIS_OFF for a moment, and would otherwise flicker out of the live highlight.
 */
export const AXIS_HOLD_MS = 200
/** Pos_/Neg_ half-axis keys switch on past ±50% of the absolute position (as ED reads them). */
export const HALF_ON = 0.5
export const HALF_OFF = 0.45
/** A move this far from rest is a deliberate action (follow mode, assign by pressing). */
export const DECISIVE = 0.5
/**
 * An axis is in use only while it moves: one that stays within SETTLE_EPS (of its -1..1 range) for
 * SETTLE_MS is done, wherever it stopped, and that position becomes its new rest. A lever left
 * part-way, or a sensor's small jitter, does not keep it lit.
 */
export const SETTLE_MS = 200
export const SETTLE_EPS = 0.03
/** A held button / hat direction glows brightly this long after it changed, then shows as held. */
export const FRESH_MS = 2500
/**
 * A switch moved to a new position stays there (held): unlike a button held down, that is not the
 * player still pressing, so its glow is just this long (DeviceTracker `switchKeys`).
 */
export const SWITCH_GLOW_MS = 300
/**
 * A switch moved off a resting position keeps its control glowing this long, so a switch flicked
 * "off" is visible. A button pressed and released stops glowing at once.
 */
export const FLASH_MS = 300

export const POV_DIRS: readonly PovDir[] = ['Up', 'Right', 'Down', 'Left']
export const povKey = (d: PovDir) => `Joy_POV1${d}`
export const buttonKey = (n: number) => `Joy_${n}`

/** Deflection from rest as a fraction (0..1) of the travel available in that direction. */
export function axisAmount(value: number, rest: number): number {
  const d = value - rest
  const room = d >= 0 ? 1 - rest : 1 + rest
  if (room <= 1e-6) return 0
  const a = Math.abs(d) / room
  return a > 1 ? 1 : a
}

interface AxisTrack {
  rest: number
  value: number
  amount: number
  active: boolean
  /** One-shot latch: a decisive move was reported during this activation. */
  decisive: boolean
  /** Half-axis keys while the axis is being operated (activity)… */
  pos: boolean
  neg: boolean
  /** …and by absolute position alone (state: what ED currently sees held). */
  posHeld: boolean
  negHeld: boolean
  /** Settling: reference value and when it was last exceeded. */
  anchor: number
  anchorT: number
  /** While active: when it last fell back near rest (null while it is out past AXIS_OFF). */
  quietSince: number | null
  /** Furthest from rest in this activation (a real movement passes AXIS_NOTE; a wobble does not). */
  peak: number
}

interface KeyTrack {
  /** When it last turned on (ms); -Infinity for inputs resting on since capture began. */
  since: number
  resting: boolean
}

export interface StepResult {
  /** Activity, glowing brightly: fresh buttons / POV directions, active axes, their half keys. */
  active: ActiveKey[]
  /** State: every button / POV direction / half-axis key currently on (fresh or not). */
  held: string[]
  /** Switches moved off a resting position less than FLASH_MS ago (their control still flashes). */
  flash: string[]
  /** Keys (buttons, POV, half axes) that switched on in this step. */
  pressed: string[]
  released: string[]
  /** Of `released`: those that had been resting or held past FRESH_MS (a switch being moved). */
  releasedLong: string[]
  /** Axis keys that became active / inactive / moved decisively for the first time this activation. */
  axisOn: string[]
  axisOff: string[]
  decisive: string[]
  /** Raw axis positions -1..1 of this snapshot. */
  axes: Record<string, number>
  /** When the classification will next change without new input (decay, flash end), or null. */
  nextChange: number | null
}

/**
 * Tracks one device across snapshots. Rest positions and resting inputs are learned from the first
 * snapshot; axis rest is re-learned when an axis is left still for a while.
 */
export class DeviceTracker {
  private axes = new Map<string, AxisTrack>()
  private keys = new Map<string, KeyTrack>()
  private releasedAt = new Map<string, number>()
  private last: InputSnapshot | null = null

  /**
   * `switchKeys`: the inputs that are positions of a switch that stays put (a toggle, a boat
   * switch): moved there, they glow only SWITCH_GLOW_MS (or as long as `freshMs`, if shorter).
   */
  constructor(
    readonly device: string,
    private freshMs = FRESH_MS,
    private switchKeys: ReadonlySet<string> = new Set(),
  ) {}

  private glowMs(k: string): number {
    return this.switchKeys.has(k) && Number.isFinite(this.freshMs) ? Math.min(SWITCH_GLOW_MS, this.freshMs) : this.freshMs
  }

  /** Forget everything (device unplugged, capture restarted). Returns the keys that were on. */
  reset(): string[] {
    const was = [...this.keys.keys()]
    this.keys.clear()
    this.axes.clear()
    this.releasedAt.clear()
    this.last = null
    return was
  }

  get learned(): boolean {
    return this.last !== null
  }

  restOf(key: string): number | undefined {
    return this.axes.get(key)?.rest
  }

  /** Re-evaluate the last snapshot at a later time (glow decay), without new input. */
  refresh(now: number): StepResult | null {
    return this.last ? this.step(this.last, now) : null
  }

  step(s: InputSnapshot, now: number): StepResult {
    const first = this.last === null
    this.last = s
    const active: ActiveKey[] = []
    const held: string[] = []
    const onNow = new Set<string>()
    const pressed: string[] = []
    const released: string[] = []
    const releasedLong: string[] = []
    const axisOn: string[] = []
    const axisOff: string[] = []
    const decisive: string[] = []
    let nextChange: number | null = null
    const due = (t: number) => {
      if (Number.isFinite(t) && t > now && (nextChange === null || t < nextChange)) nextChange = t
    }

    // Buttons and POV directions.
    const digital = (k: string) => {
      onNow.add(k)
      let kt = this.keys.get(k)
      if (!kt) {
        kt = first ? { since: -Infinity, resting: true } : { since: now, resting: false }
        this.keys.set(k, kt)
        this.releasedAt.delete(k)
        if (!first) pressed.push(k)
      }
      held.push(k)
      const glow = this.glowMs(k)
      if (!kt.resting && now - kt.since < glow) {
        active.push({ key: k, amount: 1 })
        due(kt.since + glow)
      }
    }
    for (const n of s.buttons) digital(buttonKey(n))
    for (const d of POV_DIRS) if (s.pov.includes(d)) digital(povKey(d))
    // Named inputs (keyboard keys, mouse buttons).
    if (s.keys) for (const k of s.keys) digital(k)

    // Axes.
    const halves: ActiveKey[] = []
    for (const key in s.axes) {
      const v = s.axes[key]
      let t = this.axes.get(key)
      if (!t) {
        t = { rest: v, value: v, amount: 0, active: false, decisive: false, pos: false, neg: false, posHeld: false, negHeld: false, anchor: v, anchorT: now, quietSince: null, peak: 0 }
        this.axes.set(key, t)
      }
      t.value = v
      // Settling: a parked axis becomes the new rest.
      if (Math.abs(v - t.anchor) > SETTLE_EPS) {
        t.anchor = v
        t.anchorT = now
      }
      // Stopped moving: done, and parked here is its new rest.
      const settled = t.active && now - t.anchorT >= SETTLE_MS
      if (settled) t.rest = v
      t.amount = axisAmount(v, t.rest)
      const wasActive = t.active
      if (!wasActive) t.active = t.amount > AXIS_ON
      else if (settled) t.active = false
      else if (t.quietSince !== null) {
        // Holding on after a real movement came back near rest (see below): only a clear move out
        // again (past AXIS_ON) ends the hold; jitter around rest does not restart it.
        if (t.amount > AXIS_ON) t.quietSince = null
        else if (now - t.quietSince >= AXIS_HOLD_MS) t.active = false
        else due(t.quietSince + AXIS_HOLD_MS)
      } else if (t.amount < AXIS_OFF) {
        // Back near rest. A real movement (past AXIS_NOTE) is held on for AXIS_HOLD_MS, so a stick
        // swept through its centre does not flicker off; a wobble under a resting hand ends now.
        if (t.peak >= AXIS_NOTE) {
          t.quietSince = now
          due(now + AXIS_HOLD_MS)
        } else t.active = false
      }
      if (!t.active) {
        t.quietSince = null
        t.peak = 0
      } else t.peak = Math.max(t.peak, t.amount)
      if (t.active && !wasActive) {
        axisOn.push(key)
        t.decisive = false
      } else if (!t.active && wasActive) axisOff.push(key)
      if (t.active && !t.decisive && t.amount > DECISIVE) {
        t.decisive = true
        decisive.push(key)
      }
      if (t.active) due(t.anchorT + SETTLE_MS)
      t.posHeld = t.posHeld ? v >= HALF_OFF : v > HALF_ON
      t.negHeld = t.negHeld ? v <= -HALF_OFF : v < -HALF_ON
      // Half-axis keys glow only while the axis is being operated.
      t.pos = t.active && t.posHeld
      t.neg = t.active && t.negHeld
      if (t.active) active.push({ key, amount: t.amount })
      for (const [on, glow, k] of [
        [t.posHeld, t.pos, `Pos_${key}`],
        [t.negHeld, t.neg, `Neg_${key}`],
      ] as const) {
        if (!on) continue
        onNow.add(k)
        held.push(k)
        if (glow) halves.push({ key: k, amount: 1 })
        if (!this.keys.has(k)) {
          this.keys.set(k, first || !glow ? { since: -Infinity, resting: true } : { since: now, resting: false })
          this.releasedAt.delete(k)
          if (glow) pressed.push(k)
        }
      }
    }
    // Axes that vanished from the snapshot count as released.
    for (const [key, t] of this.axes) {
      if (key in s.axes) continue
      if (t.active) axisOff.push(key)
      this.axes.delete(key)
    }
    for (const h of halves) active.push(h)

    for (const [k, kt] of this.keys) {
      if (onNow.has(k)) continue
      this.keys.delete(k)
      released.push(k)
      // Only a switch moved off a resting position keeps glowing briefly (otherwise nothing would
      // show it moved); a button pressed and let go stops glowing as soon as it is released.
      if (kt.resting || now - kt.since >= this.freshMs) {
        releasedLong.push(k)
        this.releasedAt.set(k, now)
      } else this.releasedAt.delete(k)
    }
    const flash: string[] = []
    for (const [k, at] of this.releasedAt) {
      if (now - at < FLASH_MS) {
        flash.push(k)
        due(at + FLASH_MS)
      } else this.releasedAt.delete(k)
    }
    return { active, held, flash, pressed, released, releasedLong, axisOn, axisOff, decisive, axes: s.axes, nextChange }
  }
}

/** A full axis key ("Joy_ZAxis", "GamePad_LStickX"), as opposed to a button, POV or half-axis key. */
export function isAxisBase(k: string): boolean {
  return isAxisKey(k)
}

// ---- Event log ---------------------------------------------------------------------------------

export const LOG_LIMIT = 200

/**
 * An axis movement counts as an input of its own (a line in the history, the "last input") once it
 * has gone this far from rest. A stick left under a hand, or touched lightly, wobbles in and out of
 * AXIS_ON many times a second without getting this far.
 */
export const AXIS_NOTE = 0.2

/**
 * Newest-first bounded log. Presses and releases are always logged; an axis gets one entry when
 * it becomes active, which is then updated in place while it moves (not one entry per sample). An
 * axis entry that goes back to rest without passing AXIS_NOTE (a wobble) is dropped again.
 */
export class InputLog {
  entries: InputEvent[] = []
  private seq = 0
  /** Open axis entries by "device:key" -> entry id. */
  private open = new Map<string, number>()
  /** Axis entries that passed AXIS_NOTE since takeNoticed() was last called. */
  private noticed: number[] = []

  constructor(private limit = LOG_LIMIT) {}

  private push(e: Omit<InputEvent, 'id'>): InputEvent {
    const ev: InputEvent = { id: ++this.seq, ...e }
    this.entries.unshift(ev)
    if (this.entries.length > this.limit) {
      const dropped = this.entries.splice(this.limit)
      for (const d of dropped) if (this.open.get(`${d.device}:${d.key}`) === d.id) this.open.delete(`${d.device}:${d.key}`)
    }
    return ev
  }

  press(device: string, key: string, time: number): InputEvent {
    return this.push({ time, device, key, kind: 'press' })
  }

  release(device: string, key: string, time: number): InputEvent {
    return this.push({ time, device, key, kind: 'release' })
  }

  /**
   * Axis became active, or moved while active: one entry per activation. `amount` is how far it is
   * from rest (0..1 of the travel; unknown counts as a full movement). Returns true if the log changed.
   */
  axis(device: string, key: string, value: number, time: number, amount = 1): boolean {
    const id = this.open.get(`${device}:${key}`)
    if (id !== undefined) {
      const i = this.entries.findIndex((e) => e.id === id)
      if (i >= 0) {
        const old = this.entries[i]
        const was = old.peak ?? 0
        const peak = Math.max(was, amount)
        if (old.value === value && peak === was) return false
        // Replace rather than mutate so keyed views see a new object.
        this.entries[i] = { ...old, value, peak }
        if (peak >= AXIS_NOTE && was < AXIS_NOTE) this.noticed.push(id)
        return true
      }
    }
    const ev = this.push({ time, device, key, kind: 'axis', value, peak: amount })
    this.open.set(`${device}:${key}`, ev.id)
    if (amount >= AXIS_NOTE) this.noticed.push(ev.id)
    return true
  }

  /** Ids of the axis entries that passed AXIS_NOTE since the last call, oldest first. */
  /** True while the entry is an axis still being moved (not closed yet). */
  isOpen(id: number | null): boolean {
    if (id === null) return false
    for (const v of this.open.values()) if (v === id) return true
    return false
  }

  takeNoticed(): number[] {
    const out = this.noticed
    this.noticed = []
    return out
  }

  /**
   * The axis went back to rest: its next movement starts a new entry. An entry that never got past
   * AXIS_NOTE is removed. Returns true if the log changed.
   */
  closeAxis(device: string, key: string): boolean {
    const k = `${device}:${key}`
    const id = this.open.get(k)
    this.open.delete(k)
    if (id === undefined) return false
    const i = this.entries.findIndex((e) => e.id === id)
    if (i < 0 || (this.entries[i].peak ?? 1) >= AXIS_NOTE) return false
    this.entries.splice(i, 1)
    return true
  }

  clear(): void {
    this.entries = []
    this.open.clear()
    this.noticed = []
  }
}
