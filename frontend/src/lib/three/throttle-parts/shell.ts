// Grip shell geometry: a 2D end profile swept along +x, with smooth normals around the profile,
// hard creases only at real corners, chamfered end rims and flat end caps. Optionally tapers
// (scales the profile about its bottom centre) towards x = len. Millimetres.
//
// Profile coordinates (a, b): a = forward offset from the grip centre (world z = -a), b = height.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

export interface ShellOpts {
  len: number
  /** depth / height scale at x = len (taper), default 1 */
  endA?: number
  endB?: number
  /** chamfer size at each end (0 = none) */
  chamfer0?: number
  chamfer1?: number
  /** whether to close the ends */
  cap0?: boolean
  cap1?: boolean
  /** segments along x */
  steps?: number
  /** crease angle in degrees */
  crease?: number
  /** mm per texture tile */
  tile?: number
}

interface PP {
  p: THREE.Vector2
  crease: boolean
}

/** Sample a closed shape outline into points (counter-clockwise), marking corners as creases. */
export function sampleProfile(shape: THREE.Shape, curveDiv = 14, lineMax = 6, creaseDeg = 32): PP[] {
  const pts: THREE.Vector2[] = []
  for (const c of shape.curves) {
    let seg: THREE.Vector2[]
    if (c instanceof THREE.LineCurve) {
      const n = Math.max(1, Math.ceil(c.getLength() / lineMax))
      seg = []
      for (let i = 0; i <= n; i++) seg.push(c.getPoint(i / n))
    } else seg = c.getPoints(curveDiv)
    for (const p of seg) {
      const last = pts[pts.length - 1]
      if (!last || last.distanceTo(p) > 1e-3) pts.push(p.clone())
    }
  }
  if (pts.length > 1 && pts[0].distanceTo(pts[pts.length - 1]) < 1e-3) pts.pop()
  if (THREE.ShapeUtils.isClockWise(pts)) pts.reverse()
  const n = pts.length
  const cosLim = Math.cos((creaseDeg * Math.PI) / 180)
  return pts.map((p, i) => {
    const a = pts[(i - 1 + n) % n]
    const b = pts[(i + 1) % n]
    const d1 = p.clone().sub(a).normalize()
    const d2 = b.clone().sub(p).normalize()
    return { p, crease: d1.dot(d2) < cosLim }
  })
}

/** Offset a CCW outline inwards by d (mitred, clamped). */
export function insetProfile(pp: PP[], d: number): PP[] {
  const n = pp.length
  return pp.map((q, i) => {
    const a = pp[(i - 1 + n) % n].p
    const b = pp[(i + 1) % n].p
    const e1 = q.p.clone().sub(a).normalize()
    const e2 = b.clone().sub(q.p).normalize()
    // outward normal of a CCW edge (dx, dy) is (dy, -dx)
    const n1 = new THREE.Vector2(e1.y, -e1.x)
    const n2 = new THREE.Vector2(e2.y, -e2.x)
    const m = n1.clone().add(n2)
    const len = m.length()
    if (len < 1e-6) return { p: q.p.clone(), crease: q.crease }
    m.divideScalar(len)
    const k = Math.min(2.5, 1 / Math.max(0.35, m.dot(n1)))
    return { p: q.p.clone().addScaledVector(m, -d * k), crease: q.crease }
  })
}

