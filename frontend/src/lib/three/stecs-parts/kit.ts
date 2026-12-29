// Building blocks of the STECS model, on top of the throttle's geometry kit. Millimetres throughout;
// the model root scales by 0.01.
//
// Every control is built on a seat: a group on the surface whose +Y points out of it and whose -Z is
// "up" for someone looking at it, so +X is their right. The rig (rig.ts) then moves a hat, a button,
// or a knob the same way wherever it is.
import * as THREE from 'three'
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js'
import { hasCanvas, Kit, mat } from '../throttle-parts/parts'

export type V3 = [number, number, number]

export const slate = () => mat('black', { color: 0x50565a, roughness: 0.6, metalness: 0.05 })
export const rubberRed = () => mat('red', { color: 0xb52a18, roughness: 0.8 })
export const rubberGrey = () => mat('capGrey', { color: 0x4a4f54, roughness: 0.75 })
/** The grips' satin black plastic. */
export const satin = () => mat('black', { color: 0x141517, roughness: 0.46, metalness: 0.1 })
export const white = () => mat('whiteKnob', { color: 0xd4d6d8, roughness: 0.5 })

/**
 * One cross-section of a body, seen from the side: points [z, y] round it, starting underneath and going
 * by way of the pilot's side, the top, and the front. Every section of a body has as many points.
 */
export interface Section {
  x: number
  pts: [number, number][]
  /** How far it is turned towards the pilot: mm nearer the middle for each mm its points lie aft of `zc`. */
  k?: number
  zc?: number
}

/** A smooth value through four neighbours (Catmull-Rom). */
const cr = (a: number, b: number, c: number, d: number, f: number) => b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)))

/** A body through cross-sections, smooth along x and round. `t` runs 0..1 along it, `u` over the points. */
export class Body {
  /** `straight`: from one section to the next in straight lines, for a body with sections close together at its ends. */
  constructor(private readonly s: Section[], private readonly straight = false) {}

  /** How far along the body `x` is (before the turn `k`). */
  at(x: number): number {
    let [lo, hi] = [0, 1]
    for (let i = 0; i < 30; i++) {
      const m = (lo + hi) / 2
      if (this.lerp(m, (q) => q.x) < x) lo = m
      else hi = m
    }
    return (lo + hi) / 2
  }

  private lerp(t: number, get: (s: Section) => number): number {
    const n = this.s.length
    const v = Math.max(0, Math.min(1, t)) * (n - 1)
    const i = Math.min(n - 2, Math.floor(v))
    const g = (j: number) => get(this.s[Math.max(0, Math.min(n - 1, j))])
    if (this.straight) return g(i) + (g(i + 1) - g(i)) * (v - i)
    return cr(g(i - 1), g(i), g(i + 1), g(i + 2), v - i)
  }

  point(t: number, u: number): THREE.Vector3 {
    const n = this.s[0].pts.length
    const j = Math.floor(u)
    const c = (axis: 0 | 1) => {
      const g = (d: number) => this.lerp(t, (q) => q.pts[(((j + d) % n) + n) % n][axis])
      return cr(g(-1), g(0), g(1), g(2), u - j)
    }
    const z = c(0)
    const turn = this.lerp(t, (q) => (q.k ?? 0) * (z - (q.zc ?? 0)))
    return new THREE.Vector3(this.lerp(t, (q) => q.x) - turn, c(1), z)
  }

  /** The direction out of the surface. */
  normal(t: number, u: number): THREE.Vector3 {
    const along = this.point(Math.min(1, t + 0.004), u).sub(this.point(Math.max(0, t - 0.004), u))
    const about = this.point(t, u + 0.04).sub(this.point(t, u - 0.04))
    return along.cross(about).normalize()
  }

  /** The closed body. */
  geometry(along = 48, about = 72): THREE.BufferGeometry {
    const n = this.s[0].pts.length
    const ring = (t: number) => Array.from({ length: about + 1 }, (_, j) => this.point(t, n - (j / about) * n))
    const pos: number[] = []
    for (let i = 0; i <= along; i++) for (const p of ring(i / along)) pos.push(p.x, p.y, p.z)
    const idx: number[] = []
    // The ends, on vertices of their own so that their edge stays crisp.
    for (const [t, flip] of [[0, true], [1, false]] as const) {
      const r = ring(t)
      const c = pos.length / 3
      const mid = r.slice(1).reduce((m, p) => m.add(p), new THREE.Vector3()).divideScalar(about)
      for (const p of [mid, ...r]) pos.push(p.x, p.y, p.z)
      for (let j = 0; j < about; j++) idx.push(c, ...(flip ? [c + 2 + j, c + 1 + j] : [c + 1 + j, c + 2 + j]))
    }
    return gridGeometry(pos, along + 1, about + 1, idx)
  }

