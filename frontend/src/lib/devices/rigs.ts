// A rig is a set of devices used together and shown together: the stick and throttle, the
// keyboard and mouse, or a game controller. The rest of the app asks for "the rig in view" instead
// of naming devices, so further rigs (other controllers, other games) are an entry here rather
// than a change everywhere.
import { ALTERNATES, CONTROLLERS, DEVICES, KBM_DEVICES, LEFT_DEVICES, PAD_DEVICES, STEAM_DEVICES } from './index'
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
  /** Devices that take the place of one of those when they are what the player has (hotasDevices). */
  alternates?: DeviceDef[]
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
    alternates: ALTERNATES,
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

/** Every device that can be part of the rig: either hand's, and those that stand in for one. */
export function allRigDevices(r: Rig): DeviceDef[] {
  return [...new Set([...r.devices, ...(r.leftDevices ?? []), ...(r.alternates ?? [])])]
}

/** Whether a device is one of the rig's (either hand, or one that stands in for another). */
export function rigHasDevice(rig: RigId, deviceId: string): boolean {
  return allRigDevices(rigById(rig)).some((d) => d.id === deviceId)
}

/** The first rig a device belongs to, if any (the game's "GamePad" is in two: the Xbox pad's first). */
export function rigOfDevice(deviceId: string): Rig | undefined {
  return RIGS.find((r) => allRigDevices(r).some((d) => d.id === deviceId))
}

export type Hand = 'right' | 'left'
export type HandChoice = Hand | 'auto'

/** What the hardware and the file say about what the player has: which stick and throttle are there. */
export interface HandEvidence {
  /** Controllers plugged in now (ED ids). */
  connected: ReadonlySet<string>
  /** Devices the open bindings file uses (ED ids). */
  inFile: ReadonlySet<string>
}

/** The devices that can stand in the stick's and in the throttle's place, the usual one first. */
const sticks = (hand: Hand) => CONTROLLERS.filter((d) => d.role === 'stick' && !d.place && (d.hand === 'left') === (hand === 'left'))
/** Throttles made for one hand: an Omni Throttle, or a STECS. */
const handed = (hand: Hand) => CONTROLLERS.filter((d) => (d.place === 'throttle' ? (d.hand ?? 'right') === hand : d.role === 'throttle' && d.hand === hand))
const throttles = () => CONTROLLERS.filter((d) => d.role === 'throttle' || d.place === 'throttle')

/**
 * The hand to show. A choice in Settings wins. Automatic goes by the stick: a left-hand stick
 * plugged in (and no right-hand one) means left. With no stick to tell by, a throttle made for one
 * hand (an Omni Throttle, a STECS) is held in the other. Failing that, the bindings file is asked the same two questions;
 * anything else is right.
 */
export function chooseHand(choice: HandChoice, e: HandEvidence): Hand {
  if (choice !== 'auto') return choice
  for (const ids of [e.connected, e.inFile]) {
    const has = (list: DeviceDef[]) => list.some((d) => ids.has(d.id))
    const l = has(sticks('left'))
    const r = has(sticks('right'))
    // The file using both sticks, or both being plugged in, says nothing either way.
    if (l !== r) return l ? 'left' : 'right'
    const throttleL = has(handed('left'))
    const throttleR = has(handed('right'))
    if (!l && throttleL !== throttleR) return throttleR ? 'left' : 'right'
  }
  return 'right'
}

/** The devices the player says are in each hand (ED ids). Absent: whatever the hardware and the file say. */
export interface DevicePicks {
  left?: string
  right?: string
}

/** What can be in a hand: the sticks made for it, then the throttles that are not made for the other. */
export function devicesForHand(hand: Hand): DeviceDef[] {
  return [...sticks(hand), ...throttles().filter((d) => !d.hand || d.hand === hand)]
}

/** A pick that names a device this hand can hold (a saved one may be from another version). */
const picked = (picks: DevicePicks, side: Hand) => devicesForHand(side).find((d) => d.id === picks[side])

/** The hand the picks mean: the one with the stick, or the one without the throttle. Null: they do not say. */
export function handOfPicks(picks: DevicePicks): Hand | null {
  const isStick = (d?: DeviceDef) => !!d && d.role === 'stick' && !d.place
  const [l, r] = [picked(picks, 'left'), picked(picks, 'right')]
  if (isStick(r)) return 'right'
  if (isStick(l)) return 'left'
  return l ? 'right' : r ? 'left' : null
}

/**
 * The stick and throttle to show for a hand, left to right. A device the player has picked for a side
 * is there whatever is plugged in; the rest is worked out: in each place the one that is plugged
 * in; where none is (or several are), the one the bindings file uses; else the usual one.
 */
export function hotasDevices(hand: Hand, e: HandEvidence, picks: DevicePicks = {}): DeviceDef[] {
  const pick = (list: DeviceDef[]) => {
    const there = list.filter((d) => e.connected.has(d.id))
    const from = there.length ? there : list
    return from.find((d) => e.inFile.has(d.id)) ?? from[0]
  }
  const stick = pick(sticks(hand))
  const throttle = pick(throttles())
  const [l, r] = hand === 'left' ? [stick, throttle] : [throttle, stick]
  const pair = [picked(picks, 'left') ?? l, picked(picks, 'right') ?? r]
  return [DEVICES, LEFT_DEVICES].find((usual) => usual.every((d, i) => d === pair[i])) ?? pair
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
