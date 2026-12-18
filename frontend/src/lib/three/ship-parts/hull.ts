// A hand-built Mandalay (Zorgon Peterson's explorer in Elite Dangerous), shaped from published
// top, front, rear and underside views. It is a likeness made for this app, not the game's asset.
//   - deep, chined fuselage with a blunt forked nose and the long amber canopy right at the front
//   - high-set "paddle" wings: curved leading edge, squared tips that droop
//   - two large engines stacked on the centreline, flanked by two domed pods (tanks: they make
//     no thrust), a wide glowing thruster panel in each wing's trailing edge, always lit, and one
//     engine under each wing whose nozzle swivels to help pitch, roll and (a little) yaw
// Real proportions: 49.6 m long, 74.4 m span.
//
// Built in METRES, nose towards -Z, +X to the pilot's right, +Y up, centred on the origin.
// three/ship.ts scales it, poses it and drives the moving parts and effects returned here.
import * as THREE from 'three'
import {
  CHAFF_COUNT,
  STREAK_COUNT,
  WING_THRUSTER_COLOR,
  WING_THRUSTER_HALO,
  beamConeGeo,
  curve,
  glow,
  gunBeams,
  gearFactory,
  gunFactory,
  hasCanvas,
  loft,
  mirrorX,
  oneShotEffects,
  planUVFor,
  plumeGeo,
  sect,
  setGlow,
  skinTools,
  softGlow,
  type FsdVent,
  type GearLeg,
  type Gun,
  type P2,
  type Plume,
  type Puff,
  type ShipParts,
  type Station,
} from './common'

export { CHAFF_COUNT, STREAK_COUNT, WING_THRUSTER_COLOR, WING_THRUSTER_HALO, setGlow }
export type { FsdVent, Gun, Plume, Puff, ShipParts }

export const SHIP_LENGTH = 49.6
export const SHIP_SPAN = 74.4
/** Where the fuselage ends aft, closed by a flat cap facing +Z. Parts behind it must not end flush with it. */
export const FUSELAGE_TAIL_Z = 16

// ------------------------------------------------------------------ surface map

/** The map covers this much of the ship seen from above (metres), centred on the origin. */
const MAP_W = 80
const MAP_D = 56

/** Texture coordinates from straight above: the surface map is a plan view of the ship. */
function planUV(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  return planUVFor(geo, MAP_W, MAP_D)
}


// Wing outline, right wing, from the top view: leading and trailing edge positions along the span.
const WING_ROOT = 7.5
const WING_TIP = SHIP_SPAN / 2
const wingLead = curve([[7.5, -11.6], [11.6, -9.1], [16.3, -6.4], [22.4, -3.3], [28.9, 0.2], [33.6, 3.4], [36.2, 6.4], [WING_TIP, 8.4]])
const wingTrail = curve([[7.5, 10.2], [17, 9.4], [23.4, 10.9], [30, 12.6], [WING_TIP, 13.8]])
/** Height of the wing's mid-surface: a slight rise from the root, then the outer panel droops. */
const wingY = (x: number) => (x < 14 ? 1.3 + (0.3 * (x - WING_ROOT)) / 6.5 : 1.6 - 3.2 * ((x - 14) / (WING_TIP - 14)) ** 1.6)
const wingThick = (x: number) => 3.2 - 2.45 * ((x - WING_ROOT) / (WING_TIP - WING_ROOT)) ** 0.8
/** How square the wing's lens-shaped section is (see `sect`). */
const WING_SECTION_P = 0.8
/** Height of the wing's upper surface at a point of the plan view. */
function wingTop(x: number, z: number): number {
  const lead = wingLead(x)
  const trail = wingTrail(x)
  const u = Math.min(1, Math.abs(z - (lead + trail) / 2) / ((trail - lead) / 2))
  const c = u ** (1 / WING_SECTION_P)
  return wingY(x) + (wingThick(x) / 2) * Math.sqrt(1 - c * c) ** WING_SECTION_P
}

/**
 * Frame shift drive heat vents: two sockets in each wing root, each with a cylinder that rises
 * out of it. [distance from the centreline, position along the ship], for the right wing.
 */
const VENT_AT: P2[] = [
  [11.1, 1.6],
  [11.1, 4.8],
]
const VENT_SOCKET_R = 0.98
const VENT_R = 0.78
/** How far a vent rises out of its socket. */
const VENT_RISE = 0.85

