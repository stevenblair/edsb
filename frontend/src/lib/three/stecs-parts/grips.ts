// The two STECS grips, on the levers' axle. Both are built for the left hand: the thumb's controls on
// the inboard end (+x), the little finger outboard. The right-hand Space grip is the same mirrored.
// Read off VKB's product photos, scaled by the widths and heights on the dimension sheets.
//
// Frame as in panels.ts. Each lever is a group that swings about the axle; its rest pose is upright.
import * as THREE from 'three'
import { mat } from '../throttle-parts/parts'
import { Body, cap, print, rounded, rubberGrey, rubberRed, satin, seat, slate, type Section, type V3 } from './kit'
import type { StecsSize } from '../../devices/vkb-stecs'
import { AXLE_Y, type Build } from './panels'

/** How far a lever swings either side of upright, over the printed scale. */
const LEVER_DEG = 30
const D = Math.PI / 180

/** A lever: `at(x, y, z)` in the model's frame, on a group that turns about the axle. */
function pivot(parent: THREE.Object3D, name: string, x = 0, y = AXLE_Y): THREE.Group {
  const p = new THREE.Group()
  p.name = `${name}-pivot`
  p.position.set(x, y, 0)
  parent.add(p)
  const inner = new THREE.Group() // back in the model's own coordinates
  inner.name = name
  inner.position.set(-x, -y, 0)
  p.add(inner)
  return inner
}

export interface GripParts {
  handles: Record<string, THREE.Object3D[]>
}

// ------------------------------------------------------------------------------------------ Space

// Read off the product photos: the pilot's side for the heights, the picture from above for the depths.
// Round the body: underneath, the palm's side (2, 3), the pad on its shoulder (3 to 4.6), the top (5, 6),
// over the fingers (7 to 8.6), and the lower front (9, 10).
const FACE = { x: 40, z: -15, k: 0.37 } // the thumb's face: its plane, turned towards the pilot
const SPACE = new Body([
  { x: -60, pts: [[-4, 139], [14, 139], [24, 146], [25, 161], [19, 174], [6, 183], [-8, 185], [-21, 181], [-29, 169], [-27, 152], [-19, 141]] },
  { x: -46, pts: [[-4, 138], [18, 138], [31, 143], [33, 158], [25, 171], [8, 182], [-8, 185], [-22, 181], [-31, 168], [-28, 151], [-19, 140]] },
  { x: -27, pts: [[-4, 137], [22, 137], [38, 142], [40, 157], [31, 169], [10, 182], [-8, 185], [-24, 181], [-33, 168], [-30, 150], [-19, 139]] },
  { x: -8, pts: [[-4, 137], [23, 137], [39, 142], [41, 156], [31, 169], [11, 181], [-9, 186], [-26, 182], [-36, 169], [-32, 151], [-19, 139]] },
  { x: 6, pts: [[-4, 138], [18, 138], [31, 143], [33, 156], [26, 170], [10, 182], [-10, 187], [-28, 183], [-39, 170], [-34, 152], [-20, 140]] },
  { x: 17, pts: [[-6, 139], [8, 140], [17, 146], [19, 159], [17, 173], [8, 184], [-12, 189], [-31, 185], [-42, 171], [-38, 154], [-22, 141]], k: 0.12, zc: FACE.z },
  { x: 28, pts: [[-10, 134], [1, 136], [9, 145], [15, 159], [14, 174], [5, 187], [-14, 192], [-35, 189], [-46, 175], [-43, 157], [-26, 140]], k: 0.3, zc: FACE.z },
  { x: 37, pts: [[-10, 131], [0, 133], [7, 144], [14, 158], [13, 174], [4, 188], [-14, 194], [-36, 191], [-47, 177], [-44, 158], [-27, 139]], k: FACE.k, zc: FACE.z },
  { x: FACE.x, pts: [[-10, 133.5], [-1, 135], [5, 145], [11.5, 158], [10.5, 173], [2.5, 186], [-14, 191.5], [-34.5, 188.5], [-44, 176], [-41, 159], [-26, 141]], k: FACE.k, zc: FACE.z },
])
/** The flared rim the edge of the hand rests against. */
const RIM = new Body([
  { x: -67.5, pts: [[-4, 141], [14, 140], [25, 146], [27, 161], [21, 175], [7, 185], [-9, 187], [-24, 183], [-34, 169], [-31, 153], [-20, 143]] },
  { x: -66, pts: [[-4, 138], [15, 137.5], [27, 144], [29.5, 161], [23.5, 177], [8, 188], [-10, 190], [-27, 185.5], [-37.5, 170], [-34.5, 151], [-22, 140]] },
  { x: -63.5, pts: [[-4, 138], [15, 137.5], [26.5, 144], [28.5, 161], [22.5, 176], [8, 187], [-10, 189], [-26, 184.5], [-35.5, 170], [-32.5, 151], [-21, 140]] },
  { x: -58, pts: [[-4, 139], [14, 139], [24, 146], [25, 161], [19, 174], [6, 183], [-8, 185], [-21, 181], [-29, 169], [-27, 152], [-19, 141]] },
])
/** The web of the shell that reaches out to the pointer finger's tower, along its own x. */
const WEB = new Body(
  ([[-10, -3, 12, 175, 15], [2, 0.5, 12, 175, 14.5], [14, 2.5, 11.5, 174, 14], [24, 1, 9.4, 173, 14], [33, 0, 9, 172.5, 14]] as const).map(([x, z, w, y, h]) => ({
    x,
    pts: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((i) => {
      const a = (i * Math.PI) / 6
      const sq = (v: number) => Math.sign(v) * Math.abs(v) ** 0.62
      return [z + w * sq(Math.sin(a)), y - h * sq(Math.cos(a))] as [number, number]
    }),
  })),
)