/** One loft strip between profile rings (all rings same point count), indexed, creases split. */
function strip(rings: { x: number; pp: PP[] }[], tile: number, smoothAround: boolean): THREE.BufferGeometry {
  const n = rings[0].pp.length
  const pos: number[] = []
  const uv: number[] = []
  const idx: number[] = []
  // arc length along the profile (from the first ring) for v
  const arc: number[] = [0]
  for (let i = 1; i <= n; i++) arc.push(arc[i - 1] + rings[0].pp[i % n].p.distanceTo(rings[0].pp[i - 1].p))
  // per ring, for each point: incoming and outgoing vertex index (same if smooth)
  const inI: number[][] = []
  const outI: number[][] = []
  for (const ring of rings) {
    const ii: number[] = []
    const oo: number[] = []
    for (let i = 0; i < n; i++) {
      const q = ring.pp[i]
      const push = () => {
        pos.push(ring.x, q.p.y, -q.p.x)
        uv.push(ring.x / tile, arc[i] / tile)
        return pos.length / 3 - 1
      }
      const v = push()
      ii.push(v)
      oo.push(q.crease || !smoothAround ? push() : v)
    }
    // closing vertex for the seam (so uv v wraps cleanly): duplicate point 0 as point n
    const q0 = ring.pp[0]
    pos.push(ring.x, q0.p.y, -q0.p.x)
    uv.push(ring.x / tile, arc[n] / tile)
    ii.push(pos.length / 3 - 1)
    inI.push(ii)
    outI.push(oo)
  }
  for (let r = 0; r < rings.length - 1; r++) {
    for (let i = 0; i < n; i++) {
      const a0 = outI[r][i]
      const a1 = inI[r][i + 1]
      const b0 = outI[r + 1][i]
      const b1 = inI[r + 1][i + 1]
      idx.push(a0, a1, b0, a1, b1, b0)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex(idx)
  return g
}

/** Flat cap of an outline at x (facing +x if `plusX`). */
function cap(pp: PP[], x: number, plusX: boolean, tile: number): THREE.BufferGeometry {
  const contour = pp.map((q) => q.p)
  const tris = THREE.ShapeUtils.triangulateShape(contour, [])
  const pos: number[] = []
  const uv: number[] = []
  for (const q of contour) {
    pos.push(x, q.y, -q.x)
    uv.push(q.x / tile, q.y / tile)
  }
  const idx: number[] = []
  for (const [a, b, c] of tris) {
    // contour is CCW in (a, b); in world (x, y = b, z = -a) a CCW loop seen from +x is CCW in (-z, y)
    if (plusX) idx.push(a, b, c)
    else idx.push(a, c, b)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex(idx)
  return g
}

/** Sweep `shape` along +x into a shell with chamfered, capped ends. */
export function sweptShell(shape: THREE.Shape, o: ShellOpts): THREE.BufferGeometry {
  const pp = sampleProfile(shape, 14, 6, o.crease ?? 32)
  const tile = o.tile ?? 15
  const c0 = o.chamfer0 ?? 2.5
  const c1 = o.chamfer1 ?? 2.5
  const steps = o.steps ?? 8
  const parts: THREE.BufferGeometry[] = []
  const x0 = c0
  const x1 = o.len - c1
  const body: { x: number; pp: PP[] }[] = []
  for (let s = 0; s <= steps; s++) body.push({ x: x0 + ((x1 - x0) * s) / steps, pp })
  parts.push(strip(body, tile, true))
  if (c0 > 0) parts.push(strip([{ x: 0, pp: insetProfile(pp, c0) }, { x: x0, pp }], tile, true))
  if (c1 > 0) parts.push(strip([{ x: x1, pp }, { x: o.len, pp: insetProfile(pp, c1) }], tile, true))
  if (o.cap0 !== false) parts.push(cap(c0 > 0 ? insetProfile(pp, c0) : pp, 0, false, tile))
  if (o.cap1 !== false) parts.push(cap(c1 > 0 ? insetProfile(pp, c1) : pp, o.len, true, tile))
  // taper, then normals per part (so the rim/cap edges stay crisp)
  const ea = o.endA ?? 1
  const eb = o.endB ?? 1
  for (const g of parts) {
    if (ea !== 1 || eb !== 1) {
      const p = g.attributes.position as THREE.BufferAttribute
      for (let i = 0; i < p.count; i++) {
        const t = Math.min(1, Math.max(0, p.getX(i) / o.len))
        p.setY(i, p.getY(i) * (1 + (eb - 1) * t))
        p.setZ(i, p.getZ(i) * (1 + (ea - 1) * t))
      }
    }
    g.computeVertexNormals()
  }
  const merged = mergeGeometries(parts, false)
  parts.forEach((g) => g.dispose())
  return merged ?? new THREE.BufferGeometry()
}
