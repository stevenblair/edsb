// Pure HID input-report decoding for joysticks: a parsed report descriptor (as WebHID exposes it in
// `HIDDevice.collections`) becomes a flat field layout, and each input report is decoded bit by bit
// into buttons, axes and a hat. No browser APIs here, so it is fully unit-testable.
//
// Mapping follows DirectInput, which is what Elite Dangerous reads:
//   Button page usage N            -> button N ("Joy_N")
//   Generic Desktop X Y Z Rx Ry Rz -> Joy_XAxis … Joy_RZAxis
//   1st / 2nd Slider|Dial|Wheel    -> Joy_UAxis / Joy_VAxis (descriptor order)
//   Hat switch                     -> POV 1 (first hat only)
import type { InputSnapshot, PovDir } from './types'

// ---- Minimal shapes of the WebHID descriptor objects (lib.dom has no WebHID types) -----------

export interface HidReportItemLike {
  isAbsolute?: boolean
  isArray?: boolean
  isConstant?: boolean
  isRange?: boolean
  /** Extended usages (usagePage << 16 | usageId), one per field; the last repeats. */
  usages?: number[]
  usageMinimum?: number
  usageMaximum?: number
  reportSize: number
  reportCount: number
  logicalMinimum: number
  logicalMaximum: number
}

export interface HidReportInfoLike {
  reportId: number
  items?: HidReportItemLike[]
}

export interface HidCollectionLike {
  usagePage?: number
  usage?: number
  type?: number
  children?: HidCollectionLike[]
  inputReports?: HidReportInfoLike[]
}

// ---- Layout -----------------------------------------------------------------------------------

export const PAGE_GENERIC_DESKTOP = 0x01
export const PAGE_SIMULATION = 0x02
export const PAGE_BUTTON = 0x09
const JOYSTICK_USAGES = new Set([0x04, 0x05, 0x08])

const GD_AXES: Record<number, string> = {
  0x30: 'Joy_XAxis',
  0x31: 'Joy_YAxis',
  0x32: 'Joy_ZAxis',
  0x33: 'Joy_RXAxis',
  0x34: 'Joy_RYAxis',
  0x35: 'Joy_RZAxis',
}
/** Usages DirectInput reports as sliders (U, then V). */
const SLIDER_LIKE = new Set([
  (PAGE_GENERIC_DESKTOP << 16) | 0x36, // Slider
  (PAGE_GENERIC_DESKTOP << 16) | 0x37, // Dial
  (PAGE_GENERIC_DESKTOP << 16) | 0x38, // Wheel
  (PAGE_SIMULATION << 16) | 0xba, // Rudder
  (PAGE_SIMULATION << 16) | 0xbb, // Throttle
  (PAGE_SIMULATION << 16) | 0xc4, // Accelerator
  (PAGE_SIMULATION << 16) | 0xc5, // Brake
])
const HAT = (PAGE_GENERIC_DESKTOP << 16) | 0x39
const SLIDER_KEYS = ['Joy_UAxis', 'Joy_VAxis']

export type HidField =
  /** `count` one-bit (or wider) flags for consecutive button numbers. */
  | { kind: 'buttons'; bit: number; size: number; count: number; buttons: number[] }
  /** `count` slots, each holding an index into `buttons` (relative to logicalMin), 0/out of range = none. */
  | { kind: 'buttonArray'; bit: number; size: number; count: number; min: number; buttons: number[] }
  | { kind: 'axis'; bit: number; size: number; key: string; min: number; max: number; signed: boolean }
  | { kind: 'hat'; bit: number; size: number; min: number; max: number; signed: boolean }

export interface HidLayout {
  /** Fields per report id (0 when the device uses no report ids). */
  reports: Map<number, HidField[]>
  /** Highest button number any field can report. */
  buttonCount: number
  axes: string[]
  hasPov: boolean
}

function usagePage(u: number): number {
  return (u >>> 16) & 0xffff
}

/** The usage list of an item (expanded ranges), extended form. */
function usagesOf(item: HidReportItemLike): number[] {
  if (item.isRange || (!item.usages?.length && item.usageMinimum !== undefined && item.usageMaximum !== undefined)) {
    const lo = item.usageMinimum ?? 0
    const hi = item.usageMaximum ?? lo
    const out: number[] = []
    // A sane cap: nothing here has more than a few hundred usages.
    for (let u = lo; u <= hi && out.length < 1024; u++) out.push(u)
    return out
  }
  return item.usages ?? []
}

/**
 * Logical range as signed numbers. Some descriptors encode an unsigned maximum in too few bytes
 * (0..255 as a one-byte 0xFF, which the HID parser reads as -1); repair that by reading both ends
 * as unsigned in the field's width.
 */
