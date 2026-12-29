// Moves the parts of a STECS model to match the device (DeviceInputState). Each part is told once, as it
// is built, which control works it and how; every angle and distance is given there. A part built on a
// seat (kit.ts) has -Z as its "up" and +X as its "right". `side` is -1 on a part shown mirrored (the
// right-hand base and grip), where right and clockwise are the other way round in its own frame.
import type * as THREE from 'three'
import type { DeviceDef } from '../../devices/types'
import type { DeviceInputState } from '../types'

const D = Math.PI / 180
const TAU = { digital: 0.035, analog: 0.02 }
const EPS = 1e-4

/** Where a part is, next to where it was built: turned about x, y, and z (radians), and sunk (mm). */
type Pose = [rx: number, ry: number, rz: number, sink: number]
const REST: Pose = [0, 0, 0, 0]

const clamp1 = (v: number | undefined) => (v === undefined || !Number.isFinite(v) ? 0 : Math.max(-1, Math.min(1, v)))

interface Part {
  obj: THREE.Object3D
  y: number
  now: Pose
  want: Pose
  tau: number
  pose(s: DeviceInputState): Pose
  /** Back to rest: a knob forgets how far it was turned. */
  reset?(): void
}

export class StecsRig {
  private readonly parts: Part[] = []
  constructor(private readonly def: DeviceDef) {}

  private inputs(id: string) {
    const c = this.def.controls.find((x) => x.id === id)
    if (!c) throw new Error(`stecs rig: no control ${id}`)
    return c.inputs
  }
  /** Keys of a control whose label starts with `label` (all its buttons with none given). */
  private keys(id: string, label = ''): string[] {
    return this.inputs(id).filter((i) => i.type === 'digital' && i.label.startsWith(label)).map((i) => i.key)
  }
  private axis(id: string, n = 0): string {
    return this.inputs(id).filter((i) => i.type === 'analog')[n].key
  }
  private add(obj: THREE.Object3D, tau: number, pose: Part['pose'], reset?: () => void): void {
    this.parts.push({ obj, y: obj.position.y, now: [...REST], want: [...REST], tau, pose, reset })
  }

  /** A push button. */
  press(id: string, obj: THREE.Object3D, mm = 1.2): void {
    const keys = this.keys(id)
    this.add(obj, TAU.digital, (s) => [0, 0, 0, keys.some((k) => s.keys.has(k)) ? mm : 0])
  }

  /** A safety lid over a button: up while the button is pressed. */
  lid(id: string, obj: THREE.Object3D, deg = 65): void {
    const keys = this.keys(id)
    this.add(obj, TAU.digital, (s) => [keys.some((k) => s.keys.has(k)) ? -deg * D : 0, 0, 0, 0])
  }

  /** A hat, a small stick, or a rocker: leans the way it is pushed, and sinks when pressed. */
  hat(id: string, obj: THREE.Object3D, deg = 14, side: 1 | -1 = 1, mm = 1): void {
    const [up, right, down, left, push] = ['Up', 'Right', 'Down', 'Left', 'Push'].map((l) => this.keys(id, l))
    const analog = this.inputs(id).filter((i) => i.type === 'analog').map((i) => i.key)
    const on = (s: DeviceInputState, keys: string[]) => (keys.some((k) => s.keys.has(k)) ? 1 : 0)
    this.add(obj, analog.length ? TAU.analog : TAU.digital, (s) => {
      let x = on(s, right) - on(s, left)
      let y = on(s, down) - on(s, up)
      if (analog.length === 2 && !x && !y) [x, y] = analog.map((k) => clamp1(s.axes[k]))
      const len = Math.max(1, Math.hypot(x, y))
      return [(y / len) * deg * D, 0, (-x / len) * deg * side * D, on(s, push) * mm]
    })
  }

  /**
   * A clicking knob (`about` 'y': its axle comes out of the surface) or wheel ('x': its axle lies
   * along it, and up rolls the near side up). One step for each press of its turn inputs.
   */
  encoder(id: string, obj: THREE.Object3D, about: 'x' | 'y', sign: 1 | -1 = 1): void {
    const digital = this.inputs(id).filter((i) => i.type === 'digital')
    const plus = digital.find((i) => i.glyph === '+' || i.glyph === '↑')!.key
    const minus = digital.find((i) => i.glyph === '−' || i.glyph === '↓')!.key
    const push = this.keys(id, 'Push')
    let steps = 0
    let last = 0
    this.add(obj, TAU.digital, (s) => {
      const now = (s.keys.has(plus) ? 2 : 0) | (s.keys.has(minus) ? 1 : 0)
      if (now & 2 && !(last & 2)) steps++
      if (now & 1 && !(last & 1)) steps--
      last = now
      const a = -steps * 18 * D * sign
      return [about === 'x' ? a : 0, about === 'y' ? a : 0, 0, push.some((k) => s.keys.has(k)) ? 1.2 : 0]
    }, () => (steps = last = 0))
  }

  /** The mode knob: one numbered position after another, clockwise. */
  positions(id: string, obj: THREE.Object3D, stepDeg: number, side: 1 | -1): void {
    const keys = this.keys(id)
    this.add(obj, TAU.digital, (s) => {
      const i = keys.findIndex((k) => s.keys.has(k))
      return [0, i < 0 ? 0 : -(i - (keys.length - 1) / 2) * stepDeg * side * D, 0, 0]
    })
  }

  /** An axis that swings a part about x: +1 leans its top towards the pilot by `deg`. */
  swing(id: string, obj: THREE.Object3D, deg: number): void {
    const key = this.axis(id)
    this.add(obj, TAU.analog, (s) => [clamp1(s.axes[key]) * deg * D, 0, 0, 0])
  }

  /** An axis that turns a knob about its axle, `deg` either way: + is clockwise. */
  turn(id: string, obj: THREE.Object3D, deg: number): void {
    const key = this.axis(id)
    this.add(obj, TAU.analog, (s) => [0, -clamp1(s.axes[key]) * deg * D, 0, 0])
  }

  /** A grip on a gimbal: X to the pilot's right, Y towards the pilot. */
  gimbal(id: string, obj: THREE.Object3D, deg: number, side: 1 | -1): void {
    const x = this.axis(id, 0)
    const y = this.axis(id, 1)
    this.add(obj, TAU.analog, (s) => [clamp1(s.axes[y]) * deg * D, 0, -clamp1(s.axes[x]) * deg * side * D, 0])
  }

  setInput(s: DeviceInputState | null): void {
    for (const p of this.parts) {
      if (!s) p.reset?.()
      p.want = s ? p.pose(s) : [...REST]
    }
  }

  update(dt: number): boolean {
    let moving = false
    for (const p of this.parts) {
      const k = 1 - Math.exp(-dt / p.tau)
      for (let i = 0; i < 4; i++) {
        const d = p.want[i] - p.now[i]
        if (d === 0) continue
        if (Math.abs(d) * (1 - k) <= EPS) p.now[i] = p.want[i]
        else {
          p.now[i] += d * k
          moving = true
        }
      }
      p.obj.rotation.set(p.now[0], p.now[1], p.now[2])
      p.obj.position.y = p.y - p.now[3]
    }
    return moving
  }
}
