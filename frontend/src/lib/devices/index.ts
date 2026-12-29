// Registry of supported hardware and lookups from ED keys back to physical controls.
import { baseAxisOf } from '../core'
import type { KeyRef } from '../core/types'
import type { ControlInput, DeviceControl, DeviceDef } from './types'
import { keyboard } from './keyboard'
import { mouse } from './mouse'
import { vkbGladiatorEvo, vkbGladiatorEvoLeft, vkbGladiatorEvoSem, vkbOmniThrottleLeft, vkbOmniThrottleRight } from './vkb-gladiator-evo'
import { STECS_DEVICES } from './vkb-stecs'
import { winwingOrion2F15ex } from './winwing-orion2-f15ex'
import { GRIPS, steamController2, type GripId } from './steam-controller-2'
import { xbox360 } from './xbox360'
import { nameCase } from './name-case'

export type { ControlInput, ControlKind, DeviceControl, DeviceDef } from './types'

/** The stick and throttle. Throttle first: it sits on the pilot's left. */
export const DEVICES: DeviceDef[] = [winwingOrion2F15ex, vkbGladiatorEvo]

/** The same for a left-handed pilot: the left-hand stick on the left, the throttle on the right. */
export const LEFT_DEVICES: DeviceDef[] = [vkbGladiatorEvoLeft, winwingOrion2F15ex]

/**
 * Devices that take the place of one of those when they are what the player has (rigs.ts,
 * `hotasDevices`): the stick with a SEM module, the Omni Throttle for either hand, and the STECS
 * throttles. The built-in layouts are not written for them and leave them
 * alone (Layout.leaves).
 */
export const ALTERNATES: DeviceDef[] = [vkbGladiatorEvoSem, vkbOmniThrottleLeft, vkbOmniThrottleRight, ...STECS_DEVICES]

/** Every controller the app knows (the sticks and the throttles): what live input looks for. */
export const CONTROLLERS: DeviceDef[] = [winwingOrion2F15ex, vkbGladiatorEvo, vkbGladiatorEvoLeft, ...ALTERNATES]

/** The keyboard and the mouse. Keyboard first: it sits on the left. */
export const KBM_DEVICES: DeviceDef[] = [keyboard, mouse]

/** The game controller: an Xbox 360 pad, read by the game (and by the app) as "GamePad". */
export const PAD_DEVICES: DeviceDef[] = [xbox360]

/** Valve's Steam Controller: through Steam Input, the same "GamePad" to the game. */
export const STEAM_DEVICES: DeviceDef[] = [steamController2]

/** Every device the app has a definition and a model for. Which of them are shown is the rig's business (./rigs). */
export const ALL_DEVICES: DeviceDef[] = [...CONTROLLERS, ...KBM_DEVICES, ...PAD_DEVICES, ...STEAM_DEVICES]

/**
 * Devices of which a player has one, not all: the sticks, and the throttles. Live input looks
 * for every controller, but one of these missing while another is there is not "not connected".
 */
export const ONE_OF: readonly (readonly string[])[] = [
  [vkbGladiatorEvo.id, vkbGladiatorEvoLeft.id, vkbGladiatorEvoSem.id],
  [winwingOrion2F15ex.id, vkbOmniThrottleLeft.id, vkbOmniThrottleRight.id, ...STECS_DEVICES.map((d) => d.id)],
]

/** The devices that would do in place of `id`, itself first: what to offer when it is missing. */
export function alternativesTo(id: string): string[] {
  return [id, ...(ONE_OF.find((g) => g.includes(id)) ?? []).filter((g) => g !== id)]
}

/**
 * Whether `id` should be asked for or reported missing, given the devices that are there: not
 * when it is one of a ONE_OF group and another of the group is there. With none of a group there,
 * only the group's first (the usual one) counts as missing.
 */
export function stillWanted(id: string, present: ReadonlySet<string>): boolean {
  const group = ONE_OF.find((g) => g.includes(id))
  if (!group) return true
  if (group.some((g) => g !== id && present.has(g))) return false
  return present.has(id) || group[0] === id
}

/** The "Not connected: A, B. …" note of a capture backend without the sticks and throttles the player has another of. */
export function withoutOtherHand(note: string, present: ReadonlySet<string>): string {
  return note.replace(/Not connected: ([^.]+)\. Plug it in and it will be picked up automatically\./, (all, list: string) => {
    const ids = list.split(/,\s*/).filter((id) => stillWanted(id.trim(), present))
    return ids.length ? `Not connected: ${ids.join(', ')}. Plug it in and it will be picked up automatically.` : ''
  }).trim()
}

// The Xbox pad stands for "GamePad" until the Steam Controller's rig is chosen (setActiveGamepad).
const byId = new Map(ALL_DEVICES.filter((d) => d !== steamController2).map((d) => [d.id, d]))
const controllerIds = new Set(CONTROLLERS.map((d) => d.id))

/** Any device the app knows: the stick, the throttle, the keyboard or the mouse. */
export function deviceById(id: string): DeviceDef | undefined {
  return byId.get(id)
}

/** A supported controller: a stick or a throttle, any of them (not the keyboard or mouse). */
export function isSupportedDevice(id: string): boolean {
  return controllerIds.has(id)
}

/** Any device the app has a model for, the keyboard and mouse included. */
export function isKnownDevice(id: string): boolean {
  return byId.has(id)
}

