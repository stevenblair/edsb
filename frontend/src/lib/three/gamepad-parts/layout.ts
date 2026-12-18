// The Xbox 360 controller as numbers: the shell's shape and where each control sits.
//
// Frame (millimetres): x to the player's right, y up from the table, +z towards the player, with
// the origin in the middle of the top view: the bumpers' front edge is at z = -52.5, the grip ends
// at +52.5 and the grips' widest point at x = +-77.
//
// The shell is its top-view outline stood up between a top and an underside height, its edges
// rounded. The raised rings round the sticks and the D-pad rise out of the top, the holes the
// controls sit in are cut into it, and the battery pack is added underneath.
//
// Sources: the overall size (154 x 105 x 61.3 mm with the battery pack) from Microsoft's data sheet
// for the wireless controller, as quoted at en.wikipedia.org/wiki/Xbox_360_controller. The outline
// and the control centres from the public-domain top view Xbox360_gamepad.svg on Wikimedia Commons,
// gamepadviewer.com's Xbox 360 skin and SDL's test/testgamecontroller.c, each scaled to 154 mm (they
// agree to about 2 mm across, 4 mm front to back), checked against public-domain photos of the
// black controller on Commons (Xbox360Controllerblack_Upview.jpg, Xbox-360-Controller-Black.jpg)
// and, for the battery pack, UnterseiteXbox.JPG. No source gives heights: those are estimates from
// the same photos, fitted to the 61.3 mm overall height.
import { roundBox, smax, smin, smoothLoop, smoothstep, slopeScale, gridded2, polygon2, type P2, type Sdf, type Sdf2 } from '../sdf'

/** Overall size: across the grips, front edge to the grip ends, the table to the top of the sticks. */
export const SIZE = { width: 154, depth: 105, height: 61.3 } as const

/**
 * The right half of the top-view outline, from the middle of the front edge (between the bumpers)
 * round the front corner, the grip's widest point and its end, to the middle of the chin between
 * the grips. The left half is its mirror image.
 */
const OUTLINE_RIGHT: readonly P2[] = [
  [0, -43.5],
  [13, -45.2],
  [24, -48.5],
  [33, -51.8],
  [43, -52.5],
  [52, -51.8],
  [58, -49.4],
  [61.6, -45.2],
  [63.6, -39.5],
  [65.4, -32],
  [67.2, -24],
  [69.2, -12],
  [72, 2],
  [74.9, 14],
  [76.7, 24],
  [76.9, 31],
  [75.6, 38.5],
  [72.4, 45.5],
  [67.8, 50.6],
  [62.4, 52.5],
  [57, 51.3],
  [52.4, 48],
  [47.6, 43.6],
  [43, 38.6],
  [38.5, 33.6],
  [32, 29],
  [23, 25.8],
  [12, 24.4],
  [0, 24],
]

/** Heights above the table (the battery pack stands on it). */
export const HEIGHT = {
  /** The top over the front half, and how far it falls towards the grip ends (from z = droopFrom to droopTo). */
  top: 42,
  droop: 13,
  droopFrom: -12,
  droopTo: 54,
  /** The underside: in the middle, at the grip ends, and under the shoulders (where the triggers hang). */
  bottom: 8.5,
  gripEnd: 3,
  front: 14.5,
  /**
   * The underside at the front, inside the grips: high, just under the bumpers, so that the battery
   * pack and the triggers hang well clear of it (measured on a front photo, the pack's 36.5 mm width
   * giving the scale: pack face 0 to about 24 mm, bumpers about 25 to 37 mm).
   */
  frontMiddle: 24,
  /** The radius the shell's edges are rounded to. */
  edge: 10,
} as const

