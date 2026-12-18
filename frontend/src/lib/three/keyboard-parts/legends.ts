// The printed legends of the keyboard (UK layout), drawn on one canvas and shared by every key as an
// alpha map: white where there is print, black elsewhere. Each key's legend surface samples its own
// cell, and the colour comes from that key's material (white print, or the app's tone / live colour).
//
// Drawn after a top-view product photo of the UK keyboard: centred
// capitals, lower-case words, and the split Windows | Mac legends on the keys that differ.
// Where there is no canvas (unit tests run in node) the atlas is a 1 x 1 blank texture.
import * as THREE from 'three'
import type { KeySpec } from '../../devices/keyboard-layout'

/** Atlas resolution: pixels per millimetre of keycap. */
const K = 10
const ATLAS_W = 2048
const PAD = 3

type Ctx = CanvasRenderingContext2D

const FONT = '"Century Gothic", "Avenir Next", "Segoe UI", "Helvetica Neue", Arial, sans-serif'
const SYMBOLS = '"Segoe UI Symbol", "Apple Symbols", "Segoe UI", Arial, sans-serif'

export interface LegendCell {
  u0: number
  v0: number
  u1: number
  v1: number
}

export interface LegendAtlas {
  texture: THREE.Texture
  /** UV rectangle of a key's cell: (u0, v0) is the cell's corner at the cap's rear left. */
  cell(id: string): LegendCell
  /** True when nothing could be drawn (no canvas). */
  blank: boolean
}

/**
 * The part of a cap its legend surface covers, in mm from the footprint's top-left corner.
 * The whole cap, except on the space bar (only a mark in the middle, see drawKey).
 */
export function legendBox(k: KeySpec): { x: number; z: number; w: number; d: number } {
  if (k.id === 'key-space') return { x: k.w / 2 - 12, z: 0, w: 24, d: k.d }
  return { x: 0, z: 0, w: k.w, d: k.d }
}

export const hasCanvas = (): boolean =>
  typeof document !== 'undefined' && typeof document.createElement === 'function' && !!globalThis.HTMLCanvasElement

// ------------------------------------------------------------------------------------ primitives
// All in millimetres within one cap, origin at the cap's rear-left corner, y towards the user.

interface TextOpts {
  align?: CanvasTextAlign
  font?: string
  weight?: number
}

/** Lower-case words are set a little narrower: the printed face has tighter round letters than the stand-in. */
const WORD_SQUEEZE = 0.92

function text(c: Ctx, s: string, x: number, y: number, size: number, o: TextOpts = {}): void {
  c.font = `${o.weight ?? 400} ${size}px ${o.font ?? FONT}`
  c.textAlign = o.align ?? 'center'
  c.textBaseline = 'middle'
  const squeeze = /^[a-z ]{2,}$/.test(s) ? WORD_SQUEEZE : 1
  c.save()
  c.translate(x, y + size * 0.04)
  c.scale(squeeze, 1)
  c.fillText(s, 0, 0)
  c.restore()
}

function line(c: Ctx, pts: readonly (readonly [number, number])[], width = 0.38, close = false): void {
  c.lineWidth = width
  c.lineCap = 'round'
  c.lineJoin = 'round'
  c.beginPath()
  pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)))
  if (close) c.closePath()
  c.stroke()
}

function poly(c: Ctx, pts: readonly (readonly [number, number])[]): void {
  c.beginPath()
  pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)))
  c.closePath()
  c.fill()
}

function disc(c: Ctx, x: number, y: number, r: number): void {
  c.beginPath()
  c.arc(x, y, r, 0, Math.PI * 2)
  c.fill()
}

function ring(c: Ctx, x: number, y: number, r: number, width = 0.3, a0 = 0, a1 = Math.PI * 2): void {
  c.lineWidth = width
  c.lineCap = 'round'
  c.beginPath()
  c.arc(x, y, r, a0, a1)
  c.stroke()
}

