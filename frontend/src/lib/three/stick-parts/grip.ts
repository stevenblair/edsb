// Gladiator NXT EVO "Space Combat Grip" Premium, right hand. Modelled in mm in the device frame
// (x right as the pilot sees it, y up from the table, +z towards the pilot), shaft axis at x = z = 0.
// Dimensions come from the author's photos, VKB product photos and the Joystick Diagrams line art.
import * as THREE from 'three'
import { discHatC1, ministickA1, ribbedHatA4, ringHatA3, roundButton } from './controls'
import {
  GRIP_V,
  V,
  circlePath,
  extrude,
  frameAt,
  inset,
  knurled,
  loft,
  mk,
  rbox,
  sideExtrude,
  smooth,
  smoothOutline,
  stick,
  type Mats,
  type V2,
} from './kit'

// ---------------------------------------------------------------- helpers

const ray = new THREE.Raycaster()

/** Extra forward lean of the grip about the top of the shaft (rad). */
const GRIP_LEAN = 0.12
const LEAN_PIVOT = new THREE.Vector3(0, 102, 0)
/** Height, in the grip's own frame, of the face it stands on when fitted to an Omni Throttle Adapter. */
export const OMNI_SEAT_Y = 97

/** First surface hit on `target` casting from `from` along `dir`. */
function hit(target: THREE.Object3D, from: THREE.Vector3, dir: THREE.Vector3) {
  target.updateWorldMatrix(true, true)
  ray.set(from, dir.clone().normalize())
  const h = ray.intersectObject(target, true)[0]
  if (!h || !h.face) throw new Error(`stick model: placement ray missed (${from.toArray()})`)
  const n = h.face.normal.clone().transformDirection(h.object.matrixWorld)
  return { point: h.point.clone(), normal: n }
}

/** Catmull-Rom through (t, value) knots, clamped at the ends. */
function curve(knots: [number, number][]) {
  const k = [...knots].sort((a, b) => a[0] - b[0])
  return (t: number) => {
    if (t <= k[0][0]) return k[0][1]
    if (t >= k[k.length - 1][0]) return k[k.length - 1][1]
    let i = 0
    while (t > k[i + 1][0]) i++
    const p0 = k[Math.max(0, i - 1)][1]
    const p1 = k[i][1]
    const p2 = k[i + 1][1]
    const p3 = k[Math.min(k.length - 1, i + 2)][1]
    const u = (t - k[i][0]) / (k[i + 1][0] - k[i][0])
    const u2 = u * u
    const u3 = u2 * u
    return 0.5 * (2 * p1 + (-p0 + p2) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u2 + (-p0 + 3 * p1 - 3 * p2 + p3) * u3)
  }
}

const spow = (v: number, e: number) => Math.sign(v) * Math.pow(Math.abs(v), e)

/** A group anchored at `anchor` (world mm); meshes added with world positions are re-based. */
function anchored(name: string, anchor: THREE.Vector3) {
  const g = new THREE.Group()
  g.name = name
  g.position.copy(anchor)
  const add = (o: THREE.Object3D, at?: THREE.Vector3) => {
    if (at) o.position.copy(at)
    o.position.sub(anchor)
    g.add(o)
    return o
  }
  return { g, add }
}

/** Shift a control's children so the group origin sits on its top (local +Y) surface. */
function originOnTop(g: THREE.Group, top: number) {
  for (const c of g.children) c.position.y -= top
}

// ------------------------------------------------------------- grip body

// Side profile (z rear / z front) and half width by height, mm.
const Y0 = 102
const Y1 = 254
const zRear = curve([[102, 20], [112, 27], [125, 34.5], [140, 37], [155, 36], [170, 32.5], [185, 27], [198, 21], [210, 15.5], [222, 12], [234, 10.5], [246, 10], [254, 9]])
const zFront = curve([[102, -27], [112, -30], [125, -29], [140, -24], [155, -21.5], [170, -21], [185, -22.5], [198, -29], [212, -37], [226, -45], [240, -50], [254, -52]])
const halfW = curve([[102, 15.5], [115, 16], [140, 16.8], [165, 16.6], [190, 15.6], [205, 14.8], [218, 15], [230, 16.2], [242, 18.5], [254, 21]])
const xMid = curve([[102, 0], [200, 0], [226, -1.5], [254, -4]])

