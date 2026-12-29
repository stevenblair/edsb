// Operating a control on the 3D model with the right mouse button, as if the hardware did it: a
// button is held while the button is; a two-stage trigger adds its second stage once dragged a
// little; a hat or rocker takes the direction it is dragged towards; a rotary encoder (a knob or
// wheel that clicks) turns one detent for each step it is dragged up (turn +, clockwise) or down
// (turn −), each a short pulse as the real one sends. Where such a control has a push, a quick
// click pushes it once and a press held still (HOLD_MS) holds it. A switch that stays put steps
// through its positions, and a two-way one flips with a click. Where the view says which way the
// part under the pointer moves on screen (ManualTarget.screen), every drag follows that instead
// of up/down and across. A stick, ministick or pad stick follows the drag and springs
// back when let go; a throttle lever, wheel or slider follows the drag and stays where it is left.
// The result goes through live input like a device's own report (LiveInput.operate), so the
// callouts glow, the monitor logs it and the ship flies. Pure: the shell (ui/shell-util/manual.ts)
// feeds it pointer offsets and hands its output on.
import type { DeviceControl, DeviceDef } from '../devices/types'

/** Pixels of drag for a full deflection. */
export const FULL_PX = 90
/** Pixels the pointer may wander before a press counts as a drag. */
export const DEAD_PX = 10
/** Pixels of drag per extra stage of a staged trigger. */
export const STAGE_PX = 30
/** Pixels of drag up or down per detent of a rotary encoder. */
export const DETENT_PX = 16
/**
 * A control that can be pushed and also worked another way (a hat, a clicking knob, a ministick, a
 * rotary switch): a press let go sooner than this, without dragging, is a click (one push). Held,
 * it is for dragging: holding never pushes.
 */
export const HOLD_MS = 250
/** Pixels of drag up or down per position of a switch. */
export const SWITCH_STEP_PX = 24
/**
 * A lever with zones past the ends of its axis (DeviceDef.leverZones): how far past an end (in
 * axis units; FULL_PX / 2 pixels per unit) the drag must go to enter the zone.
 */
export const ZONE_PAST = 0.25

/** What the control asks of live input now: the digital inputs held and the axis positions. */
export interface ManualOut {
  held: string[]
  axes: Record<string, number>
  /** A rotary encoder's detents turned since the last call, in order: each input is pulsed (pressed, then let go). */
  pulses?: string[]
  /** On release: the press was a click, so this input (the push) is pulsed once. */
  click?: string
}

type Dir = 'up' | 'right' | 'down' | 'left'
const DIR_GLYPH: Record<string, Dir> = { '↑': 'up', '→': 'right', '↓': 'down', '←': 'left' }
const DIR_WORD: Record<string, Dir> = { up: 'up', right: 'right', down: 'down', left: 'left' }

function dirOf(label: string, glyph?: string): Dir | null {
  if (glyph && DIR_GLYPH[glyph]) return DIR_GLYPH[glyph]
  const w = label.toLowerCase().match(/^(up|right|down|left)\b/)
  return w ? DIR_WORD[w[1]] : null
}

const isCentre = (label: string, glyph?: string) => glyph === '●' || /^(push|press|click)\b/i.test(label)

/** An axis the drag moves. */
interface AxisPlan {
  key: string
  /** Which drag component moves it: across, up and down, or how far (a pad trigger: 0..1). */
  along: 'x' | 'y' | 'pull'
  /** Sign of the drag component that makes the value go up. */
  sign: 1 | -1
  /** Returns to centre (0) when let go, as a stick or pad trigger does. */
  sprung: boolean
  /** Which way on screen the value goes up (ManualTarget.screen): used in place of `along` and `sign`. */
  dir?: ScreenDir
}

export interface ManualTarget {
  def: DeviceDef
  control: DeviceControl
  /** The model is shown mirrored for the other hand (three/models.ts): across-drags are turned over for the axes the mirror turns over. */
  mirrored?: boolean
  /** Inputs bound in the file: where a control can report in two ways (a ministick's axes or its hat mode), the bound one is used. */
  bound?: (key: string) => boolean
  /**
   * The control as the camera sees it, per input key: which way across the screen (x right, y
   * down; unit length) the part under the pointer goes as an axis increases, or towards a switch
   * position or hat direction (three/viewer/probe.ts). The drag then works the part the way the
   * pointer goes, as if pushing it by hand. An input not given keeps the usual way (up the screen
   * is forward, a toggle's first position, a knob's +).
   */
  screen?: Readonly<Record<string, ScreenDir>>
}