function rrect(c: Ctx, x: number, y: number, w: number, h: number, r: number, fill = true, width = 0.3): void {
  c.beginPath()
  c.roundRect(x, y, w, h, r)
  if (fill) c.fill()
  else {
    c.lineWidth = width
    c.stroke()
  }
}

/** Draw with black ink: cuts a shape out of something already drawn. */
function cut(c: Ctx, fn: () => void): void {
  c.save()
  c.fillStyle = '#000'
  c.strokeStyle = '#000'
  fn()
  c.restore()
}

/** Solid triangle pointing up / down / left / right. */
function arrow(c: Ctx, x: number, y: number, dir: 'up' | 'down' | 'left' | 'right', s = 1.15): void {
  const h = s * 0.9
  const t: Record<string, [number, number][]> = {
    up: [[0, -h], [s, h], [-s, h]],
    down: [[0, h], [s, -h], [-s, -h]],
    left: [[-h, 0], [h, -s], [h, s]],
    right: [[h, 0], [-h, -s], [-h, s]],
  }
  poly(c, t[dir].map(([a, b]) => [x + a, y + b] as [number, number]))
}

const ARROWS: Record<string, 'up' | 'down' | 'left' | 'right'> = { '▲': 'up', '▼': 'down', '◀': 'left', '▶': 'right' }

/** The thin rule between the Mac and the Windows legend of a split cap. */
function divider(c: Ctx, x: number, y0: number, y1: number): void {
  c.save()
  c.globalAlpha = 0.75
  line(c, [[x, y0], [x, y1]], 0.2)
  c.restore()
}

/** Small padlock (body w x h under a shackle), centred on (x, y). */
function padlock(c: Ctx, x: number, y: number, s = 1, label?: string): void {
  const w = 2.3 * s
  const h = 1.8 * s
  ring(c, x, y - 0.25 * s, 0.68 * s, 0.34 * s, Math.PI, Math.PI * 2)
  line(c, [[x - 0.68 * s, y - 0.25 * s], [x - 0.68 * s, y + 0.2 * s]], 0.34 * s)
  line(c, [[x + 0.68 * s, y - 0.25 * s], [x + 0.68 * s, y + 0.2 * s]], 0.34 * s)
  rrect(c, x - w / 2, y + 0.1 * s, w, h, 0.3 * s)
  if (label) cut(c, () => text(c, label, x, y + 0.1 * s + h / 2, 1.5 * s, { weight: 700, font: 'Arial, sans-serif' }))
}

/** Loudspeaker facing right, centred a little left of (x, y); returns nothing, waves are drawn by the caller. */
function speaker(c: Ctx, x: number, y: number): void {
  poly(c, [[x - 1.5, y - 0.55], [x - 0.8, y - 0.55], [x + 0.15, y - 1.35], [x + 0.15, y + 1.35], [x - 0.8, y + 0.55], [x - 1.5, y + 0.55]])
}

function cross(c: Ctx, x: number, y: number, s = 0.5, width = 0.26): void {
  line(c, [[x - s, y - s], [x + s, y + s]], width)
  line(c, [[x - s, y + s], [x + s, y - s]], width)
}

function sun(c: Ctx, x: number, y: number, r: number, r0: number, r1: number): void {
  ring(c, x, y, r, 0.3)
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4
    line(c, [[x + Math.cos(a) * r0, y + Math.sin(a) * r0], [x + Math.cos(a) * r1, y + Math.sin(a) * r1]], 0.28)
  }
}

/** Keyboard-backlight mark: a low dome with rays above it. */
function backlight(c: Ctx, x: number, y: number, rays: number): void {
  line(c, [[x - 1.7, y + 1], [x + 1.7, y + 1]], 0.3)
  ring(c, x, y + 1.9, 1.5, 0.28, Math.PI * 1.22, Math.PI * 1.78)
  for (const a of [-0.95, -0.5, 0, 0.5, 0.95]) {
    const s = Math.sin(a)
    const k = Math.cos(a)
    line(c, [[x + s * 1.75, y + 1.9 - k * 1.75 - 0.25], [x + s * (1.75 + rays), y + 1.9 - k * (1.75 + rays) - 0.25]], 0.26)
  }
}

