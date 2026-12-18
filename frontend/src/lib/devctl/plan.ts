// What the user asked the devices to show, and the reports that make it so. Pure.
import { VKB_LED, vkbColor, type VkbLed, type VkbLedMode } from './vkb'
import { lightReport } from './winwing'

/** How one of the stick's LEDs should look. "own" leaves it to the stick's own profile. */
export type LedLook = 'own' | 'off' | 'on' | 'slow' | 'fast' | 'flash'
export const LED_LOOKS: { id: LedLook; label: string }[] = [
  { id: 'own', label: 'Stick’s own setting' },
  { id: 'off', label: 'Off' },
  { id: 'on', label: 'On' },
  { id: 'slow', label: 'Slow blink' },
  { id: 'fast', label: 'Fast blink' },
  { id: 'flash', label: 'Flashing' },
]
const MODE: Record<Exclude<LedLook, 'own'>, VkbLedMode> = { off: 0, on: 1, slow: 2, fast: 3, flash: 4 }

export interface StickLed {
  look: LedLook
  /** "#rrggbb". The stick shows eight levels per channel. */
  color: string
}

export type StickLedName = keyof typeof VKB_LED

export interface DeviceSettings {
  /** Send these again whenever the app starts (the devices forget them when unplugged). */
  applyOnStart: boolean
  stick: Record<StickLedName, StickLed>
  throttle: {
    /** Panel backlight 0..255; null leaves it as it is. */
    backlight: number | null
    /** A/A and A/G button lights; null leaves them as they are. */
    aa: boolean | null
    ag: boolean | null
  }
}

export function defaultSettings(): DeviceSettings {
  return {
    applyOnStart: true,
    stick: {
      base: { look: 'own', color: '#0000ff' },
      rgb: { look: 'own', color: '#ff8a1f' },
      hat: { look: 'own', color: '#ff0000' },
    },
    throttle: { backlight: null, aa: null, ag: null },
  }
}

const isLook = (v: unknown): v is LedLook => typeof v === 'string' && LED_LOOKS.some((l) => l.id === v)
const isColor = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)

/** Settings from storage: anything missing or malformed falls back to the default. */
export function readSettings(raw: unknown): DeviceSettings {
  const d = defaultSettings()
  if (!raw || typeof raw !== 'object') return d
  const r = raw as Record<string, unknown>
  if (typeof r.applyOnStart === 'boolean') d.applyOnStart = r.applyOnStart
  const stick = (r.stick ?? {}) as Record<string, { look?: unknown; color?: unknown } | undefined>
  for (const name of Object.keys(d.stick) as StickLedName[]) {
    const s = stick[name]
    if (isLook(s?.look)) d.stick[name].look = s.look
    if (isColor(s?.color)) d.stick[name].color = s.color.toLowerCase()
  }
  const t = (r.throttle ?? {}) as Record<string, unknown>
  if (typeof t.backlight === 'number' && Number.isFinite(t.backlight)) d.throttle.backlight = Math.max(0, Math.min(255, Math.round(t.backlight)))
  if (typeof t.aa === 'boolean') d.throttle.aa = t.aa
  if (typeof t.ag === 'boolean') d.throttle.ag = t.ag
  return d
}

/** The stick LEDs to set: only those not left to the stick's own profile. */
export function stickLeds(stick: DeviceSettings['stick']): VkbLed[] {
  const out: VkbLed[] = []
  for (const name of Object.keys(VKB_LED) as StickLedName[]) {
    const s = stick[name]
    if (s.look === 'own') continue
    out.push({ id: VKB_LED[name], colorMode: 0, ledMode: MODE[s.look], color1: vkbColor(s.color), color2: [0, 0, 0] })
  }
  return out
}

/** The throttle reports for what has been set, in a fixed order. */
export function throttleReports(t: DeviceSettings['throttle']): Uint8Array[] {
  const out: Uint8Array[] = []
  if (t.backlight !== null) out.push(lightReport('backlight', t.backlight))
  if (t.aa !== null) out.push(lightReport('aa', t.aa ? 1 : 0))
  if (t.ag !== null) out.push(lightReport('ag', t.ag ? 1 : 0))
  return out
}

/** True when the user has set anything at all (so there is something to send at start). */
export function hasStickSettings(s: DeviceSettings): boolean {
  return Object.values(s.stick).some((l) => l.look !== 'own')
}
export function hasThrottleSettings(s: DeviceSettings): boolean {
  return s.throttle.backlight !== null || s.throttle.aa !== null || s.throttle.ag !== null
}