export function buildSpaceGrip(b: Build, parent: THREE.Object3D, hand: 'left' | 'right'): GripParts {
  const { kit, rig, controls } = b
  const mirrored = hand === 'right'
  const side = mirrored ? -1 : 1
  const g = new THREE.Group()
  g.name = 'grip'
  g.scale.x = side
  parent.add(g)

  // The column on the quadrant: an arched bridge over both of the base's levers.
  const lever = pivot(g, 'column')
  const arm = seat(lever, 'lever', [-9.5, 100, 0])
  const col = (geo: THREE.BufferGeometry, x: number, y: number, z: number, kind: 'body' | 'panel' | 'brass' | 'black' = 'body') => kit.at(geo, kind, arm, x, y - 100, z)
  const bridge = (key: string, w: number, low: number, end: number, mid: number, d: number, kind: 'body' | 'panel') => {
    // Seen from the pilot: flat below, arched on top. The prism's outline is [z, y], turned to lie along x.
    const m = kit.at(kit.prism(key, [[-w, low], [w, low], ...[1, 0.8, 0.6, 0.4, 0.2, 0, -0.2, -0.4, -0.6, -0.8, -1].map((q) => [w * q, mid - (mid - end) * q ** 2])].map(([a, h]) => [a, h - 100] as [number, number]), d, 1.5), kind, arm, 0, 0, 0)
    m.rotation.y = Math.PI / 2
  }
  bridge('bridge-cap', 40, 105, 110, 115, 50, 'body')
  bridge('bridge-lip', 38, 98, 106, 110, 45, 'panel')
  for (const x of [-34.5, 34.5]) {
    col(kit.rbox(10, 26, 36, 1.5), x, 87, 0)
    // The ribbed cover on its outer side.
    for (let i = 0; i < 9; i++) col(kit.box(1, 18, 2), x + Math.sign(x) * 5.1, 88, -14 + i * 3.5, 'panel')
  }
  for (const x of [-11.5, 13.5]) col(kit.rbox(8, 24, 26, 1.2), x, 88, 0, 'panel')
  for (const x of [-4.5, 5.5]) {
    col(kit.cyl(4, 4.6, 24), x + 2.3, 88, 15, 'brass').rotation.z = Math.PI / 2
    col(kit.cyl(2, 5.4, 12), x + 2.7, 88, 15, 'black').rotation.z = Math.PI / 2
  }
  controls.lever = arm
  rig.swing('lever', lever.parent!, LEVER_DEG)

  // The post on the gimbal, and the grip on the post.
  const post = pivot(lever, 'post', -9, 116)
  const foot = seat(post, 'grip-xy', [-9, 114, 0])
  kit.at(kit.slab(31, 3, 31, 7), 'panel', foot, 0, 0, 0)
  kit.at(kit.rbox(15, 26, 15, 2), 'body', foot, 0, 13, 0)
  controls['grip-xy'] = foot
  rig.gimbal('grip-xy', post.parent!, 11, side)

  const shell = new THREE.Group()
  shell.name = 'space-shell'
  post.add(shell)
  kit.mesh(SPACE.geometry(64, 88), satin(), shell)
  kit.mesh(RIM.geometry(14, 72), satin(), shell)
  // The rubber: two pads over the fingers, and one on the shoulder under the palm, wide outboard and
  // running to a point towards the thumb.
  kit.mesh(SPACE.patch(-44, -11, rounded(5.8, 8.75, 20), 0.21), rubberRed(), shell)
  kit.mesh(SPACE.patch(-8, 15, rounded(5.8, 8.6, 20), 0.21), rubberRed(), shell)
  const palm = (v: number): [number, number] => [4.62 - 1.5 * Math.max(0.02, 1 - v ** 3) ** 0.75 * (1 - 0.3 * (1 - v) ** 14), 4.62]
  kit.mesh(SPACE.patch(-49, 16, palm, 0.135), rubberRed(), shell)
  // The seam between the upper and lower shell, on the palm's side and over the front.
  kit.mesh(SPACE.patch(-57, 24, () => [2.52, 2.6], 0, 0.1), 'cavity', shell)
  kit.mesh(SPACE.patch(-57, 24, () => [8.96, 9.03], 0, 0.12), 'cavity', shell)
  {
    // The door over the clutch's tensioner.
    kit.mesh(SPACE.patch(-31, -4, rounded(4.88, 5.6, 20), 0, 0.7), 'black', shell)
    const t = SPACE.at(-17.5)
    const s = seat(shell, 'door', SPACE.point(t, 5.24).toArray(), SPACE.normal(t, 5.24).toArray())
    for (const [i, text] of ['CLUTCH', 'TENSIONER', 'ACCESS'].entries()) print(s, text, 3, 0, (i - 1) * 3.6, { mirrored, y: 1.1, color: '#54595e' })
  }
  for (const z of [-41, -35]) {
    // Two small lights on the front shoulder.
    const s = seat(shell, 'light', [38 + (z + 35) * 0.1, 191, z], [0, 1, -0.35])
    kit.at(kit.rbox(6, 1.2, 1.6, 0.4), slate(), s, 0, 0, 0)
  }

  // The thumb's face.
  const inboard: V3 = [1, 0, FACE.k]
  const up: V3 = [0, 1, 0]
  const norm = Math.hypot(1, FACE.k)
  /** A point of the face, `out` mm off it. */
  const face = (y: number, z: number, out = 0): V3 => [FACE.x - FACE.k * (z - FACE.z) + out / norm, y, z + (out * FACE.k) / norm]
  const on = (id: string, y: number, z: number, out = 0) => (controls[id] = seat(post, id, face(y, z, out), inboard, up))
  const label = (text: string, y: number, z: number, h = 2.6) => print(seat(post, 'label', face(y, z, 0.2), inboard, up), text, h, 0, 0, { mirrored })
  {
    // HAT1: a ringed target on a stem.
    const s = on('hat1', 182, -26)
    kit.at(kit.cyl(8, 2, 32), 'black', s, 0, 0, 0)
    const c = cap(s, 1.4)
    kit.mesh(kit.cyl(4, 5, 20), 'black', c)
    kit.at(kit.lathe('target', [[0, 0], [6.4, 0], [6.8, 1], [6.8, 2.6], [5.4, 3], [5, 2.2], [3.6, 2.2], [3.2, 3], [1.6, 3], [1.4, 2.2], [0, 2.2]], 36), 'black', c, 0, 4, 0)
    rig.hat('hat1', c, 13, side)
  }
  {
    // H1: a stepped rocker, taller than it is wide.
    const s = on('h1', 183, -8)
    kit.at(kit.cyl(6.4, 2, 28), 'black', s, 0, 0, 0)
    const c = cap(s, 1.4)
    kit.at(kit.rbox(8, 6, 11, 1.2), 'black', c, 0, 2.6, 0)
    for (let i = 0; i < 4; i++) kit.at(kit.rbox(8, 1.6, 1.6, 0.4), 'panel', c, 0, 5.8 + (i % 3 ? 0.6 : 0), -3.9 + i * 2.6)
    rig.hat('h1', c, 13, side)
  }
  {
    const s = on('h2', 140.5, -8)
    kit.at(kit.cyl(6.2, 2, 28), 'black', s, 0, 0, 0)
    const c = cap(s, 1.4)
    kit.mesh(kit.cyl(3.2, 4, 18), 'black', c)
    kit.at(kit.knurl(5.4, 3, 14, 0.1, 0.2), 'black', c, 0, 3, 0)
    rig.hat('h2', c, 13, side)
  }
  for (const [id, y, z, grey] of [['grip-b1', 168.5, -18, false], ['grip-b2', 163, 4, true]] as const) {
    const s = on(id, y, z)
    kit.at(kit.lathe('b-bezel', [[4.6, 0], [6.8, 0], [6.2, 2.2], [4.8, 2.4]], 32), 'black', s, 0, 0, 0)
    const c = cap(s)
    kit.mesh(kit.cyl(4.5, 3.4, 28, 4.2), grey ? slate() : 'black', c)
    rig.press(id, c)
  }
  {
    // The speed limiter: a thumb wheel in a slot, standing well out.
    const s = on('speed-lim', 153, -15, -5)
    kit.at(kit.rbox(8.6, 5.6, 21, 1), 'cavity', on('speed-lim', 153, -15, -5), 0, 2.6, 0)
    const c = cap(s)
    kit.wheel(c, 10.4, 5.6, 30, 'black')
    rig.encoder('speed-lim', c, 'x')
    controls['speed-lim'] = s
  }
  label('HAT1', 174, -29, 2.4)
  label('H1', 174.5, -7)
  label('B1', 167, -9.5)
  label('B2', 154.6, 3)
  label('SPEED', 156, -5.5, 2.4)
  label('LIM', 152.6, -5.5, 2.4)
  label('H2', 147.6, -5)

  {
    // The space brake, on the front corner: a drum lying across it with its round end to the front, a
    // ribbed slider let into the side that faces the thumb, and the tab that moves it.
    const axis: V3 = [0.67, 0, -0.74]
    const s = seat(post, 'space-brake', [52, 160, -35], axis, up)
    controls['space-brake'] = s
    kit.at(kit.cyl(17, 17, 48), satin(), s, 0, -9, 0)
    kit.at(kit.lathe('brake-end', [[0, 0], [16.6, 0], [15.4, 1.4], [0, 1.6]], 48), 'black', s, 0, 8, 0)
    for (const [x, z] of [[-9, 0], [9, 0]]) kit.at(kit.cyl(1.7, 0.4, 14), 'cavity', s, x, 9.5, z)
    print(s, 'SPACE', 3.4, 0, -5, { mirrored, y: 9.9 })
    print(s, 'BRAKE', 3.4, 0, 0, { mirrored, y: 9.9 })
    print(s, 'SYSTEM', 3.4, 0, 5, { mirrored, y: 9.9 })
    // The slider turns about the drum's axle; the rig leans parts about x, so it hangs in a frame.
    const frame = new THREE.Group()
    frame.rotation.z = Math.PI / 2 // its x along the drum's axle
    s.add(frame)
    const c = cap(frame)
    for (let i = 0; i < 11; i++) {
      const a = (-48 + i * 9.6) * D // round the drum, 0 = level, towards the thumb
      kit.at(kit.rbox(11, 2.2, 2.3, 0.5), slate(), c, -0.5, 17.3 * Math.cos(a), -17.3 * Math.sin(a)).rotation.x = -a
    }
    const band = kit.geo('brake-band', () => new THREE.CylinderGeometry(17.3, 17.3, 11.6, 24, 1, true, 34 * D, 112 * D).rotateZ(Math.PI / 2))
    kit.at(band, mat('capGrey', { side: THREE.DoubleSide }), c, -0.5, 0, 0)
    kit.at(kit.rbox(11, 14, 3.4, 1.2), slate(), c, -0.5, 22, 1)
    rig.swing('space-brake', c, 14)
  }
  {
    // The pointer finger's hat, on a tower ahead of the grip; a web of the shell reaches out to it.
    const [x, z] = [39.5, -59]
    const web = kit.at(WEB.geometry(24, 48), satin(), shell, 28, 0, -28)
    web.rotation.y = Math.atan2(-z - 28, x - 28)
    kit.at(kit.lathe('tower', [[0, 0], [9.6, 0], [10.6, 1.4], [10.6, 11.6], [10.2, 12], [10.6, 12.4], [10.6, 32], [9.6, 33.4], [8.2, 33.4], [8, 31], [0, 31]], 44), satin(), shell, x, 155, z)
    const s = seat(post, 'pointer-hat', [x, 187, z])
    const c = cap(s)
    kit.mesh(kit.cyl(3.4, 4, 20), 'black', c)
    kit.at(kit.cyl(7.8, 2.6, 36, 7.2), 'black', c, 0, 2.6, 0)
    for (let i = 0; i < 5; i++) kit.at(kit.rbox(11.4 - Math.abs(i - 2) * 1.6, 1.7, 1.5, 0.4), 'panel', c, 0, 5.4 + Math.abs(i - 2) * 0.35, -4.8 + i * 2.4)
    rig.hat('pointer-hat', c, 12, side)
    controls['pointer-hat'] = s
  }
  {
    // The trigger under that web, where the index finger curls: a curved, smoky blade.
    const s = seat(post, 'trigger', [27, 151, -45], [-0.35, 0, -1], up)
    const c = cap(s)
    for (let i = 0; i < 5; i++) {
      const a = (i - 2) * 0.22
      kit.at(kit.rbox(19, 3, 6.4, 1.2), slate(), c, 0, 4 + 5 * (1 - Math.cos(a * 1.6)), 24 * Math.sin(a)).rotation.x = -a * 1.2
    }
    kit.at(kit.rbox(12, 8, 10, 1.5), 'black', c, 0, -1, -3)
    rig.press('trigger', c, 4)
    controls.trigger = s
  }
  {
    // The laser's power: a wheel let into the front, next to the rim.
    const s = seat(post, 'laser-power', [-50, 167, -24], [0, 0, -1], up)
    kit.at(kit.rbox(8, 4, 20, 1), 'cavity', s, 0, 4.4, 0)
    const c = cap(s)
    kit.wheel(c, 9.4, 5.4, 32, 'black')
    rig.swing('laser-power', c, 60)
    controls['laser-power'] = s
    const t = SPACE.at(-46)
    const at = SPACE.point(t, 9.3)
    const n = SPACE.normal(t, 9.3)
    const legend = seat(post, 'label', at.addScaledVector(n, 0.4).toArray(), n.toArray(), up)
    print(legend, 'LASER', 2.6, 0, -1.6, { mirrored })
    print(legend, 'POWER', 2.6, 0, 1.6, { mirrored })
  }
  return { handles: { lever: [shell] } }
}

