import { describe, expect, it } from 'vitest'
import { decodeSteamReport, isSteamControllerName, openSteamPadForTest, steamControllerName, steamStateToPad, webSteamPad } from './steampad'

/** A state report's data as WebHID gives it (without the id byte). */
function data(buttons: number, lt = 0, rt = 0, lx = 0, ly = 0, rx = 0, ry = 0): DataView {
  const v = new DataView(new ArrayBuffer(53))
  v.setUint8(0, 9)
  v.setUint32(1, buttons, true)
  ;[lt, rt, lx, ly, rx, ry].forEach((x, i) => v.setInt16(5 + 2 * i, x, true))
  return v
}

describe('the Steam Controller read directly', () => {
  it('decodes its state the way SDL does (and the desktop reader in Go)', () => {
    expect(decodeSteamReport(0x42, data(0x1, 32767, 0, -32768, 32767, 100, -200))).toEqual({
      state: { buttons: 1, lt: 32767, rt: 0, lx: -32768, ly: 32767, rx: 100, ry: -200 },
    })
    for (const id of [0x45, 0x47]) expect(decodeSteamReport(id, data(2))).toMatchObject({ state: { buttons: 2 } })
    expect(decodeSteamReport(0x79, new DataView(new Uint8Array([2]).buffer))).toEqual({ wireless: true })
    expect(decodeSteamReport(0x46, new DataView(new Uint8Array([1]).buffer))).toEqual({ wireless: false })
    expect(decodeSteamReport(0x43, data(0))).toBeNull()
    expect(decodeSteamReport(0x42, new DataView(new ArrayBuffer(4)))).toBeNull()
  })

  it('reads its motion sensor, as the desktop reader does (steampad_test.go, lyingStill)', () => {
    // A report captured from a cabled controller lying still, face up, without its id byte.
    const bytes = [
      0x9c, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0xf3, 0x00, 0xb5, 0x00, 0x9a, 0xfe, 0x0b, 0x02, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
      0x00, 0x00, 0x00, 0x00, 0x00, 0xad, 0x60, 0x39, 0xbf, 0xb3, 0x00, 0x78, 0xf4, 0xaa, 0x3f, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0xff, 0x7f, 0x00,
      0x00, 0x00, 0x00, 0x00, 0x00,
    ]
    const r = decodeSteamReport(0x42, new DataView(new Uint8Array(bytes).buffer))
    expect(r && 'state' in r && r.state.imu).toEqual({ accel: [179, -2952, 16298], gyro: [0, 1, 0] })
    const p = steamStateToPad((r as { state: Parameters<typeof steamStateToPad>[0] }).state, 'x')
    expect(p.motion).toEqual({ accel: [0.01, -0.18, 0.99], gyro: [0, 0, 0] })
    // A sensor that is off sends zeros: no motion.
    const off = decodeSteamReport(0x42, data(0))
    expect(off && 'state' in off && off.state.imu).toBeUndefined()
    expect(steamStateToPad({ buttons: 0, lt: 0, rt: 0, lx: 0, ly: 0, rx: 0, ry: 0 }, 'x').motion).toBeUndefined()
  })

  it('hands it on as a standard pad: View is Back, Menu is Start, up on a stick is -1 as in the Gamepad API', () => {
    const p = steamStateToPad({ buttons: 0x4000 | 0x40 | 0x80000 | 0x10000, lt: 16384, rt: 0, lx: 0, ly: 32767, rx: 32767, ry: 0 }, 'x')
    const pressed = p.buttons.flatMap((b, i) => (b.pressed ? [i] : []))
    expect(pressed).toEqual([4, 6, 8, 9, 16])
    expect(p.buttons[6].value).toBe(0.5)
    expect(p.axes).toEqual([0, -1, 1, 0])
    expect(p.mapping).toBe('standard')
  })

  it('reads a channel granted through WebHID, the slot in use, until it goes quiet or away', () => {
    let t = 1000
    const dev = Object.assign(new EventTarget(), {
      opened: true,
      vendorId: 0x28de,
      productId: 0x1304,
      collections: [{ usagePage: 0xff00, usage: 1 }],
      open: async () => {},
      close: async () => {},
    })
    openSteamPadForTest(dev, () => t)
    const report = (reportId: number, d: DataView) => dev.dispatchEvent(Object.assign(new Event('inputreport'), { reportId, data: d }))
    expect(webSteamPad(t)).toBeNull()
    report(0x42, data(0x2))
    const p = webSteamPad(t)
    expect(p?.id).toBe(steamControllerName(0x1304))
    expect(isSteamControllerName(p!.id)).toBe(true)
    expect(p?.buttons[1].pressed).toBe(true)
    // Quiet for over a second: gone.
    expect(webSteamPad(t + 1500)).toBeNull()
    // The receiver says the controller disconnected: gone at once.
    t = 5000
    report(0x42, data(0))
    expect(webSteamPad(t)).not.toBeNull()
    report(0x79, new DataView(new Uint8Array([1]).buffer))
    expect(webSteamPad(t)).toBeNull()
  })
})
