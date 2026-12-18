// Valve's Steam Controller (2026) as numbers: the shell's shape and where each control sits.
//
// Frame (millimetres) as for the Xbox pad (../gamepad-parts/layout.ts): x to the player's right, y
// up from the table, +z towards the player, the origin in the middle of the top view. The shell is
// its top-view outline stood up between a top and an underside height, its edges rounded. The
// rings round the sticks rise out of the top; the "deck" the trackpads lie in (from between the
// sticks back to the grips) is a step lower; the holes the controls sit in and the trackpads'
// shallow wells are cut into it.
//
// Sources: Valve's published size (159 x 111 x 57 mm; trackpads 34.5 mm square), as listed at
// ifixit.com/Device/Steam_Controller_(2nd_Generation). The outline and every position were traced
// from Valve's labelled top and underside line drawings (on that page:
// guide-images.cdn.ifixit.com/igi/rbENxHFB3mRtkLNW.full), scaled to 159 mm across; the drawing is
// 115.5 mm front to back at that scale, so its depths are scaled by 0.96 to Valve's 111 mm. Checked
// against Valve's top render of the black controller (steamdeckhq.com) and review photos of its
// underside (pcgamesn.com). No source gives heights: those are estimates from the photos, fitted to
// the 57 mm overall height.
import { roundBox, smax, smin, smoothLoop, smoothstep, slopeScale, gridded2, polygon2, type P2, type Sdf, type Sdf2 } from '../sdf'

/** Overall size: across the grips, front edge to the grip ends, the table to the top of the sticks. */
export const SIZE = { width: 159, depth: 111, height: 57 } as const

/**
 * The right half of the top-view outline (traced from the drawing), from the middle of the front
 * edge round the corner, the side and the grip's end, to the middle of the flat arch between the
 * grips.
 */
const OUTLINE_RIGHT: readonly P2[] = [
  [0, -55],
  [30, -55],
  [40, -55.2],
  [46, -55.2],
  [49, -54.9],
  [52, -54],
  [55, -52.7],
  [58, -49.4],
  [61, -46.6],
  [64, -42.1],
  [67, -34.3],
  [70, -24.3],
  [73, -14.4],
  [76, -2.7],
  [78.1, 10],
  [79.3, 20],
  [79.5, 27.5],
  [78.8, 35],
  [77.9, 40],
  [76.1, 45],
  [73.6, 49],
  [70, 52.3],
  [66, 54.4],
  [62, 55.3],
  [58, 55.5],
  [55, 55.1],
  [53, 54.2],
  [51, 52.5],
  [49, 49.2],
  [47, 43],
  [45, 38],
  [42, 33.6],
  [38, 31.5],
  [30, 30.8],
  [0, 30.8],
]

/** Heights above the table. */
export const HEIGHT = {
  /** The top over the front half, and how far it falls towards the grip ends (from z = droopFrom to droopTo). */
  top: 40,
  droop: 12,
  droopFrom: -10,
  droopTo: 56,
  /** The underside in the middle, and at the grip ends. */
  bottom: 10,
  gripEnd: 0.5,
  /** The radius the shell's edges are rounded to. */
  edge: 9,
} as const

/** The deck the trackpads lie in: its outline in the top view (from the drawing) and how far below the top it is. */
export const DECK = { x: 57.3, front: -21.4, back: 52, corner: 15, drop: 2.2, soft: 5 } as const

