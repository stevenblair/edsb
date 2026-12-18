// Which way the part of a control under the pointer moves on screen for each of the control's
// inputs, found by posing the model itself: so a right-drag (input/manual.ts) works a control the
// way it looks from wherever the camera is, as if pushing the part by hand. The model is posed for
// each input in turn, synchronously between two frames, and put back as it was.
import * as THREE from 'three'
import type { DeviceControl, DeviceDef } from '../../devices/types'
import type { DeviceInputState, DeviceModel } from '../types'
import { MAX_DT } from './motion'

/** A direction on screen: pixels, x right, y down, unit length. */
export interface ScreenDir {
  x: number
  y: number
}

/** How far an axis is moved either side of where it is, to see which way it goes. */
const DELTA = 0.1
/**
 * A motion that shows on screen at less than this share of its size (it goes mostly towards or
 * away from the camera) gives no direction: the drag falls back to its usual way.
 */
const MIN_SHARE = 0.3

const isPush = (i: { label: string; glyph?: string }) => i.glyph === '●' || /^(push|press|click)\b/i.test(i.label)

export interface ProbeArgs {
  model: DeviceModel
  def: DeviceDef
  control: DeviceControl
  /** What the model shows now (null: at rest); it is put back to this. */
  state: DeviceInputState | null
  /** The mesh under the pointer and the point on it (world); none: the control's moving parts only. */
  grab?: { object: THREE.Object3D; point: THREE.Vector3 }
  /** The control's object: its meshes stand in where the grabbed point hardly moves (a switch's collar, say). */
  part: THREE.Object3D
  camera: THREE.Camera
  /** Viewport size in pixels. */
  width: number
  height: number
}

/**
 * Per input key: which way the grabbed point goes on screen as an axis increases, or (a switch's
 * position, a hat's direction) as that key is held compared with the control's positions on
 * average. Inputs that do not move it visibly are left out. Not for a mouse or keyboard (the wheel
 * spins on), nor a clicking knob (encoders count presses).
 */
export function probeScreenDirs(a: ProbeArgs): Record<string, ScreenDir> {
  const { model, def, control, camera } = a
  const out: Record<string, ScreenDir> = {}
  if (!model.setInput || !model.update) return out
  if (def.role === 'mouse' || def.role === 'keyboard' || control.kind === 'encoder') return out
  // The points followed: the one grabbed first, then the middle of each of the control's meshes.
  const points: { obj: THREE.Object3D; local: THREE.Vector3 }[] = []
  const follow = (obj: THREE.Object3D, world: THREE.Vector3) => points.push({ obj, local: obj.worldToLocal(world.clone()) })
  if (a.grab) follow(a.grab.object, a.grab.point)
  a.part.updateWorldMatrix(true, true)
  a.part.traverse((o) => {
    if ((o as THREE.Mesh).isMesh && o.visible) follow(o, new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3()))
  })
  if (!points.length) return out
  const base: DeviceInputState = a.state ?? { keys: new Set(), axes: {} }
  const pose = (s: DeviceInputState | null): THREE.Vector3[] => {
    model.setInput!(s)
    for (let i = 0; i < 400 && model.update!(MAX_DT); i++);
    return points.map((p) => {
      p.obj.updateWorldMatrix(true, false)
      return p.obj.localToWorld(p.local.clone())
    })
  }
  camera.updateMatrixWorld()
  const right = new THREE.Vector3(1, 0, 0).transformDirection(camera.matrixWorld)
  const px = (v: THREE.Vector3) => {
    const p = v.clone().project(camera)
    return { x: (p.x * a.width) / 2, y: (-p.y * a.height) / 2 }
  }
  /** The grabbed point's motion, unless it hardly moves next to the part that moves most. */
  const record = (key: string, a0: THREE.Vector3[], a1: THREE.Vector3[]) => {
    const moves = a0.map((p, n) => p.distanceTo(a1[n]))
    const most = moves.reduce((m, d, n) => (d > moves[m] ? n : m), 0)
    const n = a.grab && moves[0] >= 0.2 * moves[most] ? 0 : most
    const from = a0[n]
    const to = a1[n]
    const d3 = moves[n]
    if (!(d3 > 1e-9)) return
    const f = px(from)
    const t = px(to)
    const r = px(from.clone().addScaledVector(right, d3))
    const len = Math.hypot(t.x - f.x, t.y - f.y)
    if (len < MIN_SHARE * Math.hypot(r.x - f.x, r.y - f.y)) return
    out[key] = { x: (t.x - f.x) / len, y: (t.y - f.y) / len }
  }
  try {
    for (const i of control.inputs) {
      if (i.type !== 'analog') continue
      const v = base.axes[i.key] ?? 0
      const lo = Math.max(-1, v - DELTA)
      const hi = Math.min(1, v + DELTA)
      record(i.key, pose({ keys: base.keys, axes: { ...base.axes, [i.key]: lo } }), pose({ keys: base.keys, axes: { ...base.axes, [i.key]: hi } }))
    }
    const digital = control.inputs.filter((i) => i.type === 'digital' && !isPush(i))
    if (digital.length >= 2) {
      const mine = new Set(control.inputs.map((i) => i.key))
      const others = [...base.keys].filter((k) => !mine.has(k))
      const at = digital.map((i) => pose({ keys: new Set([...others, i.key]), axes: base.axes }))
      const mean = points.map((_, n) => at.reduce((s, p) => s.add(p[n]), new THREE.Vector3()).divideScalar(at.length))
      digital.forEach((i, n) => record(i.key, mean, at[n]))
    }
  } finally {
    pose(a.state)
  }
  return out
}
