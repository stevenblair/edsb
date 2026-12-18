// A hand-built Sidewinder (Faulcon DeLacy's small multipurpose ship in Elite Dangerous), shaped from
// Frontier's published renders and blueprint. It is a likeness made for this app, not the game's
// asset, and is built the way the Mandalay is (./hull.ts): plates lofted along the ship, a painted
// plan-view surface map, the same materials and glows.
//   - a flat slab, broad at the back and tapering towards the front (a trapezoid seen from above),
//     blocky: a flat middle panel and two flat side panels sloping down from sharp creases, a short
//     upright edge all round, the front face still about half as deep as the back
//   - the cockpit at the back in a dark pod reaching the rear edge, its canopy dark glass, louvred
//     strips beside it along the creases, and four dark louvres on each side panel running across
//     it, one behind another, the front one longest and each further back shorter
//   - ahead of the cockpit the emergency-canopy plate between two hatches, and a red band across
//     the ship that runs back along the louvre panels
//   - towards the narrow front edge two dark blocks with straps over the edge (the two small
//     hardpoints come out below them), a grey plate between them, triangular grilles at the corners
//   - round thruster housings with blue-lit nozzles near the corners
//   - the broad back face a dark bay with four main engines and two blue thruster ports; one landing
//     leg under the front, two at the back
// Real proportions: 14.9 m long, 21.4 m wide, 5.4 m high (Frontier's figures).
//
// Built in METRES, nose towards -Z, +X to the pilot's right, +Y up, centred on the origin.
// three/ship.ts scales it, poses it and drives the moving parts and effects returned here.
import * as THREE from 'three'
import {
  beamConeGeo,
  glow,
  gearFactory,
  gunBeams,
  gunFactory,
  hasCanvas,
  loft,
  mirrorX,
  oneShotEffects,
  planUVFor,
  plumeGeo,
  softGlow,
  skinTools,
  type FsdVent,
  type GearLeg,
  type P2,
  type Plume,
  type Puff,
  type ShipParts,
  type Station,
} from './common'

export const SIDEWINDER_LENGTH = 14.9
export const SIDEWINDER_SPAN = 21.4

const NOSE_Z = -SIDEWINDER_LENGTH / 2
const TAIL_Z = SIDEWINDER_LENGTH / 2
/** Underside and the height of the side edges (metres). */
const BOTTOM_Y = -1.3
const EDGE_Y = -0.3

/** Half the hull's width at `z` (the trapezoid of the top view, its corners cut). */
const HALF: P2[] = [
  [NOSE_Z, 9.2],
  [-4.6, SIDEWINDER_SPAN / 2],
  [6.6, 6.4],
  [TAIL_Z, 5.5],
]
function halfWidth(z: number): number {
  for (let i = 1; i < HALF.length; i++) {
    const [z1, w1] = HALF[i]
    if (z <= z1) {
      const [z0, w0] = HALF[i - 1]
      return w0 + ((w1 - w0) * (z - z0)) / (z1 - z0)
    }
  }
  return HALF[HALF.length - 1][1]
}
/** How high the top stands at `z` (1 over most of it): flat, with a chamfer along the back and front edges. */
function rise(z: number): number {
  const ramp = (d: number, over: number) => Math.min(1, Math.max(0, d / over))
  return 0.55 + 0.45 * Math.min(ramp(z - NOSE_Z, 1.3), ramp(TAIL_Z - z, 0.9))
}
/**
 * How thick the hull is at `z` (1 at the back), seen from the side: full depth from the cockpit
 * back, thinning towards the front (+Z here, before the hull is turned) to a front face still
 * about half as deep.
 */
function wedge(z: number): number {
  return 1 - 0.55 * Math.min(1, Math.max(0, (z - WEDGE_FROM) / (TAIL_Z - WEDGE_FROM)))
}
const WEDGE_FROM = 2
/** The top's flat height (metres, before the wedge). */
const TOP_Y = 1.75
/**
 * Half the width of the flat middle panel at `z`, where the top folds down into the sloping side
 * panels: the cockpit's width at the back, a little wider at the front (the hatches sit on it).
 */
const CREASE_BACK = 3.0
const CREASE_FRONT = 4.4
function crease(z: number): number {
  return CREASE_BACK + ((CREASE_FRONT - CREASE_BACK) * (z - NOSE_Z)) / SIDEWINDER_LENGTH
}
/**
 * The hull's cross-section at `z`, counter-clockwise seen from +Z. Blocky, in three panels: a
 * flat middle panel and two flat side panels sloping down from sharp creases, then a short upright
 * edge face and the chamfered underside.
 */
function section(z: number): P2[] {
  const w = halfWidth(z)
  const r = rise(z)
  const k = wedge(z)
  const c = crease(z)
  const squeeze = ([x, y]: P2): P2 => [x, EDGE_Y + (y - EDGE_Y) * k]
  const right: P2[] = [
    [w, EDGE_Y],
    [w - 0.08, EDGE_Y + 0.42],
    [w - 0.55, 0.32 * r],
    [c, TOP_Y * r],
  ]
  const bottom: P2[] = [
    [-(w - 0.35), -0.85],
    [-(w - 1.5), BOTTOM_Y],
    [w - 1.5, BOTTOM_Y],
    [w - 0.35, -0.85],
  ]
  return [...right, ...right.map(([x, y]) => [-x, y] as P2).reverse(), ...bottom].map(squeeze)
}

// ------------------------------------------------------------------ surface map

