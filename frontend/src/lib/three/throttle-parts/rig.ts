// Motion rig of the Orion 2 / F-15EX throttle: which way and how far every moving part goes for a
// given DeviceInputState (types.ts). ALL directions and travel amounts live in the RIG table below, so
// a part that moves the wrong way on the author's unit is a one-line fix there.
//
// Frames: millimetres, x = pilot's right, y = up, z = towards the pilot (front = -z). Grip-switch
// directions are given in the frame of the grip that carries them (right grip: same axes as the
// base; left grip: built mirrored, but directions below are still written as x = pilot's right).
import * as THREE from 'three'
import type { DeviceInputState } from '../types'
import { winwingOrion2F15ex } from '../../devices/winwing-orion2-f15ex'
import { GRIP_LIFT, SCALE } from './plan'

const D = Math.PI / 180

/** The lever's scale pointer in the built (OFF) pose, and the axle it swings about (mm). */
const POINTER = { y: 151 + GRIP_LIFT, z: SCALE.OFF }
const AXLE = { y: 79, z: -22 }
/** Lever angle (degrees about +x from the built pose) that puts the pointer over scale mark `z`. */
function leverAt(z: number): number {
  const dy = POINTER.y - AXLE.y
  const dz = POINTER.z - AXLE.z
  return (Math.asin((z - AXLE.z) / Math.hypot(dy, dz)) - Math.atan2(dz, dy)) / D
}

/** Position of a toggle along its throw: +1 = towards `dir` (full throw), 0 = centred, -1 = opposite. */
type Throw = Record<string, number>

