// Modelling kit for the VKB stick: materials, canvas textures and geometry helpers.
// The stick is modelled in millimetres (x right as seen by the pilot, y up from the table,
// +z towards the pilot); stick.ts scales the whole thing to 100 mm = 1 unit.
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js'

export type V2 = [number, number]

export const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)

// ------------------------------------------------------------------ textures

function rng(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

export function smooth(e0: number, e1: number, x: number) {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)))
  return t * t * (3 - 2 * t)
}

function canvasTex(data: Uint8ClampedArray, W: number, H: number, srgb: boolean, repeat = false) {
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  c.getContext('2d')!.putImageData(new ImageData(data as unknown as Uint8ClampedArray<ArrayBuffer>, W, H), 0, 0)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
  t.anisotropy = 4
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping
  return t
}

/** Height field (0..1) -> tangent-space normal map. */
function normalTex(h: Float32Array, W: number, H: number, k: number, repeat = false) {
  const out = new Uint8ClampedArray(W * H * 4)
  const at = (x: number, y: number) => h[((y + H) % H) * W + ((x + W) % W)]
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      let nx = (at(x - 1, y) - at(x + 1, y)) * k
      let ny = (at(x, y + 1) - at(x, y - 1)) * k
      let nz = 1
      const l = Math.hypot(nx, ny, nz)
      nx /= l
      ny /= l
      nz /= l
      const i = (y * W + x) * 4
      out[i] = (nx * 0.5 + 0.5) * 255
      out[i + 1] = (ny * 0.5 + 0.5) * 255
      out[i + 2] = (nz * 0.5 + 0.5) * 255
      out[i + 3] = 255
    }
  return canvasTex(out, W, H, false, repeat)
}

function stippleField(W: number, H: number, n: number, seed: number, rMin = 0.8, rMax = 1.9) {
  const f = new Float32Array(W * H)
  const rnd = rng(seed)
  for (let i = 0; i < n; i++) {
    const x = Math.floor(rnd() * W)
    const y = Math.floor(rnd() * H)
    const r = rMin + rnd() * (rMax - rMin)
    const R = Math.ceil(r)
    for (let dy = -R; dy <= R; dy++)
      for (let dx = -R; dx <= R; dx++) {
        const d2 = (dx * dx + dy * dy) / (r * r)
        if (d2 >= 1) continue
        const j = ((y + dy + H) % H) * W + ((x + dx + W) % W)
        f[j] = Math.max(f[j], 1 - d2)
      }
  }
  return f
}

/**
 * Grip body maps in the body loft's UV space: u = angle around the grip (0 right side, 0.25 rear,
 * 0.5 left, 0.75 front), v = height from GRIP_V.y0 to GRIP_V.y1 (mm).
 */
export const GRIP_V = { y0: 100, y1: 256 }