// ----------------------------------------------------------------------------------------- Modern

/**
 * A half barrel and the box under it, in one piece as on the real thing. The barrel rises a little
 * towards the thumb; the box's underside is level.
 */
const barrel = (x: number, grow = 0): Section => {
  const c = 163 + x * 0.1
  const g = grow
  const low = 110 - g
  return {
    x,
    pts: [
      [0, low], [15 + g, low], [19 + g, low + 5], [19.5 + g, 136], [23 + g, c - 18], [27 + g, c - 3], [23 + g, c + 14], [10, c + 25 + g],
      [-5, c + 26.5 + g], [-19 - g, c + 20], [-27 - g, c + 5], [-25 - g, c - 14], [-22 - g, 136], [-21 - g, low + 5], [-16 - g, low],
    ],
  }
}
/** `cut`: at the thumb's end the lower front slants back under the hats. */
const half = (x0: number, x1: number, cut = false) => {
  const back = [0, 1, 6, 10, 9]
  const end = (x: number, grow: number): Section => {
    const s = barrel(x, grow)
    return cut ? { x, pts: s.pts.map(([z, y], i) => [i > 9 ? z + back[i - 10] : z, y]) } : s
  }
  return new Body([barrel(x0, -1.2), barrel(x0 + 1), barrel((x0 + x1) / 2 + 6), end(x1 - 1, 0), end(x1, -1.2)], true)
}