export const RIG = {
  /** Easing time constants (s). */
  tau: { digital: 0.035, analog: 0.02 },

  /**
   * Throttle levers (Joy_RXAxis right, Joy_RYAxis left). Each lever + grip swings about the steel axle
   * rod across the well (body.ts rod at y 79, z -22; video frames f00409 / f00817 show the arm hubs
   * on that rod). Angles are rotations about +x from the BUILT pose (negative = forward).
   *  - The built pose (grips.ts) is the aft-most stop = OFF: going further aft drives the grip into
   *    the AP panel. The axis saturates at +1 on the IDLE detent; OFF is signalled only by the OFF key
   *    (Joy_1 right / Joy_2 left) while the lever is lifted over the detent and pulled aft.
   *  - Axis +1 = IDLE, -1 = MAX, linear in angle between them; OFF key held adds (off - idle).
   *  - Angles derived from the printed scale (plan.ts SCALE: MAX -36, MIL -14, MID 12, IDLE 30,
   *    OFF 46 mm): the scale pointer is the point on the grip at mid height (y 151 + GRIP_LIFT) and
   *    z 46 in the built pose, i.e. 12 mm aft of the grip centre. It sits over OFF as built; the
   *    IDLE and MAX angles are where it sits over those marks (leverAt below).
   */
  lever: {
    axleY: 79,
    axleZ: -22,
    offDeg: 0,
    idleDeg: leverAt(SCALE.IDLE),
    maxDeg: leverAt(SCALE.MAX),
    pointer: { y: POINTER.y, z: POINTER.z },
  },

  /**
   * Panel toggles: the throw direction is forward (-z); each printed position is +1 (legend printed
   * forward of the switch), 0 (legend printed beside it = centre) or -1 (legend printed aft of it).
   * Throw angle = the bat lean already modelled (front row 0.32 rad, AP panel 0.25 rad).
   */
  panelToggles: {
    'launch-bar': { RETRACT: 1, EXTEND: -1 },
    hook: { UP: 1, DN: -1 },
    'ldg-gear': { UP: 1, DN: -1 },
    'park-brake': { PARK: 1, OFF: -1 },
    flap: { AUTO: 1, HALF: 0, FULL: -1 },
    roll: { 'HDG SEL': 1, 'ATT HOLD': 0, 'STRG SEL': -1 },
    // printed: ALT HOLD forward, A/P OFF beside the switch (centre), ATT HOLD aft
    pitch: { 'ALT HOLD': 1, 'A/P OFF': 0, 'ATT HOLD': -1 },
    'master-arm': { ARM: 1, SAFE: 0, SIM: -1 },
  } as Record<string, Throw>,
  panelToggleThrow: { front: 0.32, ap: 0.25 },

  /**
   * WING FOLD pointer angle per position, as the plan angle atan2(z, x) of the printed tick it aims
   * at (panel-art.ts ticks at -1.75 FOLD, -1.15 HOLD, -0.55 SPREAD). PUSH sinks the knob `pushMm`.
   */
  wingFold: { ticks: { FOLD: -1.75, HOLD: -1.15, SPREAD: -0.55 } as Record<string, number>, builtPointerY: -0.42, pushMm: 1.5 },

  /** Grip 3-position switches: tilt towards `dir` (grip frame) by `deg` for +1. */
  gripSwitches: {
    'rh-speedbrake': { pos: { Fwd: 1, Centre: 0, Aft: -1 }, dir: [0, 0, -1], deg: 10 },
    'rh-boat': { pos: { Fwd: 1, Centre: 0, Aft: -1 }, dir: [0, 0, -1], deg: 15 },
    'lh-toggle': { pos: { Up: 1, Centre: 0, Down: -1 }, dir: [0, 1, 0], deg: 18 },
  } as Record<string, { pos: Throw; dir: [number, number, number]; deg: number }>,

  /**
   * Hats: `up` and `right` as seen looking at the hat's face from outside (grip frame).
   * Thumb face (right grip +x end): up = +y, right = forward (-z). Front faces: up = +y, right = +x.
   */
  hats: {
    'rh-coolie': { up: [0, 1, 0], right: [0, 0, -1] },
    'rh-dome-hat': { up: [0, 1, 0], right: [0, 0, -1] },
    'rh-square-hat': { up: [0, 1, 0], right: [0, 0, -1] },
    'rh-front-hat': { up: [0, 1, 0], right: [1, 0, 0] },
    'lh-mic-hat': { up: [0, 1, 0], right: [1, 0, 0] },
  } as Record<string, { up: [number, number, number]; right: [number, number, number] }>,
  hatDeg: 14,
  hatPushMm: 1,

  /**
   * Geared thumbwheel at the top front of the thumb face (rh-side-5way): Up / Down roll it (the
   * teeth at the front corner go up / down) and spring back, Right / Left lean it forward / aft,
   * Push clicks it in.
   */
  thumbWheel: { rollDeg: 24, leanDeg: 6, pushMm: 1 },

  /** TDC ministick: X +1 = right (+x), Y +1 = down (-y); button-mode / POV keys tilt the same way. */
  tdc: { up: [0, 1, 0] as [number, number, number], right: [1, 0, 0] as [number, number, number], xSign: 1, ySign: 1, maxDeg: 18, pushMm: 1 },

  /** Antenna wheel (Joy_ZAxis): +1 rolls the wheel top away from the pilot (reversed after trying it on a real unit). */
  wheel: { deg: 40, sign: -1 },
  /** White end knob (Joy_RZAxis): +1 = anticlockwise seen from outside the grip end (reversed after trying it on a real unit). */
  rotary: { deg: 135, sign: -1 },

  /**
   * Slider (Joy_UAxis) and Dial (Joy_VAxis): finned wheel-segment levers in a slot, INCR printed at the
   * forward end and DECR aft. The fin stands upright at 0 and leans `deg` either way at the stops.
   * sign +1: axis +1 = fin aft (DECR). From the author's photos read against the live device: the Dial
   * with its fin at the INCR end reported -1, the Slider upright in mid slot reported 0. `deg` is
   * estimated from how far the fin's foot moves along the slot in those photos.
   */
  slider: { sign: 1, deg: 30 },
  dial: { sign: 1, deg: 30 },

  /** Encoders: one detent per rising edge of − / +; + turns clockwise seen from above. */
  encoder: { detentDeg: 18, plusSign: -1, pushMm: 1.5 },

  /** Push buttons: travel into the surface while held (mm). */
  buttons: {
    'panel-button': 1.5,
    ag: 2,
    aa: 2,
    'adv-mode': 1.5,
    jett: 1.5,
    'rh-top-button': 1.2,
    'lh-top-button': 1.2,
    'lh-front-button': 1.2,
  } as Record<string, number>,
}

// ---------------------------------------------------------------------------------------- runtime