function gripMaps() {
  const W = 512
  const H = 512
  const st = stippleField(W, H, 30000, 11)
  const h = new Float32Array(W * H)
  const rough = new Uint8ClampedArray(W * H * 4)
  const col = new Uint8ClampedArray(W * H * 4)
  for (let py = 0; py < H; py++) {
    const y = GRIP_V.y1 - ((py + 0.5) / H) * (GRIP_V.y1 - GRIP_V.y0)
    for (let px = 0; px < W; px++) {
      const u = (px + 0.5) / W
      const i = py * W + px
      // angular distance (in turns) to the rear centre / sides
      const du = (c: number) => Math.min(Math.abs(u - c), 1 - Math.abs(u - c))
      // rear rib slots: two columns of short horizontal slots either side of the seam, low on the back
      let rib = 0
      if (y > 118 && y < 176) {
        const off = du(0.25)
        const inCol = (off > 0.012 && off < 0.07) || (off > 0.078 && off < 0.11)
        const pitch = 4.2
        const ph = ((y - 118) % pitch) / pitch
        if (inCol && ph < 0.42) rib = 1 * smooth(118, 124, y) * (1 - smooth(170, 176, y))
      }
      // stippled side panels (right side: two patches; left side: one large patch)
      const sideR = du(0.0)
      const sideL = du(0.5)
      const patch =
        (1 - smooth(0.09, 0.11, sideR)) * smooth(152, 156, y) * (1 - smooth(204, 208, y)) +
        (1 - smooth(0.1, 0.12, sideR)) * smooth(118, 122, y) * (1 - smooth(147, 151, y)) +
        (1 - smooth(0.1, 0.12, sideL)) * smooth(118, 122, y) * (1 - smooth(150, 154, y))
      const p = Math.min(1, patch)
      // vertical parting seam on the back
      const seam = du(0.25) < 0.003 ? 1 : 0
      // finger ridges on the front, below the trigger
      const fr = 1 - smooth(0.08, 0.13, du(0.75))
      const finger = y > 128 && y < 196 ? fr * (0.5 + 0.5 * Math.cos(((y - 128) / 22.7) * Math.PI * 2)) * 0.6 : 0
      h[i] = p * (0.25 + 0.75 * st[i]) * 0.8 - rib * 0.9 - seam * 0.8 + finger
      const r = 0.55 + p * 0.3 + rib * 0.1
      rough[i * 4] = rough[i * 4 + 1] = rough[i * 4 + 2] = Math.round(r * 255)
      rough[i * 4 + 3] = 255
      const c = 21 - p * 4 - rib * 12 - seam * 14 + st[i] * p * 4
      col[i * 4] = c
      col[i * 4 + 1] = c + 1
      col[i * 4 + 2] = c + 3
      col[i * 4 + 3] = 255
    }
  }
  return { normal: normalTex(h, W, H, 2.5), rough: canvasTex(rough, W, H, false), color: canvasTex(col, W, H, true) }
}

/** Fine stipple normal map (palm rest pad, rubber-ish surfaces); repeats. */
function stippleNormal() {
  const W = 256
  return normalTex(stippleField(W, W, 9000, 5, 0.9, 2.2), W, W, 2.2, true)
}

/** Diamond knurl (A1 cap): a grid of square pyramids. */
function knurlNormal() {
  const W = 128
  const h = new Float32Array(W * W)
  const n = 8
  for (let y = 0; y < W; y++)
    for (let x = 0; x < W; x++) {
      const fx = ((x / W) * n) % 1
      const fy = ((y / W) * n) % 1
      h[y * W + x] = 1 - Math.max(Math.abs(fx - 0.5), Math.abs(fy - 0.5)) * 2
    }
  return normalTex(h, W, W, 6)
}

// ----------------------------------------------------------------- materials

export interface Mats {
  /** Grip body: charcoal satin plastic with ribs/stipple in its maps (body loft UVs). */
  body: THREE.MeshPhysicalMaterial
  /** Head shell: dark gunmetal satin. */
  shell: THREE.MeshPhysicalMaterial
  /** Faceplate / bezels: dark grey matte. */
  face: THREE.MeshStandardMaterial
  /** Black control plastic (hat caps, rapid-fire lever). */
  cap: THREE.MeshPhysicalMaterial
  /** Recess / shadowed holes. */
  hole: THREE.MeshStandardMaterial
  /** Orange-red trigger and A2. */
  red: THREE.MeshPhysicalMaterial
  /** Light grey (C1, B1, D1). */
  light: THREE.MeshPhysicalMaterial
  /** Mid grey base controls and palm pad. */
  grey: THREE.MeshPhysicalMaterial
  /** Base shell: black matte ABS. */
  base: THREE.MeshPhysicalMaterial
  /** Steel base plate. */
  plate: THREE.MeshStandardMaterial
  /** Bright screws, shaft. */
  metal: THREE.MeshStandardMaterial
  /** LED windows. */
  led: THREE.MeshStandardMaterial
  /** Map-only resources shared by clones. */
  maps: { stipple: THREE.Texture; knurl: THREE.Texture }
  /** Moulded / printed legend on a transparent plane, w x h mm. */
  legend: (text: string, w: number, h: number, o?: LegendOpts) => THREE.Mesh
}

