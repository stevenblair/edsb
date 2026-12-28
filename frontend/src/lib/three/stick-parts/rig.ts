// Moving parts of the VKB stick model: the pivots, which way each input moves each part, and the
// easing. All directions and travels live in the tables at the top: a part that moves the wrong way
// on the real hardware is a one-line sign flip in AXIS_SIGN.
//
// Model frame (millimetres, see stick.ts): x to the pilot's right, y up, +z towards the pilot.
// Control frames (frameAt): local +Y out of the surface, +Z "up" along the surface, and the pilot's
// right as he looks at that surface is local -X.
import * as THREE from 'three'
import type { DeviceInputState, DeviceLights } from '../types'
import { Lamp, blinks, lookLit } from '../leds'
import { vkbGladiatorEvo } from '../../devices/vkb-gladiator-evo'

const D = THREE.MathUtils.DEG2RAD

/**
 * +1 = the direction stated in the comment for a positive input. Set to -1 to reverse a part.
 * Stick conventions follow types.ts (DeviceInputState).
 */
export const AXIS_SIGN = {
  /** Joy_XAxis +1: grip tilts to the pilot's right. */
  stickX: 1,
  /** Joy_YAxis +1: grip tilts back towards the pilot. */
  stickY: 1,
  /** Joy_RZAxis +1: grip twists anticlockwise seen from above (reversed after trying it on a real unit). */
  twist: -1,
  /** Joy_ZAxis +1: base wheel paddle goes down / towards the pilot. */
  throttle: 1,
  /** Joy_RXAxis +1: A1 cap tilts to the pilot's right. */
  a1X: 1,
  /**
   * Joy_RYAxis +1: A1 cap tilts UP the faceplate. Measured on the real stick: in A1's alternate
   * (analogue) mode a push up drives RY to its maximum.
   */
  a1Y: -1,
  /** Hat "Right" key: cap tilts to the pilot's right (as he looks at the hat face). */
  hatRight: 1,
  /** Hat "Up" key: cap tilts up the face of the grip. */
  hatUp: 1,
  /** Joy_1/Joy_2: trigger tip pulled back towards the pilot. */
  trigger: 1,
  /** Joy_21 (Push): rapid-fire lever tip swings forward, away from the pilot; Joy_22 the other way. */
  rapidFire: 1,
  /** Sw1 (left rocker) Joy_25 (Up): segment and tab roll up the face of the pod; Joy_26 down. */
  sw1: 1,
  /** En1 (right wheel) Joy_23 (Turn up): front surface rolls up one detent; Joy_24 down. */
  en1: 1,
} as const

/**
 * Per-hat corrections found on a real stick. `quarterTurnsCcw` rotates the tilt
 * direction by that many quarter turns anticlockwise (looking at the hat's face); `flipUp` swaps up
 * and down. Applied after the keys (or A1's analogue axes) are turned into a right/up vector.
 *   A1: no correction; its analogue up/down sign lives in AXIS_SIGN.a1Y (hat mode was always right).
 *   C1: the model tilted a quarter turn clockwise ("to the right") of the real direction.
 */
export const HAT_FIX: Record<string, { quarterTurnsCcw: number; flipUp: boolean }> = {
  'hat-a1': { quarterTurnsCcw: 0, flipUp: false },
  'hat-a3': { quarterTurnsCcw: 0, flipUp: false },
  'hat-a4': { quarterTurnsCcw: 0, flipUp: false },
  'hat-c1': { quarterTurnsCcw: 1, flipUp: false },
}

/**
 * A1 has two modes, toggled by clicking it: normal = 8-way hat (POV1), alternate = analogue
 * ministick (RX/RY) with the small round LED on the faceplate rim lit. The click is not a
 * declared button. The desktop capture latches it and surfaces it as this pseudo-key (see
 * DeviceDef.stateKeys): the key flips between held and released on every click, so each CHANGE
 * of it is one click. (A raw pulse would be too short to survive to the model reliably.)
 */
