import { describe, expect, it } from 'vitest'
import {
  buildLayout,
  decodeReport,
  hatDirs,
  hidSnapshot,
  newHidState,
  normaliseAxis,
  readBits,
  type HidCollectionLike,
  type HidReportItemLike,
} from './hid-decode'

const GD = (u: number) => (0x01 << 16) | u
const BTN = (n: number) => (0x09 << 16) | n

/** Report payload builder: append fields LSB-first, like a HID device does. */
class Bits {
  private bits: number[] = []
  push(value: number, size: number): this {
    let v = value < 0 ? value + 2 ** size : value
    for (let i = 0; i < size; i++) {
      this.bits.push(v % 2)
      v = Math.floor(v / 2)
    }
    return this
  }
  view(): DataView {
    const bytes = new Uint8Array(Math.ceil(this.bits.length / 8))
    this.bits.forEach((b, i) => {
      if (b) bytes[i >> 3] |= 1 << (i & 7)
    })
    return new DataView(bytes.buffer)
  }
}

function item(p: Partial<HidReportItemLike> & Pick<HidReportItemLike, 'reportSize' | 'reportCount'>): HidReportItemLike {
  return { isAbsolute: true, isArray: false, isConstant: false, isRange: false, logicalMinimum: 0, logicalMaximum: 1, usages: [], ...p }
}
const buttons = (lo: number, hi: number) =>
  item({ isRange: true, usageMinimum: BTN(lo), usageMaximum: BTN(hi), reportSize: 1, reportCount: hi - lo + 1 })
const pad = (bits: number) => item({ isConstant: true, reportSize: bits, reportCount: 1 })
const axis = (usage: number, size: number, min: number, max: number) =>
  item({ usages: [GD(usage)], reportSize: size, reportCount: 1, logicalMinimum: min, logicalMaximum: max })
const hat = (min = 0, max = 7, size = 4) => item({ usages: [GD(0x39)], reportSize: size, reportCount: 1, logicalMinimum: min, logicalMaximum: max })

function joystick(reports: { reportId: number; items: HidReportItemLike[] }[], usage = 0x04): HidCollectionLike[] {
  return [{ usagePage: 1, usage, type: 1, children: [], inputReports: reports }]
}

describe('readBits', () => {
  it('reads across byte boundaries LSB first', () => {
    const v = new Bits().push(0b101, 3).push(0x3ff, 10).push(0, 3).view()
    expect(readBits(v, 0, 3)).toBe(5)
    expect(readBits(v, 3, 10)).toBe(1023)
    expect(readBits(v, 13, 3)).toBe(0)
  })
  it('returns 0 past the end of the report', () => {
    expect(readBits(new DataView(new ArrayBuffer(1)), 4, 8)).toBe(0)
  })
  it('handles 32-bit fields without sign trouble', () => {
    const v = new Bits().push(0xffffffff, 32).view()
    expect(readBits(v, 0, 32)).toBe(0xffffffff)
  })
})

describe('buildLayout', () => {
  it('ignores collections that are not joysticks', () => {
    const mouse: HidCollectionLike[] = [{ usagePage: 1, usage: 0x02, inputReports: [{ reportId: 0, items: [buttons(1, 3)] }] }]
    const vendor: HidCollectionLike[] = [{ usagePage: 0xff00, usage: 0x01, inputReports: [{ reportId: 0, items: [buttons(1, 3)] }] }]
    expect(buildLayout(mouse).reports.size).toBe(0)
    expect(buildLayout(vendor).reports.size).toBe(0)
    expect(buildLayout(joystick([{ reportId: 0, items: [buttons(1, 3)] }], 0x05)).buttonCount).toBe(3)
    expect(buildLayout(joystick([{ reportId: 0, items: [buttons(1, 3)] }], 0x08)).buttonCount).toBe(3)
  })

  it('assigns first and second slider-like usages to U and V in descriptor order', () => {
    const l = buildLayout(
      joystick([{ reportId: 0, items: [axis(0x30, 16, 0, 65535), axis(0x37, 16, 0, 65535), axis(0x36, 16, 0, 65535), axis(0x36, 16, 0, 65535)] }]),
    )
    expect(l.axes).toEqual(['Joy_XAxis', 'Joy_UAxis', 'Joy_VAxis'])
  })

  it('reads items from nested collections when the top level carries none', () => {
    const cols: HidCollectionLike[] = [
      {
        usagePage: 1,
        usage: 4,
        inputReports: [],
        children: [{ usagePage: 1, usage: 1, inputReports: [{ reportId: 0, items: [axis(0x30, 8, 0, 255), axis(0x31, 8, 0, 255)] }] }],
      },
    ]
    expect(buildLayout(cols).axes).toEqual(['Joy_XAxis', 'Joy_YAxis'])
  })

  it('does not double count items Chromium lists on both the top level and children', () => {
    const items = [axis(0x30, 8, 0, 255)]
    const cols: HidCollectionLike[] = [
      { usagePage: 1, usage: 4, inputReports: [{ reportId: 0, items }], children: [{ usagePage: 1, usage: 1, inputReports: [{ reportId: 0, items }] }] },
    ]
    const l = buildLayout(cols)
    expect(l.reports.get(0)!.length).toBe(1)
  })
})