function logicalRange(item: HidReportItemLike): { min: number; max: number; signed: boolean } {
  let min = item.logicalMinimum
  let max = item.logicalMaximum
  if (max < min) {
    const bits = Math.min(32, item.reportSize)
    const mod = 2 ** bits
    if (min < 0) min = ((min % mod) + mod) % mod
    max = ((max % mod) + mod) % mod
    if (max < min) [min, max] = [max, min]
  }
  return { min, max, signed: min < 0 }
}

/** Top-level joystick / game pad / multi-axis collections. */
export function joystickCollections(collections: readonly HidCollectionLike[]): HidCollectionLike[] {
  return collections.filter((c) => c.usagePage === PAGE_GENERIC_DESKTOP && JOYSTICK_USAGES.has(c.usage ?? -1))
}

/**
 * Input report items per report id for one top-level collection. Chromium attaches every item to
 * its top-level collection; other implementations may leave them on nested collections, so when the
 * top level has none for a report id the children are walked depth-first in descriptor order.
 */
function reportItems(top: HidCollectionLike): Map<number, HidReportItemLike[]> {
  const out = new Map<number, HidReportItemLike[]>()
  for (const r of top.inputReports ?? []) out.set(r.reportId, [...(out.get(r.reportId) ?? []), ...(r.items ?? [])])
  const nested = new Map<number, HidReportItemLike[]>()
  const walk = (c: HidCollectionLike) => {
    for (const child of c.children ?? []) {
      for (const r of child.inputReports ?? []) {
        if (out.has(r.reportId)) continue
        nested.set(r.reportId, [...(nested.get(r.reportId) ?? []), ...(r.items ?? [])])
      }
      walk(child)
    }
  }
  walk(top)
  for (const [id, items] of nested) out.set(id, items)
  return out
}

/** Build the decode layout from WebHID collections. Only joystick-class top-level collections count. */
export function buildLayout(collections: readonly HidCollectionLike[]): HidLayout {
  const reports = new Map<number, HidField[]>()
  const axes: string[] = []
  let buttonCount = 0
  let hasPov = false
  let sliders = 0

  for (const top of joystickCollections(collections)) {
    for (const [reportId, items] of reportItems(top)) {
      const fields = reports.get(reportId) ?? []
      reports.set(reportId, fields)
      let bit = 0
      for (const item of items) {
        const size = item.reportSize
        const count = item.reportCount
        const width = size * count
        const at = bit
        bit += width
        if (item.isConstant || size <= 0 || count <= 0) continue
        const usages = usagesOf(item)
        if (!usages.length) continue
        const range = logicalRange(item)

        if (item.isArray) {
          // Array: each slot holds an index into the usage list. Only button arrays matter here.
          const buttons = usages.map((u) => (usagePage(u) === PAGE_BUTTON ? u & 0xffff : 0))
          if (!buttons.some((b) => b > 0)) continue
          fields.push({ kind: 'buttonArray', bit: at, size, count, min: range.min, buttons })
          buttonCount = Math.max(buttonCount, ...buttons)
          continue
        }

        // Variable: one usage per field; when fewer usages than fields, the last one repeats.
        const usageAt = (i: number) => usages[Math.min(i, usages.length - 1)]
        // Consecutive button usages in one item are grouped into one field for speed.
        if (usages.every((u) => usagePage(u) === PAGE_BUTTON)) {
          const buttons: number[] = []
          for (let i = 0; i < count; i++) buttons.push(usageAt(i) & 0xffff)
          fields.push({ kind: 'buttons', bit: at, size, count, buttons })
          buttonCount = Math.max(buttonCount, ...buttons)
          continue
        }
        for (let i = 0; i < count; i++) {
          const u = usageAt(i)
          // A usage list shorter than the field count repeats its last usage only for buttons;
          // a repeated axis usage would be a second copy of the same axis, so skip those.
          if (i >= usages.length && usagePage(u) !== PAGE_BUTTON) break
          const fbit = at + i * size
          const page = usagePage(u)
          if (page === PAGE_BUTTON) {
            fields.push({ kind: 'buttons', bit: fbit, size, count: 1, buttons: [u & 0xffff] })
            buttonCount = Math.max(buttonCount, u & 0xffff)
          } else if (u === HAT) {
            if (hasPov) continue // ED's POV1 only; later hats are ignored
            hasPov = true
            fields.push({ kind: 'hat', bit: fbit, size, ...range })
          } else if (page === PAGE_GENERIC_DESKTOP && GD_AXES[u & 0xffff]) {
            const key = GD_AXES[u & 0xffff]
            if (axes.includes(key)) continue
            axes.push(key)
            fields.push({ kind: 'axis', bit: fbit, size, key, ...range })
          } else if (SLIDER_LIKE.has(u)) {
            if (sliders >= SLIDER_KEYS.length) continue
            const key = SLIDER_KEYS[sliders++]
            axes.push(key)
            fields.push({ kind: 'axis', bit: fbit, size, key, ...range })
          }
        }
      }
    }
  }
  return { reports, buttonCount, axes, hasPov }
}

