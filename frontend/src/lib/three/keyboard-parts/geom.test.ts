import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { KEYBOARD_KEYS, KEYBOARD_KEYS_GRID as G } from '../../devices/keyboard-layout'
import { capGeometry, capShape, capTopHeight, holeOutline, inset, insideOutline, legendGeometry, nearestOnAxis, roundedPolygon, type CapOpts } from './geom'
import { capOptsFor } from './keys'
import { packLegends } from './legends'
import { KEY } from './plan'

const square: CapOpts = { dish: true }
const enter: CapOpts = { dish: true, enter: { step: G.enterStep, row: G.cap } }

/** Signed area in the x-z plane. */
function area(pts: { x: number; z: number }[]): number {
  let a = 0
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]
    const q = pts[(i + 1) % pts.length]
    a += p.x * q.z - q.x * p.z
  }
  return a / 2
}

/** Every non-degenerate triangle must face the way its vertex normals point. */
function expectWoundAsShaded(g: THREE.BufferGeometry): void {
  const p = g.getAttribute('position')
  const n = g.getAttribute('normal')
  const idx = g.getIndex()!
  const a = new THREE.Vector3()
  const b = new THREE.Vector3()
  const c = new THREE.Vector3()
  const fn = new THREE.Vector3()
  const vn = new THREE.Vector3()
  let checked = 0
  for (let t = 0; t < idx.count; t += 3) {
    const [i, j, k] = [idx.getX(t), idx.getX(t + 1), idx.getX(t + 2)]
    a.fromBufferAttribute(p, i)
    b.fromBufferAttribute(p, j)
    c.fromBufferAttribute(p, k)
    fn.subVectors(b, a).cross(c.sub(a))
    if (fn.length() < 1e-9) continue
    vn.set(0, 0, 0)
    for (const v of [i, j, k]) vn.add(new THREE.Vector3().fromBufferAttribute(n, v))
    expect(fn.normalize().dot(vn.normalize()), `triangle ${t / 3}`).toBeGreaterThan(0.2)
    checked++
  }
  expect(checked).toBeGreaterThan(20)
}

describe('rounded outlines', () => {
  it('rounds a rectangle: unit normals pointing out, no repeated points, the right area', () => {
    const w = 16.8
    const r = 1.9
    const pts = roundedPolygon([[-w / 2, -w / 2], [w / 2, -w / 2], [w / 2, w / 2], [-w / 2, w / 2]], [r, r, r, r], 6)
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i]
      const q = pts[(i + 1) % pts.length]
      expect(Math.hypot(p.nx, p.nz)).toBeCloseTo(1, 9)
      expect(Math.hypot(p.x - q.x, p.z - q.z)).toBeGreaterThan(1e-6)
      expect(insideOutline(pts, p.x + p.nx * 0.05, p.z + p.nz * 0.05)).toBe(false)
      expect(insideOutline(pts, p.x - p.nx * 0.05, p.z - p.nz * 0.05)).toBe(true)
    }
    // square less the four corner cut-offs (polygonal arcs: a little under the true circle)
    const exact = w * w - (4 - Math.PI) * r * r
    expect(Math.abs(area(pts))).toBeGreaterThan(exact - 0.2)
    expect(Math.abs(area(pts))).toBeLessThanOrEqual(exact + 1e-9)
  })

  it('handles the concave corner of the ISO Enter', () => {
    const k = KEYBOARD_KEYS.find((x) => x.id === 'key-enter')!
    const s = capShape(k.w, k.d, enter)
    // an L: the full rectangle less the cut-away under the left of the top bar
    const full = k.w * k.d - G.enterStep * (k.d - G.cap)
    expect(Math.abs(area(s.outline))).toBeGreaterThan(full - 6)
    expect(Math.abs(area(s.outline))).toBeLessThan(full + 1)
    // the cut-away is outside, the bar and the column inside
    expect(insideOutline(s.outline, -k.w / 2 + 2, k.d / 2 - 5)).toBe(false)
    expect(insideOutline(s.outline, -k.w / 2 + 2, -k.d / 2 + 5)).toBe(true)
    expect(insideOutline(s.outline, k.w / 2 - 5, k.d / 2 - 5)).toBe(true)
    for (const p of s.outline) {
      expect(insideOutline(s.outline, p.x + p.nx * 0.05, p.z + p.nz * 0.05), `${p.x},${p.z}`).toBe(false)
      expect(insideOutline(s.outline, p.x - p.nx * 0.05, p.z - p.nz * 0.05), `${p.x},${p.z}`).toBe(true)
    }
  })

  it('insets along the normals and finds the nearest point of an axis', () => {
    const pts = roundedPolygon([[-5, -5], [5, -5], [5, 5], [-5, 5]], [1, 1, 1, 1], 4)
    expect(Math.abs(area(inset(pts, 1)))).toBeLessThan(Math.abs(area(pts)))
    expect(Math.abs(area(inset(pts, -1)))).toBeGreaterThan(Math.abs(area(pts)))
    expect(nearestOnAxis([[0, 0]], 3, 4).dist).toBeCloseTo(5, 9)
    const n = nearestOnAxis([[-4, 0], [4, 0]], 9, 3)
    expect([n.x, n.z]).toEqual([4, 0])
    expect(nearestOnAxis([[-4, 0], [4, 0]], 1, -2).dist).toBeCloseTo(2, 9)
  })
})

