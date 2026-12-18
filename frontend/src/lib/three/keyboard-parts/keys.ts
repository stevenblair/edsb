// The keys of the keyboard model: one group per key (cap + legend surface), placed in the plate's
// frame from the layout data, plus a glow that lights around a key while it is held.
// Caps of the same size share a geometry; every mesh has its own material.
import * as THREE from 'three'
import { KEYBOARD_KEYS_GRID as G, type KeySpec } from '../../devices/keyboard-layout'
import { COLOR, KEY, dz, mx } from './plan'
import { capGeometry, capShape, holeOutline, inset, legendGeometry, type CapOpts, type CapShape, type Corner, type Pt } from './geom'
import { legendBox, type LegendAtlas } from './legends'

/** What the rig drives for one key. */
export interface KeyPart {
  spec: KeySpec
  /** Cap and legend; moves down the plate's normal when pressed. Origin: centre of the cap's top. */
  group: THREE.Group
  /** group.position.y at rest. */
  restY: number
  cap: THREE.Mesh
  legend: THREE.Mesh
  legendMat: THREE.MeshBasicMaterial
  /** Light around the key in the plate (does not move); hidden unless the key is held. */
  glow: THREE.Mesh
  glowMat: THREE.MeshBasicMaterial
  /** The legend is a mark that only shows while the key is bound or held (the blank space bar). */
  markOnly: boolean
}

/** The four caps in the corners of the key field have one corner following the plate's. */
const BIG_CORNER: Record<string, Corner> = { 'key-escape': 'tl', 'key-left-ctrl': 'bl', 'key-lock': 'tr', 'key-numpad-enter': 'br' }

/** Function row and the bottom row of the main block are flat; every other cap is dished. */
export function capOptsFor(k: KeySpec): CapOpts {
  const flat = k.part === 'function row' || (k.part === 'main block' && k.z === G.rows.bottom)
  return {
    dish: !flat,
    bigCorner: BIG_CORNER[k.id],
    enter: k.shape === 'iso-enter' ? { step: G.enterStep, row: G.cap } : undefined,
  }
}

/** Centre of a key's footprint in the deck frame. */
export function keyCentre(k: KeySpec): { x: number; z: number } {
  return { x: mx(k.x + k.w / 2), z: dz(k.z + k.d / 2) }
}

/** The opening in the plate for a key, in the deck frame. */
export function keyHole(k: KeySpec): Pt[] {
  const c = keyCentre(k)
  return holeOutline(k.w, k.d, capOptsFor(k)).map((p) => ({ ...p, x: p.x + c.x, z: p.z + c.z }))
}

/** How far the glow spreads onto the plate around a held key (mm). */
const HALO = 2.8

/**
 * Glow of a held key, about the key's centre in the plate's frame: a band on the plate that fades
 * outwards from the opening's edge, and the opening itself lit from inside (seen in the gap round
 * the cap). Brightness is in the vertex colours; the material blends additively.
 */
function glowGeometry(w: number, d: number, o: CapOpts): THREE.BufferGeometry {
  const hole = holeOutline(w, d, o)
  const outer = inset(hole, -HALO)
  const n = hole.length
  const pos: number[] = []
  const col: number[] = []
  const idx: number[] = []
  for (const p of hole) {
    pos.push(p.x, 0.05, p.z)
    col.push(1, 1, 1)
  }
  for (const p of outer) {
    pos.push(p.x, 0.05, p.z)
    col.push(0, 0, 0)
  }
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n
    idx.push(i, n + i, j, j, n + i, n + j)
  }
  // inside the opening, below the cap's rim
  const base = pos.length / 3
  const flat = hole.map((p) => new THREE.Vector2(p.x, p.z))
  const faces = THREE.ShapeUtils.triangulateShape(flat, [])
  for (const p of flat) {
    pos.push(p.x, -1.3, p.y)
    col.push(1, 1, 1)
  }
  for (const [a, b, c] of faces) idx.push(base + a, base + b, base + c)
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  g.setIndex(idx)
  g.computeBoundingSphere()
  return g
}

export function buildKeys(keys: readonly KeySpec[], deck: THREE.Object3D, atlas: LegendAtlas): { parts: KeyPart[]; controls: Record<string, THREE.Object3D> } {
  const shapes = new Map<string, { shape: CapShape; cap: THREE.BufferGeometry; glow: THREE.BufferGeometry }>()
  const parts: KeyPart[] = []
  const controls: Record<string, THREE.Object3D> = {}
  const glows = new THREE.Group()
  glows.name = 'key-glows'
  deck.add(glows)

  for (const k of keys) {
    const o = capOptsFor(k)
    const sig = `${k.w}|${k.d}|${o.dish}|${o.bigCorner ?? ''}|${o.enter ? 'enter' : ''}`
    let s = shapes.get(sig)
    if (!s) {
      const shape = capShape(k.w, k.d, o)
      s = { shape, cap: capGeometry(shape), glow: glowGeometry(k.w, k.d, o) }
      shapes.set(sig, s)
    }
    const c = keyCentre(k)

    const group = new THREE.Group()
    group.name = k.id
    group.position.set(c.x, KEY.proud, c.z)

    const cap = new THREE.Mesh(s.cap, new THREE.MeshPhysicalMaterial({ color: COLOR.cap, metalness: 0, roughness: 0.62, specularIntensity: 0.6 }))
    cap.name = 'cap'
    cap.castShadow = true
    cap.receiveShadow = true
    group.add(cap)

    // legend surface: the cap's footprint less a margin, following the dish
    const b = legendBox(k)
    const margin = 0.45
    const bx0 = b.x + margin
    const bz0 = b.z + margin
    const bx1 = b.x + b.w - margin
    const bz1 = b.z + b.d - margin
    const cell = atlas.cell(k.id)
    const du = (cell.u1 - cell.u0) / b.w
    const dv = (cell.v1 - cell.v0) / b.d
    const legendMat = new THREE.MeshBasicMaterial({
      color: COLOR.legend,
      alphaMap: atlas.texture,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
    const legend = new THREE.Mesh(
      legendGeometry(s.shape, [bx0 - k.w / 2, bz0 - k.d / 2, bx1 - k.w / 2, bz1 - k.d / 2], {
        u0: cell.u0 + du * margin,
        u1: cell.u1 - du * margin,
        v0: cell.v0 + dv * margin,
        v1: cell.v1 - dv * margin,
      }),
      legendMat,
    )
    legend.name = 'legend'
    legend.renderOrder = 2
    // the cap is what gets pointed at; the print on it should not catch the pointer by itself
    legend.raycast = () => {}
    const markOnly = k.legend === ''
    legend.visible = !markOnly
    group.add(legend)
    deck.add(group)

    const glowMat = new THREE.MeshBasicMaterial({
      color: COLOR.live,
      vertexColors: true,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
      toneMapped: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
    const glow = new THREE.Mesh(s.glow, glowMat)
    glow.name = `glow-${k.id}`
    glow.position.set(c.x, 0, c.z)
    glow.visible = false
    glow.renderOrder = 1
    glow.raycast = () => {}
    glows.add(glow)

    parts.push({ spec: k, group, restY: KEY.proud, cap, legend, legendMat, glow, glowMat, markOnly })
    if (k.ed !== null) controls[k.id] = group
  }
  return { parts, controls }
}