/** A direction on screen: x right, y down, unit length. */
export interface ScreenDir {
  x: number
  y: number
}

export class ManualDrag {
  /** Every input of the control: what the drag replaces in live input. */
  readonly inputs: string[]
  private readonly axes: AxisPlan[] = []
  private readonly dirs = new Map<Dir, string>()
  private readonly centre: string | null = null
  private readonly stages: string[] = []
  /** A rotary encoder's turn inputs: dragging up turns it +, down −. */
  private readonly turn: { plus: string; minus: string } | null = null
  /**
   * A switch that stays where it is put (every position reported, as a toggle's): its positions
   * from the top (or clockwise) end down, and which is held now (null: not known).
   */
  private readonly positions: string[] = []
  private readonly current: number | null = null
  private position: number | null = null
  /** Detents turned so far in this drag (+ up, − down). */
  private detents = 0
  private readonly start: Record<string, number> = {}
  /** A lever's zones past the ends of its axis: their keys, and the axis. */
  private readonly zones: { axis: string; reverse?: string; turbo?: string } | null = null
  /** The zone key held now (a lever pulled into reverse or pushed into turbo). */
  private zoneKey: string | null = null
  private moved = false

  /**
   * `at`: where the control's axes are now (the pose), for the ones that stay where they are left.
   * `reported`: the device itself reports (it is plugged in), so a lever let go goes back to what
   * the hardware says rather than staying where the drag left it.
   */
  constructor(
    private readonly t: ManualTarget,
    at: Readonly<Record<string, number>> = {},
    private readonly reported = false,
    /** The device's inputs held now (the pose), for where a switch sits. */
    heldNow: ReadonlySet<string> = new Set(),
  ) {
    const { def, control } = t
    this.inputs = control.inputs.map((i) => i.key)
    // A lever with zones past the ends of its axis: their keys are this drag's too.
    const z = def.leverZones?.[control.id]
    const leverAxis = control.inputs.find((i) => i.type === 'analog')?.key
    if (z && leverAxis) {
      this.zones = { axis: leverAxis, ...z }
      for (const k of [z.reverse, z.turbo]) if (k && !this.inputs.includes(k)) this.inputs.push(k)
    }
    const bound = t.bound ?? (() => false)
    const analog = control.inputs.filter((i) => i.type === 'analog')
    const digital = control.inputs.filter((i) => i.type === 'digital')
    if (control.kind === 'encoder') {
      // Its two turn inputs: + (or up), − (or down).
      const minus = digital.find((i) => i.glyph === '−' || i.glyph === '-' || i.glyph === '↓' || /(−|-|\bdown|\bccw)\s*$/i.test(i.label))
      const plus = digital.find((i) => i !== minus && (i.glyph === '+' || i.glyph === '↑' || /(\+|\bup|\bcw)\s*$/i.test(i.label)))
      if (plus && minus) this.turn = { plus: plus.key, minus: minus.key }
    }

    // Direction sets: a POV hat's and plain buttons' (a ministick can have both, and axes too).
    const sets = new Map<string, Map<Dir, string>>()
    for (const i of digital) {
      const d = dirOf(i.label, i.glyph)
      if (!d) continue
      const set = i.key.startsWith('Joy_POV') ? 'pov' : 'btn'
      let m = sets.get(set)
      if (!m) sets.set(set, (m = new Map()))
      if (!m.has(d)) m.set(d, i.key)
    }
    const score = (keys: string[]) => keys.filter(bound).length
    let dirSet: Map<Dir, string> | null = null
    for (const m of sets.values()) if (!dirSet || score([...m.values()]) > score([...dirSet.values()])) dirSet = m
    // Axes or directions: whichever the file uses; with neither bound, the axes.
    const useAxes = analog.length > 0 && (!dirSet || score(analog.map((a) => a.key)) >= score([...dirSet.values()]))
    if (this.turn) {
      // Turned by dragging up and down; nothing else to work out.
    } else if (useAxes) {
      for (const a of analog) {
        const pull = a.glyph === '⤓' || /Trigger$/.test(a.key)
        const across = a.glyph === '↔' || a.glyph === '⟲' || (!pull && a.glyph !== '↕' && /X|twist|roll/i.test(a.label) && !/Y/.test(a.label))
        // Up the screen is + for a pad (XInput), a mouse wheel rolled away and a rotary knob (↻:
        // up turns it right, clockwise, as the clicking knobs turn); elsewhere + is towards the
        // pilot (a stick pulled back, a throttle lever aft), down the screen.
        const upIsPlus = a.key.startsWith('GamePad_') || a.key === 'Mouse_ZAxis' || a.glyph === '↻'
        let sign: 1 | -1 = across ? 1 : upIsPlus ? -1 : 1
        if (across && t.mirrored && def.mirror?.axes?.includes(a.key)) sign = -1
        const sprung =
          pull ||
          control.kind === 'ministick' ||
          def.role === 'gamepad' ||
          def.role === 'mouse' ||
          (def.role === 'stick' && /^Joy_(X|Y|RZ)Axis$/.test(a.key)) ||
          !!def.sprungAxes?.includes(a.key)
        const dir = pull ? undefined : t.screen?.[a.key]
        this.axes.push({ key: a.key, along: pull ? 'pull' : across ? 'x' : 'y', sign, sprung, dir })
        this.start[a.key] = sprung ? 0 : (at[a.key] ?? (control.kind === 'lever' ? 1 : 0))
      }
      // A lever sitting in a zone starts from inside it, so the drag has to come back out.
      if (this.zones) {
        const { axis, reverse, turbo } = this.zones
        if (reverse && heldNow.has(reverse)) this.start[axis] = 1 + 1.5 * ZONE_PAST
        else if (turbo && heldNow.has(turbo)) this.start[axis] = -1 - 1.5 * ZONE_PAST
      }
    } else if (dirSet && !this.turn) this.dirs = dirSet
    this.centre = digital.find((i) => !dirOf(i.label, i.glyph) && isCentre(i.label, i.glyph))?.key ?? null
    // A switch that stays put (not one the notes call momentary or self-centring), with its
    // positions marked ↑ · ↓ (a toggle), ↷ · ↶ (a rotary switch) or numbered (one with more than
    // three, 1 being the anticlockwise end): stepped through by dragging.
    if (control.kind === 'switch' && !/momentary|auto-centr|self-centr|spring/i.test(control.notes ?? '')) {
      const end = (g?: string) => (g === '↑' || g === '↷' ? 0 : g === '·' ? 1 : g === '↓' || g === '↶' ? 2 : /^[1-9]$/.test(g ?? '') ? 10 - Number(g) : -1)
      const pos = digital.filter((i) => end(i.glyph) >= 0).sort((a, b) => end(a.glyph) - end(b.glyph))
      if (pos.length >= 2) {
        this.positions = pos.map((i) => i.key)
        const i = this.positions.findIndex((k) => heldNow.has(k))
        this.current = i >= 0 ? i : null
        this.position = this.current
        this.dirs = new Map()
      }
    }
    if (!this.turn && !useAxes && !this.dirs.size && !this.positions.length) {
      // Plain buttons and staged triggers: the inputs that are neither a direction nor the push.
      this.stages = digital.filter((i) => !dirOf(i.label, i.glyph) && i.key !== this.centre).map((i) => i.key)
    }
  }