export interface LegendOpts {
  color?: string
  font?: string
  /** Draw a rounded frame around the text (the moulded "A1" boxes). */
  frame?: boolean
  opacity?: number
}

export function makeMats(): Mats {
  const g = gripMaps()
  const stipple = stippleNormal()
  const knurl = knurlNormal()
  const body = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: g.color,
    roughness: 1,
    roughnessMap: g.rough,
    normalMap: g.normal,
    normalScale: new THREE.Vector2(0.9, 0.9),
    metalness: 0,
    sheen: 0.25,
    sheenRoughness: 0.5,
    sheenColor: new THREE.Color(0x5a606a),
  })
  // head shell: near-black charcoal, a shade lighter and more satin than the grip body
  const shell = new THREE.MeshPhysicalMaterial({
    color: 0x2a2b2e,
    roughness: 0.4,
    metalness: 0.25,
    clearcoat: 0.25,
    clearcoatRoughness: 0.45,
    sheen: 0.3,
    sheenRoughness: 0.45,
    sheenColor: new THREE.Color(0x7c8490),
  })
  const face = new THREE.MeshStandardMaterial({ color: 0x232427, roughness: 0.48, metalness: 0.3 })
  const cap = new THREE.MeshPhysicalMaterial({
    color: 0x141518,
    roughness: 0.5,
    metalness: 0.05,
    sheen: 0.3,
    sheenRoughness: 0.5,
    sheenColor: new THREE.Color(0x707884),
  })
  const hole = new THREE.MeshStandardMaterial({ color: 0x060708, roughness: 0.9, metalness: 0 })
  const red = new THREE.MeshPhysicalMaterial({ color: 0xe0441c, roughness: 0.42, metalness: 0, clearcoat: 0.3, clearcoatRoughness: 0.4 })
  const light = new THREE.MeshPhysicalMaterial({ color: 0xd2d2cc, roughness: 0.5, metalness: 0, sheen: 0.2 })
  const grey = new THREE.MeshPhysicalMaterial({ color: 0x63666a, roughness: 0.55, metalness: 0, sheen: 0.2 })
  const base = new THREE.MeshPhysicalMaterial({
    color: 0x0c0d0f,
    roughness: 0.58,
    metalness: 0,
    sheen: 0.25,
    sheenRoughness: 0.5,
    sheenColor: new THREE.Color(0x6a7280),
  })
  const plate = new THREE.MeshStandardMaterial({ color: 0x18191c, roughness: 0.45, metalness: 0.6 })
  const metal = new THREE.MeshStandardMaterial({ color: 0xa8abb0, roughness: 0.3, metalness: 0.9 })
  const led = new THREE.MeshStandardMaterial({ color: 0x8fa6bd, roughness: 0.3, emissive: 0x2a3a4c, emissiveIntensity: 0.6 })

  const legend = (text: string, w: number, h: number, o: LegendOpts = {}) => {
    const c = document.createElement('canvas')
    const ppm = 24 // pixels per mm
    c.width = Math.max(16, Math.round(w * ppm))
    c.height = Math.max(16, Math.round(h * ppm))
    const x = c.getContext('2d')!
    x.clearRect(0, 0, c.width, c.height)
    x.fillStyle = o.color ?? '#b9bec6'
    x.strokeStyle = o.color ?? '#b9bec6'
    if (o.frame) {
      x.lineWidth = Math.max(2, c.height * 0.08)
      const p = x.lineWidth
      const r = c.height * 0.25
      x.beginPath()
      x.roundRect(p, p, c.width - p * 2, c.height - p * 2, r)
      x.stroke()
    }
    x.font = o.font ?? `600 ${Math.round(c.height * (o.frame ? 0.62 : 0.8))}px "Segoe UI", Arial, sans-serif`
    x.textAlign = 'center'
    x.textBaseline = 'middle'
    x.fillText(text, c.width / 2, c.height / 2 + c.height * 0.04)
    const t = new THREE.CanvasTexture(c)
    t.colorSpace = THREE.SRGBColorSpace
    t.anisotropy = 4
    const m = new THREE.MeshBasicMaterial({
      map: t,
      transparent: true,
      opacity: o.opacity ?? 0.7,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m)
    plane.name = `legend-${text}`
    return plane
  }

  return { body, shell, face, cap, hole, red, light, grey, base, plate, metal, led, maps: { stipple, knurl }, legend }
}

