// Signed distance fields and a mesher for them: for organic shapes (a game controller's shell) that
// are easiest to say as a few simple solids blended smoothly together. Distances are negative inside.
//
// The mesher is marching cubes on a regular grid, with three.js's lookup tables (Paul Bourke's
// corner and edge order). Vertices are shared between the cells around an edge, and normals come
// from the field's gradient, so the surface shades smoothly whatever the grid size.
import * as THREE from 'three'
import { edgeTable, triTable } from 'three/examples/jsm/objects/MarchingCubes.js'

export type Sdf = (x: number, y: number, z: number) => number
export type V3 = readonly [number, number, number]

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v)

/** Ellipsoid about `c` with semi-axes `r` (a bound that is exact on the surface, which is what meshing needs). */
export function ellipsoid(c: V3, r: V3): Sdf {
  return (x, y, z) => {
    const px = (x - c[0]) / r[0]
    const py = (y - c[1]) / r[1]
    const pz = (z - c[2]) / r[2]
    const k0 = Math.hypot(px, py, pz)
    const k1 = Math.hypot(px / r[0], py / r[1], pz / r[2])
    return k1 < 1e-9 ? -Math.min(r[0], r[1], r[2]) : (k0 * (k0 - 1)) / k1
  }
}

/** A cone with rounded ends from `a` (radius ra) to `b` (radius rb); a capsule when ra = rb. */
export function roundCone(a: V3, b: V3, ra: number, rb: number): Sdf {
  const bax = b[0] - a[0]
  const bay = b[1] - a[1]
  const baz = b[2] - a[2]
  const l2 = bax * bax + bay * bay + baz * baz
  const rr = ra - rb
  const a2 = l2 - rr * rr
  const il2 = 1 / l2
  return (x, y, z) => {
    const pax = x - a[0]
    const pay = y - a[1]
    const paz = z - a[2]
    const yv = pax * bax + pay * bay + paz * baz
    const zv = yv - l2
    const qx = pax * l2 - bax * yv
    const qy = pay * l2 - bay * yv
    const qz = paz * l2 - baz * yv
    const x2 = qx * qx + qy * qy + qz * qz
    const y2 = yv * yv * l2
    const z2 = zv * zv * l2
    const k = Math.sign(rr) * rr * rr * x2
    if (Math.sign(zv) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - rb
    if (Math.sign(yv) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - ra
    return (Math.sqrt(x2 * a2 * il2) + yv * rr) * il2 - ra
  }
}

/** Box about `c` with half sizes `h` and its edges rounded by `r` (r <= the smallest half size). */
export function roundBox(c: V3, h: V3, r: number): Sdf {
  return (x, y, z) => {
    const qx = Math.abs(x - c[0]) - h[0] + r
    const qy = Math.abs(y - c[1]) - h[1] + r
    const qz = Math.abs(z - c[2]) - h[2] + r
    return Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - r
  }
}

/** Half space below the plane through `p` with outward normal `n` (unit). */
export function halfSpace(p: V3, n: V3): Sdf {
  return (x, y, z) => (x - p[0]) * n[0] + (y - p[1]) * n[1] + (z - p[2]) * n[2]
}

/** Polynomial smooth minimum: a union that blends over about `k`. */
export function smin(a: number, b: number, k: number): number {
  if (k <= 0) return Math.min(a, b)
  const h = clamp(0.5 + (0.5 * (b - a)) / k, 0, 1)
  return b + (a - b) * h - k * h * (1 - h)
}

/** Smooth maximum (for intersections and subtractions). */
export function smax(a: number, b: number, k: number): number {
  return -smin(-a, -b, k)
}

export function union(k: number, ...parts: Sdf[]): Sdf {
  return (x, y, z) => {
    let d = parts[0](x, y, z)
    for (let i = 1; i < parts.length; i++) d = smin(d, parts[i](x, y, z), k)
    return d
  }
}

/** `base` with `cut` taken away, the new edge blended over `k`. */
export function subtract(base: Sdf, cut: Sdf, k: number): Sdf {
  return (x, y, z) => smax(base(x, y, z), -cut(x, y, z), k)
}

/** The same shape mirrored left to right (x -> -x). */
export function mirrorX(f: Sdf): Sdf {
  return (x, y, z) => f(-x, y, z)
}

export const smoothstep = (e0: number, e1: number, x: number): number => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1)
  return t * t * (3 - 2 * t)
}

