// A device model shown for the other hand: the same model mirrored left to right, with the
// device's mirror table (DeviceDef.mirror) keeping the meaning of what the mirror moves.
//
// The mirror is a negative X scale on the model's root, inside a new wrapper group (the viewer
// positions the wrapper). three.js renders a mirrored object correctly (it flips the front-face
// winding when the world matrix's determinant is negative), and raycasts work in the object's own
// space, so picking and highlighting need nothing special.
import * as THREE from 'three'
import type { DeviceDef } from '../devices/types'
import type { DeviceInputState, DeviceModel, LabelTone } from './types'

function pairs(list: readonly (readonly [string, string])[] | undefined): Map<string, string> {
  const m = new Map<string, string>()
  for (const [a, b] of list ?? []) {
    m.set(a, b)
    m.set(b, a)
  }
  return m
}

/** The table that says what a mirror moves (DeviceDef.mirror). */
export type MirrorTable = NonNullable<DeviceDef['mirror']>

/** The input state as the unmirrored model needs it to pose the mirrored one. Pure. */
export function mirrorInput(table: MirrorTable | undefined, state: DeviceInputState | null): DeviceInputState | null {
  if (!state) return null
  const keys = pairs(table?.keys)
  const negate = new Set(table?.axes ?? [])
  const out: DeviceInputState = {
    keys: keys.size ? new Set([...state.keys].map((k) => keys.get(k) ?? k)) : state.keys,
    axes: state.axes,
  }
  if (negate.size) {
    const axes: Record<string, number> = { ...state.axes }
    for (const k of negate) if (k in axes) axes[k] = -axes[k]
    out.axes = axes
  }
  return out
}

/** Whether a device can be shown for the other hand. */
export function canMirror(def: DeviceDef): boolean {
  return !!def.mirror
}

/** Wrap a freshly built model of `def` as its mirror image. The model must not be used unwrapped. */
export function mirrorModel(def: DeviceDef, inner: DeviceModel): DeviceModel {
  const swap = pairs(def.mirror?.controls)
  const object = new THREE.Group()
  object.name = `${inner.object.name}-mirrored`
  inner.object.scale.x *= -1
  object.add(inner.object)
  object.updateMatrixWorld(true)

  // The part built as one control of a pair now sits where the other one is.
  const controls: Record<string, THREE.Object3D> = {}
  for (const [id, obj] of Object.entries(inner.controls)) controls[swap.get(id) ?? id] = obj

  // Each input state is translated once, so the model sees a new object only when it changed.
  let lastIn: DeviceInputState | null | undefined
  let lastOut: DeviceInputState | null = null
  const setInput = inner.setInput
    ? (state: DeviceInputState | null) => {
        if (state !== lastIn) {
          lastIn = state
          lastOut = mirrorInput(def.mirror, state)
        }
        inner.setInput!(lastOut)
      }
    : undefined

  const setTones = inner.setTones
    ? (tones: Readonly<Record<string, LabelTone>>) => {
        const out: Record<string, LabelTone> = {}
        for (const [id, tone] of Object.entries(tones)) out[swap.get(id) ?? id] = tone
        inner.setTones!(out)
      }
    : undefined

  // Handles keep working the control at their side, as the controls do.
  const handles = inner.handles
    ? Object.fromEntries(Object.entries(inner.handles).map(([id, objs]) => [swap.get(id) ?? id, objs]))
    : undefined

  return {
    object,
    controls,
    handles,
    setInput,
    update: inner.update?.bind(inner),
    setTones,
    dispose: () => inner.dispose(),
  }
}
