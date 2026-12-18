// Mouse, right-handed (graphite). The game sees it as its one "Mouse" device: five buttons, the
// wheel and the pointer's travel. Key names follow ../input/kbm-keys.ts; control positions were
// checked against product images and the maker's getting-started diagram.
import type { DeviceControl, DeviceDef } from './types'

const controls: DeviceControl[] = [
  {
    id: 'left-button',
    name: 'Left button',
    short: 'Left btn',
    kind: 'button',
    part: 'top',
    inputs: [{ key: 'Mouse_1', label: 'Click', type: 'digital' }],
  },
  {
    id: 'right-button',
    name: 'Right button',
    short: 'Right btn',
    kind: 'button',
    part: 'top',
    inputs: [{ key: 'Mouse_2', label: 'Click', type: 'digital' }],
  },
  {
    id: 'wheel',
    name: 'Scroll wheel',
    short: 'Wheel',
    kind: 'encoder',
    part: 'top',
    notes: 'Steel wheel between the main buttons. Rolling it away from you is the positive direction.',
    inputs: [
      { key: 'Mouse_ZAxis', label: 'Roll', type: 'analog', glyph: '↕' },
      { key: 'Mouse_3', label: 'Click', type: 'digital', glyph: '●' },
    ],
  },
  {
    id: 'forward-button',
    name: 'Forward button',
    short: 'Forward',
    kind: 'button',
    part: 'thumb side',
    notes: 'The front one of the two buttons under the thumb wheel.',
    inputs: [{ key: 'Mouse_5', label: 'Click', type: 'digital' }],
  },
  {
    id: 'back-button',
    name: 'Back button',
    short: 'Back',
    kind: 'button',
    part: 'thumb side',
    notes: 'The rear one of the two buttons under the thumb wheel, nearest the palm.',
    inputs: [{ key: 'Mouse_4', label: 'Click', type: 'digital' }],
  },
  {
    id: 'movement',
    name: 'Movement',
    kind: 'axis',
    part: 'body',
    notes:
      'Sliding the mouse on the desk. Positive is to the right, and towards you. The game flies with the mouse ' +
      'through its "Mouse X-axis" and "Mouse Y-axis" options rather than through a binding on this control, and ' +
      'the ship in this app follows those options.',
    inputs: [
      { key: 'Mouse_XAxis', label: 'Left / right', type: 'analog', glyph: '↔' },
      { key: 'Mouse_YAxis', label: 'Forward / back', type: 'analog', glyph: '↕' },
    ],
  },
]

export const mouse: DeviceDef = {
  id: 'Mouse',
  name: 'Mouse',
  short: 'Mouse',
  role: 'mouse',
  vendor: '',
  controls,
  // Left-handed: the mirror image of this mouse. The button on the left is still the left
  // button (Mouse_1), and moving it to the right is still positive.
  mirror: {
    controls: [['left-button', 'right-button']],
    keys: [['Mouse_1', 'Mouse_2']],
    axes: ['Mouse_XAxis'],
  },
  buttonMapNames: {
    Mouse_1: 'Left button',
    Mouse_2: 'Right button',
    Mouse_3: 'Wheel click',
    Mouse_4: 'Back button',
    Mouse_5: 'Forward button',
    Mouse_XAxis: 'Move left / right',
    Mouse_YAxis: 'Move forward / back',
    Mouse_ZAxis: 'Wheel',
  },
  notes:
    'The thumb wheel, the gesture button under the thumb rest and the wheel-mode button behind the scroll wheel ' +
    'are not mouse inputs the game can bind.',
}
