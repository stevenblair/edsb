import * as THREE from 'three'
import { beforeAll, describe, expect, it } from 'vitest'
import { deviceById } from '../devices'
import type { buildStickModel as Build } from './stick'
import type { getModelsFor as GetModels } from './models'

// The model draws its textures on canvases; node has none, so give it inert stand-ins (as rig.test.ts).
let buildStickModel: typeof Build
let getModelsFor: typeof GetModels
beforeAll(async () => {
  const ctx = new Proxy({}, { get: () => () => undefined })
  const g = globalThis as Record<string, unknown>
  if (!g.document) g.document = { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) }
  if (!g.ImageData) g.ImageData = class { constructor(public data: unknown, public width: number, public height: number) {} }
  buildStickModel = (await import('./stick')).buildStickModel
  getModelsFor = (await import('./models')).getModelsFor
})

type Model = ReturnType<typeof buildStickModel>
const settle = (m: Model, axes: Record<string, number> = {}) => {
  m.setInput!({ keys: new Set(), axes })
  for (let i = 0; i < 600 && m.update?.(1 / 60); i++);
  m.object.updateMatrixWorld(true)
}
const at = (o: THREE.Object3D) => o.getWorldPosition(new THREE.Vector3()).multiplyScalar(100)
const pointing = (o: THREE.Object3D, v: THREE.Vector3) => v.clone().applyQuaternion(o.getWorldQuaternion(new THREE.Quaternion()))
const box = (o: THREE.Object3D) => {
  const b = new THREE.Box3().setFromObject(o)
  return new THREE.Box3(b.min.multiplyScalar(100), b.max.multiplyScalar(100))
}
const HANDS = [['left', true, -1], ['right', false, 1]] as const

