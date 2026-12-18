// Raw current state of a device, as the 3D models need it to pose their parts (see
// DeviceInputState in three/types.ts). This is the snapshot as it is, not the activity layer: a
// toggle resting in a position, or a button already held when capture started, is in `keys`.
import type { DeviceInputState } from '../three/types'
import type { InputSnapshot } from './types'

/** Axis changes smaller than this keep the previous pose object (sensor noise). */
export const POSE_AXIS_EPS = 0.0005

function sameAxes(a: Readonly<Record<string, number>>, b: Record<string, number>): boolean {
  let na = 0
  for (const k in a) {
    na++
    const v = b[k]
    if (v === undefined || Math.abs(v - a[k]) > POSE_AXIS_EPS) return false
  }
  let nb = 0
  for (const _ in b) nb++
  return na === nb
}

/**
 * The pose for a snapshot. Returns `prev` itself when nothing changed, so a reactive consumer only
 * sees a new object when the content is different.
 */
export function poseFromSnapshot(s: InputSnapshot, prev?: DeviceInputState): DeviceInputState {
  const named = s.keys ?? []
  const n = s.buttons.length + s.pov.length + named.length
  if (prev && prev.keys.size === n && sameAxes(prev.axes, s.axes) && sameTilt(prev.tilt, s.tilt) && prev.turn === s.turn) {
    let same = true
    for (const b of s.buttons)
      if (!prev.keys.has(`Joy_${b}`)) {
        same = false
        break
      }
    if (same) for (const d of s.pov) if (!prev.keys.has(`Joy_POV1${d}`)) same = false
    if (same) for (const k of named) if (!prev.keys.has(k)) same = false
    if (same) return prev
  }
  const keys = new Set<string>()
  for (const b of s.buttons) keys.add(`Joy_${b}`)
  for (const d of s.pov) keys.add(`Joy_POV1${d}`)
  for (const k of named) keys.add(k)
  const pose: DeviceInputState = { keys, axes: { ...s.axes } }
  if (s.tilt) pose.tilt = s.tilt
  if (s.turn !== undefined) pose.turn = s.turn
  return pose
}

function sameTilt(a: DeviceInputState['tilt'], b: DeviceInputState['tilt']): boolean {
  if (!a || !b) return a === b
  for (let i = 0; i < 4; i++) if (Math.abs(a[i] - b[i]) > POSE_AXIS_EPS) return false
  return true
}
