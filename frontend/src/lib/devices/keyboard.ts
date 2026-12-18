// The keyboard, full size, UK (ISO) layout, as the game sees it: device "Keyboard", one button
// per key. Generated from the physical layout (keyboard-layout.ts), so the 3D model, this definition
// and the capture source's key names (../input/kbm-keys.ts) cannot drift apart.
import type { DeviceControl, DeviceDef } from './types'
import { KEYBOARD_KEYS } from './keyboard-layout'

const bindable = KEYBOARD_KEYS.filter((k): k is typeof k & { ed: string } => k.ed !== null)

const controls: DeviceControl[] = bindable.map((k) => ({
  id: k.id,
  name: k.name,
  kind: 'button',
  part: k.part,
  inputs: [{ key: k.ed, label: 'Press', type: 'digital' }],
}))

export const keyboard: DeviceDef = {
  id: 'Keyboard',
  name: 'Keyboard (UK layout)',
  short: 'Keyboard',
  role: 'keyboard',
  vendor: '',
  dense: true,
  controls,
  buttonMapNames: Object.fromEntries(bindable.map((k) => [k.ed, k.name])),
  notes:
    'UK (ISO) layout: # ~ sits beside Enter and \\ | beside the short left Shift. ' +
    'The game cannot bind Esc, Fn, the Windows key, the three host-switch keys, volume up, or the calculator, screenshot and lock keys above the numpad; ' +
    'F1 to F12 only reach it as function keys while Fn lock is on (Fn + Esc).',
}