describe('keycap', () => {
  it('is a closed-top cap: rim at y = 0, wall down to the skirt, dish below the rim', () => {
    const s = capShape(G.cap, G.cap, square)
    const g = capGeometry(s)
    const box = g.boundingBox!
    expect(box.max.y).toBeCloseTo(0, 6)
    expect(box.min.y).toBeCloseTo(-KEY.skirt, 6)
    expect(box.max.x - box.min.x).toBeCloseTo(G.cap, 4)
    expect(box.max.z - box.min.z).toBeCloseTo(G.cap, 4)
    expectWoundAsShaded(g)
    // the dish: a circle 1.4 mm in from the edge, deepest in the middle
    expect(s.dish!.radius).toBeCloseTo(G.cap / 2 - KEY.dishRim, 9)
    expect(capTopHeight(s, 0, 0)).toBeCloseTo(-KEY.dishDepth, 9)
    expect(capTopHeight(s, s.dish!.radius, 0)).toBeCloseTo(0, 9)
    expect(capTopHeight(s, G.cap / 2, G.cap / 2)).toBe(0)
    const p = g.getAttribute('position')
    let lowestTop = 0
    for (let i = 0; i < p.count; i++) if (Math.hypot(p.getX(i), p.getZ(i)) < 1e-6) lowestTop = Math.min(lowestTop, p.getY(i))
    expect(lowestTop).toBeCloseTo(-KEY.dishDepth, 6)
  })

  it('gives a wide cap a stadium dish along its length and a flat cap none', () => {
    const wide = capShape(45.3, G.cap, square)
    expect(wide.dish!.axis.length).toBe(2)
    expect(capTopHeight(wide, 10, 0)).toBeCloseTo(-KEY.dishDepth, 9)
    expect(capTopHeight(wide, -14, 0)).toBeCloseTo(-KEY.dishDepth, 9)
    expect(capTopHeight(wide, 0, wide.dish!.radius * 0.5)).toBeCloseTo(-KEY.dishDepth * 0.75, 9)
    const tall = capShape(G.cap, 35.8, square)
    expect(tall.dish!.axis[0][1]).toBeLessThan(0)
    expect(tall.dish!.axis[1][1]).toBeGreaterThan(0)
    const flat = capShape(G.cap, G.fnDepth, { dish: false })
    expect(flat.dish).toBeNull()
    expect(capTopHeight(flat, 0, 0)).toBe(0)
    const g = capGeometry(flat)
    expectWoundAsShaded(g)
    expect(g.boundingBox!.max.y).toBeCloseTo(0, 6)
  })

  it('builds every cap shape of the keyboard with consistent winding, the Enter included', () => {
    const seen = new Set<string>()
    for (const k of KEYBOARD_KEYS) {
      const o = capOptsFor(k)
      const sig = `${k.w}|${k.d}|${o.dish}|${o.bigCorner}|${!!o.enter}`
      if (seen.has(sig)) continue
      seen.add(sig)
      const s = capShape(k.w, k.d, o)
      const g = capGeometry(s)
      expectWoundAsShaded(g)
      const p = g.getAttribute('position')
      for (let i = 0; i < p.count * 3; i++) expect(Number.isFinite(p.array[i]), k.id).toBe(true)
      expect(g.boundingBox!.max.y, k.id).toBeLessThanOrEqual(1e-9)
      expect(g.boundingBox!.min.y, k.id).toBeCloseTo(-KEY.skirt, 6)
      // the opening in the plate clears the cap all round
      const hole = holeOutline(k.w, k.d, o)
      for (const q of s.outline) expect(insideOutline(hole, q.x, q.z), k.id).toBe(true)
      if (s.dish) {
        expect(s.dish.feet.length).toBe(s.dish.rim.length)
        for (const q of s.dish.rim) expect(insideOutline(s.outline, q.x, q.z), k.id).toBe(true)
      }
    }
    expect(seen.size).toBeGreaterThan(12)
  })

  it('has flat caps on the function row and the bottom row only', () => {
    const flat = KEYBOARD_KEYS.filter((k) => !capOptsFor(k).dish).map((k) => k.id)
    expect(flat).toContain('key-f5')
    expect(flat).toContain('key-space')
    expect(flat).toContain('key-left-ctrl')
    expect(flat).toContain('key-device-1')
    expect(flat).not.toContain('key-a')
    expect(flat).not.toContain('key-numpad-0')
    expect(flat).not.toContain('key-left-arrow')
    expect(flat.length).toBe(21 + 7)
  })
})

