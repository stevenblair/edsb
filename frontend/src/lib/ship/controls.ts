// What the live hardware is asking the ship to do, read through the bindings being edited.
// Pure: bindings document + device poses in, ship commands out. The 3D ship (three/ship.ts) and
// its state machine (./sim.ts) consume the result.
import { baseAxisOf, isAxisKey, isNoDevice, keyId } from '../core'
import type { BindingsDoc, ButtonBinding, KeyRef } from '../core/types'
import type { DeviceInputState } from '../three/types'
import { liveKeyOf } from '../devices'

/**
 * How Elite reads each analogue action once the binding's own "Inverted" option is applied:
 * +1 here means a positive value drives the ship in the named direction. One table, so a
 * reversed response is a one-line fix. Pitch is -1: in the game a positive pitch value puts the
 * nose down, which is why joystick pitch bindings carry Inverted (stick back = nose up).
 */
export const ED_AXIS_SIGN = {
  /** PitchAxisRaw: nose up. */
  pitch: -1,
  /** RollAxisRaw: roll to the right (right wing down). */
  roll: 1,
  /** YawAxisRaw: nose to the right. */
  yaw: 1,
  /** LateralThrustRaw: slide right. */
  lateral: 1,
  /** VerticalThrustRaw: rise. */
  vertical: 1,
  /** AheadThrust: push forward. */
  ahead: 1,
  /** ThrottleAxis: more forward speed. */
  throttle: 1,
} as const

type Analogue = keyof typeof ED_AXIS_SIGN

/**
 * Axis actions the ship follows. The "Alternate" set is what the game flies with while its
 * alternate flight controls are switched on (UseAlternateFlightValuesToggle); a device whose
 * sticks only have those (a controller next to a HOTAS that holds the main axes) would otherwise
 * do nothing here. That switch is the game's business: the simulation flies with both sets at
 * once, so whichever device is moved moves the ship.
 */
const AXIS_ACTIONS: Record<string, Analogue> = {
  PitchAxisRaw: 'pitch',
  RollAxisRaw: 'roll',
  YawAxisRaw: 'yaw',
  LateralThrustRaw: 'lateral',
  VerticalThrustRaw: 'vertical',
  AheadThrust: 'ahead',
  ThrottleAxis: 'throttle',
  PitchAxisAlternate: 'pitch',
  RollAxisAlternate: 'roll',
  YawAxisAlternate: 'yaw',
  LateralThrustAlternate: 'lateral',
  VerticalThrustAlternate: 'vertical',
}

/**
 * Flying with the mouse is two options in the file rather than a binding per axis: what the
 * mouse's sideways travel does (MouseXMode) and what its fore-and-aft travel does (MouseYMode).
 * The mouse reports as a virtual stick (input/kbm.ts): Mouse_XAxis +1 = moved right, Mouse_YAxis
 * +1 = moved towards the player. `inverted` is in the sense of an axis binding's own option, so
 * the plain pitch mode (mouse pushed away = nose up) needs none and the inverted mode (mouse
 * pulled back = nose up, like a stick) does. One table, so a reversed response is a one-line fix.
 */
const MOUSE_MODES: Record<string, { what: Analogue; axis: 'Mouse_XAxis' | 'Mouse_YAxis'; inverted: boolean }> = {
  Bindings_MouseRoll: { what: 'roll', axis: 'Mouse_XAxis', inverted: false },
  Bindings_MouseYaw: { what: 'yaw', axis: 'Mouse_XAxis', inverted: false },
  Bindings_MousePitch: { what: 'pitch', axis: 'Mouse_YAxis', inverted: false },
  Bindings_MousePitchInverted: { what: 'pitch', axis: 'Mouse_YAxis', inverted: true },
}

/** Buttons that push an analogue command to its limit while held. */
const PUSH_BUTTONS: Record<string, [Exclude<Analogue, 'throttle'>, 1 | -1]> = {
  PitchUpButton: ['pitch', 1],
  PitchDownButton: ['pitch', -1],
  RollRightButton: ['roll', 1],
  RollLeftButton: ['roll', -1],
  YawRightButton: ['yaw', 1],
  YawLeftButton: ['yaw', -1],
  RightThrustButton: ['lateral', 1],
  LeftThrustButton: ['lateral', -1],
  UpThrustButton: ['vertical', 1],
  DownThrustButton: ['vertical', -1],
  ForwardThrustButton: ['ahead', 1],
  BackwardThrustButton: ['ahead', -1],
}