export const A1_MODE_KEY = 'Joy_261'
/** Ministick deflection beyond this counts as "the analogue mode is in use". */
export const A1_ANALOG_THRESHOLD = 0.06
/**
 * The mode LED (red on the real stick): lens colour when off, and colour / emissive strength /
 * glow radius (mm; the lens itself is 1 mm) when lit. Lit, the lens is drawn as pure emitted
 * colour with tone mapping off, so it stays a saturated red instead of washing out to orange.
 */
export const A1_LED = { off: 0x2a1214, color: 0xff0000, intensity: 1, halo: 1.55 }

/** Real-world travel: angles in radians, distances in mm. */
export const TRAVEL = {
  /**
   * Grip tilt at full X or Y deflection, about the gimbal centre. The combined tilt is capped at the
   * same angle (round gate), so a diagonal does not dig the grip's base into the collar.
   */
  stickTilt: 18 * D,
  /** Grip twist at full RZ, about the shaft axis. */
  twist: 18 * D,
  /** Trigger rotation about its hinge: first stage, second stage. */
  trigger1: 4 * D,
  trigger2: 8 * D,
  /** Rapid-fire lever swing each way about its hinge. */
  rapidFire: 8 * D,
  /** Hat cap tilt towards a pressed direction (also diagonals), and its sink when pushed. */
  hat: 14 * D,
  hatPush: 1,
  /** A1 tilt at full analogue RX/RY (the vector is capped at this). */
  a1Analog: 16 * D,
  /** Push-button travel along its own normal. */
  button: 1.5,
  /** Base wheel (drum + paddle) rotation at Joy_ZAxis = +/-1 about the drum axle. */
  throttle: 35 * D,
  /** Sw1 rocker rotation while Up/Down is held. */
  sw1: 12 * D,
  /** En1 rotation per encoder click. */
  en1Detent: 15 * D,
} as const

/** Easing time constants (s): digital parts snap, analogue axes track the hand. */
export const TAU = { digital: 0.035, analog: 0.02 } as const

/** Pivot positions (mm). */
export const PIVOT = {
  /** Gimbal centre on the shaft axis (x = z = 0), below the collar top (y 80.5). */
  gimbalY: 62,
  /** Height of the grey slider plate that slides with the shaft. */
  sliderY: 75,
  /** Hat pivot below each control group's origin (the cap top), along its local -Y. */
  hatDepth: { 'hat-a1': 10.5, 'hat-a3': 8, 'hat-a4': 10.5, 'hat-c1': 7.4 } as Record<string, number>,
  /** Trigger and rapid-fire hinges, in their control group's frame (grip coordinates minus anchor). */
  trigger: new THREE.Vector3(0, 19, 1),
  rapidFire: new THREE.Vector3(0, 15, 7),
  /** Drum axles below the base controls' origins (their radii). */
  throttleAxle: 14,
  sw1Axle: 13,
} as const

/** Snap to the target once closer than this (rad or mm). */
const EPS = 1e-4

// --------------------------------------------------------------- keys from the DeviceDef

function keysOf(id: string): Record<string, string> {
  const c = vkbGladiatorEvo.controls.find((c) => c.id === id)
  if (!c) throw new Error(`stick rig: no control ${id} in the DeviceDef`)
  const out: Record<string, string> = {}
  for (const i of c.inputs) out[i.label] = i.key
  return out
}

// --------------------------------------------------------------- joints and pins

const tq = new THREE.Quaternion()
const tv = new THREE.Vector3()

/** A node posed as rest * (local rotation, local translation). */
class Joint {
  readonly p0: THREE.Vector3
  readonly q0: THREE.Quaternion
  constructor(readonly node: THREE.Object3D) {
    this.p0 = node.position.clone()
    this.q0 = node.quaternion.clone()
  }
  /** Rotation `q` and translation (tx, ty, tz) in the node's rest frame. */
  set(q: THREE.Quaternion | null, tx = 0, ty = 0, tz = 0) {
    const n = this.node
    if (q) n.quaternion.multiplyQuaternions(this.q0, q)
    else n.quaternion.copy(this.q0)
    n.position.copy(tv.set(tx, ty, tz).applyQuaternion(this.q0)).add(this.p0)
  }
}