/** The ear outside the little finger: it grows out of the barrel, over the top and down the pilot's side. */
const ear = (x: number, g: number): Section => {
  const c = 157
  return {
    x,
    pts: [
      [4, 137 - g * 0.6], [17 + g * 0.4, 137 - g * 0.8], [25 + g * 0.7, c - 9], [27 + g, c + 4], [22 + g, c + 18 + g * 0.6], [9 + g * 0.4, c + 26 + g],
      [-5, c + 26 + g * 0.9], [-15, c + 20 + g * 0.3], [-17, c + 6], [-13, c - 8], [-5, 140],
    ],
  }
}
const EAR = new Body([ear(-68.6, 7), ear(-67.8, 8), ear(-65, 6), ear(-61.5, 2.4), ear(-58, 0)])

export function buildModernGrip(b: Build, parent: THREE.Object3D, size: StecsSize): GripParts {
  // The two small sizes come with grey rubber and grey caps on the thumb's smaller hats.
  const grey = size === 'mini' || size === 'mini-plus'
  const { kit, rig, controls } = b
  const handles: Record<string, THREE.Object3D[]> = {}
  const lever = (id: 'lever-l' | 'lever-r', x0: number, x1: number, legs: [number, number]) => {
    const p = pivot(parent, id === 'lever-l' ? 'left' : 'right')
    const mid = (legs[0] + legs[1]) / 2
    const arm = seat(p, id, [mid, 100, 0])
    const outer = Math.abs(legs[0] + 9.5) > Math.abs(legs[1] + 9.5) ? legs[0] : legs[1]
    const inner = outer === legs[0] ? legs[1] : legs[0]
    const out = Math.sign(outer - inner)
    kit.at(kit.rbox(10, 40, 34, 1.5), 'body', arm, outer - mid, -6, 0)
    kit.at(kit.rbox(8, 40, 24, 1.2), 'panel', arm, inner - mid, -6, 0)
    for (let i = 0; i < 8; i++) kit.at(kit.box(1, 26, 2), 'panel', arm, outer - mid + out * 5.1, -4, -12 + i * 3.4)
    // The clip between the halves, with its brass roller.
    kit.at(kit.rbox(5, 14, 12, 1), 'black', arm, inner - mid - out * 5, 0, 14)
    kit.at(kit.cyl(4, 4.6, 24), 'brass', arm, inner - mid - out * 5 + 2.3, -11, 17).rotation.z = Math.PI / 2
    kit.at(kit.cyl(2, 5.4, 12), 'black', arm, inner - mid - out * 5 + 2.7, -11, 17).rotation.z = Math.PI / 2
    controls[id] = arm
    rig.swing(id, p.parent!, LEVER_DEG)
    const shell = new THREE.Group()
    shell.name = `${id}-shell`
    p.add(shell)
    const body = half(x0, x1, id === 'lever-r')
    kit.mesh(body.geometry(20, 90), satin(), shell)
    kit.mesh(body.patch(x0 + 3, x1 - 3, rounded(4.25, 9.25, 40), 0.235, 1), grey ? rubberGrey() : rubberRed(), shell)
    // The screws of the strips below the rubber, front and back.
    for (const x of [x0 + 7, x1 - 7])
      for (const u of [3.75, 9.75]) {
        const t = body.at(x)
        const s = seat(shell, 'screw', body.point(t, u).toArray(), body.normal(t, u).toArray(), [1, 0, 0])
        kit.at(kit.cyl(1.9, 0.8, 16), 'screw', s, 0, 0, 0)
        kit.at(kit.cyl(0.9, 0.2, 6), 'cavity', s, 0, 0.8, 0)
      }
    handles[id] = [shell]
    return { p, shell, body }
  }
  const L = lever('lever-l', -60, -11.5, [-44, -20.5])
  const R = lever('lever-r', -7.5, 40, [3.5, 25])
  kit.mesh(EAR.geometry(16, 72), satin(), L.shell)

  const aft: V3 = [0, 0, 1]
  const front: V3 = [0, 0, -1]
  const up: V3 = [0, 1, 0]
  const on = (p: THREE.Object3D, id: string, pos: V3, normal: V3) => (controls[id] = seat(p, id, pos, normal, up))

  const surface = (h: typeof L, x: number, u: number): [V3, V3] => {
    const t = h.body.at(x)
    return [h.body.point(t, u).toArray(), h.body.normal(t, u).toArray()]
  }
  {
    // The knob outside the left half, ahead of the ear.
    const s = on(L.p, 'enc-side', [-59, 162, -12], [-1, 0, 0])
    kit.at(kit.cyl(9, 3, 32), 'black', s, 0, 0, 0)
    const c = cap(s, 2)
    kit.mesh(kit.knurl(12, 11, 34, 0.05, 0.12), slate(), c)
    rig.encoder('enc-side', c, 'y', -1)
  }
  {
    // Weapon select: a button on top of its own pod, which leans away from the pilot.
    const lean: V3 = [-0.08, 1, -0.42]
    const pod = seat(L.shell, 'pod', [-47, 119, -29], lean, [0, 0, -1])
    kit.at(kit.lathe('pod', [[0, 0], [7.4, 0], [8.6, 1.4], [8.6, 33], [7.6, 34.4], [0, 34.4]], 40), satin(), pod, 0, 0, 0)
    kit.at(kit.rbox(16, 30, 16, 2), satin(), L.shell, -47, 133, -25)
    const tip = pod.localToWorld(new THREE.Vector3(0, 34.4, 0))
    L.p.worldToLocal(tip)
    const s = (controls.weapon = seat(L.p, 'weapon', tip.toArray(), lean, [0, 0, -1]))
    kit.at(kit.cyl(5, 2.4, 28), 'black', s, 0, 0, 0)
    const c = cap(s, 1.6)
    kit.mesh(kit.lathe('weapon', [[0, 4.4], [2.4, 4.4], [2.8, 3.7], [4.6, 3.9], [5, 4.6], [6.6, 4], [7, 3], [6.4, 0], [0, 0]], 36), 'red', c)
    rig.press('weapon', c, 1.6)
  }
  const oval = (h: typeof L, id: string, x: number) => {
    const s = on(h.p, id, ...surface(h, x, 10.15))
    kit.at(kit.lathe('oval-bezel', [[4.9, -1], [7, -1], [6.8, 0.9], [5.2, 1.3]], 36), 'black', s, 0, 0, 0)
    const c = cap(s)
    kit.mesh(kit.lathe('oval', [[0, 2.8], [2.8, 2.5], [4.6, 1.2], [4.9, -0.6], [0, -0.6]], 32), slate(), c)
    rig.press(id, c)
  }
  oval(L, 'rst', -28)
  oval(R, 'ent', 10)
  {
    const s = on(L.p, 'enc-front', [-31, 146, -23], front)
    kit.at(kit.rbox(13, 5, 21, 1.4), 'cavity', s, 0, 0.5, 0)
    const c = cap(s)
    kit.wheel(c, 11.5, 9, 30, slate())
    rig.encoder('enc-front', c, 'x')
  }
  const paddle = (p: THREE.Object3D, id: string, x: number) => {
    // A lever hinged low on the front: it reaches forward and then up, with a dimpled pad for the finger.
    const s = on(p, id, [x, 120, -22], front)
    const c = cap(s)
    const blade = kit.prism('front-trigger', [[0, -5], [6, -7], [14, -4], [20, 6], [23, 20], [22, 38], [18.5, 39], [17.5, 22], [14, 10], [8, 4], [0, 5]], 11, 1.2)
    // Drawn from the side as [forward, up]; the seat has its Y forward and its -Z up.
    kit.mesh(blade, satin(), c).rotation.x = -Math.PI / 2
    for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) kit.at(kit.sphere(0.9, 8), 'cavity', c, -3 + j * 3, 22.9 - i * 0.1, -22 - i * 3.6)
    kit.at(kit.cyl(4, 13, 20), 'black', c, 6.5, 3, 1).rotation.z = Math.PI / 2
    rig.press(id, c, 3)
  }
  paddle(L.p, 'trig-front-l', -18.5)
  paddle(R.p, 'trig-front-r', -0.5)
  for (const [h, id, x, lean] of [[L, 'trig-aft-l', -21, 0.3], [R, 'trig-aft-r', 2.5, 0.3]] as const) {
    // A flat, ribbed lift that stands out under the rubber, one end higher than the other.
    const s = on(h.p, id, [x, 140, 21], [0, 0.5, 1])
    const c = cap(s)
    const bar = new THREE.Group()
    bar.rotation.y = lean
    c.add(bar)
    kit.at(kit.rbox(19, 9, 12, 1.4), 'black', bar, 0, 2.6, 0)
    for (let i = 0; i < 7; i++) kit.at(kit.box(18, 0.9, 0.8), 'panel', bar, 0, 7.3, -4.6 + i * 1.55)
    rig.press(id, c, 2.4)
  }
  const printed = (h: typeof L, text: string, x: number, u: number, size = 3.4) => {
    const [p, n] = surface(h, x, u)
    print(seat(h.p, 'print', p, n, up), text, size, 0, 0, { y: 0.5 })
  }
  printed(L, 'TRIG L', -44, 2.9)
  printed(L, 'GRIP LOCK', -46, 2.35, 3)
  printed(R, 'TRIG R', 22, 2.9)
  printed(L, 'RST', -40, 10.2, 2.8)
  printed(R, 'ENT', 22, 10.2, 2.8)
  kit.at(kit.rbox(6, 8, 10, 1.4), 'black', L.shell, -61.5, 119, 8)

  // The small stick and MB2, low on the front of the right half, on a plate of their own.
  for (const [id, x, y, r] of [['mb1', 20, 147, 8.6], ['mb2', 0.5, 150, 6]] as const) {
    const s = on(R.p, id, [x, y, -25], [0, -0.1, -1])
    kit.at(kit.cyl(r + 2.6, 4, 36), 'black', s, 0, -1.6, 0)
    for (const z of [-r - 1, r + 1]) kit.at(kit.cyl(2.4, 4, 16), 'black', s, 0, -1.5, z)
    const c = cap(s, 2)
    kit.mesh(kit.cyl(3, 4.6, 18), 'black', c)
    if (id === 'mb1') {
      kit.at(kit.knurl(r - 1, 3.4, 8, 0.12, 0.2), 'black', c, 0, 3, 0)
      kit.at(kit.cyl(2.4, 1, 16), 'panel', c, 0, 6.2, 0)
    } else kit.at(kit.lathe('mb2', [[0, 4.2], [3.6, 3.8], [5.4, 2.4], [5.6, 0], [0, 0]], 28), slate(), c, 0, 3.4, 0)
    rig.hat(id, c, id === 'mb1' ? 15 : 13)
    print(seat(R.p, 'print', [x + (id === 'mb1' ? 9 : 8), y + 11.5, -27.4], front, up), id.toUpperCase(), 2.6, 0, 0)
  }

  // The thumb's end: a face set back under a visor that runs over the top and down the front.
  const inboard: V3 = [1, 0, 0]
  const FX = 40.2
  {
    const visor: [number, number][] = []
    const c = 163 + 4
    const ring = (r: number, a: number): [number, number] => [-r * Math.sin(a) * 1.0, c + r * Math.cos(a)]
    const [a0, a1, n] = [-38 * D, 112 * D, 44] // from just aft of the top, forward and down
    for (let i = 0; i <= n; i++) visor.push(ring(28.4, a0 + ((a1 - a0) * i) / n))
    for (let i = n; i >= 0; i--) visor.push(ring(25.6, a0 + ((a1 - a0) * i) / n))
    kit.at(kit.prism('visor', visor, 17, 0.8), satin(), R.shell, FX + 6, 0, 0)
    print(seat(R.p, 'print', [FX + 0.3, 186, 2], inboard, up), 'OTS', 3, 0, 0)
  }
  const crown = (id: string, pos: V3, r: number, turret: number) => {
    const s = on(R.p, id, pos, inboard)
    kit.at(kit.lathe(`turret:${r}`, [[0, 0], [r + 4.4, 0], [r + 4, turret], [r + 1.6, turret + 1.4], [0, turret + 1.4]], 44), 'black', s, 0, 0, 0)
    const c = cap(s, turret + 1.4)
    kit.mesh(kit.cyl(r * 0.5, 5, 24), 'black', c)
    // The cap: a ringed disc with four lugs.
    kit.at(kit.lathe(`crown:${r}`, [[0, 0], [r * 0.86, 0], [r * 0.9, 1.4], [r * 0.86, 3], [r * 0.62, 3.2], [r * 0.56, 2.4], [r * 0.36, 2.4], [r * 0.3, 3.2], [0, 3.2]], 36), 'black', c, 0, 3.4, 0)
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2
      const lug = kit.at(kit.rbox(r * 0.66, 5, r * 0.42, 1), 'panel', c, Math.sin(a) * r * 0.84, 5.4, -Math.cos(a) * r * 0.84)
      lug.rotation.y = -a
    }
    rig.hat(id, c, 14)
  }
  crown('ots', [FX, 171, -9], 9.4, 7)
  crown('brk', [FX, 148.5, -7], 7, 5)
  {
    const s = on(R.p, 'radio', [FX, 168, 13], inboard)
    kit.at(kit.cyl(7.6, 2.4, 32), 'black', s, 0, 0, 0)
    const c = cap(s, 2)
    if (grey) kit.at(kit.lathe('radio', [[0, 6.4], [2, 6], [2.4, 6.6], [5, 6.4], [5.4, 5], [5, 0], [0, 0]], 32), slate(), c, 0, 1, 0)
    else {
      kit.at(kit.rbox(8.6, 7, 13, 1.6), 'black', c, 0, 3, 0)
      for (let i = 0; i < 5; i++) kit.at(kit.box(8, 0.9, 1), 'panel', c, 0, 6.6, -4.4 + i * 2.2)
    }
    rig.hat('radio', c, 14)
    print(seat(R.p, 'print', [FX + 0.3, 178.5, 14.5], inboard, up), 'RADIO', 2.4, 0, 0)
  }
  {
    const s = on(R.p, 'op-exec', [FX, 131, 2], inboard)
    kit.at(kit.lathe('op-bezel', [[4.6, 0], [7.4, 0], [6.8, 3], [4.8, 3.2]], 32), 'black', s, 0, 0, 0)
    const c = cap(s)
    kit.mesh(kit.lathe('op', [[0, 6.6], [2, 6.2], [4.4, 6.4], [4.6, 5.4], [4.4, 0], [0, 0]], 28), slate(), c)
    rig.press('op-exec', c)
    print(seat(R.p, 'print', [FX + 0.3, 131, -10.5], inboard, up), 'OP', 2.6, 0, 0)
    print(seat(R.p, 'print', [FX + 0.3, 127.6, -10.5], inboard, up), 'EXEC', 2.6, 0, 0)
    print(seat(R.p, 'print', [FX + 0.3, 145, 13], inboard, up), 'BRK', 2.6, 0, 0)
    kit.at(kit.rbox(5, 1, 3, 0.4), slate(), seat(R.p, 'lamp', [FX, 138.5, -15], inboard, up), 0, 0, 0)
  }
  {
    // The thumb wheel stands out of the pilot's side on a boss, turned towards the thumb.
    const out: V3 = [0.62, -0.08, 0.78]
    const from: V3 = [24, 132, 12]
    const boss = seat(R.shell, 'boss', from, out, up)
    kit.at(kit.cyl(12.5, 17, 36, 9), satin(), boss, 0, 0, 0)
    const n = Math.hypot(...out)
    const s = on(R.p, 'thumb-wheel', from.map((v, i) => v + (out[i] / n) * 17) as V3, out)
    const c = cap(s)
    kit.mesh(kit.knurl(10, 9, 12, 0.13, 0.12), slate(), c)
    kit.at(kit.lathe('wheel-cap', [[0, 1.8], [6.4, 1.6], [7.2, 0], [0, 0]], 32), slate(), c, 0, 8.9, 0)
    rig.turn('thumb-wheel', c, 140)
  }
  return { handles }
}
