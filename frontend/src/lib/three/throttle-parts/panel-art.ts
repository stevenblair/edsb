// Canvas artwork for the top of the Orion 2 base: plate seams, screws and the printed white
// legends, laid out from the measured plan (plan.ts). Canvas top = front (-z), canvas left = pilot's
// left (-x), so text reads upright from the pilot's seat. Also the aft nameplate bar texture.
import * as THREE from 'three'
import { AFT, FRONT, RIGHT, SCALE, TOGGLE_X, WELL } from './plan'

/** Canvas covers this rectangle (mm). */
export const ART = { x0: -79, x1: 79, z0: -123, z1: 123 }
const K = 8 // px per mm
const W = (ART.x1 - ART.x0) * K
const H = (ART.z1 - ART.z0) * K
type Ctx = CanvasRenderingContext2D

/** The legends' ink as printed (seen unlit). */
const PRINTED_INK = '#e6e6e2'
/** The ink while the backlight shines through it: dark, so the legends show the light's colour. */
const LIT_INK = '#141514'
let INK = PRINTED_INK
/** The lever slots' edges: where the backlight spills round them, and as they look unlit. */
const SLOT_LIT = 'rgba(64, 232, 140, 0.55)'
const SLOT_UNLIT = '#1d1f1e'
let SLOT_EDGE = SLOT_LIT
const SEAM = '#060607'
/**
 * The SYSTEM STATUS INDICATOR legend: lit with the indicator, whatever the backlight (a light of
 * its own, panelGlowTexture('status')). Always drawn dark, with that light over it.
 */
const STATUS_INK = '#151614'

const X = (x: number) => (x - ART.x0) * K
const Z = (z: number) => (z - ART.z0) * K

function text(ctx: Ctx, s: string, x: number, z: number, size: number, opts: { align?: CanvasTextAlign; bold?: boolean; italic?: boolean; spacing?: number; ink?: string } = {}) {
  ctx.save()
  ctx.fillStyle = opts.ink ?? INK
  ctx.font = `${opts.italic ? "italic " : ""}${opts.bold === false ? "" : "bold "}${size * 1.18 * K}px "Arial Narrow", Arial, sans-serif`
  ctx.textAlign = opts.align ?? 'center'
  ctx.textBaseline = 'middle'
  if (opts.spacing) (ctx as unknown as { letterSpacing: string }).letterSpacing = `${opts.spacing * K}px`
  ctx.fillText(s, X(x), Z(z))
  ctx.restore()
}

/** Vertical text, one letter per line (HALF, SPREAD, MASTER ...). */
function vtext(ctx: Ctx, s: string, x: number, z: number, size: number, step = size * 1.05) {
  for (let i = 0; i < s.length; i++) text(ctx, s[i], x, z + i * step, size)
}

function line(ctx: Ctx, pts: [number, number][], w = 0.5, color = INK, dash?: number[]) {
  ctx.save()
  ctx.strokeStyle = color
  ctx.lineWidth = w * K
  if (dash) ctx.setLineDash(dash.map((d) => d * K))
  ctx.beginPath()
  pts.forEach(([x, z], i) => (i ? ctx.lineTo(X(x), Z(z)) : ctx.moveTo(X(x), Z(z))))
  ctx.stroke()
  ctx.restore()
}

function seamRect(ctx: Ctx, x0: number, z0: number, x1: number, z1: number, r = 3) {
  ctx.save()
  ctx.strokeStyle = SEAM
  ctx.lineWidth = 0.9 * K
  ctx.beginPath()
  ctx.roundRect(X(x0), Z(z0), (x1 - x0) * K, (z1 - z0) * K, r * K)
  ctx.stroke()
  ctx.strokeStyle = 'rgba(120,124,130,0.35)'
  ctx.lineWidth = 0.25 * K
  ctx.beginPath()
  ctx.roundRect(X(x0) + 0.8 * K, Z(z0) + 0.8 * K, (x1 - x0 - 1.6) * K, (z1 - z0 - 1.6) * K, r * K)
  ctx.stroke()
  ctx.restore()
}