/**
 * Insert a pivot group between `obj` and its parent at `local` (a point in obj's frame), oriented
 * like obj, so rotating the pivot turns obj about that point. World transforms are unchanged.
 */
function insertPivot(obj: THREE.Object3D, local: THREE.Vector3, name: string): Joint {
  const parent = obj.parent!
  const pivot = new THREE.Group()
  pivot.name = name
  pivot.position.copy(local).multiply(obj.scale).applyQuaternion(obj.quaternion).add(obj.position)
  pivot.quaternion.copy(obj.quaternion)
  parent.add(pivot)
  obj.position.copy(local).multiply(obj.scale).negate()
  obj.quaternion.identity()
  pivot.add(obj)
  return new Joint(pivot)
}

const mChain = new THREE.Matrix4()
const mTmp = new THREE.Matrix4()

/** Keeps `obj` where it was relative to `ref` (plus `offset`, in ref's frame) while its ancestors move. */
class Pin {
  readonly rest = new THREE.Matrix4()
  readonly offset = new THREE.Vector3()
  constructor(
    readonly obj: THREE.Object3D,
    readonly ref: THREE.Object3D,
  ) {
    obj.updateMatrix()
    this.chain(obj.parent!)
    this.rest.multiplyMatrices(mChain, obj.matrix)
  }
  /** mChain = transform from obj.parent's frame up to ref's frame. */
  private chain(from: THREE.Object3D) {
    mChain.identity()
    for (let n: THREE.Object3D | null = from; n && n !== this.ref; n = n.parent) {
      n.updateMatrix()
      mChain.premultiply(n.matrix)
    }
  }
  apply() {
    this.chain(this.obj.parent!)
    mChain.invert()
    mTmp.makeTranslation(this.offset.x, this.offset.y, this.offset.z).multiply(this.rest)
    mChain.multiply(mTmp)
    mChain.decompose(this.obj.position, this.obj.quaternion, this.obj.scale)
  }
}

// --------------------------------------------------------------- the rig

export interface StickRig {
  setInput(state: DeviceInputState | null): void
  update(dt: number): boolean
  /** The stick's lights as set in Settings (DeviceModel.setLights). */
  setLights(lights: DeviceLights): void
}

const HATS = ['hat-a1', 'hat-a3', 'hat-a4', 'hat-c1'] as const
const BUTTONS = ['button-a2', 'button-b1', 'button-d1', 'button-f1', 'button-f2', 'button-f3'] as const
/** Meshes inside a control group that are part of the surround, not the moving cap. */
const STATIC_IN_CONTROL = new Set(['bezel', 'b1-bezel', 'c1-scoop'])

// state vector layout
const I_TILT_R = 0
const I_TILT_B = 1
const I_TWIST = 2
const I_TRIG = 3
const I_RF = 4
const I_THR = 5
const I_SW1 = 6
const I_EN1 = 7
const I_HAT = 8 // 3 per hat: right, up, push
const I_BTN = I_HAT + HATS.length * 3
const N = I_BTN + BUTTONS.length

const clampAxis = (v: number | undefined) => (v === undefined || !Number.isFinite(v) ? 0 : Math.max(-1, Math.min(1, v)))

/**
 * Rig the built stick: `mm` is the millimetre root holding `base` and `grip`, `controls` the
 * model's control map. Restructures the scene graph (world poses unchanged) and returns the
 * input/animation functions.
 *
 * `seat` is what the grip stands on when that is not the shaft itself (the Omni Throttle's elbow):
 * a group in `mm` holding the grip, whose own +Y is the axis the grip twists about.
 */
