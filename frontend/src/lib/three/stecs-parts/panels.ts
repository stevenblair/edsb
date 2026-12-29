// The STECS base and its two add-on panels, the ATEM and the STEM. Sizes are from VKB's dimension
// sheets for the Mini, Mini Plus, and Standard; where each control sits was read off product photos.
//
// Frame: millimetres, x = pilot's right, y = up, z = towards the pilot, with the levers' axle at z = 0
// (the sheets give the distance from it to the plate's aft edge). The base is built for the left hand,
// its mode knob inboard (+x); the right-hand one is the same shell mirrored. The add-on panels are the
// same for both hands.
import * as THREE from 'three'
import { mat } from '../throttle-parts/parts'
import type { StecsSize } from '../../devices/vkb-stecs'
import { cap, print, satin, seat, slate, stripes, white, type StecsKit, type V3 } from './kit'
import type { StecsRig } from './rig'

export interface Build {
  kit: StecsKit
  rig: StecsRig
  controls: Record<string, THREE.Object3D>
}

/** The plate's ends (z) for each size, from the levers' axle. */
export const PLATE: Record<StecsSize, { front: number; aft: number }> = {
  mini: { front: -83.4, aft: 72 },
  'mini-plus': { front: -114, aft: 102 },
  standard: { front: -113, aft: 192 },
  max: { front: -114, aft: 102 },
}
export const PLATE_WIDTH = 146
const PLATE_TOP = 5
/** The base's body: 138 wide, from z -68 to 57, its top 50 above the plate. */
const BODY = { w: 138, front: -68, aft: 57, top: 55 }
/** The levers' axle: the quadrant is an arch of 40 mm about it. */
export const AXLE_Y = 43
const ARCH = 40

function plate({ kit }: Build, parent: THREE.Object3D, size: StecsSize): void {
  const { front, aft } = PLATE[size]
  kit.at(kit.slab(PLATE_WIDTH, 4, aft - front, 9, 1), 'body', parent, 0, 1, (front + aft) / 2)
  for (const x of [-55, 55]) for (const z of [front + 7, aft - 7]) kit.at(kit.cyl(3.6, 0.4, 20), 'steel', parent, x, PLATE_TOP - 0.2, z)
  if (size !== 'mini') {
    // The bracket the front of the plate carries, with its two brass inserts.
    kit.at(kit.rbox(64, 14, 24, 1.5), 'body', parent, 0, 11, BODY.front - 11)
    for (const x of [-22, 22]) kit.at(kit.cyl(2.2, 0.6, 16), 'brass', parent, x, 18, BODY.front - 13)
  }
}

/** Rows of cooling slots on both sides of a shell. */
function vents({ kit }: Build, parent: THREE.Object3D, from: number, to: number, y: number, h: number, half: number): void {
  for (const x of [-half, half]) for (let z = from; z <= to; z += 5.4) kit.at(kit.rbox(1, h, 2.6, 0.4), mat('cavity', { color: 0x020203, roughness: 1 }), parent, x, y, z)
}

