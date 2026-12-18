// The Steam Controller (2026) read directly, for when the page cannot see it as a game controller:
// outside a game started from Steam, Windows shows the controller only as a mouse, a keyboard and
// a vendor-defined channel, which the Gamepad API never offers. Two readers of that channel:
//
//   - the desktop app's own (Go: internal/steampad), which sends the state as a standard-layout
//     gamepad ("steampad:state" events);
//   - on the website, WebHID (Chrome, Edge): the player grants the controller once through the
//     browser's chooser (connectSteamPad, from a click), after which it opens by itself.
//
// Either way the state is handed to the pad reader (pad.ts) beside the browser's own pads. The
// report format is SDL's (src/joystick/hidapi/SDL_hidapi_steam_triton.c, zlib licence, Valve);
// see internal/steampad/steampad.go, which this mirrors. Nothing is ever sent to the controller.
import { EventsOn } from '../../../wailsjs/runtime/runtime'
import type { Motion } from './tilt'

/** What the pad reader needs of a pad (pad.ts PadLike; repeated here so the two modules do not import each other). */
export interface SteamPad {
  readonly connected: boolean
  readonly mapping: string
  readonly id: string
  readonly buttons: readonly { readonly pressed: boolean; readonly value: number }[]
  readonly axes: readonly number[]
  /** The motion sensor's reading, when the controller reports one (tilt.ts). */
  readonly motion?: Motion
}

export const STEAMPAD_EVENT = 'steampad:state'

/** Valve's vendor id and the Steam Controller (2026) product ids: cable, Bluetooth, two wireless receivers. */
export const VALVE = 0x28de
export const STEAM_PIDS = [0x1302, 0x1303, 0x1304, 0x1305] as const

/** The controller's vendor channel, where its state arrives. */
const VENDOR_PAGE = 0xff00
const VENDOR_USAGE = 0x0001

/** A Steam Controller is named this way by both readers (and so recognised by the rig). */
export function steamControllerName(pid: number): string {
  return `Steam Controller (Valve 28DE:${pid.toString(16).toUpperCase().padStart(4, '0')})`
}

export function isSteamControllerName(name: string): boolean {
  return /^Steam Controller\b/.test(name)
}

// ---- decoding (internal/steampad/steampad.go) -------------------------------------------------

const ID_STATE = 0x42
const ID_STATE_BLE = 0x45
const ID_WIRELESS_X = 0x46
const ID_STATE_TIMESTAMP = 0x47
const ID_WIRELESS = 0x79

/** The Gamepad API's standard layout by index, as bits of the state report (6 and 7, the triggers, carry values). */
const STANDARD_BITS: readonly number[] = [
  0x00000001, // 0 A
  0x00000002, // 1 B
  0x00000004, // 2 X
  0x00000008, // 3 Y
  0x00080000, // 4 left bumper
  0x00000200, // 5 right bumper
  0, // 6 left trigger
  0, // 7 right trigger
  0x00004000, // 8 Back: the left-hand (View) button, SDL's "menu" bit
  0x00000040, // 9 Start: the right-hand (Menu) button, SDL's "view" bit
  0x00008000, // 10 left stick click
  0x00000020, // 11 right stick click
  0x00002000, // 12 D-pad up
  0x00000400, // 13 D-pad down
  0x00001000, // 14 D-pad left
  0x00000800, // 15 D-pad right
  0x00010000, // 16 the Steam button
  // After the standard ones, the grip buttons (input/pad.ts, STEAM_GRIP_BUTTONS):
  0x00020000, // 17 L4
  0x00040000, // 18 L5
  0x00000080, // 19 R4
  0x00000100, // 20 R5
  0x00000010, // 21 Quick Access (…): the model only (STEAM_EXTRA_BUTTONS)
]

export interface SteamState {
  buttons: number
  lt: number
  rt: number
  lx: number
  ly: number
  rx: number
  ry: number
  /** The motion sensor, raw (accel 16384 = 1 g, gyro 32768 = 2000 degrees a second); absent when it is off. */
  imu?: { accel: [number, number, number]; gyro: [number, number, number] }
}

export type SteamReport = { state: SteamState } | { wireless: boolean } | null

/**
 * One input report. `data` is the report without its id byte (as WebHID gives it): sequence (1),
 * buttons (u32), triggers (2 x i16), sticks (4 x i16), little-endian; then the trackpads and the
 * motion sensor, whose accel x, y, z start at 33 and gyro x, y, z at 39 (in the timestamped report
 * too: its pads move by two bytes and its sensor timestamp is two bytes shorter).
 */