// ------------------------------------------------------------ geometry utils

/** Mesh with its own material instance (the viewer tints per control). */
export function mk(geo: THREE.BufferGeometry, mat: THREE.Material, name?: string): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat.clone())
  m.castShadow = true
  m.receiveShadow = true
  if (name) m.name = name
  return m
}

/** Closed smooth outline through control points (centripetal Catmull-Rom), n samples. */
export function smoothOutline(pts: V2[], n: number): THREE.Vector2[] {
  const curve = new THREE.CatmullRomCurve3(
    pts.map(([x, y]) => new THREE.Vector3(x, y, 0)),
    true,
    'centripetal',
  )
  return curve.getSpacedPoints(n).slice(0, n).map((p) => new THREE.Vector2(p.x, p.y))
}

/** Offset a closed polygon inwards by d. */
export function inset(poly: THREE.Vector2[], d: number): THREE.Vector2[] {
  const n = poly.length
  const area = poly.reduce((a, p, i) => a + (p.x * poly[(i + 1) % n].y - poly[(i + 1) % n].x * p.y), 0)
  const s = area > 0 ? 1 : -1
  return poly.map((p, i) => {
    const a = poly[(i - 1 + n) % n]
    const b = poly[(i + 1) % n]
    const t = new THREE.Vector2().subVectors(b, a).normalize()
    return p.clone().addScaledVector(new THREE.Vector2(-t.y, t.x).multiplyScalar(s), d)
  })
}

export function roundedRect(w: number, h: number, r: number, cx = 0, cy = 0): THREE.Shape {
  const s = new THREE.Shape()
  const x = cx - w / 2
  const y = cy - h / 2
  r = Math.min(r, w / 2, h / 2)
  s.moveTo(x + r, y)
  s.lineTo(x + w - r, y)
  s.quadraticCurveTo(x + w, y, x + w, y + r)
  s.lineTo(x + w, y + h - r)
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h)
  s.lineTo(x + r, y + h)
  s.quadraticCurveTo(x, y + h, x, y + h - r)
  s.lineTo(x, y + r)
  s.quadraticCurveTo(x, y, x + r, y)
  return s
}

export function circlePath(r: number, cx: number, cy: number, seg = 28): THREE.Path {
  const p = new THREE.Path()
  for (let i = 0; i < seg; i++) {
    const a = (-i / seg) * Math.PI * 2
    const fn = i === 0 ? 'moveTo' : 'lineTo'
    p[fn](cx + Math.cos(a) * r, cy + Math.sin(a) * r)
  }
  p.closePath()
  return p
}

export interface BevelOpts {
  depth: number
  bevel: number
  bevelThickness?: number
  segments?: number
  curveSegments?: number
  crease?: number
}

/** Extrude a shape along +Z, centred on z = 0, rounded bevel, creased normals. */
export function extrude(shape: THREE.Shape, o: BevelOpts): THREE.BufferGeometry {
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: o.depth,
    bevelEnabled: o.bevel > 0,
    bevelSize: o.bevel,
    bevelThickness: o.bevelThickness ?? o.bevel,
    bevelSegments: o.segments ?? 3,
    curveSegments: o.curveSegments ?? 8,
    steps: 1,
  })
  g.translate(0, 0, -o.depth / 2)
  return creased(g, o.crease ?? 40)
}