/** Where the controls sit (top view, centre of each) and their sizes. */
export const LAYOUT = {
  leftStick: { x: -23.4, z: -24.6 },
  rightStick: { x: 23.4, z: -24.6 },
  /**
   * Thumb stick: the cap (diameter, thickness, how far its top stands above the collar's rim), the
   * hole in the collar, the ball under the cap and how far below the rim its centre (the pivot) is.
   */
  stick: { capD: 14.5, capH: 4.5, capAbove: 12, hole: 8.2, holeDepth: 7, ball: 7.4, ballBelow: 10, shaftD: 6.4 },
  /** The collar round each stick: height, flat top out to r0, foot at r1 (20.5 mm across). */
  stickRing: { h: 5, r0: 10.25, r1: 12.2 },
  /** D-pad: the cross across, its arms' width. */
  dpad: { x: -49.3, z: -35.7, d: 23, arm: 7.7 },
  /** The face buttons: the diamond's centre, the offsets of X/B across and Y/A front to back, their diameter. */
  face: { x: 49.6, z: -35.4, dx: 9.25, dz: 7.75, d: 9.2 },
  /** The Steam button (not seen by the game) and the status light in front of it. */
  steam: { x: 0, z: -35.5, d: 10.4 },
  led: { x: 0, z: -46.1, d: 1.4 },
  /** View and Menu: pills. */
  view: { x: -28.6, z: -46.1, w: 10.4, d: 4.2 },
  menu: { x: 28.6, z: -46.1, w: 10.4, d: 4.2 },
  /** The trackpads: centre (mirrored left), size, corner radius, tilt (their inner edge further back). */
  pad: { x: 30.7, z: 5.2, size: 33.5, r: 5, tilt: 8 },
  /** The Quick Access ("...") pill between the trackpads. */
  quick: { x: 0, z: 4.7, w: 13, d: 5.2 },
  /** Bumper: along the front edge from x0 to x1, its height and depth. */
  bumper: { x0: 37, x1: 61, h: 7, depth: 7.5 },
  /** Trigger: centre across the front (x), hinge (y, z), width and how far it hangs below the hinge. */
  trigger: { x: 49, hingeY: 28, hingeZ: -46, width: 24, reach: 18 },
  /** The rear grip buttons (R4, R5; mirrored L4, L5): centre in the top view and size. */
  rear: [
    { id: '4', x: 42.5, z: 4.4, w: 12, d: 18 },
    { id: '5', x: 49.7, z: 26.8, w: 9.6, d: 16.5 },
  ],
} as const

/** The face buttons: black, their letters light grey (the game's FaceUp/FaceRight/FaceDown/FaceLeft). */
export const FACE: readonly { id: 'a' | 'b' | 'x' | 'y'; dx: number; dz: number; letter: string }[] = [
  { id: 'y', dx: 0, dz: -1, letter: 'Y' },
  { id: 'b', dx: 1, dz: 0, letter: 'B' },
  { id: 'a', dx: 0, dz: 1, letter: 'A' },
  { id: 'x', dx: -1, dz: 0, letter: 'X' },
]

let outlineFn: Sdf2 | null = null

/** Signed distance to the outline in the top view (negative inside). */
export function outlineDist(): Sdf2 {
  if (outlineFn) return outlineFn
  const left = OUTLINE_RIGHT.slice(1, -1)
    .map(([x, z]) => [-x, z] as P2)
    .reverse()
  const loop = smoothLoop([...OUTLINE_RIGHT, ...left], 4)
  return (outlineFn = gridded2(polygon2(loop), [-88, -64], [88, 64], 0.5))
}

/** Distance to a rounded rectangle (half sizes hx, hz, corner radius r), negative inside. */
export function roundRect2(px: number, pz: number, hx: number, hz: number, r: number): number {
  const qx = Math.abs(px) - hx + r
  const qz = Math.abs(pz) - hz + r
  return Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0) - r
}

/** Distance to the deck's outline in the top view (negative inside). */
export function deckDist(x: number, z: number): number {
  const D = DECK
  return roundRect2(x, z - (D.front + D.back) / 2, D.x, (D.back - D.front) / 2, D.corner)
}

/** Distance to the D-pad's cross in the top view, grown by `grow` (negative inside). */
export function crossDist(x: number, z: number, grow = 0): number {
  const P = LAYOUT.dpad
  const dx = x - P.x
  const dz = z - P.z
  const r = 1.6 + grow
  const a = roundRect2(dx, dz, P.d / 2 + grow, P.arm / 2 + grow, r)
  const b = roundRect2(dx, dz, P.arm / 2 + grow, P.d / 2 + grow, r)
  return Math.min(a, b)
}