export type Sdf2 = (x: number, z: number) => number
export type P2 = readonly [number, number]

/** Signed distance to a closed polygon in the x-z plane (negative inside), for a top-view outline. */
export function polygon2(v: readonly P2[]): Sdf2 {
  const n = v.length
  return (x, z) => {
    let d = (x - v[0][0]) ** 2 + (z - v[0][1]) ** 2
    let s = 1
    for (let i = 0, j = n - 1; i < n; j = i, i++) {
      const ex = v[j][0] - v[i][0]
      const ez = v[j][1] - v[i][1]
      const wx = x - v[i][0]
      const wz = z - v[i][1]
      const t = clamp((wx * ex + wz * ez) / (ex * ex + ez * ez), 0, 1)
      const bx = wx - ex * t
      const bz = wz - ez * t
      d = Math.min(d, bx * bx + bz * bz)
      const c1 = z >= v[i][1]
      const c2 = z < v[j][1]
      const c3 = ex * wz > ez * wx
      if ((c1 && c2 && c3) || (!c1 && !c2 && !c3)) s = -s
    }
    return s * Math.sqrt(d)
  }
}

/** A closed loop through `points`, smoothed (uniform Catmull-Rom), `per` points per span. */
export function smoothLoop(points: readonly P2[], per: number): P2[] {
  const n = points.length
  const out: P2[] = []
  for (let i = 0; i < n; i++) {
    const p0 = points[(i - 1 + n) % n]
    const p1 = points[i]
    const p2 = points[(i + 1) % n]
    const p3 = points[(i + 2) % n]
    for (let k = 0; k < per; k++) {
      const t = k / per
      const t2 = t * t
      const t3 = t2 * t
      const at = (a: number, b: number, c: number, d: number) =>
        0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3)
      out.push([at(p0[0], p1[0], p2[0], p3[0]), at(p0[1], p1[1], p2[1], p3[1])])
    }
  }
  return out
}

/** `f` sampled once on a grid over [min, max] and read back by bilinear interpolation (exact outside it). */
export function gridded2(f: Sdf2, min: P2, max: P2, step: number): Sdf2 {
  const nx = Math.ceil((max[0] - min[0]) / step) + 1
  const nz = Math.ceil((max[1] - min[1]) / step) + 1
  const g = new Float32Array(nx * nz)
  for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) g[i + k * nx] = f(min[0] + i * step, min[1] + k * step)
  return (x, z) => {
    const u = (x - min[0]) / step
    const w = (z - min[1]) / step
    if (u < 0 || w < 0 || u >= nx - 1 || w >= nz - 1) return f(x, z)
    const i = Math.floor(u)
    const k = Math.floor(w)
    const fu = u - i
    const fw = w - k
    const o = i + k * nx
    return (g[o] * (1 - fu) + g[o + 1] * fu) * (1 - fw) + (g[o + nx] * (1 - fu) + g[o + nx + 1] * fu) * fw
  }
}

/**
 * How much to scale a height difference (y - h(x, z)) by for it to read as distance from the
 * height field h: 1 on level ground, less where it slopes (1 / sqrt(1 + slope²)). Without it a
 * steep wall (a ring round a stick) reads several times further away than it is, and the mesher,
 * which trusts the field to change no faster than about twice the distance, skips cells the
 * surface passes through there and fills them in coarsely: a jagged, noisy edge.
 */
export function slopeScale(h: (x: number, z: number) => number, x: number, z: number, e = 0.05): number {
  const gx = (h(x + e, z) - h(x - e, z)) / (2 * e)
  const gz = (h(x, z + e) - h(x, z - e)) / (2 * e)
  return 1 / Math.sqrt(1 + gx * gx + gz * gz)
}

/** Outward unit normal (the field's gradient) at a point. */
export function normalAt(f: Sdf, x: number, y: number, z: number, e = 0.05, out = new THREE.Vector3()): THREE.Vector3 {
  return out
    .set(f(x + e, y, z) - f(x - e, y, z), f(x, y + e, z) - f(x, y - e, z), f(x, y, z + e) - f(x, y, z - e))
    .normalize()
}

/**
 * Where a vertical line through (x, z) first meets the surface coming down from `top`: the height,
 * or null when it misses. For seating parts on a shell.
 */
