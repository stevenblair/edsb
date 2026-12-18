// Geometry for the keyboard model: outlines with rounded corners, a small mesh builder, and the
// keycap itself (side wall, rounded top edge, flat rim and the dish that makes it an keyboard cap).
//
// Everything here is in the plane of the top plate: x to the right, z towards the user, y up out
// of the plate. A keycap is built around the centre of its footprint with y = 0 at its top rim.
import * as THREE from 'three'
import { KEY } from './plan'

/** A point of an outline with its outward unit normal in the plane. */
export interface Pt {
  x: number
  z: number
  nx: number
  nz: number
}

type V2 = readonly [number, number]

/**
 * Closed outline of a polygon whose corners are rounded (convex and concave alike), as points with
 * outward normals. `seg` is the number of chords per corner, or a function of the corner's radius.
 */
export function roundedPolygon(verts: readonly V2[], radii: readonly number[], seg: number | ((r: number) => number) = 4): Pt[] {
  const n = verts.length
  let area = 0
  for (let i = 0; i < n; i++) {
    const a = verts[i]
    const b = verts[(i + 1) % n]
    area += a[0] * b[1] - b[0] * a[1]
  }
  const orient = area >= 0 ? 1 : -1
  const out: Pt[] = []
  // tx, tz: direction of travel along the outline at this point
  const push = (x: number, z: number, tx: number, tz: number) => {
    const last = out[out.length - 1]
    if (last && Math.hypot(last.x - x, last.z - z) < 1e-6) return
    out.push({ x, z, nx: orient * tz, nz: -orient * tx })
  }
  for (let i = 0; i < n; i++) {
    const p = verts[(i - 1 + n) % n]
    const v = verts[i]
    const q = verts[(i + 1) % n]
    let ax = v[0] - p[0]
    let az = v[1] - p[1]
    const al = Math.hypot(ax, az)
    ax /= al
    az /= al
    let bx = q[0] - v[0]
    let bz = q[1] - v[1]
    const bl = Math.hypot(bx, bz)
    bx /= bl
    bz /= bl
    const cross = ax * bz - az * bx
    const turn = Math.atan2(Math.abs(cross), ax * bx + az * bz)
    const r = radii[i] ?? 0
    if (r < 1e-6 || turn < 1e-6) {
      push(v[0], v[1], ax, az)
      continue
    }
    const s = cross >= 0 ? 1 : -1
    const t = r * Math.tan(turn / 2)
    const sx = v[0] - ax * t
    const sz = v[1] - az * t
    const cx = sx - az * r * s
    const cz = sz + ax * r * s
    const a0 = Math.atan2(sz - cz, sx - cx)
    const k = Math.max(1, Math.round(typeof seg === 'number' ? seg : seg(r)))
    for (let j = 0; j <= k; j++) {
      const a = a0 + (s * turn * j) / k
      const ca = Math.cos(a)
      const sa = Math.sin(a)
      push(cx + r * ca, cz + r * sa, -s * sa, s * ca)
    }
  }
  const first = out[0]
  const last = out[out.length - 1]
  if (out.length > 1 && Math.hypot(first.x - last.x, first.z - last.z) < 1e-6) out.pop()
  return out
}

/** The outline moved inwards along its normals (outwards for a negative amount). */
export function inset(pts: readonly Pt[], by: number): Pt[] {
  return pts.map((p) => ({ x: p.x - p.nx * by, z: p.z - p.nz * by, nx: p.nx, nz: p.nz }))
}

/** Nearest point of an open polyline (one point = just that point) to (x, z), and the distance to it. */
export function nearestOnAxis(axis: readonly V2[], x: number, z: number): { x: number; z: number; dist: number } {
  let best = { x: axis[0][0], z: axis[0][1], dist: Math.hypot(x - axis[0][0], z - axis[0][1]) }
  for (let i = 0; i + 1 < axis.length; i++) {
    const [ax, az] = axis[i]
    const [bx, bz] = axis[i + 1]
    const dx = bx - ax
    const dz = bz - az
    const l2 = dx * dx + dz * dz
    const t = l2 < 1e-12 ? 0 : Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / l2))
    const px = ax + dx * t
    const pz = az + dz * t
    const dist = Math.hypot(x - px, z - pz)
    if (dist < best.dist) best = { x: px, z: pz, dist }
  }
  return best
}

