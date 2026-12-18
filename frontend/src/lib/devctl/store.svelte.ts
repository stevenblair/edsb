// Lights and vibration of the two devices: what the user has chosen, kept between sessions,
// and the sending of it. Nothing goes to a device until the user changes a control here, or
// (with "apply at start" on) has done so in an earlier session.
import { diag } from '../input/desktop'
import { defaultSettings, hasStickSettings, hasThrottleSettings, readSettings, stickLeds, throttleReports, type DeviceSettings } from './plan'
import { STICK, THROTTLE, pickTransport, type Transport } from './transport'
import { buildLedReport, parseLedReport, type VkbLed } from './vkb'
import { lightReport, motorReport, type WinwingLight, type WinwingMotor } from './winwing'

const KEY = 'ed-hotas:devices'

function load(): DeviceSettings {
  try {
    return readSettings(JSON.parse(localStorage.getItem(KEY) ?? 'null'))
  } catch {
    return defaultSettings()
  }
}

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e))

class DeviceControl {
  private transport: Transport | null = pickTransport()
  /** False where the devices cannot be reached at all (a browser without WebHID). */
  readonly supported = this.transport !== null
  readonly viaBrowser = this.transport?.kind === 'webhid'
  settings = $state<DeviceSettings>(load())
  /** Which devices can be reached right now. */
  reachable = $state<Record<string, boolean>>({})
  /** The last thing that went wrong, in the user's words ("" when all is well). */
  error = $state('')
  /** What the stick says was last set from outside (null: nothing, or not read yet). */
  stickNow = $state.raw<VkbLed[] | null>(null)
  private buzzing = new Map<WinwingMotor, ReturnType<typeof setTimeout>>()

  save(): void {
    try {
      localStorage.setItem(KEY, JSON.stringify(this.settings))
    } catch {
      // Remembering the settings is a convenience only.
    }
  }

  async refresh(): Promise<void> {
    if (!this.transport) return
    try {
      this.reachable = await this.transport.status()
    } catch (e) {
      this.reachable = {}
      this.error = errText(e)
    }
  }

  private async send(device: string, kind: 'feature' | 'output', data: Uint8Array, what: string): Promise<boolean> {
    if (!this.transport) return false
    try {
      await this.transport.send(device, kind, data)
      diag(`devctl sent ${what} to ${device}`)
      this.error = ''
      return true
    } catch (e) {
      this.error = errText(e)
      diag(`devctl FAILED ${what} to ${device}: ${this.error}`)
      return false
    }
  }

  /**
   * Sends the stick's LED settings (all three at once: that is how the stick takes them).
   * `readBack` then asks the stick what it now holds; skip it while a colour is being dragged.
   */
  async applyStick(readBack = true): Promise<boolean> {
    const nonce: [number, number] = [Math.floor(Math.random() * 256), Math.floor(Math.random() * 256)]
    const ok = await this.send(STICK, 'feature', buildLedReport(stickLeds(this.settings.stick), nonce), 'stick LEDs')
    if (ok && readBack) void this.readStick()
    return ok
  }

  /** Reads back what the stick holds. Sends nothing that changes it. */
  async readStick(): Promise<void> {
    if (!this.transport) return
    try {
      this.stickNow = parseLedReport(await this.transport.readLeds(STICK))
    } catch {
      this.stickNow = null
    }
  }

  /** Sends one throttle light. */
  applyLight(light: WinwingLight, value: number): Promise<boolean> {
    return this.send(THROTTLE, 'output', lightReport(light, value), `throttle ${light}=${value}`)
  }

  /**
   * Runs a handle's motor briefly, then stops it. The motor keeps going until it is told to
   * stop, so the stop is always sent, and a new buzz replaces one still running.
   */
  async buzz(motor: WinwingMotor, strength: number, ms = 350): Promise<void> {
    const pending = this.buzzing.get(motor)
    if (pending) clearTimeout(pending)
    if (!(await this.send(THROTTLE, 'output', motorReport(motor, strength), `throttle ${motor} motor=${strength}`))) return
    this.buzzing.set(
      motor,
      setTimeout(() => {
        this.buzzing.delete(motor)
        void this.send(THROTTLE, 'output', motorReport(motor, 0), `throttle ${motor} motor=0`)
      }, ms),
    )
  }

  /** At start, or when the devices appear: send again what was chosen in an earlier session. */
  async applySaved(): Promise<void> {
    if (!this.transport || !this.settings.applyOnStart) return
    const s = this.settings
    if (!hasStickSettings(s) && !hasThrottleSettings(s)) return
    await this.refresh()
    if (this.reachable[STICK] && hasStickSettings(s)) await this.applyStick()
    if (this.reachable[THROTTLE]) for (const r of throttleReports(s.throttle)) await this.send(THROTTLE, 'output', r, 'saved throttle light')
  }
}

export const deviceControl = new DeviceControl()
export { STICK, THROTTLE }
