// Lights and handle vibration of the WinWing Orion Throttle Base II with F-15EX grips: the
// output reports the Linux kernel's hid-winwing driver sends (drivers/hid/hid-winwing.c), which
// were captured from WinWing's own software, with the right handle's address corrected for the
// F-15EX grips. Pure: values in, bytes out.
//
// Nothing here is stored on the throttle: it forgets all of it when it loses power.

export const WINWING_REPORT_LEN = 14

/** The lights the throttle base has. */
export const WINWING_LIGHT = {
  /** Panel backlight, 0 (off) to 255. */
  backlight: 0,
  /** The A/A button's light, on or off. */
  aa: 1,
  /** The A/G button's light, on or off. */
  ag: 2,
} as const

export type WinwingLight = keyof typeof WINWING_LIGHT
/** The vibration motor in each handle. */
export type WinwingMotor = 'left' | 'right'

/**
 * Each handle's address. The Linux driver has the right handle at 0x03; the F-15EX right handle
 * ignores that and answers at 0x02 (found by trying on the author's unit).
 */
const MOTOR_HANDLE: Record<WinwingMotor, number> = { left: 0x01, right: 0x02 }

function report(a: number, b: number, n: number, value: number): Uint8Array {
  return Uint8Array.from([0x02, a, b, 0x00, 0x00, 0x03, 0x49, n, value, 0, 0, 0, 0, 0])
}

const byte = (v: number) => Math.max(0, Math.min(255, Math.round(v)))

/** Sets one light. The backlight takes 0..255; the two button lights are off (0) or on (anything else). */
export function lightReport(light: WinwingLight, value: number): Uint8Array {
  return report(0x60, 0xbe, WINWING_LIGHT[light], light === 'backlight' ? byte(value) : value ? 1 : 0)
}

/** Runs a handle's motor at a strength of 0 (stopped) to 255. It keeps running until told to stop. */
export function motorReport(motor: WinwingMotor, strength: number): Uint8Array {
  return report(MOTOR_HANDLE[motor], 0xbf, 0, byte(strength))
}
