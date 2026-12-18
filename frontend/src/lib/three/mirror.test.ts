import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { ALL_DEVICES, deviceById } from '../devices'
import { mouse } from '../devices/mouse'
import { canMirror, mirrorInput, mirrorModel } from './mirror'
import { buildMouseModel } from './mouse'
import { getModelsFor } from './models'
import type { DeviceInputState, DeviceModel, LabelTone } from './types'

const worldX = (o: THREE.Object3D) => {
  o.updateWorldMatrix(true, false)
  return o.getWorldPosition(new THREE.Vector3()).x
}

/** Settle a model to its target pose. */
function settle(m: DeviceModel) {
  for (let i = 0; i < 400 && m.update?.(1 / 60); i++);
}

describe('mirror tables', () => {
  it('are on the mouse only: the keyboard, stick and throttle are never mirrored', () => {
    expect(ALL_DEVICES.filter(canMirror).map((d) => d.id)).toEqual(['Mouse'])
  })

  it('name real controls and inputs of the device', () => {
    for (const def of ALL_DEVICES.filter(canMirror)) {
      const ids = new Set(def.controls.map((c) => c.id))
      const keys = new Set(def.controls.flatMap((c) => c.inputs.map((i) => i.key)))
      for (const pair of def.mirror!.controls ?? []) for (const id of pair) expect(ids, id).toContain(id)
      for (const pair of def.mirror!.keys ?? []) for (const k of pair) expect(keys, k).toContain(k)
      for (const k of def.mirror!.axes ?? []) expect(keys, k).toContain(k)
    }
  })
})

describe('mirrorInput', () => {
  it('swaps the paired buttons and negates sideways movement, leaving the rest', () => {
    const state: DeviceInputState = { keys: new Set(['Mouse_1', 'Mouse_4']), axes: { Mouse_XAxis: 0.6, Mouse_YAxis: -0.3, Mouse_ZAxis: 1 } }
    const out = mirrorInput(mouse.mirror, state)!
    expect([...out.keys].sort()).toEqual(['Mouse_2', 'Mouse_4'])
    expect(out.axes).toEqual({ Mouse_XAxis: -0.6, Mouse_YAxis: -0.3, Mouse_ZAxis: 1 })
    // The input itself is untouched.
    expect(state.axes.Mouse_XAxis).toBe(0.6)
    expect(mirrorInput(mouse.mirror, null)).toBeNull()
  })
})

describe('the mirrored mouse', () => {
  it('keeps the left button on the left, the thumb buttons on the right, and the same size', () => {
    const right = buildMouseModel()
    const left = mirrorModel(mouse, buildMouseModel())
    // Right-handed: thumb side on the left. Left-handed: on the right.
    expect(worldX(right.controls['back-button'])).toBeLessThan(0)
    expect(worldX(left.controls['back-button'])).toBeGreaterThan(0)
    // The left button is on the left either way.
    expect(worldX(left.controls['left-button'])).toBeLessThan(worldX(left.controls['right-button']))
    expect(worldX(right.controls['left-button'])).toBeLessThan(worldX(right.controls['right-button']))
    const size = (o: THREE.Object3D) => new THREE.Box3().setFromObject(o).getSize(new THREE.Vector3())
    expect(size(left.object).x).toBeCloseTo(size(right.object).x, 6)
    expect(Object.keys(left.controls).sort()).toEqual(mouse.controls.map((c) => c.id).sort())
  })

  it('presses the button on the left for Mouse_1 and slides right for +X', () => {
    const left = mirrorModel(mouse, buildMouseModel())
    const lb = left.controls['left-button']
    const rb = left.controls['right-button']
    const restL = lb.getWorldPosition(new THREE.Vector3()).y
    const restR = rb.getWorldPosition(new THREE.Vector3()).y
    const x0 = worldX(left.controls.movement)
    left.setInput!({ keys: new Set(['Mouse_1']), axes: {} })
    settle(left)
    left.object.updateMatrixWorld(true)
    // Something under the left button moved down; the right button did not.
    const dipped = (o: THREE.Object3D) => {
      let low = Infinity
      o.traverse((c) => {
        const m = c as THREE.Mesh
        if (m.isMesh) low = Math.min(low, new THREE.Box3().setFromObject(m).min.y)
      })
      return low
    }
    expect(dipped(lb)).toBeLessThan(restL)
    expect(rb.getWorldPosition(new THREE.Vector3()).y).toBeCloseTo(restR, 5)
    // Moved to the right, it slides to the right (not mirrored to the left).
    left.setInput!({ keys: new Set(), axes: { Mouse_XAxis: 1 } })
    settle(left)
    left.object.updateMatrixWorld(true)
    expect(worldX(left.controls.movement)).toBeGreaterThan(x0)
  })

  it('hands tones to the part that is now in each place', () => {
    const got: Record<string, LabelTone>[] = []
    const inner: DeviceModel = {
      object: new THREE.Group(),
      controls: { 'left-button': new THREE.Group(), 'right-button': new THREE.Group() },
      setTones: (t) => void got.push({ ...t }),
      dispose() {},
    }
    const m = mirrorModel(mouse, inner)
    m.setTones!({ 'left-button': 'combat', wheel: 'ui' })
    expect(got).toEqual([{ 'right-button': 'combat', wheel: 'ui' }])
    expect(m.controls['left-button']).toBe(inner.controls['right-button'])
    expect(inner.object.scale.x).toBe(-1)
    expect(inner.object.parent).toBe(m.object)
  })
})

describe('models for the left hand', () => {
  it('mirrors only what can be mirrored, as a separate instance', () => {
    const kbm = [deviceById('Keyboard')!, deviceById('Mouse')!]
    const right = getModelsFor(kbm)
    const left = getModelsFor(kbm, true)
    expect(left).not.toBe(right)
    expect(left[0].model).toBe(right[0].model)
    expect(left[1].model).not.toBe(right[1].model)
    expect(left[1].model.object.name).toMatch(/mirrored$/)
    expect(getModelsFor(kbm, true)).toBe(left)
  })
})