export function buildBase(b: Build, parent: THREE.Object3D, size: StecsSize, hand: 'left' | 'right'): void {
  const { kit, rig, controls } = b
  plate(b, parent, size)
  const g = new THREE.Group()
  g.name = 'base'
  const mirrored = hand === 'right'
  const side = mirrored ? -1 : 1
  g.scale.x = side
  parent.add(g)

  const h = BODY.top - PLATE_TOP
  const y = PLATE_TOP + h / 2
  const notch = -44
  // The shell: full height behind the friction knobs, with a step for them at the front.
  kit.at(kit.rbox(BODY.w, h, BODY.aft - notch, 1.6), 'body', g, 0, y, (BODY.aft + notch) / 2)
  kit.at(kit.rbox(38, h, notch - BODY.front + 4, 1.6), 'body', g, 50, y, (BODY.front + notch) / 2 + 2)
  kit.at(kit.rbox(8, h, notch - BODY.front + 4, 1.6), 'body', g, -65, y, (BODY.front + notch) / 2 + 2)
  kit.at(kit.rbox(96, h - 13, notch - BODY.front + 4, 1.2), 'panel', g, -16, y - 6.5, (BODY.front + notch) / 2 + 2)
  for (const [x, z] of [[-37, -58], [-11, -55], [14, -58]]) kit.at(kit.knurl(5.4, 9, 30, 0.05), 'steel', g, x, BODY.top - 12, z)
  vents(b, g, -56, 46, PLATE_TOP + 19, 20, BODY.w / 2)

  // The quadrant: an arch about the axle, cut by the four slots the levers' legs run in. Between them,
  // two printed scales and, in the middle, a tread with a groove down it.
  const drum = (x0: number, x1: number, r: number, kind: 'body' | 'panel' | 'cavity' | 'black') => {
    const w = x1 - x0
    const m = kit.at(kit.lathe(`drum:${w}:${r}`, [[0, 0], [r - 0.8, 0], [r, 0.8], [r, w - 0.8], [r - 0.8, w], [0, w]], 96), kind, g, x1, AXLE_Y, 0)
    m.rotation.z = Math.PI / 2
  }
  drum(-52, 33, ARCH - 6, 'cavity')
  drum(-38, -25, ARCH + 1.4, 'panel')
  drum(-16.5, -10.4, ARCH + 0.2, 'black')
  drum(-8.6, -2.5, ARCH + 0.2, 'black')
  drum(8, 20, ARCH + 1.4, 'panel')
  // Outside the slots, two smooth cheeks that round off towards the sides.
  const cheek = kit.lathe('cheek', [[0, 0], [ARCH - 1.2, 0], [ARCH - 0.4, 0.6], [ARCH - 0.8, 2], [ARCH - 2.4, 4], [ARCH - 5.4, 6], [ARCH - 10, 7.6], [0, 8.4]], 96)
  kit.at(cheek, satin(), g, 30.6, AXLE_Y, 0).rotation.z = -Math.PI / 2
  kit.at(cheek, satin(), g, -49.6, AXLE_Y, 0).rotation.z = Math.PI / 2
  for (let i = 0; i < 40; i++) {
    // The tread's cleats.
    const a = (-80 + i * 4.1) * (Math.PI / 180)
    for (const x of [-13.4, -5.6]) kit.at(kit.box(4.4, 0.5, 2.6), 'panel', seat(g, 'cleat', [x, AXLE_Y + (ARCH + 0.2) * Math.cos(a), (ARCH + 0.2) * Math.sin(a)], [0, Math.cos(a), Math.sin(a)]), 0, 0, 0)
  }
  for (const x of [-31.5, 14])
    for (let i = 0; i <= 20; i++) {
      // From 0 at the pilot's end to 100 at the front; a longer mark every 25.
      const a = (52 - i * 5.2) * (Math.PI / 180)
      const long = i % 5 === 0
      const at: V3 = [x, AXLE_Y + (ARCH + 1.5) * Math.cos(a), (ARCH + 1.5) * Math.sin(a)]
      const s = seat(g, 'mark', at, [0, Math.cos(a), Math.sin(a)])
      kit.at(kit.box(long ? 10 : 6, 0.3, 0.6), 'cream', s, 0, 0, 0)
      if (long && i < 20) print(s, String(i * 5), 3.4, 0, -2.6, { mirrored, y: 0.4 })
    }

  // Inboard of the arch: the lights, SYS, the mode knob, and START.
  kit.at(kit.rbox(28, 2, 92, 1), 'panel', g, 51, BODY.top + 0.4, -2)
  for (const [z, d] of [[52, 3], [47, 5], [41, 9]] as const) kit.at(kit.rbox(d + 1, 1, 3.4, 0.4), 'alu', g, 50, BODY.top + 1.5, z)
  const top = BODY.top + 1.4
  {
    const s = seat(g, 'sys', [50, top, 26])
    kit.at(kit.lathe('sys-bezel', [[5.2, 0], [9.6, 0], [8.6, 3], [5.6, 3.4], [5.2, 2.4]], 36), 'black', s, 0, 0, 0)
    const c = cap(s)
    kit.mesh(kit.cyl(4.9, 3, 28), white(), c)
    rig.press('sys', c)
    controls.sys = s
  }
  {
    const s = seat(g, 'mode', [50, top, 4])
    kit.at(kit.cyl(11.5, 2.4, 40), 'black', s, 0, 0, 0)
    const c = cap(s, 2.4)
    kit.mesh(kit.cyl(9.6, 3, 40, 9), white(), c)
    kit.at(kit.rbox(11.4, 12, 18.6, 2.4, 3), white(), c, 0, 7, 0)
    for (let i = 0; i < 5; i++) {
      const a = (i - 2) * 32 * (Math.PI / 180) * side
      kit.at(kit.box(0.8, 0.3, 2), 'cream', s, 13.2 * Math.sin(a), 0.2, -13.2 * Math.cos(a)).rotation.y = -a
    }
    rig.positions('mode', c, 32, side)
    controls.mode = s
  }
  {
    const s = seat(g, 'start', [50, top, -20])
    kit.at(kit.lathe('start-bezel', [[5.4, 0], [8.6, 0], [8, 2.4], [5.4, 2.6]], 36), 'black', s, 0, 0, 0)
    const c = cap(s)
    kit.mesh(kit.cyl(5.1, 5.4, 28, 4.7), 'red', c)
    rig.press('start', c, 1.6)
    controls.start = s
  }
  print(g, 'START', 3.6, 50, -32, { mirrored, y: top + 0.2 })

  // The calibration legend over the slots on the inboard side.
  const legend = seat(g, 'legend', [BODY.w / 2 + 0.3, 0, 0], [1, 0, 0], [0, 1, 0])
  for (const [text, x, y0] of [
    ['CHANGE', -40, 49], ['DNT PROFILE', -38, 45.4], ['1-CALIBRATION', -6, 50.6], ['3-GRIP AUTOCONFIG', -5, 47], ['5-DEFAULT & AUTOCONFIG', -4, 43.4], ['PRESS 3 SEC', -6, 38.6], ['END', 37, 49], ['CALIBRATION', 42, 45.4],
  ] as const) print(legend, text, 2.7, x, -y0, { mirrored })
  for (const [x, z, w, d] of [[-24, -44.5, 0.5, 13], [24, -44.5, 0.5, 13], [-19, -38, 10, 0.5], [18, -38, 12, 0.5], [-27.5, -47.5, 0.5, 7], [27.5, -47.5, 0.5, 7]]) kit.at(kit.box(w, 0.2, d), 'cream', legend, x, 0, z)

  // The side facing the pilot, on the sizes where nothing covers it: the name, a cover, and three plugs.
  if (size === 'mini') {
    const back = seat(g, 'aft-face', [0, 31, BODY.aft + 0.2], [0, 0, 1], [0, 1, 0])
    print(back, 'STECS', 11, -2, 0, { mirrored })
    print(back, 'SINGLE / TWIN', 4, 27, -2.4, { mirrored })
    print(back, 'ENGINE CONTROL SYSTEM', 4, 37, 2.6, { mirrored })
    for (const x of [-54, 39, 54]) kit.at(kit.cyl(4.8, 1, 28, 4.4), 'black', back, x, 0, 20)
    kit.at(kit.rbox(37, 1.4, 7, 0.6), 'body', back, 2, 0, 21)
  }
  {
    // Moulded into the outboard side.
    const out = seat(g, 'outer-face', [-BODY.w / 2 - 0.2, 45, 0], [-1, 0, 0], [0, 1, 0])
    print(out, 'STECS', 9, -34, 0, { mirrored, color: '#3f4347' })
    print(out, 'SINGLE / TWIN', 3.6, 0, -2.4, { mirrored, color: '#3f4347' })
    print(out, 'ENGINE CONTROL SYSTEM', 3.6, 9, 2.4, { mirrored, color: '#3f4347' })
  }
  // The front: the friction knobs' legend, and the sockets.
  {
    const fore = seat(g, 'fore-face', [0, 0, BODY.front - 0.2], [0, 0, -1], [0, 1, 0])
    for (const [text, x] of [['INCR  DECR', 37], ['FRICTION', 12], ['INCR  DECR', -14]] as const) print(fore, text, 2.8, x, -36, { mirrored })
    kit.at(kit.rbox(9, 1, 8, 1), 'cavity', fore, -52, 0, -14)
    kit.at(kit.rbox(6, 1.4, 5, 0.6), white(), fore, -52, 0, -14)
    print(fore, 'USB', 2.8, -52, -21, { mirrored })
    kit.at(kit.rbox(9, 1, 3.6, 1), 'cavity', fore, 2, 0, -14)
    print(fore, 'BUS', 2.8, 2, -19, { mirrored })
  }
}