function seamPoly(ctx: Ctx, pts: [number, number][]) {
  ctx.save()
  ctx.strokeStyle = SEAM
  ctx.lineWidth = 0.9 * K
  ctx.beginPath()
  pts.forEach(([x, z], i) => (i ? ctx.lineTo(X(x), Z(z)) : ctx.moveTo(X(x), Z(z))))
  ctx.closePath()
  ctx.stroke()
  ctx.restore()
}

/** Dark round recess drawn around a control (makes the control read as set into the plate). */
function recess(ctx: Ctx, x: number, z: number, r: number) {
  ctx.save()
  ctx.fillStyle = '#0b0b0c'
  ctx.beginPath()
  ctx.arc(X(x), Z(z), r * K, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

function arrow(ctx: Ctx, x: number, z: number, dir: 1 | -1, size = 2) {
  ctx.save()
  ctx.fillStyle = INK
  ctx.beginPath()
  ctx.moveTo(X(x), Z(z - dir * size))
  ctx.lineTo(X(x - size * 0.6), Z(z))
  ctx.lineTo(X(x + size * 0.6), Z(z))
  ctx.closePath()
  ctx.fill()
  ctx.restore()
}

function triLeft(ctx: Ctx, x: number, z: number, s = 1.8, filled = false) {
  ctx.save()
  ctx.strokeStyle = ctx.fillStyle = INK
  ctx.lineWidth = 0.35 * K
  ctx.beginPath()
  ctx.moveTo(X(x - s), Z(z))
  ctx.lineTo(X(x + s * 0.6), Z(z - s * 0.8))
  ctx.lineTo(X(x + s * 0.6), Z(z + s * 0.8))
  ctx.closePath()
  if (filled) ctx.fill()
  else ctx.stroke()
  ctx.restore()
}

function triUp(ctx: Ctx, x: number, z: number, s = 1.8) {
  ctx.save()
  ctx.strokeStyle = INK
  ctx.lineWidth = 0.35 * K
  ctx.beginPath()
  ctx.moveTo(X(x), Z(z - s))
  ctx.lineTo(X(x - s), Z(z + s * 0.7))
  ctx.lineTo(X(x + s), Z(z + s * 0.7))
  ctx.closePath()
  ctx.stroke()
  ctx.restore()
}

/** INCR / DECR travel legend strip (Slider, Dial). */
function travel(ctx: Ctx, x: number, z0: number, z1: number, name: string) {
  arrow(ctx, x - 3.5, z0 + 1.2, 1, 1.6)
  text(ctx, 'INCR', x + 2.5, z0 + 1.8, 3.4)
  line(ctx, [[x - 3.5, z0 + 3], [x - 3.5, z1 - 3]], 0.6, INK, [3, 2])
  text(ctx, name, x + 2.5, (z0 + z1) / 2, 3.2, { bold: false })
  arrow(ctx, x - 3.5, z1 - 1.2, -1, 1.6)
  text(ctx, 'DECR', x + 2.5, z1 - 1.8, 3.4)
}

/** Six-box front legend strip. */
function frontStrip(ctx: Ctx) {
  const z0 = FRONT.z0 + 1.2
  const z1 = FRONT.z1 - 1.2
  seamRect(ctx, -76.5, z0, 76.5, z1, 4)
  const top = FRONT.row - 13.5 // position legend above the toggle (forward)
  const low = FRONT.row + 11 // position legend below (aft)
  const dash = FRONT.row + 14.5
  const name1 = FRONT.row + 18.2
  const name2 = FRONT.row + 21.6
  // dividers (with the jogs seen on the real plate)
  line(ctx, [[-50.4, z0 + 2], [-50.4, -108], [-53, -103], [-53, -95], [-50.4, -90], [-50.4, z1 - 2]], 0.6)
  line(ctx, [[-29.6, z0 + 2], [-29.6, z1 - 2]], 0.6)
  line(ctx, [[5.5, z0 + 2], [5.5, z1 - 2]], 0.6)
  line(ctx, [[24.9, z0 + 2], [24.9, z1 - 2]], 0.6)
  line(ctx, [[44.5, z0 + 2], [44.5, -110], [47, -104], [47, -96], [44.5, -90], [44.5, z1 - 2]], 0.6)
  const box = (x: number, a: string, b: string, n1: string, n2?: string) => {
    text(ctx, a, x, top, 3.4)
    text(ctx, b, x, low, 3.4)
    line(ctx, [[x - 9, dash], [x - 2.5, dash]], 0.55)
    line(ctx, [[x + 2.5, dash], [x + 9, dash]], 0.55)
    if (n2) {
      text(ctx, n1, x, name1, 3.9)
      text(ctx, n2, x, name2, 3.9)
    } else text(ctx, n1, x, (name1 + name2) / 2, 3.9)
  }
  for (const [x, rr] of [[TOGGLE_X.launchBar, 8], [TOGGLE_X.hook, 8], [TOGGLE_X.ldgGear, 8], [TOGGLE_X.parkBrk, 8], [TOGGLE_X.flap, 8]] as const) recess(ctx, x, FRONT.row, rr)
  box(TOGGLE_X.launchBar, 'RETRACT', 'EXTEND', 'LAUNCH', 'BAR')
  box(TOGGLE_X.hook, 'UP', 'DN', 'HOOK')
  box(TOGGLE_X.ldgGear, 'UP', 'DN', 'LDG', 'GEAR')
  box(TOGGLE_X.parkBrk, 'PARK', 'OFF', 'PARK', 'BRK')
  // FLAP: AUTO / HALF (vertical, left) / FULL
  text(ctx, 'AUTO', TOGGLE_X.flap + 1, top, 3.4)
  vtext(ctx, 'HALF', TOGGLE_X.flap - 9.3, FRONT.row - 5.5, 2.9, 3.4)
  text(ctx, 'FULL', TOGGLE_X.flap + 1, low, 3.4)
  line(ctx, [[TOGGLE_X.flap - 9, dash], [TOGGLE_X.flap - 2.5, dash]], 0.55)
  line(ctx, [[TOGGLE_X.flap + 2.5, dash], [TOGGLE_X.flap + 9, dash]], 0.55)
  text(ctx, 'FLAP', TOGGLE_X.flap + 1, (name1 + name2) / 2, 3.9)
  // WING FOLD: dial ticks + legends
  const wx = TOGGLE_X.wingFold
  const wz = FRONT.row + 1
  recess(ctx, wx, wz, 10.5)
  text(ctx, 'FOLD', wx - 3, top - 0.5, 3.4)
  text(ctx, 'HOLD', wx + 8.5, top + 1.5, 3.4)
  vtext(ctx, 'SPREAD', wx + 15.2, FRONT.row - 11, 2.9, 3.2)
  for (const a of [-1.75, -1.15, -0.55]) {
    const r0 = 11.5
    const r1 = 14
    line(ctx, [[wx + Math.cos(a) * r0, wz + Math.sin(a) * r0], [wx + Math.cos(a) * r1, wz + Math.sin(a) * r1]], 0.6)
  }
  text(ctx, 'PUSH', wx + 11, low - 0.5, 2.8)
  text(ctx, 'REL/LOCK', wx + 10.5, low + 2.6, 2.6)
  line(ctx, [[wx + 6, low - 4], [wx + 8, low - 1.6]], 0.45)
  text(ctx, 'WING FOLD', wx + 1, (name1 + name2) / 2 + 0.6, 3.9)
}

function wellFrame(ctx: Ctx) {
  const f = WELL.frame
  seamRect(ctx, f.x0, f.z0, f.x1, f.z1, 3)
  // RY / RX friction marks beside the slots (on the bevel floor, see 3D) – painted on the top frame
  // MAX / MIL / MID / IDLE / OFF scale along the right frame edge
  const sx = f.x1 - 3.2
  const marks = Object.entries(SCALE)
  line(ctx, [[sx, -40], [sx, 49]], 0.45)
  for (const [s, z] of marks) {
    line(ctx, [[sx, z], [sx - 2, z]], 0.45)
    ctx.save()
    ctx.translate(X(sx - 1.2), Z(z - 3.2))
    ctx.rotate(-Math.PI / 2)
    ctx.fillStyle = INK
    ctx.font = `bold ${2.1 * K}px Arial, sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(s, 0, 0)
    ctx.restore()
  }
  // RY / RX friction legends on the well floor either side of the lever opening
  for (const [s, x] of [['RY', WELL.inner.x0 - 3.6], ['RX', WELL.inner.x1 + 3.6]] as const) {
    text(ctx, s, x, -9, 2.2)
    text(ctx, '+', x, -13, 2.2)
    text(ctx, '-', x, -5.5, 2.2)
    ctx.save()
    ctx.translate(X(x), Z(9))
    ctx.rotate(-Math.PI / 2)
    ctx.fillStyle = INK
    ctx.font = `bold ${1.6 * K}px Arial, sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('FRICTION', 0, 0)
    ctx.restore()
  }
  // HALL sensor sticker on the left frame edge
  ctx.save()
  ctx.strokeStyle = INK
  ctx.lineWidth = 0.35 * K
  ctx.strokeRect(X(f.x0 + 1.6), Z(-6), 4.4 * K, 34 * K)
  ctx.translate(X(f.x0 + 3.8), Z(11))
  ctx.rotate(Math.PI / 2)
  ctx.fillStyle = INK
  ctx.font = `${1.7 * K}px Arial, sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('HALL Sensor inside, Keep Away From Magnets', 0, 0)
  ctx.restore()
}

function rightColumn(ctx: Ctx) {
  // plates
  seamRect(ctx, RIGHT.x0, -74.5, RIGHT.x1 - 0.5, -24.5, 3) // indicator / red button / slider plate
  seamRect(ctx, RIGHT.x0, -24, 45.5, 3.5, 2) // A/G A/A band
  seamRect(ctx, RIGHT.x0, 4.5, RIGHT.x1 - 0.5, 55, 3) // dial plate
  // indicator pill + caption
  const ind = RIGHT.indicator
  ctx.save()
  ctx.fillStyle = '#060606'
  ctx.strokeStyle = '#8b8e93'
  ctx.lineWidth = 0.5 * K
  ctx.beginPath()
  ctx.roundRect(X(ind.x - 6.5), Z(ind.z - 2.6), 13 * K, 5.2 * K, 2.6 * K)
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = '#c9ccd0'
  ctx.beginPath()
  ctx.roundRect(X(ind.x - 4.5), Z(ind.z - 0.9), 9 * K, 1.8 * K, 0.9 * K)
  ctx.fill()
  ctx.restore()
  text(ctx, 'SYSTEM STATUS INDICATOR', ind.x, ind.z + 4.2, 1.3, { bold: false, ink: STATUS_INK })
  // Slider + Dial travel legends
  travel(ctx, RIGHT.legendX, RIGHT.slider.z0 - 2, RIGHT.slider.z1 + 3, 'Slider')
  travel(ctx, RIGHT.legendX, RIGHT.dial.z0 - 1, RIGHT.dial.z1 + 2, 'Dial')
  // slots the levers stand in: dark, with the green backlight spilling round the edge
  for (const r of [RIGHT.slider, RIGHT.dial]) {
    const w = 13
    ctx.save()
    ctx.fillStyle = '#050606'
    ctx.fillRect(X(r.x - w / 2), Z(r.z0), w * K, (r.z1 - r.z0) * K)
    ctx.strokeStyle = SLOT_EDGE
    ctx.lineWidth = 0.7 * K
    ctx.strokeRect(X(r.x - w / 2 + 0.5), Z(r.z0 + 0.5), (w - 1) * K, (r.z1 - r.z0 - 1) * K)
    ctx.restore()
  }
  // HMD
  const h = RIGHT.hmd
  recess(ctx, h.x, h.z, 8)
  text(ctx, 'HMD', h.x, h.z - 10.5, 3.2)
  text(ctx, '-', h.x - 10, h.z + 1, 3.4)
  text(ctx, '+', h.x + 10, h.z + 1, 3.4)
  text(ctx, 'PUSH', h.x, h.z + 10.5, 3)
  recess(ctx, RIGHT.red.x, RIGHT.red.z, 7.2)
}

function aftPanels(ctx: Ctx) {
  // AP plate (L shaped) and MASTER ARM / JETT / PANEL LTS plate
  seamPoly(ctx, [[-76.5, 57], [21, 57], [21, 92], [41.5, 92], [41.5, 120], [-76.5, 120]])
  seamPoly(ctx, [[22.5, 57], [76.5, 57], [76.5, 120], [43, 120], [43, 90.5], [22.5, 90.5]])
  const r = AFT.roll
  const p = AFT.pitch
  text(ctx, '16', -66, 61.5, 3.6, { italic: true, bold: false })
  recess(ctx, r.x, r.z, 7.6)
  recess(ctx, p.x, p.z, 7.6)
  text(ctx, 'ROLL', r.x + 5, r.z - 15.5, 3.1)
  text(ctx, 'HDG SEL', r.x + 5, r.z - 11.8, 3.1)
  text(ctx, 'ATT', r.x + 15, r.z - 2, 3.1)
  text(ctx, 'HOLD', r.x + 15, r.z + 1.6, 3.1)
  text(ctx, 'STRG  SEL', r.x + 2, r.z + 10.5, 3.1)
  line(ctx, [[r.x - 8, r.z + 13.4], [r.x - 2, r.z + 13.4]], 0.55)
  line(ctx, [[r.x + 2, r.z + 13.4], [r.x + 8, r.z + 13.4]], 0.55)
  line(ctx, [[r.x + 12, r.z + 13.4], [r.x + 18, r.z + 13.4]], 0.55)
  triUp(ctx, r.x - 6, r.z + 17.5)
  text(ctx, 'ATT HOLD', r.x + 2.5, r.z + 22.5, 3.1)
  text(ctx, 'ADV MODE', p.x + 1, AFT.adv.z + 0.5, 2.9)
  text(ctx, 'PITCH', p.x + 4, p.z - 15.5, 3.1)
  text(ctx, 'ALT HOLD', p.x + 4, p.z - 11.8, 3.1)
  text(ctx, 'A/P', p.x + 14.5, p.z - 2, 3.1)
  text(ctx, 'OFF', p.x + 14.5, p.z + 1.6, 3.1)
  text(ctx, 'ATT HOLD', p.x - 1, p.z + 10.5, 3.1)
  line(ctx, [[p.x - 10, p.z + 13.4], [p.x - 3, p.z + 13.4]], 0.55)
  line(ctx, [[p.x + 2, p.z + 13.4], [p.x + 9, p.z + 13.4]], 0.55)
  text(ctx, 'ON', p.x - 17, p.z + 18, 2.6)
  text(ctx, 'OFF', p.x - 17, p.z + 21, 2.6)
  text(ctx, 'OFF', p.x - 17, p.z + 24, 2.6)
  triUp(ctx, p.x - 3, p.z + 17.5)
  text(ctx, 'ALT HOLD', p.x + 3, p.z + 22.5, 3.1)
  text(ctx, '15', p.x + 12, p.z + 17.5, 3.6, { italic: true, bold: false })
  // ADV MODE button legends
  const a = AFT.adv
  recess(ctx, a.x, a.z, 6.5)
  triLeft(ctx, a.x + 8.5, a.z, 1.6)
  text(ctx, 'ENG/', a.x + 15, a.z - 1.6, 2.9)
  text(ctx, 'DIS', a.x + 14, a.z + 1.8, 2.9)
  line(ctx, [[a.x + 7, a.z + 5], [a.x + 7, AFT.hdg.z - 3]], 0.6, INK, [3, 2.2])
  text(ctx, '10', a.x + 15, a.z + 9, 3.6, { italic: true, bold: false })
  triLeft(ctx, a.x + 8.5, a.z + 15.5, 1.6)
  text(ctx, 'PATH', a.x + 15, a.z + 13.5, 2.9)
  text(ctx, 'ALT/HDG', a.x + 17.5, a.z + 16.8, 2.9)
  text(ctx, 'ALT', a.x + 14, a.z + 20.1, 2.9)
  line(ctx, [[a.x + 10, a.z + 22.4], [a.x + 16, a.z + 22.4]], 0.55)
  line(ctx, [[a.x + 19, a.z + 22.4], [a.x + 25, a.z + 22.4]], 0.55)
  // HDG / CRS / PANEL LTS
  for (const [k, name] of [[AFT.hdg, 'HDG'], [AFT.crs, 'CRS'], [AFT.panelLts, 'PANEL LTS']] as const) {
    recess(ctx, k.x, k.z, 8)
    text(ctx, name, k.x, k.z - 10.5, 3.1)
    text(ctx, '-', k.x - 10, k.z + 1, 3.4)
    text(ctx, '+', k.x + 10, k.z + 1, 3.4)
    text(ctx, 'PUSH', k.x, k.z + 10.2, 3)
  }
  // MASTER ARM
  const m = AFT.masterArm
  recess(ctx, m.x, m.z, 7.6)
  text(ctx, 'ARM', m.x + 2, m.z - 11, 3.1)
  text(ctx, 'SIM', m.x + 2, m.z + 11, 3.1)
  vtext(ctx, 'MASTER', m.x - 13, m.z - 9, 2.6, 3.1)
  vtext(ctx, 'SAFE', m.x - 9.8, m.z - 9, 2.6, 3.1)
  // JETT hazard plate
  const j = AFT.jett
  const jx0 = j.x - 13
  const jz0 = j.z - 15
  const jw = 27
  const jh = 31
  ctx.save()
  ctx.beginPath()
  ctx.rect(X(jx0), Z(jz0), jw * K, jh * K)
  ctx.clip()
  ctx.fillStyle = '#ece9e2'
  ctx.fillRect(X(jx0), Z(jz0), jw * K, jh * K)
  ctx.fillStyle = '#d98a2b'
  for (let t = -40; t < 60; t += 9) {
    ctx.beginPath()
    ctx.moveTo(X(jx0 + t), Z(jz0 + jh))
    ctx.lineTo(X(jx0 + t + 4.5), Z(jz0 + jh))
    ctx.lineTo(X(jx0 + t + 4.5 + jh), Z(jz0))
    ctx.lineTo(X(jx0 + t + jh), Z(jz0))
    ctx.closePath()
    ctx.fill()
  }
  ctx.restore()
  ctx.save()
  ctx.fillStyle = '#16171a'
  ctx.fillRect(X(j.x - 2), Z(jz0 + 0.5), 14 * K, 5.6 * K)
  ctx.strokeStyle = INK
  ctx.lineWidth = 0.35 * K
  ctx.strokeRect(X(j.x - 1.6), Z(jz0 + 0.9), 13.2 * K, 4.8 * K)
  ctx.restore()
  text(ctx, 'JETT', j.x + 5, jz0 + 3.3, 3.4)
  recess(ctx, j.x, j.z + 1.5, 7)
}

function screws(ctx: Ctx) {
  const pts: [number, number][] = [
    [-73, -118], [-73, -80], [73, -118], [73, -80], // front strip
    [-70, -68], [-70, 50], [-2, -68], [-2, 50], // well frame
    [8, -70], [42, -70], [42, -46], [72, -55], // right column
    [72, 26], [8, 52], [42, 15], [42, 47],
    [-73, 61], [-73, 116], [17, 61], [37, 116], // AP plate
    [72, 61], [72, 116], [47, 116], // MA plate
  ]
  for (const [x, z] of pts) {
    ctx.save()
    const g = ctx.createRadialGradient(X(x - 0.6), Z(z - 0.6), 0.2 * K, X(x), Z(z), 2.6 * K)
    g.addColorStop(0, '#5a5e64')
    g.addColorStop(1, '#2c2e32')
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.arc(X(x), Z(z), 2.5 * K, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#1a1b1d'
    ctx.beginPath()
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3
      const px = X(x) + Math.cos(a) * 1.0 * K
      const pz = Z(z) + Math.sin(a) * 1.0 * K
      if (i) ctx.lineTo(px, pz)
      else ctx.moveTo(px, pz)
    }
    ctx.closePath()
    ctx.fill()
    ctx.restore()
  }
}

/** Fine speckle so the black anodised plate is not flat. */
function grain(ctx: Ctx) {
  const img = ctx.getImageData(0, 0, W, H)
  const d = img.data
  let s = 1234567
  for (let i = 0; i < d.length; i += 4) {
    s = (s * 1103515245 + 12345) & 0x7fffffff
    const n = ((s >> 16) & 15) - 7
    d[i] = Math.max(0, Math.min(255, d[i] + n))
    d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n))
    d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n))
  }
  ctx.putImageData(img, 0, 0)
}

/** Everything printed on the plate, over its background. */
function drawPanel(ctx: Ctx) {
  frontStrip(ctx)
  wellFrame(ctx)
  rightColumn(ctx)
  aftPanels(ctx)
  screws(ctx)
}

/** The plate's artwork; `lit` draws the legends in dark ink, for while the backlight is on. */
export function panelTexture(lit = false): THREE.CanvasTexture | null {
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const ctx = c.getContext('2d')
  if (!ctx) return null
  ctx.fillStyle = '#26272a'
  ctx.fillRect(0, 0, W, H)
  grain(ctx)
  INK = lit ? LIT_INK : PRINTED_INK
  // the edges glow only as light (the backlight layer), never as paint
  SLOT_EDGE = SLOT_UNLIT
  try {
    drawPanel(ctx)
  } finally {
    INK = PRINTED_INK
    SLOT_EDGE = SLOT_LIT
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 8
  return tex
}

/**
 * What the panel backlight shines through: every legend and symbol, and the lever slots' edges,
 * white on black (an emissive map: body.ts tints it the backlight's green). Drawn by
 * the same code as the artwork, with every colour but those turned black, so the two always line up.
 */
export function panelGlowTexture(which: 'backlight' | 'status' = 'backlight'): THREE.CanvasTexture | null {
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const ctx = c.getContext('2d')
  if (!ctx) return null
  const lit = new Set(which === 'status' ? [STATUS_INK] : [PRINTED_INK, SLOT_LIT])
  const proto = Object.getPrototypeOf(ctx) as object
  for (const prop of ['fillStyle', 'strokeStyle'] as const) {
    const d = Object.getOwnPropertyDescriptor(proto, prop)
    if (!d?.set || !d.get) continue
    Object.defineProperty(ctx, prop, {
      configurable: true,
      get: () => d.get!.call(ctx),
      set: (v: unknown) => d.set!.call(ctx, typeof v === 'string' && lit.has(v) ? '#ffffff' : '#000000'),
    })
  }
  ctx.fillStyle = '#000000'
  ctx.fillRect(0, 0, W, H)
  drawPanel(ctx)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 8
  return tex
}

/** "HOTAS ORION 2" nameplate (front face of the aft bar). */
export function nameplateTexture(): THREE.CanvasTexture | null {
  const c = document.createElement('canvas')
  c.width = 1024
  c.height = 256
  const ctx = c.getContext('2d')
  if (!ctx) return null
  ctx.fillStyle = '#1b1c1e'
  ctx.fillRect(0, 0, 1024, 256)
  ctx.fillStyle = '#e8e8e4'
  // owl-ish logo mark
  ctx.beginPath()
  ctx.ellipse(70, 120, 34, 46, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#1b1c1e'
  ctx.beginPath()
  ctx.arc(58, 105, 9, 0, Math.PI * 2)
  ctx.arc(82, 105, 9, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#e8e8e4'
  ctx.font = 'bold 92px "Arial Narrow", Arial, sans-serif'
  ctx.textBaseline = 'middle'
  ctx.fillText('HOTAS ORION', 130, 112)
  ctx.font = '26px Arial, sans-serif'
  ctx.fillText('MULTIFUNCTION COMBAT THROTTLE', 134, 178)
  // boxed 2
  ctx.lineWidth = 7
  ctx.strokeStyle = '#e8e8e4'
  ctx.strokeRect(745, 58, 92, 110)
  ctx.font = 'bold 92px Arial, sans-serif'
  ctx.textAlign = 'center'
  ctx.fillText('2', 791, 116)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}
