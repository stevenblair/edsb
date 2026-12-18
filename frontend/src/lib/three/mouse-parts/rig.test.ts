import * as THREE from 'three'
import { beforeAll, describe, expect, it } from 'vitest'
import type { DeviceInputState, DeviceModel } from '../types'
import { buildMouseModel } from '../mouse'
import { SIGN, TRAVEL } from './rig'

const st = (keys: string[] = [], axes: Record<string, number> = {}): DeviceInputState => ({ keys: new Set(keys), axes })

function settle(m: DeviceModel) {
  let n = 0
  while (m.update!(1 / 60)) if (++n > 600) throw new Error('never settled')
  m.object.updateMatrixWorld(true)
  return n
}
const wp = (o: THREE.Object3D) => o.getWorldPosition(new THREE.Vector3())

function snapshot(m: DeviceModel) {
  m.object.updateMatrixWorld(true)
  return Object.fromEntries(Object.entries(m.controls).map(([id, o]) => [id, wp(o)]))
}

/** Follows the foremost vertex of a control's meshes (the fingertip end of a button plate). */
function frontTip(o: THREE.Object3D): () => THREE.Vector3 {
  o.updateWorldMatrix(true, true)
  let at: { mesh: THREE.Mesh; i: number } | null = null
  let z = Infinity
  const v = new THREE.Vector3()
  o.traverse((c) => {
    const mesh = c as THREE.Mesh
    if (!mesh.isMesh || mesh.name === 'logo') return
    const p = mesh.geometry.getAttribute('position')
    for (let i = 0; i < p.count; i++)
      if (v.fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld).z < z) {
        z = v.z
        at = { mesh, i }
      }
  })
  const { mesh, i } = at!
  return () => {
    o.updateWorldMatrix(true, true)
    return new THREE.Vector3().fromBufferAttribute(mesh.geometry.getAttribute('position'), i).applyMatrix4(mesh.matrixWorld)
  }
}