/** The ATEM: a sloping panel on the pilot's side of the base. */
export function buildAtem(b: Build, parent: THREE.Object3D): void {
  const { kit, rig, controls } = b
  const aft = BODY.aft + 38
  kit.mesh(kit.prism('atem', [[BODY.aft - 1, PLATE_TOP], [BODY.aft - 1, 55], [BODY.aft + 5, 55], [aft, 33], [aft, PLATE_TOP]], BODY.w), 'body', parent)
  const slope: V3 = [0, 33, 22]
  /** A seat on the slope, `d` mm down it. */
  const on = (name: string, x: number, d: number) => {
    const k = d / Math.hypot(33, 22)
    return seat(parent, name, [x, 55 - 22 * k + 0.2, BODY.aft + 5 + 33 * k], slope)
  }
  for (const [id, x, text] of [['atem-armed', -55, 'ARMED'], ['atem-safe', 56, 'SAFE']] as const) {
    const s = on(id, x, 19)
    kit.at(kit.rbox(23, 6, 31, 1.4), 'body', s, 0, 1, 0)
    kit.at(kit.cyl(6, 2, 24), 'red', s, 0, 4, 0)
    const lid = cap(s, 6)
    lid.position.z = -14
    kit.at(kit.rbox(22, 2.6, 28, 1), 'black', lid, 0, 0.6, 14.5)
    stripes(lid, text, 17, 21, 2.05, 14.5)
    rig.lid(id, lid)
    controls[id] = s
  }
  for (let n = 1; n <= 4; n++) {
    const s = on(`atem-${n}`, n % 2 ? -28 : -8.5, n <= 2 ? 11 : 27)
    kit.at(kit.rbox(16.5, 2, 14.5, 0.8), 'black', s, 0, 0, 0)
    const c = cap(s)
    kit.at(kit.rbox(11.5, 6, 9.8, 1.2), slate(), c, 0, 3, 0)
    print(c, String(n), 5, 0, 0, { y: 6.1 })
    rig.press(`atem-${n}`, c)
    controls[`atem-${n}`] = s
  }
  {
    // The ring turns; the cap inside it tilts and pushes.
    const s = on('atem-dial', 21, 17)
    kit.at(kit.cyl(17.5, 2, 48), 'black', s, 0, 0, 0)
    const ring = cap(s, 2)
    kit.mesh(kit.knurl(13.8, 9, 44, 0.05, 0.12), slate(), ring)
    rig.encoder('atem-dial', ring, 'y')
    controls['atem-dial'] = s
    const t = on('atem-cap', 21, 17)
    const c = cap(t, 4)
    kit.mesh(kit.cyl(8.4, 8.4, 32, 7.8), white(), c)
    print(c, 'PUSH', 4, 0, 0, { y: 8.5, color: '#202428' })
    rig.hat('atem-cap', c, 7)
    controls['atem-cap'] = t
  }
  const face = seat(parent, 'atem-face', [0, 20, aft + 0.3], [0, 0, 1], [0, 1, 0])
  // Moulded into the plastic, not printed: dark on dark.
  print(face, 'ATEM', 12, -27, 0, { color: '#4d5257' })
  print(face, 'AUXILIARY THROTTLE', 4.2, 12, -2.6, { color: '#4d5257' })
  print(face, 'EXTENSION MODULE', 4.2, 9.5, 2.8, { color: '#4d5257' })
  kit.at(kit.rbox(34, 1.4, 6, 0.6), 'panel', face, 2, 0, 12)
}

