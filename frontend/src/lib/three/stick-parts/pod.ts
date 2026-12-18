// Control pod on the pilot side of the NXT EVO base (reference: the author's two close-ups).
// A hood whose lower face is nearly vertical and whose upper part slopes back at 45 degrees to the
// top deck. One raised glossy band arches over it: up the left side of the lower face, across the
// top of the slope and down the right side. Inside the arch: the glossy F strip on the slope (F2 F1
// F3 buttons, two LEDs) and, below it, three panels split by grooves, each with a deep dark well
// holding a ribbed grey cylinder (axle left-right): Sw1, the wide throttle drum with its finger
// paddle, and the larger En1 wheel. Millimetres, +z towards the pilot.
import * as THREE from 'three'
import { V, extrude, frameAt, loft, mk, rbox, roundedRect, smooth, stick, type Mats } from './kit'

/** Superellipse ring at height y (x0..x1, z0..z1), same point order for every ring. */
function ring(x0: number, x1: number, z0: number, z1: number, y: number, n = 12, N = 96): THREE.Vector3[] {
  const cx = (x0 + x1) / 2
  const cz = (z0 + z1) / 2
  const ax = (x1 - x0) / 2
  const az = (z1 - z0) / 2
  const e = 2 / n
  const out: THREE.Vector3[] = []
  for (let i = 0; i < N; i++) {
    const t = (i / N) * Math.PI * 2
    const c = Math.cos(t)
    const s = Math.sin(t)
    out.push(V(cx + ax * Math.sign(c) * Math.pow(Math.abs(c), e), y, cz + az * Math.sign(s) * Math.pow(Math.abs(s), e)))
  }
  return out
}

/**
 * Ribbed cylinder, axle along X, centred on the origin: radius R, width W, `ribs` fine ribs running
 * parallel to the axle, smooth-shaded so the curvature reads; small chamfer at both ends. `notch`
 * (rad from straight out, +Y) cuts one groove deeper and wider, an index that shows the wheel turning.
 */
function ribDrum(R: number, W: number, ribs: number, depth: number, ch = 0.9, notch?: number): THREE.BufferGeometry {
  const N = ribs * 6
  const mkRing = (x: number, rib: boolean, r0: number) => {
    const out: THREE.Vector3[] = []
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2
      // narrow grooves, broad rounded crests
      let r = rib ? r0 - depth * Math.pow(0.5 + 0.5 * Math.cos(ribs * a), 3) : r0
      if (rib && notch !== undefined) {
        const d = Math.atan2(Math.sin(a - notch), Math.cos(a - notch)) / ((Math.PI * 2) / ribs)
        r -= depth * 2.4 * Math.exp(-((d / 0.7) ** 2))
      }
      out.push(V(x, r * Math.cos(a), r * Math.sin(a)))
    }
    return out
  }
  const h = W / 2
  const rings = [
    mkRing(-h, false, R - depth - ch),
    mkRing(-h + ch * 0.35, false, R - depth * 0.8 - ch * 0.35),
    mkRing(-h + ch, true, R),
    mkRing(h - ch, true, R),
    mkRing(h - ch * 0.35, false, R - depth * 0.8 - ch * 0.35),
    mkRing(h, false, R - depth - ch),
  ]
  return loft(rings, { capStart: true, capEnd: true })
}

export interface PodOpts {
  plateT: number
  deckY: number
}