describe('mouse rig', () => {
  let m: DeviceModel
  let rest: Record<string, THREE.Vector3>
  beforeAll(() => {
    m = buildMouseModel()
    rest = snapshot(m)
  })
  const reset = () => {
    m.setInput!(null)
    settle(m)
  }
  const spin = () => m.object.getObjectByName('wheel-spin')!

  it('is still at rest', () => {
    expect(m.update!(1 / 60)).toBe(false)
    m.setInput!(st())
    expect(m.update!(1 / 60)).toBe(false)
  })

  it('dips a main button at its fingertip end, hinged at the rear', () => {
    for (const [id, k, other] of [
      ['left-button', 'Mouse_1', 'right-button'],
      ['right-button', 'Mouse_2', 'left-button'],
    ] as const) {
      const tipOf = frontTip(m.controls[id])
      const tip0 = tipOf()
      m.setInput!(st([k]))
      expect(m.update!(1 / 60)).toBe(true)
      settle(m)
      const tip = tipOf()
      // 1 mm at the tip (0.01 units), less at the anchor half way back, nothing sideways
      expect(tip0.y - tip.y).toBeGreaterThan(0.009)
      expect(tip0.y - tip.y).toBeLessThan(0.011)
      const d = wp(m.controls[id]).sub(rest[id])
      expect(d.y).toBeLessThan(-0.003)
      expect(d.y).toBeGreaterThan(tip.y - tip0.y)
      expect(Math.abs(d.x)).toBeLessThan(1e-9)
      // the other button and the body stay put
      expect(wp(m.controls[other]).distanceTo(rest[other])).toBeLessThan(1e-9)
      expect(wp(m.controls.movement).distanceTo(rest.movement)).toBeLessThan(1e-9)
      reset()
      expect(tipOf().distanceTo(tip0)).toBeLessThan(1e-6)
    }
  })

  it('presses the wheel down a millimetre on Mouse_3', () => {
    m.setInput!(st(['Mouse_3']))
    settle(m)
    const d = wp(m.controls.wheel).sub(rest.wheel)
    expect(d.y).toBeCloseTo(-TRAVEL.wheelPress / 100, 5)
    expect(Math.hypot(d.x, d.z)).toBeLessThan(1e-9)
    reset()
  })

  it('pushes the side buttons in along their own normal', () => {
    for (const [id, k] of [
      ['back-button', 'Mouse_4'],
      ['forward-button', 'Mouse_5'],
    ] as const) {
      const o = m.controls[id]
      m.object.updateMatrixWorld(true)
      const n = new THREE.Vector3(0, 1, 0).transformDirection(o.matrixWorld)
      // the normal points out of the thumb side: to the user's left
      expect(n.x).toBeLessThan(-0.8)
      m.setInput!(st([k]))
      settle(m)
      const d = wp(o).sub(rest[id])
      expect(d.dot(n)).toBeCloseTo(-TRAVEL.sideButton / 100, 5)
      expect(d.length()).toBeCloseTo(TRAVEL.sideButton / 100, 5)
      reset()
    }
  })

  it('turns the wheel for as long as it is rolled, top running forwards for +Z', () => {
    m.setInput!(st([], { Mouse_ZAxis: 1 }))
    for (let i = 0; i < 30; i++) expect(m.update!(1 / 60)).toBe(true)
    // up to speed: a short step now carries the point on top of the wheel towards the front (-z)
    m.object.updateMatrixWorld(true)
    const a0 = spin().rotation.x
    const top = wp(spin()).add(new THREE.Vector3(0, 0.12, 0))
    const marker = spin().worldToLocal(top.clone())
    m.update!(1 / 60)
    m.object.updateMatrixWorld(true)
    const moved = marker.applyMatrix4(spin().matrixWorld).z - top.z
    expect(moved * SIGN.wheel).toBeLessThan(-1e-4)
    expect(Math.abs(spin().rotation.x - a0)).toBeCloseTo(TRAVEL.wheelSpeed / 60, 3)
    // it never settles while rolled, and its anchor stays on top of the wheel
    for (let i = 0; i < 200; i++) expect(m.update!(1 / 60)).toBe(true)
    expect(wp(m.controls.wheel).distanceTo(rest.wheel)).toBeLessThan(1e-9)

    // the other way
    m.setInput!(st([], { Mouse_ZAxis: -1 }))
    for (let i = 0; i < 60; i++) m.update!(1 / 60)
    const b0 = spin().rotation.x
    m.update!(1 / 60)
    const step = spin().rotation.x - b0
    expect(Math.sign(Math.atan2(Math.sin(step), Math.cos(step)))).toBe(SIGN.wheel)

    // half speed for half deflection
    m.setInput!(st([], { Mouse_ZAxis: 0.5 }))
    for (let i = 0; i < 60; i++) m.update!(1 / 60)
    const c0 = spin().rotation.x
    m.update!(1 / 60)
    const half = spin().rotation.x - c0
    expect(Math.abs(Math.atan2(Math.sin(half), Math.cos(half)))).toBeCloseTo(TRAVEL.wheelSpeed / 120, 3)

    // released: it coasts to a stop where it is and the model comes to rest
    m.setInput!(st())
    expect(settle(m)).toBeLessThan(120)
    const stopped = spin().rotation.x
    expect(m.update!(1 / 60)).toBe(false)
    expect(spin().rotation.x).toBe(stopped)
    reset()
  })

  it('slides the whole mouse: +X to the right, +Y towards the user, easing back', () => {
    const ids = Object.keys(rest)
    m.setInput!(st([], { Mouse_XAxis: 1 }))
    expect(m.update!(1 / 60)).toBe(true)
    settle(m)
    for (const id of ids) {
      const d = wp(m.controls[id]).sub(rest[id])
      // 12 mm, give or take the slight lean
      expect(d.x * SIGN.moveX, id).toBeGreaterThan(0.11)
      expect(d.x * SIGN.moveX, id).toBeLessThan(0.135)
      expect(Math.abs(d.z), id).toBeLessThan(0.002)
      expect(Math.abs(d.y), id).toBeLessThan(0.02)
    }
    m.setInput!(st([], { Mouse_YAxis: 1 }))
    settle(m)
    for (const id of ids) {
      const d = wp(m.controls[id]).sub(rest[id])
      expect(d.z * SIGN.moveY, id).toBeGreaterThan(0.11)
      expect(d.z * SIGN.moveY, id).toBeLessThan(0.135)
      expect(Math.abs(d.x), id).toBeLessThan(0.002)
    }
    // half deflection goes half as far, the other way
    m.setInput!(st([], { Mouse_XAxis: -0.5, Mouse_YAxis: -0.5 }))
    settle(m)
    const d = wp(m.controls.movement).sub(rest.movement)
    for (const along of [d.x * SIGN.moveX, d.z * SIGN.moveY]) {
      expect(along).toBeLessThan(-0.055)
      expect(along).toBeGreaterThan(-0.07)
    }
    // nothing is pushed into the desk
    expect(new THREE.Box3().setFromObject(m.object).min.y).toBeGreaterThan(-1e-4)
    m.setInput!(st())
    settle(m)
    for (const id of ids) expect(wp(m.controls[id]).distanceTo(rest[id]), id).toBeLessThan(1e-6)
  })

  it('returns everything to rest on null, without NaN', () => {
    const all = ['Mouse_1', 'Mouse_2', 'Mouse_3', 'Mouse_4', 'Mouse_5', 'Key_A', 'Joy_1']
    m.setInput!(st(all, { Mouse_XAxis: 0.7, Mouse_YAxis: -3, Mouse_ZAxis: NaN, Joy_XAxis: 1 }))
    settle(m)
    m.object.traverse((o) => {
      for (const v of [o.position.x, o.position.y, o.position.z, o.quaternion.w]) expect(Number.isFinite(v)).toBe(true)
    })
    // out-of-range axes are clamped: no further than full travel
    expect(wp(m.controls.movement).z - rest.movement.z).toBeGreaterThan(-0.135)
    m.setInput!(null)
    settle(m)
    expect(m.update!(1 / 60)).toBe(false)
    const now = snapshot(m)
    for (const id of Object.keys(rest)) expect(now[id].distanceTo(rest[id])).toBeLessThan(1e-6)
  })
})