const STEM = { depth: 120, w: 138 }

/** The STEM's face, on a frame at the middle of its forward edge: +Y out of it, z towards its near edge. */
function stemFace({ kit, rig, controls }: Build, f: THREE.Object3D): void {
  for (const [x, w] of [[-24, 37], [19, 46]] as const) {
    kit.at(kit.rbox(w, 1.2, 104, 0.5), 'cream', f, x, -0.2, 58)
    kit.at(kit.rbox(w - 1.6, 1.4, 102.4, 0.5), 'panel', f, x, -0.1, 58)
  }
  const y = 0.6
  const at = (id: string, x: number, z: number) => (controls[id] = seat(f, id, [x, y, z]))
  {
    const s = at('stem-tgl', -54, 22)
    kit.at(kit.cyl(5.4, 2, 6), 'brass', s, 0, 0, 0)
    const c = cap(s, 1)
    kit.mesh(kit.cyl(1.7, 9, 14), 'chrome', c)
    kit.at(kit.knurl(2.7, 12, 18, 0.06), 'brass', c, 0, 8, 0)
    rig.hat('stem-tgl', c, 18)
    print(f, 'TGL UP', 3.4, -54, 11, { y })
    print(f, 'TGL DN', 3.4, -54, 33, { y })
  }
  {
    const s = at('stem-lever', -56, 72)
    kit.at(kit.rbox(17, 4, 40, 1), 'black', s, 0, 0, 5)
    const c = cap(s, 0)
    kit.at(kit.rbox(5, 12, 7, 1.4), white(), c, 0, 7, 0)
    kit.at(kit.rbox(13, 13, 5.4, 1.6), white(), c, 0, 16, 0)
    rig.hat('stem-lever', c, 16)
    print(s, 'UP', 3.4, 0, 16, { y: 2.2 })
    print(s, 'DN', 3.4, 0, 22, { y: 2.2 })
  }
  for (const [n, z] of [[1, 34], [2, 82]] as const) {
    const s = at(`stem-en${n}`, -24, z)
    kit.at(kit.cyl(11, 1.2, 36), 'black', s, 0, 0, 0)
    const c = cap(s, 1)
    kit.mesh(kit.cyl(8.6, 3, 32), white(), c)
    kit.at(kit.knurl(7.4, 13, 22, 0.07, 0.1, 6.6), white(), c, 0, 3, 0)
    rig.encoder(`stem-en${n}`, c, 'y')
    print(f, `EN${n}`, 3.6, -24, z - 17, { y })
  }
  for (const [n, x] of [[1, 8], [2, 30]] as const) {
    const s = at(`stem-sw${n}`, x, 32)
    kit.at(kit.rbox(15, 3, 27, 1), white(), s, 0, 0.5, 0)
    const c = cap(s, 1)
    // A rocker: its two ends stand up, the middle is the push.
    kit.at(kit.rbox(12, 7, 9, 1.4), white(), c, 0, 3.4, -7.5)
    kit.at(kit.rbox(12, 7, 9, 1.4), white(), c, 0, 3.4, 7.5)
    kit.at(kit.rbox(11, 4, 8, 0.8), slate(), c, 0, 2.6, 0)
    rig.hat(`stem-sw${n}`, c, 11)
    print(f, `SW${n}`, 3.4, x, 12, { y })
    const a = at(`stem-a${n}`, x, 63)
    const k = cap(a)
    kit.at(kit.rbox(18, 2, 12, 1), 'cavity', a, 0, -0.4, 0)
    kit.at(kit.rbox(15.4, 4, 9.5, 1), mat('capGrey', { color: 0x2c3033 }), k, 0, 1.4, 0)
    print(k, `A${n}`, 4, 0, 0, { y: 3.5 })
    rig.press(`stem-a${n}`, k)
  }
  {
    const s = at('stem-c1', 14, 88)
    kit.at(kit.slab(20, 1.4, 20, 5, 0.5), 'black', s, 0, 0, 0)
    kit.at(kit.rbox(16, 2.4, 11, 1), 'black', s, 18, 0.4, 0)
    const c = cap(s)
    kit.mesh(kit.cyl(6.8, 4.2, 32, 6.4), 'red', c)
    rig.press('stem-c1', c, 1.6)
    print(s, 'C1', 3.6, 18, 0, { y: 1.9 })
  }
  for (let n = 1; n <= 5; n++) {
    const s = at(`stem-b${n}`, 55, 18 + (n - 1) * 20)
    kit.at(kit.rbox(21, 2, 17, 0.8), 'cavity', s, 0, -0.6, 0)
    const c = cap(s)
    kit.at(kit.rbox(18.5, 5, 14.4, 1.2), 'black', c, 0, 1.4, 0)
    print(c, `B${n}`, 4.4, 0, 0, { y: 4 })
    rig.press(`stem-b${n}`, c)
  }
}

