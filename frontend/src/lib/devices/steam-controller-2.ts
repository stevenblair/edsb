// Valve's Steam Controller (2026), as Elite Dangerous reads it. The game has no Steam Input support
// of its own: with Steam running, Steam presents the controller to the game as an XInput pad, so
// the game sees the same one device, "GamePad", with the same keys as an Xbox pad (A is
// GamePad_FaceDown and so on). This definition is therefore the Xbox pad's controls under the
// Steam Controller's own names, plus its four grip buttons (L4, L5, R4, R5). Those have no XInput
// key: Steam sends something else for each, set up in Steam. Here each sends a keyboard key (one of
// the numpad's / * - + unless the player picks others, setGripKey in ./index), and actions put on a grip are bound to
// that key. The trackpads and gyro are left to Steam (mouse and camera), so they are on the model
// but are not inputs; the gyro only tilts the model while live input is on (input/tilt.ts). Which pad stands for "GamePad" is the rig's choice (./index, setActiveGamepad).
import type { ControlInput, DeviceControl, DeviceDef } from './types'
import { GAMEPAD_DEVICE, xbox360 } from './xbox360'
import { KEYBOARD_DEVICE } from '../input/kbm-keys'

/** Where the Steam Controller's own names differ from the Xbox pad's. */
const NAMES: Record<string, Partial<DeviceControl>> = {
  back: { name: 'View button', short: 'View' },
  start: { name: 'Menu button', short: 'Menu' },
}

export type GripId = 'l4' | 'l5' | 'r4' | 'r5'

/**
 * The grip buttons, upper (4) and lower (5) on each grip; `live` is how the controller readers
 * report a press (input/pad.ts), `key` the keyboard key Steam sends for it unless the player picks
 * another. The numpad's / * - +, laid out as on the numpad (L4 /, L5 *, R4 -, R5 + below it):
 * free in the game's own keyboard preset and in its controller presets, the same on every
 * keyboard layout and whatever Num Lock is, and with no effect in Windows or a browser beyond
 * typing a character into a text box (and Numpad / opening Firefox's quick find). (Not F keys: F5 reloads a page, F6, F7, F10 to F12 do
 * things too. Not F13 and up: neither Steam nor the game reliably takes them.)
 */
export const GRIPS: readonly { id: GripId; name: string; live: string; key: string }[] = [
  { id: 'l4', name: 'L4', live: 'SteamGrip_L4', key: 'Key_Numpad_Divide' },
  { id: 'l5', name: 'L5', live: 'SteamGrip_L5', key: 'Key_Numpad_Multiply' },
  { id: 'r4', name: 'R4', live: 'SteamGrip_R4', key: 'Key_Numpad_Subtract' },
  { id: 'r5', name: 'R5', live: 'SteamGrip_R5', key: 'Key_Numpad_Add' },
]

export const isGripId = (id: string): id is GripId => GRIPS.some((g) => g.id === id)

function grip(g: (typeof GRIPS)[number]): DeviceControl {
  const input: ControlInput = { key: g.live, label: 'Press', type: 'digital', glyph: '●', bind: { device: KEYBOARD_DEVICE, key: g.key } }
  return {
    id: g.id,
    name: `${g.name} grip button`,
    short: g.name,
    kind: 'button',
    part: 'grips',
    verified: true,
    inputs: [input],
  }
}

export const steamController2: DeviceDef = {
  id: GAMEPAD_DEVICE,
  name: 'Steam Controller',
  short: 'Controller',
  role: 'gamepad',
  model: 'steam-controller-2',
  vendor: 'Valve',
  controls: [...xbox360.controls.map((c) => ({ ...c, ...NAMES[c.id] })), ...GRIPS.map(grip)],
  buttonMapNames: {},
  stateKeys: { GamePad_Guide: 'the Steam button, which Steam keeps for itself', SteamQAM: 'the Quick Access button (…), which Steam keeps for itself' },
  notes:
    'Elite reads the Steam Controller through Steam Input, as an XInput pad: the same "GamePad" as an Xbox controller. Its four grip buttons reach the game as the keyboard keys Steam sends for them. The trackpads and gyro are set up in Steam, not in the game. With live input on, the model tilts as you tilt the controller.',
}