/** "Set speed to" buttons and the speed they set, as a fraction of full. */
export const SET_SPEED: Record<string, number> = {
  SetSpeedMinus100: -1,
  SetSpeedMinus75: -0.75,
  SetSpeedMinus50: -0.5,
  SetSpeedMinus25: -0.25,
  SetSpeedZero: 0,
  SetSpeed25: 0.25,
  SetSpeed50: 0.5,
  SetSpeed75: 0.75,
  SetSpeed100: 1,
}

/** Every other button action the ship reacts to (see ./sim.ts for what each does). */
export const SHIP_BUTTONS = [
  'ForwardKey',
  'BackwardKey',
  'ToggleReverseThrottleInput',
  'UseBoostJuice',
  'LandingGearToggle',
  'DeployHardpointToggle',
  'ToggleCargoScoop',
  'ShipSpotLightToggle',
  'PrimaryFire',
  'SecondaryFire',
  'DeployHeatSink',
  'FireChaffLauncher',
  'UseShieldCell',
  'ChargeECM',
  'HyperSuperCombination',
  'Supercruise',
  'Hyperspace',
] as const

/** All button actions read from the bindings, for tests and documentation. */
export const SHIP_BUTTON_ACTIONS: readonly string[] = [...Object.keys(PUSH_BUTTONS), ...Object.keys(SET_SPEED), ...SHIP_BUTTONS]
export const SHIP_AXIS_ACTIONS: readonly string[] = Object.keys(AXIS_ACTIONS)

interface AxisPlan {
  what: Analogue
  key: KeyRef
  inverted: boolean
  deadzone: number
}

interface ButtonPlan {
  action: string
  key: KeyRef
  modifiers: KeyRef[]
  /**
   * Modifier sets of other bindings on the same trigger that are more specific than this one.
   * While one of them is fully held, the game fires that binding instead of this one.
   */
  blockers: KeyRef[][]
}

/** The ship-relevant part of a bindings document, prepared once per document. */
export interface ShipPlan {
  axes: AxisPlan[]
  buttons: ButtonPlan[]
  /** Throttle axis covers 0..100% (true) or -100..+100% (false). */
  forwardOnly: boolean
  /** Actions bound as "hold" rather than "toggle" (the binding's ToggleOn option is off). */
  holdActions: ReadonlySet<string>
}

/** What the hardware asks of the ship right now. Commands are -1..1. */
export interface ShipControls {
  /** + = nose up. */
  pitch: number
  /** + = roll right. */
  roll: number
  /** + = nose right. */
  yaw: number
  /** + = slide right. */
  lateral: number
  /** + = rise. */
  vertical: number
  /** + = push forward. */
  ahead: number
  /** Throttle lever as the game reads it, -1..1 across its travel; null when no throttle axis reports. */
  throttle: number | null
  forwardOnly: boolean
  /** Ship button actions held right now (ED action names). */
  held: ReadonlySet<string>
  holdActions: ReadonlySet<string>
  /**
   * Which devices are reporting, as one string. When it changes a device has just appeared (or
   * gone), and what it holds is where its switches rest, not something the pilot just pressed.
   */
  devices: string
}

const clamp1 = (v: number) => (v > 1 ? 1 : v < -1 ? -1 : v)

function isSubset(small: readonly KeyRef[], big: readonly KeyRef[]): boolean {
  return small.every((s) => big.some((b) => b.device === s.device && b.key === s.key))
}