/** True when (x, z) lies inside the closed outline. */
export function insideOutline(pts: readonly Pt[], x: number, z: number): boolean {
  let inside = false
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i]
    const b = pts[j]
    if (a.z > z !== b.z > z && x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x) inside = !inside
  }
  return inside
}

// ------------------------------------------------------------------------------------ mesh builder

interface Vtx {
  x: number
  y: number
  z: number
  nx: number
  ny: number
  nz: number
  u?: number
  v?: number
}

/** Collects vertices and triangles; every part is wound to agree with the normals it was given. */
export class MeshBuilder {
  private pos: number[] = []
  private nor: number[] = []
  private uv: number[] = []
  private idx: number[] = []

  get triangles(): number {
    return this.idx.length / 3
  }

  private add(v: Vtx): number {
    const i = this.pos.length / 3
    this.pos.push(v.x, v.y, v.z)
    const l = Math.hypot(v.nx, v.ny, v.nz) || 1
    this.nor.push(v.nx / l, v.ny / l, v.nz / l)
    this.uv.push(v.u ?? 0, v.v ?? 0)
    return i
  }

  /** Facing of triangle a-b-c relative to the normal stored at a (> 0: agrees). */
  private facing(a: number, b: number, c: number): number {
    const p = this.pos
    const ux = p[b * 3] - p[a * 3]
    const uy = p[b * 3 + 1] - p[a * 3 + 1]
    const uz = p[b * 3 + 2] - p[a * 3 + 2]
    const vx = p[c * 3] - p[a * 3]
    const vy = p[c * 3 + 1] - p[a * 3 + 1]
    const vz = p[c * 3 + 2] - p[a * 3 + 2]
    const n = this.nor
    return (uy * vz - uz * vy) * n[a * 3] + (uz * vx - ux * vz) * n[a * 3 + 1] + (ux * vy - uy * vx) * n[a * 3 + 2]
  }

  /** Bands of quads between consecutive closed rings (all the same length). */
  loft(rings: readonly (readonly Vtx[])[]): void {
    const n = rings[0].length
    const base = rings.map((ring) => {
      const b = this.pos.length / 3
      for (const v of ring) this.add(v)
      return b
    })
    // one winding for the whole loft: whichever agrees with the normals over all its triangles
    let sum = 0
    for (let j = 0; j + 1 < rings.length; j++)
      for (let i = 0; i < n; i++) sum += this.facing(base[j] + i, base[j + 1] + i, base[j] + ((i + 1) % n))
    const flip = sum < 0
    for (let j = 0; j + 1 < rings.length; j++)
      for (let i = 0; i < n; i++) {
        const a = base[j] + i
        const b = base[j + 1] + i
        const c = base[j] + ((i + 1) % n)
        const d = base[j + 1] + ((i + 1) % n)
        if (flip) this.idx.push(a, c, b, c, d, b)
        else this.idx.push(a, b, c, c, b, d)
      }
  }

  /** A flat face at height y bounded by `contour`, with holes, facing up (+y) or down. */
  flat(contour: readonly Pt[], holes: readonly (readonly Pt[])[], y: number, up = true, uv?: (x: number, z: number) => [number, number]): void {
    const v2 = (ps: readonly Pt[]) => ps.map((p) => new THREE.Vector2(p.x, p.z))
    const c = v2(contour)
    const hs = holes.map(v2)
    const faces = THREE.ShapeUtils.triangulateShape(c, hs)
    const all = [...c, ...hs.flat()]
    const base = this.pos.length / 3
    for (const p of all) {
      const t = uv ? uv(p.x, p.y) : [0, 0]
      this.add({ x: p.x, y, z: p.y, nx: 0, ny: up ? 1 : -1, nz: 0, u: t[0], v: t[1] })
    }
    for (const [a, b, d] of faces) {
      if (this.facing(base + a, base + b, base + d) >= 0) this.idx.push(base + a, base + b, base + d)
      else this.idx.push(base + a, base + d, base + b)
    }
  }