function gripBody(m: Mats): THREE.Mesh {
  const N = 72
  const rings: THREE.Vector3[][] = []
  const vs: number[] = []
  for (let y = Y0; y <= Y1 + 0.01; y += 2) {
    const zr = zRear(y)
    // finger grooves: three shallow scallops under the trigger
    let zf = zFront(y)
    if (y > 128 && y < 196) zf += 1.4 * Math.max(0, Math.sin(((y - 128) / 68) * Math.PI * 3))
    const zc = (zr + zf) / 2
    const hd = (zr - zf) / 2
    const hw = halfW(y)
    const cx = xMid(y)
    const ring: THREE.Vector3[] = []
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2
      const c = Math.cos(a)
      const s = Math.sin(a)
      const front = smooth(0, 1, -s) // 1 at the front edge
      const w = hw * (1 - 0.2 * front) * (1 - 0.06 * smooth(0, 1, s))
      ring.push(V(cx + w * spow(c, 0.78), y, zc + hd * spow(s, 0.8)))
    }
    rings.push(ring)
    vs.push((y - GRIP_V.y0) / (GRIP_V.y1 - GRIP_V.y0))
  }
  const g = loft(rings, { capStart: true, vs })
  return mk(g, m.body, 'grip-body')
}

/** Thumb-side wing carrying C1 (sticks out of the left of the grip below the head). */
function c1Wing(m: Mats): THREE.Mesh {
  const geo = new THREE.SphereGeometry(1, 40, 24)
  const w = mk(geo, m.base, 'c1-wing')
  w.scale.set(7.5, 30, 12.5)
  w.rotation.set(0.12, 0, 0.36)
  w.position.set(-17, 175, -3)
  return w
}

// ------------------------------------------------------------------- head

/** Head outline as the pilot sees it (x, y), mm. */
const SHIELD: V2[] = [
  [-5, 287], [-24, 287], [-33, 285], [-41, 281.5], [-46, 274], [-47.5, 263], [-47.5, 248], [-46.5, 234.5],
  [-42.5, 228], [-33, 225.5], [-22, 225], [-13, 224.5], [-4, 225], [6, 226.5], [12.5, 232], [17.5, 242],
  [23.5, 249], [29, 253.5], [30.8, 262], [30.5, 273], [27, 281], [19, 285.5], [10, 287],
]
const HC = new THREE.Vector2(-8.5, 256)
/**
 * How far (rad) the faceplate is turned towards the thumb side, about x = FACE_X0, z = 10. None:
 * on the author's stick it faces straight back at the pilot (a turn made the stick look angled).
 */
const FACE_YAW = 0
const FACE_X0 = -8.5

function rayRadius(poly: THREE.Vector2[], c: THREE.Vector2, phi: number) {
  const d = new THREE.Vector2(Math.cos(phi), Math.sin(phi))
  let best = 0
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i].clone().sub(c)
    const b = poly[(i + 1) % poly.length].clone().sub(c)
    const e = b.clone().sub(a)
    const den = d.x * e.y - d.y * e.x
    if (Math.abs(den) < 1e-9) continue
    const t = (a.x * e.y - a.y * e.x) / den
    const u = (a.x * d.y - a.y * d.x) / den
    if (t > 0 && u >= 0 && u <= 1) best = Math.max(best, t)
  }
  return best
}

const shieldPoly = smoothOutline(SHIELD, 240)

