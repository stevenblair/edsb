// Microsoft Xbox 360 controller, as Elite Dangerous reads it: through XInput, as one device the game
// calls "GamePad" whichever XInput pad is plugged in (Xbox 360, One or Series). The game names the
// four face buttons by position (GamePad_FaceDown is A, FaceRight B, FaceLeft X, FaceUp Y; before
// game version 2.3 they were Pad_A and so on) and everything else after the pad's own labels.
// The Guide (Xbox) button is not visible to the game, so it is not an input here; the model still
// shows it. Source for the names: EDRefCard's device data (bindingsData.py, github.com/richardbuckle/EDRefCard).
import type { ControlInput, DeviceControl, DeviceDef } from './types'

/** The game's device id for an XInput pad. */
export const GAMEPAD_DEVICE = 'GamePad'

function btn(key: string, label = 'Press', glyph = '●'): ControlInput {
  return { key, label, type: 'digital', glyph }
}

function axis(key: string, label: string, glyph: string): ControlInput {
  return { key, label, type: 'analog', glyph }
}

/** A thumb stick: two axes and its click. */
function stick(side: 'L' | 'R'): ControlInput[] {
  return [axis(`GamePad_${side}StickX`, 'X', '↔'), axis(`GamePad_${side}StickY`, 'Y', '↕'), btn(`GamePad_${side}Thumb`, 'Click')]
}

const controls: DeviceControl[] = [
  // Shoulders, left to right as the pad is held.
  {
    id: 'lt',
    name: 'Left trigger',
    short: 'LT',
    kind: 'trigger',
    part: 'shoulders',
    verified: true,
    inputs: [axis('GamePad_LTrigger', 'Pull', '⤓')],
  },
  { id: 'lb', name: 'Left bumper', short: 'LB', kind: 'button', part: 'shoulders', verified: true, inputs: [btn('GamePad_LBumper')] },
  { id: 'rb', name: 'Right bumper', short: 'RB', kind: 'button', part: 'shoulders', verified: true, inputs: [btn('GamePad_RBumper')] },
  {
    id: 'rt',
    name: 'Right trigger',
    short: 'RT',
    kind: 'trigger',
    part: 'shoulders',
    verified: true,
    inputs: [axis('GamePad_RTrigger', 'Pull', '⤓')],
  },
  // Left hand.
  { id: 'left-stick', name: 'Left stick', short: 'L stick', kind: 'ministick', part: 'left', verified: true, inputs: stick('L') },
  {
    id: 'dpad',
    name: 'D-pad',
    kind: 'hat',
    part: 'left',
    verified: true,
    inputs: [btn('GamePad_DPadUp', 'Up', '↑'), btn('GamePad_DPadRight', 'Right', '→'), btn('GamePad_DPadDown', 'Down', '↓'), btn('GamePad_DPadLeft', 'Left', '←')],
  },
  // Middle.
  { id: 'back', name: 'Back', kind: 'button', part: 'middle', verified: true, inputs: [btn('GamePad_Back')] },
  { id: 'start', name: 'Start', kind: 'button', part: 'middle', verified: true, inputs: [btn('GamePad_Start')] },
  // Right hand: the face buttons clockwise from the top, then the stick.
  { id: 'y', name: 'Y button', short: 'Y', kind: 'button', part: 'right', verified: true, inputs: [btn('GamePad_FaceUp')] },
  { id: 'b', name: 'B button', short: 'B', kind: 'button', part: 'right', verified: true, inputs: [btn('GamePad_FaceRight')] },
  { id: 'a', name: 'A button', short: 'A', kind: 'button', part: 'right', verified: true, inputs: [btn('GamePad_FaceDown')] },
  { id: 'x', name: 'X button', short: 'X', kind: 'button', part: 'right', verified: true, inputs: [btn('GamePad_FaceLeft')] },
  { id: 'right-stick', name: 'Right stick', short: 'R stick', kind: 'ministick', part: 'right', verified: true, inputs: stick('R') },
]

export const xbox360: DeviceDef = {
  id: GAMEPAD_DEVICE,
  name: 'Xbox 360 controller',
  short: 'Controller',
  role: 'gamepad',
  vendor: 'Microsoft',
  controls,
  // The game names a pad's inputs itself (with the pad's own button icons): no button-name file.
  buttonMapNames: {},
  stateKeys: { GamePad_Guide: 'the Guide (Xbox) button, which the game cannot see' },
  notes: 'Elite reads any XInput pad (Xbox 360, Xbox One or Series) as this one device. The Guide button is not visible to the game.',
}