/** What grips.ts / body.ts hand the rig besides the control groups. */
export interface RigParts {
  /** lever pivot groups at the axle (rotation.x = 0 in the built pose) */
  leverR: THREE.Object3D
  leverL: THREE.Object3D
  /** frame objects the grip-switch directions are written in */
  gripR: THREE.Object3D
  gripL: THREE.Object3D
  /** frame the panel is built in */
  base: THREE.Object3D
}

/** Eased scalar. */
class Ch {
  v: number
  t: number
  constructor(
    public rest: number,
    public tau: number,
    public eps: number,
  ) {
    this.v = rest
    this.t = rest
  }
  step(dt: number): boolean {
    const d = this.t - this.v
    if (d === 0) return false
    if (Math.abs(d) <= this.eps) {
      this.v = this.t
      return false
    }
    this.v += d * (1 - Math.exp(-dt / this.tau))
    if (Math.abs(this.t - this.v) <= this.eps) {
      this.v = this.t
      return false
    }
    return true
  }
}

const EPS_RAD = 1e-5
const EPS_MM = 1e-4
const Y = new THREE.Vector3(0, 1, 0)

/**
 * Tilts `obj` (rotation about its own origin) towards in-plane directions U / R of its parent frame
 * and pushes it along its parent's -Y. Rest values are taken from the built pose.
 */
class Tilter {
  readonly u = new THREE.Vector3()
  readonly r = new THREE.Vector3()
  readonly cu: Ch
  readonly cr: Ch
  readonly push: Ch
  private readonly baseY: number
  private readonly d = new THREE.Vector3()
  private readonly axis = new THREE.Vector3()
  constructor(
    readonly obj: THREE.Object3D,
    uFrame: THREE.Vector3,
    rFrame: THREE.Vector3,
    frame: THREE.Object3D,
    tau: number,
  ) {
    // frame directions -> obj.parent's local frame, projected into its XZ plane
    const parent = obj.parent as THREE.Object3D
    const toParent = new THREE.Matrix4().copy(parent.matrixWorld).invert().multiply(frame.matrixWorld)
    for (const [src, dst] of [[uFrame, this.u], [rFrame, this.r]] as const) {
      dst.copy(src).transformDirection(toParent)
      dst.y = 0
      dst.normalize()
    }
    // rest tilt from the built orientation
    const dir = Y.clone().applyQuaternion(obj.quaternion)
    const ang = Math.acos(Math.min(1, Math.max(-1, dir.y)))
    const h = new THREE.Vector3(dir.x, 0, dir.z)
    if (h.lengthSq() > 1e-12) h.normalize().multiplyScalar(ang)
    else h.set(0, 0, 0)
    this.cu = new Ch(h.dot(this.u), tau, EPS_RAD)
    this.cr = new Ch(h.dot(this.r), tau, EPS_RAD)
    this.push = new Ch(0, RIG.tau.digital, EPS_MM)
    this.baseY = obj.position.y
  }
  step(dt: number): boolean {
    const a = this.cu.step(dt)
    const b = this.cr.step(dt)
    const c = this.push.step(dt)
    return a || b || c
  }
  apply(): void {
    const d = this.d.copy(this.u).multiplyScalar(this.cu.v).addScaledVector(this.r, this.cr.v)
    const ang = d.length()
    if (ang < 1e-12) this.obj.quaternion.identity()
    else this.obj.quaternion.setFromAxisAngle(this.axis.set(d.z, 0, -d.x).normalize(), ang)
    this.obj.position.y = this.baseY - this.push.v
  }
  rest(): void {
    this.cu.t = this.cu.rest
    this.cr.t = this.cr.rest
    this.push.t = 0
  }
}

interface Part {
  /** set targets from a state (null = rest pose) */
  set(s: DeviceInputState | null): void
  /** ease + apply; true while still moving */
  step(dt: number): boolean
}