export function decodeSteamReport(reportId: number, data: DataView): SteamReport {
  if (reportId === ID_STATE || reportId === ID_STATE_BLE || reportId === ID_STATE_TIMESTAMP) {
    if (data.byteLength < 17) return null
    const i16 = (o: number) => data.getInt16(o, true)
    const state: SteamState = { buttons: data.getUint32(1, true), lt: i16(5), rt: i16(7), lx: i16(9), ly: i16(11), rx: i16(13), ry: i16(15) }
    if (data.byteLength >= 45) {
      const accel: [number, number, number] = [i16(33), i16(35), i16(37)]
      // All zero: the sensor is off (a still controller always feels gravity).
      if (accel.some((v) => v !== 0)) state.imu = { accel, gyro: [i16(39), i16(41), i16(43)] }
    }
    return { state }
  }
  if ((reportId === ID_WIRELESS || reportId === ID_WIRELESS_X) && data.byteLength >= 1) {
    const s = data.getUint8(0)
    if (s === 2) return { wireless: true }
    if (s === 1) return { wireless: false }
  }
  return null
}

const round3 = (v: number) => Math.round(v * 1000) / 1000

/** A state as the Gamepad API would give it: stick Y down as +1 (the controller reports up as +), triggers 0..1. */
export function steamStateToPad(s: SteamState, id: string): SteamPad {
  const axis = (v: number) => round3(Math.max(-1, Math.min(1, v / 32767)))
  const trig = (v: number) => round3(Math.max(0, Math.min(1, v / 32767)))
  const buttons = STANDARD_BITS.map((bit) => ({ pressed: bit !== 0 && (s.buttons & bit) !== 0, value: bit !== 0 && (s.buttons & bit) !== 0 ? 1 : 0 }))
  const lt = trig(s.lt)
  const rt = trig(s.rt)
  buttons[6] = { pressed: lt > 0.1, value: lt }
  buttons[7] = { pressed: rt > 0.1, value: rt }
  const pad = { id, mapping: 'standard', connected: true, buttons, axes: [axis(s.lx), -axis(s.ly) || 0, axis(s.rx), -axis(s.ry) || 0] }
  return s.imu ? { ...pad, motion: steamMotion(s.imu) } : pad
}

/** The motion sensor's raw reading in g and degrees per second, rounded as the desktop app rounds it (steampad.go MotionOf). */
export function steamMotion(imu: NonNullable<SteamState['imu']>): Motion {
  const g = (v: number) => Math.round((v / 16384) * 100) / 100 || 0
  const dps = (v: number) => Math.round((v / 32768) * 2000) || 0
  return { accel: [g(imu.accel[0]), g(imu.accel[1]), g(imu.accel[2])], gyro: [dps(imu.gyro[0]), dps(imu.gyro[1]), dps(imu.gyro[2])] }
}

// ---- the desktop app's reader ----------------------------------------------------------------

interface GoSteamApi {
  StartSteamPad?: () => Promise<void>
  StopSteamPad?: () => Promise<void>
}

function goApp(): GoSteamApi | null {
  if (typeof window === 'undefined') return null
  const w = window as unknown as { go?: { main?: { App?: GoSteamApi } } }
  return w.go?.main?.App ?? null
}

/** The desktop app can read Steam Controllers itself. */
function desktopReader(): GoSteamApi | null {
  const a = goApp()
  return a && typeof a.StartSteamPad === 'function' && typeof a.StopSteamPad === 'function' ? a : null
}

let fromGo: SteamPad | null = null
let off: (() => void) | null = null

/** Take in one state from Go (exported for tests). */
export function takeSteamPad(p: SteamPad | null): void {
  fromGo = p && p.connected ? p : null
}

// ---- WebHID (the website) -------------------------------------------------------------------

interface HIDCollection {
  usagePage?: number
  usage?: number
}
interface HIDDeviceLike extends EventTarget {
  opened: boolean
  vendorId: number
  productId: number
  collections?: HIDCollection[]
  open(): Promise<void>
  close(): Promise<void>
}
interface HIDLike extends EventTarget {
  getDevices(): Promise<HIDDeviceLike[]>
  requestDevice(o: { filters: { vendorId: number; productId: number; usagePage: number; usage: number }[] }): Promise<HIDDeviceLike[]>
}

function hid(): HIDLike | null {
  if (typeof navigator === 'undefined') return null
  const h = (navigator as unknown as { hid?: HIDLike }).hid
  return h && (typeof isSecureContext === 'undefined' || isSecureContext) ? h : null
}

const isSteamChannel = (d: HIDDeviceLike) =>
  d.vendorId === VALVE &&
  (STEAM_PIDS as readonly number[]).includes(d.productId) &&
  (d.collections ?? []).some((c) => c.usagePage === VENDOR_PAGE && c.usage === VENDOR_USAGE)

/** One opened channel: a cabled controller, or one of a receiver's controller slots. */
interface WebSlot {
  pid: number
  state: SteamState | null
  at: number
  gone: boolean
  onReport: (e: Event) => void
}