  /** A single quad from four corners given in order around it, sharing one normal. */
  quad(corners: readonly [number, number, number][], n: readonly [number, number, number], uvs?: readonly [number, number][]): void {
    const base = this.pos.length / 3
    corners.forEach((c, i) => this.add({ x: c[0], y: c[1], z: c[2], nx: n[0], ny: n[1], nz: n[2], u: uvs?.[i][0], v: uvs?.[i][1] }))
    if (this.facing(base, base + 1, base + 2) >= 0) this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3)
    else this.idx.push(base, base + 2, base + 1, base, base + 3, base + 2)
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2))
    g.setIndex(this.idx)
    g.computeBoundingSphere()
    g.computeBoundingBox()
    return g
  }
}

/** A ring of builder vertices from an outline: at height y, normals tilted up by `lift` radians. */
export function ringAt(pts: readonly Pt[], y: number, lift = 0): Vtx[] {
  const c = Math.cos(lift)
  const s = Math.sin(lift)
  return pts.map((p) => ({ x: p.x, y, z: p.z, nx: p.nx * c, ny: s, nz: p.nz * c }))
}

/**
 * Rings for an edge rounded with radius `r` between a flat face at height `y` (facing up when
 * `up`, else down) and the vertical wall below / above it: from the face inwards-most ring to the
 * wall's ring. `steps` chords.
 */
export function edgeRings(pts: readonly Pt[], y: number, r: number, up: boolean, steps = 2): Vtx[][] {
  const rings: Vtx[][] = []
  for (let k = 0; k <= steps; k++) {
    const a = (Math.PI / 2) * (1 - k / steps) // 90 deg at the face, 0 at the wall
    const ring = inset(pts, r * (1 - Math.cos(a)))
    const dy = r * (1 - Math.sin(a))
    rings.push(ringAt(ring, up ? y - dy : y + dy, up ? a : -a))
  }
  return rings
}

// --------------------------------------------------------------------------------------- keycaps

export type Corner = 'tl' | 'tr' | 'br' | 'bl'

export interface CapShape {
  w: number
  d: number
  /** The cap's outline at its side wall. */
  outline: Pt[]
  /**
   * Dish: its rim, the line its deepest points lie on, its nominal radius, and for each rim point
   * the point of the axis its surface line runs down to. Null = flat cap.
   */
  dish: { rim: Pt[]; axis: V2[]; radius: number; feet: { x: number; z: number }[] } | null
}

/** Point at distance `s` along a polyline from its first point. */
function alongAxis(axis: readonly V2[], s: number): { x: number; z: number } {
  for (let i = 0; i + 1 < axis.length; i++) {
    const l = Math.hypot(axis[i + 1][0] - axis[i][0], axis[i + 1][1] - axis[i][1])
    if (s <= l || i + 2 === axis.length) {
      const t = l < 1e-9 ? 0 : Math.min(1, Math.max(0, s / l))
      return { x: axis[i][0] + (axis[i + 1][0] - axis[i][0]) * t, z: axis[i][1] + (axis[i + 1][1] - axis[i][1]) * t }
    }
    s -= l
  }
  return { x: axis[0][0], z: axis[0][1] }
}

export interface CapOpts {
  dish: boolean
  /** One corner with the large radius (the caps in the corners of the key field). */
  bigCorner?: Corner
  /** ISO Enter: the lower-left part is cut away below row height `c`, `step` in from the left. */
  enter?: { step: number; row: number }
}

const cornerSeg = (r: number) => Math.min(10, Math.max(3, Math.round(r * 1.6)))

/** Vertices and radii of a cap's outline, grown outwards by `grow` (the opening in the plate). */
function capVerts(w: number, d: number, o: CapOpts, grow: number): { verts: V2[]; radii: number[] } {
  const hw = w / 2 + grow
  const hd = d / 2 + grow
  const r = KEY.radius + grow
  if (o.enter) {
    const s = -w / 2 + o.enter.step - grow
    const c = -d / 2 + o.enter.row + grow
    return {
      verts: [[-hw, -hd], [hw, -hd], [hw, hd], [s, hd], [s, c], [-hw, c]],
      radii: [r, r, r, r, Math.max(0.2, KEY.enterFillet - grow), r],
    }
  }
  const big = KEY.cornerRadius + grow
  const radii = (['tl', 'tr', 'br', 'bl'] as const).map((k) => (o.bigCorner === k ? big : r))
  return { verts: [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]], radii }
}

