// Measured plan of the the keyboard body (mm) and the frames the model is built in.
// Measured off orthographic product photos, scaled to the published 430.2 x 131.6 mm body.
//
// Layout frame (devices/keyboard-layout.ts): x right, z towards the user, from the keyboard's
// top-left corner. Model frame: millimetres, x right, y up from the desk, z towards the user,
// centred on x = z = 0. Deck frame: the sloping top plate; its origin is the middle of the plate's
// front top edge, y = 0 is the plate's top surface, and -z runs up the slope towards the rear bar.
import { KEYBOARD_KEYS_SIZE } from '../../devices/keyboard-layout'

/** 100 mm = 1 unit, as the other device models. */
export const U = 0.01

export const W = KEYBOARD_KEYS_SIZE.width
export const DEPTH = KEYBOARD_KEYS_SIZE.depth

const D2R = Math.PI / 180

export const PLATE = {
  /** Slope of the top plate (typing angle). */
  tilt: 5.5 * D2R,
  /** Length of the plate along its slope, front edge to rear edge. */
  length: 120.5,
  thickness: 5.8,
  /** Rounding of the plate's top and bottom edges. */
  edge: 1.1,
  rearRadius: 12.6,
  frontRadius: 15.3,
  /** Height of the plate's lowest point (its front bottom edge) above the desk: the front feet. */
  foot: 1.3,
}

/** Height of the deck origin (front top edge) above the desk. */
export const DECK_Y = PLATE.foot + PLATE.thickness * Math.cos(PLATE.tilt)

export const BAR = {
  /** Plan: a pill, these far in from the body's left and right edges, this deep, semicircular ends. */
  inset: 11.5,
  depth: 26.5,
  /** Top of the bar = the keyboard's stated height. */
  top: KEYBOARD_KEYS_SIZE.height,
  /** Underside of the bar (its rubber feet reach the desk). */
  bottom: 0.7,
  /** The raised strip behind the plate ends this far from the back; in front of it the bar ducks under the plate. */
  shoulder: 12.1,
  /** Height of the part under the plate. */
  under: 12.4,
  /** Rounding of the top and bottom edges. */
  edge: 1.8,
}

export const KEY = {
  /** How far a cap stands proud of the plate at rest. */
  proud: 1.5,
  /** Scissor-switch travel. */
  travel: 1.8,
  /** Height of the cap's side wall. */
  skirt: 2.5,
  /** Gap between a cap and the edge of its opening in the plate. */
  clearance: 0.35,
  /** Depth of the openings below the plate's surface. */
  well: 3.4,
  /** Corner radius of a cap, and of the one outer corner of the four caps in the corners of the key field. */
  radius: 1.9,
  cornerRadius: 5.2,
  /** Rounded top edge of a cap. */
  bevel: 0.4,
  /** Width of the flat rim around the dish, and the dish's depth at its centre. */
  dishRim: 1.4,
  dishDepth: 0.5,
  /** The dish's shading normals are tilted this many times more than its surface. */
  dishShade: 4,
  /** Inner fillet of the ISO Enter. */
  enterFillet: 2.4,
}

/** Layout x -> model / deck x. */
export const mx = (x: number) => x - W / 2
/** Layout z -> deck z (0 at the plate's front edge, negative up the slope). */
export const dz = (z: number) => z - DEPTH

/** Colours. Legends: the product's white print, and what the app paints over it. */
export const COLOR = {
  plate: 0x51504e,
  bar: 0x232325,
  cap: 0x1d1d1d,
  well: 0x060607,
  foot: 0x101113,
  legend: 0xe9e9e6,
  /** A key with nothing bound, once the app has said what is bound. */
  unbound: 0x70757e,
  /** Tones as in style.css (--combat, --flight, --uitone, --other); 'none' = bound, no category. */
  tone: { combat: 0xe8641c, flight: 0x6cb2ff, ui: 0x86d66b, other: 0xb7a6ff, none: 0xe8edf4 } as Record<string, number>,
  /** --live: pressed right now. */
  live: 0x5ce1ff,
}