function headShell(m: Mats): THREE.Mesh {
  const N = 112
  const zs = [10, 9.2, 7.5, 4.5, 0, -5.16, -11.18, -17.2, -23.22, -29.24, -35.26, -41.28, -47.3, -52.46, -57.19, -61.06, -64.5, -67.25, -69.49, -71.21, -72.5, -73.27, -73.53]
  // side profile of the head (line art + photos): top / bottom / width factor by z
  const top = curve([[10, 285], [0, 286.5], [-12.9, 288.5], [-25.8, 288.5], [-36, 285.5], [-47, 279], [-57, 270], [-64, 262], [-68.8, 254], [-71.8, 246], [-73.5, 238]])
  const bot = curve([[10, 225], [-17.2, 225.5], [-34.4, 226], [-47.3, 226.5], [-57.6, 227.5], [-64, 229.5], [-69, 232], [-73.5, 236]])
  const wid = curve([[10, 1], [-8.6, 0.95], [-21.5, 0.89], [-34.4, 0.82], [-47, 0.73], [-57, 0.62], [-64, 0.5], [-68.8, 0.39], [-71.8, 0.26], [-73.5, 0.08]])
  const cxz = curve([[10, -8.5], [-25.8, -6.5], [-51.6, -3.5], [-72.93, -2]])
  const rings: THREE.Vector3[][] = []
  for (const z of zs) {
    const blend = smooth(4, -16, z) // shield -> rounded-box dome outline going forward
    const mid = (top(z) + bot(z)) / 2
    const hy = (top(z) - bot(z)) / 2
    const sx = wid(z)
    const ring: THREE.Vector3[] = []
    for (let i = 0; i < N; i++) {
      const phi = (i / N) * Math.PI * 2
      const c = Math.cos(phi)
      const sn = Math.sin(phi)
      const rS = rayRadius(shieldPoly, HC, phi)
      const pS = new THREE.Vector2(HC.x + rS * c, HC.y + rS * sn)
      // superellipse dome section, x -44..27
      const e = 2 / 3.0
      const pD = new THREE.Vector2(cxz(z) + 35.5 * sx * Math.sign(c) * Math.pow(Math.abs(c), e), mid + hy * Math.sign(sn) * Math.pow(Math.abs(sn), e))
      const p = pS.lerp(pD, blend)
      // centre crest along the top (raised band with a step on its left edge)
      if (sn > 0.55 && z < 6) {
        // the right half of the top stands proud with a sharp step just left of centre
        const band = smooth(-6, -3.5, p.x)
        p.y += 3.8 * band * smooth(0.5, 0.75, sn) * smooth(6, -4, z) * (1 - smooth(-64, -78, z))
      }
      // the rear (faceplate) end is cut obliquely: the face looks back and towards the thumb
      const k = smooth(-30, 8, z)
      const dx = p.x - FACE_X0
      ring.push(V(FACE_X0 + dx * (1 - k * (1 - Math.cos(FACE_YAW))), p.y, z + k * dx * Math.sin(FACE_YAW)))
    }
    rings.push(ring)
  }
  const g = loft(rings, { capEnd: true })
  return mk(g, m.shell, 'head-shell')
}

interface Well {
  id: string
  x: number
  y: number
  r: number
}
const WELLS: Well[] = [
  { id: 'hat-a1', x: -28, y: 265.5, r: 11.5 },
  { id: 'hat-a4', x: 8.2, y: 268.5, r: 11 },
  { id: 'hat-a3', x: -10.3, y: 246.5, r: 13 },
  { id: 'button-a2', x: -33.3, y: 240.5, r: 7.6 },
]
const FACE_Z = 7 // faceplate surface
const RIM_Z = 13 // rim top