  /**
   * The push of a control that is also worked another way waits for HOLD_MS (a quick press is a
   * click, see release); a plain button is down at once.
   */
  get clickable(): boolean {
    return !!this.centre && (!!this.turn || this.dirs.size > 0 || this.axes.length > 0 || this.positions.length > 0)
  }

  /**
   * Where things are with the pointer `dx`, `dy` pixels from where it was pressed (y down).
   */
  at(dx: number, dy: number): ManualOut {
    const dist = Math.hypot(dx, dy)
    if (dist > DEAD_PX) this.moved = true
    // A plain button is down throughout; a push alongside other ways of working the control is
    // only ever a click (release).
    const pushed = !!this.centre && !this.clickable
    const held: string[] = []
    const axes: Record<string, number> = {}
    for (const a of this.axes) {
      if (a.along === 'pull') {
        axes[a.key] = round3(clamp(dist / FULL_PX, 0, 1))
        continue
      }
      const d = a.dir ? dx * a.dir.x + dy * a.dir.y : (a.along === 'x' ? dx : dy) * a.sign
      const v = this.start[a.key] + d / FULL_PX
      axes[a.key] = round3(clamp(v, -1, 1))
      // Past the idle end (+1) into reverse, past the front (-1) into turbo.
      if (this.zones?.axis === a.key) {
        this.zoneKey = v > 1 + ZONE_PAST ? (this.zones.reverse ?? null) : v < -1 - ZONE_PAST ? (this.zones.turbo ?? null) : null
        if (this.zoneKey) held.push(this.zoneKey)
      }
    }
    if (this.turn) {
      // One detent per DETENT_PX up (+) or down (−) from where it was pressed.
      const want = Math.trunc(-dy / DETENT_PX)
      const pulses: string[] = []
      while (this.detents < want) (this.detents++, pulses.push(this.turn.plus))
      while (this.detents > want) (this.detents--, pulses.push(this.turn.minus))
      if (pushed) held.push(this.centre!)
      return { held, axes, pulses }
    }
    if (this.positions.length) {
      // One position per SWITCH_STEP_PX along the lever's throw (towards the first position is
      // back through the list) from where it sat. Where that is not known, a three-way switch
      // counts from its centre, a two-way one from the end away from the drag.
      const t = this.t.screen?.[this.positions[0]] ?? { x: 0, y: -1 }
      const s = -(dx * t.x + dy * t.y)
      if (Math.abs(s) > DEAD_PX) {
        const steps = Math.sign(s) * Math.max(1, Math.round(Math.abs(s) / SWITCH_STEP_PX))
        const n = this.positions.length
        const from = this.current ?? (n === 3 ? 1 : s < 0 ? 1 : 0)
        this.position = Math.max(0, Math.min(n - 1, from + steps))
      } else if (this.current !== null) this.position = this.current
      // Back where it was pressed, from an unknown position: a three-way switch is at its centre,
      // a two-way one stays where the drag put it.
      else if (this.moved && this.positions.length === 3) this.position = 1
      if (this.position !== null) held.push(this.positions[this.position])
      return { held, axes }
    }
    if (this.dirs.size) {
      for (const d of directions(dx, dy, this.dirs, this.t.screen)) held.push(this.dirs.get(d)!)
      if (pushed) held.push(this.centre!)
    } else if (this.stages.length) {
      // Staged: the first stage at once, one more for each STAGE_PX dragged.
      const n = Math.min(this.stages.length, 1 + Math.floor(dist / STAGE_PX))
      held.push(...this.stages.slice(0, n))
    } else if (pushed) held.push(this.centre!)
    return { held, axes }
  }

