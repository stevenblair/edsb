// Desktop capture: Go reads the joysticks natively and streams snapshots as Wails events.
// The Go methods are reached through window.go.main.App with local typing (and feature-detected),
// not through the generated bindings, so an older build without them degrades cleanly.
import { EventsOn } from '../../../wailsjs/runtime/runtime'
import { SourceEvents } from './emitter'
import { pageSwitches } from '../devswitch'
import { INPUT_EVENT_STATE, INPUT_EVENT_STATUS, type InputSnapshot, type InputSource, type InputStatus } from './types'

interface GoInputApi {
  DevParams?: () => Promise<string>
  DiagEnabled?: () => Promise<boolean>
  DiagLog?: (line: string) => Promise<void>
  InputStatus?: () => Promise<InputStatus>
  StartInput?: (devices: string[]) => Promise<InputStatus>
  StopInput?: () => Promise<void>
}

function goApp(): GoInputApi | null {
  if (typeof window === 'undefined') return null
  const w = window as unknown as { go?: { main?: { App?: GoInputApi } } }
  return w.go?.main?.App ?? null
}

/** The running desktop build has the native input methods. */
export function desktopInputAvailable(): boolean {
  const a = goApp()
  return !!a && typeof a.StartInput === 'function' && typeof a.StopInput === 'function'
}

/** Inside the Wails app at all (with or without input support). */
export function inDesktopApp(): boolean {
  return !!goApp()
}

/**
 * Development switches, as URL parameters: the page's own query string and, in the desktop app,
 * the EDHOTAS_DEV_PARAMS environment variable (a packaged build has no address bar). The page's
 * own win where both name the same switch.
 */
export async function devParams(): Promise<URLSearchParams> {
  const out = new URLSearchParams()
  const a = goApp()
  if (a && typeof a.DevParams === 'function') {
    try {
      for (const [k, v] of new URLSearchParams((await a.DevParams()) || '')) out.set(k, v)
    } catch {
      // No switches.
    }
  }
  // The page's own address only where development switches are allowed (see devswitch.ts).
  for (const [k, v] of pageSwitches()) out.set(k, v)
  return out
}

let diagOn: boolean | null = null

/**
 * Opt-in trace for verifying packaged builds: when the app was started with EDHOTAS_DIAG_LOG set,
 * lines sent here are appended to that file. A no-op everywhere else.
 */
export function diag(line: string): void {
  const a = goApp()
  if (!a || typeof a.DiagLog !== 'function' || typeof a.DiagEnabled !== 'function' || diagOn === false) return
  const send = () => void a.DiagLog!(line).catch(() => {})
  if (diagOn) return send()
  void a
    .DiagEnabled()
    .then((on) => {
      diagOn = !!on
      if (diagOn) send()
    })
    .catch(() => {
      diagOn = false
    })
}

const UNSUPPORTED: InputStatus = {
  kind: 'desktop',
  supported: false,
  running: false,
  devices: [],
  note: 'This version of the desktop app cannot read your stick and throttle. Update the app to use live input.',
}

function errText(e: unknown): string {
  return e instanceof Error ? e.message : typeof e === 'string' ? e : String(e)
}

/** Fill in fields an older or partial Go payload may lack. */
function normaliseStatus(s: Partial<InputStatus> | null | undefined): InputStatus {
  return {
    kind: 'desktop',
    supported: s?.supported ?? true,
    running: s?.running ?? false,
    devices: Array.isArray(s?.devices) ? s!.devices : [],
    note: s?.note ?? '',
  }
}

function normaliseSnapshot(s: Partial<InputSnapshot>): InputSnapshot | null {
  if (!s || typeof s.device !== 'string') return null
  return {
    device: s.device.toUpperCase(),
    buttons: Array.isArray(s.buttons) ? s.buttons : [],
    axes: s.axes && typeof s.axes === 'object' ? s.axes : {},
    pov: Array.isArray(s.pov) ? s.pov : [],
    t: typeof s.t === 'number' ? s.t : 0,
  }
}

export class DesktopSource extends SourceEvents implements InputSource {
  readonly kind = 'desktop' as const
  private offs: (() => void)[] = []

  private subscribe(): void {
    if (this.offs.length) return
    this.offs.push(
      EventsOn(INPUT_EVENT_STATE, (p: Partial<InputSnapshot>) => {
        const s = normaliseSnapshot(p)
        if (s) this.snapshots.emit(s)
      }),
      EventsOn(INPUT_EVENT_STATUS, (p: Partial<InputStatus>) => this.statuses.emit(normaliseStatus(p))),
    )
  }

  private unsubscribe(): void {
    for (const off of this.offs.splice(0)) {
      try {
        off()
      } catch {
        // Runtime already gone (window closing).
      }
    }
  }

  async status(): Promise<InputStatus> {
    const a = goApp()
    if (!a || typeof a.InputStatus !== 'function' || !desktopInputAvailable()) return UNSUPPORTED
    try {
      return normaliseStatus(await a.InputStatus())
    } catch (e) {
      return { ...normaliseStatus(null), note: `Live input is not available: ${errText(e)}` }
    }
  }

  async start(devices: string[]): Promise<InputStatus> {
    const a = goApp()
    if (!a || !desktopInputAvailable()) return UNSUPPORTED
    this.subscribe()
    try {
      return normaliseStatus(await a.StartInput!(devices))
    } catch (e) {
      this.unsubscribe()
      return { ...normaliseStatus(null), running: false, note: `Could not start live input: ${errText(e)}` }
    }
  }

  async stop(): Promise<void> {
    const a = goApp()
    this.unsubscribe()
    if (a && typeof a.StopInput === 'function') {
      try {
        await a.StopInput()
      } catch {
        // Stopping is best effort.
      }
    }
  }
}
