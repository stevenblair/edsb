// Moving parts of the mouse model: which way each input moves each part, how far, and the easing.
// Every direction is in SIGN and every travel in TRAVEL: a part that moves the wrong way against
// the real mouse is a one-line sign flip here.
//
// Model frame (millimetres, see shape.ts): x to the user's right, y up, +z towards the user.
import * as THREE from 'three'
import type { DeviceInputState } from '../types'
import { mouse } from '../../devices/mouse'
import { LENGTH, WIDTH } from './shape'

const D = THREE.MathUtils.DEG2RAD

/** +1 = the direction stated in the comment for a positive input. Set to -1 to reverse a part. */
export const SIGN = {
  /** Mouse_XAxis +1: the mouse slides to the user's right (+x). */
  moveX: 1,
  /** Mouse_YAxis +1: the mouse slides towards the user (+z). */
  moveY: 1,
  /** Mouse_ZAxis +1 (rolled away from the user, "wheel up"): the top of the wheel runs forwards (-z). */
  wheel: 1,
} as const

/** Real-world travel: distances in mm, angles in radians, speed in radians per second. */
export const TRAVEL = {
  /** How far a main button's fingertip end dips; it hinges at its rear edge. */
  buttonTip: 1,
  /** Wheel click. */
  wheelPress: 1,
  /** Back / forward buttons, along their own normal. */
  sideButton: 0.6,
  /** Slide on the desk at full X or Y deflection, and the lean that goes with it. */
  slide: 12,
  lean: 1.2 * D,
  /**
   * Wheel speed at Mouse_ZAxis = +/-1. Kept under half a tooth per frame at 60 fps (60 teeth, see
   * LAYOUT.wheel), so the knurling is seen to run the right way instead of strobing.
   */
  wheelSpeed: 2.5,
} as const

/** Easing time constants (s): buttons snap, the slide follows the hand, the wheel has a little inertia. */
export const TAU = { digital: 0.035, slide: 0.05, spin: 0.06 } as const

/** Snap to the target once closer than this (mm, or rad/s for the wheel). */
const EPS = 1e-4

function keysOf(id: string): Record<string, string> {
  const c = mouse.controls.find((c) => c.id === id)
  if (!c) throw new Error(`mouse rig: no control ${id} in the DeviceDef`)
  const out: Record<string, string> = {}
  for (const i of c.inputs) out[i.label] = i.key
  return out
}

export interface MouseRigParts {
  /** Group holding the whole mouse: it slides and leans. */
  slide: THREE.Object3D
  controls: Record<string, THREE.Object3D>
  /** Main button hinges (mm) and the distance from each to the fingertip end. */
  hinge: Record<'left' | 'right', { at: THREE.Vector3; reach: number }>
  /** The part of the scroll wheel that turns about its local x. */
  wheelSpin: THREE.Object3D
}

export interface MouseRig {
  setInput(state: DeviceInputState | null): void
  update(dt: number): boolean
}

// state vector layout
const I_LEFT = 0
const I_RIGHT = 1
const I_WHEEL_PRESS = 2
const I_FORWARD = 3
const I_BACK = 4
const I_SLIDE_X = 5
const I_SLIDE_Z = 6
const I_SPIN = 7 // wheel speed, rad/s
const N = 8

const clampAxis = (v: number | undefined) => (v === undefined || !Number.isFinite(v) ? 0 : Math.max(-1, Math.min(1, v)))