/** The option-key mark as printed on the caps: a white disc with the symbol cut out. */
function optBadge(c: Ctx, x: number, y: number): void {
  disc(c, x, y, 1.55)
  cut(c, () => {
    line(c, [[x - 0.95, y - 0.4], [x - 0.3, y - 0.4], [x + 0.3, y + 0.45], [x + 0.95, y + 0.45]], 0.3)
    line(c, [[x + 0.25, y - 0.4], [x + 0.95, y - 0.4]], 0.3)
  })
}

/** A small character on a white disc (the alternate legends on 2 and 3). */
function badge(c: Ctx, ch: string, x: number, y: number): void {
  disc(c, x, y, 1.45)
  cut(c, () => text(c, ch, x, y, 2.3, { weight: 700, font: 'Arial, sans-serif' }))
}

// -------------------------------------------------------------------------------- per-key artwork

const WORD = 4.2
const LETTER = 5.7
const SYM = 5
const NAV = 3.8

/** Two legends stacked in the middle of a cap: shifted above, plain below. */
function stacked(c: Ctx, w: number, d: number, top: string, bottom: string, size = SYM): void {
  text(c, top, w / 2, d * 0.31, size)
  text(c, bottom, w / 2, d * 0.67, size)
}

/** Function-row icons, centred on (x, y). */
const ICONS: Record<string, (c: Ctx, x: number, y: number) => void> = {
  'key-f1': (c, x, y) => sun(c, x, y, 0.75, 1.3, 1.7),
  'key-f2': (c, x, y) => sun(c, x, y, 1, 1.6, 2.35),
  'key-f3': (c, x, y) => backlight(c, x, y - 0.9, 0.45),
  'key-f4': (c, x, y) => backlight(c, x, y - 0.6, 1),
  'key-f5': (c, x, y) => {
    // dictation: a head and shoulders, speaking
    ring(c, x - 0.8, y - 0.7, 0.8, 0.3)
    ring(c, x - 0.8, y + 2.1, 1.75, 0.3, Math.PI * 1.17, Math.PI * 1.83)
    ring(c, x + 0.1, y - 0.5, 1.1, 0.28, -0.75, 0.75)
    ring(c, x + 0.1, y - 0.5, 1.9, 0.28, -0.7, 0.7)
  },
  'key-f6': (c, x, y) => {
    ring(c, x, y, 1.9, 0.32)
    disc(c, x - 0.68, y - 0.5, 0.3)
    disc(c, x + 0.68, y - 0.5, 0.3)
    c.beginPath()
    c.arc(x, y + 0.2, 1.15, 0, Math.PI)
    c.closePath()
    c.fill()
  },
  'key-f7': (c, x, y) => {
    rrect(c, x - 1.25, y - 1.8, 1.1, 2.3, 0.55)
    ring(c, x - 0.7, y - 0.35, 1.1, 0.26, 0.1, Math.PI - 0.1)
    line(c, [[x - 0.7, y + 0.8], [x - 0.7, y + 1.6]], 0.26)
    cross(c, x + 1.35, y + 0.2, 0.45)
  },
  'key-f8': (c, x, y) => {
    arrow(c, x - 0.95, y, 'left', 1.05)
    arrow(c, x + 0.95, y, 'left', 1.05)
  },
  'key-f9': (c, x, y) => {
    arrow(c, x - 0.9, y, 'right', 1.1)
    line(c, [[x + 0.75, y - 0.95], [x + 0.75, y + 0.95]], 0.5)
    line(c, [[x + 1.7, y - 0.95], [x + 1.7, y + 0.95]], 0.5)
  },
  'key-f10': (c, x, y) => {
    arrow(c, x - 0.95, y, 'right', 1.05)
    arrow(c, x + 0.95, y, 'right', 1.05)
  },
  'key-f11': (c, x, y) => {
    speaker(c, x - 0.5, y)
    cross(c, x + 1.2, y, 0.5)
  },
  'key-f12': (c, x, y) => {
    speaker(c, x - 0.3, y)
    ring(c, x - 0.3, y, 1, 0.28, -0.8, 0.8)
  },
  'key-volume-up': (c, x, y) => {
    speaker(c, x - 0.6, y)
    ring(c, x - 0.6, y, 1, 0.28, -0.8, 0.8)
    ring(c, x - 0.6, y, 1.8, 0.28, -0.8, 0.8)
  },
  'key-calculator': (c, x, y) => {
    rrect(c, x - 1.15, y - 1.6, 2.3, 3.2, 0.35)
    cut(c, () => {
      c.fillRect(x - 0.75, y - 1.2, 1.5, 0.75)
      for (const dy of [0.1, 0.85]) for (const dx of [-0.55, 0, 0.55]) disc(c, x + dx, y + dy, 0.19)
    })
  },
  'key-screenshot': (c, x, y) => {
    // a dashed frame with a camera in its lower-left corner
    c.save()
    c.setLineDash([0.75, 0.6])
    line(c, [[x - 0.5, y - 1.7], [x + 1.8, y - 1.7], [x + 1.8, y + 0.9]], 0.3)
    c.restore()
    rrect(c, x - 1.9, y - 0.5, 2.7, 2.1, 0.35)
    rrect(c, x - 1.1, y - 0.95, 1.1, 0.7, 0.2)
    cut(c, () => disc(c, x - 0.55, y + 0.55, 0.55))
  },
  'key-context-menu': (c, x, y) => {
    rrect(c, x - 1.9, y - 1.5, 3, 2.5, 0.25, false, 0.28)
    for (const dy of [-0.85, -0.25, 0.35]) line(c, [[x - 1.3, y + dy], [x + 0.5, y + dy]], 0.24)
    padlock(c, x + 2.4, y + 1.55, 0.72, 'Sc')
  },
  'key-lock': (c, x, y) => padlock(c, x, y - 0.6, 1.25),
}