describe('decodeReport', () => {
  it('decodes 128 bitfield buttons with constant padding in front', () => {
    const l = buildLayout(joystick([{ reportId: 0, items: [pad(8), buttons(1, 128)] }]))
    expect(l.buttonCount).toBe(128)
    const s = newHidState(l)
    const b = new Bits().push(0xab, 8) // padding garbage must be ignored
    for (let n = 1; n <= 128; n++) b.push(n === 1 || n === 33 || n === 63 || n === 128 ? 1 : 0, 1)
    expect(decodeReport(l, s, 0, b.view())).toBe(true)
    expect(hidSnapshot('X', s, 0).buttons).toEqual([1, 33, 63, 128])
    // Same report again: no change.
    expect(decodeReport(l, s, 0, b.view())).toBe(false)
  })

  it('honours report ids: each report updates only its own fields', () => {
    const l = buildLayout(
      joystick([
        { reportId: 1, items: [buttons(1, 8), axis(0x30, 16, 0, 65535)] },
        { reportId: 2, items: [buttons(65, 72)] },
      ]),
    )
    const s = newHidState(l)
    decodeReport(l, s, 1, new Bits().push(0b00000101, 8).push(65535, 16).view())
    decodeReport(l, s, 2, new Bits().push(0b10000000, 8).view())
    const snap = hidSnapshot('X', s, 5)
    expect(snap.buttons).toEqual([1, 3, 72])
    expect(snap.axes.Joy_XAxis).toBe(1)
    // An unknown report id is ignored.
    expect(decodeReport(l, s, 9, new Bits().push(0xff, 8).view())).toBe(false)
    // Report 1 again releases its buttons without touching report 2's.
    decodeReport(l, s, 1, new Bits().push(0, 8).push(0, 16).view())
    expect(hidSnapshot('X', s, 6).buttons).toEqual([72])
  })

  it('decodes button arrays (slot values index the usage list)', () => {
    const arr = item({ isArray: true, isRange: true, usageMinimum: BTN(1), usageMaximum: BTN(40), reportSize: 8, reportCount: 3, logicalMinimum: 1, logicalMaximum: 40 })
    const l = buildLayout(joystick([{ reportId: 0, items: [arr] }]))
    const s = newHidState(l)
    decodeReport(l, s, 0, new Bits().push(5, 8).push(40, 8).push(0, 8).view())
    expect(hidSnapshot('X', s, 0).buttons).toEqual([5, 40])
    decodeReport(l, s, 0, new Bits().push(40, 8).push(0, 8).push(0, 8).view())
    expect(hidSnapshot('X', s, 0).buttons).toEqual([40])
    decodeReport(l, s, 0, new Bits().push(0, 8).push(0, 8).push(0, 8).view())
    expect(hidSnapshot('X', s, 0).buttons).toEqual([])
  })

  it('normalises 8, 10, 12 and 16-bit unsigned axes', () => {
    const l = buildLayout(
      joystick([{ reportId: 0, items: [axis(0x30, 8, 0, 255), axis(0x31, 10, 0, 1023), axis(0x32, 12, 0, 4095), pad(2), axis(0x35, 16, 0, 65535)] }]),
    )
    const s = newHidState(l)
    decodeReport(l, s, 0, new Bits().push(0, 8).push(1023, 10).push(2048, 12).push(3, 2).push(49152, 16).view())
    expect(s.axes.Joy_XAxis).toBe(-1)
    expect(s.axes.Joy_YAxis).toBe(1)
    expect(s.axes.Joy_ZAxis).toBeCloseTo(0, 3)
    expect(s.axes.Joy_RZAxis).toBeCloseTo(0.5, 3)
  })

  it('sign-extends signed axes', () => {
    const l = buildLayout(joystick([{ reportId: 0, items: [axis(0x30, 16, -32767, 32767), axis(0x31, 8, -127, 127), axis(0x33, 12, -2048, 2047)] }]))
    const s = newHidState(l)
    decodeReport(l, s, 0, new Bits().push(-32767, 16).push(127, 8).push(-1, 12).view())
    expect(s.axes.Joy_XAxis).toBe(-1)
    expect(s.axes.Joy_YAxis).toBe(1)
    expect(s.axes.Joy_RXAxis).toBeCloseTo(0, 2)
    decodeReport(l, s, 0, new Bits().push(0, 16).push(-64, 8).push(-2048, 12).view())
    expect(s.axes.Joy_XAxis).toBeCloseTo(0, 4)
    expect(s.axes.Joy_YAxis).toBeCloseTo(-0.504, 2)
    expect(s.axes.Joy_RXAxis).toBe(-1)
  })

  it('repairs an unsigned maximum encoded as a negative short item', () => {
    // 0..255 declared with a one-byte Logical Maximum 0xFF reads back as -1.
    const l = buildLayout(joystick([{ reportId: 0, items: [axis(0x30, 8, 0, -1)] }]))
    const s = newHidState(l)
    decodeReport(l, s, 0, new Bits().push(255, 8).view())
    expect(s.axes.Joy_XAxis).toBe(1)
    decodeReport(l, s, 0, new Bits().push(0, 8).view())
    expect(s.axes.Joy_XAxis).toBe(-1)
  })

  it('decodes all nine hat states, relative to the logical minimum', () => {
    for (const min of [0, 1]) {
      const l = buildLayout(joystick([{ reportId: 0, items: [hat(min, min + 7), pad(4)] }]))
      expect(l.hasPov).toBe(true)
      const s = newHidState(l)
      const want = [['Up'], ['Up', 'Right'], ['Right'], ['Right', 'Down'], ['Down'], ['Down', 'Left'], ['Left'], ['Left', 'Up']]
      want.forEach((dirs, i) => {
        decodeReport(l, s, 0, new Bits().push(min + i, 4).push(0, 4).view())
        expect(s.pov).toEqual(dirs)
      })
      // Null state: outside the logical range.
      decodeReport(l, s, 0, new Bits().push(min === 0 ? 15 : 0, 4).push(0, 4).view())
      expect(s.pov).toEqual([])
    }
  })

  it('treats two sliders in one item (report count 2, shared usage list) as U and V', () => {
    const two = item({ usages: [GD(0x36), GD(0x36)], reportSize: 16, reportCount: 2, logicalMinimum: 0, logicalMaximum: 65535 })
    const l = buildLayout(joystick([{ reportId: 0, items: [two] }]))
    expect(l.axes).toEqual(['Joy_UAxis', 'Joy_VAxis'])
    const s = newHidState(l)
    decodeReport(l, s, 0, new Bits().push(0, 16).push(65535, 16).view())
    expect(s.axes).toEqual({ Joy_UAxis: -1, Joy_VAxis: 1 })
  })

  it('decodes a realistic VKB-like report: id, 8 axes, hat, 128 buttons', () => {
    const items = [
      axis(0x30, 16, 0, 65535),
      axis(0x31, 16, 0, 65535),
      axis(0x32, 16, 0, 65535),
      axis(0x33, 16, 0, 65535),
      axis(0x34, 16, 0, 65535),
      axis(0x35, 16, 0, 65535),
      axis(0x36, 16, 0, 65535),
      axis(0x37, 16, 0, 65535),
      buttons(1, 128),
      hat(0, 7, 4),
      pad(4),
    ]
    const l = buildLayout(joystick([{ reportId: 1, items }]))
    expect(l.axes).toEqual(['Joy_XAxis', 'Joy_YAxis', 'Joy_ZAxis', 'Joy_RXAxis', 'Joy_RYAxis', 'Joy_RZAxis', 'Joy_UAxis', 'Joy_VAxis'])
    const s = newHidState(l)
    const b = new Bits()
    for (let i = 0; i < 8; i++) b.push(i === 2 ? 65535 : 32768, 16)
    for (let n = 1; n <= 128; n++) b.push(n === 100 ? 1 : 0, 1)
    b.push(2, 4).push(0, 4)
    decodeReport(l, s, 1, b.view())
    const snap = hidSnapshot('231D0200', s, 1)
    expect(snap.buttons).toEqual([100])
    expect(snap.pov).toEqual(['Right'])
    expect(snap.axes.Joy_ZAxis).toBe(1)
    expect(snap.axes.Joy_XAxis).toBeCloseTo(0, 3)
  })
})

describe('helpers', () => {
  it('normaliseAxis clamps and handles degenerate ranges', () => {
    expect(normaliseAxis(5, 0, 0)).toBe(0)
    expect(normaliseAxis(300, 0, 255)).toBe(1)
    expect(normaliseAxis(-5, 0, 255)).toBe(-1)
  })
  it('hatDirs supports 4-way hats', () => {
    expect(hatDirs(1, 0, 3)).toEqual(['Right'])
    expect(hatDirs(4, 0, 3)).toEqual([])
  })
})
