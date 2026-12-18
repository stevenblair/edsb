import * as THREE from 'three'
import { beforeAll, describe, expect, it } from 'vitest'
import type { buildStickModel as Build } from './stick'

// The model draws its textures on canvases; node has none, so give it inert stand-ins (as rig.test.ts).
let buildStickModel: typeof Build
beforeAll(async () => {
  const ctx = new Proxy({}, { get: () => () => undefined })
  const g = globalThis as Record<string, unknown>
  if (!g.document) g.document = { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) }
  if (!g.ImageData) g.ImageData = class { constructor(public data: unknown, public width: number, public height: number) {} }
  buildStickModel = (await import('./stick')).buildStickModel
})

const x = (o: THREE.Object3D) => {
  o.updateWorldMatrix(true, false)
  return o.getWorldPosition(new THREE.Vector3()).x
}
const settle = (m: ReturnType<typeof buildStickModel>) => {
  for (let i = 0; i < 600 && m.update?.(1 / 60); i++);
  m.object.updateMatrixWorld(true)
}
/** Where a control's meshes sit across, on average (world x). */
const meshX = (o: THREE.Object3D) => {
  const box = new THREE.Box3().setFromObject(o)
  return (box.min.x + box.max.x) / 2
}

describe('left-hand stick model', () => {
  it('mirrors the grip only: the thumb-side hat moves across, the base stays', () => {
    const r = buildStickModel()
    const l = buildStickModel({ leftHand: true })
    expect(Math.sign(x(l.controls['hat-c1']))).toBe(-Math.sign(x(r.controls['hat-c1'])))
    expect(x(l.controls['button-f2'])).toBeCloseTo(x(r.controls['button-f2']), 6)
    expect(x(l.controls['button-f3'])).toBeCloseTo(x(r.controls['button-f3']), 6)
  })

  it('tilts the grip right for +X and a hat to the right for its Right key', () => {
    const l = buildStickModel({ leftHand: true })
    settle(l)
    const head0 = meshX(l.controls['button-b1'])
    l.setInput!({ keys: new Set(), axes: { Joy_XAxis: 1 } })
    settle(l)
    expect(meshX(l.controls['button-b1'])).toBeGreaterThan(head0)

    for (const [leftHand, hat, rightKey] of [[false, 'hat-a4', 'Joy_12'], [true, 'hat-a4', 'Joy_12']] as const) {
      const m = buildStickModel({ leftHand })
      settle(m)
      const c0 = meshX(m.controls[hat])
      m.setInput!({ keys: new Set([rightKey]), axes: {} })
      settle(m)
      // Same direction for both hands.
      expect(meshX(m.controls[hat]) - c0, `${leftHand ? 'left' : 'right'} hand`).toBeGreaterThan(0)
    }
  })
})