/** Where the controls sit (top view, centre of each) and their sizes. */
export const LAYOUT = {
  leftStick: { x: -45.5, z: -27 },
  rightStick: { x: 22, z: 0.5 },
  dpad: { x: -24, z: 0, d: 25 },
  /** The face-button diamond: centre, centre-to-centre spacing from it, button diameter. */
  face: { x: 44.5, z: -26.5, spacing: 11.5, d: 10.5 },
  /** The Guide button (its dome) and the ring of lights round it. */
  guide: { x: 0, z: -25, d: 14.5, ring: 19 },
  back: { x: -16.5, z: -25, w: 8, d: 6.6 },
  start: { x: 16.5, z: -25, w: 8, d: 6.6 },
  /** The groove Back, Guide and Start sit in: half its length between the two end centres, its half width, depth. */
  groove: { z: -25, half: 16.5, r: 5.6, guideR: 10.6, depth: 1.2 },
  /**
   * Thumb stick: the cap (diameter, thickness, how far its top stands above the ring's rim), the hole
   * in the ring, the ball under the cap and how far below the rim its centre (the pivot) is.
   */
  stick: { capD: 20, capH: 5.5, capAbove: 12.5, hole: 11.5, holeDepth: 9, ball: 10.4, ballBelow: 13, shaftD: 9 },
  /** The raised rings ("volcanoes"): height, flat top out to r0, foot at r1. */
  stickRing: { h: 5, r0: 12.6, r1: 18 },
  dpadRing: { h: 3.5, r0: 14.6, r1: 19, hole: 13.1, depth: 2.6 },
  /** Bumper: from the middle out (x) along the front edge, its height and depth. */
  bumper: { x0: 28, x1: 53, h: 11, depth: 8 },
  /** Trigger: centre across the front (x), hinge (y, z), width at the top and how far it hangs. */
  trigger: { x: 37, hingeY: 27, hingeZ: -43, width: 13, reach: 22 },
  /** The slot under each bumper the trigger hangs in, open to the front and below. */
  triggerSlot: { x: 37, y: 9, z: -42, half: [10.5, 18, 15] as const, r: 4 },
} as const

export const FACE: readonly { id: 'a' | 'b' | 'x' | 'y'; dx: number; dz: number; color: number; letter: string }[] = [
  { id: 'y', dx: 0, dz: -1, color: 0xf29a12, letter: 'Y' },
  { id: 'b', dx: 1, dz: 0, color: 0xd8231f, letter: 'B' },
  { id: 'a', dx: 0, dz: 1, color: 0x5aa526, letter: 'A' },
  { id: 'x', dx: -1, dz: 0, color: 0x2a63d9, letter: 'X' },
]

/** The battery pack under the middle: long side front to back, as on the real pad. */
const PACK = { c: [0, 12.5, -5.5] as const, h: [18.25, 12.5, 30.5] as const, r: 3 }

let outlineFn: Sdf2 | null = null

/** Signed distance to the outline in the top view (negative inside). */
export function outlineDist(): Sdf2 {
  if (outlineFn) return outlineFn
  const left = OUTLINE_RIGHT.slice(1, -1)
    .map(([x, z]) => [-x, z] as P2)
    .reverse()
  const loop = smoothLoop([...OUTLINE_RIGHT, ...left], 4)
  return (outlineFn = gridded2(polygon2(loop), [-86, -62], [86, 62], 0.5))
}

const MOUNDS = [
  { ...LAYOUT.leftStick, ...LAYOUT.stickRing },
  { ...LAYOUT.rightStick, ...LAYOUT.stickRing },
  { x: LAYOUT.dpad.x, z: LAYOUT.dpad.z, ...LAYOUT.dpadRing },
]

/** Height of the shell's top at (x, z), before the rounding of its edges and the holes. */
export function topY(x: number, z: number): number {
  const H = HEIGHT
  let y = H.top - H.droop * smoothstep(H.droopFrom, H.droopTo, z) ** 1.4
  for (const m of MOUNDS) y += m.h * smoothstep(m.r1, m.r0, Math.hypot(x - m.x, z - m.z))
  const G = LAYOUT.groove
  const s = Math.min(Math.hypot(Math.max(Math.abs(x) - G.half, 0), z - G.z) - G.r, Math.hypot(x, z - G.z) - G.guideR)
  // Its edge eased over 3 mm: a sharper one is finer than the mesh's cells and comes out jagged.
  return y - G.depth * smoothstep(1.5, -1.5, s)
}

/** Height of the underside at (x, z). */
export function bottomY(x: number, z: number): number {
  const H = HEIGHT
  const grip = smoothstep(30, 56, Math.abs(x)) * smoothstep(-5, 50, z)
  // Towards the front the underside rises, highest in the middle, where the battery pack hangs
  // below it (seen from the front, the pack stands well clear of the shell, with open space
  // between it and the triggers).
  const front = smoothstep(-18, -34, z)
  const middle = smoothstep(56, 48, Math.abs(x))
  const rise = H.front - H.bottom + (H.frontMiddle - H.front) * middle
  return H.bottom + (H.gripEnd - H.bottom) * grip + rise * front
}

