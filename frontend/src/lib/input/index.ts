// Picks the capture backend for this environment.
//   sim      ?siminput=1 / #siminput (development, demos, tests)
//   desktop  inside the Wails app (native HID in Go; reports unsupported on builds without it)
//   webhid   Chrome / Edge
//   gamepad  other browsers (about 32 buttons, no hats)
//   none     nothing available, with a note saying what would work
// Dev only: ?liveforce=perm | unsupported forces those toggle states for screenshots.
// ?liveforce=gamepad uses the Gamepad fallback even where WebHID exists, to try it in Chrome or Edge.
import { DesktopSource, inDesktopApp } from './desktop'
import { SourceEvents } from './emitter'
import { pageHash, pageSwitches } from '../devswitch'
import { GamepadSource, gamepadAvailable } from './gamepad'
import { STECS_VARIANTS } from '../devices/vkb-stecs'
import { SIM_OMNI, SimSource } from './sim'
import type { InputBackendKind, InputSource, InputStatus } from './types'
import { WebHidSource, webHidAvailable } from './webhid'

export const NONE_NOTE =
  'This browser cannot read a stick or throttle. Use Chrome or Edge, or the desktop app, to see your presses live.'

/** A source that never captures: reports a fixed status. */
export class StaticSource extends SourceEvents implements InputSource {
  constructor(private fixed: InputStatus) {
    super()
  }
  get kind(): InputBackendKind {
    return this.fixed.kind
  }
  async status(): Promise<InputStatus> {
    return { ...this.fixed, running: false }
  }
  async start(): Promise<InputStatus> {
    return this.status()
  }
  async stop(): Promise<void> {}
}

export interface Env {
  search: string
  hash: string
  desktop: boolean
  webhid: boolean
  gamepad: boolean
}

export function currentEnv(): Env {
  // Only the public switches online (liveforce); siminput and simfreeze are development switches.
  return {
    search: pageSwitches().toString(),
    hash: pageHash(),
    desktop: inDesktopApp(),
    webhid: webHidAvailable(),
    gamepad: gamepadAvailable(),
  }
}

export type SourceChoice = 'sim' | 'desktop' | 'webhid' | 'gamepad' | 'none' | 'force-perm' | 'force-unsupported'

/** Pure: which backend to use. */
export function chooseSource(env: Env): SourceChoice {
  const p = new URLSearchParams(env.search)
  const force = p.get('liveforce')
  if (force === 'perm') return 'force-perm'
  if (force === 'unsupported') return 'force-unsupported'
  if ((p.has('siminput') && p.get('siminput') !== '0') || /(^|[#&])siminput\b/.test(env.hash)) return 'sim'
  if (env.desktop) return 'desktop'
  if (force === 'gamepad' && env.gamepad) return 'gamepad'
  if (env.webhid) return 'webhid'
  if (env.gamepad) return 'gamepad'
  return 'none'
}

/** `&simfreeze=<n>`: hold scripted moment n instead of playing the loop. */
export function simFreeze(search: string): number | null {
  const v = new URLSearchParams(search).get('simfreeze')
  if (v === null) return null
  const n = Number(v)
  return Number.isInteger(n) && n >= 0 ? n : null
}

/** `&simomni=left|right` or `&simstecs=<id>`: an Omni Throttle or a STECS in the simulated throttle's place. */
export function simOmni(search: string): string | null {
  const p = new URLSearchParams(search)
  const stecs = p.get('simstecs')?.toUpperCase()
  if (stecs && STECS_VARIANTS[stecs]) return stecs
  const v = p.get('simomni')
  return v === 'left' || v === 'right' ? SIM_OMNI[v] : null
}

export function pickInputSource(env: Env = currentEnv()): InputSource {
  switch (chooseSource(env)) {
    case 'sim':
      return new SimSource(simFreeze(env.search), simOmni(env.search))
    case 'desktop':
      return new DesktopSource()
    case 'webhid':
      return new WebHidSource()
    case 'gamepad':
      return new GamepadSource()
    case 'force-perm':
      return new StaticSource({ kind: 'webhid', supported: true, running: false, devices: [], note: '' })
    case 'force-unsupported':
      return new StaticSource({ kind: 'none', supported: false, running: false, devices: [], note: NONE_NOTE })
    default:
      return new StaticSource({ kind: 'none', supported: false, running: false, devices: [], note: NONE_NOTE })
  }
}

export type { InputSource } from './types'