const slots = new Map<HIDDeviceLike, WebSlot>()
let webOn = false
let webWired = false
/** A state counts for this long after it arrived (the controller reports many times a second). */
const SILENT_MS = 1000

function openWeb(d: HIDDeviceLike, now: () => number = Date.now): void {
  if (slots.has(d) || !isSteamChannel(d)) return
  const slot: WebSlot = {
    pid: d.productId,
    state: null,
    at: 0,
    gone: false,
    onReport: (e) => {
      const ev = e as Event & { reportId: number; data: DataView }
      const r = decodeSteamReport(ev.reportId, ev.data)
      if (!r) return
      if ('state' in r) {
        slot.state = r.state
        slot.at = now()
        slot.gone = false
      } else slot.gone = !r.wireless
    },
  }
  slots.set(d, slot)
  d.addEventListener('inputreport', slot.onReport)
  if (!d.opened)
    d.open().catch(() => {
      d.removeEventListener('inputreport', slot.onReport)
      slots.delete(d)
    })
}

function closeWeb(d: HIDDeviceLike): void {
  const s = slots.get(d)
  if (!s) return
  d.removeEventListener('inputreport', s.onReport)
  slots.delete(d)
  d.close().catch(() => {})
}

async function startWeb(): Promise<void> {
  const h = hid()
  if (!h) return
  webOn = true
  if (!webWired) {
    webWired = true
    h.addEventListener('connect', (e) => {
      if (webOn) openWeb((e as Event & { device: HIDDeviceLike }).device)
    })
    h.addEventListener('disconnect', (e) => closeWeb((e as Event & { device: HIDDeviceLike }).device))
  }
  try {
    for (const d of await h.getDevices()) if (webOn) openWeb(d)
  } catch {
    // Nothing granted yet.
  }
}

function stopWeb(): void {
  webOn = false
  for (const d of [...slots.keys()]) closeWeb(d)
}

/** The website can read a Steam Controller (WebHID, outside the desktop app). */
export function webSteamPadAvailable(): boolean {
  return !goApp() && !!hid()
}

/**
 * From a click: the browser's chooser, showing only the Steam Controller's channel (by cable or
 * through its receiver). Granted once, it opens by itself from then on. True when one was chosen.
 */
export async function connectSteamPad(): Promise<boolean> {
  const h = hid()
  if (!h) return false
  const filters = STEAM_PIDS.map((productId) => ({ vendorId: VALVE, productId, usagePage: VENDOR_PAGE, usage: VENDOR_USAGE }))
  let chosen: HIDDeviceLike[] = []
  try {
    chosen = await h.requestDevice({ filters })
  } catch {
    return false
  }
  // A receiver is several devices (one per controller slot): open every granted one.
  await startWeb()
  return chosen.length > 0
}

/** The slot in use: the one that reported last, lately (exported for tests). */
export function webSteamPad(now = Date.now()): SteamPad | null {
  let best: WebSlot | null = null
  for (const s of slots.values()) if (s.state && !s.gone && now - s.at < SILENT_MS && (!best || s.at > best.at)) best = s
  return best?.state ? steamStateToPad(best.state, steamControllerName(best.pid)) : null
}

/** On the website: how many of the controller's channels this page has opened, and whether one is reporting. */
export function webSteamStatus(now = Date.now()): { open: number; reporting: boolean } {
  let reporting = false
  for (const s of slots.values()) if (s.state && !s.gone && now - s.at < SILENT_MS) reporting = true
  return { open: slots.size, reporting }
}

/** For tests: open a fake WebHID device as if granted. */
export function openSteamPadForTest(d: EventTarget & Partial<HIDDeviceLike>, now?: () => number): void {
  openWeb(d as HIDDeviceLike, now)
}

// ---- both ---------------------------------------------------------------------------------

/** The page can read a Steam Controller itself (the desktop app, or WebHID on the website). */
export function steamPadReaderAvailable(): boolean {
  return !!desktopReader() || webSteamPadAvailable()
}

/** The Steam Controller read directly, if one is connected and being read. */
export function steamPads(): readonly SteamPad[] {
  const p = fromGo ?? webSteamPad()
  return p ? [p] : []
}

/** Start reading Steam Controllers: the desktop app's reader, or the granted ones through WebHID. */
export function startSteamPad(): void {
  const a = desktopReader()
  if (a) {
    if (!off) off = EventsOn(STEAMPAD_EVENT, (p: SteamPad) => takeSteamPad(p))
    void a.StartSteamPad!().catch(() => {})
    return
  }
  void startWeb()
}

/** Stop reading them. */
export function stopSteamPad(): void {
  const a = desktopReader()
  if (a) {
    void a.StopSteamPad!().catch(() => {})
    off?.()
    off = null
    fromGo = null
    return
  }
  stopWeb()
}
