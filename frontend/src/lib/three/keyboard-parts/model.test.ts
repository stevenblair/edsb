import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { buildKeyboardModel } from '../keyboard'
import { keyboard } from '../../devices/keyboard'
import { KEYBOARD_KEYS, KEYBOARD_KEYS_SIZE } from '../../devices/keyboard-layout'
import { PLATE } from './plan'

describe('keyboard model', () => {
  const model = buildKeyboardModel()
  const pos = (id: string) => model.controls[id].getWorldPosition(new THREE.Vector3())
  const box = new THREE.Box3().setFromObject(model.object)

  it('has exactly one named object per DeviceControl, and draws the keys the game cannot bind', () => {
    const ids = keyboard.controls.map((c) => c.id).sort()
    expect(Object.keys(model.controls).sort()).toEqual(ids)
    expect(ids.length).toBe(99)
    for (const id of ids) expect(model.controls[id].name).toBe(id)
    for (const k of KEYBOARD_KEYS) {
      const o = model.object.getObjectByName(k.id)
      expect(o, k.id).toBeTruthy()
      expect(k.id in model.controls, k.id).toBe(k.ed !== null)
    }
    for (const id of ['key-fn', 'key-windows', 'key-escape', 'key-device-2', 'key-lock']) expect(model.controls[id]).toBeUndefined()
  })

  it('gives every control mesh its own material and stays within budget', () => {
    const seen = new Set<THREE.Material>()
    let tris = 0
    model.object.traverse((o) => {
      const m = o as THREE.Mesh
      if (!m.isMesh) return
      const g = m.geometry
      tris += (g.index ? g.index.count : g.attributes.position.count) / 3
    })
    for (const obj of Object.values(model.controls)) {
      let meshes = 0
      obj.traverse((o) => {
        const m = o as THREE.Mesh
        if (!m.isMesh) return
        meshes++
        expect(Array.isArray(m.material)).toBe(false)
        const mat = m.material as THREE.Material
        expect(seen.has(mat), obj.name).toBe(false)
        seen.add(mat)
      })
      // the cap and its legend
      expect(meshes, obj.name).toBe(2)
    }
    expect(tris).toBeLessThan(200_000)
    expect(tris).toBeGreaterThan(20_000)
  })

  it('keeps the legend off the cap material: its own unlit material, tinted by colour', () => {
    for (const obj of Object.values(model.controls)) {
      const cap = obj.getObjectByName('cap') as THREE.Mesh
      const legend = obj.getObjectByName('legend') as THREE.Mesh
      expect((cap.material as THREE.MeshStandardMaterial).emissive.getHex(), obj.name).toBe(0)
      const m = legend.material as THREE.MeshBasicMaterial
      expect(m.isMeshBasicMaterial, obj.name).toBe(true)
      expect('emissive' in m).toBe(false)
      expect(m.toneMapped).toBe(false)
      expect(m.alphaMap).toBeTruthy()
    }
  })

  it('does not nest one control inside another', () => {
    const all = new Set(Object.values(model.controls))
    for (const obj of all) for (let p = obj.parent; p; p = p.parent) expect(all.has(p), `${obj.name} inside ${p.name}`).toBe(false)
  })

  it('rests on y = 0, centred, at the real size', () => {
    expect(box.min.y).toBeCloseTo(0, 4)
    expect(box.max.y).toBeCloseTo(KEYBOARD_KEYS_SIZE.height / 100, 3)
    expect(box.max.x - box.min.x).toBeCloseTo(KEYBOARD_KEYS_SIZE.width / 100, 3)
    expect(Math.abs(box.min.x + box.max.x)).toBeLessThan(0.001)
    // depth: the body, plus the power switch standing a millimetre proud of the back
    expect(box.max.z - box.min.z).toBeGreaterThan(KEYBOARD_KEYS_SIZE.depth / 100 - 0.002)
    expect(box.max.z - box.min.z).toBeLessThan(KEYBOARD_KEYS_SIZE.depth / 100 + 0.015)
    expect(Math.abs(box.min.z + box.max.z)).toBeLessThan(0.02)
  })

  it('has the function row away from the user and the blocks left to right', () => {
    expect(pos('key-f5').z).toBeLessThan(pos('key-5').z)
    expect(pos('key-5').z).toBeLessThan(pos('key-t').z)
    expect(pos('key-t').z).toBeLessThan(pos('key-g').z)
    expect(pos('key-g').z).toBeLessThan(pos('key-b').z)
    expect(pos('key-b').z).toBeLessThan(pos('key-space').z)
    expect(pos('key-f1').z).toBeLessThan(-0.4)
    expect(pos('key-space').z).toBeGreaterThan(0.4)
    expect(pos('key-a').x).toBeLessThan(pos('key-l').x)
    expect(pos('key-enter').x).toBeLessThan(pos('key-delete').x)
    expect(pos('key-page-down').x).toBeLessThan(pos('key-numpad-7').x)
    expect(pos('key-left-ctrl').x).toBeLessThan(-1.8)
    expect(pos('key-numpad-enter').x).toBeGreaterThan(1.9)
    // UK ISO: # between ' and Enter, \ between the left Shift and Z
    expect(pos('key-hash').x).toBeGreaterThan(pos('key-apostrophe').x)
    expect(pos('key-hash').x).toBeLessThan(pos('key-enter').x)
    expect(pos('key-backslash').x).toBeGreaterThan(pos('key-left-shift').x)
    expect(pos('key-backslash').x).toBeLessThan(pos('key-z').x)
  })

  it('anchors each control at the centre of its cap top, on the sloping plate', () => {
    for (const k of KEYBOARD_KEYS) {
      if (k.ed === null) continue
      const p = pos(k.id)
      expect(p.x, k.id).toBeCloseTo((k.x + k.w / 2 - KEYBOARD_KEYS_SIZE.width / 2) / 100, 4)
      // within a millimetre of the layout position (the slope shortens the plan by half a percent)
      expect(Math.abs(p.z - (k.z + k.d / 2 - KEYBOARD_KEYS_SIZE.depth / 2) / 100), k.id).toBeLessThan(0.01)
      expect(p.y, k.id).toBeGreaterThan(0.07)
      expect(p.y, k.id).toBeLessThan(KEYBOARD_KEYS_SIZE.height / 100)
      // the anchor is the highest point of the cap (its rim), give or take the slope across the cap
      const top = new THREE.Box3().setFromObject(model.controls[k.id].getObjectByName('cap')!).max.y
      expect(top - p.y, k.id).toBeGreaterThanOrEqual(-1e-6)
      expect(top - p.y, k.id).toBeLessThan((k.d / 2) * Math.sin(PLATE.tilt) / 100 + 1e-4)
    }
    // the plate rises towards the back: about 5.5 degrees
    const rise = pos('key-5').y - pos('key-b').y
    const run = pos('key-b').z - pos('key-5').z
    expect((Math.atan2(rise, run) * 180) / Math.PI).toBeCloseTo(5.5, 1)
  })

  it('builds without a canvas (blank legends) and quickly', () => {
    const t0 = performance.now()
    const m = buildKeyboardModel()
    expect(performance.now() - t0).toBeLessThan(2000)
    const legend = m.controls['key-w'].getObjectByName('legend') as THREE.Mesh
    const map = (legend.material as THREE.MeshBasicMaterial).alphaMap!
    expect((map.image as { width: number }).width).toBe(1)
    m.dispose()
  })

  it('disposes without throwing', () => {
    expect(() => model.dispose()).not.toThrow()
  })
})
