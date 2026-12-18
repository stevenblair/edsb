// Browser fallback through the Gamepad API (Firefox, Safari, or Chromium without WebHID).
// No setup, but browsers report only about the first 32 buttons of each device this way, and hats
// arrive as a pseudo-axis, so POV directions are not read. Polls once per animation frame, and only
// while capture is running.
import { isSupportedDevice } from '../devices'
import { edDeviceId, parseGamepadId } from '../ui/shell-util/misc'
import { SourceEvents, now } from './emitter'
import type { InputDeviceInfo, InputSnapshot, InputSource, InputStatus } from './types'

/** Gamepad axis index -> ED axis key (Chromium orders generic axes by HID usage, X first). */
export const GAMEPAD_AXES = ['Joy_XAxis', 'Joy_YAxis', 'Joy_ZAxis', 'Joy_RXAxis', 'Joy_RYAxis', 'Joy_RZAxis', 'Joy_UAxis', 'Joy_VAxis']

export const GAMEPAD_NOTE =
  'This browser reports only about the first 32 buttons of each device and no hat directions. For every button, use Chrome or Edge, or the desktop app.'

export function gamepadAvailable(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function'
}

interface PadLike {
  id: string
  index: number
  connected?: boolean
  buttons: readonly { pressed: boolean }[]
  axes: readonly number[]
}

/** The ED device id of a pad, or null when it is not one of the supported devices. */
export function padDevice(pad: Pick<PadLike, 'id'>): string | null {
  const ids = parseGamepadId(pad.id)
  if (!ids) return null
  const device = edDeviceId(ids.vendor, ids.product)
  return isSupportedDevice(device) ? device : null
}

/** Pure: one pad's state as a snapshot (buttons index i -> button i+1, axes in order). */
export function padSnapshot(device: string, pad: PadLike, t: number): InputSnapshot {
  const buttons: number[] = []
  pad.buttons.forEach((b, i) => {
    if (b.pressed) buttons.push(i + 1)
  })
  const axes: Record<string, number> = {}
  for (let i = 0; i < pad.axes.length && i < GAMEPAD_AXES.length; i++) {
    const v = pad.axes[i]
    if (Number.isFinite(v)) axes[GAMEPAD_AXES[i]] = Math.max(-1, Math.min(1, v))
  }
  return { device, buttons, axes, pov: [], t }
}

/** Cheap change signature of a pad, so unchanged frames emit nothing. */
function signature(pad: PadLike): string {
  let s = ''
  for (const b of pad.buttons) s += b.pressed ? '1' : '0'
  for (let i = 0; i < pad.axes.length && i < GAMEPAD_AXES.length; i++) s += `,${Math.round(pad.axes[i] * 1000)}`
  return s
}

export class GamepadSource extends SourceEvents implements InputSource {
  readonly kind = 'gamepad' as const
  private wanted: string[] = []
  private running = false
  private raf = 0
  private sig = new Map<string, string>()
  private wired = false
  private seen = new Set<string>()

  private pads(): { pad: PadLike; device: string }[] {
    const out: { pad: PadLike; device: string }[] = []
    try {
      for (const pad of navigator.getGamepads()) {
        if (!pad || pad.connected === false) continue
        const device = padDevice(pad)
        if (device && (!this.wanted.length || this.wanted.includes(device))) out.push({ pad, device })
      }
    } catch {
      // Gamepad access can be blocked by permissions policy.
    }
    return out
  }

  private buildStatus(): InputStatus {
    if (!gamepadAvailable()) return { kind: 'gamepad', supported: false, running: false, devices: [], note: 'This browser cannot read game controllers.' }
    const pads = this.pads()
    const ids = this.wanted.length ? this.wanted : [...new Set(pads.map((p) => p.device))]
    const devices: InputDeviceInfo[] = ids.map((id) => {
      const p = pads.find((x) => x.device === id)
      return {
        device: id,
        name: p?.pad.id ?? id,
        connected: !!p,
        buttons: p?.pad.buttons.length ?? 0,
        axes: p ? GAMEPAD_AXES.slice(0, p.pad.axes.length) : [],
        hasPov: false,
      }
    })
    // Browsers hide pads until a button is pressed once after the page loads.
    const hidden = this.running && !pads.length ? ' Press any button on your stick or throttle so the browser shows it.' : ''
    return { kind: 'gamepad', supported: true, running: this.running, devices, note: GAMEPAD_NOTE + hidden }
  }

  async status(): Promise<InputStatus> {
    return this.buildStatus()
  }

  private wire(): void {
    if (this.wired || typeof window === 'undefined') return
    this.wired = true
    const changed = () => {
      if (!this.running) return
      const present = new Set(this.pads().map((p) => p.device))
      for (const d of this.seen)
        if (!present.has(d)) {
          this.sig.delete(d)
          this.snapshots.emit({ device: d, buttons: [], axes: {}, pov: [], t: now() })
        }
      this.seen = present
      this.statuses.emit(this.buildStatus())
    }
    window.addEventListener('gamepadconnected', changed)
    window.addEventListener('gamepaddisconnected', changed)
  }

  private poll = () => {
    this.raf = 0
    if (!this.running) return
    const t = now()
    for (const { pad, device } of this.pads()) {
      if (!this.seen.has(device)) {
        this.seen.add(device)
        this.statuses.emit(this.buildStatus())
      }
      const s = signature(pad)
      if (this.sig.get(device) === s) continue
      this.sig.set(device, s)
      this.snapshots.emit(padSnapshot(device, pad, t))
    }
    this.raf = requestAnimationFrame(this.poll)
  }

  async start(devices: string[]): Promise<InputStatus> {
    if (!gamepadAvailable()) return this.buildStatus()
    this.wanted = devices
    this.wire()
    this.running = true
    this.sig.clear()
    this.seen = new Set(this.pads().map((p) => p.device))
    if (!this.raf) this.raf = requestAnimationFrame(this.poll)
    return this.buildStatus()
  }

  async stop(): Promise<void> {
    this.running = false
    if (this.raf) cancelAnimationFrame(this.raf)
    this.raf = 0
  }
}
