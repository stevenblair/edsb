import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { buildMouseModel } from '../mouse'
import { mouse } from '../../devices/mouse'
import { HEIGHT, LENGTH, WIDTH } from './shape'

describe('mouse model', () => {
  // built in node, with no document or canvas: the textures are plain data
  const model = buildMouseModel()
  const pos = (id: string) => model.controls[id].getWorldPosition(new THREE.Vector3())

  it('has exactly one named object per DeviceControl', () => {
    const ids = mouse.controls.map((c) => c.id).sort()
    expect(Object.keys(model.controls).sort()).toEqual(ids)
    for (const id of ids) expect(model.controls[id].name).toBe(id)
  })

  it('gives every control mesh its own material and stays within budget', () => {
    const seen = new Set<THREE.Material>()
    let tris = 0
    model.object.traverse((o) => {
      const m = o as THREE.Mesh
      if (!m.isMesh) return
      const g = m.geometry
      tris += (g.index ? g.index.count : g.attributes.position.count) / 3
      const p = g.attributes.position.array as ArrayLike<number>
      for (let i = 0; i < p.length; i++) if (!Number.isFinite(p[i])) throw new Error(`${m.name}: non-finite vertex`)
    })
    for (const obj of Object.values(model.controls)) {
      let meshes = 0
      obj.traverse((o) => {
        const m = o as THREE.Mesh
        if (!m.isMesh) return
        meshes++
        for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
          expect(seen.has(mat), `${obj.name}/${m.name}`).toBe(false)
          seen.add(mat)
        }
      })
      expect(meshes, obj.name).toBeGreaterThan(0)
    }
    expect(tris).toBeGreaterThan(15_000)
    expect(tris).toBeLessThan(120_000)
  })

  it('does not nest one control inside another', () => {
    for (const obj of Object.values(model.controls)) {
      let p = obj.parent
      while (p) {
        expect(Object.values(model.controls).includes(p), `${obj.name} inside ${p.name}`).toBe(false)
        p = p.parent
      }
    }
  })

  it('rests on y = 0, centred, at the real size of this mouse', () => {
    const box = new THREE.Box3().setFromObject(model.object)
    const size = box.getSize(new THREE.Vector3())
    expect(box.min.y).toBeCloseTo(0, 3)
    expect(size.z * 100).toBeCloseTo(LENGTH, 0)
    expect(size.x * 100).toBeCloseTo(WIDTH, 0)
    expect(size.y * 100).toBeGreaterThan(HEIGHT - 0.2)
    expect(size.y * 100).toBeLessThan(HEIGHT + 0.6)
    expect(Math.abs(box.min.x + box.max.x)).toBeLessThan(0.01)
    expect(Math.abs(box.min.z + box.max.z)).toBeLessThan(0.01)
  })

  it('is a right-handed mouse with its buttons and wheel at the front (-Z)', () => {
    // main buttons either side of the wheel, all ahead of the palm
    expect(pos('left-button').x).toBeLessThan(pos('wheel').x)
    expect(pos('wheel').x).toBeLessThan(pos('right-button').x)
    for (const id of ['left-button', 'right-button', 'wheel']) expect(pos(id).z).toBeLessThan(-0.25)
    expect(pos('movement').z).toBeGreaterThan(0)
    // the wheel stands above the buttons beside it; the palm hump is the highest anchor
    expect(pos('wheel').y).toBeGreaterThan(pos('right-button').y)
    expect(pos('movement').y).toBeGreaterThan(0.44)
    // thumb side on the user's left: forward ahead of and below back, both under the hump's lip
    for (const id of ['forward-button', 'back-button']) {
      expect(pos(id).x).toBeLessThan(-0.18)
      expect(pos(id).y).toBeGreaterThan(0.18)
      expect(pos(id).y).toBeLessThan(0.36)
    }
    expect(pos('forward-button').z).toBeLessThan(pos('back-button').z)
    expect(pos('forward-button').y).toBeLessThan(pos('back-button').y)
  })

  it('draws the parts the game cannot bind as part of the body', () => {
    for (const name of ['thumb-wheel-front', 'thumb-wheel-rear', 'battery-led', 'mode-shift-cap', 'gesture-mark', 'usb-c-port']) {
      const o = model.object.getObjectByName(name)
      expect(o, name).toBeTruthy()
      let p = o!.parent
      while (p && p !== model.controls.movement) p = p.parent
      expect(p, `${name} under movement`).toBe(model.controls.movement)
    }
    // the thumb wheel sits on the thumb side, above the back / forward pair
    const tw = model.object.getObjectByName('thumb-wheel-front')!.getWorldPosition(new THREE.Vector3())
    expect(tw.x).toBeLessThan(-0.1)
    expect(tw.y).toBeGreaterThan(pos('back-button').y)
  })

  it('puts each control where a ray from outside reaches it first', () => {
    const ray = new THREE.Raycaster()
    model.object.updateMatrixWorld(true)
    const owner = (o: THREE.Object3D | null) => {
      for (let n = o; n; n = n.parent) for (const [id, c] of Object.entries(model.controls)) if (c === n) return id
      return null
    }
    const from: Record<string, THREE.Vector3> = {
      'left-button': new THREE.Vector3(0, 1, 0),
      'right-button': new THREE.Vector3(0, 1, 0),
      wheel: new THREE.Vector3(0, 1, 0),
      movement: new THREE.Vector3(0, 1, 0),
      'forward-button': new THREE.Vector3(-1, 0.15, 0),
      'back-button': new THREE.Vector3(-1, 0.15, 0),
    }
    for (const [id, dir] of Object.entries(from)) {
      const p = pos(id)
      ray.set(p.clone().addScaledVector(dir.normalize(), 2), dir.clone().negate())
      const hit = ray.intersectObject(model.object, true)[0]
      expect(owner(hit?.object ?? null), id).toBe(id)
    }
  })

  it('disposes without throwing', () => {
    expect(() => model.dispose()).not.toThrow()
  })
})