/** The map covers this much of the ship seen from above (metres), centred on the origin. */
const MAP_W = 24
const MAP_D = 17
const planUV = (geo: THREE.BufferGeometry) => planUVFor(geo, MAP_W, MAP_D)

/** Where the red band along each side lies: this far in from the edge, to this far; and the band across. */
const BAND_OUT = 1.35
const BAND_IN = 2.25
const CROSS_Z: [number, number] = [2.2, 3.2]
/** The hatches behind the cockpit (plan, metres; right-hand side). */
const HATCH = { x0: 1.2, x1: 3.3, z0: -0.8, z1: 3.2 }
/** Where the emergency-canopy plate behind the cockpit begins. */
const PLATE_Z = -0.3
/** The dark straps over the tail, either side of the middle, and where they start. */
const STRAP_X: [number, number] = [2.6, 3.6]
const STRAP_Z = 5.3
/** The louvred strip beside the cockpit: this far out from the crease, to this far. */
const STRIP: [number, number] = [0.12, 0.67]

/**
 * The four louvres on each side panel (right-hand side, plan, before the hull is turned: +Z is the
 * front). Each runs across the side panel, slanting forwards as it goes out (as the earlier six
 * did), and they are stacked one behind another from the cross band back. Their outer ends sit
 * along the red band; the front one is the longest, reaching in to the louvred strip, and each
 * further back is shorter (the author's pictures).
 */
export const LOUVRE_COUNT = 4
const LOUVRE = {
  /** Which way each runs, outwards (plan x, z; unit length): out and forwards, as before. */
  dir: [0.751, 0.661] as P2,
  w: 0.9,
  /** Where the front one's outer end is (z), and how far back each next one's is. */
  front: -0.4,
  step: 1.35,
  /** How far the outer ends stay inside the red band. */
  band: 0.4,
  /** The front one's length, and how much shorter each further back is. */
  long: 2.5,
  shorten: 0.15,
}
export interface Louvre {
  /** The inner and outer ends, along its middle (plan). */
  inner: P2
  outer: P2
}
/** Back to front: the last is the front one. */
export function louvres(): Louvre[] {
  const [dx, dz] = LOUVRE.dir
  return Array.from({ length: LOUVRE_COUNT }, (_, i) => {
    const k = LOUVRE_COUNT - 1 - i
    const z = LOUVRE.front - k * LOUVRE.step
    const outer: P2 = [halfWidth(z) - BAND_IN - LOUVRE.band, z]
    const len = LOUVRE.long - k * LOUVRE.shorten
    return { inner: [outer[0] - dx * len, outer[1] - dz * len], outer }
  })
}
/** The louvre's corners (plan): inner back, outer back, outer front, inner front; `grow` widens it all round. */
function louvreCorners(l: Louvre, grow = 0): P2[] {
  const [dx, dz] = LOUVRE.dir
  // Across it, towards the back.
  const [nx, nz] = [dz, -dx]
  const h = LOUVRE.w / 2 + grow
  const i: P2 = [l.inner[0] - dx * grow, l.inner[1] - dz * grow]
  const o: P2 = [l.outer[0] + dx * grow, l.outer[1] + dz * grow]
  return [
    [i[0] + nx * h, i[1] + nz * h],
    [o[0] + nx * h, o[1] + nz * h],
    [o[0] - nx * h, o[1] - nz * h],
    [i[0] - nx * h, i[1] - nz * h],
  ]
}
/** The frame round the louvres (right-hand side, plan): round the back one's back and the front one's front. */
function louvreFrame(): P2[] {
  const all = louvres()
  const back = louvreCorners(all[0], 0.18)
  const front = louvreCorners(all[all.length - 1], 0.18)
  return [back[0], back[1], front[2], front[3]]
}

/**
 * White plating with panel lines; the red band along the louvre panels and across the ship; the
 * hatches and the emergency-canopy plate behind the cockpit; the louvred strips beside it; the
 * straps and the grey plate at the tail.
 */
