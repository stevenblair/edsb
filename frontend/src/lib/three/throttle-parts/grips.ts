// The two F-15EX ("StrikeAce EX") throttle grips on their lever arms, shown at the idle stop.
// Both grips are horizontal castings lying across the base (long axis = x), side by side, the left
// grip outboard. Each shell is the grip's end profile extruded along x (the left one tapering towards
// its outboard end). Built in millimetres; see plan.ts.
import * as THREE from 'three'
import { GRIPS, LEVER, WELL } from './plan'
import { Kit, mat, smallButton, toggle } from './parts'
import { RIG } from './rig'
import { insetProfile, sampleProfile, sweptShell } from './shell'
import type { Built } from './body'

export interface BuiltGrips extends Omit<Built, 'lights'> {
  /** lever pivot groups at the axle (rig.ts swings them) and the two grip frames */
  leverR: THREE.Group
  leverL: THREE.Group
  gripR: THREE.Group
  gripL: THREE.Group
}

function control(id: string, parent: THREE.Object3D, x: number, y: number, z: number): THREE.Group {
  const g = new THREE.Group()
  g.name = id
  g.position.set(x, y, z)
  parent.add(g)
  return g
}

/**
 * End profile of a grip in (a, b): a = forward (-z) offset from the grip centre, b = height above
 * the grip bottom. Aft face vertical, top falling slightly to the front, big radius into the front
 * face, lower front stepped back where the lever arm and finger lift attach.
 */
function profile(D: number, H: number): THREE.Shape {
  const h = D / 2
  const s = new THREE.Shape()
  s.moveTo(-h + 5, 0)
  s.lineTo(h * 0.5, 0)
  s.lineTo(h * 0.5, H * 0.31)
  s.quadraticCurveTo(h * 0.5, H * 0.38, h * 0.62, H * 0.38)
  s.lineTo(h - 3, H * 0.38)
  s.quadraticCurveTo(h, H * 0.38, h, H * 0.42)
  s.lineTo(h, H * 0.64)
  s.bezierCurveTo(h, H * 0.9, h * 0.66, H, h * 0.05, H)
  s.bezierCurveTo(-h * 0.6, H, -h, H * 0.95, -h, H * 0.7)
  s.lineTo(-h, 5)
  s.quadraticCurveTo(-h, 0, -h + 5, 0)
  return s
}

/** Orient a part built along +Y so it points along `dir`. */
function aim(o: THREE.Object3D, dir: THREE.Vector3): THREE.Object3D {
  o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize())
  return o
}

/** Moving sub-part of a switch (the rig tilts / pushes it, rig.ts); the bezel stays with the parent. */
function cap(parent: THREE.Object3D, name = 'cap'): THREE.Group {
  const c = new THREE.Group()
  c.name = name
  parent.add(c)
  return c
}

const PX = new THREE.Vector3(1, 0, 0)
const NX = new THREE.Vector3(-1, 0, 0)
const NZ = new THREE.Vector3(0, 0, -1)

// ------------------------------------------------------------------------------- grip switch parts

/** Grey ribbed drum knob with a raised fin (right grip boat switch). */
function boatKnob(kit: Kit): THREE.Group {
  const g = new THREE.Group()
  kit.mesh(kit.cyl(8.5, 1.5, 28), 'black', g)
  const c = cap(g)
  const d = kit.mesh(kit.knurl(7.2, 9, 14, 0.08, 0.1), 'greyKnob', c)
  d.position.y = 1.2
  const fin = kit.mesh(kit.rbox(3.4, 9.5, 13, 1.2), 'greyKnob', c)
  fin.position.set(0, 5.8, 0)
  return g
}

/** Black stepped cone (castle switch). */
function steppedCone(kit: Kit): THREE.Group {
  const g = new THREE.Group()
  kit.mesh(kit.lathe('cone', [[0, 10], [2.2, 10], [2.6, 8.6], [4, 8.4], [4.4, 6.4], [5.6, 6.2], [6, 4], [7.2, 3.8], [7.6, 0], [0, 0]], 28), 'black', cap(g))
  return g
}

