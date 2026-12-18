// Moving parts of the Xbox 360 controller model: which way each input moves each part, how far, and
// the easing. Every direction is in SIGN and every travel in TRAVEL: a part that moves the wrong way
// against the real pad is a one-line sign flip here.
//
// Inputs arrive with XInput's signs (input/pad.ts): a stick pushed up or to the right is +1, a
// trigger runs from 0 at rest to 1 pulled fully. Model frame: layout.ts (x right, y up, +z towards
// the player).
import * as THREE from 'three'
import { xbox360 } from '../../devices/xbox360'
import type { DeviceInputState } from '../types'
import type { PadParts } from './parts'

const D = THREE.MathUtils.DEG2RAD

/** +1 = the direction stated in the comment for a positive input. Set to -1 to reverse a part. */
export const SIGN = {
  /** GamePad_LStickX / RStickX +1 (pushed right): the stick leans to the player's right (+x). */
  stickX: 1,
  /** GamePad_LStickY / RStickY +1 (pushed up, away from the player): the stick leans forwards (-z). */
  stickY: 1,
  /** GamePad_LTrigger / RTrigger +1 (pulled fully): the trigger's tip comes back towards the player (+z). */
  trigger: 1,
} as const

/** Real-world travel: distances in mm, angles in radians. */
export const TRAVEL = {
  stickTilt: 20 * D,
  stickClick: 1.2,
  button: 1.4,
  smallButton: 0.8,
  dpadTilt: 6 * D,
  bumper: 1.2,
  triggerPull: 22 * D,
  guide: 0.8,
} as const

/** Easing time constants (s): buttons snap, sticks and triggers follow the thumb and finger. */
export const TAU = { digital: 0.035, analog: 0.045 } as const

const EPS = 1e-4

function keysOf(id: string): Record<string, string> {
  const c = xbox360.controls.find((c) => c.id === id)
  if (!c) throw new Error(`pad rig: no control ${id} in the DeviceDef`)
  const out: Record<string, string> = {}
  for (const i of c.inputs) out[i.label] = i.key
  return out
}

export interface PadRig {
  setInput(state: DeviceInputState | null): void
  update(dt: number): boolean
}

// state vector layout
const I = {
  lsX: 0,
  lsY: 1,
  lsClick: 2,
  rsX: 3,
  rsY: 4,
  rsClick: 5,
  dpadX: 6,
  dpadZ: 7,
  a: 8,
  b: 9,
  x: 10,
  y: 11,
  back: 12,
  start: 13,
  lb: 14,
  rb: 15,
  lt: 16,
  rt: 17,
  guide: 18,
} as const
const N = 19
const ANALOG: readonly number[] = [I.lsX, I.lsY, I.rsX, I.rsY, I.lt, I.rt]

const clampAxis = (v: number | undefined, lo = -1) => (v === undefined || !Number.isFinite(v) ? 0 : Math.max(lo, Math.min(1, v)))

