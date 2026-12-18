import { describe, expect, it } from 'vitest'
import { defaultSettings, hasStickSettings, hasThrottleSettings, readSettings, stickLeds, throttleReports } from './plan'
import { VKB_LED, VKB_LED_REPORT_LEN, buildLedReport, crc16, decodeLed, encodeLed, hexColor, parseLedReport, vkbColor, type VkbLed } from './vkb'
import { lightReport, motorReport } from './winwing'

const hex = (b: ArrayLike<number>) => Array.from(b, (v) => v.toString(16).padStart(2, '0')).join(' ')
const led = (over: Partial<VkbLed> = {}): VkbLed => ({ id: 10, colorMode: 0, ledMode: 1, color1: [7, 0, 0], color2: [0, 0, 0], ...over })

describe('VKB LED entries', () => {
  it('packs the documented example: LED 10, steady, full red', () => {
    expect(hex(encodeLed(led()))).toBe('0a 07 00 04')
  })

  it('places every field where the stick reads it', () => {
    // colour 1 green and blue, colour 2 red, colour mode 4, LED mode 3
    const bytes = encodeLed(led({ id: 11, colorMode: 4, ledMode: 3, color1: [0, 7, 7], color2: [7, 0, 0] }))
    // r1=0, g1=7 (bits 3-5), b1=7 (bits 6-8), r2=7 (bits 9-11), mode 3 (bits 18-20), colour mode 4 (bits 21-23)
    const v = (0 << 0) | (7 << 3) | (7 << 6) | (7 << 9) | (3 << 18) | (4 << 21)
    expect(bytes).toEqual([11, v & 0xff, (v >> 8) & 0xff, (v >> 16) & 0xff])
  })

  it('round-trips', () => {
    const l = led({ id: 0, colorMode: 2, ledMode: 4, color1: [1, 2, 3], color2: [4, 5, 6] })
    expect(decodeLed(encodeLed(l))).toEqual(l)
  })

  it('converts colours to the stick’s eight levels and back', () => {
    expect(vkbColor('#ff0000')).toEqual([7, 0, 0])
    expect(vkbColor('#f80')).toEqual([7, 4, 0])
    expect(vkbColor('nonsense')).toEqual([0, 0, 0])
    expect(hexColor([7, 0, 4])).toBe('#ff0092')
    for (const c of ['#000000', '#ffffff', '#ff00ff']) expect(hexColor(vkbColor(c))).toBe(c)
  })
})

describe('VKB LED report', () => {
  it('has the standard CRC-16 (Modbus) of a known string', () => {
    expect(crc16(Array.from('123456789', (c) => c.charCodeAt(0)))).toBe(0x4b37)
  })

  it('is laid out as the stick expects', () => {
    const r = buildLedReport([led()], [0x12, 0x34])
    expect(r).toHaveLength(VKB_LED_REPORT_LEN)
    expect(hex(r.slice(0, 3))).toBe('59 a5 0a')
    expect(hex(r.slice(5, 8))).toBe('12 34 02') // nonce, then two entries: the LED and the filler
    expect(hex(r.slice(8, 16))).toBe('0a 07 00 04 63 00 00 00')
    expect(r.slice(16).every((b) => b === 0)).toBe(true)
    // Checksum, low byte first, over the nonce, the count and three bytes per entry.
    const crc = crc16(r.slice(5, 5 + 9))
    expect([r[3], r[4]]).toEqual([crc & 0xff, crc >> 8])
  })

  it('reads back the LEDs it was built from, without the filler', () => {
    const leds = [led({ id: VKB_LED.base, color1: [0, 0, 7] }), led({ id: VKB_LED.rgb, ledMode: 2 }), led({ id: VKB_LED.hat, ledMode: 0 })]
    expect(parseLedReport(buildLedReport(leds))).toEqual(leds)
    expect(parseLedReport(buildLedReport([]))).toEqual([])
  })

  it('reads a stick that has been told nothing as "nothing set"', () => {
    const fresh = new Uint8Array(VKB_LED_REPORT_LEN)
    fresh[0] = 0x59
    expect(parseLedReport(fresh)).toBeNull()
  })

  it('refuses more LEDs than one command carries', () => {
    expect(() => buildLedReport([led(), led(), led(), led()])).toThrow()
  })
})

describe('WinWing reports', () => {
  it('match the reports the Linux driver sends', () => {
    expect(hex(lightReport('backlight', 128))).toBe('02 60 be 00 00 03 49 00 80 00 00 00 00 00')
    expect(hex(lightReport('aa', 1))).toBe('02 60 be 00 00 03 49 01 01 00 00 00 00 00')
    expect(hex(lightReport('ag', 0))).toBe('02 60 be 00 00 03 49 02 00 00 00 00 00 00')
    expect(hex(motorReport('left', 255))).toBe('02 01 bf 00 00 03 49 00 ff 00 00 00 00 00')
  })

  it('address the F-15EX right handle at 02, where it answers (03, as in the Linux driver, does nothing on it)', () => {
    expect(hex(motorReport('right', 160))).toBe('02 02 bf 00 00 03 49 00 a0 00 00 00 00 00')
    expect(hex(motorReport('right', 0))).toBe('02 02 bf 00 00 03 49 00 00 00 00 00 00 00')
  })

  it('keep values in range', () => {
    expect(lightReport('backlight', 999)[8]).toBe(255)
    expect(lightReport('backlight', -5)[8]).toBe(0)
    expect(lightReport('aa', 77)[8]).toBe(1)
    expect(motorReport('left', 300)[8]).toBe(255)
  })
})

describe('settings', () => {
  it('start with nothing to send', () => {
    const s = defaultSettings()
    expect(stickLeds(s.stick)).toEqual([])
    expect(throttleReports(s.throttle)).toEqual([])
    expect(hasStickSettings(s) || hasThrottleSettings(s)).toBe(false)
    expect(s.applyOnStart).toBe(true)
  })

  it('send only what was set', () => {
    const s = defaultSettings()
    s.stick.rgb = { look: 'slow', color: '#00ff00' }
    s.throttle.backlight = 40
    s.throttle.ag = true
    expect(stickLeds(s.stick)).toEqual([{ id: VKB_LED.rgb, colorMode: 0, ledMode: 2, color1: [0, 7, 0], color2: [0, 0, 0] }])
    expect(throttleReports(s.throttle).map(hex)).toEqual([hex(lightReport('backlight', 40)), hex(lightReport('ag', 1))])
    expect(hasStickSettings(s) && hasThrottleSettings(s)).toBe(true)
  })

  it('survive storage: good values are kept, bad ones fall back', () => {
    const s = defaultSettings()
    s.stick.base = { look: 'on', color: '#ff0000' }
    s.throttle.aa = false
    expect(readSettings(JSON.parse(JSON.stringify(s)))).toEqual(s)

    const odd = readSettings({ applyOnStart: 'yes', stick: { rgb: { look: 'disco', color: 'red' } }, throttle: { backlight: 900, aa: 1 } })
    expect(odd.applyOnStart).toBe(true)
    expect(odd.stick.rgb).toEqual(defaultSettings().stick.rgb)
    expect(odd.throttle).toEqual({ backlight: 255, aa: null, ag: null })
    expect(readSettings(null)).toEqual(defaultSettings())
  })
})