/** Square bezel with a horizontally ribbed square cap (4-way hat). */
function squareHat(kit: Kit): THREE.Group {
  const g = new THREE.Group()
  kit.mesh(kit.rbox(15, 2, 15, 1.2), 'black', g).position.y = 1
  const c = cap(g)
  const top = kit.mesh(kit.rbox(9, 6, 9, 1.4), 'black', c)
  top.position.y = 4.5
  for (let i = -2; i <= 2; i++) {
    const rib = kit.mesh(kit.box(10, 1.2, 1.1), 'black', c)
    rib.position.set(0, 7.6, i * 1.9)
  }
  return g
}

/** Ribbed rocker in a round bezel (coolie-style hat). */
function ribbedRocker(kit: Kit): THREE.Group {
  const g = new THREE.Group()
  kit.mesh(kit.lathe('rockbz', [[6.8, 0], [9.5, 0], [9.2, 1.6], [7, 2]], 28), 'black', g)
  const c = cap(g)
  const blk = kit.mesh(kit.rbox(8.5, 7, 12, 1.4), 'black', c)
  blk.position.y = 3.5
  for (let i = -2; i <= 2; i++) {
    const rib = kit.mesh(kit.box(9.2, 1, 1.4), 'black', c)
    rib.position.set(0, 7.1, i * 2.3)
  }
  return g
}

/** Geared thumbwheel: sizes (mm). See gearWheel. */
export const THUMB_WHEEL = {
  /** tooth tips */
  r: 14,
  /** wheel thickness, mostly below the face */
  w: 4,
  /** how far the wheel's outer side sits below the face */
  sunk: 0.4,
  /** hub cap over the wheel's middle on the face */
  hubR: 10.5,
  hubH: 2.6,
  /** the click: a small glossy dome in the hub cap */
  domeR: 3.4,
}

/**
 * Top-front of the thumb face (product pictures; video frame f00265): a black geared wheel lying
 * parallel to the face, its teeth showing where they stand out past the grip's front corner, with a
 * round matte hub cap on the face and a small glossy dome in the middle (the click). Built along +Y
 * (out of the face). 'cap' carries the whole wheel (tilts fore/aft, pushes in); 'spin' rolls it about
 * its axle (rig.ts).
 */
function gearWheel(kit: Kit): THREE.Group {
  const W = THUMB_WHEEL
  const g = new THREE.Group()
  const c = cap(g)
  const spin = new THREE.Group()
  spin.name = 'spin'
  c.add(spin)
  const wheel = kit.mesh(kit.knurl(W.r, W.w, 34, 0.11, 0.06), 'black', spin)
  wheel.position.y = -W.w - W.sunk
  kit.mesh(kit.lathe('wheelhub', [[0, 0], [W.hubR, 0], [W.hubR, W.hubH * 0.55], [W.hubR - 0.8, W.hubH], [0, W.hubH]], 40), 'cast', spin)
  // a thin dark step round the hub cap's top
  kit.mesh(kit.lathe('wheelhubring', [[W.hubR - 2.4, W.hubH], [W.hubR - 1.2, W.hubH], [W.hubR - 1.2, W.hubH + 0.3], [W.hubR - 2.4, W.hubH + 0.3]], 32), 'black', spin)
  const dome = kit.mesh(kit.lathe('wheeldome', [[0, 2.4], [1.4, 2.2], [2.6, 1.5], [W.domeR, 0.4], [W.domeR, 0], [0, 0]], 24), mat('black', { roughness: 0.25 }), spin)
  dome.position.y = W.hubH
  return g
}

/** Speed brake sizes (mm), read off video frames f00301 / f00265 / f00217, BM-9 and the product pictures. */
export const SPEED_BRAKE = {
  /** dark round recess in the face round the nut */
  recessR: 8.2,
  /** brass hex nut: across corners / height */
  nutR: 6.2,
  nut: 3.6,
  /** the flat T seen from above: width of its bar along the face (fore/aft) */
  width: 22,
  /** how far out from its back edge the stem reaches (the curves scale with it) */
  out: 9.5,
  /** width of the stem's tip, fore/aft */
  stemW: 4.8,
  /** thickness, top to bottom */
  thick: 8,
  /** the toggle pivots this far inside the face */
  pivot: 6,
}