/** Extrude a side profile given as (z, y) points across X with total width w (centred on x = 0). */
export function sideExtrude(pts: V2[], w: number, bevel: number, samples = 48, crease = 45): THREE.BufferGeometry {
  const raw = samples > 0 ? smoothOutline(pts, samples) : pts.map(([x, y]) => new THREE.Vector2(x, y))
  const outline = inset(raw, bevel)
  const g = extrude(new THREE.Shape(outline), { depth: Math.max(0.05, w - bevel * 2), bevel, segments: 3, curveSegments: 2, crease })
  // shape x = z, shape y = y, extrusion = x
  g.rotateY(-Math.PI / 2)
  return g
}

export function creased(g: THREE.BufferGeometry, deg = 40): THREE.BufferGeometry {
  g.deleteAttribute('normal')
  const out = toCreasedNormals(g, THREE.MathUtils.degToRad(deg))
  if (out !== g) g.dispose()
  return out
}

export function deform(g: THREE.BufferGeometry, fn: (v: THREE.Vector3) => void): THREE.BufferGeometry {
  const p = g.getAttribute('position') as THREE.BufferAttribute
  const v = new THREE.Vector3()
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i)
    fn(v)
    p.setXYZ(i, v.x, v.y, v.z)
  }
  p.needsUpdate = true
  return g
}

/** Lathe around Y from (radius, y) pairs. */
export function lathe(pts: V2[], seg = 32): THREE.BufferGeometry {
  return new THREE.LatheGeometry(
    pts.map(([r, y]) => new THREE.Vector2(Math.max(r, 0.0001), y)),
    seg,
  )
}

/** Cylinder along Y with ridges (alternating radius), centred on y = 0. */
export function knurled(r: number, h: number, ridges: number, depth: number, chamfer = 0.6): THREE.BufferGeometry {
  const seg = ridges * 2
  const g = lathe(
    [
      [0, -h / 2],
      [r - chamfer, -h / 2],
      [r, -h / 2 + chamfer],
      [r, h / 2 - chamfer],
      [r - chamfer, h / 2],
      [0, h / 2],
    ],
    seg,
  )
  const p = g.getAttribute('position') as THREE.BufferAttribute
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i)
    const z = p.getZ(i)
    const rad = Math.hypot(x, z)
    if (rad < r - chamfer * 1.5) continue
    const k = Math.round((Math.atan2(z, x) / (Math.PI * 2)) * seg)
    if (((k % 2) + 2) % 2 === 1) {
      const s = (rad - depth) / rad
      p.setXYZ(i, x * s, p.getY(i), z * s)
    }
  }
  return creased(g, 35)
}

export function rbox(w: number, h: number, d: number, r: number, seg = 3): THREE.BufferGeometry {
  return new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2, h / 2, d / 2) * 0.999)
}

/**
 * Loft through rings of points (each ring the same length, in order around the section).
 * Rings are closed (the seam is duplicated for UVs and its normals averaged). u runs around the
 * ring, v along the rings (or the explicit vs). Caps the first/last ring with a fan if asked.
 */
