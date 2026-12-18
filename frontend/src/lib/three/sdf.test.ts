import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { ellipsoid, gridded2, meshSdf, mirrorX, polygon2, roundBox, roundCone, smin, smoothLoop, surfaceY, union } from './sdf'

describe('distance fields', () => {
  it('are negative inside, zero on the surface, positive outside', () => {
    const e = ellipsoid([0, 0, 0], [10, 5, 3])
    expect(e(0, 0, 0)).toBeLessThan(0)
    expect(Math.abs(e(10, 0, 0))).toBeLessThan(1e-6)
    expect(Math.abs(e(0, 5, 0))).toBeLessThan(1e-6)
    expect(e(0, 0, 4)).toBeGreaterThan(0)
    const c = roundCone([0, 0, 0], [0, 0, 20], 5, 2)
    expect(Math.abs(c(5, 0, 0))).toBeLessThan(1e-6)
    expect(Math.abs(c(0, 0, 22))).toBeLessThan(1e-6)
    expect(c(0, 0, 10)).toBeLessThan(0)
    const b = roundBox([0, 0, 0], [10, 4, 6], 2)
    expect(Math.abs(b(10, 0, 0))).toBeLessThan(1e-6)
    expect(b(0, 0, 0)).toBeCloseTo(-4)
  })

  it('blend: a smooth union reaches past both parts where they meet', () => {
    expect(smin(1, 1, 0.5)).toBeLessThan(1)
    expect(smin(-3, 4, 1)).toBeCloseTo(-3)
    const twin = union(4, ellipsoid([-6, 0, 0], [5, 5, 5]), mirrorX(ellipsoid([-6, 0, 0], [5, 5, 5])))
    expect(twin(0, 0, 0)).toBeLessThan(ellipsoid([-6, 0, 0], [5, 5, 5])(0, 0, 0))
  })

  it('finds the surface under a point, for seating parts on a shell', () => {
    const e = ellipsoid([0, 0, 0], [20, 8, 12])
    expect(surfaceY(e, 0, 0, 30)).toBeCloseTo(8, 2)
    expect(surfaceY(e, 30, 0, 30)).toBeNull()
  })
})

describe('top-view outlines', () => {
  const square: [number, number][] = [
    [-10, -10],
    [10, -10],
    [10, 10],
    [-10, 10],
  ]

  it('measure the distance to a closed outline, negative inside, either way round', () => {
    for (const pts of [square, [...square].reverse()]) {
      const d = polygon2(pts)
      expect(d(0, 0)).toBeCloseTo(-10)
      expect(d(13, 0)).toBeCloseTo(3)
      expect(d(13, 14)).toBeCloseTo(5)
      expect(d(-10, 3)).toBeCloseTo(0)
    }
  })

  it('smooth a loop through its points, and read a gridded copy back closely', () => {
    const loop = smoothLoop(square, 6)
    expect(loop.length).toBe(24)
    for (const [x, z] of square) expect(loop.some(([a, b]) => a === x && b === z)).toBe(true)
    const exact = polygon2(loop)
    const grid = gridded2(exact, [-20, -20], [20, 20], 0.5)
    for (const [x, z] of [
      [0, 0],
      [3.3, -7.7],
      [11.2, 4.1],
      [-25, 0],
    ])
      expect(Math.abs(grid(x, z) - exact(x, z))).toBeLessThan(0.05)
  })
})

describe('meshing a field', () => {
  it('gives a closed surface on the zero set, facing outwards', () => {
    // Off the grid: a radius of 10 would put grid points exactly on the surface.
    const r = 10.3
    const g = meshSdf(ellipsoid([0, 0, 0], [r, r, r]), { min: [-12, -12, -12], max: [12, 12, 12], step: 1 })
    const p = g.getAttribute('position')
    const nrm = g.getAttribute('normal')
    const index = g.getIndex()!
    expect(index.count).toBeGreaterThan(1000)
    const v = new THREE.Vector3()
    for (let i = 0; i < p.count; i++) expect(Math.abs(v.fromBufferAttribute(p, i).length() - r)).toBeLessThan(0.15)
    // Normals point away from the centre; so do the triangles' own windings.
    let out = 0
    const a = new THREE.Vector3()
    const b = new THREE.Vector3()
    const c = new THREE.Vector3()
    for (let t = 0; t < index.count; t += 3) {
      a.fromBufferAttribute(p, index.getX(t))
      b.fromBufferAttribute(p, index.getX(t + 1))
      c.fromBufferAttribute(p, index.getX(t + 2))
      const face = b.clone().sub(a).cross(c.clone().sub(a))
      if (face.dot(a) > 0) out++
    }
    expect(out / (index.count / 3)).toBeGreaterThan(0.99)
    for (let i = 0; i < nrm.count; i += 37) expect(v.fromBufferAttribute(nrm, i).dot(a.fromBufferAttribute(p, i).normalize())).toBeGreaterThan(0.98)
    // Every edge is shared by exactly two triangles: no holes.
    const edges = new Map<string, number>()
    for (let t = 0; t < index.count; t += 3)
      for (let e = 0; e < 3; e++) {
        const i0 = index.getX(t + e)
        const i1 = index.getX(t + ((e + 1) % 3))
        const k = i0 < i1 ? `${i0}_${i1}` : `${i1}_${i0}`
        edges.set(k, (edges.get(k) ?? 0) + 1)
      }
    expect([...edges.values()].every((n) => n === 2)).toBe(true)
  })
})
