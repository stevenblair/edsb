// How a report reaches a device: through the desktop app (Go checks every report again before
// it goes out, see internal/devctl), or straight from the browser over WebHID.
import { DeviceControlStatus, DeviceReadLEDs, DeviceSend } from '../../../wailsjs/go/main/App'
import { desktopAvailable } from '../backend/desktop'
import { VKB_LED_REPORT_ID } from './vkb'

export const STICK = '231D0200'
export const THROTTLE = '4098BD64'

export type ReportKind = 'feature' | 'output'

export interface Transport {
  readonly kind: 'desktop' | 'webhid'
  /** Which of the devices can be reached right now, by ED device id. Sends nothing. */
  status(): Promise<Record<string, boolean>>
  /** Sends one report; `data` starts with the report id. */
  send(device: string, kind: ReportKind, data: Uint8Array): Promise<void>
  /** The stick's LED report (what was last set from outside), report id first. */
  readLeds(device: string): Promise<Uint8Array>
}

const toHex = (b: Uint8Array) => [...b].map((v) => v.toString(16).padStart(2, '0')).join('')
const fromHex = (h: string) => Uint8Array.from(h.match(/../g) ?? [], (x) => parseInt(x, 16))

const desktop: Transport = {
  kind: 'desktop',
  status: () => DeviceControlStatus(),
  send: (device, kind, data) => DeviceSend(device, kind, toHex(data)),
  readLeds: async (device) => fromHex(await DeviceReadLEDs(device)),
}

// ---- WebHID: the subset of the API used here.
interface HidDevice {
  vendorId: number
  productId: number
  opened: boolean
  collections?: { usagePage?: number; usage?: number }[]
  open(): Promise<void>
  sendReport(reportId: number, data: Uint8Array): Promise<void>
  sendFeatureReport(reportId: number, data: Uint8Array): Promise<void>
  receiveFeatureReport(reportId: number): Promise<DataView>
}
const hid = () => (navigator as unknown as { hid?: { getDevices(): Promise<HidDevice[]> } }).hid

const edId = (d: HidDevice) => (d.vendorId.toString(16).padStart(4, '0') + d.productId.toString(16).padStart(4, '0')).toUpperCase()
const isJoystick = (d: HidDevice) => (d.collections ?? []).some((c) => c.usagePage === 1 && (c.usage === 4 || c.usage === 5 || c.usage === 8))

/** A device the page has already been granted (by turning on Live input), opened. */
async function granted(device: string): Promise<HidDevice> {
  const list = (await hid()?.getDevices()) ?? []
  const d = list.find((x) => edId(x) === device && isJoystick(x))
  if (!d) throw new Error('This page has not been given that device yet. Turn on Live input and pick it first.')
  if (!d.opened) await d.open()
  return d
}

const webhid: Transport = {
  kind: 'webhid',
  async status() {
    const list = (await hid()?.getDevices()) ?? []
    const have = (id: string) => list.some((x) => edId(x) === id && isJoystick(x))
    return { [STICK]: have(STICK), [THROTTLE]: have(THROTTLE) }
  },
  async send(device, kind, data) {
    const d = await granted(device)
    const body = data.slice(1)
    if (kind === 'feature') await d.sendFeatureReport(data[0], body)
    else await d.sendReport(data[0], body)
  },
  async readLeds(device) {
    const d = await granted(device)
    const view = await d.receiveFeatureReport(VKB_LED_REPORT_ID)
    const bytes = new Uint8Array(view.buffer, view.byteOffset, view.byteLength)
    // Browsers differ on whether the report id is included: put it first either way.
    return bytes[0] === VKB_LED_REPORT_ID ? bytes : Uint8Array.from([VKB_LED_REPORT_ID, ...bytes])
  },
}

/** The way to reach the devices here, or null where there is none (Firefox, Safari). */
export function pickTransport(): Transport | null {
  if (desktopAvailable()) return desktop
  return hid() ? webhid : null
}