const MOUNDS = [
  { ...LAYOUT.leftStick, ...LAYOUT.stickRing },
  { ...LAYOUT.rightStick, ...LAYOUT.stickRing },
]

/** Height of the shell's top at (x, z) without the collars: the top, falling to the grips, and the deck's step. */
export function deckTopY(x: number, z: number): number {
  const H = HEIGHT
  const y = H.top - H.droop * smoothstep(H.droopFrom, H.droopTo, z) ** 1.4
  return y - DECK.drop * smoothstep(DECK.soft / 2, -DECK.soft / 2, deckDist(x, z))
}

/**
 * Height of the shell's top at (x, z), the collars included (a flat top at top + h out to r0,
 * falling to the shell round it by r1), before the rounding of its edges and the holes: for
 * seating parts and setting the holes' depths.
 */
export function topY(x: number, z: number): number {
  let y = deckTopY(x, z)
  for (const m of MOUNDS) {
    const r = Math.hypot(x - m.x, z - m.z)
    if (r < m.r1) y += (HEIGHT.top + m.h - y) * smoothstep(m.r1, m.r0, r)
  }
  return y
}

/**
 * The collars as solids: upright cylinders (r0 across, their top at top + h) with rounded top
 * edges, to be blended into the shell. Shaped as a height field their walls were so steep and their
 * creases so sharp that the mesh came out jagged round them.
 */
function collarSdf(): Sdf {
  const H = HEIGHT
  return (x, y, z) => {
    let d = Infinity
    for (const m of MOUNDS) {
      const yTop = H.top + m.h
      const yBot = H.top - 8
      const rr = 1.6
      const qx = Math.hypot(x - m.x, z - m.z) - (m.r0 - rr)
      const qy = Math.abs(y - (yTop + yBot) / 2) - ((yTop - yBot) / 2 - rr)
      d = Math.min(d, Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - rr)
    }
    return d
  }
}

/** Height of the underside at (x, z). */
export function bottomY(x: number, z: number): number {
  const H = HEIGHT
  const grip = smoothstep(30, 58, Math.abs(x)) * smoothstep(5, 54, z)
  return H.bottom + (H.gripEnd - H.bottom) * grip + 3 * smoothstep(-30, -50, z)
}

let slopeGrids: { top: Sdf2; bottom: Sdf2; withCollars: Sdf2 } | null = null

/** The slope scales (sdf.ts slopeScale) of the top and underside, sampled once on a grid: they change gently, and working them out at every point made meshing three times slower. */
function slopes() {
  const box = [[-88, -64], [88, 64]] as const
  return (slopeGrids ??= {
    top: gridded2((x, z) => slopeScale(deckTopY, x, z), box[0], box[1], 0.5),
    bottom: gridded2((x, z) => slopeScale(bottomY, x, z), box[0], box[1], 0.5),
    withCollars: gridded2((x, z) => slopeScale(topY, x, z), box[0], box[1], 0.5),
  })
}

/** The shell without the holes: for seating parts on it. */
export function bodySdf(): Sdf {
  const out = outlineDist()
  const R = HEIGHT.edge
  const collars = collarSdf()
  const { top: kTop, bottom: kBot } = slopes()
  return (x, y, z) => {
    const bot = bottomY(x, z)
    const top = deckTopY(x, z)
    const r = Math.min(R, Math.max(1.5, (top - bot) / 2 - 0.3))
    const a = out(x, z) + r
    // Heights as distances, slopes included: sdf.ts slopeScale.
    const b = Math.max((bot - y) * kBot(x, z), (y - top) * kTop(x, z)) + r
    const d = Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0) - r
    // The collars, their feet filleted into the top.
    return smin(d, collars(x, y, z), 2.5)
  }
}

interface Hole {
  /** Distance to the hole's outline in the top view (negative inside). */
  d2: (x: number, z: number) => number
  /** How deep its floor is below the shell's top there (the floor follows the slope of the top). */
  depth: number
  /** Its centre and rough reach, to skip it far away. */
  x: number
  z: number
  reach: number
}