function surfaceMap(): THREE.CanvasTexture | null {
  if (!hasCanvas()) return null
  const W = 2048
  const H = Math.round((W * MAP_D) / MAP_W)
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const g = c.getContext('2d')
  if (!g) return null
  const X = (x: number) => ((x + MAP_W / 2) / MAP_W) * W
  const Z = (z: number) => ((z + MAP_D / 2) / MAP_D) * H
  const m = W / MAP_W
  let seed = 19840920
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0
    return seed / 4294967296
  }
  g.fillStyle = '#c4ccd6'
  g.fillRect(0, 0, W, H)
  for (let i = 0; i < 260; i++) {
    g.fillStyle = rnd() < 0.5 ? `rgba(255,255,255,${0.04 + rnd() * 0.08})` : `rgba(40,55,75,${0.03 + rnd() * 0.07})`
    g.fillRect(rnd() * W, rnd() * H, (0.8 + rnd() * 2.6) * m, (0.6 + rnd() * 2) * m)
  }
  const poly = (pts: P2[], fill: string) => {
    g.fillStyle = fill
    g.beginPath()
    pts.forEach(([x, z], i) => (i ? g.lineTo(X(x), Z(z)) : g.moveTo(X(x), Z(z))))
    g.closePath()
    g.fill()
  }
  const rect = (x0: number, z0: number, x1: number, z1: number, fill: string) =>
    poly(
      [
        [x0, z0],
        [x1, z0],
        [x1, z1],
        [x0, z1],
      ],
      fill,
    )
  const line = (x0: number, z0: number, x1: number, z1: number, style = 'rgba(52,62,76,0.5)', w = 1.6) => {
    g.strokeStyle = style
    g.lineWidth = w
    g.beginPath()
    g.moveTo(X(x0), Z(z0))
    g.lineTo(X(x1), Z(z1))
    g.stroke()
  }
  const RED = '#b5482b'
  const DARK = '#2b3038'
  const AMBER = '#e3a227'
  const FRAME = 'rgba(30,34,40,0.92)'

  // The band across, between the side bands' outer edges, through the back of the hatches.
  const [c0, c1] = CROSS_Z
  poly(
    [
      [-(halfWidth(c0) - BAND_OUT), c0],
      [halfWidth(c0) - BAND_OUT, c0],
      [halfWidth(c1) - BAND_OUT, c1],
      [-(halfWidth(c1) - BAND_OUT), c1],
    ],
    RED,
  )
  // The grey plate at the middle of the tail.
  rect(-1.4, 5.6, 1.4, MAP_D / 2, '#8a939e')
  for (const sx of [1, -1]) {
    const inset = (z: number, a: number) => sx * (halfWidth(z) - a)
    // The red band along the outer edge of the louvre panel, from the nose back to the band across.
    poly(
      [
        [inset(-6.8, BAND_OUT), -6.8],
        [inset(c1, BAND_OUT), c1],
        [inset(c1, BAND_IN), c1],
        [inset(-6.8, BAND_IN), -6.8],
      ],
      RED,
    )
    // Panel lines following the sides, and across.
    for (const f of [0.7, 3.4]) line(inset(-6.6, f), -6.6, inset(6.5, f), 6.5)
    for (const z of [-4, 3.6, 5.6]) line(inset(z, 0.4), z, inset(z, BAND_IN + 0.6), z)
    line(sx * 1.4, 3.2, sx * 1.4, 5.6)
    line(sx * STRAP_X[1] + sx * 1.2, 2.4, sx * STRAP_X[1] + sx * 1.6, 7.2)
    // The crease between the middle panel and the side panel.
    line(sx * crease(NOSE_Z), NOSE_Z, sx * crease(TAIL_Z), TAIL_Z, 'rgba(30,36,46,0.8)', 0.07 * m)
    // Louvred strips beside the cockpit, just down the side panel from the crease.
    const s0 = STRIP[0]
    const s1 = STRIP[1]
    poly(
      [
        [sx * (crease(-7.25) + s0), -7.25],
        [sx * (crease(-7.25) + s1), -7.25],
        [sx * (crease(-0.4) + s1), -0.4],
        [sx * (crease(-0.4) + s0), -0.4],
      ],
      DARK,
    )
    for (let z = -7.1; z < -0.5; z += 0.3) line(sx * (crease(z) + s0 + 0.05), z, sx * (crease(z) + s1 - 0.05), z + 0.14, 'rgba(120,128,138,0.75)', 2)
    // The frame round the louvres (see LOUVRES), a dark line on the plating.
    const frame = louvreFrame().map(([x, z]) => [sx * x, z] as P2)
    for (let i = 0; i < frame.length; i++) {
      const [a, b] = frame[i]
      const [p, q] = frame[(i + 1) % frame.length]
      line(a, b, p, q, FRAME, 0.09 * m)
    }
    // A hatch: a dark frame with a Y inside, hazard dashes along its sides, clamps, and its markers.
    const hx = (x: number) => sx * x
    const { x0, x1, z0, z1 } = HATCH
    const xm = (x0 + x1) / 2
    const ym = z0 + 1.3
    for (const [a, b, p, q] of [
      [x0, z0, x1, z0],
      [x1, z0, x1, z1],
      [x1, z1, x0, z1],
      [x0, z1, x0, z0],
      [x0, z0, xm, ym],
      [x1, z0, xm, ym],
      [xm, ym, xm, z1],
    ])
      line(hx(a), b, hx(p), q, FRAME, 0.16 * m)
    for (let z = z0 + 0.5; z < z1 - 0.3; z += 0.34)
      for (const x of [x0 + 0.24, x1 - 0.24]) line(hx(x), z, hx(x), z + 0.17, AMBER, 0.07 * m)
    for (const x of [x0, x1]) rect(hx(x - 0.28), z1 - 1.6, hx(x + 0.28), z1 - 1.3, DARK)
    rect(hx(xm - 0.25), z0 - 0.3, hx(xm + 0.25), z0, DARK)
    poly(
      [
        [hx(x1 - 0.42), z0 + 0.2],
        [hx(x1 - 0.22), z0 + 0.52],
        [hx(x1 - 0.62), z0 + 0.52],
      ],
      AMBER,
    )
    g.fillStyle = '#d23a2a'
    g.beginPath()
    g.arc(X(hx(x0 + 0.42)), Z(z0 + 0.38), 0.11 * m, 0, Math.PI * 2)
    g.fill()
    // The dark strap from its block over the tail.
    rect(sx * STRAP_X[0], STRAP_Z, sx * STRAP_X[1], MAP_D / 2, DARK)
  }
  // The emergency-canopy plate behind the cockpit, with its hazard stripe and a line of light marks.
  rect(-1.2, PLATE_Z, 1.2, PLATE_Z + 2.2, DARK)
  rect(-0.95, PLATE_Z + 0.65, 0.95, PLATE_Z + 0.92, AMBER)
  for (let i = 0; i < 11; i++) {
    const x = -0.92 + i * 0.17
    poly(
      [
        [x, PLATE_Z + 0.65],
        [x + 0.07, PLATE_Z + 0.65],
        [x + 0.15, PLATE_Z + 0.92],
        [x + 0.08, PLATE_Z + 0.92],
      ],
      '#1c1f24',
    )
  }
  for (let i = 0; i < 6; i++) rect(-0.75 + i * 0.26, PLATE_Z + 0.3, -0.61 + i * 0.26, PLATE_Z + 0.38, 'rgba(230,236,240,0.7)')
  const t = new THREE.CanvasTexture(c)
  // Canvas rows run along +Z as the plan's texture coordinates do (see planUVFor).
  t.flipY = false
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  return t
}

