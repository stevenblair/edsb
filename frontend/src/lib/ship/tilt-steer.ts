// Steering the ship by tilting a controller with a motion sensor (the Steam Controller), the way
// Steam's "gyro as joystick deflection" does it for the game: the tilt from where the controller
// was levelled pushes one of its sticks, tipping the front down pushing it up and rolling to the
// right pushing it right. Twisting it (turning it about the vertical, like a wheel lying flat)
// pushes the other stick sideways, where the game's default layout has yaw. The game then does
// whatever those sticks are bound to, so the ship preview adds the same pushes to the sticks
// before reading the bindings (./controls.ts). Pure.
//
// The pad's own model and live input are not touched: the tilt is not the stick, it only stands
// in for it where Steam would put it.
import { GAMEPAD_DEVICE } from '../devices/xbox360'
import { rotate } from '../input/tilt'
import type { DeviceInputState } from '../three/types'

export type TiltStick = 'off' | 'left' | 'right'

/** Tilt (degrees from level) that pushes the stick all the way. */
export const TILT_FULL_DEG = 30
/** Tilt (degrees) that does nothing, so a steady hand holds the ship steady. */
export const TILT_DEADZONE_DEG = 2

/** How a controller is held, in degrees: `pitch` + = front up, `roll` + = right side down, `turn` + = twisted to the right. */
export interface TiltAngles {
  pitch: number
  roll: number
  turn: number
}

const DEG = 180 / Math.PI
const asin1 = (v: number) => Math.asin(Math.max(-1, Math.min(1, v))) * DEG

/** The angles of a tilt (DeviceInputState.tilt) and its turn (DeviceInputState.turn). */
export function tiltAngles(q: readonly [number, number, number, number], turn = 0): TiltAngles {
  const front = rotate(q, [0, 0, -1])
  const face = rotate(q, [0, 1, 0])
  return { pitch: asin1(front[1]), roll: asin1(face[0]), turn }
}

function push(deg: number): number {
  const a = Math.abs(deg)
  if (a <= TILT_DEADZONE_DEG) return 0
  return Math.sign(deg) * Math.min(1, (a - TILT_DEADZONE_DEG) / (TILT_FULL_DEG - TILT_DEADZONE_DEG))
}

/**
 * The stick pushes for how the controller is held, from `level`, as the game reads a stick
 * (+ = right, + = up): x and y for the chosen stick, `twist` for the other stick's sideways axis.
 */
export function tiltPush(now: TiltAngles, level: TiltAngles): { x: number; y: number; twist: number } {
  return { x: push(now.roll - level.roll), y: push(level.pitch - now.pitch) || 0, twist: push(now.turn - level.turn) }
}

/** The chosen stick's X and Y, then the other stick's X (twist). */
const STICK_AXES: Record<Exclude<TiltStick, 'off'>, [string, string, string]> = {
  left: ['GamePad_LStickX', 'GamePad_LStickY', 'GamePad_RStickX'],
  right: ['GamePad_RStickX', 'GamePad_RStickY', 'GamePad_LStickX'],
}

/** How the pad in `poses` is held now, if it reports a tilt. */
export function padAngles(pose: DeviceInputState | null | undefined): TiltAngles | null {
  return pose?.tilt ? tiltAngles(pose.tilt, pose.turn ?? 0) : null
}

const clamp1 = (v: number) => Math.max(-1, Math.min(1, v))

type Poses = Readonly<Record<string, DeviceInputState | null | undefined>>

/**
 * The poses with the controller's tilt added to `stick`, as the game would get it from Steam.
 * The same object when there is nothing to add (off, or no tilt reported).
 */
export function steerWithTilt(poses: Poses, stick: TiltStick, level: TiltAngles | null): Poses {
  const pad = poses[GAMEPAD_DEVICE]
  const now = padAngles(pad)
  if (stick === 'off' || !pad || !now) return poses
  const p = tiltPush(now, level ?? now)
  const [ax, ay, at] = STICK_AXES[stick]
  const axes = {
    ...pad.axes,
    [ax]: clamp1((pad.axes[ax] ?? 0) + p.x),
    [ay]: clamp1((pad.axes[ay] ?? 0) + p.y),
    [at]: clamp1((pad.axes[at] ?? 0) + p.twist),
  }
  return { ...poses, [GAMEPAD_DEVICE]: { ...pad, axes } }
}