let slopeGrids: { top: Sdf2; bottom: Sdf2 } | null = null

/** The slope scales (sdf.ts slopeScale) of the top and underside, sampled once on a grid: they change gently, and working them out at every point made meshing three times slower. */
function slopes() {
  const box = [[-86, -62], [86, 62]] as const
  return (slopeGrids ??= {
    top: gridded2((x, z) => slopeScale(topY, x, z), box[0], box[1], 0.5),
    bottom: gridded2((x, z) => slopeScale(bottomY, x, z), box[0], box[1], 0.5),
  })
}

/** The shell without the holes the controls sit in: for seating parts on it. */
export function bodySdf(): Sdf {
  const out = outlineDist()
  const R = HEIGHT.edge
  const pack = roundBox(PACK.c, PACK.h, PACK.r)
  const { top: kTop, bottom: kBot } = slopes()
  return (x, y, z) => {
    const bot = bottomY(x, z)
    const top = topY(x, z)
    // Edges as round as the shell is thick allows (it is thinner at the front).
    const r = Math.min(R, Math.max(1.5, (top - bot) / 2 - 0.3))
    const a = out(x, z) + r
    // Heights as distances, steep slopes included (sdf.ts slopeScale).
    const b = Math.max((bot - y) * kBot(x, z), (y - top) * kTop(x, z)) + r
    const d = Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0) - r
    return smin(d, pack(x, y, z), 1.5)
  }
}

interface Hole {
  x: number
  z: number
  rx: number
  rz: number
  /** The hole's floor. */
  bottom: number
}

/** The holes and recesses the controls sit in. */
function holes(): Hole[] {
  const L = LAYOUT
  const round = (x: number, z: number, r: number, depth: number): Hole => ({ x, z, rx: r, rz: r, bottom: topY(x, z) - depth })
  const out = [
    round(L.leftStick.x, L.leftStick.z, L.stick.hole, L.stick.holeDepth),
    round(L.rightStick.x, L.rightStick.z, L.stick.hole, L.stick.holeDepth),
    round(L.dpad.x, L.dpad.z, L.dpadRing.hole, L.dpadRing.depth),
    round(L.guide.x, L.guide.z, L.guide.ring / 2 + 0.2, 1.4),
    ...FACE.map((b) => round(L.face.x + b.dx * L.face.spacing, L.face.z + b.dz * L.face.spacing, L.face.d / 2 + 0.6, 3)),
  ]
  for (const b of [L.back, L.start]) out.push({ x: b.x, z: b.z, rx: b.w / 2 + 0.5, rz: b.d / 2 + 0.5, bottom: topY(b.x, b.z) - 1.5 })
  return out
}

/** The shell as a distance field (negative inside). */
export function shellSdf(): Sdf {
  const body = bodySdf()
  const hs = holes()
  const S = LAYOUT.triggerSlot
  const slot = roundBox([S.x, S.y, S.z], S.half, S.r)
  return (x, y, z) => {
    let d = smax(body(x, y, z), -slot(Math.abs(x), y, z), 2)
    for (const h of hs) {
      if (y < h.bottom - 3) continue
      const dx = (x - h.x) / h.rx
      const dz = (z - h.z) / h.rz
      if (dx * dx + dz * dz > 4) continue
      const dc = (Math.hypot(dx, dz) - 1) * Math.min(h.rx, h.rz)
      // Rims and floors rounded over about a millimetre or more: finer creases than the mesh's
      // cells come out jagged.
      d = smax(d, -smax(dc, h.bottom - y, 0.8), 1.6)
    }
    return d
  }
}

/**
 * How much of the black controller's grey trim is at a point of the shell (0 to 1): the band round
 * the lower edge of the grips and of the chin between them.
 */
export function trimAt(x: number, y: number, z: number): number {
  // Not on the battery pack, which is black.
  if (Math.abs(x) < PACK.h[0] + 1.5 && Math.abs(z - PACK.c[2]) < PACK.h[2] + 1.5 && y < PACK.c[1] + PACK.h[1] + 1.5) return 0
  const R = HEIGHT.edge
  const near = smoothstep(-R * 0.95, -R * 0.7, outlineDist()(x, z))
  const h = y - bottomY(x, z)
  return near * smoothstep(1.2, 2.8, h) * smoothstep(12.8, 11.2, h) * smoothstep(-8, 4, z)
}