const def = winwingOrion2F15ex
function inputs(id: string) {
  const c = def.controls.find((x) => x.id === id)
  if (!c) throw new Error(`rig: no control ${id} in the DeviceDef`)
  return c.inputs
}
function keyOf(id: string, label: string): string {
  const i = inputs(id).find((x) => x.label === label)
  if (!i) throw new Error(`rig: ${id} has no input labelled ${label}`)
  return i.key
}
function keysStarting(id: string, prefix: string): string[] {
  return inputs(id)
    .filter((x) => x.type === 'digital' && x.label.startsWith(prefix))
    .map((x) => x.key)
}
function axisOf(id: string): string {
  const i = inputs(id).find((x) => x.type === 'analog')
  if (!i) throw new Error(`rig: ${id} has no axis`)
  return i.key
}
const anyHeld = (s: DeviceInputState, keys: string[]) => {
  for (const k of keys) if (s.keys.has(k)) return true
  return false
}
const v3 = (a: [number, number, number]) => new THREE.Vector3(a[0], a[1], a[2])
/** Clamp to -1..1; a non-finite reading counts as 0 so a part never chases NaN. */
const clamp1 = (x: number) => (x > 1 ? 1 : x < -1 ? -1 : x === x ? x : 0)
function byName(root: THREE.Object3D, name: string): THREE.Object3D {
  const o = root.getObjectByName(name)
  if (!o) throw new Error(`rig: ${root.name} has no '${name}'`)
  return o
}

/** Position-keyed tilter: the first held key in `pos` picks the throw; none held = built pose. */
function throwPart(t: Tilter, keys: [string, number][], angle: number): Part {
  return {
    set(s) {
      if (!s) return t.rest()
      for (const [k, p] of keys)
        if (s.keys.has(k)) {
          t.cu.t = p * angle
          t.cr.t = 0
          return
        }
      t.rest()
    },
    step(dt) {
      const m = t.step(dt)
      t.apply()
      return m
    },
  }
}

/** 4-way hat (+ push) as a tilter with `up`/`right` frame directions. */
function hatPart(t: Tilter, id: string, maxRad: number, pushMm: number, axes?: { x: string; y: string; xs: number; ys: number }): Part {
  const up = keysStarting(id, 'Up')
  const right = keysStarting(id, 'Right')
  const down = keysStarting(id, 'Down')
  const left = keysStarting(id, 'Left')
  const push = keysStarting(id, 'Push')
  return {
    set(s) {
      if (!s) return t.rest()
      let x = (anyHeld(s, right) ? 1 : 0) - (anyHeld(s, left) ? 1 : 0)
      let y = (anyHeld(s, up) ? 1 : 0) - (anyHeld(s, down) ? 1 : 0)
      if (axes && x === 0 && y === 0) {
        x = clamp1((s.axes[axes.x] ?? 0) * axes.xs)
        y = clamp1(-(s.axes[axes.y] ?? 0) * axes.ys) // +Y = down
      }
      const l = Math.hypot(x, y)
      if (l > 1) {
        x /= l
        y /= l
      }
      t.cu.t = y * maxRad
      t.cr.t = x * maxRad
      t.push.t = anyHeld(s, push) ? pushMm : 0
    },
    step(dt) {
      const m = t.step(dt)
      t.apply()
      return m
    },
  }
}

/** Rotation of one Euler component, driven by a function of the state. */
function rotPart(obj: THREE.Object3D, comp: 'x' | 'y' | 'z', tau: number, target: (s: DeviceInputState, rest: number) => number): Part {
  const ch = new Ch(obj.rotation[comp], tau, EPS_RAD)
  return {
    set(s) {
      ch.t = s ? target(s, ch.rest) : ch.rest
    },
    step(dt) {
      const m = ch.step(dt)
      obj.rotation[comp] = ch.v
      return m
    },
  }
}

/** Translation along a fixed unit vector (parent frame) while any of `keys` is held. */
function pushPart(obj: THREE.Object3D, dir: THREE.Vector3, keys: string[], mm: number): Part {
  const base = obj.position.clone()
  const ch = new Ch(0, RIG.tau.digital, EPS_MM)
  return {
    set(s) {
      ch.t = s && anyHeld(s, keys) ? mm : 0
    },
    step(dt) {
      const m = ch.step(dt)
      obj.position.copy(base).addScaledVector(dir, -ch.v)
      return m
    },
  }
}