/**
 * Plan-view surface map: plating, panel lines, vents, flap bands and markings. Returns null where
 * no canvas exists (unit tests), and the hull falls back to a plain colour.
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
  const m = W / MAP_W // pixels per metre
  let seed = 20240917
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0
    return seed / 4294967296
  }
  g.fillStyle = '#93a0b1'
  g.fillRect(0, 0, W, H)
  // Plating: patches a little lighter or darker than their neighbours.
  for (let i = 0; i < 520; i++) {
    const x = rnd() * W
    const z = rnd() * H
    const w = (2 + rnd() * 7) * m
    const d = (1.5 + rnd() * 5) * m
    g.fillStyle = rnd() < 0.5 ? `rgba(255,255,255,${0.03 + rnd() * 0.07})` : `rgba(40,55,75,${0.03 + rnd() * 0.08})`
    g.fillRect(x, z, w, d)
  }
  const line = (x0: number, z0: number, x1: number, z1: number, a = 0.5, w = 1.6) => {
    g.strokeStyle = `rgba(52,62,76,${a})`
    g.lineWidth = w
    g.beginPath()
    g.moveTo(X(x0), Z(z0))
    g.lineTo(X(x1), Z(z1))
    g.stroke()
  }
  const poly = (pts: P2[], fill: string) => {
    g.fillStyle = fill
    g.beginPath()
    pts.forEach(([x, z], i) => (i ? g.lineTo(X(x), Z(z)) : g.moveTo(X(x), Z(z))))
    g.closePath()
    g.fill()
  }
  for (const sx of [1, -1]) {
    // Wing panel lines: along the span (following the sweep) and across the chord.
    for (const f of [0.18, 0.36, 0.55, 0.72, 0.87]) {
      for (let x = WING_ROOT; x < WING_TIP - 1; x += 1) {
        const z0 = wingLead(x) + (wingTrail(x) - wingLead(x)) * f
        const z1 = wingLead(x + 1) + (wingTrail(x + 1) - wingLead(x + 1)) * f
        line(sx * x, z0, sx * (x + 1), z1, 0.42)
      }
    }
    for (const x of [10.5, 13.5, 17, 21, 25, 29, 32.5, 35.3]) line(sx * x, wingLead(x), sx * x, wingTrail(x), 0.45)
    // Dark flap band along the outer trailing edge.
    const flap: P2[] = []
    for (let x = 22; x <= 36.6; x += 1.2) flap.push([sx * x, wingTrail(x) - 0.1])
    for (let x = 36.6; x >= 22; x -= 1.2) flap.push([sx * x, wingTrail(x) - 2.5])
    poly(flap, '#39424f')
    for (let x = 23; x < 36; x += 2.2) line(sx * x, wingTrail(x) - 2.5, sx * x, wingTrail(x), 0.9, 2.5)
    // Dark service panel along the wing root, with round ports.
    poly([[sx * 9.6, -3], [sx * 12.6, -1.6], [sx * 12.6, 8.4], [sx * 9.6, 8.4]], '#3b4450')
    // The two sockets the frame shift drive vents rise out of.
    for (const [vx, vz] of VENT_AT) {
      g.fillStyle = '#14181e'
      g.beginPath()
      g.arc(X(sx * vx), Z(vz), VENT_SOCKET_R * m, 0, Math.PI * 2)
      g.fill()
    }
    // Ridge vents: dark slats.
    poly([[sx * 4.1, 0], [sx * 7.1, 0], [sx * 7.1, 7.4], [sx * 4.1, 7.4]], '#262b33')
    for (let z = 0.6; z < 7.4; z += 0.8) line(sx * 4.3, z, sx * 6.9, z, 0.9, 2)
    // Fuselage plate seams.
    for (const x of [2.2, 3.2, 8.2]) line(sx * x, -20, sx * x, 14, 0.5, 2)
    for (const z of [-19, -14.5, -9, -3.5, 1.5, 8.5, 12]) line(sx * 0.2, z, sx * 8.2, z, 0.4)
    // Wing marking: an orange chevron pointing forward, with a darker outline.
    for (const [off, col] of [[0, '#8a3a12'], [0.25, '#f07a28']] as const) {
      const cx = sx * 27.5
      const cz = 4.6
      const s = 2.6 - off
      poly([[cx, cz - s], [cx + s * 0.95, cz + s * 0.7], [cx + s * 0.5, cz + s * 0.7], [cx, cz - s * 0.2], [cx - s * 0.5, cz + s * 0.7], [cx - s * 0.95, cz + s * 0.7]], col)
    }
    // Tip light housing.
    poly([[sx * 34.6, 9.6], [sx * 36.4, 9.9], [sx * 36.4, 11.6], [sx * 34.6, 11.3]], '#2a3038')
    g.fillStyle = '#e7ecf2'
    g.fillRect(X(sx * 35.5) - 0.35 * m, Z(10.6) - 0.35 * m, 0.7 * m, 0.7 * m)
  }
  // Red triangle on the spine behind the canopy.
  poly([[0, -11.5], [0.9, -9.9], [-0.9, -9.9]], '#c8452f')
  // Fine grain so the plating does not look painted on.
  const img = g.getImageData(0, 0, W, H)
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (rnd() - 0.5) * 12
    img.data[i] += n
    img.data[i + 1] += n
    img.data[i + 2] += n
  }
  g.putImageData(img, 0, 0)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.flipY = false
  t.anisotropy = 8
  return t
}

export function buildShipParts(): ShipParts {
  const root = new THREE.Group()
  root.name = 'mandalay'
  const solids: THREE.Mesh[] = []
  const fixed: THREE.Mesh[] = []

  const map = surfaceMap()
  const skin = map ? 0xffffff : 0x93a0b1
  // Fuselage plates: crisp facets, with the underside faces shaded darker.
  const plateMat = new THREE.MeshStandardMaterial({ color: skin, map, metalness: 0.5, roughness: 0.42, vertexColors: true, flatShading: true })
  // Wings and fairings: smooth.
  const skinMat = new THREE.MeshStandardMaterial({ color: skin, map, metalness: 0.5, roughness: 0.42 })
  const panelMat = new THREE.MeshStandardMaterial({ color: 0x7a8696, metalness: 0.55, roughness: 0.45 })
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x242931, metalness: 0.55, roughness: 0.5 })
  const engineMat = new THREE.MeshStandardMaterial({ color: 0x191b20, metalness: 0.7, roughness: 0.42 })
  const ribMat = new THREE.MeshStandardMaterial({ color: 0x2c3038, metalness: 0.75, roughness: 0.35 })
  const canopyMat = new THREE.MeshStandardMaterial({
    color: 0xe9902f,
    emissive: 0xa5480c,
    emissiveIntensity: 0.5,
    metalness: 0.35,
    roughness: 0.08,
    transparent: true,
    opacity: 0.9,
  })

  const solid = (geo: THREE.BufferGeometry, mat: THREE.Material, parent: THREE.Object3D = root, name = ''): THREE.Mesh => {
    const m = new THREE.Mesh(geo, mat)
    if (name) m.name = name
    parent.add(m)
    solids.push(m)
    fixed.push(m)
    return m
  }
  /** A part and its mirror image on the other side. */
  const pair = (geo: THREE.BufferGeometry, mat: THREE.Material, name: string, uv = false) => {
    solid(uv ? planUV(geo) : geo, mat, root, `${name}-r`)
    const l = mirrorX(geo)
    solid(uv ? planUV(l) : l, mat, root, `${name}-l`)
  }

  // ---------------------------------------------------------------- fuselage
  // Eight-sided, chined section: deck, shoulder (widest), chine, keel. Counter-clockwise from the
  // keel's right corner.
  const body = (deckW: number, deckY: number, w: number, shoulderY: number, chineW: number, chineY: number, keelW: number, keelY: number): P2[] => [
    [keelW, keelY],
    [chineW, chineY],
    [w, shoulderY],
    [deckW, deckY],
    [-deckW, deckY],
    [-w, shoulderY],
    [-chineW, chineY],
    [-keelW, keelY],
  ]
  // Faces below the shoulder line are the darker underside; the keel is darkest.
  const underside = (_x: number, y: number) => (y < -3 ? 0.34 : y < -0.6 ? 0.52 : 1)
  solid(
    planUV(
      loft(
        [
          // The belly runs flat and deep under the SRV bay and cargo hold (the published section's
          // longitudinal view) and towards the tail. Ahead of it the underside is concave (the
          // blueprint's side view): high and nearly level under the cockpit and the long prow, then
          // sweeping down ever more steeply into the belly just ahead of the middle.
          { at: -24.6, pts: body(1.2, -0.3, 2.3, -0.8, 2.0, -1.5, 1.2, -2.0) },
          { at: -22, pts: body(2.2, 0.3, 3.8, -0.3, 3.3, -1.7, 2.0, -2.2) },
          { at: -18, pts: body(3.2, 0.9, 5.4, 0.1, 4.4, -1.9, 2.6, -2.5) },
          { at: -14, pts: body(4.2, 1.5, 6.8, 0.6, 5.2, -2.1, 3.0, -2.9) },
          { at: -10, pts: body(5.0, 1.9, 7.8, 0.9, 5.5, -2.3, 3.1, -3.5) },
          { at: -6.5, pts: body(5.4, 2.1, 8.2, 1.1, 5.6, -2.5, 3.2, -4.4) },
          { at: -3.5, pts: body(5.5, 2.15, 8.3, 1.15, 5.6, -2.6, 3.2, -5.5) },
          { at: -1.5, pts: body(5.6, 2.2, 8.4, 1.2, 5.6, -2.7, 3.2, -6.2) },
          { at: 0, pts: body(5.6, 2.2, 8.4, 1.2, 5.6, -2.7, 3.2, -6.4) },
          { at: 7, pts: body(5.4, 2.2, 8.0, 1.2, 5.2, -2.5, 3.0, -6.4) },
          { at: 12, pts: body(4.4, 2.0, 6.2, 1.0, 4.2, -1.9, 2.4, -4.6) },
          { at: FUSELAGE_TAIL_Z, pts: body(3.0, 1.6, 4.2, 0.8, 3.0, -1.1, 1.6, -2.9) },
        ],
        true,
        underside,
      ),
    ),
    plateMat,
    root,
    'fuselage',
  )
  // The fork: a short prong each side of the canopy, reaching a little ahead of the nose.
  const white = () => 1
  const prong = (cx: number, hw: number, top: number, bot: number): P2[] => [
    [cx + hw, bot],
    [cx + hw, top - 0.3],
    [cx + hw * 0.4, top],
    [cx - hw * 0.4, top],
    [cx - hw, top - 0.3],
    [cx - hw, bot],
  ]
  pair(
    loft(
      [
        { at: -25.6, pts: prong(1.75, 0.35, -1.0, -1.6) },
        { at: -24.4, pts: prong(1.8, 0.75, -0.45, -1.9) },
        { at: -22.5, pts: prong(2.0, 0.9, 0.0, -2.2) },
      ],
      true,
      white,
    ),
    plateMat,
    'prong',
    true,
  )

  // Canopy: a long amber teardrop starting right at the nose, on a dark sill.
  const deck = curve([[-24.6, -0.3], [-22, 0.3], [-18, 0.9], [-14, 1.5], [-9, 2.0]])
  const canopyAt: [number, number, number][] = [
    [-24.3, 0.9, 0.35],
    [-23, 2.3, 1.0],
    [-21, 3.4, 1.55],
    [-18.6, 3.7, 1.7],
    [-16.6, 2.9, 1.2],
    [-15.2, 1.3, 0.4],
  ]
  solid(loft(canopyAt.map(([z, w, h]) => ({ at: z, pts: sect(w, h, 0.35, 0, deck(z) - 0.1, 20, 1) }))), canopyMat, root, 'canopy')
  solid(loft(canopyAt.map(([z, w]) => ({ at: z, pts: sect(w + 0.7, 0.28, 0.3, 0, deck(z) - 0.05, 20, 1) }))), darkMat, root, 'canopy-sill')
  for (const z of [-21.6, -18]) {
    // Frame hoops across the glass.
    const hw = z < -20 ? 1.62 : 1.9
    const hoop = solid(new THREE.TorusGeometry(hw, 0.13, 6, 20, Math.PI), darkMat, root, 'canopy-frame')
    hoop.position.set(0, deck(z) - 0.1, z)
    hoop.scale.y = (z < -20 ? 1.45 : 1.75) / hw
  }

  // Spine and the two long ridges beside it, each a raised plate with sloping sides.
  const ridge = (cx: number, hw: number, base: number, top: number, slope = 0.6): P2[] => [
    [cx + hw, base],
    [cx + hw - slope, top],
    [cx - hw + slope, top],
    [cx - hw, base],
  ]
  solid(
    planUV(
      loft(
        [
          { at: -15.2, pts: ridge(0, 1.1, 1.2, 1.6, 0.3) },
          { at: -11, pts: ridge(0, 1.9, 1.7, 3.0) },
          { at: 2, pts: ridge(0, 2.1, 2.1, 3.5) },
          { at: 8.5, pts: ridge(0, 2.3, 2.1, 3.8) },
        ],
        true,
        white,
      ),
    ),
    plateMat,
    root,
    'spine',
  )
  pair(
    loft(
      [
        { at: -13.5, pts: ridge(5.0, 1.6, 1.4, 1.8, 0.3) },
        { at: -9, pts: ridge(5.5, 2.4, 1.9, 2.9) },
        { at: 8, pts: ridge(5.6, 2.5, 2.1, 3.0) },
        { at: 11.5, pts: ridge(5.0, 2.0, 1.9, 2.4, 0.4) },
      ],
      true,
      white,
    ),
    plateMat,
    'ridge',
    true,
  )

  // ---------------------------------------------------------------- wings
  // Lofted along the span, then turned to lie along X. In a section the first coordinate is -Z.
  const stations = [WING_ROOT, 10, 13, 16.5, 20, 24, 28, 32, 35, 36.4, WING_TIP]
  const wing = loft(
    stations.map((x) => {
      const zl = wingLead(x)
      const zt = wingTrail(x)
      return { at: x, pts: sect(zt - zl, wingThick(x) / 2, wingThick(x) / 2, -(zl + zt) / 2, wingY(x), 18, WING_SECTION_P) }
    }),
  )
  wing.rotateY(Math.PI / 2)
  pair(wing, skinMat, 'wing', true)

  // Intake vent in each wing root's leading edge (published views): a rounded slot with a raised
  // lip, dark inside, closed by upright slats. Each part is made square (u along the span from
  // VENT.x0, v up, w back from the face) and then bent onto the wing, so the vent follows the swept
  // leading edge and sits in the wing like part of it.
  const VENT = { x0: 8.7, x1: 12.9, h: 1.5, lip: 0.24, depth: 1.7, ahead: 0.5 }
  const ventW = VENT.x1 - VENT.x0
  const ventMid = (x: number) => wingY(x) - 0.05
  const bend = (geo: THREE.BufferGeometry): THREE.BufferGeometry => {
    const pos = geo.getAttribute('position')
    const nor = geo.getAttribute('normal')
    for (let i = 0; i < pos.count; i++) {
      const x = VENT.x0 + pos.getX(i)
      if (nor) {
        // Normals go by the inverse transpose of the bend: shear along the span.
        const dLead = (wingLead(x + 0.05) - wingLead(x - 0.05)) / 0.1
        const dMid = (ventMid(x + 0.05) - ventMid(x - 0.05)) / 0.1
        const n = new THREE.Vector3(nor.getX(i) - dMid * nor.getY(i) - dLead * nor.getZ(i), nor.getY(i), nor.getZ(i)).normalize()
        nor.setXYZ(i, n.x, n.y, n.z)
      }
      pos.setXYZ(i, x, ventMid(x) + pos.getY(i), wingLead(x) - VENT.ahead + pos.getZ(i))
    }
    geo.computeBoundingBox()
    geo.computeBoundingSphere()
    return geo
  }
  const roundRect = (u0: number, u1: number, h: number, r: number, path: THREE.Path = new THREE.Shape()) => {
    path.moveTo(u0 + r, -h / 2)
    path.lineTo(u1 - r, -h / 2)
    path.quadraticCurveTo(u1, -h / 2, u1, -h / 2 + r)
    path.lineTo(u1, h / 2 - r)
    path.quadraticCurveTo(u1, h / 2, u1 - r, h / 2)
    path.lineTo(u0 + r, h / 2)
    path.quadraticCurveTo(u0, h / 2, u0, h / 2 - r)
    path.lineTo(u0, -h / 2 + r)
    path.quadraticCurveTo(u0, -h / 2, u0 + r, -h / 2)
    return path
  }
  const ventR = VENT.h * 0.42
  const inner = { u0: VENT.lip, u1: ventW - VENT.lip, h: VENT.h - 2 * VENT.lip, r: ventR - VENT.lip * 0.6 }
  const lipShape = roundRect(0, ventW, VENT.h, ventR) as THREE.Shape
  lipShape.holes.push(roundRect(inner.u0, inner.u1, inner.h, inner.r, new THREE.Path()))
  pair(
    bend(new THREE.ExtrudeGeometry(lipShape, { depth: VENT.depth, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.07, bevelSegments: 2, curveSegments: 8 })),
    panelMat,
    'intake-lip',
  )
  // The dark back of the slot, a little in front of the wing's leading edge so the edge stays hidden.
  const backGeo = new THREE.ShapeGeometry(roundRect(inner.u0, inner.u1, inner.h, inner.r) as THREE.Shape, 8)
  // Turned to face forward (-w); the outline is symmetric, so shifting it back across fits it again.
  backGeo.rotateY(Math.PI)
  backGeo.translate(ventW, 0, VENT.ahead - 0.04)
  pair(bend(backGeo), darkMat, 'intake')
  // Upright slats across the slot, each as tall as the opening is where it stands.
  const SLATS = 11
  for (let k = 1; k <= SLATS; k++) {
    const u = inner.u0 + ((inner.u1 - inner.u0) * k) / (SLATS + 1)
    const fromEnd = Math.min(u - inner.u0, inner.u1 - u)
    const cut = fromEnd < inner.r ? inner.r - Math.sqrt(inner.r ** 2 - (inner.r - fromEnd) ** 2) : 0
    const slatH = inner.h - 2 * cut - 0.04
    if (slatH < 0.2) continue
    const d = VENT.ahead - 0.1
    const slat = new THREE.BoxGeometry(0.07, slatH, d)
    slat.translate(u, 0, 0.06 + d / 2)
    pair(bend(slat), panelMat, 'intake-slat')
  }

  // The cowl: a rounded fairing that rises out of the spine and climbs to the top engine's front, so
  // the engine sits at the end of a ramp of hull (published views) rather than standing on a flat
  // deck. Its back end is inside the engine's casing.
  const cowl = (z: number, hw: number, top: number, base = 3.0): Station => {
    const pts: P2[] = []
    const N = 16
    for (let k = 0; k <= N; k++) {
      const a = (k / N) * Math.PI
      const c = Math.cos(a)
      pts.push([hw * Math.sign(c) * Math.abs(c) ** 0.55, base + (top - base) * Math.sin(a) ** 0.55])
    }
    return { at: z, pts }
  }
  solid(
    planUV(loft([cowl(-6, 1.2, 3.3), cowl(-2, 1.6, 3.9), cowl(1.5, 2.1, 4.9, 2.3), cowl(4.5, 2.5, 6.0, 2.2), cowl(6.5, 2.65, 6.7, 2.2), cowl(7.6, 2.7, 6.95, 2.2)], false, white)),
    plateMat,
    root,
    'cowl',
  )

  // Housing on top of each wing, above its engine.
  const POD_X = 18
  const podY = wingY(POD_X) + 0.5
  pair(
    loft([
      { at: -5.5, pts: sect(3.2, 0.5, 0.3, POD_X, podY) },
      { at: -2.5, pts: sect(5.2, 1.5, 0.4, POD_X, podY) },
      { at: 7, pts: sect(5.2, 1.6, 0.4, POD_X, podY) },
      { at: 10, pts: sect(4.0, 1.0, 0.3, POD_X, podY) },
    ]),
    panelMat,
    'pod',
  )
  for (const sx of [1, -1]) {
    const grille = solid(new THREE.BoxGeometry(3.2, 0.5, 3.4), darkMat, root, 'pod-grille')
    grille.position.set(sx * POD_X, podY + 1.42, -0.6)
    grille.rotation.x = 0.12
    const port = solid(new THREE.CylinderGeometry(0.9, 0.9, 0.3, 18), darkMat, root, 'pod-port')
    port.position.set(sx * POD_X, podY + 1.5, 5.2)
  }

  // ---------------------------------------------------------------- engines
  const plumeShape = plumeGeo()
  const plumes: Plume[] = []
  /**
   * An engine pointing along +Z from its origin: casing with cooling ribs, a nozzle, the glowing
   * throat, and a plume (outer flame with a brighter core) that three/ship.ts stretches.
   */
  const engine = (r: number, len: number, color: number, core: number, plume: Pick<Plume, 'idle' | 'gain' | 'boost'>, parent: THREE.Object3D, movable = false) => {
    const g = new THREE.Group()
    g.name = 'engine'
    parent.add(g)
    const add = (geo: THREE.BufferGeometry, mat: THREE.Material, z: number) => {
      geo.rotateX(Math.PI / 2)
      const m = new THREE.Mesh(geo, mat)
      m.position.z = z
      g.add(m)
      solids.push(m)
      if (!movable) fixed.push(m)
      return m
    }
    const casing = len * 0.72
    add(new THREE.CylinderGeometry(r, r * 0.94, casing, 28), engineMat, casing / 2)
    const ribs = Math.max(3, Math.round(casing / 2.2))
    for (let i = 0; i < ribs; i++) add(new THREE.CylinderGeometry(r * 1.1, r * 1.1, 0.55, 28), ribMat, 0.9 + (i * (casing - 1.8)) / (ribs - 1))
    // Nozzle: a short flared ring, open at the back.
    add(new THREE.CylinderGeometry(r * 0.98, r * 0.86, len - casing, 28, 1, true), ribMat, casing + (len - casing) / 2)
    const throat = new THREE.Mesh(new THREE.CircleGeometry(r * 0.8, 28), new THREE.MeshBasicMaterial({ color, toneMapped: false }))
    throat.name = 'engine-throat'
    throat.position.z = len - 0.6
    g.add(throat)
    const flame = new THREE.Mesh(plumeShape, glow(color, 0.75, true))
    flame.name = 'plume'
    flame.position.z = len - 0.4
    const inner = new THREE.Mesh(plumeShape, glow(core, 0.9, true))
    inner.scale.set(0.5, 0.5, 0.62)
    flame.add(inner)
    g.add(flame)
    plumes.push({ mesh: flame, radius: r * 0.8, throat, color: new THREE.Color(color), ...plume })
    return g
  }
  const WARM = 0xffa255
  const WARM_CORE = 0xfff0d0
  const COOL = 0x79bfff
  const COOL_CORE = 0xe8f6ff
  // Two large engines stacked on the centreline.
  engine(2.75, 15.5, WARM, WARM_CORE, { idle: 3, gain: 20, boost: 18 }, root).position.set(0, 4.5, 7)
  engine(2.5, 12.5, WARM, WARM_CORE, { idle: 2.6, gain: 17, boost: 16 }, root).position.set(0, -1.7, 9.5)
  // Between them, one each side: a ribbed pod closed by a dome. These are not engines.
  for (const sx of [1, -1]) {
    const pod = new THREE.Group()
    pod.name = 'tail-pod'
    pod.position.set(sx * 3.9, 1.5, 10)
    root.add(pod)
    const R = 1.55
    const LEN = 6.2
    const add = (geo: THREE.BufferGeometry, mat: THREE.Material, z: number) => {
      geo.rotateX(Math.PI / 2)
      const m = new THREE.Mesh(geo, mat)
      m.position.z = z
      pod.add(m)
      solids.push(m)
      fixed.push(m)
    }
    add(new THREE.CylinderGeometry(R, R, LEN, 28), engineMat, LEN / 2)
    for (const z of [1.0, 3.1, 5.2]) add(new THREE.CylinderGeometry(R * 1.08, R * 1.08, 0.45, 28), ribMat, z)
    // The dome: half a sphere, slightly flattened, facing aft.
    const dome = new THREE.SphereGeometry(R, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2)
    dome.scale(1, 0.8, 1)
    add(dome, engineMat, LEN)
  }
  // Struts tying the engine cluster to the tail. The brace runs from z 11 to a little aft of the
  // fuselage's end (FUSELAGE_TAIL_Z): ending flush with it, its dark back face and the hull's end
  // cap would share one plane between the engines and flicker as the depth test picks either.
  const BRACE_FRONT = 11
  const BRACE_BACK = FUSELAGE_TAIL_Z + 0.5
  const brace = solid(new THREE.BoxGeometry(3.2, 9, BRACE_BACK - BRACE_FRONT), darkMat, root, 'engine-brace')
  brace.position.set(0, 1.4, (BRACE_FRONT + BRACE_BACK) / 2)
  const saddle = solid(new THREE.BoxGeometry(5, 1.6, 9), panelMat, root, 'engine-saddle')
  saddle.position.set(0, 2.9, 10.5)

  // One engine under each wing. Its nacelle runs through the wing's trailing edge and is fixed;
  // behind it, clear of the wing, the nozzle sits in a ball joint and swivels to help the ship
  // turn. Swivelling the whole engine would push its casing up through the wing's skin.
  const NACELLE_R = 2.05
  const NACELLE_FRONT = 7.2
  /**
   * The nacelle ends just behind the trailing edge; the nozzle's ball joint sits further back,
   * showing in the gap. The gap is what lets the nozzle tilt: tipped 40 degrees, the front rim of
   * its casing swings about 1.2 m forward of the joint, and must stay in the open behind the nacelle.
   */
  const NACELLE_END = 10.8
  const WING_ENGINE_HINGE_Z = 12
  const NOZZLE_R = 1.85
  const wingEngines = [1, -1].map((sx) => {
    const y = wingY(POD_X) - 1.6
    const nacelle = new THREE.Group()
    nacelle.name = 'wing-nacelle'
    nacelle.position.set(sx * POD_X, y, NACELLE_FRONT)
    root.add(nacelle)
    const len = NACELLE_END - NACELLE_FRONT
    const part = (geo: THREE.BufferGeometry, z: number, mat: THREE.Material = engineMat) => {
      const m = new THREE.Mesh(geo, mat)
      m.position.z = z
      nacelle.add(m)
      solids.push(m)
      fixed.push(m)
    }
    part(new THREE.SphereGeometry(2.3, 20, 14), 0)
    part(new THREE.CylinderGeometry(NACELLE_R, NACELLE_R, len, 28).rotateX(Math.PI / 2), len / 2)
    for (const z of [1.6, len - 1.2]) part(new THREE.CylinderGeometry(NACELLE_R * 1.1, NACELLE_R * 1.1, 0.55, 28).rotateX(Math.PI / 2), z, ribMat)
    // The socket's lip at the back of the nacelle, around the nozzle's ball.
    part(new THREE.TorusGeometry(NACELLE_R * 0.98, 0.16, 8, 28), len - 0.05, ribMat)

    const pivot = new THREE.Group()
    pivot.name = 'wing-engine'
    pivot.position.set(sx * POD_X, y, WING_ENGINE_HINGE_Z)
    root.add(pivot)
    const ball = new THREE.Mesh(new THREE.SphereGeometry(NOZZLE_R * 1.04, 24, 16), engineMat)
    pivot.add(ball)
    solids.push(ball)
    engine(NOZZLE_R, 3.2, COOL, COOL_CORE, { idle: 1.8, gain: 11, boost: 10 }, pivot, true)
    return pivot
  })

  // Outboard of each wing engine, in the trailing edge: a wide thruster whose panel glows
  // yellow-orange all the time the ship is flying. Seen from behind the panel is wider than tall,
  // with short chamfers on its top corners and long ones on its bottom corners, framed by a pale
  // bevelled bezel. It is made of deep horizontal louvres: square on it reads as one glowing
  // panel, from the side as a stack of lit slats whose ends trace a chevron.
  const THR_X = 27.5
  const THR_W = 1.95 // half width of the glowing panel
  const THR_H = 1.05 // half height
  const CHAMFER_TOP = 0.32
  const CHAMFER_BOTTOM: P2 = [0.95, 0.7] // across, up
  /** The panel's outline grown by `g` metres all round (chamfers grow a little with it). */
  const thrusterOutline = (g: number): P2[] => {
    const w = THR_W + g
    const h = THR_H + g
    const ct = CHAMFER_TOP + g * 0.4
    const [cbx, cby] = [CHAMFER_BOTTOM[0] + g * 0.4, CHAMFER_BOTTOM[1] + g * 0.4]
    return [
      [-w + cbx, -h],
      [w - cbx, -h],
      [w, -h + cby],
      [w, h - ct],
      [w - ct, h],
      [-w + ct, h],
      [-w, h - ct],
      [-w, -h + cby],
    ]
  }
  /** Half width of the glowing panel at height `y`. */
  const thrusterHalfWidth = (y: number) => {
    const [cbx, cby] = CHAMFER_BOTTOM
    if (y < -THR_H + cby) return THR_W - cbx * ((-THR_H + cby - y) / cby)
    if (y > THR_H - CHAMFER_TOP) return THR_W - (y - (THR_H - CHAMFER_TOP))
    return THR_W
  }
  const toShape = (pts: P2[]) => new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)))
  // Housing (from z -1.6 to the panel at +1.6), and the bezel standing proud of it, to z +2.3.
  const HOUSING_BACK = 1.6
  const BEZEL = 0.7
  const housingGeo = new THREE.ExtrudeGeometry(toShape(thrusterOutline(0.5)), { depth: 2 * HOUSING_BACK, bevelEnabled: false })
  housingGeo.translate(0, 0, -HOUSING_BACK)
  const bezelShape = toShape(thrusterOutline(0.32))
  bezelShape.holes.push(new THREE.Path(thrusterOutline(0).map(([x, y]) => new THREE.Vector2(x, y))))
  const bezelGeo = new THREE.ExtrudeGeometry(bezelShape, { depth: BEZEL - 0.08, bevelEnabled: true, bevelSize: 0.06, bevelThickness: 0.08, bevelSegments: 1 })
  bezelGeo.translate(0, 0, HOUSING_BACK)
  const panelGeo = new THREE.ShapeGeometry(toShape(thrusterOutline(0)))
  // Louvres: N slats from top to bottom, each as wide as the panel at its height.
  const LOUVRES = 7
  const louvreGeos: THREE.BufferGeometry[] = []
  for (let i = 0; i < LOUVRES; i++) {
    const pitch = (2 * THR_H) / LOUVRES
    const y = -THR_H + pitch * (i + 0.5)
    const g = new THREE.BoxGeometry(2 * thrusterHalfWidth(y) - 0.12, pitch * 0.5, BEZEL - 0.2)
    g.translate(0, y, HOUSING_BACK + (BEZEL - 0.2) / 2 + 0.04)
    louvreGeos.push(g)
  }
  const wingThrusterGlow = new THREE.MeshBasicMaterial({ color: WING_THRUSTER_COLOR, toneMapped: false })
  const wingThrusterHalos: THREE.Mesh[] = []
  // The wing droops out here; the thruster sits square to it.
  const droop = Math.atan2(wingY(THR_X + 1) - wingY(THR_X - 1), 2)
  for (const sx of [1, -1]) {
    const thr = new THREE.Group()
    thr.name = 'wing-thruster'
    thr.position.set(sx * THR_X, wingY(THR_X) - wingThick(THR_X) / 2 - 1.15, wingTrail(THR_X) - 1.5)
    thr.rotation.z = sx * droop
    root.add(thr)
    for (const [geo, mat, name] of [
      [housingGeo, engineMat, 'wing-thruster-housing'],
      [bezelGeo, panelMat, 'wing-thruster-bezel'],
    ] as const) {
      const m = new THREE.Mesh(geo, mat)
      m.name = name
      thr.add(m)
      solids.push(m)
      fixed.push(m)
    }
    const panel = new THREE.Mesh(panelGeo, wingThrusterGlow)
    panel.name = 'wing-thruster-glow'
    panel.position.z = HOUSING_BACK + 0.02
    thr.add(panel)
    for (const g of louvreGeos) {
      const slat = new THREE.Mesh(g, wingThrusterGlow)
      slat.name = 'wing-thruster-louvre'
      thr.add(slat)
    }
    const halo = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), softGlow(0xff9a2a, 1.5))
    halo.name = 'wing-thruster-halo'
    halo.scale.set(3.0, 1.7, 1.8)
    halo.position.z = HOUSING_BACK + BEZEL + 0.2
    setGlow(halo, WING_THRUSTER_HALO)
    thr.add(halo)
    wingThrusterHalos.push(halo)
  }

  // ---------------------------------------------------------------- manoeuvring thrusters
  // Each puff points the way its exhaust goes, i.e. against the push it gives.
  const puffs: Puff[] = []
  const addPuff = (on: Puff['on'], sign: 1 | -1, at: [number, number, number], dir: [number, number, number], length = 5) => {
    const mesh = new THREE.Mesh(plumeShape, glow(0xbfe0ff, 0, true))
    mesh.position.set(...at)
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(...dir).normalize())
    mesh.visible = false
    root.add(mesh)
    puffs.push({ mesh, on, sign, length })
  }
  for (const sx of [1, -1] as const) {
    addPuff('vertical', 1, [sx * 4.4, -2.7, -15], [0, -1, 0])
    addPuff('vertical', 1, [sx * 30, wingY(30) - wingThick(30) / 2 - 0.15, 6.5], [0, -1, 0])
    addPuff('vertical', -1, [sx * 4.2, 1.6, -15], [0, 1, 0])
    addPuff('vertical', -1, [sx * 30, wingY(30) + wingThick(30) / 2 + 0.15, 6.5], [0, 1, 0])
    // Exhaust out of the side opposite to the slide.
    addPuff('lateral', sx, [-sx * 5.6, -0.6, -17], [-sx, 0, 0])
    addPuff('lateral', sx, [-sx * 6.4, -0.4, 13], [-sx, 0, 0])
    addPuff('ahead', -1, [sx * 2.4, -1.4, -24.6], [0, -0.1, -1], 6)
    addPuff('ahead', 1, [sx * 6.4, 0.4, 15.5], [0, 0, 1], 5)
  }

  // ---------------------------------------------------------------- hardpoints
  // Each gun stows inside the hull under a pair of bay doors: thin leaves shaped to the skin over
  // it, meeting along the middle and hinged along their outer edges. Deploying, the doors swing
  // out until they stand beside the gun's path, uncovering a dark well, and the gun rises out of
  // it on its post; stowing runs the other way (three/ship.ts sequences it).
  // The skin as triangles seen in the plan view, sorted into a 2 m grid, for quick heights.
  root.updateMatrixWorld(true)
  const { skinAt, skinPlate } = skinTools(fixed.filter((m) => m.name === 'fuselage' || m.name === 'spine' || m.name.startsWith('ridge-')))
  const makeGun = gunFactory({ root, solids, skinAt, skinPlate, darkMat, panelMat, ribMat, engineMat })
  // Two small ones on the nose either side of the canopy; four medium ones around the wing roots.
  const smallGuns = [1, -1].map((sx) => makeGun(sx * 3.6, 0.9, -17.5, false, 3.4, 0.7, 'small-hardpoint'))
  const mediumGuns = [
    ...[1, -1].map((sx) => makeGun(sx * 5.6, 3.0, 3.5, false, 4.8, 1.0, 'medium-hardpoint-top')),
    // Under the belly: stowed at the skin's own height there.
    ...[1, -1].map((sx) => makeGun(sx * 4.6, skinAt(sx * 4.6, 3.5, true), 3.5, true, 4.8, 1.0, 'medium-hardpoint-under')),
  ]

  const beams = (guns: Gun[], color: number, r: number, name: string) => gunBeams(root, guns, color, r, name)
  // Primary fire: the two small guns. Secondary: all four medium ones, above and below.
  const primaryBeams = beams(smallGuns, 0xff5a3c, 0.34, 'primary-beam')
  const secondaryBeams = beams(mediumGuns, 0x66d0ff, 0.42, 'secondary-beam')

  // ---------------------------------------------------------------- landing gear
  // From the published views: a nose leg on the concave sweep ahead of the belly, and a pair of main
  // legs well aft, under the sides near the tail, leaning out. The feet stand about 4 m below the
  // belly. Each folds forward into a well under bay doors (common.ts gearFactory).
  const makeLeg = gearFactory({ root, solids, skinAt, skinPlate, panelMat, engineMat, darkMat, ribMat, footY: -10.5 })
  const gear: GearLeg[] = [
    makeLeg(0, -6.6, { fold: 'fwd', r: 0.42, foot: [2.4, 0.45, 3.2] }),
    // Clear of the scoop (inboard) and the under-hull gun bays (ahead).
    ...[1, -1].map((sx) => makeLeg(sx * 3.5, 13, { fold: 'fwd', splay: (25 * Math.PI) / 180, r: 0.5, foot: [1.9, 0.5, 2.8] })),
  ]

  // ---------------------------------------------------------------- cargo scoop
  // A hatch in the flat belly under the SRV bay (published section), hinged along its aft edge:
  // opening, its forward edge drops, so the scoop's mouth faces the way the ship flies.
  const SCOOP = { front: 2, back: 7, w: 4.6 }
  const scoopY = skinAt(0, (SCOOP.front + SCOOP.back) / 2, true)
  const scoopHinge = new THREE.Group()
  scoopHinge.name = 'scoop'
  scoopHinge.position.set(0, scoopY - 0.02, SCOOP.back)
  const hatchGeo = new THREE.BoxGeometry(SCOOP.w, 0.3, SCOOP.back - SCOOP.front)
  hatchGeo.translate(0, 0, -(SCOOP.back - SCOOP.front) / 2)
  const hatch = new THREE.Mesh(hatchGeo, panelMat)
  scoopHinge.add(hatch)
  solids.push(hatch)
  root.add(scoopHinge)
  // The lit interior the open hatch uncovers: a thin glowing panel just OUTSIDE the belly skin
  // (inside, the closed hull hides it), shown only while the scoop is open (three/ship.ts).
  const scoopGlow = new THREE.Mesh(new THREE.BoxGeometry(SCOOP.w - 0.6, 0.06, SCOOP.back - SCOOP.front - 0.8), glow(0xff8a1f, 0))
  scoopGlow.name = 'scoop-glow'
  scoopGlow.position.set(0, scoopY - 0.05, (SCOOP.front + SCOOP.back) / 2)
  scoopGlow.visible = false
  root.add(scoopGlow)

  // ---------------------------------------------------------------- lights
  for (const [sx, color] of [
    [1, 0x34ff6a],
    [-1, 0xff3a30],
  ] as const) {
    const nav = new THREE.Mesh(new THREE.SphereGeometry(0.45, 12, 8), glow(color, 1))
    nav.position.set(sx * (WING_TIP - 0.2), wingY(WING_TIP - 0.2), 11.5)
    root.add(nav)
  }
  const coneShape = beamConeGeo()
  const headlights = [1, -1].map((sx) => {
    const m = new THREE.Mesh(coneShape, glow(0xeaf4ff, 0, true))
    m.position.set(sx * 1.8, -1.3, -25.4)
    m.scale.set(5, 5, 30)
    m.visible = false
    root.add(m)
    return m
  })

  // ---------------------------------------------------------------- one-shot effects
  const shield = new THREE.Mesh(new THREE.SphereGeometry(1, 36, 20), glow(0x58b8ff, 0))
  ;(shield.material as THREE.Material).side = THREE.FrontSide
  shield.scale.set(41, 13, 29)
  shield.position.set(0, 0.6, 0)
  shield.visible = false
  root.add(shield)

  // ---------------------------------------------------------------- frame shift drive
  // Each wing root has two sockets. A vent sits in each with its cap flush with the wing; while
  // the drive charges it rises out of the socket and its bands glow orange.
  const ventGlow = new THREE.MeshStandardMaterial({ color: 0x3a1c0a, emissive: 0xff5a12, emissiveIntensity: 0, metalness: 0.2, roughness: 0.5 })
  const fsdVents: FsdVent[] = []
  for (const sx of [1, -1])
    for (const [vx, vz] of VENT_AT) {
      const surface = wingTop(vx, vz)
      // The socket: a dark collar on the wing around the hole.
      const collar = solid(new THREE.TorusGeometry(VENT_SOCKET_R, 0.1, 8, 28), ribMat, root, 'fsd-socket')
      collar.rotation.x = Math.PI / 2
      collar.position.set(sx * vx, surface + 0.02, vz)
      // The vent. Its origin is the top of its cap; everything else hangs below that.
      const obj = new THREE.Group()
      obj.name = 'fsd-vent'
      const part = (geo: THREE.BufferGeometry, mat: THREE.Material, y: number) => {
        const m = new THREE.Mesh(geo, mat)
        m.position.y = y
        obj.add(m)
        solids.push(m)
      }
      const length = VENT_RISE + 0.25
      part(new THREE.CylinderGeometry(VENT_R, VENT_R, length, 24), ribMat, -length / 2)
      part(new THREE.CylinderGeometry(VENT_R + 0.05, VENT_R + 0.05, 0.12, 24), ribMat, -0.06)
      part(new THREE.CylinderGeometry(VENT_R * 0.6, VENT_R * 0.6, 0.06, 20), ventGlow, 0.01)
      for (const y of [-0.24, -0.47, -0.7]) part(new THREE.CylinderGeometry(VENT_R + 0.06, VENT_R + 0.06, 0.14, 24), ventGlow, y)
      const halo = new THREE.Mesh(new THREE.SphereGeometry(1.5, 20, 14), softGlow(0xff6a1a, 1.4))
      halo.position.y = -0.4
      obj.add(halo)
      const stowed = surface + 0.03
      obj.position.set(sx * vx, stowed, vz)
      root.add(obj)
      fsdVents.push({ obj, stowed, out: stowed + VENT_RISE, halo })
    }

  const { flash, streaks, heatsink, chaff } = oneShotEffects(root, 0.95)

  root.updateMatrixWorld(true)
  const bounds = new THREE.Box3()
  for (const m of fixed) bounds.expandByObject(m)

  return {
    root,
    span: SHIP_SPAN,
    solids,
    bounds,
    gear,
    smallGuns,
    mediumGuns,
    scoopHinge,
    // Hinged aft: a negative turn about X drops the forward edge.
    scoopOpen: (-52 * Math.PI) / 180,
    scoopGlow,
    wingEngines,
    plumes,
    wingThrusterGlow,
    wingThrusterColor: WING_THRUSTER_COLOR,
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