/**
 * Speed brake (video frames f00301, f00265, f00217; BM-9; product pictures): a light-grey T lying flat
 * on the end of a toggle shaft that comes straight out of the thumb face. Seen from above it is a
 * symmetrical T: the bar runs fore/aft along the face, the stem points straight out from its middle,
 * the arms are thin at their tips, and from each tip the outer edge curves in one big sweep to the
 * narrow stem's tip (outline chosen against the photos). Seen face-on from a little above (f00301) that
 * reads as a T too, with the brass nut showing behind the bar. A set-screw mark on top over the shaft. Built along +Y (out of the face); local -x is up, local z is aft once aimed along
 * +x. The T pivots inside the face (cap origin): Fwd / Aft swing the stem forward / aft.
 */
function tLever(kit: Kit): THREE.Group {
  const S = SPEED_BRAKE
  const g = new THREE.Group()
  kit.mesh(kit.cyl(S.recessR, 0.35, 32), 'cavity', g)
  kit.mesh(kit.cyl(S.nutR, S.nut, 6), 'brass', g).position.y = 0.3
  const c = cap(g)
  c.position.y = -S.pivot
  const back = S.pivot + 0.3 + S.nut + 0.4
  kit.mesh(kit.cyl(2.4, back + 1.5, 16), 'chrome', c)
  const tee = kit.geo('speedbrake:flat-t5', () => {
    // plan outline (the outline chosen, "A4, not as tall"), symmetrical: x forward, y towards the face
    // (0 = the T's back edge, -out = the stem's tip). The arms are thin at their tips; from each tip
    // the outer edge curves in one big sweep down to the narrow stem's tip.
    const h = S.width / 2
    const w = S.stemW / 2
    const k = S.out / 12.5 // the outline was drawn 12.5 deep
    const y = (v: number) => -v * k
    const s = new THREE.Shape()
    s.moveTo(0, 0)
    s.lineTo(-h + 2, 0)
    s.quadraticCurveTo(-h, 0, -h, y(1.8))
    s.lineTo(-h, y(2.2))
    s.quadraticCurveTo(-h, y(3), -h + 1, y(3.1))
    s.bezierCurveTo(-h + 6.5, y(3.4), -w, y(7.5), -w, y(11.2))
    s.quadraticCurveTo(-w, y(12.5), -w / 2, y(12.5))
    s.lineTo(w / 2, y(12.5))
    s.quadraticCurveTo(w, y(12.5), w, y(11.2))
    s.bezierCurveTo(w, y(7.5), h - 6.5, y(3.4), h - 1, y(3.1))
    s.quadraticCurveTo(h, y(3), h, y(2.2))
    s.lineTo(h, y(1.8))
    s.quadraticCurveTo(h, 0, h - 2, 0)
    s.closePath()
    const b = 1.1
    const e = new THREE.ExtrudeGeometry(s, { depth: S.thick - 2 * b, bevelEnabled: true, bevelSize: b * 0.9, bevelThickness: b, bevelSegments: 4, curveSegments: 14 })
    // shape x -> local -z (forward), shape y -> local -y (towards the face), extrusion -> local -x (up)
    e.applyMatrix4(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, -1, 0), new THREE.Vector3(-1, 0, 0)))
    // centre it top to bottom on the shaft
    e.translate((S.thick - 2 * b) / 2, 0, 0)
    return e
  })
  kit.mesh(tee, mat('greyKnob', { color: 0x9a9ea2, roughness: 0.62 }), c).position.y = back
  // set screw on top, over the shaft
  const screw = kit.mesh(kit.cyl(0.7, 0.3, 10), 'cavity', c)
  screw.rotation.z = Math.PI / 2 // its axis vertical (local x)
  screw.position.set(-S.thick / 2 + 0.2, back + 3, 0)
  return g
}
/** Domed hat with concentric steps (front hat, BM-10 / F00325). */
function coneHat(kit: Kit): THREE.Group {
  const g = new THREE.Group()
  kit.mesh(kit.lathe('fhbz', [[7.5, 0], [10, 0], [9.6, 1.4], [7.5, 1.6]], 28), 'black', g)
  kit.mesh(
    kit.lathe('fhdome', [[0, 9], [1.6, 9], [1.8, 8], [3.6, 7.8], [3.9, 6.6], [5.5, 6.3], [5.8, 4.8], [7, 4.4], [7.3, 2.6], [7.6, 0], [0, 0]], 32),
    'black',
    cap(g),
  )
  return g
}