function faceplate(m: Mats, head: THREE.Group, controls: Record<string, THREE.Object3D>) {
  const outer = shieldPoly
  const inner = inset(outer, 5.8)
  // raised rim
  const rimShape = new THREE.Shape(outer)
  rimShape.holes.push(new THREE.Path(inner.slice().reverse()))
  const rim = mk(extrude(rimShape, { depth: 4.6, bevel: 1, segments: 2, curveSegments: 1, crease: 50 }), m.face, 'face-rim')
  rim.position.z = RIM_Z - 3.3
  head.add(rim)
  // recessed plate with the wells cut out
  const plateShape = new THREE.Shape(inner)
  for (const w of WELLS) plateShape.holes.push(circlePath(w.r, w.x, w.y, 40))
  const plate = mk(extrude(plateShape, { depth: 3, bevel: 0, curveSegments: 1 }), m.face, 'face-plate')
  plate.position.z = FACE_Z - 1.5
  head.add(plate)
  // well walls and floors
  for (const w of WELLS) {
    const depth = w.id === 'button-a2' ? 4 : 10
    const wall = mk(new THREE.CylinderGeometry(w.r, w.r * 0.97, depth, 40, 1, true), m.hole, 'well-wall')
    ;(wall.material as THREE.Material).side = THREE.DoubleSide
    wall.rotation.x = Math.PI / 2
    wall.position.set(w.x, w.y, FACE_Z - depth / 2)
    head.add(wall)
    const floor = mk(new THREE.CircleGeometry(w.r, 40), m.hole, 'well-floor')
    floor.position.set(w.x, w.y, FACE_Z - depth)
    head.add(floor)
    // thin bevel ring at the lip
    const lip = mk(new THREE.TorusGeometry(w.r + 0.6, 1.3, 8, 48), m.face, 'well-lip')
    lip.position.set(w.x, w.y, FACE_Z + 0.1)
    head.add(lip)
  }
  // raised "T" rib between A1 and A4 down to the A3 well
  const bar = mk(rbox(30, 4, 3, 1.2), m.face, 't-bar')
  bar.position.set(-9.5, 277.8, FACE_Z + 1)
  head.add(bar)
  const stem = mk(rbox(5.2, 17, 3, 1.2), m.face, 't-stem')
  stem.position.set(-8.8, 268, FACE_Z + 1)
  head.add(stem)
  // top tab on the rim
  const tab = mk(rbox(30, 7, 12, 2.6), m.face, 'top-tab')
  tab.position.set(-9, 287.5, 7.5)
  head.add(tab)
  // LED dot and window
  const dot = mk(new THREE.CylinderGeometry(1, 1, 1.4, 16), m.led, 'led-dot')
  dot.rotation.x = Math.PI / 2
  dot.position.set(-15, 282.6, RIM_Z + 0.2)
  head.add(dot)
  const slot = mk(rbox(7, 1.8, 1.4, 0.8), m.led, 'led-slot')
  slot.position.set(-6.5, 282.6, RIM_Z + 0.2)
  head.add(slot)
  // moulded labels in little frames
  const lab = (t: string, x: number, y: number, z: number) =>
    head.add(stick(m.legend(t, 8, 4.4, { frame: true, opacity: 0.55 }), V(x, y, z), V(0, 0, 1), V(0, 1, 0), 0.25))
  lab('A1', -32, 283.2, RIM_Z + 0.8)
  lab('A4', 21.5, 255.5, RIM_Z + 0.8)
  lab('A2', -31, 228.2, RIM_Z + 0.8)

  // controls
  const n = V(0, 0, 1)
  const put = (w: Well, g: THREE.Group, top: number, base: number) => {
    const f = frameAt(w.id, V(w.x, w.y, base + top), n, V(0, 1, 0))
    originOnTop(g, top)
    while (g.children.length) f.add(g.children[0])
    head.add(f)
    controls[w.id] = f
  }
  put(WELLS[0], ministickA1(m), 9.7, 6.5)
  const a4 = ribbedHatA4(m)
  put(WELLS[1], a4, 7.5, 8)
  put(WELLS[2], ringHatA3(m), 6, 5.5)
  put(WELLS[3], roundButton(m.red, m, 6.2, 6, 1.6), 6, 7)
}

// --------------------------------------------------------------- assembly