  /**
   * Let go, `ms` after the press: buttons come up, sprung axes centre; a lever stays where it was
   * left (unless the device reports itself). A quick press without a drag on a control with a push
   * is a click: `click` says to push it once.
   */
  release(last: ManualOut, ms = Infinity): ManualOut {
    // A two-way switch clicked without a drag flips to its other position (from not known: the
    // second, as the model shows it in the first).
    if (this.positions.length === 2 && !this.moved) this.position = this.current === null ? 1 : 1 - this.current
    const axes: Record<string, number> = {}
    if (!this.reported) for (const a of this.axes) if (!a.sprung && a.key in last.axes) axes[a.key] = last.axes[a.key]
    // A switch stays where it was put (the hardware's own report wins when it is plugged in).
    const stays: string[] = this.positions.length && this.position !== null && !this.reported ? [this.positions[this.position]] : []
    // So does a lever left in its reverse or turbo zone.
    if (this.zoneKey && !this.reported) stays.push(this.zoneKey)
    const out: ManualOut = { held: stays, axes }
    if (this.clickable && !this.moved && ms < HOLD_MS) out.click = this.centre!
    return out
  }
}

/**
 * The directions a drag points to, among those the control has (diagonals hold two). Where the
 * screen says which way each direction tilts the part, the drag picks by that instead.
 */
function directions(dx: number, dy: number, have: Map<Dir, string>, screen?: Readonly<Record<string, ScreenDir>>): Dir[] {
  const dist = Math.hypot(dx, dy)
  if (dist <= DEAD_PX) return []
  if (screen && [...have.values()].every((k) => screen[k])) {
    // Within 67.5° of a direction's tilt: that one, and two at once between neighbours, as the
    // eight-way split below.
    const on = [...have.entries()].map(([d, k]) => [d, (dx * screen[k].x + dy * screen[k].y) / dist] as const)
    const best = on.reduce((a, b) => (b[1] > a[1] ? b : a))
    return on.filter(([d, c]) => d === best[0] || c > 0.383).map(([d]) => d)
  }
  const vertical = have.has('up') || have.has('down')
  const across = have.has('left') || have.has('right')
  const v: Dir = dy < 0 ? 'up' : 'down'
  const h: Dir = dx > 0 ? 'right' : 'left'
  if (!across) return have.has(v) ? [v] : []
  if (!vertical) return have.has(h) ? [h] : []
  // Eight ways: a diagonal when the smaller component is past tan(22.5°) of the larger.
  const ax = Math.abs(dx)
  const ay = Math.abs(dy)
  const out: Dir[] = []
  if (ay >= ax * 0.414) out.push(v)
  if (ax >= ay * 0.414) out.push(h)
  return out.filter((d) => have.has(d))
}

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v)
const round3 = (v: number) => Math.round(v * 1000) / 1000 || 0