describe('the Omni Throttle model', () => {
  it.each(HANDS)('%s hand: the grip stands outboard and lies back across the base', (_n, leftHand, out) => {
    const m = buildStickModel({ leftHand, omni: true })
    settle(m)
    const seat = m.object.getObjectByName('omni-seat')!
    // The seat is outboard of the shaft, level with it front to back.
    expect(at(seat).x * out).toBeCloseTo(70, 0)
    expect(at(seat).z).toBeCloseTo(0, 6)
    // The grip points inboard and up, about 51 degrees over.
    const axis = pointing(seat, new THREE.Vector3(0, 1, 0))
    expect(axis.x * out).toBeLessThan(-0.7)
    expect(axis.y).toBeGreaterThan(0.55)
    // So the head ends up on the far side of the shaft, its faceplate still towards the pilot.
    expect(at(m.controls['button-a2']).x * out).toBeLessThan(-30)
    expect(pointing(m.controls['button-a2'], new THREE.Vector3(0, 1, 0)).z).toBeGreaterThan(0.9)
  })

  // Where the photos put them, taken from the shaft's axis and the underside of the adapter's collar.
  it('has the faceplate controls where the photos show them', () => {
    const m = buildStickModel({ leftHand: true, omni: true })
    settle(m)
    const collar = box(m.object.getObjectByName('omni-collar')!).min.y
    const photo: Record<string, [number, number, number]> = {
      'hat-a3': [46, 122, -20],
      'hat-a1': [72, 121, -19],
      'button-a2': [57, 100, -17],
      'hat-a4': [53, 148, -30],
    }
    for (const [id, [x, y, z]] of Object.entries(photo)) {
      const d = at(m.controls[id]).sub(new THREE.Vector3(x, collar + y, z)).length()
      expect(d, id).toBeLessThan(16)
    }
  })

  it('has every control of its device, and leaves the upright stick as it was', () => {
    const m = buildStickModel({ omni: true })
    for (const c of deviceById('231D3200')!.controls) expect(m.controls[c.id], c.id).toBeTruthy()
    const stick = buildStickModel()
    settle(stick)
    expect(stick.object.getObjectByName('omni-adapter')).toBeUndefined()
    expect(stick.object.getObjectByName('clamp')).toBeTruthy()
    expect(at(stick.controls['hat-a3']).x).toBeCloseTo(-10.3, 1)
    expect(at(stick.controls['hat-a3']).y).toBeCloseTo(239.8, 1)
  })

  it.each(HANDS)('%s hand: X and Y tip the adapter and grip as one', (_n, leftHand) => {
    const m = buildStickModel({ leftHand, omni: true })
    settle(m)
    const seat = m.object.getObjectByName('omni-seat')!
    const arm = m.object.getObjectByName('omni-arm')!
    const between = () => at(arm).distanceTo(at(seat))
    const [head0, d0] = [at(m.controls['button-a2']), between()]
    settle(m, { Joy_XAxis: 1 })
    expect(at(m.controls['button-a2']).x).toBeGreaterThan(head0.x + 20)
    expect(between()).toBeCloseTo(d0, 6)
    settle(m, { Joy_YAxis: 1 })
    expect(at(m.controls['button-a2']).z).toBeGreaterThan(head0.z + 20)
  })

  it('twists the grip on its seat, the same way as the stick, with the adapter still', () => {
    const m = buildStickModel({ leftHand: true, omni: true })
    settle(m)
    const seat = m.object.getObjectByName('omni-seat')!
    const arm = m.object.getObjectByName('omni-arm')!
    const [arm0, head0] = [box(arm), at(m.controls['button-a2'])]
    const inSeat = (o: THREE.Object3D) => seat.worldToLocal(o.getWorldPosition(new THREE.Vector3()))
    const local0 = inSeat(m.controls['button-a2'])
    settle(m, { Joy_RZAxis: 1 })
    const local1 = inSeat(m.controls['button-a2'])
    expect(at(m.controls['button-a2']).distanceTo(head0)).toBeGreaterThan(3)
    expect(box(arm).min.distanceTo(arm0.min)).toBeCloseTo(0, 6)
    // About the grip's own axis: no nearer to it and no higher along it.
    expect(local1.y).toBeCloseTo(local0.y, 6)
    expect(Math.hypot(local1.x, local1.z)).toBeCloseTo(Math.hypot(local0.x, local0.z), 6)
    const turn = (a: THREE.Vector3, b: THREE.Vector3) => Math.sign(b.x * a.z - b.z * a.x)
    const s = buildStickModel({ leftHand: true })
    settle(s)
    const u0 = at(s.controls['button-a2'])
    settle(s, { Joy_RZAxis: 1 })
    expect(turn(local0, local1)).toBe(turn(u0, at(s.controls['button-a2'])))
  })

  it.each(HANDS)('%s hand: the arm clears the base at full tilt', (_n, leftHand) => {
    const m = buildStickModel({ leftHand, omni: true })
    const arm = m.object.getObjectByName('omni-arm') as THREE.Mesh
    const p = arm.geometry.getAttribute('position')
    const v = new THREE.Vector3()
    for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]]) {
      settle(m, { Joy_XAxis: x, Joy_YAxis: y })
      let low = Infinity
      for (let i = 0; i < p.count; i++) low = Math.min(low, v.fromBufferAttribute(p, i).applyMatrix4(arm.matrixWorld).y * 100)
      expect(low, `${x},${y}`).toBeGreaterThan(74) // the base's top deck is at 72
    }
  })

  it('is what the app builds for an Omni Throttle, and only for one', () => {
    const ids = ['231D3201', '231D3200', '231D0200', '231D0201']
    const models = getModelsFor(ids.map((id) => deviceById(id)!))
    expect(models.map((m) => m.model.object.name)).toEqual([
      'vkb-gladiator-nxt-evo-omni-left',
      'vkb-gladiator-nxt-evo-omni',
      'vkb-gladiator-nxt-evo',
      'vkb-gladiator-nxt-evo-left',
    ])
  })
})