/** Build the rig. Call after the whole model's world matrices are up to date. */
export function createRig(controls: Record<string, THREE.Object3D>, parts: RigParts): {
  setInput(s: DeviceInputState | null): void
  update(dt: number): boolean
} {
  const list: Part[] = []
  const A = RIG.tau.analog
  const Dg = RIG.tau.digital

  // ---- levers: analogue IDLE..MAX swing + a digital IDLE->OFF click while the OFF key is held
  const lv = RIG.lever
  const leverPart = (id: string, pivot: THREE.Object3D): Part => {
    const ax = axisOf(id)
    const off = keyOf(id, 'OFF (cut-off)')
    const sweep = new Ch(0, A, EPS_RAD) // built pose = 0
    const click = new Ch(0, Dg, EPS_RAD)
    return {
      set(s) {
        if (!s || !Number.isFinite(s.axes[ax])) {
          sweep.t = 0
          click.t = 0
          return
        }
        const a = clamp1(s.axes[ax])
        sweep.t = (lv.idleDeg + ((lv.maxDeg - lv.idleDeg) * (1 - a)) / 2) * D
        click.t = s.keys.has(off) ? (lv.offDeg - lv.idleDeg) * D : 0
      },
      step(dt) {
        const a = sweep.step(dt)
        const b = click.step(dt)
        pivot.rotation.x = sweep.v + click.v
        return a || b
      },
    }
  }
  list.push(leverPart('rh-lever', parts.leverR))
  list.push(leverPart('lh-lever', parts.leverL))

  // ---- panel toggles (bat leans towards -z in the base frame)
  const fwd = new THREE.Vector3(0, 0, -1)
  const side = new THREE.Vector3(1, 0, 0)
  for (const [id, pos] of Object.entries(RIG.panelToggles)) {
    const ap = id === 'roll' || id === 'pitch' || id === 'master-arm'
    const t = new Tilter(byName(controls[id], 'bat'), fwd, side, parts.base, Dg)
    const keys = Object.entries(pos).map(([label, p]) => [keyOf(id, label), p] as [string, number])
    list.push(throwPart(t, keys, ap ? RIG.panelToggleThrow.ap : RIG.panelToggleThrow.front))
  }

  // ---- wing fold
  {
    const wf = RIG.wingFold
    const knob = byName(controls['wing-fold'], 'knob')
    const pos = Object.entries(wf.ticks).map(([label, a]) => [keyOf('wing-fold', label), -Math.PI / 2 - a - wf.builtPointerY] as [string, number])
    // With no position reported, it shows HOLD (the middle), as a three-way toggle shows its centre.
    const hold = pos.find(([k]) => k === keyOf('wing-fold', 'HOLD'))?.[1]
    list.push(
      rotPart(knob, 'y', Dg, (s, r) => {
        for (const [k, a] of pos) if (s.keys.has(k)) return a
        return hold ?? r
      }),
    )
    list.push(pushPart(knob, Y, keysStarting('wing-fold', 'PUSH'), wf.pushMm))
  }

  // ---- grip 3-position switches
  for (const [id, g] of Object.entries(RIG.gripSwitches)) {
    const frame = id.startsWith('lh') ? parts.gripL : parts.gripR
    const obj = id === 'lh-toggle' ? byName(controls[id], 'bat') : byName(controls[id], 'cap')
    const dir = v3(g.dir)
    // second in-plane direction (only used to keep the built lean as the no-input pose)
    const other = Math.abs(dir.y) > 0.5 ? new THREE.Vector3(0, 0, -1) : new THREE.Vector3(1, 0, 0)
    const t = new Tilter(obj, dir, other, frame, Dg)
    const keys = Object.entries(g.pos).map(([label, p]) => [keyOf(id, label), p] as [string, number])
    list.push(throwPart(t, keys, g.deg * D))
  }

  // ---- hats
  for (const [id, h] of Object.entries(RIG.hats)) {
    const frame = id.startsWith('lh') ? parts.gripL : parts.gripR
    const t = new Tilter(byName(controls[id], 'cap'), mirrorX(v3(h.up), id), mirrorX(v3(h.right), id), frame, Dg)
    list.push(hatPart(t, id, RIG.hatDeg * D, RIG.hatPushMm))
  }
  {
    // thumbwheel: lean + push on 'cap' (a hat with no up/down), roll on 'spin' about the axle
    const tw = RIG.thumbWheel
    const id = 'rh-side-5way'
    const t = new Tilter(byName(controls[id], 'cap'), new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, 1, 0), parts.gripR, Dg)
    const right = keysStarting(id, 'Right')
    const left = keysStarting(id, 'Left')
    const push = keysStarting(id, 'Push')
    list.push({
      set(s) {
        if (!s) return t.rest()
        t.cu.t = ((anyHeld(s, right) ? 1 : 0) - (anyHeld(s, left) ? 1 : 0)) * tw.leanDeg * D
        t.cr.t = 0
        t.push.t = anyHeld(s, push) ? tw.pushMm : 0
      },
      step(dt) {
        const m = t.step(dt)
        t.apply()
        return m
      },
    })
    const up = keysStarting(id, 'Up')
    const down = keysStarting(id, 'Down')
    // the wheel's +y is out of the face (grip +x); a positive turn about it carries the front (-z)
    // teeth up
    list.push(rotPart(byName(controls[id], 'spin'), 'y', Dg, (s) => ((anyHeld(s, up) ? 1 : 0) - (anyHeld(s, down) ? 1 : 0)) * tw.rollDeg * D))
  }
  {
    const td = RIG.tdc
    const t = new Tilter(byName(controls['rh-tdc'], 'cap'), v3(td.up), v3(td.right), parts.gripR, A)
    list.push(hatPart(t, 'rh-tdc', td.maxDeg * D, td.pushMm, { x: 'Joy_XAxis', y: 'Joy_YAxis', xs: td.xSign, ys: td.ySign }))
  }

  // ---- rotating axes
  {
    // knurl's own +y = grip -x (it is laid on its side), so a roll about grip +x is -y locally
    const ax = axisOf('rh-antenna-wheel')
    list.push(rotPart(byName(controls['rh-antenna-wheel'], 'spin'), 'y', A, (s, r) => (ax in s.axes ? -RIG.wheel.sign * clamp1(s.axes[ax]) * RIG.wheel.deg * D : r)))
    const rz = axisOf('lh-rotary')
    list.push(rotPart(byName(controls['lh-rotary'], 'spin'), 'y', A, (s, r) => (rz in s.axes ? RIG.rotary.sign * clamp1(s.axes[rz]) * RIG.rotary.deg * D : r)))
  }
  {
    // Slider / Dial: 'swing' is the axle under the panel; a positive x rotation leans the fin aft (+z)
    for (const id of ['slider', 'dial'] as const) {
      const ax = axisOf(id)
      const c = RIG[id]
      list.push(rotPart(byName(controls[id], 'swing'), 'x', A, (s, r) => (ax in s.axes ? c.sign * clamp1(s.axes[ax]) * c.deg * D : r)))
    }
  }

  // ---- encoders
  for (const id of ['hmd', 'hdg', 'crs', 'panel-lts']) {
    const knob = byName(controls[id], 'knob')
    const minus = keyOf(id, 'Turn −')
    const plus = keyOf(id, 'Turn +')
    const ch = new Ch(knob.rotation.y, Dg, EPS_RAD)
    let steps = 0
    let held = 0 // bit 1 = minus, bit 2 = plus (previous state, for rising edges)
    const e = RIG.encoder
    list.push({
      set(s) {
        if (!s) {
          steps = 0
          held = 0
        } else {
          const m = s.keys.has(minus) ? 1 : 0
          const p = s.keys.has(plus) ? 2 : 0
          if (m && !(held & 1)) steps--
          if (p && !(held & 2)) steps++
          held = m | p
        }
        ch.t = ch.rest + steps * e.plusSign * e.detentDeg * D
      },
      step(dt) {
        const m = ch.step(dt)
        knob.rotation.y = ch.v
        return m
      },
    })
    list.push(pushPart(knob, Y, keysStarting(id, 'Push'), e.pushMm))
  }

  // ---- push buttons (the control group itself moves, so its anchor follows)
  for (const [id, mm] of Object.entries(RIG.buttons)) {
    const g = controls[id]
    const n = id.startsWith('rh-') ? new THREE.Vector3(1, 0, 0) : id.startsWith('lh-') ? new THREE.Vector3(0, 0, -1) : Y.clone()
    list.push(pushPart(g, n, inputs(id).map((i) => i.key), mm))
  }

  return {
    setInput(s) {
      for (const p of list) p.set(s)
    },
    update(dt) {
      // indexed loop: no iterator allocation per frame
      let moving = false
      for (let i = 0; i < list.length; i++) if (list[i].step(dt)) moving = true
      return moving
    },
  }
}

/** The left grip is built mirrored in x: a pilot's-right direction is local -x there. */
function mirrorX(v: THREE.Vector3, id: string): THREE.Vector3 {
  if (id.startsWith('lh')) v.x = -v.x
  return v
}