export function loft(rings: THREE.Vector3[][], o: { capStart?: boolean; capEnd?: boolean; vs?: number[]; us?: number[] } = {}): THREE.BufferGeometry {
  const R = rings.length
  const N = rings[0].length
  const pos: number[] = []
  const uv: number[] = []
  const idx: number[] = []
  for (let j = 0; j < R; j++)
    for (let i = 0; i <= N; i++) {
      const p = rings[j][i % N]
      pos.push(p.x, p.y, p.z)
      uv.push(o.us ? (i === N ? 1 : o.us[i]) : i / N, o.vs ? o.vs[j] : j / (R - 1))
    }
  const at = (j: number, i: number) => j * (N + 1) + i
  for (let j = 0; j < R - 1; j++)
    for (let i = 0; i < N; i++) {
      idx.push(at(j, i), at(j + 1, i), at(j, i + 1))
      idx.push(at(j, i + 1), at(j + 1, i), at(j + 1, i + 1))
    }
  const cap = (j: number, flip: boolean) => {
    const c = new THREE.Vector3()
    rings[j].forEach((p) => c.add(p))
    c.divideScalar(N)
    const ci = pos.length / 3
    pos.push(c.x, c.y, c.z)
    uv.push(0.5, o.vs ? o.vs[j] : j / (R - 1))
    for (let i = 0; i < N; i++) {
      if (flip) idx.push(ci, at(j, i + 1), at(j, i))
      else idx.push(ci, at(j, i), at(j, i + 1))
    }
  }
  if (o.capStart) cap(0, false)
  if (o.capEnd) cap(R - 1, true)
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex(idx)
  g.computeVertexNormals()
  // make the winding face outwards: compare a mid-ring normal with the direction from the ring centre
  const n = g.getAttribute('normal') as THREE.BufferAttribute
  const jm = Math.floor(R / 2)
  const cm = new THREE.Vector3()
  rings[jm].forEach((p) => cm.add(p))
  cm.divideScalar(N)
  let dot = 0
  for (let i = 0; i < N; i++) {
    const k = at(jm, i)
    dot += new THREE.Vector3(n.getX(k), n.getY(k), n.getZ(k)).dot(rings[jm][i].clone().sub(cm))
  }
  if (dot < 0) {
    const ix = g.getIndex()!.array as Uint32Array | Uint16Array
    for (let t = 0; t < ix.length; t += 3) {
      const a = ix[t + 1]
      ix[t + 1] = ix[t + 2]
      ix[t + 2] = a
    }
    g.computeVertexNormals()
  }
  // weld the seam normals
  const nn = g.getAttribute('normal') as THREE.BufferAttribute
  for (let j = 0; j < R; j++) {
    const a = at(j, 0)
    const b = at(j, N)
    const v = new THREE.Vector3(nn.getX(a) + nn.getX(b), nn.getY(a) + nn.getY(b), nn.getZ(a) + nn.getZ(b)).normalize()
    nn.setXYZ(a, v.x, v.y, v.z)
    nn.setXYZ(b, v.x, v.y, v.z)
  }
  return g
}

/** Group placed at `point` whose local +Y is `normal` and local +Z leans towards `upHint`. */
export function frameAt(name: string, point: THREE.Vector3, normal: THREE.Vector3, upHint = V(0, 1, 0)): THREE.Group {
  const y = normal.clone().normalize()
  let z = upHint.clone().addScaledVector(y, -upHint.dot(y))
  if (z.lengthSq() < 1e-6) z = V(0, 0, 1).addScaledVector(y, -y.z)
  z.normalize()
  const x = new THREE.Vector3().crossVectors(y, z).normalize()
  const g = new THREE.Group()
  g.name = name
  g.position.copy(point)
  g.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z))
  return g
}

/** Place a legend plane at p facing n, with its text "up" towards upHint. */
export function stick(plane: THREE.Object3D, p: THREE.Vector3, n: THREE.Vector3, upHint = V(0, 1, 0), lift = 0.15) {
  const f = frameAt('', p.clone().addScaledVector(n.clone().normalize(), lift), n, upHint)
  // PlaneGeometry faces +Z. Map plane x -> frame -x (frame x points to the reader's left),
  // plane y (text up) -> frame +z, plane normal -> frame +y.
  plane.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(V(-1, 0, 0), V(0, 0, 1), V(0, 1, 0)))
  f.add(plane)
  return f
}