/** Ministick (TDC): square bezel, spoked rubber boot, round cap. */
function tdc(kit: Kit): THREE.Group {
  const g = new THREE.Group()
  kit.mesh(kit.rbox(19, 1.8, 19, 1.6), 'black', g).position.y = 0.9
  kit.mesh(kit.lathe('tdcboot', [[8.5, 0], [8.5, 2], [6.5, 3.4], [4, 4.4], [0, 4.4]], 28), 'rubber', g)
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4
    const sp = kit.mesh(kit.box(1, 1.6, 4.5), 'rubber', g)
    sp.position.set(Math.sin(a) * 6, 3.2, Math.cos(a) * 6)
    sp.rotation.y = a
  }
  // the cap rocks about the centre of the boot (cap origin 3 mm up)
  const c = cap(g)
  c.position.y = 3
  const top = kit.mesh(kit.lathe('tdccap', [[0, 9.4], [3.4, 9.6], [5, 10], [5.4, 8.8], [3.2, 4], [0, 4]], 24), 'black', c)
  top.position.y = -3
  return g
}

/** Knurled thumbwheel rolling about local x, rim proud of the surface by ~4 mm. */
function wheel(kit: Kit, r = 9, w = 6): THREE.Group {
  const g = new THREE.Group()
  kit.mesh(kit.rbox(w + 4, 1.4, 2 * r + 2, 0.6), 'black', g).position.y = 0.7
  const wh = kit.mesh(kit.knurl(r, w, 22, 0.1, 0.1), mat('steel', { color: 0x55585d }), g)
  wh.name = 'spin' // rig.ts rolls it about its own axle via rotation.y (order ZYX keeps the axle fixed)
  wh.rotation.order = 'ZYX'
  wh.rotation.z = Math.PI / 2
  wh.position.set(w / 2, 4 - r, 0)
  return g
}

/** Castle hat in a round recess (left grip mic switch). */
function micHat(kit: Kit): THREE.Group {
  const g = new THREE.Group()
  // raised cast boss with a dark ring around the hat
  kit.mesh(kit.lathe('micboss', [[0, 0], [11, 0], [10.6, 1.6], [9, 2.2], [0, 2.2]], 32), 'cast', g)
  kit.mesh(kit.lathe('micring', [[5.6, 2.2], [7.4, 2.2], [7.4, 2.5], [5.6, 2.5]], 28), 'black', g)
  const cp = cap(g)
  const c = kit.mesh(kit.knurl(5.2, 8, 8, 0.2, 0.15), 'black', cp)
  c.position.y = 1.6
  const top = kit.mesh(kit.cyl(4, 1.8, 20, 3.4), 'black', cp)
  top.position.y = 9.6
  return g
}

/** Big white knurled knob with a light grey recessed cap (left grip end). */
function whiteKnob(kit: Kit): THREE.Group {
  const g = cap(new THREE.Group(), 'spin') // rig.ts turns it about its own axis (y)
  const ring = kit.mesh(kit.knurl(20, 13, 26, 0.09, 0.08), 'whiteKnob', g)
  ring.position.y = 0
  const face = kit.mesh(kit.cyl(15.5, 1.2, 40), mat('greyKnob', { color: 0xc9cacb }), g)
  face.position.y = 12.6
  const slot = kit.mesh(kit.box(14, 0.6, 1.4), 'black', g)
  slot.position.set(0, 13.8, 0)
  return g.parent as THREE.Group
}

// ----------------------------------------------------------------------------------------- build