/** The STEM flat on the pilot's side of the base (Standard). */
export function buildStemFlat(b: Build, parent: THREE.Object3D): void {
  const { kit } = b
  const z = BODY.aft
  kit.mesh(kit.prism('stem', [[z + 0.6, PLATE_TOP], [z + 0.6, 52], [z + STEM.depth, 39], [z + STEM.depth, PLATE_TOP]], STEM.w), 'body', parent)
  vents(b, parent, z + 12, z + 104, PLATE_TOP + 16, 18, STEM.w / 2)
  const f = seat(parent, 'stem-face', [0, 52, z + 0.6], [0, STEM.depth, 13])
  stemFace(b, f)
  const face = seat(parent, 'stem-aft', [0, 24, z + STEM.depth + 0.3], [0, 0, 1], [0, 1, 0])
  print(face, 'STEM', 10, -30, 0)
  print(face, 'STANDARD THROTTLE', 3.6, 4, -2.4)
  print(face, 'EXTENSION MODULE', 3.6, 2.4, 2.4)
  print(face, 'STECS', 9, 42, 0)
  kit.at(kit.rbox(9, 1, 4, 1), 'cavity', face, 0, 0, 14)
  print(face, 'BUS', 2.6, 0, 9.6)
}

/** The STEM on its arm ahead of the base, tilted up to face the pilot (Max). */
export function buildStemRaised(b: Build, parent: THREE.Object3D): void {
  const { kit } = b
  const foot = PLATE.max.front
  // The arm: a flat foot ahead of the plate, two ribs along it, and two struts up to the panel.
  kit.at(kit.rbox(120, 4, 26, 1.6), 'body', parent, 0, 3, foot - 78)
  for (const x of [-27, 27]) {
    kit.at(kit.rbox(11, 20, 96, 1.5), 'body', parent, x, 14, foot - 40)
    // A strut on a broad foot, up to the panel's back.
    kit.at(kit.prism(`strut:${x}`, [[foot - 94, 4], [foot - 40, 4], [foot - 46, 24], [foot - 56, 32], [foot - 72, 66], [foot - 86, 66], [foot - 76, 26], [foot - 90, 18]], 10, 1.2), 'body', parent, x, 0, 0)
    for (const z of [foot - 6, foot - 14]) kit.at(kit.cyl(2, 0.6, 16), 'steel', parent, x + Math.sign(x) * 5.6, 14, z).rotation.z = Math.PI / 2
  }
  for (const z of [foot - 30, foot - 58, foot - 86]) kit.at(kit.rbox(46, 14, 3, 0.6), 'body', parent, 0, 12, z)
  kit.at(kit.rbox(44, 3, 80, 1), 'body', parent, 0, 9, foot - 42)
  // Its near edge low, its far edge high, leaning back 25 degrees from upright.
  const tilt = (25 * Math.PI) / 180
  const near = new THREE.Vector3(0, 46, foot - 44)
  const upwards = new THREE.Vector3(0, Math.cos(tilt), -Math.sin(tilt))
  const top = near.clone().addScaledVector(upwards, STEM.depth)
  const f = seat(parent, 'stem-face', [top.x, top.y, top.z], [0, Math.sin(tilt), Math.cos(tilt)], [upwards.x, upwards.y, upwards.z])
  kit.at(kit.rbox(STEM.w, 38, STEM.depth + 2, 2), 'body', f, 0, -19.6, STEM.depth / 2)
  for (const x of [-STEM.w / 2, STEM.w / 2]) for (let z = 14; z <= 104; z += 5.4) kit.at(kit.rbox(1, 20, 2.6, 0.4), 'cavity', f, x, -21, z)
  stemFace(b, f)
}
