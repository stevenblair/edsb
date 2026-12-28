// Browser capture through WebHID (Chrome, Edge). The player grants each device once in the
// browser's chooser; after that the browser remembers it and capture can resume without asking.
// Only the supported joysticks are requested and opened, and only their joystick collections are
// decoded. Keyboards and mice are never touched.
import { alternativesTo, deviceById, stillWanted } from '../devices'
import { SourceEvents, edIdOf, now, vidPid } from './emitter'
import {
  buildLayout,
  decodeReport,
  hidSnapshot,
  joystickCollections,
  newHidState,
  type HidCollectionLike,
  type HidLayout,
  type HidState,
} from './hid-decode'
import type { InputDeviceInfo, InputSnapshot, InputSource, InputStatus } from './types'
import { VendorState } from './vendor'

// ---- Minimal WebHID typing (not in lib.dom) ---------------------------------------------------
interface HIDDeviceLike extends EventTarget {
  opened: boolean
  vendorId: number
  productId: number
  productName: string
  collections: HidCollectionLike[]
  open(): Promise<void>
  close(): Promise<void>
}
interface HIDInputReportEventLike extends Event {
  device: HIDDeviceLike
  reportId: number
  data: DataView
}
interface HIDConnectionEventLike extends Event {
  device: HIDDeviceLike
}
interface HIDFilter {
  vendorId?: number
  productId?: number
  usagePage?: number
  usage?: number
}
interface HIDLike extends EventTarget {
  getDevices(): Promise<HIDDeviceLike[]>
  requestDevice(o: { filters: HIDFilter[] }): Promise<HIDDeviceLike[]>
}

function hid(): HIDLike | null {
  if (typeof navigator === 'undefined') return null
  return (navigator as unknown as { hid?: HIDLike }).hid ?? null
}

export function webHidAvailable(): boolean {
  // WebHID needs a secure context (https or localhost) and is blocked in some iframes.
  return !!hid() && (typeof isSecureContext === 'undefined' || isSecureContext)
}

const JOYSTICK_USAGES = [0x04, 0x05, 0x08]
/** Snapshots are coalesced to at most one per ~16 ms per device. */
const EMIT_MS = 16

interface Open {
  dev: HIDDeviceLike
  id: string
  layout: HidLayout
  state: HidState
  /** Bits the descriptor does not declare (see vendor.ts). */
  vendor: VendorState
  dirty: boolean
  onReport: (e: Event) => void
}

/** One interface's state as a snapshot: the declared inputs plus any vendor bits. */
function snapshotOf(o: Open, t: number): InputSnapshot {
  const s = hidSnapshot(o.id, o.state, t)
  const extra = o.vendor.buttons()
  if (extra.length) s.buttons = [...new Set([...s.buttons, ...extra])].sort((a, b) => a - b)
  return s
}

export class WebHidSource extends SourceEvents implements InputSource {
  readonly kind = 'webhid' as const
  private wanted: string[] = []
  private running = false
  private open = new Map<HIDDeviceLike, Open>()
  private timer: ReturnType<typeof setInterval> | null = null
  private wired = false
  private lastNote = ''

  private isWanted(d: HIDDeviceLike): boolean {
    const id = edIdOf(d.vendorId, d.productId)
    return this.wanted.includes(id) && !!deviceById(id) && joystickCollections(d.collections ?? []).length > 0
  }

  /** Granted devices that are supported joysticks (may include several interfaces per device). */
  private async granted(): Promise<HIDDeviceLike[]> {
    const h = hid()
    if (!h) return []
    try {
      const list = await h.getDevices()
      return list.filter((d) => !!deviceById(edIdOf(d.vendorId, d.productId)) && joystickCollections(d.collections ?? []).length > 0)
    } catch {
      return []
    }
  }

  /** True when every wanted device is already granted, so start() will not need the chooser. */
  async canResumeSilently(devices: string[]): Promise<boolean> {
    const ids = new Set((await this.granted()).map((d) => edIdOf(d.vendorId, d.productId)))
    return devices.some((d) => ids.has(d))
  }

  private async buildStatus(): Promise<InputStatus> {
    if (!webHidAvailable())
      return { kind: 'webhid', supported: false, running: false, devices: [], note: 'This browser does not offer WebHID here.' }
    const granted = await this.granted()
    const devices: InputDeviceInfo[] = []
    const ids = this.wanted.length ? this.wanted : [...new Set(granted.map((d) => edIdOf(d.vendorId, d.productId)))]
    for (const id of ids) {
      const g = granted.find((d) => edIdOf(d.vendorId, d.productId) === id)
      if (!g) continue
      const o = [...this.open.values()].find((x) => x.id === id)
      devices.push({
        device: id,
        name: g.productName || deviceById(id)?.name || id,
        connected: !!o,
        buttons: o?.layout.buttonCount ?? 0,
        axes: o?.layout.axes ?? [],
        hasPov: o?.layout.hasPov ?? false,
      })
    }
    return { kind: 'webhid', supported: true, running: this.running, devices, note: this.lastNote }
  }

  status(): Promise<InputStatus> {
    return this.buildStatus()
  }