  /**
   * A piece laid on the body from x0 to x1, and over the points `span` gives for each place along it
   * (v = 0..1): a rubber insert, its ribs `pitch` points apart and cut off square by its outline, or a
   * flat plate or line with none. `rise` mm proud.
   */
  patch(x0: number, x1: number, span: (v: number) => [number, number], pitch = 0, rise = 0.8): THREE.BufferGeometry {
    const [t0, t1] = [this.at(x0), this.at(x1)]
    const cols = 40
    const [lo, hi] = span(0.5)
    const rows = pitch ? Math.ceil(((hi - lo) / pitch) * 8) : 10
    const pos: number[] = []
    for (let i = 0; i <= cols; i++) {
      // The outermost columns and rows are hair-thin, so that the ribs end on a crisp edge.
      const v = i === 0 ? 0 : i === cols ? 1 : 0.004 + (0.992 * (i - 1)) / (cols - 2)
      const [a, b] = span(v)
      for (let j = rows; j >= 0; j--) {
        const edge = i === 0 || i === cols || j === 0 || j === rows
        const w = j === 0 ? 0 : j === rows ? 1 : 0.004 + (0.992 * (j - 1)) / (rows - 2)
        const u = a + (b - a) * w
        const off = edge ? -0.6 : rise + (pitch ? 0.4 * Math.cos((u / pitch) * Math.PI * 2) : 0)
        const t = t0 + (t1 - t0) * v
        const p = this.point(t, u).addScaledVector(this.normal(t, u), off)
        pos.push(p.x, p.y, p.z)
      }
    }
    return gridGeometry(pos, cols + 1, rows + 1)
  }
}

/** A span with rounded corners, from `a` to `b` round the body. */
export const rounded = (a: number, b: number, corner = 14) => (v: number): [number, number] => {
  const half = ((b - a) / 2) * (1 - Math.abs(2 * v - 1) ** corner * 0.22)
  const mid = (a + b) / 2
  return [mid - half, mid + half]
}

function gridGeometry(pos: number[], cols: number, rows: number, idx: number[] = []): THREE.BufferGeometry {
  for (let i = 0; i < cols - 1; i++)
    for (let j = 0; j < rows - 1; j++) {
      const a = i * rows + j
      idx.push(a, a + 1, a + rows, a + 1, a + rows + 1, a + rows)
    }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

export class StecsKit extends Kit {
  /** A solid with the outline [z, y] seen from the side, `w` wide and centred on x = 0. */
  prism(key: string, outline: [number, number][], w: number, bevel = 1.5): THREE.BufferGeometry {
    return this.geo(`prism:${key}`, () => {
      const g = new THREE.ExtrudeGeometry(new THREE.Shape(outline.map(([z, y]) => new THREE.Vector2(z, y))), {
        depth: w - 2 * bevel,
        bevelEnabled: true,
        bevelThickness: bevel,
        bevelSize: bevel,
        bevelOffset: -bevel,
        bevelSegments: 2,
      })
      g.translate(0, 0, -(w - 2 * bevel) / 2)
      g.applyMatrix4(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-1, 0, 0)))
      return toCreasedNormals(g, 0.6)
    })
  }

  /** A solid with the outline [x, z] seen from above, from y = 0 up to `h`, its edges rounded by `bevel`. */
  plan(key: string, outline: THREE.Shape | [number, number][], h: number, bevel = 1.5): THREE.BufferGeometry {
    return this.geo(`plan:${key}`, () => {
      const shape = outline instanceof THREE.Shape ? outline : new THREE.Shape(outline.map(([x, z]) => new THREE.Vector2(x, -z)))
      const g = new THREE.ExtrudeGeometry(shape, { depth: h - 2 * bevel, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 3, curveSegments: 10 })
      g.translate(0, 0, bevel)
      g.rotateX(-Math.PI / 2)
      return g
    })
  }

  /** A slab `w` by `d` seen from above, its corners rounded by `r`, standing on y = 0. */
  slab(w: number, h: number, d: number, r: number, bevel = 1): THREE.BufferGeometry {
    const s = new THREE.Shape()
    const [x, z] = [w / 2, d / 2]
    s.moveTo(-x + r, -z).lineTo(x - r, -z).quadraticCurveTo(x, -z, x, -z + r).lineTo(x, z - r).quadraticCurveTo(x, z, x - r, z)
    s.lineTo(-x + r, z).quadraticCurveTo(-x, z, -x, z - r).lineTo(-x, -z + r).quadraticCurveTo(-x, -z, -x + r, -z)
    return this.plan(`slab:${w}:${h}:${d}:${r}:${bevel}`, s, h, bevel)
  }

  at(geo: THREE.BufferGeometry, kind: Parameters<Kit['mesh']>[1], parent: THREE.Object3D, x: number, y: number, z: number): THREE.Mesh {
    const m = this.mesh(geo, kind, parent)
    m.position.set(x, y, z)
    return m
  }

  /** A wheel seen edge on: its axle along x, `r` mm in radius, ribbed. */
  wheel(parent: THREE.Object3D, r: number, w: number, ribs: number, kind: Parameters<Kit['mesh']>[1]): THREE.Mesh {
    const m = this.mesh(this.knurl(r, w, ribs, 0.09, 0.08), kind, parent)
    m.rotation.z = Math.PI / 2
    m.position.x = w / 2
    return m
  }
}