// ---- Decoding ---------------------------------------------------------------------------------

/** Read `size` bits (LSB first, little-endian) starting at bit `bit`. Unsigned, up to 32 bits. */
export function readBits(view: DataView, bit: number, size: number): number {
  let value = 0
  let got = 0
  let pos = bit
  const end = bit + size
  if (end > view.byteLength * 8) return 0
  while (pos < end) {
    const byte = view.getUint8(pos >> 3)
    const off = pos & 7
    const take = Math.min(8 - off, end - pos)
    const chunk = (byte >> off) & ((1 << take) - 1)
    value += chunk * 2 ** got
    got += take
    pos += take
  }
  return value
}

function readSigned(view: DataView, bit: number, size: number, signed: boolean): number {
  const raw = readBits(view, bit, size)
  if (!signed || size <= 0) return raw
  const half = 2 ** (size - 1)
  return raw >= half ? raw - 2 * half : raw
}

/** Normalise a logical value to -1..1 over [min, max]. */
export function normaliseAxis(v: number, min: number, max: number): number {
  if (max <= min) return 0
  const n = ((v - min) / (max - min)) * 2 - 1
  return n < -1 ? -1 : n > 1 ? 1 : n
}

const POV8: PovDir[][] = [['Up'], ['Up', 'Right'], ['Right'], ['Right', 'Down'], ['Down'], ['Down', 'Left'], ['Left'], ['Left', 'Up']]
const POV4: PovDir[][] = [['Up'], ['Right'], ['Down'], ['Left']]
const CENTRED: PovDir[] = []

/** Hat value (relative to its logical minimum) to directions. Out of range = centred. */
export function hatDirs(v: number, min: number, max: number): PovDir[] {
  const positions = max - min + 1
  const i = v - min
  if (v < min || v > max || i < 0) return CENTRED
  if (positions === 4) return POV4[i] ?? CENTRED
  if (positions === 8) return POV8[i] ?? CENTRED
  // Unusual resolutions (e.g. 0..35 in 10° steps): scale to eight sectors.
  if (positions > 8) return POV8[Math.round((i * 8) / positions) % 8] ?? CENTRED
  return CENTRED
}

/** Mutable decoded state of one device; reports update the parts they carry. */
export interface HidState {
  /** pressed[n] = 1 when button n is down (index 0 unused). */
  pressed: Uint8Array
  axes: Record<string, number>
  pov: PovDir[]
}

export function newHidState(layout: HidLayout): HidState {
  const axes: Record<string, number> = {}
  for (const k of layout.axes) axes[k] = 0
  return { pressed: new Uint8Array(Math.max(129, layout.buttonCount + 1)), axes, pov: CENTRED }
}

/**
 * Decode one input report into `state`. `view` is the report payload without the report id byte
 * (as WebHID delivers it). Returns true when anything changed.
 */
export function decodeReport(layout: HidLayout, state: HidState, reportId: number, view: DataView): boolean {
  const fields = layout.reports.get(reportId)
  if (!fields) return false
  let changed = false
  for (const f of fields) {
    switch (f.kind) {
      case 'buttons':
        for (let i = 0; i < f.count; i++) {
          const n = f.buttons[i]
          if (!n || n >= state.pressed.length) continue
          const on = readBits(view, f.bit + i * f.size, f.size) ? 1 : 0
          if (state.pressed[n] !== on) {
            state.pressed[n] = on
            changed = true
          }
        }
        break
      case 'buttonArray': {
        // Which of this array's buttons are named in its slots now.
        const now = new Set<number>()
        for (let i = 0; i < f.count; i++) {
          const v = readBits(view, f.bit + i * f.size, f.size)
          const n = f.buttons[v - f.min]
          if (n) now.add(n)
        }
        for (const n of f.buttons) {
          if (!n || n >= state.pressed.length) continue
          const on = now.has(n) ? 1 : 0
          if (state.pressed[n] !== on) {
            state.pressed[n] = on
            changed = true
          }
        }
        break
      }
      case 'axis': {
        const v = normaliseAxis(readSigned(view, f.bit, f.size, f.signed), f.min, f.max)
        if (state.axes[f.key] !== v) {
          state.axes[f.key] = v
          changed = true
        }
        break
      }
      case 'hat': {
        const dirs = hatDirs(readSigned(view, f.bit, f.size, f.signed), f.min, f.max)
        if (dirs !== state.pov) {
          state.pov = dirs
          changed = true
        }
        break
      }
    }
  }
  return changed
}

/** Snapshot of the decoded state (new arrays; call at most once per emitted update). */
export function hidSnapshot(device: string, state: HidState, t: number): InputSnapshot {
  const buttons: number[] = []
  for (let n = 1; n < state.pressed.length; n++) if (state.pressed[n]) buttons.push(n)
  return { device, buttons, axes: { ...state.axes }, pov: [...state.pov], t }
}