export function rigPad(parts: PadParts): PadRig {
  const ctl = (id: string) => {
    const c = parts.controls[id]
    if (!c) throw new Error(`pad rig: control ${id} missing`)
    return c
  }
  const ls = keysOf('left-stick')
  const rs = keysOf('right-stick')
  const dp = keysOf('dpad')
  const key = {
    lsX: ls.X,
    lsY: ls.Y,
    lsClick: ls.Click,
    rsX: rs.X,
    rsY: rs.Y,
    rsClick: rs.Click,
    up: dp.Up,
    down: dp.Down,
    left: dp.Left,
    right: dp.Right,
    a: keysOf('a').Press,
    b: keysOf('b').Press,
    x: keysOf('x').Press,
    y: keysOf('y').Press,
    back: keysOf('back').Press,
    start: keysOf('start').Press,
    lb: keysOf('lb').Press,
    rb: keysOf('rb').Press,
    lt: keysOf('lt').Pull,
    rt: keysOf('rt').Pull,
    guide: Object.keys(xbox360.stateKeys ?? {})[0],
  }

  const rest = (o: THREE.Object3D) => ({ o, p: o.position.clone(), q: o.quaternion.clone() })
  const lStick = rest(ctl('left-stick'))
  const rStick = rest(ctl('right-stick'))
  const dpad = rest(ctl('dpad'))
  const buttons = (['a', 'b', 'x', 'y', 'back', 'start'] as const).map((id) => ({ id, ...rest(ctl(id)) }))
  const bumpers = (['lb', 'rb'] as const).map((id) => ({ id, ...rest(ctl(id)) }))
  const lt = rest(ctl('lt'))
  const rt = rest(ctl('rt'))
  const guide = rest(parts.guide)
  // Further buttons (a Steam Controller's grips), each one more entry after the standard ones.
  const extra = (parts.presses ?? []).map((p, i) => ({ at: N + i, key: p.key, ...rest(p.obj ?? ctl(p.id!)) }))
  const n = N + extra.length

  const cur = new Float64Array(n)
  const tgt = new Float64Array(n)
  const tau = new Float64Array(n).fill(TAU.digital)
  for (const i of ANALOG) tau[i] = TAU.analog

  const setInput = (s: DeviceInputState | null) => {
    // The ring of lights shows player 1 only while the controller is reporting.
    parts.setPlayerLight(!!s)
    if (!s) {
      tgt.fill(0)
      return
    }
    const k = s.keys
    tgt[I.lsX] = clampAxis(s.axes[key.lsX])
    tgt[I.lsY] = clampAxis(s.axes[key.lsY])
    tgt[I.rsX] = clampAxis(s.axes[key.rsX])
    tgt[I.rsY] = clampAxis(s.axes[key.rsY])
    tgt[I.lsClick] = k.has(key.lsClick) ? TRAVEL.stickClick : 0
    tgt[I.rsClick] = k.has(key.rsClick) ? TRAVEL.stickClick : 0
    tgt[I.dpadX] = (k.has(key.right) ? 1 : 0) - (k.has(key.left) ? 1 : 0)
    tgt[I.dpadZ] = (k.has(key.down) ? 1 : 0) - (k.has(key.up) ? 1 : 0)
    for (const id of ['a', 'b', 'x', 'y'] as const) tgt[I[id]] = k.has(key[id]) ? TRAVEL.button : 0
    tgt[I.back] = k.has(key.back) ? TRAVEL.smallButton : 0
    tgt[I.start] = k.has(key.start) ? TRAVEL.smallButton : 0
    tgt[I.lb] = k.has(key.lb) ? TRAVEL.bumper : 0
    tgt[I.rb] = k.has(key.rb) ? TRAVEL.bumper : 0
    tgt[I.lt] = clampAxis(s.axes[key.lt], 0)
    tgt[I.rt] = clampAxis(s.axes[key.rt], 0)
    tgt[I.guide] = key.guide && k.has(key.guide) ? TRAVEL.guide : 0
    for (const e of extra) tgt[e.at] = k.has(e.key) ? TRAVEL.smallButton : 0
  }

  const q = new THREE.Quaternion()
  const v = new THREE.Vector3()
  const up = new THREE.Vector3()
  const euler = new THREE.Euler(0, 0, 0, 'XYZ')
  const X = new THREE.Vector3(1, 0, 0)

  /** Lean a stick about its pivot (x right, y forward at +1), and push it in along its own axis. */
  const lean = (r: ReturnType<typeof rest>, pivot: THREE.Vector3, sx: number, sy: number, click: number) => {
    // Leaning right is a negative turn about +z; leaning forwards (-z) a negative turn about +x.
    q.setFromEuler(euler.set(-SIGN.stickY * sy * TRAVEL.stickTilt, 0, -SIGN.stickX * sx * TRAVEL.stickTilt))
    r.o.quaternion.multiplyQuaternions(q, r.q)
    up.set(0, 1, 0).applyQuaternion(r.o.quaternion)
    r.o.position.copy(v.copy(r.p).sub(pivot).applyQuaternion(q).add(pivot)).addScaledVector(up, -click)
  }
  /** Press a part in along its own up direction. */
  const press = (r: ReturnType<typeof rest>, d: number) => {
    up.set(0, 1, 0).applyQuaternion(r.q)
    r.o.position.copy(r.p).addScaledVector(up, -d)
  }
  /** Turn a trigger about its hinge (a line along x): its tip comes back towards the player. */
  const pull = (r: ReturnType<typeof rest>, pivot: THREE.Vector3, amount: number) => {
    // The pad hangs forwards (-z) and down from the hinge, so its tip comes back for a negative turn about +x.
    q.setFromAxisAngle(X, -SIGN.trigger * amount * TRAVEL.triggerPull)
    r.o.quaternion.multiplyQuaternions(q, r.q)
    r.o.position.copy(v.copy(r.p).sub(pivot).applyQuaternion(q).add(pivot))
  }

  const pose = () => {
    lean(lStick, parts.sticks['left-stick'].pivot, cur[I.lsX], cur[I.lsY], cur[I.lsClick])
    lean(rStick, parts.sticks['right-stick'].pivot, cur[I.rsX], cur[I.rsY], cur[I.rsClick])
    // The D-pad rocks towards the pressed direction(s): right is a negative turn about +z, down (towards the player) a positive one about +x.
    q.setFromEuler(euler.set(cur[I.dpadZ] * TRAVEL.dpadTilt, 0, -cur[I.dpadX] * TRAVEL.dpadTilt))
    dpad.o.quaternion.multiplyQuaternions(q, dpad.q)
    for (const b of buttons) press(b, cur[I[b.id]])
    for (const b of bumpers) b.o.position.set(b.p.x, b.p.y - cur[I[b.id]], b.p.z)
    pull(lt, parts.triggers.lt.pivot, cur[I.lt])
    pull(rt, parts.triggers.rt.pivot, cur[I.rt])
    press(guide, cur[I.guide])
    for (const e of extra) press(e, cur[e.at])
  }

  const update = (dt: number) => {
    const step = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.25) : 0
    let moving = false
    let changed = false
    for (let i = 0; i < n; i++) {
      const d = tgt[i] - cur[i]
      if (d === 0) continue
      changed = true
      cur[i] += d * (1 - Math.exp(-step / tau[i]))
      if (Math.abs(tgt[i] - cur[i]) <= EPS) cur[i] = tgt[i]
      else moving = true
    }
    if (changed) pose()
    return moving
  }

  return { setInput, update }
}