describe('legend surface', () => {
  const uv = { u0: 0.25, v0: 0.75, u1: 0.5, v1: 0.5 }

  it('follows the dish from just above and maps the cell rear-left to front-right', () => {
    const s = capShape(G.cap, G.cap, square)
    const g = legendGeometry(s, [-8, -8, 8, 8], uv, 0.08)
    const p = g.getAttribute('position')
    const t = g.getAttribute('uv')
    for (let i = 0; i < p.count; i++) {
      expect(p.getY(i)).toBeCloseTo(capTopHeight(s, p.getX(i), p.getZ(i)) + 0.08, 6)
      expect(t.getX(i)).toBeCloseTo(0.25 + (0.25 * (p.getX(i) + 8)) / 16, 6)
      expect(t.getY(i)).toBeCloseTo(0.75 - (0.25 * (p.getZ(i) + 8)) / 16, 6)
    }
    expectWoundAsShaded(g)
  })

  it('is a single quad on a flat cap and leaves out the cut-away of the Enter', () => {
    const flat = legendGeometry(capShape(G.cap, G.fnDepth, { dish: false }), [-8, -6, 8, 6], uv)
    expect(flat.getIndex()!.count).toBe(6)
    const k = KEYBOARD_KEYS.find((x) => x.id === 'key-enter')!
    const s = capShape(k.w, k.d, enter)
    const box: [number, number, number, number] = [-k.w / 2 + 0.45, -k.d / 2 + 0.45, k.w / 2 - 0.45, k.d / 2 - 0.45]
    const g = legendGeometry(s, box, uv)
    const p = g.getAttribute('position')
    const idx = g.getIndex()!
    for (let i = 0; i < idx.count; i += 3) {
      const cx = (p.getX(idx.getX(i)) + p.getX(idx.getX(i + 1)) + p.getX(idx.getX(i + 2))) / 3
      const cz = (p.getZ(idx.getX(i)) + p.getZ(idx.getX(i + 1)) + p.getZ(idx.getX(i + 2))) / 3
      expect(cx > -k.w / 2 + G.enterStep - 2 || cz < -k.d / 2 + G.cap + 2, `${cx},${cz}`).toBe(true)
    }
  })
})

describe('legend atlas packing', () => {
  it('gives every key its own cell inside the atlas', () => {
    const { slots, height } = packLegends(KEYBOARD_KEYS)
    expect(slots.length).toBe(KEYBOARD_KEYS.length)
    expect(height).toBeLessThanOrEqual(4096)
    for (const s of slots) {
      expect(s.x).toBeGreaterThanOrEqual(0)
      expect(s.x + s.w).toBeLessThanOrEqual(2048)
      expect(s.y + s.h).toBeLessThanOrEqual(height)
    }
    for (let i = 0; i < slots.length; i++)
      for (let j = i + 1; j < slots.length; j++) {
        const a = slots[i]
        const b = slots[j]
        const apart = a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y
        expect(apart, `${a.id} / ${b.id}`).toBe(true)
      }
  })
})
