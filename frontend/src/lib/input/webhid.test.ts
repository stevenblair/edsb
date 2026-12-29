import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { HidCollectionLike, HidReportItemLike } from './hid-decode'
import type { InputSnapshot } from './types'
import { STECS_DEVICES } from '../devices/vkb-stecs'
import { WebHidSource } from './webhid'

// A stand-in for navigator.hid with one already-granted stick, so the source can be driven end to
// end (open, input reports, coalesced snapshots) without a browser or the chooser.

const BTN = (n: number) => (0x09 << 16) | n
const item = (p: Partial<HidReportItemLike> & Pick<HidReportItemLike, 'reportSize' | 'reportCount'>): HidReportItemLike => ({
  isAbsolute: true,
  isArray: false,
  isConstant: false,
  isRange: false,
  logicalMinimum: 0,
  logicalMaximum: 1,
  usages: [],
  ...p,
})

/** Report 1: 32 buttons, then undeclared (constant) bytes up to 63 bytes of data, like the real stick. */
const collections: HidCollectionLike[] = [
  {
    usagePage: 1,
    usage: 0x04,
    type: 1,
    children: [],
    inputReports: [
      {
        reportId: 1,
        items: [
          item({ isRange: true, usageMinimum: BTN(1), usageMaximum: BTN(32), reportSize: 1, reportCount: 32 }),
          item({ isConstant: true, reportSize: 8, reportCount: 59 }),
        ],
      },
    ],
  },
]

class FakeDevice extends EventTarget {
  opened = false
  vendorId = 0x231d
  productId = 0x0200
  productName = 'Fake Gladiator'
  collections = collections
  async open() {
    this.opened = true
  }
  async close() {
    this.opened = false
  }
  /** Send report 1 with the given declared buttons down and the A1 click bit set or clear. */
  report(buttons: number[], a1Click: boolean) {
    const bytes = new Uint8Array(63)
    for (const b of buttons) bytes[(b - 1) >> 3] |= 1 << ((b - 1) & 7)
    if (a1Click) bytes[48] |= 0x10
    const e = new Event('inputreport') as Event & { device: FakeDevice; reportId: number; data: DataView }
    e.device = this
    e.reportId = 1
    e.data = new DataView(bytes.buffer)
    this.dispatchEvent(e)
  }
}

class FakeHid extends EventTarget {
  constructor(private dev: FakeDevice) {
    super()
  }
  async getDevices() {
    return [this.dev]
  }
  asked: number[] = []
  async requestDevice(o: { filters: { productId: number }[] }) {
    this.asked = [...new Set(o.filters.map((f) => f.productId))]
    return []
  }
}

describe('WebHidSource', () => {
  let dev: FakeDevice
  beforeEach(() => {
    vi.useFakeTimers()
    dev = new FakeDevice()
    vi.stubGlobal('navigator', { hid: new FakeHid(dev) })
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('reports declared buttons and the undeclared A1 click as a latched state button', async () => {
    const src = new WebHidSource()
    const seen: InputSnapshot[] = []
    src.onSnapshot((s) => seen.push(s))
    const status = await src.start(['231D0200'])
    expect(status.running).toBe(true)
    expect(dev.opened).toBe(true)
    const last = () => seen[seen.length - 1]

    dev.report([1], false)
    vi.advanceTimersByTime(20)
    expect(last().device).toBe('231D0200')
    expect(last().buttons).toEqual([1])

    // a click: the bit pulses for two reports, shorter than one snapshot interval
    dev.report([1], true)
    dev.report([1], true)
    dev.report([1], false)
    vi.advanceTimersByTime(20)
    expect(last().buttons).toEqual([1, 261])

    // nothing new: no further snapshot
    const count = seen.length
    dev.report([1], false)
    vi.advanceTimersByTime(20)
    expect(seen.length).toBe(count)

    // second click latches it off again
    dev.report([], true)
    dev.report([], false)
    vi.advanceTimersByTime(20)
    expect(last().buttons).toEqual([])

    await src.stop()
    expect(dev.opened).toBe(false)
  })

  it('offers every throttle in the chooser while none is granted, and no second stick', async () => {
    const hid = new FakeHid(dev)
    vi.stubGlobal('navigator', { hid, userActivation: { isActive: true } })
    const src = new WebHidSource()
    await src.start(['4098BD64', '231D0200', '231D0201', '231D0204', '231D3201', '231D3200'])
    expect(hid.asked.slice(0, 3)).toEqual([0xbd64, 0x3201, 0x3200])
    expect(hid.asked).toHaveLength(3 + STECS_DEVICES.length)
    for (const id of [0x0200, 0x0201, 0x0204]) expect(hid.asked).not.toContain(id)
    await src.stop()
  })
})