function drawKey(c: Ctx, k: KeySpec): void {
  const { w, d, id } = k
  const cx = w / 2
  const cy = d / 2

  // ---- function row: an icon, with the F number small in the corner
  if (ICONS[id]) {
    ICONS[id](c, cx, cy - (/^key-f\d/.test(id) ? 0.5 : 0))
    if (/^key-f\d/.test(id)) {
      c.save()
      c.globalAlpha = 0.85
      text(c, k.legend, w - 2.1, d - 2.4, 2.5, { align: 'right' })
      c.restore()
    }
    return
  }
  if (id === 'key-escape') {
    text(c, 'esc', cx - 1.5, cy - 0.4, WORD)
    padlock(c, w - 3.6, d - 4.3, 1, 'fn')
    return
  }
  if (id.startsWith('key-device')) {
    text(c, k.legend, cx - 3.3, cy, 4.4)
    // a computer and a phone
    line(c, [[cx - 1.2, cy + 1.2], [cx - 1.2, cy - 1.1], [cx + 1.7, cy - 1.1], [cx + 1.7, cy - 0.2]], 0.3)
    line(c, [[cx - 2.1, cy + 1.2], [cx + 1, cy + 1.2]], 0.3)
    rrect(c, cx + 1.7, cy - 0.3, 1.25, 1.65, 0.25, false, 0.3)
    return
  }

  // ---- letters, with the homing bars on F and J
  if (/^key-[a-z]$/.test(id)) {
    text(c, k.legend, cx, cy, LETTER)
    if (id === 'key-f' || id === 'key-j') line(c, [[cx - 1.5, d * 0.79], [cx + 1.5, d * 0.79]], 0.5)
    return
  }

  // ---- split and special character keys (Mac legend left of the rule, Windows right)
  const L = w * 0.31
  const R = w * 0.69
  const T = d * 0.31
  const B = d * 0.67
  switch (id) {
    case 'key-grave':
      text(c, '±', L, T, SYM)
      text(c, '§', L, B, SYM)
      divider(c, cx, d * 0.17, d * 0.83)
      text(c, '¬', R, T, SYM)
      text(c, '`', R - 1.4, B + 0.7, SYM)
      ring(c, R + 1.3, B, 1.25, 0.22)
      line(c, [[R + 1.3, B - 0.75], [R + 1.3, B - 0.15]], 0.24)
      line(c, [[R + 1.3, B + 0.15], [R + 1.3, B + 0.75]], 0.24)
      return
    case 'key-2':
      text(c, '@', L + 0.3, T, SYM)
      divider(c, cx + 0.5, d * 0.17, d * 0.46)
      text(c, '"', R + 0.6, T + 0.4, SYM)
      badge(c, '€', L - 0.2, B)
      text(c, '2', cx + 1.6, B, SYM)
      return
    case 'key-3':
      text(c, '£', cx, T, SYM)
      badge(c, '#', L - 0.2, B)
      text(c, '3', cx + 1.6, B, SYM)
      return
    case 'key-4':
      text(c, '$', cx, T, SYM)
      text(c, '4', cx - 1.1, B, SYM)
      ring(c, cx + 2.6, B, 1.35, 0.22)
      text(c, '€', cx + 2.6, B, 2.4, { weight: 600, font: 'Arial, sans-serif' })
      return
    case 'key-minus':
      line(c, [[cx - 1.9, T + 0.5], [cx + 1.9, T + 0.5]], 0.36)
      line(c, [[cx - 1.1, B], [cx + 1.1, B]], 0.36)
      return
    case 'key-apostrophe':
      text(c, '"', L + 0.2, T + 0.4, SYM)
      divider(c, cx + 0.3, d * 0.17, d * 0.46)
      text(c, '@', R + 0.4, T, SYM)
      text(c, "'", cx, B + 0.5, SYM)
      return
    case 'key-hash':
      text(c, '|', L, T, SYM)
      text(c, '\\', L, B, SYM)
      divider(c, cx, d * 0.17, d * 0.83)
      text(c, '~', R, T, SYM)
      text(c, '#', R, B, SYM)
      return
    case 'key-backslash':
      text(c, '~', L, T, SYM)
      text(c, '`', L, B + 0.7, SYM)
      divider(c, cx, d * 0.17, d * 0.83)
      text(c, '|', R, T, SYM)
      text(c, '\\', R, B, SYM)
      return

    // ---- words
    case 'key-tab':
    case 'key-caps-lock':
    case 'key-left-shift':
      text(c, k.legend, 6.5, cy, WORD, { align: 'left' })
      // caps lock light: a pin-hole in the cap's rear-left corner
      if (id === 'key-caps-lock') {
        c.save()
        c.globalAlpha = 0.45
        disc(c, 2.3, 2.3, 0.36)
        c.restore()
      }
      return
    case 'key-right-shift':
      text(c, k.legend, w - 6.2, cy, WORD, { align: 'right' })
      return
    case 'key-left-ctrl':
      text(c, k.legend, 6.2, cy, WORD, { align: 'left' })
      return
    case 'key-enter':
      text(c, k.legend, cx, 8.4, WORD)
      return
    case 'key-windows':
    case 'key-right-ctrl':
      text(c, 'opt', w * 0.26, d * 0.39, 3.9)
      optBadge(c, w * 0.26, d * 0.67)
      divider(c, cx, d * 0.16, d * 0.84)
      text(c, k.legend, w * 0.75, cy, 3.9)
      return
    case 'key-left-alt':
    case 'key-right-alt':
      text(c, '⌘', w * 0.26, d * 0.37, 3.5, { font: SYMBOLS })
      text(c, 'cmd', w * 0.26, d * 0.63, 3.9)
      divider(c, cx, d * 0.16, d * 0.84)
      if (id === 'key-left-alt') text(c, 'alt', w * 0.75, cy, 3.9)
      else {
        text(c, 'alt', w * 0.75, d * 0.38, 3.9)
        ring(c, w * 0.75, d * 0.67, 1.6, 0.22)
        text(c, 'gr', w * 0.75, d * 0.66, 2.5)
      }
      return
    case 'key-space':
      // The real space bar is blank. This mark is the only place its tone or a press can show, so
      // the model keeps it hidden until there is one (rig.ts). Box: 24 mm wide about the middle.
      line(c, [[cx - 7, cy - 1.3], [cx - 7, cy + 1], [cx + 7, cy + 1], [cx + 7, cy - 1.3]], 0.45)
      return

    // ---- navigation block
    case 'key-page-up':
    case 'key-page-down':
      text(c, 'page', cx, d * 0.385, NAV)
      text(c, id === 'key-page-up' ? 'up' : 'down', cx, d * 0.615, NAV)
      return

    // ---- numpad
    case 'key-num-lock':
      // "clear" for the Mac (a crossed box) | the num lock padlock
      line(c, [[L - 1.5, cy - 0.9], [L - 0.6, cy], [L - 1.5, cy + 0.9]], 0.26)
      line(c, [[L + 1.5, cy - 0.9], [L + 0.6, cy], [L + 1.5, cy + 0.9]], 0.26)
      line(c, [[L - 1.5, cy - 0.9], [L + 1.5, cy + 0.9]], 0.26)
      line(c, [[L - 1.5, cy + 0.9], [L + 1.5, cy - 0.9]], 0.26)
      divider(c, cx, d * 0.17, d * 0.83)
      padlock(c, R, cy - 0.5, 0.95, '1')
      return
    case 'key-numpad-multiply':
      for (let i = 0; i < 3; i++) {
        const a = (i * Math.PI) / 3 + Math.PI / 2
        line(c, [[cx - Math.cos(a) * 1.15, cy - Math.sin(a) * 1.15], [cx + Math.cos(a) * 1.15, cy + Math.sin(a) * 1.15]], 0.34)
      }
      return
    case 'key-numpad-subtract':
      line(c, [[cx - 1.7, cy], [cx + 1.7, cy]], 0.4)
      return
    case 'key-numpad-add':
      line(c, [[cx - 1.6, 8.4], [cx + 1.6, 8.4]], 0.4)
      line(c, [[cx, 8.4 - 1.6], [cx, 8.4 + 1.6]], 0.4)
      return
    case 'key-numpad-enter':
      text(c, 'enter', cx, 8.4, 3.7)
      line(c, [[cx - 1.4, d - 8.4 - 0.6], [cx + 1.4, d - 8.4 - 0.6]], 0.36)
      line(c, [[cx - 1.4, d - 8.4 + 0.6], [cx + 1.4, d - 8.4 + 0.6]], 0.36)
      return
    case 'key-numpad-decimal':
      disc(c, cx, d * 0.36, 0.42)
      text(c, 'del', cx, B + 0.2, 3.7)
      return
  }

  // ---- everything else, by kind
  if (k.part === 'arrows') {
    arrow(c, cx, cy, ARROWS[k.legend] ?? 'up')
    return
  }
  if (id.startsWith('key-numpad-') && k.legend2 !== undefined) {
    // a digit over what it does with num lock off
    const x = id === 'key-numpad-0' ? w * 0.24 : cx
    text(c, k.legend, x, d * 0.33, 4.9)
    const dir = ARROWS[k.legend2]
    if (dir) arrow(c, x, d * 0.7, dir, 0.9)
    else text(c, k.legend2, x, B + 0.2, 3.7)
    return
  }
  if (id === 'key-numpad-5') {
    text(c, '5', cx, d * 0.33, 4.9)
    line(c, [[cx - 1.5, d * 0.79], [cx + 1.5, d * 0.79]], 0.5)
    return
  }
  if (k.legend2 !== undefined && k.part === 'main block') {
    stacked(c, w, d, k.legend2, k.legend)
    return
  }
  // single words and symbols: backspace, fn, insert, home, delete, end, numpad /
  text(c, k.legend, cx, cy, k.legend.length > 1 ? (k.part === 'navigation' ? NAV : WORD) : SYM)
}

