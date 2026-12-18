// Materials, generated textures and small geometry helpers for the mouse model. The textures are
// plain data (no canvas), so the model builds the same in the browser and under vitest.
import * as THREE from 'three'
import { clamp, skinY, smooth } from './shape'

// ------------------------------------------------------------------ textures

/** Plan rectangle (mm) the body's UVs and the wave texture cover. */
export const PLAN = { x0: -46, x1: 46, z0: -66, z1: 66 }

function dataTexture(data: Uint8Array, w: number, h: number, srgb: boolean) {
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat)
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
  t.magFilter = THREE.LinearFilter
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.anisotropy = 4
  t.needsUpdate = true
  return t
}

/**
 * The moulded bands of the rubber skin: shallow overlapping scales that cross the thumb rest on a
 * slant and wrap round the tail and the right flank, like the cuts of a stack of tilted planes
 * through the body. Height 0..1 at a plan position.
 */
function waveHeight(x: number, z: number): number {
  const y = skinY(x, z)
  // low on the flanks and the thumb rest only; never on the buttons or the top of the palm
  const where = (1 - smooth(20, 32, y)) * (x < -17 ? smooth(-21, -15, z) : smooth(-6, 10, z))
  if (where <= 0) return 0
  // not where the skin is close to upright: seen from above the bands would crowd into a few texels
  const steep = Math.hypot(skinY(x + 0.5, z) - skinY(x - 0.5, z), skinY(x, z + 0.5) - skinY(x, z - 0.5))
  const fade = 1 - smooth(1.6, 3, steep)
  if (fade <= 0) return 0
  const band = (y + 0.5 * z - 0.15 * x) / 3.6
  const f = band - Math.floor(band)
  // a shallow ramp with a soft step back down
  const scale = f < 0.7 ? f / 0.7 : 0.5 + 0.5 * Math.cos(((f - 0.7) / 0.3) * Math.PI)
  return scale * where * fade
}

function waveNormalMap(): THREE.DataTexture {
  const W = 512
  const H = 512
  const h = new Float32Array(W * H)
  for (let j = 0; j < H; j++) {
    const z = PLAN.z0 + ((j + 0.5) / H) * (PLAN.z1 - PLAN.z0)
    for (let i = 0; i < W; i++) h[j * W + i] = waveHeight(PLAN.x0 + ((i + 0.5) / W) * (PLAN.x1 - PLAN.x0), z)
  }
  const out = new Uint8Array(W * H * 4)
  const at = (i: number, j: number) => h[clamp(j, 0, H - 1) * W + clamp(i, 0, W - 1)]
  const k = 1.1
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      let nx = (at(i - 1, j) - at(i + 1, j)) * k
      let ny = (at(i, j - 1) - at(i, j + 1)) * k
      const l = Math.hypot(nx, ny, 1)
      nx /= l
      ny /= l
      const o = (j * W + i) * 4
      out[o] = (nx * 0.5 + 0.5) * 255
      out[o + 1] = (ny * 0.5 + 0.5) * 255
      out[o + 2] = (1 / l) * 0.5 * 255 + 127.5
      out[o + 3] = 255
    }
  return dataTexture(out, W, H, false)
}

// ------------------------------------------------------------------ materials

export interface MouseMats {
  /** Graphite soft-touch skin: hump, flanks, thumb rest. Carries the wave bands. */
  shell: THREE.MeshPhysicalMaterial
  /** Lighter grey hard plastic: chin, underside, the band round the tail. */
  base: THREE.MeshPhysicalMaterial
  /** Main button plates: the same graphite, a shade smoother. */
  plate: THREE.MeshPhysicalMaterial
  /** Machined steel of the two wheels (knurled part). */
  steel: THREE.MeshStandardMaterial
  /** Polished steel of the wheels' grooves. */
  polished: THREE.MeshStandardMaterial
  /** Gaps, the wheel slot, the charging port. */
  dark: THREE.MeshStandardMaterial
  /** Smooth dark panel the thumb wheel and battery light sit in. */
  panel: THREE.MeshPhysicalMaterial
  /** Back / forward and mode-shift buttons. */
  button: THREE.MeshPhysicalMaterial
  /** Battery light. */
  led: THREE.MeshStandardMaterial
  textures: THREE.Texture[]
}