/** Outline of the opening in the plate for a cap: the cap's outline plus the clearance. */
export function holeOutline(w: number, d: number, o: CapOpts, grow = KEY.clearance): Pt[] {
  const { verts, radii } = capVerts(w, d, o, grow)
  return roundedPolygon(verts, radii, 3)
}

export function capShape(w: number, d: number, o: CapOpts): CapShape {
  const { verts, radii } = capVerts(w, d, o, 0)
  const outline = roundedPolygon(verts, radii, cornerSeg)
  if (!o.dish) return { w, d, outline, dish: null }
  const m = KEY.dishRim
  if (o.enter) {
    // L-shaped dish following the cap: round ends, a small fillet in the inner corner
    const c = o.enter.row
    const s = o.enter.step
    const R = c / 2 - m
    const x0 = -w / 2
    const z0 = -d / 2
    const rim = roundedPolygon(
      [[x0 + m, z0 + m], [x0 + w - m, z0 + m], [x0 + w - m, z0 + d - m], [x0 + s + m, z0 + d - m], [x0 + s + m, z0 + c - m], [x0 + m, z0 + c - m]],
      [R * 0.8, R * 0.92, R, R, 1.2, R * 0.45],
      (r) => Math.min(10, Math.max(3, Math.round(r * 1.4))),
    )
    const axis: V2[] = [[x0 + c / 2, z0 + c / 2], [x0 + w - c / 2, z0 + c / 2], [x0 + w - c / 2, z0 + d - c / 2]]
    const feet = rim.map((p) => nearestOnAxis(axis, p.x, p.z) as { x: number; z: number })
    // Round the inner corner the nearest axis point jumps from the upright part of the axis to its
    // far end. Spread that jump over the rim points of the inner corner, so the surface lines fan
    // round the bend of the axis instead of crossing it.
    const zone: number[] = []
    rim.forEach((p, i) => {
      if (p.x <= x0 + s + m + 1e-3 && p.x >= x0 + m + R * 0.45 - 1e-3 && p.z >= z0 + c - m - 1e-3 && p.z <= z0 + c - m + 1.2 + 1e-3) zone.push(i)
    })
    if (zone.length >= 2) {
      // distance along the axis of each end's own nearest point (the upright part is the second leg)
      const top = Math.hypot(axis[1][0] - axis[0][0], axis[1][1] - axis[0][1])
      const sOf = (i: number) => (Math.abs(feet[i].x - axis[1][0]) < 1e-6 ? top + (feet[i].z - axis[1][1]) : feet[i].x - axis[0][0])
      const a = sOf(zone[0])
      const b = sOf(zone[zone.length - 1])
      let run = 0
      const at = zone.map((i, k) => {
        if (k > 0) run += Math.hypot(rim[i].x - rim[zone[k - 1]].x, rim[i].z - rim[zone[k - 1]].z)
        return run
      })
      zone.forEach((i, k) => (feet[i] = alongAxis(axis, a + ((b - a) * at[k]) / (run || 1))))
    }
    return { w, d, outline, dish: { rim, axis, radius: R, feet } }
  }
  // circle on a square cap, stadium on a wide or tall one
  const R = Math.min(w, d) / 2 - m
  const hw = w / 2 - m
  const hd = d / 2 - m
  const rim = roundedPolygon([[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]], [R, R, R, R], 9)
  const ex = Math.max(0, hw - R)
  const ez = Math.max(0, hd - R)
  const axis: V2[] = ex > 1e-6 ? [[-ex, 0], [ex, 0]] : ez > 1e-6 ? [[0, -ez], [0, ez]] : [[0, 0]]
  return { w, d, outline, dish: { rim, axis, radius: R, feet: rim.map((p) => nearestOnAxis(axis, p.x, p.z)) } }
}