  private wire(): void {
    const h = hid()
    if (!h || this.wired) return
    this.wired = true
    h.addEventListener('connect', (e) => {
      const d = (e as HIDConnectionEventLike).device
      if (this.running && this.isWanted(d)) void this.openDevice(d).then(() => this.pushStatus())
    })
    h.addEventListener('disconnect', (e) => {
      const d = (e as HIDConnectionEventLike).device
      const o = this.open.get(d)
      if (!o) return
      this.detach(o)
      // Release everything that device had down.
      this.snapshots.emit({ device: o.id, buttons: [], axes: {}, pov: [], t: now() })
      void this.pushStatus()
    })
  }

  private async pushStatus(): Promise<void> {
    this.statuses.emit(await this.buildStatus())
  }

  private async openDevice(d: HIDDeviceLike): Promise<void> {
    if (this.open.has(d)) return
    const layout = buildLayout(d.collections ?? [])
    if (!layout.reports.size) return
    try {
      if (!d.opened) await d.open()
    } catch (e) {
      this.lastNote = `Could not open ${d.productName || 'a device'}: ${e instanceof Error ? e.message : String(e)}. Another program may be using it.`
      return
    }
    const id = edIdOf(d.vendorId, d.productId)
    const o: Open = {
      dev: d,
      id,
      layout,
      state: newHidState(layout),
      vendor: new VendorState(id),
      dirty: true, // emit the initial (resting) state
      onReport: (e) => {
        const ev = e as HIDInputReportEventLike
        if (decodeReport(o.layout, o.state, ev.reportId, ev.data)) o.dirty = true
        if (o.vendor.apply(ev.reportId, ev.data)) o.dirty = true
      },
    }
    d.addEventListener('inputreport', o.onReport)
    this.open.set(d, o)
  }

  private detach(o: Open): void {
    o.dev.removeEventListener('inputreport', o.onReport)
    this.open.delete(o.dev)
  }

  private flush = () => {
    const t = now()
    // Several interfaces of one product merge into one snapshot per ED device.
    const byId = new Map<string, Open[]>()
    for (const o of this.open.values()) {
      const list = byId.get(o.id) ?? []
      list.push(o)
      byId.set(o.id, list)
    }
    for (const [id, list] of byId) {
      if (!list.some((o) => o.dirty)) continue
      for (const o of list) o.dirty = false
      if (list.length === 1) {
        this.snapshots.emit(snapshotOf(list[0], t))
        continue
      }
      const parts = list.map((o) => snapshotOf(o, t))
      this.snapshots.emit({
        device: id,
        buttons: [...new Set(parts.flatMap((p) => p.buttons))].sort((a, b) => a - b),
        axes: Object.assign({}, ...parts.map((p) => p.axes)),
        pov: parts.find((p) => p.pov.length)?.pov ?? [],
        t,
      })
    }
  }

  /**
   * Must be called from a click: devices not yet granted are requested through the browser's
   * chooser (filtered to the supported joysticks). Already granted ones are reused silently.
   */
  async start(devices: string[]): Promise<InputStatus> {
    const h = hid()
    if (!h || !webHidAvailable()) return this.buildStatus()
    this.wanted = devices.filter((d) => !!deviceById(d))
    this.lastNote = ''
    this.wire()
    let have = (await this.granted()).filter((d) => this.isWanted(d))
    const haveIds = new Set(have.map((d) => edIdOf(d.vendorId, d.productId)))
    // A right-hand stick granted: the left-hand one is not asked for (and the other way round).
    const missing = this.wanted.filter((id) => !haveIds.has(id) && stillWanted(id, haveIds))
    if (missing.length && hasUserActivation()) {
      const filters: HIDFilter[] = []
      // Whichever stick and throttle the player has: the chooser lists the others that would do too.
      for (const id of new Set(missing.flatMap(alternativesTo))) {
        const v = vidPid(id)
        if (!v) continue
        for (const usage of JOYSTICK_USAGES) filters.push({ ...v, usagePage: 0x01, usage })
      }
      try {
        await h.requestDevice({ filters })
      } catch (e) {
        // The chooser was dismissed or blocked; carry on with what is granted.
        if (e instanceof Error && e.name !== 'NotFoundError') this.lastNote = e.message
      }
      have = (await this.granted()).filter((d) => this.isWanted(d))
    }
    for (const d of have) await this.openDevice(d)
    this.running = this.open.size > 0
    if (this.running && !this.timer) this.timer = setInterval(this.flush, EMIT_MS)
    if (!this.running && !this.lastNote)
      this.lastNote = have.length
        ? 'The stick and throttle could not be opened.'
        : 'No device was chosen. Click Connect devices and pick your stick and throttle.'
    return this.buildStatus()
  }

  async stop(): Promise<void> {
    this.running = false
    if (this.timer) clearInterval(this.timer)
    this.timer = null
    for (const o of [...this.open.values()]) {
      this.detach(o)
      try {
        await o.dev.close()
      } catch {
        // Already closed.
      }
    }
  }
}

/** Chromium exposes navigator.userActivation; without it, assume we are in a click. */
function hasUserActivation(): boolean {
  const ua = (navigator as unknown as { userActivation?: { isActive: boolean } }).userActivation
  return ua ? ua.isActive : true
}
