import * as THREE from 'three'
import { beforeAll, describe, expect, it } from 'vitest'
import { deviceById } from '../devices'
import { STECS_DEVICES, STECS_VARIANTS } from '../devices/vkb-stecs'
import type { getModelsFor as GetModels } from './models'
import type { DeviceInputState, DeviceModel } from './types'

// The model draws its textures on canvases; node has none, so give it inert stand-ins (as rig.test.ts).
let getModelsFor: typeof GetModels
beforeAll(async () => {
  const ctx = new Proxy({}, { get: () => () => undefined })
  const g = globalThis as Record<string, unknown>
  if (!g.document) g.document = { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) }
  if (!g.ImageData) g.ImageData = class { constructor(public data: unknown, public width: number, public height: number) {} }
  getModelsFor = (await import('./models')).getModelsFor
})

const model = (id: string): DeviceModel => getModelsFor([deviceById(id)!])[0].model
const pose = (m: DeviceModel, s: Partial<Record<'keys', string[]>> & { axes?: Record<string, number> } | null) => {
  const state: DeviceInputState | null = s && { keys: new Set(s.keys ?? []), axes: s.axes ?? {} }
  m.setInput!(state)
  let n = 0
  while (m.update!(1 / 60)) if (++n > 600) throw new Error('never settles')
  m.object.updateMatrixWorld(true)
}
/** Millimetres. */
const at = (o: THREE.Object3D) => o.getWorldPosition(new THREE.Vector3()).multiplyScalar(100)
/** Where a point 10 mm out along the control's moving part is. */
const tip = (m: DeviceModel, id: string) => m.controls[id].getObjectByName('cap')!.localToWorld(new THREE.Vector3(0, 10, 0)).multiplyScalar(100)
const moved = (m: DeviceModel, id: string, s: Parameters<typeof pose>[1]) => {
  pose(m, null)
  const a = tip(m, id)
  pose(m, s)
  const d = tip(m, id).sub(a)
  pose(m, null)
  return d
}
const size = (m: DeviceModel) => {
  const b = new THREE.Box3().setFromObject(m.object)
  return { min: b.min.multiplyScalar(100), max: b.max.multiplyScalar(100) }
}

describe('the STECS models', () => {
  it.each(STECS_DEVICES.map((d) => [d.name, d.id]))('%s: has all its controls and stands as the contract says', (_n, id) => {
    const m = model(id)
    pose(m, null)
    for (const c of deviceById(id)!.controls) expect(m.controls[c.id], c.id).toBeTruthy()
    const { min, max } = size(m)
    expect(min.y).toBeGreaterThan(-0.01)
    expect(min.y).toBeLessThan(2)
    expect(min.z + max.z).toBeCloseTo(0, 3)
    expect(Math.abs(min.x + max.x)).toBeLessThan(12)
    // One material for each mesh, so that a highlight stays on its control; and no broken geometry.
    const mats = new Set<unknown>()
    let meshes = 0
    m.object.traverse((o) => {
      const mesh = o as THREE.Mesh
      if (!mesh.isMesh) return
      meshes++
      mats.add(mesh.material)
      expect([...mesh.geometry.attributes.position.array].every(Number.isFinite), mesh.name).toBe(true)
    })
    expect(mats.size).toBe(meshes)
  })

  // VKB's dimension sheets: 146 wide; 155.4, 216, and 305 long; 194 or 195 high.
  it.each([['231D0136', 155.4], ['231D0137', 216], ['231D0138', 305]])('%s: is as long and high as the dimension sheet', (id, length) => {
    const m = model(id)
    pose(m, null)
    const plate = new Float64Array([Infinity, -Infinity, Infinity, -Infinity])
    m.object.traverse((o) => {
      const mesh = o as THREE.Mesh
      if (!mesh.isMesh) return
      const b = new THREE.Box3().setFromObject(mesh)
      if (b.max.y * 100 > 5.1 || (b.max.x - b.min.x) * 100 < 140) return
      plate.set([b.min.x * 100, b.max.x * 100, b.min.z * 100, b.max.z * 100])
    })
    expect(plate[1] - plate[0]).toBeCloseTo(146, 1)
    expect(plate[3] - plate[2]).toBeCloseTo(length, 1)
    expect(Math.abs(size(m).max.y - 194.5)).toBeLessThan(5)
  })

  it('put the controls on the right side for the hand', () => {
    for (const [id, v] of Object.entries(STECS_VARIANTS)) {
      const m = model(id)
      pose(m, null)
      const inboard = v.hand === 'left' ? 1 : -1
      expect(at(m.controls.mode).x * inboard, id).toBeGreaterThan(40)
      const thumb = v.grip === 'space' ? 'hat1' : 'ots'
      expect(at(m.controls[thumb]).x * inboard, id).toBeGreaterThan(35)
      // The add-on panels are the same for both hands.
      if (m.controls['atem-armed']) expect(at(m.controls['atem-armed']).x, id).toBeLessThan(at(m.controls['atem-safe']).x)
      if (m.controls['stem-tgl']) expect(at(m.controls['stem-tgl']).x, id).toBeLessThan(at(m.controls['stem-b1']).x)
    }
  })

  it('move the levers aft at +1, each on its own axis', () => {
    const space = model('231D0136')
    const z = (m: DeviceModel, id: string, axes: Record<string, number>) => (pose(m, { axes }), at(m.controls[id]).z)
    expect(z(space, 'lever', { Joy_ZAxis: 1 }) - z(space, 'lever', { Joy_ZAxis: -1 })).toBeGreaterThan(40)
    const modern = model('231D012D')
    const rest = z(modern, 'lever-r', {})
    expect(z(modern, 'lever-r', { Joy_XAxis: 1 })).toBeCloseTo(rest, 3)
    expect(z(modern, 'lever-l', { Joy_XAxis: 1 }) - rest).toBeGreaterThan(20)
    // The hats ride along on the lever.
    expect(z(modern, 'ots', { Joy_YAxis: 1 }) - z(modern, 'ots', {})).toBeGreaterThan(40)
    pose(modern, null)
  })

  it('tilt the grip and the hats the way the hand does, on either hand', () => {
    for (const id of ['231D0136', '231D013A']) {
      const m = model(id)
      pose(m, { axes: { Joy_XAxis: 1 } })
      const right = at(m.controls['pointer-hat']).x
      pose(m, { axes: { Joy_XAxis: -1 } })
      expect(right - at(m.controls['pointer-hat']).x, id).toBeGreaterThan(10)
      // 21 is HAT1 forward on both; 23 is up; 18 leans the pointer hat outboard.
      expect(moved(m, 'hat1', { keys: ['Joy_21'] }).z, id).toBeLessThan(-1)
      expect(moved(m, 'hat1', { keys: ['Joy_23'] }).y, id).toBeGreaterThan(1)
      expect(moved(m, 'pointer-hat', { keys: ['Joy_18'] }).x * (id === '231D0136' ? -1 : 1), id).toBeGreaterThan(1)
    }
  })

  it('turn a knob one step a click, and forget it at rest', () => {
    const m = model('231D0138')
    const knob = m.controls['stem-en1'].getObjectByName('cap')!
    pose(m, null)
    for (let i = 0; i < 3; i++) {
      pose(m, { keys: ['Joy_47'] })
      pose(m, {})
    }
    expect(knob.rotation.y).toBeCloseTo((-3 * 18 * Math.PI) / 180, 3) // clockwise from above
    pose(m, null)
    expect(knob.rotation.y).toBeCloseTo(0, 3)
  })
})