export function rigMouse(parts: MouseRigParts): MouseRig {
  const ctl = (id: string) => {
    const c = parts.controls[id]
    if (!c) throw new Error(`mouse rig: control ${id} missing`)
    return c
  }
  const key = {
    left: keysOf('left-button').Click,
    right: keysOf('right-button').Click,
    wheelClick: keysOf('wheel').Click,
    wheelRoll: keysOf('wheel').Roll,
    forward: keysOf('forward-button').Click,
    back: keysOf('back-button').Click,
    x: keysOf('movement')['Left / right'],
    y: keysOf('movement')['Forward / back'],
  }

  const rest = (o: THREE.Object3D) => ({ o, p: o.position.clone(), q: o.quaternion.clone() })
  const left = rest(ctl('left-button'))
  const right = rest(ctl('right-button'))
  const wheel = rest(ctl('wheel'))
  const forward = rest(ctl('forward-button'))
  const back = rest(ctl('back-button'))
  const slide = rest(parts.slide)
  const spin = parts.wheelSpin

  const cur = new Float64Array(N)
  const tgt = new Float64Array(N)
  const tau = new Float64Array(N).fill(TAU.digital)
  tau[I_SLIDE_X] = tau[I_SLIDE_Z] = TAU.slide
  tau[I_SPIN] = TAU.spin
  let angle = 0

  const setInput = (s: DeviceInputState | null) => {
    if (!s) {
      tgt.fill(0)
      return
    }
    const k = s.keys
    tgt[I_LEFT] = k.has(key.left) ? TRAVEL.buttonTip : 0
    tgt[I_RIGHT] = k.has(key.right) ? TRAVEL.buttonTip : 0
    tgt[I_WHEEL_PRESS] = k.has(key.wheelClick) ? TRAVEL.wheelPress : 0
    tgt[I_FORWARD] = k.has(key.forward) ? TRAVEL.sideButton : 0
    tgt[I_BACK] = k.has(key.back) ? TRAVEL.sideButton : 0
    tgt[I_SLIDE_X] = clampAxis(s.axes[key.x]) * SIGN.moveX * TRAVEL.slide
    tgt[I_SLIDE_Z] = clampAxis(s.axes[key.y]) * SIGN.moveY * TRAVEL.slide
    tgt[I_SPIN] = clampAxis(s.axes[key.wheelRoll]) * SIGN.wheel * TRAVEL.wheelSpeed
  }

  const q = new THREE.Quaternion()
  const v = new THREE.Vector3()
  const X = new THREE.Vector3(1, 0, 0)
  const euler = new THREE.Euler(0, 0, 0, 'XZY')

  /** Turn a main button about its hinge (a line across the mouse at its rear edge): tip down. */
  const dip = (b: { o: THREE.Object3D; p: THREE.Vector3; q: THREE.Quaternion }, hinge: { at: THREE.Vector3; reach: number }, tip: number) => {
    // the plate reaches forwards (-z) from the hinge, so its tip goes down for a negative turn about +x
    q.setFromAxisAngle(X, -tip / hinge.reach)
    b.o.quaternion.multiplyQuaternions(q, b.q)
    b.o.position.copy(v.copy(b.p).sub(hinge.at).applyQuaternion(q).add(hinge.at))
  }
  /** Push a side button in along its own outward normal (local +Y). */
  const push = (b: { o: THREE.Object3D; p: THREE.Vector3; q: THREE.Quaternion }, d: number) => {
    b.o.position.copy(v.set(0, -d, 0).applyQuaternion(b.q).add(b.p))
  }

  const pose = () => {
    dip(left, parts.hinge.left, cur[I_LEFT])
    dip(right, parts.hinge.right, cur[I_RIGHT])
    wheel.o.position.set(wheel.p.x, wheel.p.y - cur[I_WHEEL_PRESS], wheel.p.z)
    push(forward, cur[I_FORWARD])
    push(back, cur[I_BACK])
    // top running forwards (-z) is a negative turn about +x
    spin.rotation.x = -angle
    // slide, leaning the way it travels; raised by what the lean would otherwise sink into the desk
    const roll = (cur[I_SLIDE_X] / TRAVEL.slide) * TRAVEL.lean
    const pitch = (cur[I_SLIDE_Z] / TRAVEL.slide) * TRAVEL.lean
    slide.o.quaternion.setFromEuler(euler.set(pitch, 0, -roll)).premultiply(slide.q)
    const lift = (WIDTH / 2) * Math.abs(Math.sin(roll)) + (LENGTH / 2) * Math.abs(Math.sin(pitch))
    slide.o.position.set(slide.p.x + cur[I_SLIDE_X], slide.p.y + lift, slide.p.z + cur[I_SLIDE_Z])
  }

  const update = (dt: number) => {
    const step = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.25) : 0
    let moving = false
    let changed = false
    for (let i = 0; i < N; i++) {
      const d = tgt[i] - cur[i]
      if (d === 0) continue
      changed = true
      cur[i] += d * (1 - Math.exp(-step / tau[i]))
      if (Math.abs(tgt[i] - cur[i]) <= EPS) cur[i] = tgt[i]
      else moving = true
    }
    // the wheel keeps turning for as long as it is being rolled
    if (cur[I_SPIN] !== 0) {
      angle = (angle + cur[I_SPIN] * step) % (Math.PI * 2)
      changed = moving = true
    }
    if (changed) pose()
    return moving
  }

  return { setInput, update }
}