// ------------------------------------------------------------------ the ship

export function buildSidewinderParts(): ShipParts {
  const root = new THREE.Group()
  root.name = 'sidewinder'
  const solids: THREE.Mesh[] = []
  const fixed: THREE.Mesh[] = []
  /** The hull and what is on it. */
  const decor = new THREE.Group()
  decor.name = 'hull-and-fittings'
  root.add(decor)

  const map = surfaceMap()
  const skin = map ? 0xffffff : 0xc4ccd6
  const plateMat = new THREE.MeshStandardMaterial({ color: skin, map, metalness: 0.5, roughness: 0.42, vertexColors: true, flatShading: true })
  const panelMat = new THREE.MeshStandardMaterial({ color: 0x7a8696, metalness: 0.55, roughness: 0.45 })
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x242931, metalness: 0.55, roughness: 0.5 })
  const engineMat = new THREE.MeshStandardMaterial({ color: 0x191b20, metalness: 0.7, roughness: 0.42 })
  const ribMat = new THREE.MeshStandardMaterial({ color: 0x2c3038, metalness: 0.75, roughness: 0.35 })
  const podMat = new THREE.MeshStandardMaterial({ color: 0x50575f, metalness: 0.55, roughness: 0.42, vertexColors: true, flatShading: true })
  const canopyMat = new THREE.MeshStandardMaterial({
    color: 0x1c1512,
    emissive: 0x6a2a0e,
    emissiveIntensity: 0.2,
    metalness: 0.4,
    roughness: 0.08,
    transparent: true,
    opacity: 0.92,
  })

  const solid = (geo: THREE.BufferGeometry, mat: THREE.Material, parent: THREE.Object3D = root, name = ''): THREE.Mesh => {
    const mesh = new THREE.Mesh(geo, mat)
    if (name) mesh.name = name
    parent.add(mesh)
    solids.push(mesh)
    fixed.push(mesh)
    return mesh
  }

  // ---------------------------------------------------------------- hull
  // Plates: crisp facets, the underside and the lower chamfers shaded darker.
  const shade = (_x: number, y: number) => (y < -1.1 ? 0.6 : y < EDGE_Y + 0.05 ? 0.78 : 1)
  const stations: Station[] = []
  for (const z of [NOSE_Z, NOSE_Z + 1.3, -4.6, WEDGE_FROM, TAIL_Z - 0.9, 6.6, TAIL_Z]) stations.push({ at: z, pts: section(z) })
  solid(planUV(loft(stations, true, shade)), plateMat, decor, 'hull')

  // The rear face: a dark bay across most of it, which the engines stand out of.
  const bay = solid(new THREE.BoxGeometry(17.2, 1.0, 0.3), engineMat, root, 'engine-bay')
  bay.position.set(0, -0.75, TAIL_Z + 0.02)

  // ---------------------------------------------------------------- cockpit
  // A dark grey pod down the middle from the nose edge, the canopy in it about a quarter of the way back.
  const podSect = (z: number, w: number, top: number): Station => ({
    at: z,
    pts: [
      [w / 2, 0.6],
      [w / 2 - 0.5, top],
      [-(w / 2 - 0.5), top],
      [-w / 2, 0.6],
      [-w / 2 + 0.2, -0.6],
      [w / 2 - 0.2, -0.6],
    ],
  })
  solid(loft([podSect(-7.42, 3.0, 1.35), podSect(-6.0, 4.4, 2.0), podSect(-3.2, 5.4, 2.4), podSect(-1.0, 4.4, 2.2), podSect(-0.2, 2.6, 1.6)], true, shade), podMat, decor, 'cockpit-pod')
  // The canopy: dark glass in flat panes (a dome of few facets), sunk into the pod's top.
  const canopyGeo = new THREE.SphereGeometry(1, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2)
  const canopy = solid(canopyGeo, new THREE.MeshStandardMaterial({ ...canopyMat, flatShading: true } as THREE.MeshStandardMaterialParameters), decor, 'canopy')
  canopy.scale.set(2.05, 0.6, 2.2)
  canopy.position.set(0, 2.03, -3.2)

  root.updateMatrixWorld(true)
  const { skinAt } = skinTools(fixed.filter((m) => m.name === 'hull'))
  /** Where the skin is at (x, z), and which way it faces (outwards), on top or underneath. */
  const onSkin = (x: number, z: number, down = false) => {
    const y = skinAt(x, z, down)
    const e = 0.15
    const dx = (skinAt(x + e, z, down) - skinAt(x - e, z, down)) / (2 * e)
    const dz = (skinAt(x, z + e, down) - skinAt(x, z - e, down)) / (2 * e)
    const n = new THREE.Vector3(-dx, 1, -dz).normalize()
    if (down) n.set(dx, -1, dz).normalize()
    return { y, n }
  }
  /** Turns an object so its +Y is the skin's normal and its +Z runs along `along` (plan direction). */
  const lay = (o: THREE.Object3D, n: THREE.Vector3, along: THREE.Vector3) => {
    const fwd = along.clone().sub(n.clone().multiplyScalar(along.dot(n))).normalize()
    const side = new THREE.Vector3().crossVectors(n, fwd)
    o.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(side, n, fwd))
  }

  /**
   * A slab `h` thick standing on the top skin over the plan quadrilateral q (inner back, outer
   * back, outer front, inner front; right-hand side, +Z front): its top follows the skin, its
   * walls go a little into it. Flat-faced.
   */
  const skinSlab = (q: P2[], h: number, nu = 2, nv = 10): THREE.BufferGeometry => {
    const pt = (i: number, j: number): P2 => {
      const u = i / nu
      const v = j / nv
      return [
        (1 - u) * (1 - v) * q[0][0] + u * (1 - v) * q[1][0] + u * v * q[2][0] + (1 - u) * v * q[3][0],
        (1 - u) * (1 - v) * q[0][1] + u * (1 - v) * q[1][1] + u * v * q[2][1] + (1 - u) * v * q[3][1],
      ]
    }
    const pos: number[] = []
    const put = ([x, z]: P2, y: number) => pos.push(x, skinAt(x, z, false) + y, z)
    const quad = (a: P2, ay: number, b: P2, by: number, c: P2, cy: number, d: P2, dy: number) => {
      put(a, ay), put(b, by), put(c, cy)
      put(a, ay), put(c, cy), put(d, dy)
    }
    // The top, facing up (u across, outwards; v along, forwards).
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) quad(pt(i, j), h, pt(i, j + 1), h, pt(i + 1, j + 1), h, pt(i + 1, j), h)
    // The walls, round the edge one way so they face outwards.
    const ring: [number, number][] = []
    for (let i = 0; i < nu; i++) ring.push([i, 0])
    for (let j = 0; j < nv; j++) ring.push([nu, j])
    for (let i = nu; i > 0; i--) ring.push([i, nv])
    for (let j = nv; j > 0; j--) ring.push([0, j])
    const sink = -0.06
    ring.forEach(([i, j], k) => {
      const [ni, nj] = ring[(k + 1) % ring.length]
      const a = pt(i, j)
      const b = pt(ni, nj)
      quad(a, sink, a, h, b, h, b, sink)
    })
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    geo.computeVertexNormals()
    return geo
  }

  // ---------------------------------------------------------------- louvre panels
  // On each side panel, beside the cockpit, four dark louvres in a framed panel (the frame is
  // painted on the surface map), each running across the panel and slanting forwards as it goes
  // out, one behind another: the front one longest, each further back shorter (louvres()). Each is
  // a raised slab following the side panel, with a small lamp near its inner end.
  const lamp = new THREE.MeshBasicMaterial({ color: 0xffb03a, toneMapped: false })
  const [dx, dz] = LOUVRE.dir
  for (const sx of [1, -1])
    for (const l of louvres()) {
      const slab = skinSlab(louvreCorners(l), 0.16, 10, 2)
      solid(sx > 0 ? slab : mirrorX(slab), ribMat, decor, 'louvre')
      const lx = l.inner[0] + dx * 0.6
      const lz = l.inner[1] + dz * 0.6
      const { y, n } = onSkin(sx * lx, lz)
      const lit = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.04, 0.32), lamp)
      lit.position.set(sx * lx, y + 0.17, lz)
      lay(lit, n, new THREE.Vector3(sx * dx, 0, dz))
      decor.add(lit)
    }

  // ---------------------------------------------------------------- corners and tail
  // Round thruster housings near the four corners, a ring of small blue-lit nozzles in each.
  const nozzleGlow = new THREE.MeshBasicMaterial({ color: 0x7cc4ff, toneMapped: false })
  const CORNERS: [number, number][] = [
    [halfWidth(-6.2) - 0.95, -6.2],
    [halfWidth(6.6) - 0.75, 6.6],
  ]
  for (const sx of [1, -1])
    for (const [x, z] of CORNERS) {
      const { y, n } = onSkin(x, z)
      const c = new THREE.Group()
      c.name = 'thruster-grille'
      c.position.set(sx * x, y + 0.02, z)
      lay(c, sx > 0 ? n : new THREE.Vector3(-n.x, n.y, n.z), new THREE.Vector3(0, 0, 1))
      decor.add(c)
      const housing = solid(new THREE.CylinderGeometry(0.6, 0.62, 0.24, 24), panelMat, c, 'thruster-grille')
      housing.position.y = 0.06
      const face = solid(new THREE.CylinderGeometry(0.5, 0.5, 0.04, 24), engineMat, c, 'thruster-grille')
      face.position.y = 0.19
      const ring = (px: number, pz: number, r: number) => {
        const nz = solid(new THREE.CylinderGeometry(r, r, 0.08, 14), ribMat, c, 'thruster-grille')
        nz.position.set(px, 0.22, pz)
        const lit = new THREE.Mesh(new THREE.CircleGeometry(r * 0.68, 14), nozzleGlow)
        lit.rotation.x = -Math.PI / 2
        lit.position.set(px, 0.265, pz)
        c.add(lit)
      }
      for (let k = 0; k < 7; k++) ring(Math.cos((k / 7) * Math.PI * 2) * 0.32, Math.sin((k / 7) * Math.PI * 2) * 0.32, 0.1)
      ring(0, 0, 0.12)
    }
  for (const sx of [1, -1]) {
    // A triangular grille inboard of each rear corner.
    const tz = 5.7
    const tx = sx * (halfWidth(tz) - 2.0)
    const t = onSkin(tx, tz)
    const tri = new THREE.Shape()
    tri.moveTo(-0.76, 0.44)
    tri.lineTo(0.76, 0.44)
    tri.lineTo(-sx * 0.44, -0.56)
    tri.closePath()
    const triGeo = new THREE.ExtrudeGeometry(tri, { depth: 0.1, bevelEnabled: false })
    triGeo.rotateX(Math.PI / 2)
    triGeo.translate(0, 0.1, 0)
    const grille = solid(triGeo, darkMat, decor, 'tail-grille')
    grille.position.set(tx, t.y + 0.01, tz)
    lay(grille, t.n, new THREE.Vector3(0, 0, 1))
    for (let i = 0; i < 4; i++) {
      const rib = solid(new THREE.BoxGeometry(1.2 - i * 0.26, 0.05, 0.06), ribMat, grille, 'tail-grille')
      rib.position.set(-sx * 0.1 * i, 0.12, 0.3 - i * 0.22)
    }
    // A dark block where each strap starts, on the slope down to the tail.
    const bx = (sx * (STRAP_X[0] + STRAP_X[1])) / 2
    const bz = STRAP_Z + 0.55
    const b = onSkin(bx, bz)
    const block = solid(new THREE.BoxGeometry(STRAP_X[1] - STRAP_X[0], 0.26, 0.9), darkMat, decor, 'tail-block')
    block.position.set(bx, b.y + 0.1, bz)
    lay(block, b.n, new THREE.Vector3(0, 0, 1))
    // A light box near each side, with a row of amber lamps.
    const lz = -1.0
    const lx = sx * (halfWidth(lz) - 1.0)
    const l = onSkin(lx, lz)
    const box = solid(new THREE.BoxGeometry(0.5, 0.26, 1.5), darkMat, decor, 'light-box')
    box.position.set(lx, l.y + 0.1, lz)
    lay(box, l.n, new THREE.Vector3(sx * (halfWidth(lz + 1) - halfWidth(lz)), 0, 1).normalize())
    const lamps = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.04, 0.85), new THREE.MeshBasicMaterial({ color: 0xffb03a, toneMapped: false }))
    lamps.position.set(-sx * 0.1, 0.14, 0.2)
    box.add(lamps)
  }

  // The hull and its fittings were laid out with the cockpit towards -Z; the ship has its cockpit at
  // the back, at the broad end, and tapers towards the front (the author's reference pictures). Turn
  // them front to back, and fit the working parts (built from here on, in the ship's own frame) to
  // the turned skin.
  decor.scale.z = -1
  root.updateMatrixWorld(true)
  const world = skinTools(fixed.filter((m) => m.name === 'hull'))

  // ---------------------------------------------------------------- engines
  // Four round engines stand out of the rear bay; between each outer pair, a blue thruster port
  // (always lit; it brightens while the frame shift drive charges, like the Mandalay's wing panels).
  const plumeShape = plumeGeo()
  const plumes: Plume[] = []
  const WARM = 0xffa255
  const WARM_CORE = 0xfff0d0
  const engine = (x: number, r: number, plume: Pick<Plume, 'idle' | 'gain' | 'boost'>) => {
    const g = new THREE.Group()
    g.name = 'engine'
    g.position.set(x, -0.75, TAIL_Z)
    root.add(g)
    const len = 0.4
    const casing = new THREE.CylinderGeometry(r * 1.08, r, len, 24, 1, true)
    casing.rotateX(Math.PI / 2)
    const c = solid(casing, ribMat, g, 'engine-nozzle')
    c.position.z = len / 2
    const ring = new THREE.TorusGeometry(r * 1.08, 0.08, 8, 24)
    const rr = solid(ring, engineMat, g, 'engine-nozzle')
    rr.position.z = len
    const throat = new THREE.Mesh(new THREE.CircleGeometry(r * 0.85, 24), new THREE.MeshBasicMaterial({ color: WARM, toneMapped: false }))
    throat.name = 'engine-throat'
    throat.position.z = len - 0.25
    g.add(throat)
    const flame = new THREE.Mesh(plumeShape, glow(WARM, 0.75, true))
    flame.name = 'plume'
    flame.position.z = len - 0.1
    const inner = new THREE.Mesh(plumeShape, glow(WARM_CORE, 0.9, true))
    inner.scale.set(0.5, 0.5, 0.62)
    flame.add(inner)
    g.add(flame)
    plumes.push({ mesh: flame, radius: r * 0.85, throat, color: new THREE.Color(WARM), ...plume })
  }
  for (const sx of [1, -1]) {
    engine(sx * 2.3, 0.5, { idle: 1, gain: 6, boost: 5.4 })
    engine(sx * 7.6, 0.42, { idle: 0.8, gain: 5, boost: 4.6 })
  }
  const BLUE = 0x5fb6ff
  const wingThrusterGlow = new THREE.MeshBasicMaterial({ color: BLUE, toneMapped: false })
  const wingThrusterHalos: THREE.Mesh[] = []
  for (const sx of [1, -1]) {
    const port = new THREE.Group()
    port.name = 'thruster-port'
    port.position.set(sx * 5.0, -0.75, TAIL_Z + 0.18)
    root.add(port)
    const bezel = solid(new THREE.BoxGeometry(2.0, 0.85, 0.3), ribMat, port, 'thruster-port')
    bezel.position.z = 0.05
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 0.62), wingThrusterGlow)
    panel.name = 'thruster-panel'
    panel.position.z = 0.22
    port.add(panel)
    // Louvres across the glowing panel.
    for (let i = 0; i < 4; i++) {
      const louvre = solid(new THREE.BoxGeometry(1.7, 0.05, 0.08), engineMat, port, 'thruster-louvre')
      louvre.position.set(0, -0.24 + i * 0.16, 0.26)
    }
    const halo = new THREE.Mesh(new THREE.SphereGeometry(0.28, 20, 14), softGlow(BLUE, 1.6))
    halo.position.z = 0.6
    port.add(halo)
    wingThrusterHalos.push(halo)
  }

  // ---------------------------------------------------------------- manoeuvring thrusters
  // Each puff points the way its exhaust goes, i.e. against the push it gives.
  const puffs: Puff[] = []
  const addPuff = (on: Puff['on'], sign: 1 | -1, at: [number, number, number], dir: [number, number, number], length = 1.8) => {
    const mesh = new THREE.Mesh(plumeShape, glow(0xbfe0ff, 0, true))
    mesh.position.set(...at)
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(...dir).normalize())
    mesh.visible = false
    root.add(mesh)
    puffs.push({ mesh, on, sign, length })
  }
  for (const sx of [1, -1] as const) {
    const front = halfWidth(6.6) - 0.75
    const back = halfWidth(-6.2) - 0.95
    addPuff('vertical', 1, [sx * front, world.skinAt(sx * front, -6.6, true), -6.6], [0, -1, 0])
    addPuff('vertical', 1, [sx * back, BOTTOM_Y, 6.2], [0, -1, 0])
    addPuff('vertical', -1, [sx * front, world.skinAt(sx * front, -6.6, false), -6.6], [0, 1, 0])
    addPuff('vertical', -1, [sx * back, 0.6, 6.2], [0, 1, 0])
    // Exhaust out of the side opposite to the slide.
    addPuff('lateral', sx, [-sx * halfWidth(5), EDGE_Y, -5], [-sx, 0, 0])
    addPuff('lateral', sx, [-sx * halfWidth(-4), EDGE_Y, 4], [-sx, 0, 0])
    addPuff('ahead', -1, [sx * 3.4, EDGE_Y, NOSE_Z - 0.1], [0, -0.1, -1], 2)
    addPuff('ahead', 1, [sx * 6.3, -0.75, TAIL_Z + 0.2], [0, 0, 1], 1.8)
  }

  // ---------------------------------------------------------------- hardpoints
  // Two small guns under the bow, in line with the dark blocks. The wedge is thin: the bays sit far
  // enough aft that a stowed gun, its mount and post fit between the belly and the deck (about 2 m
  // deep there), and each gun stows just inside the belly.
  const makeGun = gunFactory({ root, solids, skinAt: world.skinAt, skinPlate: world.skinPlate, darkMat, panelMat, ribMat, engineMat })
  const GUN_X = (STRAP_X[0] + STRAP_X[1]) / 2
  const GUN_Z = -0.9
  const smallGuns = [1, -1].map((sx) => makeGun(sx * GUN_X, world.skinAt(sx * GUN_X, GUN_Z, true), GUN_Z, true, 2.6, 0.5, 'small-hardpoint', 0.42))
  // It has no medium hardpoints: primary fires the guns red, secondary fires them blue.
  const primaryBeams = gunBeams(root, smallGuns, 0xff5a3c, 0.2, 'primary-beam', 40)
  const secondaryBeams = gunBeams(root, smallGuns, 0x66d0ff, 0.24, 'secondary-beam', 40)

  // ---------------------------------------------------------------- landing gear
  // Each leg folds into a well under bay doors, as on the Mandalay (common.ts gearFactory): the nose
  // leg forward, the main legs aft.
  const makeLeg = gearFactory({ root, solids, skinAt: world.skinAt, skinPlate: world.skinPlate, panelMat, engineMat, darkMat, ribMat, footY: -4.3 })
  const gear: GearLeg[] = [
    makeLeg(0, -3.8, { fold: 'fwd', r: 0.2, foot: [1.1, 0.22, 1.5], inset: 0.3 }),
    ...[1, -1].map((sx) => makeLeg(sx * 4.6, 3.6, { fold: 'aft', r: 0.2, foot: [1.1, 0.22, 1.5], inset: 0.3 })),
  ]

  // ---------------------------------------------------------------- cargo scoop
  // A hatch in the belly behind the nose leg, hinged along its aft edge: opening, its forward edge
  // drops, so the scoop's mouth faces the way the ship flies (as on the Mandalay). The belly slopes
  // down towards the tail here, and the closed hatch and the lit interior lie along it.
  const SCOOP = { front: 0.2, back: 3.0, w: 2.2 }
  const scoopLen = SCOOP.back - SCOOP.front
  const backY = world.skinAt(0, SCOOP.back, true)
  const slope = Math.atan2(world.skinAt(0, SCOOP.front, true) - backY, scoopLen)
  const scoopHinge = new THREE.Group()
  scoopHinge.name = 'scoop'
  scoopHinge.position.set(0, backY - 0.03, SCOOP.back)
  const hatchGeo = new THREE.BoxGeometry(SCOOP.w, 0.14, scoopLen)
  hatchGeo.translate(0, 0, -scoopLen / 2)
  hatchGeo.rotateX(slope)
  const hatch = new THREE.Mesh(hatchGeo, panelMat)
  scoopHinge.add(hatch)
  solids.push(hatch)
  root.add(scoopHinge)
  // Just OUTSIDE the belly skin (inside, the closed hull hides it), shown only while open.
  const scoopGlow = new THREE.Mesh(new THREE.BoxGeometry(SCOOP.w - 0.3, 0.06, scoopLen - 0.4), glow(0xff8a1f, 0))
  scoopGlow.name = 'scoop-glow'
  const midZ = (SCOOP.front + SCOOP.back) / 2
  scoopGlow.position.set(0, world.skinAt(0, midZ, true) - 0.05, midZ)
  scoopGlow.rotation.x = slope
  scoopGlow.visible = false
  root.add(scoopGlow)

  // ---------------------------------------------------------------- lights
  for (const [sx, color] of [
    [1, 0x34ff6a],
    [-1, 0xff3a30],
  ] as const) {
    const nav = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 8), glow(color, 1))
    nav.position.set(sx * (SIDEWINDER_SPAN / 2 - 0.05), EDGE_Y, 4.4)
    root.add(nav)
  }
  const coneShape = beamConeGeo()
  const headlights = [1, -1].map((sx) => {
    const mesh = new THREE.Mesh(coneShape, glow(0xeaf4ff, 0, true))
    mesh.position.set(sx * 1.4, EDGE_Y - 0.1, NOSE_Z - 0.3)
    mesh.scale.set(1.8, 1.8, 11)
    mesh.visible = false
    root.add(mesh)
    return mesh
  })

  // ---------------------------------------------------------------- one-shot effects
  const shield = new THREE.Mesh(new THREE.SphereGeometry(1, 36, 20), glow(0x58b8ff, 0))
  ;(shield.material as THREE.Material).side = THREE.FrontSide
  shield.scale.set(12.6, 4.2, 9.4)
  shield.position.set(0, 0.2, 0)
  shield.visible = false
  root.add(shield)

  // ---------------------------------------------------------------- frame shift drive
  // A vent in a socket at the back of each vent bank: flush with the top until the drive charges,
  // when it rises and its bands glow.
  const ventGlow = new THREE.MeshStandardMaterial({ color: 0x3a1c0a, emissive: 0xff5a12, emissiveIntensity: 0, metalness: 0.2, roughness: 0.5 })
  const fsdVents: FsdVent[] = []
  const VENT_R = 0.38
  const VENT_RISE = 0.45
  for (const sx of [1, -1]) {
    const vx = sx * 5.6
    const vz = -4.3
    const surface = world.skinAt(vx, vz, false)
    const collar = solid(new THREE.TorusGeometry(VENT_R + 0.1, 0.06, 8, 24), ribMat, root, 'fsd-socket')
    collar.rotation.x = Math.PI / 2
    collar.position.set(vx, surface + 0.02, vz)
    const obj = new THREE.Group()
    obj.name = 'fsd-vent'
    const part = (geo: THREE.BufferGeometry, mat: THREE.Material, y: number) => {
      const mesh = new THREE.Mesh(geo, mat)
      mesh.position.y = y
      obj.add(mesh)
      solids.push(mesh)
    }
    const length = VENT_RISE + 0.15
    part(new THREE.CylinderGeometry(VENT_R, VENT_R, length, 20), ribMat, -length / 2)
    part(new THREE.CylinderGeometry(VENT_R + 0.03, VENT_R + 0.03, 0.07, 20), ribMat, -0.035)
    part(new THREE.CylinderGeometry(VENT_R * 0.6, VENT_R * 0.6, 0.04, 16), ventGlow, 0.01)
    for (const y of [-0.13, -0.26, -0.39]) part(new THREE.CylinderGeometry(VENT_R + 0.03, VENT_R + 0.03, 0.07, 20), ventGlow, y)
    const halo = new THREE.Mesh(new THREE.SphereGeometry(0.75, 20, 14), softGlow(0xff6a1a, 1.4))
    halo.position.y = -0.2
    obj.add(halo)
    const stowed = surface + 0.03
    obj.position.set(vx, stowed, vz)
    root.add(obj)
    fsdVents.push({ obj, stowed, out: stowed + VENT_RISE, halo })
  }

  const { flash, streaks, heatsink, chaff } = oneShotEffects(root, 0.3)

  root.updateMatrixWorld(true)
  const bounds = new THREE.Box3()
  for (const mesh of fixed) bounds.expandByObject(mesh)

  return {
    root,
    span: SIDEWINDER_SPAN,
    // A small ship: a little smaller than the Mandalay on screen.
    displayScale: 0.85,
    solids,
    bounds,
    gear,
    smallGuns,
    mediumGuns: [],
    scoopHinge,
    scoopGlow,
    // Hinged at the back: a negative turn about X drops the forward edge.
    scoopOpen: (-52 * Math.PI) / 180,
    // No engines that swivel: it steers with its thrusters alone.
    wingEngines: [],
    plumes,
    wingThrusterGlow,
    wingThrusterColor: BLUE,
    wingThrusterHalos,
    puffs,
    primaryBeams,
    secondaryBeams,
    headlights,
    shield,
    fsdVents,
    ventGlow,
    flash,
    streaks,
    heatsink,
    chaff,
  }
}