export function buildPod(m: Mats, controls: Record<string, THREE.Object3D>, o: PodOpts): THREE.Group {
  const pod = new THREE.Group()
  // the pod's controls are a mid grey satin plastic (a shade darker than the shared grey)
  const grey = m.grey.clone()
  grey.color.set(0x4a4d51)
  grey.roughness = 0.42
  pod.name = 'pod'
  const { plateT, deckY } = o

  // ---- lower face: a plane leaning back slightly; (x, v, out) face coordinates
  const FACE_Z0 = 95
  const FACE_TILT = Math.atan2(6.5, 44.5)
  const faceZ = (y: number) => FACE_Z0 - (y - plateT) * Math.tan(FACE_TILT)
  const FACE_N = V(0, Math.sin(FACE_TILT), Math.cos(FACE_TILT))
  const UP_F = V(0, Math.cos(FACE_TILT), -Math.sin(FACE_TILT))
  const faceQ = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(V(1, 0, 0), UP_F, FACE_N))
  const vOf = (y: number) => (y - plateT) / Math.cos(FACE_TILT)
  const fw = (x: number, y: number, out: number) => V(x, plateT, FACE_Z0).addScaledVector(UP_F, vOf(y)).addScaledVector(FACE_N, out)
  const onFace = (mesh: THREE.Object3D, x: number, y: number, out: number) => {
    mesh.quaternion.copy(faceQ)
    mesh.position.copy(fw(x, y, out))
    pod.add(mesh)
    return mesh
  }

  // ---- hood: centre-line profile (y, half width, front z); face plane up to y 52, a rounded
  // shoulder, a 45 degree slope carrying the F strip, then the deck
  const PROF: [number, number, number][] = [
    [plateT, 61.5, faceZ(plateT)],
    [plateT + 3, 61.5, faceZ(plateT + 3)],
    [48, 60.5, faceZ(48)],
    [52.5, 60, faceZ(52.5)],
    [55, 59.5, 85.3],
    [60, 57.5, 80.3],
    [66, 53, 74.3],
    [69.5, 46, 70.8],
    [deckY - 0.3, 36, 67.5],
    [deckY, 30, 64],
  ]
  const profZ = (y: number) => {
    for (let i = 1; i < PROF.length; i++)
      if (y <= PROF[i][0]) {
        const [y0, , z0] = PROF[i - 1]
        const [y1, , z1] = PROF[i]
        return z0 + ((z1 - z0) * (y - y0)) / (y1 - y0)
      }
    return PROF[PROF.length - 1][2]
  }
  /** Outward normal of the hood profile at height y (in the y-z plane). */
  const profN = (y: number) => {
    const d = 0.8
    const dz = (profZ(y + d) - profZ(y - d)) / (2 * d)
    return V(0, -dz, 1).normalize()
  }
  {
    const rings = PROF.map(([y, xh, z1], i) => ring(-xh, xh, i >= PROF.length - 2 ? 28 + (i - PROF.length + 2) * 2 : 26, z1, y))
    pod.add(mk(loft(rings, { capEnd: true }), m.base, 'pod-hood'))
  }

  // ---- three panels on the lower face, split by two full-height grooves; centre one widest.
  // Each panel is a slab standing 6 mm proud with a deep window (the well) cut through it.
  const PANEL_OUT = 5
  const PANEL_BACK = -3
  const PANEL_Y0 = plateT + 0.8
  const PANEL_Y1 = 52
  const bev = 0.6
  interface Well {
    x: number
    y: number
    w: number
    h: number
  }
  const wells: Record<string, Well> = {
    sw1: { x: -33, y: 30.5, w: 13, h: 24.5 },
    thr: { x: 0, y: 25, w: 21.5, h: 21 },
    en1: { x: 31, y: 22.5, w: 15, h: 33 },
  }
  const panels: [number, number, Well][] = [
    [-51.5, -19.2, wells.sw1],
    [-17.8, 17.8, wells.thr],
    [19.2, 51.5, wells.en1],
  ]
  const v0 = vOf(PANEL_Y0)
  const v1 = vOf(PANEL_Y1)
  for (const [x0, x1, w] of panels) {
    const s = roundedRect(x1 - x0 - 2 * bev, v1 - v0 - 2 * bev, 1.6, (x0 + x1) / 2, (v0 + v1) / 2)
    const wv = vOf(w.y)
    s.holes.push(new THREE.Path(roundedRect(w.w + 2 * bev, w.h + 2 * bev, 2.2, w.x, wv).getPoints(6)))
    const g = extrude(s, { depth: PANEL_OUT - PANEL_BACK - 2 * bev, bevel: bev, segments: 3, curveSegments: 6, crease: 55 })
    onFace(mk(g, m.base, 'pod-panel'), 0, plateT, (PANEL_OUT + PANEL_BACK) / 2)
    // dark floor of the well
    onFace(mk(rbox(w.w + 1, w.h + 1, 1, 0.4), m.hole, 'pod-well'), w.x, w.y, 0.4)
  }
  for (const gx of [-18.5, 18.5]) onFace(mk(rbox(1.6, v1 - v0, 1, 0.3), m.hole, 'pod-groove'), gx, (PANEL_Y0 + PANEL_Y1) / 2, 0.6)

  // ---- the arch: one raised glossy band with a rounded profile, from the plate up the left side,
  // over the top of the slope and down the right side
  {
    const half: [number, number][] = [
      [55, plateT + 0.2],
      [55, 18],
      [55, 36],
      [55, 49],
      [54.3, 57.5],
      [51.5, 63.2],
      [46, 67.2],
      [38, 68.8],
      [19, 69.3],
    ]
    const ctrl = [...half.map(([x, y]) => V(-x, y, 0)), V(0, 69.4, 0), ...half.reverse().map(([x, y]) => V(x, y, 0))]
    const curve = new THREE.CatmullRomCurve3(ctrl, false, 'centripetal')
    const S = 140
    const pts = curve.getSpacedPoints(S)
    const NSEG = 28
    const rings: THREE.Vector3[][] = []
    for (let i = 0; i <= S; i++) {
      const p = pts[i]
      const T = pts[Math.min(S, i + 1)].clone().sub(pts[Math.max(0, i - 1)]).normalize()
      const k = smooth(46, 66, p.y)
      const N = profN(p.y)
      N.x = Math.sign(p.x) * 0.12 * k * (1 - smooth(66, 71, p.y)) // the corners turn outwards a little
      N.addScaledVector(T, -N.dot(T)).normalize()
      const B = new THREE.Vector3().crossVectors(T, N).normalize()
      const front = THREE.MathUtils.lerp(6.4, 2.8, k)
      const back = -6
      const w = THREE.MathUtils.lerp(10.5, 9, k)
      const surf = V(p.x, p.y, p.y <= 52 ? faceZ(p.y) : profZ(p.y))
      const c = surf.addScaledVector(N, (front + back) / 2)
      const hh = (front - back) / 2
      const r: THREE.Vector3[] = []
      for (let j = 0; j < NSEG; j++) {
        const a = (j / NSEG) * Math.PI * 2
        const ca = Math.cos(a)
        const sa = Math.sin(a)
        // rounded front (low exponent), squarer back
        const ex = sa > 0 ? 2 / 4.5 : 2 / 6
        const px = Math.sign(ca) * Math.pow(Math.abs(ca), ex) * (w / 2)
        const py = Math.sign(sa) * Math.pow(Math.abs(sa), ex) * hh
        r.push(c.clone().addScaledVector(B, px).addScaledVector(N, py))
      }
      rings.push(r)
    }
    const gloss = m.base.clone()
    gloss.roughness = 0.26
    gloss.clearcoat = 0.7
    gloss.clearcoatRoughness = 0.18
    gloss.sheen = 0
    gloss.color.set(0x0d0e10)
    const arch = new THREE.Mesh(loft(rings, { capStart: true, capEnd: true }), gloss)
    arch.name = 'pod-arch'
    arch.castShadow = arch.receiveShadow = true
    pod.add(arch)
  }

  // ---- glossy F strip on the 45 degree slope, filling the arch: F2 left, F1 centre, F3 right
  const SY = 61
  const sn = V(0, 1, 1).normalize()
  const sp = (x: number, lift = 0) => V(x, SY, profZ(SY)).addScaledVector(sn, lift)
  {
    const s = new THREE.Shape()
    s.moveTo(-50, -6.5)
    s.lineTo(50, -6.5)
    s.lineTo(50, -3)
    s.quadraticCurveTo(48.5, 9, 37, 9)
    s.lineTo(-37, 9)
    s.quadraticCurveTo(-48.5, 9, -50, -3)
    s.closePath()
    const g = extrude(s, { depth: 0.6, bevel: 0.5, segments: 2, curveSegments: 10, crease: 50 })
    g.rotateX(Math.PI / 2) // shape y -> local +Z (up the slope)
    const gloss = m.cap.clone()
    gloss.roughness = 0.34
    gloss.clearcoat = 0.3
    gloss.clearcoatRoughness = 0.3
    gloss.sheen = 0
    gloss.color.set(0x07080a)
    const strip = frameAt('f-strip', sp(0, 0.4), sn, V(0, 0, -1))
    const band = new THREE.Mesh(g, gloss)
    band.name = 'f-strip'
    band.receiveShadow = true
    strip.add(band)
    pod.add(strip)
  }
  const fdefs = [
    { id: 'button-f2', x: -28, label: 'F2' },
    { id: 'button-f1', x: 0, label: 'F1' },
    { id: 'button-f3', x: 28, label: 'F3' },
  ]
  const BY = 1.6 // buttons sit a little above the strip's centre line (along the slope)
  const up = V(0, 1, -1).normalize()
  const bp = (x: number, lift: number) => sp(x, lift).addScaledVector(up, BY)
  const hoodN = V(0, 1, 0.15).normalize()
  for (const d of fdefs) {
    const bez = frameAt('f-bezel', bp(d.x, 1), sn, V(0, 0, -1))
    const b = mk(rbox(15, 3, 12.5, 2.4), m.hole, 'f-bezel')
    b.position.y = 0.4
    bez.add(b)
    pod.add(bez)
    const g = frameAt(d.id, bp(d.x, 4.6), sn, V(0, 0, -1))
    const cap = mk(rbox(12, 3.8, 9.5, 2), grey, 'f-cap')
    ;(cap.material as THREE.MeshPhysicalMaterial).color.set(0x55585c)
    cap.position.y = -1.9
    g.add(cap)
    // shallow dimple in the middle of the cap: a darker, slightly sunken disc
    const dimple = mk(new THREE.CylinderGeometry(1.35, 1.1, 0.3, 18), grey, 'f-dimple')
    ;(dimple.material as THREE.MeshPhysicalMaterial).color.set(0x46494d)
    dimple.position.y = -0.1
    g.add(dimple)
    pod.add(g)
    controls[d.id] = g
    const lp = V(d.x, deckY, 59)
    pod.add(stick(m.legend(d.label, 9, 5, { color: '#eef0f3', opacity: 0.95 }), lp, hoodN, V(0, 0, -1), 0.6))
  }
  // status LEDs either side of F1 (between F2/F1 and F1/F3): both drawn unlit
  for (const [lx, col, em] of [
    [-14, 0x8a9096, 0x000000],
    [14, 0x8a9096, 0x000000],
  ] as const) {
    const ledMat = m.led.clone()
    ledMat.color.set(col)
    ledMat.emissive.set(em)
    const led = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 0.8, 14), ledMat)
    led.name = 'pod-led'
    const f = frameAt('pod-led', bp(lx, 0.9), sn)
    f.add(led)
    pod.add(f)
  }
  // the deck around the F labels is flush; two short shallow moulded grooves run back from the arch
  // edge, one between F2 and F1 and one between F1 and F3
  for (const gx of [-15.5, 15.5]) {
    const groove = mk(rbox(1.1, 0.5, 11, 0.25), m.hole, 'f-divider')
    groove.position.set(gx, deckY - 0.15, 58.5)
    pod.add(groove)
  }

  // ---- the three ribbed cylinders. Each control group sits on the cylinder's front-most point,
  // local +Y out of the face, local +Z up the face, local X along the axle.
  const ctl = (id: string, w: Well, R: number, prot: number) => {
    const f = frameAt(id, fw(w.x, w.y, PANEL_OUT + prot), FACE_N, V(0, 1, 0))
    pod.add(f)
    controls[id] = f
    return f
  }
  /** Direction straight out towards the pilot (world horizontal), in a control's local frame. */
  const outH = V(0, Math.cos(FACE_TILT), -Math.sin(FACE_TILT))
  /** Point on a drum of radius R (axle at local y = -R) at angle phi up from straight out. */
  const onDrum = (R: number, phi: number) => V(0, -R + R * Math.cos(phi), R * Math.sin(phi))

  // Sw1 (left): narrow ribbed segment, small flat tab low on its front
  {
    const w = wells.sw1
    const R = 13
    const f = ctl('sw1', w, R, 5.5)
    const seg = mk(ribDrum(R, 9.5, 46, 0.7), grey, 'sw1-segment')
    seg.position.set(0, -R, 0)
    f.add(seg)
    const a = -THREE.MathUtils.degToRad(12) - FACE_TILT // tab points out and a little down
    const dir = V(0, Math.cos(a), Math.sin(a))
    const L = 8
    const tab = mk(rbox(9, L, 1.8, 0.6), grey, 'sw1-tab')
    tab.position.copy(onDrum(R, THREE.MathUtils.degToRad(-22)).addScaledVector(dir, L / 2 - 1.2))
    tab.rotation.x = a
    f.add(tab)
    pod.add(stick(m.legend('Sw1', 8, 4, { color: '#eef0f3', opacity: 0.95 }), fw(-46.5, w.y + 2, PANEL_OUT + 0.05), FACE_N))
  }

  // throttle (centre): wide ribbed drum in the widest well, with a thin flat finger paddle moulded
  // onto its lower front, sticking straight out towards the pilot, nearly as wide as the drum
  {
    const w = wells.thr
    const R = 14
    const f = ctl('throttle-lever', w, R, 3.5)
    const drum = mk(ribDrum(R, 17.5, 46, 0.7), grey, 'throttle-drum')
    drum.position.set(0, -R, 0)
    f.add(drum)
    const L = 10
    const paddle = mk(rbox(15.5, L, 1.9, 0.7), grey, 'throttle-paddle')
    paddle.position.copy(onDrum(R, THREE.MathUtils.degToRad(-2)).addScaledVector(outH, L / 2 - 1.5))
    paddle.rotation.x = -FACE_TILT
    f.add(paddle)
  }

  // En1 (right): the largest ribbed wheel, standing furthest out, no tab
  {
    const w = wells.en1
    const R = 18
    const f = ctl('en1', w, R, 8)
    const wheel = mk(ribDrum(R, 11, 60, 0.75, 0.9, 0), grey, 'en1-wheel')
    wheel.position.set(0, -R, 0)
    f.add(wheel)
    pod.add(stick(m.legend('En1', 8, 4, { color: '#eef0f3', opacity: 0.95 }), fw(45.5, w.y - 3, PANEL_OUT + 0.05), FACE_N))
  }

  grey.dispose() // template only: every mesh above holds its own clone
  return pod
}
