// How a controller with a motion sensor is being held, from its readings (the Steam Controller's:
// steampad.ts, internal/steampad), so the 3D model can tilt with it. For the model only: the game
// never sees it, and it is not an input that can be bound.
//
// A complementary filter: the gyro turns the estimate as the controller turns, and gravity (the
// accelerometer) pulls its up direction back to the truth, so it neither drifts nor jitters. The
// sensor cannot tell which way the controller faces around the vertical, so that part eases back
// to facing the player when the controller is not turning.
//
// Frames. The sensor's: x right, y forward (away from the player), z up out of the face. The
// viewer's (three/types.ts): x right, y up, z towards the player. A controller lying flat, face up,
// front away from the player, is the identity.

/** A reading: accel in g, gyro in degrees per second (anticlockwise about each axis), the sensor's frame. */
export interface Motion {
  readonly accel: readonly [number, number, number]
  readonly gyro: readonly [number, number, number]
}

/** A rotation as a unit quaternion [x, y, z, w], in the viewer's frame. */
export type Quat = readonly [number, number, number, number]

type V3 = [number, number, number]
type Q = [number, number, number, number]

/** The sensor's frame to the viewer's. */
const toView = (v: readonly [number, number, number]): V3 => [v[0], v[2], -v[1]]

const mul = (a: Q, b: Q): Q => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
]

const norm = (q: Q): Q => {
  const n = Math.hypot(q[0], q[1], q[2], q[3]) || 1
  return [q[0] / n, q[1] / n, q[2] / n, q[3] / n]
}

/** Rotate v by q. */
export function rotate(q: Quat, v: readonly [number, number, number]): V3 {
  const p = mul(mul([q[0], q[1], q[2], q[3]], [v[0], v[1], v[2], 0]), [-q[0], -q[1], -q[2], q[3]])
  return [p[0], p[1], p[2]]
}

const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]

/** The rotation of `angle` radians about the unit `axis`. */
const about = (axis: V3, angle: number): Q => {
  const s = Math.sin(angle / 2)
  return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(angle / 2)]
}

/** The smallest rotation taking unit vector a to unit vector b. */
function between(a: V3, b: V3): Q {
  const d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
  if (d < -0.999999) return [1, 0, 0, 0] // upside down: half a turn about x
  const c = cross(a, b)
  return norm([c[0], c[1], c[2], 1 + d])
}

const DEG = Math.PI / 180
/** How hard gravity pulls the estimate back (per second, per unit of error). */
const GRAVITY_GAIN = 2
/** Readings this far from 1 g are a shake, not gravity: the gyro alone turns the estimate then. */
const SHAKE_G = 0.35
/** How quickly the facing eases back to the player (seconds) when the controller is not turning fast. */
const FACE_BACK_S = 1.5

export class TiltFilter {
  private q: Q | null = null
  private heading = 0

  /**
   * Degrees turned to the right about the vertical (the controller twisted while held, like a
   * wheel lying flat) since the first reading. Unlike the tilt, this is not eased back: it is for
   * steering (ship/tilt-steer.ts), measured from where the controller is levelled.
   */
  get turn(): number {
    return Math.round(-this.heading * 10) / 10 || 0
  }

  /** Forget the estimate (the controller went away). */
  reset(): void {
    this.q = null
    this.heading = 0
  }

  /** Take one reading, `dt` seconds after the last one. Returns how the controller is held. */
  update(m: Motion, dt: number): Quat {
    const a = toView(m.accel)
    const g = Math.hypot(a[0], a[1], a[2])
    const up: V3 = g > 1e-6 ? [a[0] / g, a[1] / g, a[2] / g] : [0, 1, 0]
    const steady = Math.abs(g - 1) < SHAKE_G
    if (!this.q) {
      // First reading: from gravity alone, facing the player.
      this.q = between(up, [0, 1, 0])
      return this.out()
    }
    dt = Math.max(0, Math.min(0.1, dt))
    const w = toView(m.gyro).map((v) => v * DEG) as V3
    // The turn about the vertical, from the gyro alone (gravity cannot see it).
    this.heading += rotate(this.q, w)[1] * dt * (180 / Math.PI)
    if (steady) {
      // Where the estimate thinks up is, in the controller's frame, against where gravity says it is.
      const est = rotate([-this.q[0], -this.q[1], -this.q[2], this.q[3]], [0, 1, 0])
      const e = cross(up, est)
      for (let i = 0; i < 3; i++) w[i] += GRAVITY_GAIN * e[i]
    }
    const rate = Math.hypot(w[0], w[1], w[2])
    if (rate > 1e-9) this.q = norm(mul(this.q, about([w[0] / rate, w[1] / rate, w[2] / rate], rate * dt)))
    // Ease the facing back towards the player.
    const f = rotate(this.q, [0, 0, -1])
    if (Math.hypot(f[0], f[2]) > 0.2) {
      const heading = Math.atan2(-f[0], -f[2])
      this.q = norm(mul(about([0, 1, 0], -heading * Math.min(1, dt / FACE_BACK_S)), this.q))
    }
    return this.out()
  }

  private out(): Quat {
    const r = (v: number) => Math.round(v * 1000) / 1000 || 0
    const q = this.q!
    // One sign for the same rotation, so equal tilts compare equal.
    const s = q[3] < 0 ? -1 : 1
    return [r(q[0] * s), r(q[1] * s), r(q[2] * s), r(q[3] * s)]
  }
}
