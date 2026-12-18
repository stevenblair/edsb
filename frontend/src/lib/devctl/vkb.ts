// LEDs of the VKB Gladiator EVO: the "set LEDs" feature report VKBDevCfg itself sends, as
// documented by the pyvkb project (github.com/ventorvar/pyvkb) and the Joystick Gremlin LED
// plugin built on it. Pure: bytes in, bytes out.
//
// The command only changes what the LEDs show until the stick is next powered. Nothing is
// written to the stick's memory: unplug it and its own profile is back in charge.

export const VKB_LED_REPORT_ID = 0x59
export const VKB_LED_REPORT_LEN = 129
const OPCODE = [0x59, 0xa5, 0x0a] as const

/** The stick's three LEDs. */
export const VKB_LED = {
  /** Base, by the cable: blue and red elements. */
  base: 0,
  /** Head of the grip: full colour. */
  rgb: 10,
  /** Head of the grip, by the A1 ministick: red only. */
  hat: 11,
} as const

/**
 * The command needs one entry more than the LEDs it sets: the last entry's mode is not taken
 * (its last byte is also outside the checksum). So a filler entry for an LED that does not exist
 * goes last, as the Joystick Gremlin plugin does.
 */
const FILLER_LED = 99
/** Most real LEDs one command can carry (the stick has three). */
export const VKB_MAX_LEDS = 3

/** Which of the two colours an LED shows: 0 colour 1, 1 colour 2, 2 and 3 alternate, 4 both mixed. */
export type VkbColorMode = 0 | 1 | 2 | 3 | 4
/** 0 off, 1 on, 2 slow blink, 3 fast blink, 4 very fast blink. */
export type VkbLedMode = 0 | 1 | 2 | 3 | 4
/** Red, green, blue, each 0..7 (the stick has eight levels per channel). */
export type VkbColor = [number, number, number]

export interface VkbLed {
  id: number
  colorMode: VkbColorMode
  ledMode: VkbLedMode
  color1: VkbColor
  color2: VkbColor
}

const lvl = (v: number) => Math.max(0, Math.min(7, Math.round(v)))

/** "#rrggbb" or "#rgb" to the stick's eight levels per channel. */
export function vkbColor(hex: string): VkbColor {
  let h = hex.replace(/^#/, '')
  if (h.length === 3) h = [...h].map((c) => c + c).join('')
  if (!/^[0-9a-f]{6}$/i.test(h)) return [0, 0, 0]
  const ch = (i: number) => lvl((parseInt(h.slice(i, i + 2), 16) / 255) * 7)
  return [ch(0), ch(2), ch(4)]
}

/** The stick's levels back to "#rrggbb". */
export function hexColor(c: VkbColor): string {
  return '#' + c.map((v) => Math.round((lvl(v) / 7) * 255).toString(16).padStart(2, '0')).join('')
}

/**
 * One LED as its four bytes: the id, then 24 bits holding eight 3-bit fields (colour mode, LED
 * mode, then blue, green, red of colour 2 and of colour 1, most significant first), stored low
 * byte first.
 */
export function encodeLed(l: VkbLed): [number, number, number, number] {
  const [r1, g1, b1] = l.color1.map(lvl)
  const [r2, g2, b2] = l.color2.map(lvl)
  const v = ((l.colorMode & 7) << 21) | ((l.ledMode & 7) << 18) | (b2 << 15) | (g2 << 12) | (r2 << 9) | (b1 << 6) | (g1 << 3) | r1
  return [l.id & 0xff, v & 0xff, (v >> 8) & 0xff, (v >> 16) & 0xff]
}

export function decodeLed(b: ArrayLike<number>): VkbLed {
  const v = b[1] | (b[2] << 8) | (b[3] << 16)
  const f = (shift: number) => (v >> shift) & 7
  return {
    id: b[0],
    colorMode: Math.min(4, f(21)) as VkbColorMode,
    ledMode: Math.min(4, f(18)) as VkbLedMode,
    color1: [f(0), f(3), f(6)],
    color2: [f(9), f(12), f(15)],
  }
}

/** CRC-16 as the stick expects it: reflected polynomial 0xA001, starting at 0xFFFF. */
export function crc16(bytes: ArrayLike<number>, length = bytes.length): number {
  let crc = 0xffff
  for (let i = 0; i < length; i++) {
    crc ^= bytes[i]
    for (let k = 0; k < 8; k++) crc = crc & 1 ? (crc >> 1) ^ 0xa001 : crc >> 1
  }
  return crc & 0xffff
}

/**
 * The feature report that sets these LEDs (report id first, 129 bytes). LEDs not named keep
 * whatever they were showing. `nonce` is two arbitrary bytes the command carries.
 *
 * Layout: 59 A5 0A, checksum (low byte first), the two nonce bytes, the number of entries, then
 * four bytes per entry, zero-padded. The checksum covers the nonce, the count and three bytes
 * for each entry, counted from the nonce.
 */
export function buildLedReport(leds: readonly VkbLed[], nonce: readonly [number, number] = [0, 0]): Uint8Array {
  if (leds.length > VKB_MAX_LEDS) throw new Error(`At most ${VKB_MAX_LEDS} LEDs can be set at once.`)
  const entries: VkbLed[] = [...leds, { id: FILLER_LED, colorMode: 0, ledMode: 0, color1: [0, 0, 0], color2: [0, 0, 0] }]
  const payload = [nonce[0] & 0xff, nonce[1] & 0xff, entries.length, ...entries.flatMap(encodeLed)]
  const crc = crc16(payload, (entries.length + 1) * 3)
  const out = new Uint8Array(VKB_LED_REPORT_LEN)
  out.set([...OPCODE, crc & 0xff, crc >> 8, ...payload])
  return out
}

/**
 * The LEDs a report holds (the stick's reply to "what was last set"), without the filler entry.
 * Null when the report holds no LED command, as after power-up.
 */
export function parseLedReport(report: ArrayLike<number>): VkbLed[] | null {
  if (report.length < 8 || report[0] !== OPCODE[0] || report[1] !== OPCODE[1] || report[2] !== OPCODE[2]) return null
  const n = report[7]
  const out: VkbLed[] = []
  for (let k = 0; k < n && 8 + 4 * k + 4 <= report.length; k++) {
    const led = decodeLed([report[8 + 4 * k], report[9 + 4 * k], report[10 + 4 * k], report[11 + 4 * k]])
    if (led.id !== FILLER_LED) out.push(led)
  }
  return out
}