const SHELL_COLOR = 0x25262a
const BASE_COLOR = 0x4d5055
/** Base colour over shell colour per channel (linear): the shell's vertex colour where the base shows. */
export const BASE_OVER_SHELL: readonly number[] = (() => {
  const s = new THREE.Color(SHELL_COLOR)
  const b = new THREE.Color(BASE_COLOR)
  return [b.r / s.r, b.g / s.g, b.b / s.b]
})()

export function makeMats(): MouseMats {
  const waves = waveNormalMap()
  const sheen = { sheen: 0.18, sheenRoughness: 0.6, sheenColor: new THREE.Color(0x6c6f74) }
  const shell = new THREE.MeshPhysicalMaterial({
    color: SHELL_COLOR,
    vertexColors: true,
    roughness: 0.8,
    metalness: 0,
    normalMap: waves,
    normalScale: new THREE.Vector2(0.5, 0.5),
    ...sheen,
  })
  const base = new THREE.MeshPhysicalMaterial({ color: BASE_COLOR, roughness: 0.5, metalness: 0.3 })
  const plate = new THREE.MeshPhysicalMaterial({ color: 0x27282c, roughness: 0.68, metalness: 0, ...sheen })
  const steel = new THREE.MeshStandardMaterial({ color: 0xc4c7cc, roughness: 0.32, metalness: 1 })
  const polished = new THREE.MeshStandardMaterial({ color: 0xe2e4e8, roughness: 0.12, metalness: 1 })
  const dark = new THREE.MeshStandardMaterial({ color: 0x0b0c0d, roughness: 0.7, metalness: 0 })
  const panel = new THREE.MeshPhysicalMaterial({ color: 0x1d1e21, roughness: 0.38, metalness: 0, clearcoat: 0.4, clearcoatRoughness: 0.35 })
  const button = new THREE.MeshPhysicalMaterial({ color: 0x25272a, roughness: 0.55, metalness: 0, ...sheen })
  const led = new THREE.MeshStandardMaterial({ color: 0x1c3a24, roughness: 0.4, emissive: 0x35e06a, emissiveIntensity: 0.9 })
  return { shell, base, plate, steel, polished, dark, panel, button, led, textures: [waves] }
}

// ------------------------------------------------------------------ geometry helpers

/** A group at `anchor` (mm); meshes built in body coordinates are re-based onto it. */
export function anchored(name: string, anchor: THREE.Vector3) {
  const g = new THREE.Group()
  g.name = name
  g.position.copy(anchor)
  const add = <T extends THREE.Object3D>(o: T): T => {
    o.position.sub(anchor)
    g.add(o)
    return o
  }
  return { g, add }
}

/**
 * Lay a flat geometry (drawn in its x-y plane, +y towards the front of the mouse) onto the skin
 * with its origin at plan position (ox, oz), `lift` mm above the surface.
 */
export function drape(geo: THREE.BufferGeometry, ox: number, oz: number, lift: number): THREE.BufferGeometry {
  const p = geo.getAttribute('position') as THREE.BufferAttribute
  for (let i = 0; i < p.count; i++) {
    const x = ox + p.getX(i)
    const z = oz - p.getY(i)
    p.setXYZ(i, x, skinY(x, z) + lift, z)
  }
  p.needsUpdate = true
  geo.computeVertexNormals()
  return geo
}

/** Rounded bar outline in the x-y plane, `len` long and `h` tall, centred; ends are half circles. */
export function stadium(len: number, h: number): THREE.Shape {
  const r = h / 2
  const s = new THREE.Shape()
  s.moveTo(-len / 2 + r, -r)
  s.lineTo(len / 2 - r, -r)
  s.absarc(len / 2 - r, 0, r, -Math.PI / 2, Math.PI / 2, false)
  s.lineTo(-len / 2 + r, r)
  s.absarc(-len / 2 + r, 0, r, Math.PI / 2, (Math.PI * 3) / 2, false)
  return s
}

/**
 * A bar with one rounded end (at +x) and one end cut at a slant (at -x); `lean` is how far the
 * cut's top sits behind its bottom.
 */
export function wedgeBar(len: number, h: number, lean: number): THREE.Shape {
  const r = h / 2
  const s = new THREE.Shape()
  s.moveTo(-len / 2 + lean / 2, -r)
  s.lineTo(len / 2 - r, -r)
  s.absarc(len / 2 - r, 0, r, -Math.PI / 2, Math.PI / 2, false)
  s.lineTo(-len / 2 - lean / 2, r)
  s.closePath()
  return s
}