export function buildGrips(kit: Kit): BuiltGrips {
  const group = new THREE.Group()
  group.name = 'levers'
  const controls: Record<string, THREE.Object3D> = {}

  const r = GRIPS.right
  const l = GRIPS.left
  const by = GRIPS.bottomY
  const cz = GRIPS.centreZ

  // ---------------------------------------------------------------- lever arms + finger lifts
  const ANCHOR = 62 // mm along the arm: where it leaves the well, i.e. the visible, clickable part
  const arm = (id: string, x: number) => {
    const pivot = new THREE.Group()
    pivot.position.set(x, LEVER.pivotY, LEVER.pivotZ)
    pivot.rotation.x = LEVER.idle
    group.add(pivot)
    const g = control(id, pivot, 0, ANCHOR, 0)
    // aluminium arm plate from the lever axle (RIG.lever, the point the whole lever swings about)
    // up to the grip mount at the top of the arm; built in this (tilted) frame
    pivot.updateMatrix()
    const inv = pivot.matrix.clone().invert()
    const axle = new THREE.Vector3(x, RIG.lever.axleY, RIG.lever.axleZ).applyMatrix4(inv)
    const top = new THREE.Vector3(0, LEVER.armLen + 6, 0)
    const len = top.distanceTo(axle)
    const a = kit.mesh(kit.rbox(8, len, 22, 1.5), 'alu', g)
    a.position.copy(axle).add(top).multiplyScalar(0.5)
    a.position.y -= ANCHOR
    a.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), top.clone().sub(axle).normalize())
    // black finger-lift block on top of the arm
    const blk = kit.mesh(kit.rbox(16, 10, 24, 2), 'black', g)
    blk.position.set(0, LEVER.armLen - 2 - ANCHOR, -2)
    controls[id] = g
    return g
  }
  arm('lh-lever', WELL.slotRY)
  arm('rh-lever', WELL.slotRX)
  group.updateMatrixWorld(true)
  // finger lift plates: flat black plates under the front of each grip (part of the lever)
  const lift = (x0: number, x1: number, parentId: string) => {
    const g = controls[parentId]
    const p = kit.mesh(kit.rbox(x1 - x0, 4, 26, 1.2), "black")
    p.position.copy(g.worldToLocal(new THREE.Vector3((x0 + x1) / 2, by - 5, cz - GRIPS.right.depth / 2 - 4)))
    p.rotation.x = -LEVER.idle
    g.add(p)
  }
  lift(l.x0 + 18, l.x1 - 8, 'lh-lever')
  lift(r.x0 + 6, r.x0 + 48, 'rh-lever')

  const linkHalf: Record<string, THREE.Object3D> = {}
  // ---------------------------------------------------------------- linkage seen from above
  // black brackets on top of each arm (pivot ears + steel pin) and the cross link between levers
  for (const id of ['lh-lever', 'rh-lever']) {
    const g = controls[id]
    for (const sx of [-1, 1]) {
      const ear = kit.mesh(kit.rbox(3, 16, 20, 1), 'black', g)
      ear.position.set(sx * 9.5, LEVER.armLen - 6 - ANCHOR, -6)
    }
    const pin = kit.mesh(kit.cyl(2.2, 24, 14), 'steel', g)
    pin.rotation.z = Math.PI / 2
    pin.position.set(12, LEVER.armLen - 8 - ANCHOR, -10)
    const hub = kit.mesh(kit.cyl(5, 22, 20), 'black', g)
    hub.rotation.z = Math.PI / 2
    hub.position.set(11, LEVER.armLen - 8 - ANCHOR, -10)
  }
  {
    // cross link between the two lever tops (the "sync" bar seen in front of the grips)
    const top = (x: number) =>
      new THREE.Vector3(x, LEVER.pivotY + Math.cos(LEVER.idle) * (LEVER.armLen - 8), LEVER.pivotZ + Math.sin(LEVER.idle) * (LEVER.armLen - 8))
    const a = top(WELL.slotRY)
    const b = top(WELL.slotRX)
    // split in two halves, one per lever, so the levers can move independently
    const w = (b.x - a.x + 14) / 2
    const mid = a.clone().add(b).multiplyScalar(0.5).add(new THREE.Vector3(0, -2, -14))
    for (const [id, sx] of [['lh-lever', -1], ['rh-lever', 1]] as const) {
      const half = kit.mesh(kit.rbox(w - 0.3, 7, 9, 1.5), 'black', group)
      half.position.copy(mid).add(new THREE.Vector3((sx * w) / 2, 0, 0))
      linkHalf[id] = half
    }
  }

  // ---------------------------------------------------------------- right (inboard) grip
  const rg = new THREE.Group()
  rg.name = 'right-grip'
  rg.position.set(r.x0, by, cz)
  group.add(rg)
  const rLen = r.x1 - r.x0
  const D = r.depth
  const Hh = r.height
  const rShape = profile(D, Hh)
  kit.mesh(sweptShell(rShape, { len: rLen, chamfer0: 2.2, chamfer1: 3, steps: 10 }), kit.castMat(), rg)
  // slightly lighter machined lip at the outboard end (the parting line to the left grip)
  {
    const lip = kit.mesh(
      sweptShell(profile(D + 1.6, Hh + 0.8), { len: 1.6, chamfer0: 0.6, chamfer1: 0.6, steps: 1 }),
      kit.castMat({ color: 0x2c2d31 }),
      rg,
    )
    lip.position.x = -0.6
  }
  // recessed dark gap between the two grips
  {
    const gap = kit.mesh(sweptShell(profile(D - 10, Hh - 6), { len: 3, chamfer0: 0, chamfer1: 0, steps: 1 }), 'black', rg)
    gap.position.set(-3.4, 1.5, 0)
  }
  // plaque on the stepped-back lower front
  {
    const pl = kit.mesh(kit.rbox(34, 16, 1.4, 1.5), kit.castMat({ color: 0x121315 }), rg)
    pl.position.set(rLen * 0.45, Hh * 0.17, -(D / 2) * 0.5 - 0.5)
  }
  // mounting block under the grip (onto the lever)
  {
    const mb = kit.mesh(kit.rbox(30, 10, 30, 2), 'black', rg)
    mb.position.set(WELL.slotRX - r.x0, -3, -20)
  }

  // Thumb face: a separate end plate inside the casting rim, with a dark seam around it.
  const plateT = 1.4
  const fx = rLen + plateT
  {
    const seamPts = insetProfile(sampleProfile(rShape), 3.0).map((q) => q.p)
    const platePts = insetProfile(sampleProfile(rShape), 3.6).map((q) => q.p)
    const seam = kit.mesh(sweptShell(new THREE.Shape(seamPts), { len: 0.6, chamfer0: 0, chamfer1: 0, steps: 1, crease: 25 }), 'black', rg)
    seam.position.x = rLen - 0.4
    const plate = kit.mesh(
      sweptShell(new THREE.Shape(platePts), { len: plateT + 0.6, chamfer0: 0, chamfer1: 0.6, steps: 1, crease: 25 }),
      kit.castMat({ color: 0x18191b }),
      rg,
    )
    plate.position.x = rLen - 0.6
  }
  const face = (u: number, v: number) => new THREE.Vector3(fx, v * Hh, D / 2 - u * D)
  // round cast bosses around the switches
  const boss = (u: number, v: number, rad: number, hgt = 1.8) => {
    const p = face(u, v)
    const m = kit.mesh(kit.lathe(`gboss:${rad}:${hgt}`, [[0, 0], [rad, 0], [rad - 0.2, hgt * 0.7], [rad - 1.2, hgt], [0, hgt]], 32), kit.castMat(), rg)
    m.position.copy(p)
    aim(m, PX)
  }
  const BOSS: [number, number, number][] = [
    [0.26, 0.66, 11.5], // boat
    [0.15, 0.43, 10.5], // castle
    [0.47, 0.43, 11.5], // square hat
    [0.46, 0.215, 12], // rocker
  ]
  for (const [u, v, rad] of BOSS) boss(u, v, rad)
  const BH = 1.8
  // The thumb-face switches are big relative to the face (photo F00301, review photo BM-9).
  const onFace = (id: string, u: number, v: number, part: THREE.Object3D, S = 1, raised = BH) => {
    const p = face(u, v)
    p.x += raised
    const g = control(id, rg, p.x, p.y, p.z)
    part.scale.setScalar(S)
    g.add(aim(part, PX))
    controls[id] = g
  }
  onFace('rh-boat', 0.26, 0.66, boatKnob(kit), 1.1)
  // geared wheel: its teeth stand out past the front corner of the face
  onFace('rh-side-5way', 0.84, 0.72, gearWheel(kit), 1, 0)
  onFace('rh-dome-hat', 0.15, 0.43, steppedCone(kit))
  onFace('rh-square-hat', 0.47, 0.43, squareHat(kit), 1.1)
  onFace('rh-top-button', 0.16, 0.25, smallButton(kit, 2.4), 1, 0)
  onFace('rh-coolie', 0.46, 0.215, ribbedRocker(kit))
  // hex-socket screws on the thumb face (F00301)
  for (const [u, v] of [[0.52, 0.74], [0.66, 0.06], [0.33, 0.55], [0.05, 0.08], [0.7, 0.33], [0.06, 0.62]] as const) {
    const p = face(u, v)
    const sc = kit.mesh(kit.cyl(2, 1, 16), 'screw', rg)
    sc.position.copy(p)
    aim(sc, PX)
    const hx = kit.mesh(kit.cyl(0.9, 0.3, 6), 'cavity', rg)
    hx.position.copy(p).add(new THREE.Vector3(1, 0, 0))
    aim(hx, PX)
  }
  {
    // speed brake: flat grey T on a toggle shaft, brass nut, at the bottom of the thumb face just
    // below the rocker (f00301, f00265, BM-9)
    const p = face(0.41, 0.095)
    const g = control('rh-speedbrake', rg, p.x, p.y, p.z)
    g.add(aim(tLever(kit), PX))
    controls['rh-speedbrake'] = g
  }
  // Front face, upper band near the inboard end (BM-10): stepped dome hat at the inboard corner,
  // ministick (TDC) in a square bezel next to it, then the knurled antenna wheel.
  const fz = -D / 2
  const fy = Hh * 0.53
  {
    const g = control('rh-front-hat', rg, rLen - 8, fy, fz)
    const h = coneHat(kit)
    g.add(aim(h, new THREE.Vector3(0.2, 0, -1)))
    controls['rh-front-hat'] = g
  }
  {
    const g = control('rh-tdc', rg, rLen - 32, fy, fz)
    g.add(aim(tdc(kit), NZ))
    controls['rh-tdc'] = g
  }
  {
    const g = control('rh-antenna-wheel', rg, rLen - 56, fy, fz)
    g.add(aim(wheel(kit, 10, 6), NZ))
    controls['rh-antenna-wheel'] = g
  }

  // ---------------------------------------------------------------- left (outboard) grip
  const lg = new THREE.Group()
  lg.name = 'left-grip'
  const lLen = l.x1 - l.x0
  lg.position.set(l.x1, by, cz)
  lg.scale.x = -1 // mirrored: build from the inner end outwards along local +x (= world -x)
  group.add(lg)
  const sa = l.endDepth / l.depth
  const sb = l.endHeight / l.height
  const lShape = profile(l.depth, l.height)
  kit.mesh(sweptShell(lShape, { len: lLen, endA: sa, endB: sb, chamfer0: 2.2, chamfer1: 4.5, steps: 10 }), kit.castMat(), lg)
  {
    const mb = kit.mesh(kit.rbox(12, 10, 30, 2), 'black', lg)
    mb.position.set(l.x1 - WELL.slotRY, -3, -20)
  }
  const scaleAt = (t: number) => ({ a: 1 + (sa - 1) * t, b: 1 + (sb - 1) * t })
  // front face: local -z. The front band is the profile's front face (0.42H..0.64H); below 0.38H the
  // lower block is stepped back to a = 0.5 * D/2 and carries a rectangular plaque.
  const frontZ = (t: number, b: number) => {
    const s = scaleAt(t)
    const full = (l.depth / 2) * s.a
    return b < 0.38 * l.height * s.b ? -full * 0.5 : -full
  }
  {
    const pl = kit.mesh(kit.rbox(30, 16, 1.4, 1.5), kit.castMat({ color: 0x121315 }), lg)
    pl.position.set(lLen * 0.42, 15, frontZ(0.42, 10) - 0.5)
  }
  const frontPt = (t: number, v: number) => {
    const s = scaleAt(t)
    const b = v * l.height * s.b
    return new THREE.Vector3(lLen * t, b, frontZ(t, b))
  }
  {
    const p = frontPt(0.42, 0.53)
    const g = control('lh-mic-hat', lg, p.x, p.y, p.z)
    g.add(aim(micHat(kit), NZ))
    controls['lh-mic-hat'] = g
  }
  {
    const p = frontPt(0.16, 0.54)
    const g = control('lh-top-button', lg, p.x, p.y, p.z)
    g.add(aim(smallButton(kit, 3.4), NZ))
    controls['lh-top-button'] = g
  }
  {
    const p = frontPt(0.68, 0.54)
    const g = control('lh-front-button', lg, p.x, p.y, p.z)
    g.add(aim(smallButton(kit, 3.4), NZ))
    controls['lh-front-button'] = g
  }
  // outboard end: inset end plate, a cast boss for the white knob, a boss + nut for the toggle
  const endH = l.height * sb
  const endD = l.depth * sa
  {
    const pts = insetProfile(sampleProfile(profile(endD, endH)), 3.4).map((q) => q.p)
    const plate = kit.mesh(sweptShell(new THREE.Shape(pts), { len: 1.6, chamfer0: 0, chamfer1: 0.6, steps: 1, crease: 25 }), kit.castMat({ color: 0x18191b }), lg)
    plate.position.x = lLen - 0.6
  }
  const ex = lLen + 1
  const knobY = endH * 0.58
  const knobZ = -endD * 0.06
  {
    const b = kit.mesh(kit.lathe('knobboss', [[0, 0], [21.5, 0], [21, 1.6], [0, 1.6]], 40), kit.castMat(), lg)
    b.position.set(ex, knobY, knobZ)
    aim(b, PX)
  }
  {
    const g = control('lh-rotary', lg, ex + 1.6, knobY, knobZ)
    g.add(aim(whiteKnob(kit), PX))
    controls['lh-rotary'] = g
  }
  {
    const ty = endH * 0.17
    const tz = -endD * 0.28
    const b = kit.mesh(kit.lathe('tglboss', [[0, 0], [7, 0], [6.5, 1.4], [0, 1.4]], 24), kit.castMat(), lg)
    b.position.set(ex, ty, tz)
    aim(b, PX)
    const g = control('lh-toggle', lg, ex + 1.4, ty, tz)
    g.add(aim(toggle(kit, { tip: 'square', len: 14, tilt: 0.15, bezel: false }), PX))
    controls['lh-toggle'] = g
  }
  // screws on the outboard end plate
  for (const [v, w] of [[0.88, 0.3], [0.12, 0.25], [0.2, -0.05]] as const) {
    const sc = kit.mesh(kit.cyl(1.9, 1, 16), 'screw', lg)
    sc.position.set(ex, endH * v, (endD / 2) * w)
    aim(sc, PX)
  }
  void NX

  // ---------------------------------------------------------------- lever pivots
  // Each lever arm, its grip and everything on that grip hang off one pivot at the axle, so a swing
  // of the pivot (rig.ts) carries the grip switches and their label anchors with it.
  const pivotAt = (x: number, name: string, parts: THREE.Object3D[]) => {
    const p = new THREE.Group()
    p.name = name
    p.position.set(x, RIG.lever.axleY, RIG.lever.axleZ)
    group.add(p)
    for (const o of parts) {
      o.position.sub(p.position)
      p.add(o)
    }
    return p
  }
  const armPivot = (id: string) => controls[id].parent as THREE.Object3D
  const leverL = pivotAt(WELL.slotRY, 'lever-l', [armPivot('lh-lever'), lg, linkHalf['lh-lever']])
  const leverR = pivotAt(WELL.slotRX, 'lever-r', [armPivot('rh-lever'), rg, linkHalf['rh-lever']])
  return { group, controls, leverR, leverL, gripR: rg, gripL: lg }
}
