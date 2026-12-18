import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import type { DeviceDef } from '../devices/types'
import { PH_SINK, PH_TILT, buildPlaceholderModel, placeholderTarget } from './placeholder'
import { angleDelta, lerpPose } from './viewer/camera'

const def: DeviceDef = {
  id: 'TEST',
  name: 'Test device',
  short: 'Test',
  role: 'throttle',
  vendor: 'x',
  buttonMapNames: {},
  controls: (['button', 'hat', 'ministick', 'trigger', 'axis', 'encoder', 'switch', 'lever'] as const).flatMap((kind, i) => [
    { id: `${kind}-a`, name: `${kind} A`, kind, part: i % 2 ? 'left handle' : 'base', inputs: [] },
    { id: `${kind}-b`, name: `${kind} B`, kind, part: 'right handle', inputs: [] },
  ]),
}

describe('buildPlaceholderModel', () => {
  it('registers one object per control, each with its own materials, standing on y = 0', () => {
    const m = buildPlaceholderModel(def)
    expect(Object.keys(m.controls).sort()).toEqual(def.controls.map((c) => c.id).sort())
    const seen = new Set<THREE.Material>()
    for (const obj of Object.values(m.controls)) {
      expect(obj.parent).not.toBeNull()
      obj.traverse((o) => {
        const mesh = o as THREE.Mesh
        if (!mesh.isMesh) return
        const mat = mesh.material as THREE.Material
        expect(seen.has(mat)).toBe(false)
        seen.add(mat)
      })
    }
    m.object.updateMatrixWorld(true)
    const box = new THREE.Box3().setFromObject(m.object)
    expect(box.min.y).toBeCloseTo(0, 3)
    expect(Math.abs((box.min.x + box.max.x) / 2)).toBeLessThan(0.05)
    m.dispose()
  })
})

describe('placeholder motion', () => {
  const mdef: DeviceDef = {
    ...def,
    controls: [
      { id: 'b', name: 'B', kind: 'button', part: 'base', inputs: [{ key: 'Joy_1', label: 'Press', type: 'digital' }] },
      { id: 'lev', name: 'Lever', kind: 'lever', part: 'base', inputs: [{ key: 'Joy_RXAxis', label: 'Lever', type: 'analog' }] },
      {
        id: 'sw',
        name: 'Switch',
        kind: 'switch',
        part: 'base',
        inputs: [
          { key: 'Joy_2', label: 'Up', type: 'digital', glyph: '↑' },
          { key: 'Joy_3', label: 'Centre', type: 'digital', glyph: '·' },
        ],
      },
    ],
  }
  const settle = (m: ReturnType<typeof buildPlaceholderModel>) => {
    let n = 0
    while (m.update!(0.05) && n < 500) n++
    return n
  }

  it('sinks a pressed button, tilts an analogue control and a switch, then settles', () => {
    const m = buildPlaceholderModel(mdef)
    const b = m.controls.b
    const lev = m.controls.lev
    const sw = m.controls.sw
    const b0 = b.position.clone()
    const l0 = lev.quaternion.clone()
    const s0 = sw.quaternion.clone()
    expect(m.update!(0.016)).toBe(false) // nothing to do at rest
    m.setInput!({ keys: new Set(['Joy_1', 'Joy_2']), axes: { Joy_RXAxis: 1 } })
    expect(m.update!(0.016)).toBe(true)
    const steps = settle(m)
    expect(steps).toBeLessThan(100)
    expect(b.position.distanceTo(b0)).toBeCloseTo(PH_SINK, 4)
    expect(lev.quaternion.angleTo(l0)).toBeCloseTo(PH_TILT, 3)
    expect(sw.quaternion.angleTo(s0)).toBeGreaterThan(0.2)
    // Same state again: nothing moves.
    m.setInput!({ keys: new Set(['Joy_1', 'Joy_2']), axes: { Joy_RXAxis: 1 } })
    expect(m.update!(0.016)).toBe(false)
    // A centre position is not a movement.
    m.setInput!({ keys: new Set(['Joy_3']), axes: {} })
    settle(m)
    expect(sw.quaternion.angleTo(s0)).toBeCloseTo(0, 5)
    m.setInput!(null)
    settle(m)
    expect(b.position.distanceTo(b0)).toBeCloseTo(0, 6)
    expect(lev.quaternion.angleTo(l0)).toBeCloseTo(0, 5)
    m.dispose()
  })

  it('ignores detent-zone buttons of analogue controls', () => {
    const c = { id: 'k', name: 'Knob', kind: 'axis' as const, part: 'base', inputs: [
      { key: 'Joy_RZAxis', label: 'Knob', type: 'analog' as const },
      { key: 'Joy_60', label: 'Zone 1', type: 'digital' as const, glyph: '1' },
    ] }
    expect(placeholderTarget(c, { keys: new Set(['Joy_60']), axes: {} })).toEqual([0, 0, 0])
    expect(placeholderTarget(c, null)).toEqual([0, 0, 0])
  })
})

describe('camera helpers', () => {
  it('interpolates azimuth along the shortest arc', () => {
    expect(angleDelta(3, -3)).toBeCloseTo(2 * Math.PI - 6)
    const a = { target: new THREE.Vector3(), az: Math.PI - 0.1, el: 0, dist: 2 }
    const b = { target: new THREE.Vector3(2, 0, 0), az: -Math.PI + 0.1, el: 1, dist: 8 }
    const out = lerpPose(a, b, 0.5, { target: new THREE.Vector3(), az: 0, el: 0, dist: 1 })
    expect(Math.abs(out.az)).toBeCloseTo(Math.PI)
    expect(out.dist).toBeCloseTo(4)
    expect(out.target.x).toBeCloseTo(1)
  })
})