/** A trackpad's outline in the top view (side -1 left, 1 right), grown by `grow` (negative inside). */
export function padDist(side: -1 | 1, x: number, z: number, grow = 0): number {
  const P = LAYOUT.pad
  // The inner edge further back: the right pad turns clockwise seen from above (negative about +y).
  const a = side * P.tilt * (Math.PI / 180)
  const c = Math.cos(a)
  const s = Math.sin(a)
  const dx = x - side * P.x
  const dz = z - P.z
  return roundRect2(dx * c - dz * s, dx * s + dz * c, P.size / 2 + grow, P.size / 2 + grow, P.r + grow)
}

/** The holes and wells the controls sit in. */
function holes(): Hole[] {
  const L = LAYOUT
  const round = (x: number, z: number, r: number, depth: number): Hole => ({
    d2: (px, pz) => Math.hypot(px - x, pz - z) - r,
    depth,
    x,
    z,
    reach: r + 3,
  })
  const pill = (x: number, z: number, w: number, d: number, depth: number): Hole => ({
    d2: (px, pz) => roundRect2(px - x, pz - z, w / 2 + 0.5, d / 2 + 0.5, d / 2 + 0.5),
    depth,
    x,
    z,
    reach: w / 2 + 3,
  })
  const out: Hole[] = [
    round(L.leftStick.x, L.leftStick.z, L.stick.hole, L.stick.holeDepth),
    round(L.rightStick.x, L.rightStick.z, L.stick.hole, L.stick.holeDepth),
    // The D-pad sits in a cross-shaped well a little larger than its cross.
    { d2: (x, z) => crossDist(x, z, 0.9), depth: 2.6, x: L.dpad.x, z: L.dpad.z, reach: L.dpad.d / 2 + 3 },
    ...FACE.map((b) => round(L.face.x + b.dx * L.face.dx, L.face.z + b.dz * L.face.dz, L.face.d / 2 + 0.6, 3)),
    round(L.steam.x, L.steam.z, L.steam.d / 2 + 0.6, 2.2),
    round(L.led.x, L.led.z, L.led.d / 2, 0.4),
    pill(L.view.x, L.view.z, L.view.w, L.view.d, 1.8),
    pill(L.menu.x, L.menu.z, L.menu.w, L.menu.d, 1.8),
    pill(L.quick.x, L.quick.z, L.quick.w, L.quick.d, 1.8),
  ]
  // The trackpads' shallow wells, square and tilted.
  for (const side of [-1, 1] as const) {
    const P = L.pad
    out.push({ d2: (x, z) => padDist(side, x, z, 0.7), depth: 1.4, x: side * P.x, z: P.z, reach: P.size })
  }
  return out
}

/** The shell as a distance field (negative inside). */
export function shellSdf(): Sdf {
  const body = bodySdf()
  const hs = holes()
  const T = LAYOUT.trigger
  // The slot under each bumper the trigger hangs in, open to the front and below.
  const slot = roundBox([T.x, T.hingeY - 18, T.hingeZ + 2], [T.width / 2 + 1.5, 18, 12], 3)
  return (x, y, z) => {
    let d = smax(body(x, y, z), -slot(Math.abs(x), y, z), 2.5)
    let top = NaN
    let k = 1
    for (const h of hs) {
      if (Math.abs(x - h.x) > h.reach || Math.abs(z - h.z) > h.reach) continue
      // The floors follow the top's slope: their height difference read as distance, as the top's is.
      if (Number.isNaN(top)) {
        top = topY(x, z)
        k = slopes().withCollars(x, z)
      }
      const bottom = top - h.depth
      if (y < bottom - 3) continue
      // Rims and floors rounded over about a millimetre or more: finer creases than the mesh's
      // cells come out jagged.
      d = smax(d, -smax(h.d2(x, z), (bottom - y) * k, 0.8), 1.6)
    }
    return d
  }
}