/** Height of the cap's top surface at (x, z) relative to its rim (0 on the rim, negative in the dish). */
export function capTopHeight(shape: CapShape, x: number, z: number): number {
  if (!shape.dish) return 0
  const f = nearestOnAxis(shape.dish.axis, x, z).dist / shape.dish.radius
  return f >= 1 ? 0 : -KEY.dishDepth * (1 - f * f)
}

const DISH_STEPS = [1, 0.8, 0.6, 0.4, 0.2, 0]

/** The keycap: open underneath, y = 0 at the rim, origin at the centre of the footprint. */
export function capGeometry(shape: CapShape): THREE.BufferGeometry {
  const b = new MeshBuilder()
  // side wall and the rounded top edge
  const edge = edgeRings(shape.outline, 0, KEY.bevel, true, 2)
  b.loft([ringAt(shape.outline, -KEY.skirt), ...edge.slice().reverse()])
  const top = inset(shape.outline, KEY.bevel)
  if (!shape.dish) {
    b.flat(top, [], 0)
    return b.build()
  }
  const { rim, feet } = shape.dish
  b.flat(top, [rim], 0)
  // the dish: along each line from the axis out to the rim the surface is a parabola
  const D = KEY.dishDepth
  b.loft(
    DISH_STEPS.map((f) =>
      rim.map((p, i) => {
        const m = feet[i]
        const L = Math.max(1e-6, Math.hypot(p.x - m.x, p.z - m.z))
        // shaded as a deeper bowl than it is cut, so the dish reads in flat light as it does on the product
        const slope = ((2 * D * f) / L) * KEY.dishShade
        const rx = (p.x - m.x) / L
        const rz = (p.z - m.z) / L
        return { x: m.x + (p.x - m.x) * f, y: -D * (1 - f * f), z: m.z + (p.z - m.z) * f, nx: -slope * rx, ny: 1, nz: -slope * rz }
      }),
    ),
  )
  return b.build()
}

/**
 * The legend's surface: a grid just above the cap's top that follows the dish, mapped to the
 * rectangle (u0, v0)-(u1, v1) of the legend atlas. `box` is the part of the footprint it covers
 * (x0, z0, x1, z1 about the footprint's centre). Cells outside the cap (the Enter's cut-away) are left out.
 */
export function legendGeometry(
  shape: CapShape,
  box: readonly [number, number, number, number],
  uv: { u0: number; v0: number; u1: number; v1: number },
  lift = 0.08,
): THREE.BufferGeometry {
  const [x0, z0, x1, z1] = box
  const step = shape.dish ? 2 : 1e9
  const nx = Math.max(1, Math.ceil((x1 - x0) / step))
  const nz = Math.max(1, Math.ceil((z1 - z0) / step))
  const pos: number[] = []
  const nor: number[] = []
  const uvs: number[] = []
  const idx: number[] = []
  for (let j = 0; j <= nz; j++)
    for (let i = 0; i <= nx; i++) {
      const fx = i / nx
      const fz = j / nz
      const x = x0 + (x1 - x0) * fx
      const z = z0 + (z1 - z0) * fz
      pos.push(x, capTopHeight(shape, x, z) + lift, z)
      nor.push(0, 1, 0)
      uvs.push(uv.u0 + (uv.u1 - uv.u0) * fx, uv.v0 + (uv.v1 - uv.v0) * fz)
    }
  const cut = shape.outline.length > 0 && step < 1e8
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      if (cut) {
        const cx = x0 + ((x1 - x0) * (i + 0.5)) / nx
        const cz = z0 + ((z1 - z0) * (j + 0.5)) / nz
        if (!insideOutline(shape.outline, cx, cz)) continue
      }
      const a = j * (nx + 1) + i
      const b = a + 1
      const c = a + nx + 1
      const d = c + 1
      // +y facing: z grows towards the user, so a -> c -> b is counter-clockwise seen from above
      idx.push(a, c, b, b, c, d)
    }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  g.setIndex(idx)
  g.computeBoundingSphere()
  return g
}