export function surfaceY(f: Sdf, x: number, z: number, top: number, bottom = -50): number | null {
  let y = top
  for (let i = 0; i < 256 && y > bottom; i++) {
    const d = f(x, y, z)
    if (d < 0.01) {
      // Refine between the last outside point and here.
      let lo = y
      let hi = y + Math.max(d, 0) + 0.5
      for (let j = 0; j < 24; j++) {
        const m = (lo + hi) / 2
        if (f(x, m, z) > 0) hi = m
        else lo = m
      }
      return (lo + hi) / 2
    }
    y -= Math.max(d, 0.05)
  }
  return null
}

/** Twice the squared area of triangle (a, b, c) in a flat position list. */
function area2(p: readonly number[], a: number, b: number, c: number): number {
  const ux = p[b * 3] - p[a * 3]
  const uy = p[b * 3 + 1] - p[a * 3 + 1]
  const uz = p[b * 3 + 2] - p[a * 3 + 2]
  const vx = p[c * 3] - p[a * 3]
  const vy = p[c * 3 + 1] - p[a * 3 + 1]
  const vz = p[c * 3 + 2] - p[a * 3 + 2]
  const cx = uy * vz - uz * vy
  const cy = uz * vx - ux * vz
  const cz = ux * vy - uy * vx
  return cx * cx + cy * cy + cz * cz
}

export interface MeshBox {
  min: V3
  max: V3
  /** Grid spacing. */
  step: number
}

