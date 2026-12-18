import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { VENDOR_BITS, VendorState } from './vendor'

const STICK = '231D0200'

/** Report data as WebHID delivers it: no report-id byte. */
function data(bit: boolean, len = 63): DataView {
  const b = new Uint8Array(len)
  if (bit && len > 48) b[48] = 0x10
  return new DataView(b.buffer)
}

describe('VendorState', () => {
  it('latches the stick A1 click: each pulse flips the button', () => {
    const v = new VendorState(STICK)
    expect(v.apply(1, data(false))).toBe(false)
    expect(v.buttons()).toEqual([])
    // one click = a pulse lasting a few reports: on from the first, still on after release
    expect(v.apply(1, data(true))).toBe(true)
    for (const bit of [true, true, false, false]) {
      expect(v.apply(1, data(bit))).toBe(false)
      expect(v.buttons()).toEqual([261])
    }
    // second click latches off
    expect(v.apply(1, data(true))).toBe(true)
    for (const bit of [true, false, false]) {
      v.apply(1, data(bit))
      expect(v.buttons()).toEqual([])
    }
  })

  it('ignores other devices, other report ids and short reports', () => {
    const other = new VendorState('4098BD64')
    expect(other.apply(1, data(true))).toBe(false)
    expect(other.buttons()).toEqual([])

    const v = new VendorState(STICK)
    expect(v.apply(12, data(true))).toBe(false)
    expect(v.apply(1, data(true, 3))).toBe(false)
    expect(v.buttons()).toEqual([])
  })

  it('matches the desktop table: same bit, one byte earlier because WebHID drops the report id', () => {
    // internal/hidinput/vendor.go: {ReportID: 1, Offset: 49, Mask: 0x10, Button: 261, Toggle: true}
    expect(VENDOR_BITS[STICK]).toEqual([{ reportId: 1, offset: 49 - 1, mask: 0x10, button: 261, toggle: true }])
  })

  // Replays a raw recording of the real stick (A1 clicked four times), shared with the Go test
  // internal/hidinput/vendor_test.go.
  const recording = resolve(process.cwd(), '..', 'testdata', 'hid', 'a1-modes.log')
  it('finds the four clicks in the real recording', () => {
    const v = new VendorState(STICK)
    let reports = 0
    let changes = 0
    for (const line of readFileSync(recording, 'utf8').split(/\r?\n/)) {
      const m = /^\s*raw\s+231D0200\s+((?:[0-9A-Fa-f]{2} ?)+)/.exec(line)
      if (!m) continue
      const bytes = m[1].trim().split(/\s+/).map((h) => parseInt(h, 16))
      if (!bytes.length) continue
      reports++
      // the recording has the report id first; WebHID passes it separately
      if (v.apply(bytes[0], new DataView(new Uint8Array(bytes.slice(1)).buffer))) changes++
    }
    expect(reports).toBeGreaterThan(0)
    expect(changes).toBe(4)
    expect(v.buttons()).toEqual([])
  })
})