export function buildGrip(m: Mats, controls: Record<string, THREE.Object3D>, o: { omni?: boolean } = {}): THREE.Group {
  const grip = new THREE.Group()
  grip.name = 'grip'

  const body = gripBody(m)
  grip.add(body)
  const wing = c1Wing(m)
  grip.add(wing)

  // head, tilted so the faceplate looks back and slightly up at the pilot
  const pivot = V(-8, 252, 0)
  const headTilt = new THREE.Group()
  headTilt.name = 'head'
  headTilt.position.copy(pivot)
  headTilt.rotation.x = -0.12
  const head = new THREE.Group()
  head.position.copy(pivot).negate()
  headTilt.add(head)
  grip.add(headTilt)
  const shell = headShell(m)
  head.add(shell)
  const fp = new THREE.Group()
  fp.name = 'faceplate'
  fp.position.set(FACE_X0, 0, 10)
  fp.rotation.y = -FACE_YAW
  const fpi = new THREE.Group()
  fpi.position.set(-FACE_X0, 0, -10)
  fp.add(fpi)
  head.add(fp)
  faceplate(m, fpi, controls)
  grip.updateMatrixWorld(true)

  // recessed panel on the back of the neck carrying the moulded A3 legend
  {
    const n = V(0, 0.32, 1).normalize()
    const panel = mk(rbox(19, 13, 2, 1.5), m.shell, 'a3-panel')
    panel.position.set(-5.5, 219, 15.6)
    panel.lookAt(panel.position.clone().add(n))
    grip.add(panel)
    grip.add(stick(m.legend('A3', 8, 5, { opacity: 0.55 }), V(-5.5, 219.3, 16.7), n, V(0, 1, 0), 0.2))
  }

  // B1: light-grey button low on the right side of the head
  {
    const h = hit(shell, V(60, 239, -45), V(-1, 0, 0))
    const nrm = h.normal.clone().lerp(V(1, 0, 0), 0.4).normalize()
    const f = frameAt('button-b1', h.point, nrm, V(0, 1, 0))
    const bz = mk(new THREE.TorusGeometry(7, 1.3, 8, 32), m.face, 'b1-bezel')
    bz.rotation.x = Math.PI / 2
    bz.position.y = 0.3
    f.add(bz)
    const b = roundButton(m.light, m, 5.4, 4.2)
    originOnTop(b, 4.2)
    while (b.children.length) f.add(b.children[0])
    f.position.addScaledVector(nrm, 4.2)
    grip.add(f)
    controls['button-b1'] = f
    const lbl = stick(m.legend('B1', 6, 4, { opacity: 0.6 }), h.point.clone().add(V(0, 9, 7)), nrm, V(0, 1, 0), 0.6)
    grip.add(lbl)
  }

  // head side slot (left), small dark window
  {
    const h = hit(shell, V(-80, 266, -46), V(1, 0, 0))
    const s = mk(rbox(2.5, 8, 2.4, 1.1), m.hole, 'head-slot')
    s.position.copy(h.point)
    s.lookAt(h.point.clone().add(h.normal))
    s.rotateZ(0.5)
    grip.add(s)
  }

  // C1 on the wing, facing out-left and back
  {
    wing.updateMatrixWorld(true)
    const dir = V(-0.72, 0.5, 0.48).normalize()
    const h = hit(wing, V(-17, 179, -3).addScaledVector(dir, 60), dir.clone().negate())
    const nrm = h.normal.clone().lerp(dir, 0.5).normalize()
    const f = frameAt('hat-c1', h.point.clone().addScaledVector(nrm, 7.4), nrm, V(0, 1, 0))
    const scoop = mk(new THREE.TorusGeometry(10, 2.2, 10, 40), m.cap, 'c1-scoop')
    scoop.rotation.x = Math.PI / 2
    scoop.position.y = -7
    f.add(scoop)
    const c = discHatC1(m)
    originOnTop(c, 7.4)
    while (c.children.length) f.add(c.children[0])
    grip.add(f)
    controls['hat-c1'] = f
  }

  // main trigger: orange-red curved blade under the head front
  {
    const { g, add } = anchored('trigger', V(0, 210, -47))
    const blade = mk(
      sideExtrude(
        [
          [-43.5, 231],
          [-53, 230],
          [-51.5, 218],
          [-46.5, 206.5],
          [-38, 198.5],
          [-30.5, 196.5],
          [-28.5, 199],
          [-33, 203.5],
          [-39.5, 211],
          [-42.5, 221],
        ],
        13,
        2.2,
      ),
      m.red,
      'trigger-blade',
    )
    blade.position.x = -1
    add(blade, V(-1, 0, 0))
    grip.add(g)
    controls.trigger = g
  }

  // rapid-fire trigger: black ribbed paddle hanging further forward under the nose
  {
    const { g, add } = anchored('rapid-fire', V(0, 214, -64))
    const pad = mk(
      sideExtrude(
        [
          [-50, 230],
          [-51, 220],
          [-53.5, 210],
          [-58, 205],
          [-63.5, 205.5],
          [-65, 212],
          [-63.5, 221],
          [-61, 230],
        ],
        16,
        1.8,
      ),
      m.cap,
      'rf-paddle',
    )
    add(pad, V(-1, 0, 0))
    for (let i = 0; i < 6; i++) {
      const y = 207.5 + i * 2.6
      const z = -64.3 + Math.abs(y - 212) * 0.12 + (y > 214 ? (y - 214) * 0.15 : 0)
      const rib = mk(rbox(14.5, 1.2, 1.6, 0.5), m.cap, 'rf-rib')
      add(rib, V(-1, y, z))
    }
    grip.add(g)
    controls['rapid-fire'] = g
  }

  // D1: small light-grey button low on the front-right (pinky)
  {
    const dir = V(0.5, 0, -0.87).normalize()
    const h = hit(body, V(8, 146, -20).addScaledVector(dir, 50), dir.clone().negate())
    const nrm = h.normal.clone().lerp(dir, 0.5).normalize()
    const f = frameAt('button-d1', h.point.clone().addScaledVector(nrm, 3.6), nrm, V(0, 1, 0))
    const b = roundButton(m.light, m, 4.2, 3.6, 1.2)
    originOnTop(b, 3.6)
    while (b.children.length) f.add(b.children[0])
    grip.add(f)
    controls['button-d1'] = f
  }

  // palm rest: a crescent of dark-grey stippled pad on a black frame on the right-hand side of the
  // grip's base, towards the back, joined to the grip: its hollow side (local -x) against the grip,
  // its length running towards the pilot, not turned out (the author's video). Two screws at its back.
  {
    const pr = new THREE.Group()
    pr.name = 'palm-rest'
    // The grip's right side is at x 16 here (12 at the back): the frame's inner edge, about 13 in
    // from the rest's middle, sits just inside it.
    pr.position.set(26.5, 117, 16)
    pr.rotation.set(0.12, 0, -0.15)
    const bean: V2[] = [
      [-13, -20], [0, -23], [12, -17], [16, -3], [15, 12], [9, 23], [-2, 26], [-11, 20], [-9, 6], [-12, -8],
    ]
    const outline = smoothOutline(bean, 60)
    const frameGeo = extrude(new THREE.Shape(outline.map((p) => p.clone().multiplyScalar(1.12))), { depth: 11, bevel: 2.5, segments: 3, curveSegments: 1 })
    frameGeo.rotateX(Math.PI / 2)
    const frame = mk(frameGeo, m.base, 'palm-frame')
    pr.add(frame)
    // Dark grey and matte: the grey material's sheen made the stipple read nearly white.
    const padMat = m.grey.clone()
    padMat.color.set(0x34363a)
    padMat.sheen = 0
    padMat.roughness = 0.8
    padMat.normalMap = m.maps.stipple
    padMat.normalScale = new THREE.Vector2(1.3, 1.3)
    const padGeo = extrude(new THREE.Shape(outline), { depth: 1.5, bevel: 1.2, segments: 2, curveSegments: 1 })
    padGeo.rotateX(Math.PI / 2)
    // planar UVs for the stipple map
    const pp = padGeo.getAttribute('position') as THREE.BufferAttribute
    const uv = new Float32Array(pp.count * 2)
    for (let i = 0; i < pp.count; i++) {
      uv[i * 2] = pp.getX(i) / 18
      uv[i * 2 + 1] = pp.getZ(i) / 18
    }
    padGeo.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
    const pad = mk(padGeo, padMat, 'palm-pad')
    pad.position.y = 8.2
    pr.add(pad)
    // the screws face the pilot from the rest's back end
    for (const sx of [-1, 1]) {
      const scr = mk(new THREE.CylinderGeometry(2.3, 2.3, 1.6, 18), m.metal, 'palm-screw')
      scr.rotation.x = Math.PI / 2
      scr.position.set(sx * 7 - 2, -1.5, 29.6 - Math.abs(sx * 7 + 2) * 0.25)
      pr.add(scr)
    }
    grip.add(pr)
  }

  // twist: clamp block under the grip on the shaft; on an Omni Throttle's elbow, the round collar
  // with its brass screw instead (which stays square to the elbow while the grip leans on it)
  const twist = anchored('stick-twist', V(20, 105, 0))
  controls['stick-twist'] = twist.g
  if (o.omni) {
    const bottom = OMNI_SEAT_Y - 2.2 // a little into the elbow, which it meets at a slight angle
    twist.add(mk(new THREE.CylinderGeometry(17, 17, 108 - bottom, 56), m.base, 'omni-grip-collar'), V(0, (108 + bottom) / 2, 0))
    const brass = m.metal.clone()
    brass.color.set(0xb08d3c)
    const screw = mk(new THREE.CylinderGeometry(1.9, 1.9, 1, 20), brass, 'omni-grip-screw')
    screw.rotation.x = Math.PI / 2
    twist.add(screw, V(0, OMNI_SEAT_Y + 2.6, 17))
    const hex = mk(new THREE.CylinderGeometry(0.95, 0.95, 0.3, 6), m.hole, 'omni-grip-screw-hex')
    hex.rotation.x = Math.PI / 2
    twist.add(hex, V(0, OMNI_SEAT_Y + 2.6, 17.45))
    brass.dispose()
  } else {
    twist.add(mk(rbox(34, 8, 48, 3), m.base, 'clamp'), V(0, 105, -1))
    twist.add(mk(knurled(14, 4, 30, 0.5, 0.5), m.cap, 'clamp-ring'), V(0, 99, 0))
    grip.add(twist.g)
  }

  // the whole grip leans forward on its clamp (VKB product photos, 3/4 views)
  const lean = new THREE.Group()
  lean.name = 'grip-lean'
  lean.position.copy(LEAN_PIVOT)
  lean.rotation.x = -GRIP_LEAN
  const inner = new THREE.Group()
  inner.position.copy(LEAN_PIVOT).negate()
  lean.add(inner)
  while (grip.children.length) inner.add(grip.children[0])
  grip.add(lean)
  if (o.omni) grip.add(twist.g)
  return grip
}