/** Mesh the zero surface of `f` inside `box`: an indexed geometry with smooth normals. */
export function meshSdf(f: Sdf, box: MeshBox): THREE.BufferGeometry {
  const { min, max, step } = box
  const nx = Math.ceil((max[0] - min[0]) / step) + 1
  const ny = Math.ceil((max[1] - min[1]) / step) + 1
  const nz = Math.ceil((max[2] - min[2]) / step) + 1
  const yd = nx
  const zd = nx * ny
  const field = new Float32Array(nx * ny * nz)
  // A coarse pass first (every C-th point): where a coarse cell's corners are all far from the
  // surface, the surface cannot pass through it, so its fine points only need the right sign and
  // take the coarse corners' interpolation. `lip` allows for fields that change faster than
  // distance (heights that slope): up to twice as fast.
  const CS = 4
  const gx = Math.ceil((nx - 1) / CS) + 1
  const gy = Math.ceil((ny - 1) / CS) + 1
  const gz = Math.ceil((nz - 1) / CS) + 1
  const coarse = new Float32Array(gx * gy * gz)
  for (let k = 0; k < gz; k++)
    for (let j = 0; j < gy; j++)
      for (let i = 0; i < gx; i++) coarse[i + j * gx + k * gx * gy] = f(min[0] + i * CS * step, min[1] + j * CS * step, min[2] + k * CS * step)
  const lip = 2
  const far = lip * CS * step * Math.sqrt(3)
  for (let k = 0; k < nz; k++) {
    const ck = Math.min(Math.floor(k / CS), gz - 2)
    const tk = k / CS - ck
    for (let j = 0; j < ny; j++) {
      const cj = Math.min(Math.floor(j / CS), gy - 2)
      const tj = j / CS - cj
      for (let i = 0; i < nx; i++) {
        const ci = Math.min(Math.floor(i / CS), gx - 2)
        const ti = i / CS - ci
        const o = ci + cj * gx + ck * gx * gy
        const c000 = coarse[o]
        const c100 = coarse[o + 1]
        const c010 = coarse[o + gx]
        const c110 = coarse[o + gx + 1]
        const c001 = coarse[o + gx * gy]
        const c101 = coarse[o + gx * gy + 1]
        const c011 = coarse[o + gx * gy + gx]
        const c111 = coarse[o + gx * gy + gx + 1]
        const lo = Math.min(c000, c100, c010, c110, c001, c101, c011, c111)
        const hi = Math.max(c000, c100, c010, c110, c001, c101, c011, c111)
        const q = i + j * yd + k * zd
        if (lo > far || hi < -far) {
          const x0 = c000 + (c100 - c000) * ti
          const x1 = c010 + (c110 - c010) * ti
          const x2 = c001 + (c101 - c001) * ti
          const x3 = c011 + (c111 - c011) * ti
          const y0 = x0 + (x1 - x0) * tj
          const y1 = x2 + (x3 - x2) * tj
          field[q] = y0 + (y1 - y0) * tk
        } else field[q] = f(min[0] + i * step, min[1] + j * step, min[2] + k * step)
      }
    }
  }

  const pos: number[] = []
  const nor: number[] = []
  const idx: number[] = []
  const vertexOf = new Map<number, number>()
  const n = new THREE.Vector3()
  // Bourke's corner offsets (i, j, k) and, per edge, its two corners.
  const C = [
    [0, 0, 0],
    [1, 0, 0],
    [1, 1, 0],
    [0, 1, 0],
    [0, 0, 1],
    [1, 0, 1],
    [1, 1, 1],
    [0, 1, 1],
  ]
  const E = [
    [0, 1],
    [1, 2],
    [2, 3],
    [3, 0],
    [4, 5],
    [5, 6],
    [6, 7],
    [7, 4],
    [0, 4],
    [1, 5],
    [2, 6],
    [3, 7],
  ]
  const corner = new Int32Array(8)
  const val = new Float64Array(8)
  const ev = new Int32Array(12)

  for (let k = 0; k < nz - 1; k++)
    for (let j = 0; j < ny - 1; j++)
      for (let i = 0; i < nx - 1; i++) {
        let cube = 0
        for (let c = 0; c < 8; c++) {
          const q = i + C[c][0] + (j + C[c][1]) * yd + (k + C[c][2]) * zd
          corner[c] = q
          val[c] = field[q]
          // Bit set for a corner outside, as three.js's tables expect of a density below its isolevel.
          if (val[c] > 0) cube |= 1 << c
        }
        const edges = edgeTable[cube]
        if (!edges) continue
        for (let e = 0; e < 12; e++) {
          if (!(edges & (1 << e))) continue
          const a = corner[E[e][0]]
          const b = corner[E[e][1]]
          const key = a < b ? a * 8 + (b - a === 1 ? 0 : b - a === yd ? 1 : 2) : b * 8 + (a - b === 1 ? 0 : a - b === yd ? 1 : 2)
          let v = vertexOf.get(key)
          if (v === undefined) {
            const ca = C[E[e][0]]
            const cb = C[E[e][1]]
            const va = val[E[e][0]]
            const vb = val[E[e][1]]
            const t = va === vb ? 0.5 : va / (va - vb)
            let x = min[0] + (i + ca[0] + (cb[0] - ca[0]) * t) * step
            let y = min[1] + (j + ca[1] + (cb[1] - ca[1]) * t) * step
            let z = min[2] + (k + ca[2] + (cb[2] - ca[2]) * t) * step
            // Interpolating along the edge assumes the field is straight between grid points; where
            // it curves (a ring's lip) the vertex lands off the surface and the shading streaks. One
            // Newton step along the gradient puts it back on (by at most half a cell).
            {
              const e = step * 0.25
              const gx = f(x + e, y, z) - f(x - e, y, z)
              const gy = f(x, y + e, z) - f(x, y - e, z)
              const gz = f(x, y, z + e) - f(x, y, z - e)
              const g2 = (gx * gx + gy * gy + gz * gz) / (4 * e * e)
              if (g2 > 1e-12) {
                const s = f(x, y, z) / g2 / (2 * e)
                const len = Math.abs(s) * Math.sqrt(gx * gx + gy * gy + gz * gz)
                const k2 = len > step * 0.5 ? (step * 0.5) / len : 1
                x -= s * gx * k2
                y -= s * gy * k2
                z -= s * gz * k2
              }
            }
            normalAt(f, x, y, z, step * 0.25, n)
            v = pos.length / 3
            pos.push(x, y, z)
            nor.push(n.x, n.y, n.z)
            vertexOf.set(key, v)
          }
          ev[e] = v
        }
        const o = cube * 16
        for (let t = 0; triTable[o + t] !== -1; t += 3) {
          const a = ev[triTable[o + t]]
          const b = ev[triTable[o + t + 1]]
          const c = ev[triTable[o + t + 2]]
          // Where the surface passes exactly through a grid point, edges meet there and the
          // triangle between them has no area: leave it out.
          if (a === b || b === c || a === c || area2(pos, a, b, c) < 1e-12) continue
          idx.push(a, b, c)
        }
      }

  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  g.setIndex(idx)
  return g
}
