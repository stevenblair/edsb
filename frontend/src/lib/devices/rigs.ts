// A rig is a set of devices used together and shown together: the stick and throttle, the
// keyboard and mouse, or a game controller. The rest of the app asks for "the rig in view" instead
// of naming devices, so further rigs (other controllers, other games) are an entry here rather
// than a change everywhere.
import { DEVICES, KBM_DEVICES, LEFT_DEVICES, PAD_DEVICES, STEAM_DEVICES } from './index'
import type { DeviceDef } from './types'

export type RigId = 'hotas' | 'kbm' | 'pad' | 'steam'

export interface Rig {
  id: RigId
  /** "Stick and throttle". */
  name: string
  /** For a switch or a chip: "HOTAS". */
  short: string
  /** In a sentence, after "your": "stick and throttle", "keyboard and mouse", "controller". */
  phrase: string
  /** One of its devices, after "your": "stick or throttle", "keyboard or mouse", "controller". */
  phraseOr: string
  /** Left to right as the player sits (right-handed). */
  devices: DeviceDef[]
  /**
   * The rig for a left-handed player, when it is made of other devices (a left-hand stick).
   * Without it, left-handed shows the same devices, mirrored where they have a mirror table.
   */
  leftDevices?: DeviceDef[]
  /**
   * How its inputs reach the app: 'controllers' are read by the capture backends (desktop, WebHID,
   * Gamepad); 'page' devices by the page's own key and pointer events, captured on request;
   * 'gamepad' by the page's Gamepad API while live input is on (an XInput pad, in the desktop
   * app's window as on the website).
   */
  input: 'controllers' | 'page' | 'gamepad'
}

export const RIGS: readonly Rig[] = [
  {
    id: 'hotas',
    name: 'Stick and throttle',
    short: 'HOTAS',
    phrase: 'stick and throttle',
    phraseOr: 'stick or throttle',
    devices: DEVICES,
    leftDevices: LEFT_DEVICES,
    input: 'controllers',
  },
  { id: 'kbm', name: 'Keyboard and mouse', short: 'Keyboard & mouse', phrase: 'keyboard and mouse', phraseOr: 'keyboard or mouse', devices: KBM_DEVICES, input: 'page' },
  { id: 'pad', name: 'Xbox 360 controller', short: 'Xbox 360', phrase: 'controller', phraseOr: 'controller', devices: PAD_DEVICES, input: 'gamepad' },
  // The game sees it as the same pad (Steam Input): read the same way, its own model and file.
  { id: 'steam', name: 'Steam Controller', short: 'Steam Controller', phrase: 'controller', phraseOr: 'controller', devices: STEAM_DEVICES, input: 'gamepad' },
]

export function rigById(id: string): Rig {
  return RIGS.find((r) => r.id === id) ?? RIGS[0]
}

/** Whether a device is one of the rig's (either hand). */
export function rigHasDevice(rig: RigId, deviceId: string): boolean {
  const r = rigById(rig)
  return [...r.devices, ...(r.leftDevices ?? [])].some((d) => d.id === deviceId)
}

/** The first rig a device belongs to, if any (the game's "GamePad" is in two: the Xbox pad's first). */
export function rigOfDevice(deviceId: string): Rig | undefined {
  return RIGS.find((r) => [...r.devices, ...(r.leftDevices ?? [])].some((d) => d.id === deviceId))
}

export type Hand = 'right' | 'left'
export type HandChoice = Hand | 'auto'

/** What the hardware and the file say about the player's hand: which stick is there. */
export interface HandEvidence {
  /** Controllers plugged in now (ED ids). */
  connected: ReadonlySet<string>
  /** Devices the open bindings file uses (ED ids). */
  inFile: ReadonlySet<string>
}

/**
 * The hand to show. A choice in Settings wins. Automatic goes by the stick: a left-hand stick
 * plugged in (and no right-hand one) means left; failing that, the bindings file using only the
 * left-hand stick means left; anything else is right.
 */
export function chooseHand(choice: HandChoice, e: HandEvidence, left: DeviceDef = LEFT_DEVICES[0], right: DeviceDef = DEVICES[1]): Hand {
  if (choice !== 'auto') return choice
  const l = left.id
  const r = right.id
  if (e.connected.has(l) !== e.connected.has(r)) return e.connected.has(l) ? 'left' : 'right'
  if (e.inFile.has(l) && !e.inFile.has(r)) return 'left'
  return 'right'
}

/** The player's own pick of rig for each of the three situations. */
export interface RigPrefs {
  /** While a stick or throttle is plugged in. */
  connected?: RigId
  /** While a game controller is, and no stick or throttle. */
  pad?: RigId
  /** While neither is. */
  disconnected?: RigId
}

/** Which of the three situations the hardware is in: what the remembered picks are kept by. */
export function rigSituation(controllerConnected: boolean, padConnected = false): keyof RigPrefs {
  return controllerConnected ? 'connected' : padConnected ? 'pad' : 'disconnected'
}

/**
 * Which rig to show. With a stick or throttle plugged in it is those; with a game controller and
 * no stick or throttle, the controller; with neither, the keyboard and mouse. The player can switch
 * at any time, and the switch is remembered for the situation it was made in (so someone editing
 * stick bindings away from their desk keeps the stick on screen).
 */
export function chooseRig(controllerConnected: boolean, prefs: RigPrefs = {}, padConnected = false, padIsSteam = false): RigId {
  const situation = rigSituation(controllerConnected, padConnected)
  const pick = prefs[situation]
  if (pick && RIGS.some((r) => r.id === pick)) return pick
  // The game controller in use: the Steam Controller shows as itself, any other pad as the Xbox pad.
  return situation === 'connected' ? 'hotas' : situation === 'pad' ? (padIsSteam ? 'steam' : 'pad') : 'kbm'
}