// ------------------------------------------------------------------------------------------ atlas

interface Slot {
  id: string
  x: number
  y: number
  w: number
  h: number
}

/** Shelf packing: tallest cells first, left to right. Pure, so the tests can check it. */
export function packLegends(keys: readonly KeySpec[], width = ATLAS_W): { slots: Slot[]; height: number } {
  const cells = keys.map((k) => {
    const b = legendBox(k)
    return { id: k.id, w: Math.ceil(b.w * K), h: Math.ceil(b.d * K) }
  })
  cells.sort((a, b) => b.h - a.h || b.w - a.w)
  const slots: Slot[] = []
  let x = PAD
  let y = PAD
  let shelf = 0
  for (const c of cells) {
    if (x + c.w + PAD > width) {
      x = PAD
      y += shelf + PAD
      shelf = 0
    }
    slots.push({ id: c.id, x, y, w: c.w, h: c.h })
    x += c.w + PAD
    shelf = Math.max(shelf, c.h)
  }
  return { slots, height: Math.ceil((y + shelf + PAD) / 4) * 4 }
}

export function buildLegendAtlas(keys: readonly KeySpec[]): LegendAtlas {
  const { slots, height } = packLegends(keys)
  const byId = new Map(slots.map((s) => [s.id, s]))
  const cell = (id: string): LegendCell => {
    const s = byId.get(id)
    if (!s) return { u0: 0, v0: 0, u1: 0, v1: 0 }
    // canvas rows run top-down; with flipY the top row is v = 1
    return { u0: s.x / ATLAS_W, u1: (s.x + s.w) / ATLAS_W, v0: 1 - s.y / height, v1: 1 - (s.y + s.h) / height }
  }

  const blankAtlas = (): LegendAtlas => {
    const texture = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1)
    texture.needsUpdate = true
    return { texture, cell, blank: true }
  }
  if (!hasCanvas()) return blankAtlas()
  const canvas = document.createElement('canvas')
  canvas.width = ATLAS_W
  canvas.height = height
  const c = canvas.getContext('2d')
  if (!c) return blankAtlas()

  c.fillStyle = '#000'
  c.fillRect(0, 0, ATLAS_W, height)
  const spec = new Map(keys.map((k) => [k.id, k]))
  for (const s of slots) {
    const k = spec.get(s.id)!
    const b = legendBox(k)
    c.save()
    c.beginPath()
    c.rect(s.x, s.y, s.w, s.h)
    c.clip()
    c.translate(s.x, s.y)
    c.scale(K, K)
    c.translate(-b.x, -b.z)
    c.fillStyle = '#fff'
    c.strokeStyle = '#fff'
    try {
      drawKey(c, k)
    } catch {
      // a canvas without some drawing call (roundRect on an old engine): leave this cap blank
    }
    c.restore()
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.NoColorSpace
  texture.anisotropy = 8
  texture.generateMipmaps = true
  texture.minFilter = THREE.LinearMipmapLinearFilter
  return { texture, cell, blank: false }
}

/**
 * Fine speckle for the sandblasted graphite plate (tiles). Null without a canvas.
 * Light grey with darker and brighter grains; used as the colour map, so it multiplies the plate colour.
 */
export function speckleTexture(): THREE.Texture | null {
  if (!hasCanvas()) return null
  const N = 256
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = N
  const c = canvas.getContext('2d')
  if (!c) return null
  const img = c.createImageData(N, N)
  let s = 20231107
  const rnd = () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
  for (let i = 0; i < N * N; i++) {
    const r = rnd()
    const v = r > 0.97 ? 255 : r < 0.04 ? 188 : 214 + rnd() * 24
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v
    img.data[i * 4 + 3] = 255
  }
  c.putImageData(img, 0, 0)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.anisotropy = 4
  return texture
}