export function rigStick(mm: THREE.Group, grip: THREE.Object3D, controls: Record<string, THREE.Object3D>, seat?: THREE.Object3D): StickRig {
  mm.updateMatrixWorld(true)
  const ctl = (id: string) => {
    const c = controls[id]
    if (!c) throw new Error(`stick rig: control ${id} missing`)
    return c
  }

  // ---- gimbal: the shaft (stick-xy) and the whole grip tilt about the gimbal centre; the grip
  // twists about the shaft axis (or its seat's) inside it; the slider plate slides flat with the shaft.
  const gimbal = new THREE.Group()
  gimbal.name = 'gimbal'
  gimbal.position.set(0, PIVOT.gimbalY, 0)
  mm.add(gimbal)
  gimbal.updateMatrixWorld(true)
  const twist = new THREE.Group()
  twist.name = 'twist'
  if (seat) gimbal.attach(seat)
  ;(seat ?? gimbal).add(twist)
  twist.updateMatrixWorld(true)
  const shaft = ctl('stick-xy')
  gimbal.attach(shaft)
  twist.attach(grip)
  const gimbalJ = new Joint(gimbal)
  const twistJ = new Joint(twist)
  const sliderPins: Pin[] = []
  for (const c of [...shaft.children]) if (/^(gimbal-slider|slider-)/.test(c.name)) sliderPins.push(new Pin(c, mm))

  // ---- grip controls
  const hatJ: Joint[] = []
  const pins: Pin[] = []
  for (const id of HATS) {
    const c = ctl(id)
    hatJ.push(insertPivot(c, new THREE.Vector3(0, -PIVOT.hatDepth[id], 0), `${id}-pivot`))
    for (const ch of c.children) if (STATIC_IN_CONTROL.has(ch.name)) pins.push(new Pin(ch, c.parent!.parent!))
  }
  const btnJ: Joint[] = []
  for (const id of BUTTONS) {
    const c = ctl(id)
    btnJ.push(new Joint(c))
    for (const ch of c.children) if (STATIC_IN_CONTROL.has(ch.name)) pins.push(new Pin(ch, c.parent!))
  }
  const trigJ = insertPivot(ctl('trigger'), PIVOT.trigger, 'trigger-hinge')
  const rfJ = insertPivot(ctl('rapid-fire'), PIVOT.rapidFire, 'rapid-fire-hinge')

  // ---- base pod: wheel and rocker turn about their drum axles; En1 spins its wheel mesh only,
  // so its label anchor stays on the front of the wheel however far it has been turned.
  const thrJ = insertPivot(ctl('throttle-lever'), new THREE.Vector3(0, -PIVOT.throttleAxle, 0), 'throttle-axle')
  const sw1J = insertPivot(ctl('sw1'), new THREE.Vector3(0, -PIVOT.sw1Axle, 0), 'sw1-axle')
  const en1Wheel = ctl('en1').getObjectByName('en1-wheel')
  if (!en1Wheel) throw new Error('stick rig: en1-wheel mesh missing')
  const en1J = new Joint(en1Wheel)

  // ---- keys
  const kTrig = keysOf('trigger')
  const kRf = keysOf('rapid-fire')
  const kSw1 = keysOf('sw1')
  const kEn1 = keysOf('en1')
  const kHat = HATS.map((id) => keysOf(id))
  const kA1 = kHat[0]
  const kBtn = BUTTONS.map((id) => keysOf(id).Press)
  const key = {
    trig1: kTrig['1st stage'],
    trig2: kTrig['2nd stage'],
    rfPush: kRf.Push,
    rfPull: kRf.Pull,
    sw1Up: kSw1.Up,
    sw1Down: kSw1.Down,
    en1Up: kEn1['Turn up'],
    en1Down: kEn1['Turn down'],
  }
  const hatKeys = kHat.map((k) => ({ up: k.Up, right: k.Right, down: k.Down, left: k.Left, push: k.Push }))

  const cur = new Float64Array(N)
  const tgt = new Float64Array(N)
  const tau = new Float64Array(N).fill(TAU.digital)
  tau[I_TILT_R] = tau[I_TILT_B] = tau[I_TWIST] = tau[I_THR] = TAU.analog
  // A1 tracks analogue RX/RY quickly; its POV mode steps are just as quick
  tau[I_HAT] = tau[I_HAT + 1] = TAU.analog
  let en1Up = false
  let en1Down = false

  // ---- Lights (Settings: Lights and vibration). A1's mode LED is the round dot on the faceplate
  // rim; left to the stick's own setting it is lit in the alternate (analogue) mode. The grip's
  // full-colour light shows through the slot beside it. The base light's two elements are the
  // pod's two LEDs: red between F2 and F1, blue between F1 and F3 (the author's photo).
  const circleHalo = (r: number, name?: string) => ({
    geo: new THREE.CircleGeometry(r, 28),
    // the lenses are cylinders turned to face out: their local +Y is the outward axis
    at: new THREE.Vector3(0, 0.9, 0),
    rotation: new THREE.Euler(-Math.PI / 2, 0, 0),
    name,
  })
  const meshNamed = (name: string) => {
    const out: THREE.Mesh[] = []
    mm.traverse((o) => {
      if (o.name === name && (o as THREE.Mesh).isMesh) out.push(o as THREE.Mesh)
    })
    return out
  }
  const ledDot = meshNamed('led-dot')[0]
  const a1Lamp = ledDot ? new Lamp(ledDot, circleHalo(A1_LED.halo, 'led-halo')) : null
  // Unlit, the A1 lens is dark so the lit state is unmistakable.
  if (a1Lamp) {
    a1Lamp.mat.roughness = 1
    a1Lamp.mat.metalness = 0
    a1Lamp.mat.envMapIntensity = 0
    a1Lamp.setOffLook(A1_LED.off)
  }
  const slot = meshNamed('led-slot')[0]
  const gripLamp = slot ? new Lamp(slot, { geo: new THREE.PlaneGeometry(9.5, 4.2), at: new THREE.Vector3(0, 0, 0.8) }) : null
  const podLamps = meshNamed('pod-led')
    .map((mesh) => ({ mesh, x: mesh.getWorldPosition(new THREE.Vector3()).x }))
    .sort((a, b) => a.x - b.x)
    .map(({ mesh }) => new Lamp(mesh, circleHalo(1.9)))
  const [baseRed, baseBlue] = podLamps
  let lights: DeviceLights['stick'] | null = null
  let clock = 0
  let lightsDirty = false
  /** The two base elements, each on at its own level: "#rrggbb" of the base light's colour. */
  const element = (hex: string, ch: 'r' | 'b') => {
    const v = parseInt(ch === 'r' ? hex.slice(1, 3) : hex.slice(5, 7), 16)
    if (!v) return null
    const h = v.toString(16).padStart(2, '0')
    return ch === 'r' ? `#${h}0000` : `#0000${h}`
  }
  /** Sets every lamp for the current settings and time; true if any changed. */
  const showLights = () => {
    let changed = false
    const s = lights
    if (a1Lamp) {
      const hat = s?.hat
      const lit = !hat || hat.look === 'own' ? a1Alt : lookLit(hat.look, clock)
      changed = a1Lamp.set(lit ? (hat && hat.look !== 'own' ? hat.color : '#ff0000') : null) || changed
    }
    if (gripLamp) changed = gripLamp.set(s && lookLit(s.rgb.look, clock) ? s.rgb.color : null) || changed
    const baseOn = !!s && lookLit(s.base.look, clock)
    if (baseRed) changed = baseRed.set(baseOn ? element(s!.base.color, 'r') : null) || changed
    if (baseBlue) changed = baseBlue.set(baseOn ? element(s!.base.color, 'b') : null) || changed
    return changed
  }
  const anyBlinking = () => !!lights && Object.values(lights).some((l) => blinks(l.look))
  const setLights = (l: DeviceLights) => {
    lights = { base: { ...l.stick.base }, rgb: { ...l.stick.rgb }, hat: { ...l.stick.hat } }
    lightsDirty = true
  }
  let a1Alt = false
  let a1Level = false
  const setAlt = (v: boolean) => {
    if (v === a1Alt) return
    a1Alt = v
    lightsDirty = true
  }

  const setInput = (s: DeviceInputState | null) => {
    if (!s) {
      for (let i = 0; i < N; i++) if (i !== I_EN1) tgt[i] = 0
      en1Up = en1Down = false
      a1Level = false
      setAlt(false)
      return
    }
    const k = s.keys
    const a = s.axes
    let x = clampAxis(a.Joy_XAxis)
    let y = clampAxis(a.Joy_YAxis)
    const l = Math.hypot(x, y)
    if (l > 1) (x /= l), (y /= l)
    tgt[I_TILT_R] = x * AXIS_SIGN.stickX * TRAVEL.stickTilt
    tgt[I_TILT_B] = y * AXIS_SIGN.stickY * TRAVEL.stickTilt
    tgt[I_TWIST] = clampAxis(a.Joy_RZAxis) * AXIS_SIGN.twist * TRAVEL.twist
    tgt[I_THR] = clampAxis(a.Joy_ZAxis) * AXIS_SIGN.throttle * TRAVEL.throttle
    tgt[I_TRIG] = AXIS_SIGN.trigger * (k.has(key.trig2) ? TRAVEL.trigger2 : k.has(key.trig1) ? TRAVEL.trigger1 : 0)
    tgt[I_RF] = AXIS_SIGN.rapidFire * TRAVEL.rapidFire * ((k.has(key.rfPush) ? 1 : 0) - (k.has(key.rfPull) ? 1 : 0))
    tgt[I_SW1] = AXIS_SIGN.sw1 * TRAVEL.sw1 * ((k.has(key.sw1Up) ? 1 : 0) - (k.has(key.sw1Down) ? 1 : 0))
    // En1: one detent per rising edge, accumulating
    const up = k.has(key.en1Up)
    const down = k.has(key.en1Down)
    if (up && !en1Up) tgt[I_EN1] += AXIS_SIGN.en1 * TRAVEL.en1Detent
    if (down && !en1Down) tgt[I_EN1] -= AXIS_SIGN.en1 * TRAVEL.en1Detent
    en1Up = up
    en1Down = down
    for (let h = 0; h < HATS.length; h++) {
      const hk = hatKeys[h]
      let r = (k.has(hk.right) ? 1 : 0) - (k.has(hk.left) ? 1 : 0)
      let u = (k.has(hk.up) ? 1 : 0) - (k.has(hk.down) ? 1 : 0)
      let amt = TRAVEL.hat
      if (h === 0) {
        // A click toggles the mode; what A1 then sends corrects the guess (hat directions only
        // arrive in normal mode, ministick movement only in the alternate one).
        const level = k.has(A1_MODE_KEY)
        if (level !== a1Level) {
          a1Level = level
          setAlt(!a1Alt)
        }
        const rx = clampAxis(a[kA1.X])
        const ry = clampAxis(a[kA1.Y])
        const analog = Math.hypot(rx, ry) > A1_ANALOG_THRESHOLD
        if (r !== 0 || u !== 0) {
          setAlt(false)
          if (r !== 0 && u !== 0) (r *= Math.SQRT1_2), (u *= Math.SQRT1_2)
        } else if (analog) {
          setAlt(true)
          r = rx * AXIS_SIGN.a1X
          u = -ry * AXIS_SIGN.a1Y
          amt = TRAVEL.a1Analog
          const l = Math.hypot(r, u)
          if (l > 1) (r /= l), (u /= l)
        }
      } else if (r !== 0 && u !== 0) (r *= Math.SQRT1_2), (u *= Math.SQRT1_2)
      const fix = HAT_FIX[HATS[h]]
      if (fix.flipUp) u = -u
      for (let q = fix.quarterTurnsCcw & 3; q > 0; q--) {
        const r0 = r
        r = -u
        u = r0
      }
      tgt[I_HAT + h * 3] = r * AXIS_SIGN.hatRight * amt
      tgt[I_HAT + h * 3 + 1] = u * AXIS_SIGN.hatUp * amt
      tgt[I_HAT + h * 3 + 2] = hk.push && k.has(hk.push) ? TRAVEL.hatPush : 0
    }
    for (let b = 0; b < BUTTONS.length; b++) tgt[I_BTN + b] = k.has(kBtn[b]) ? TRAVEL.button : 0
  }

  const euler = new THREE.Euler(0, 0, 0, 'XZY')
  const q = new THREE.Quaternion()
  const up = new THREE.Vector3()

  const pose = () => {
    // grip tilt: +x top to the right is -rot.z; +z top towards the pilot is +rot.x
    q.setFromEuler(euler.set(cur[I_TILT_B], 0, -cur[I_TILT_R]))
    gimbalJ.set(q)
    // clockwise seen from above is a negative turn about +Y
    twistJ.set(q.setFromAxisAngle(up.set(0, 1, 0), -cur[I_TWIST]))
    // slider plate: follows the shaft where it crosses the slider's height, staying flat
    up.set(0, 1, 0).applyQuaternion(gimbal.quaternion)
    const h = (PIVOT.sliderY - PIVOT.gimbalY) / Math.max(0.2, up.y)
    for (const p of sliderPins) {
      p.offset.set(up.x * h, 0, up.z * h)
      p.apply()
    }
    // hats: tilt the cap's top towards (right, up) in its own frame; pilot's right is local -X, so
    // the rotation axis is Y x (-right, 0, up) = (up, 0, right); push sinks along -Y
    for (let h2 = 0; h2 < HATS.length; h2++) {
      const r = cur[I_HAT + h2 * 3]
      const u = cur[I_HAT + h2 * 3 + 1]
      const ang = Math.hypot(r, u)
      if (ang < 1e-9) q.identity()
      else {
        const s = Math.sin(ang / 2) / ang
        q.set(u * s, 0, r * s, Math.cos(ang / 2))
      }
      hatJ[h2].set(q, 0, -cur[I_HAT + h2 * 3 + 2], 0)
    }
    for (let b = 0; b < BUTTONS.length; b++) btnJ[b].set(null, 0, -cur[I_BTN + b], 0)
    // trigger tip (below the hinge) back towards +z: negative turn about X
    trigJ.set(q.setFromAxisAngle(up.set(1, 0, 0), -cur[I_TRIG]))
    // rapid-fire push: tip forward (-z): positive turn about X
    rfJ.set(q.setFromAxisAngle(up.set(1, 0, 0), cur[I_RF]))
    // base controls (local +Y out of the pod face, +Z up the face): +X turns the front upwards
    thrJ.set(q.setFromAxisAngle(up.set(1, 0, 0), -cur[I_THR]))
    sw1J.set(q.setFromAxisAngle(up.set(1, 0, 0), cur[I_SW1]))
    en1J.set(q.setFromAxisAngle(up.set(1, 0, 0), cur[I_EN1]))
    for (const p of pins) p.apply()
  }

  const update = (dt: number) => {
    let moving = false
    let changed = false
    const blinking = anyBlinking()
    if (blinking) clock += Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.25) : 0
    if (lightsDirty || blinking) {
      lightsDirty = false
      // one more frame so the viewer draws a light that changed even when nothing else moved;
      // a blinking light keeps the viewer drawing
      if (showLights() || blinking) moving = true
    }
    const step = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.25) : 0
    for (let i = 0; i < N; i++) {
      const d = tgt[i] - cur[i]
      if (d === 0) continue
      changed = true
      if (Math.abs(d) <= EPS) {
        cur[i] = tgt[i]
        continue
      }
      cur[i] += d * (1 - Math.exp(-step / tau[i]))
      if (Math.abs(tgt[i] - cur[i]) <= EPS) cur[i] = tgt[i]
      else moving = true
    }
    if (changed) pose()
    return moving
  }

  return { setInput, update, setLights }
}