/** A group on a surface at `pos`: +Y along `normal`, -Z along `up`. */
export function seat(parent: THREE.Object3D, name: string, pos: V3, normal: V3 = [0, 1, 0], up: V3 = [0, 0, -1]): THREE.Group {
  const g = new THREE.Group()
  g.name = name
  g.position.set(...pos)
  const y = new THREE.Vector3(...normal).normalize()
  const u = new THREE.Vector3(...up)
  u.addScaledVector(y, -u.dot(y)).normalize()
  g.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(u, y), y, u.clone().negate()))
  parent.add(g)
  return g
}

/** The part of a control that moves, inside its seat. */
export function cap(parent: THREE.Object3D, y = 0): THREE.Group {
  const g = new THREE.Group()
  g.name = 'cap'
  g.position.y = y
  parent.add(g)
  return g
}

/**
 * Printed lettering lying on a seat, `h` mm high. `mirrored`: the part it is on is shown mirrored, so
 * the print is turned over to read the right way round. Nothing where there is no canvas (tests).
 */
export function print(parent: THREE.Object3D, text: string, h: number, x: number, z: number, o: { mirrored?: boolean; color?: string; y?: number; turn?: number } = {}): void {
  if (!hasCanvas()) return
  const px = 64
  const c = document.createElement('canvas')
  const font = `600 ${px * 0.78}px "Segoe UI", Arial, sans-serif`
  let ctx = c.getContext('2d')
  if (!ctx) return
  ctx.font = font
  c.width = Math.ceil(ctx.measureText(text).width + 8)
  c.height = px
  ctx = c.getContext('2d')!
  ctx.font = font
  ctx.fillStyle = o.color ?? '#dfe3e6'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, c.width / 2, px / 2)
  sheet(parent, c, (h * c.width) / px, h, x, z, o)
}

/** The black and white stripes of a safety lid, with its legend. */
export function stripes(parent: THREE.Object3D, text: string, w: number, d: number, y: number, z: number): void {
  if (!hasCanvas()) return
  const c = document.createElement('canvas')
  c.width = 128
  c.height = Math.round((128 * d) / w)
  const ctx = c.getContext('2d')
  if (!ctx) return
  ctx.fillStyle = '#e8e8e6'
  ctx.fillRect(0, 0, c.width, c.height)
  ctx.strokeStyle = '#101112'
  ctx.lineWidth = 11
  for (let x = -c.height; x < c.width + c.height; x += 25) {
    ctx.beginPath()
    ctx.moveTo(x, c.height)
    ctx.lineTo(x + c.height, 0)
    ctx.stroke()
  }
  ctx.fillStyle = '#e8e8e6'
  ctx.fillRect(18, c.height / 2 - 12, 92, 24)
  ctx.fillStyle = '#101112'
  ctx.font = '700 22px "Segoe UI", Arial, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, 64, c.height / 2)
  sheet(parent, c, w, d, 0, z, { y })
}

function sheet(parent: THREE.Object3D, c: HTMLCanvasElement, w: number, d: number, x: number, z: number, o: { mirrored?: boolean; y?: number; turn?: number }): void {
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  const g = new THREE.PlaneGeometry(w, d)
  g.rotateX(-Math.PI / 2)
  if (o.turn) g.rotateY(o.turn)
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2 }))
  m.name = 'print'
  m.position.set(x, o.y ?? 0.3, z)
  if (o.mirrored) m.scale.x = -1
  parent.add(m)
}