export function shipPlan(doc: BindingsDoc): ShipPlan {
  const axes: AxisPlan[] = []
  const buttons: ButtonPlan[] = []
  const holdActions = new Set<string>()
  const wanted = new Set(SHIP_BUTTON_ACTIONS)

  // Every bound button slot in the document, by trigger: a modified binding of any action
  // takes a press away from a less specific binding on the same input.
  const byTrigger = new Map<string, ButtonBinding[]>()
  for (const name of doc.order) {
    const st = doc.actions[name]
    if (st?.kind !== 'button') continue
    for (const b of [st.primary, st.secondary]) {
      if (!b || isNoDevice(b)) continue
      const id = keyId(b)
      const list = byTrigger.get(id)
      if (list) list.push(b)
      else byTrigger.set(id, [b])
    }
  }

  for (const name of doc.order) {
    const st = doc.actions[name]
    if (!st) continue
    if (st.kind === 'axis') {
      const what = AXIS_ACTIONS[name]
      if (what && st.binding && !isNoDevice(st.binding)) {
        axes.push({ what, key: st.binding, inverted: st.inverted, deadzone: st.deadzone })
      }
    } else if (st.kind === 'button' && wanted.has(name)) {
      if (st.toggleOn === false) holdActions.add(name)
      for (const b of [st.primary, st.secondary]) {
        if (!b || isNoDevice(b)) continue
        const blockers = (byTrigger.get(keyId(b)) ?? [])
          .filter((o) => o !== b && o.modifiers.length > b.modifiers.length && isSubset(b.modifiers, o.modifiers))
          .map((o) => o.modifiers)
        buttons.push({ action: name, key: b, modifiers: b.modifiers, blockers })
      }
    }
  }
  // The mouse options: each one that is set flies the ship like an axis binding would.
  const setting = (name: string) => {
    const st = doc.actions[name]
    return st?.kind === 'setting' ? st.value : ''
  }
  const mouseDeadzone = Math.min(1, Math.max(0, Number(setting('MouseDeadzone')) || 0))
  for (const option of ['MouseXMode', 'MouseYMode']) {
    const mode = MOUSE_MODES[setting(option)]
    if (mode) axes.push({ what: mode.what, key: { device: 'Mouse', key: mode.axis }, inverted: mode.inverted, deadzone: mouseDeadzone })
  }
  const range = doc.actions.ThrottleRange
  const forwardOnly = range?.kind === 'setting' && range.value === 'Bindings_ThrottleForewardOnly'
  return { axes, buttons, forwardOnly, holdActions }
}

type Poses = Readonly<Record<string, DeviceInputState | null | undefined>>

/** An axis counts as a pressed "button" past half its travel (Pos_/Neg_ half-axis bindings). */
export const HALF_AXIS_PRESS = 0.5

function keyDown(poses: Poses, k: KeyRef): boolean {
  // A keyboard key a Steam Controller grip sends: down while the grip is held.
  const grip = liveKeyOf(k)
  if (grip && poses[grip.device]?.keys.has(grip.key)) return true
  const pose = poses[k.device]
  if (!pose) return false
  const axis = baseAxisOf(k.key)
  if (axis) {
    const v = pose.axes[axis]
    if (v === undefined) return false
    return k.key.startsWith('Pos_') ? v > HALF_AXIS_PRESS : v < -HALF_AXIS_PRESS
  }
  // A whole axis bound as a button (a game controller's trigger): down past half its travel.
  if (isAxisKey(k.key)) {
    const v = pose.axes[k.key]
    return v !== undefined && v > HALF_AXIS_PRESS
  }
  return pose.keys.has(k.key)
}

function withDeadzone(v: number, dz: number): number {
  if (dz <= 0) return v
  if (dz >= 1) return 0
  const a = Math.abs(v)
  return a <= dz ? 0 : (Math.sign(v) * (a - dz)) / (1 - dz)
}

export function readShipControls(plan: ShipPlan, poses: Poses): ShipControls {
  const out = { pitch: 0, roll: 0, yaw: 0, lateral: 0, vertical: 0, ahead: 0 }
  let throttle: number | null = null
  for (const a of plan.axes) {
    const raw = poses[a.key.device]?.axes[a.key.key]
    if (raw === undefined) continue
    const v = withDeadzone(clamp1(raw) * (a.inverted ? -1 : 1), a.deadzone) * ED_AXIS_SIGN[a.what]
    if (a.what === 'throttle') throttle = v
    else out[a.what] += v
  }
  const held = new Set<string>()
  for (const b of plan.buttons) {
    if (!keyDown(poses, b.key)) continue
    if (!b.modifiers.every((m) => keyDown(poses, m))) continue
    if (b.blockers.some((set) => set.every((m) => keyDown(poses, m)))) continue
    const push = PUSH_BUTTONS[b.action]
    if (push) out[push[0]] += push[1]
    else held.add(b.action)
  }
  return {
    pitch: clamp1(out.pitch),
    roll: clamp1(out.roll),
    yaw: clamp1(out.yaw),
    lateral: clamp1(out.lateral),
    vertical: clamp1(out.vertical),
    ahead: clamp1(out.ahead),
    throttle,
    forwardOnly: plan.forwardOnly,
    held,
    holdActions: plan.holdActions,
    devices: Object.keys(poses)
      .filter((id) => poses[id])
      .sort()
      .join(','),
  }
}