export interface ResolvedInput {
  device: DeviceDef
  control: DeviceControl
  input: ControlInput
  /** '+' or '-' when the key is one half of an analogue axis used as a button. */
  half: '+' | '-' | null
}

const inputIndex = new Map<string, { device: DeviceDef; control: DeviceControl; input: ControlInput }>()
function index(device: DeviceDef): void {
  for (const control of device.controls)
    for (const input of control.inputs) {
      const entry = { device, control, input }
      inputIndex.set(`${device.id}:${input.key}`, entry)
      // What the game sees for it (a Steam Controller grip's keyboard key) leads back to it too.
      if (input.bind) inputIndex.set(`${input.bind.device}:${input.bind.key}`, entry)
    }
}
for (const device of ALL_DEVICES) if (device !== steamController2) index(device)

/**
 * Which pad stands for the game's one "GamePad" (the Xbox pad or the Steam Controller: to the game
 * they are the same device): names and lookups by device id follow it. Set by the rig in view.
 * While the Steam Controller is in view, the keyboard keys its grip buttons send lead to the grips.
 */
export function setActiveGamepad(def: DeviceDef): void {
  if (def.id !== xbox360.id || byId.get(def.id) === def) return
  byId.set(def.id, def)
  // The keyboard's own keys back first (a grip may have stood for one), then the pad over them.
  index(keyboard)
  index(def)
}

/**
 * The key the game sees for an input: a Steam Controller grip button (by its own key) is the
 * keyboard key Steam sends for it; anything else is itself. Bindings are read and written on this.
 */
export function gameKey(k: KeyRef): KeyRef {
  const bind = inputIndex.get(`${k.device}:${k.key}`)?.input.bind
  return bind ?? k
}

/**
 * The other way: the input live hardware reports for a key the game sees, when they differ (the
 * grip button behind its keyboard key, while the Steam Controller is in view). Null otherwise.
 */
export function liveKeyOf(k: KeyRef): KeyRef | null {
  const r = inputIndex.get(`${k.device}:${k.key}`)
  return r?.input.bind && r.input.bind.device === k.device && r.input.bind.key === k.key ? { device: r.device.id, key: r.input.key } : null
}

/** The keyboard key Steam sends for a grip button (Key_Numpad_Divide…). */
export function gripKey(id: GripId): string {
  const input = steamController2.controls.find((c) => c.id === id)?.inputs[0]
  return input?.bind?.key ?? GRIPS.find((g) => g.id === id)!.key
}

/** Set the keyboard key Steam sends for a grip button (a key the keyboard has; others are ignored). */
export function setGripKey(id: GripId, key: string): boolean {
  const input = steamController2.controls.find((c) => c.id === id)?.inputs[0]
  if (!input?.bind || !keyboard.controls.some((c) => c.inputs.some((i) => i.key === key))) return false
  input.bind = { device: input.bind.device, key }
  if (byId.get(steamController2.id) === steamController2) {
    index(keyboard)
    index(steamController2)
  }
  return true
}

/** Find the physical control behind an ED key, including Pos_/Neg_ half-axis keys. */
export function resolveInput(k: KeyRef): ResolvedInput | null {
  const direct = inputIndex.get(`${k.device}:${k.key}`)
  if (direct) return { ...direct, half: null }
  const base = baseAxisOf(k.key)
  if (!base) return null
  const viaAxis = inputIndex.get(`${k.device}:${base}`)
  if (!viaAxis) return null
  return { ...viaAxis, half: k.key.startsWith('Pos_') ? '+' : '-' }
}

/** "A4 hat up", "Ministick X +". Undefined when the key is not on supported hardware. */
export function hardwareName(k: KeyRef): string | undefined {
  const r = resolveInput(k)
  if (!r) return undefined
  const named = r.device.buttonMapNames[r.half ? r.input.key : k.key] ?? nameCase(`${r.control.name} ${r.input.label}`)
  return r.half ? `${named} ${r.half === '+' ? '+' : '−'}` : named
}

/** Same, prefixed with the device's short name: "Stick · A4 hat up". */
export function hardwareNameWithDevice(k: KeyRef): string | undefined {
  const r = resolveInput(k)
  const n = hardwareName(k)
  return r && n ? `${r.device.short} · ${n}` : undefined
}

/** The names a device's button-name file holds, in file order: [ED key, name]. */
export function buttonMapEntries(device: DeviceDef): [string, string][] {
  return Object.entries(device.buttonMapNames).filter(([key]) => /^[A-Za-z_][\w]*$/.test(key))
}

/** XML for ED's DeviceButtonMaps/<id>.buttonMap so the game's own menu shows hardware names. */
export function buttonMapXml(device: DeviceDef): string {
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  const rows = buttonMapEntries(device).map(([key, name]) => `\t<${key}>${esc(name)}</${key}>`)
  return `<?xml version="1.0" encoding="UTF-8" ?>\r\n<Root>\r\n${rows.join('\r\n')}\r\n</Root>\r\n`
}

/** The names in an existing button-name file, by ED key (what the game shows now). */
export function parseButtonMap(xml: string): Record<string, string> {
  const unesc = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
  const out: Record<string, string> = {}
  for (const m of xml.matchAll(/<([A-Za-z_][\w]*)>([^<]*)<\/\1>/g)) out[m[1]] = unesc(m[2].trim())
  return out
}
