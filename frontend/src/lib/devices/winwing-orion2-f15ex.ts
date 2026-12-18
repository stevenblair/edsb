// WinWing Orion Throttle Base II with the F-15EX ("StrikeAce EX") split throttle grips, L + R.
//
// Numbering. Base: the official "T2 THROTTLE BASE II" user manual V1.1 (2023.11, section 2.1 key/switch
// arrangement) numbers every base control, and it agrees with the Joystick Diagrams community template
// (github.com/Rexeh/joystick-diagrams) control for control. Grips and the
// two lever detent switches (112/113): template only.
// Names. Base controls carry the legends printed on the panel (checked on the author's photos). Grip
// controls carry no legends; they are named after their shape and place on the real grips (author's
// video, review photos) and, where it is a safe match, the F-15E function they mirror.
// verified: true only where the manual, the template and the printed legend agree and the control has
// one unambiguous meaning per key. For multi-position toggles the control is certain but which number
// is which printed position follows the manual's stacking order, so they stay unverified.
import type { ControlInput, DeviceControl, DeviceDef } from './types'
import { nameCase } from './name-case'

const dirs = ['Up', 'Right', 'Down', 'Left'] as const
const dirGlyph: Record<(typeof dirs)[number], string> = { Up: '↑', Right: '→', Down: '↓', Left: '←' }

function btn(n: number, label = 'Press', glyph = '●'): ControlInput {
  return { key: `Joy_${n}`, label, type: 'digital', glyph }
}

/** 4-way hat with push, given its up/right/down/left/push button numbers. */
function hat(up: number, right: number, down: number, left: number, push: number): ControlInput[] {
  const nums = [up, right, down, left]
  const out: ControlInput[] = dirs.map((d, i) => btn(nums[i], d, dirGlyph[d]))
  out.push(btn(push, 'Push', '●'))
  return out
}

/** Encoder as printed on the panel: "- PUSH +". */
function enc(minus: number, plus: number, push: number): ControlInput[] {
  return [btn(minus, 'Turn −', '−'), btn(plus, 'Turn +', '+'), btn(push, 'Push', '●')]
}

function axis(key: string, label: string, glyph = '↕'): ControlInput {
  return { key, label, type: 'analog', glyph }
}

const MANUAL = 'Numbering confirmed by the T2 base manual (section 2.1) and the Joystick Diagrams template.'
const ORDER =
  'Control confirmed by the T2 base manual and the template; which number is which printed position ' +
  'follows the manual\'s stacking order (first number = position printed first / forward).'
const GRIP = 'Grip numbering from the Joystick Diagrams template only (no grip manual text available).'

const controls: DeviceControl[] = [
  // ---------------------------------------------------------------- levers (in the quadrant well)
  {
    id: 'rh-lever',
    name: 'Right throttle (RX)',
    short: 'R throttle',
    kind: 'lever',
    part: 'right handle',
    verified: true,
    notes:
      'Right lever, printed RX beside its slot. Manual and template both give 30 = IDLE detent and ' +
      '1 = OFF (cut-off). ' + MANUAL,
    inputs: [axis('Joy_RXAxis', 'Lever', '↕'), btn(30, 'IDLE detent', 'I'), btn(1, 'OFF (cut-off)', 'O')],
  },
  {
    id: 'lh-lever',
    name: 'Left throttle (RY)',
    short: 'L throttle',
    kind: 'lever',
    part: 'left handle',
    verified: true,
    notes: 'Left lever, printed RY beside its slot. Manual and template: 31 = IDLE detent, 2 = OFF. ' + MANUAL,
    inputs: [axis('Joy_RYAxis', 'Lever', '↕'), btn(31, 'IDLE detent', 'I'), btn(2, 'OFF (cut-off)', 'O')],
  },
  {
    id: 'rh-lever-detent',
    name: 'Right lever front detent',
    short: 'R detent',
    kind: 'button',
    part: 'right handle',
    verified: false,
    notes:
      'Template connector for 112 ends at the forward end of the right lever channel (MIL/AB detent or ' +
      'finger-lift switch). Not in the base manual. Inferred.',
    inputs: [btn(112, 'Detent')],
  },
  {
    id: 'lh-lever-detent',
    name: 'Left lever front detent',
    short: 'L detent',
    kind: 'button',
    part: 'left handle',
    verified: false,
    notes: 'Template connector for 113 ends at the forward end of the left lever channel. Not in the base manual. Inferred.',
    inputs: [btn(113, 'Detent')],
  },

  // ---------------------------------------------------------------- right grip, inboard (thumb) face
  {
    id: 'rh-speedbrake',
    name: 'Speed brake switch',
    short: 'Speed brake',
    kind: 'switch',
    part: 'right handle',
    verified: false,
    notes:
      'Chunky grey T head on a hex nut at the bottom of the thumb face, under the rocker; 3 positions. F-15 ' +
      'speed brake by position. Position order = template row order. ' + GRIP,
    inputs: [btn(3, 'Fwd', '↑'), btn(4, 'Centre', '·'), btn(5, 'Aft', '↓')],
  },
  {
    id: 'rh-coolie',
    name: 'Ribbed rocker hat',
    short: 'Rocker hat',
    kind: 'hat',
    part: 'right handle',
    verified: false,
    notes: 'Black ribbed rocker in a round bezel, lower middle of the thumb face; 4-way + push. ' + GRIP,
    inputs: hat(6, 7, 8, 9, 10),
  },
  {
    id: 'rh-top-button',
    name: 'Small thumb button',
    short: 'Thumb btn',
    kind: 'button',
    part: 'right handle',
    verified: false,
    notes: 'Small black round button, lower aft corner of the thumb face. ' + GRIP,
    inputs: [btn(11)],
  },
  {
    id: 'rh-dome-hat',
    name: 'Castle switch',
    short: 'Castle',
    kind: 'hat',
    part: 'right handle',
    verified: false,
    notes:
      'Black stepped cone at the aft edge of the thumb face (the F-15 weapon-select "castle" position); ' +
      '4-way + push. ' + GRIP,
    inputs: hat(12, 13, 14, 15, 16),
  },
  {
    id: 'rh-square-hat',
    name: 'Square hat',
    kind: 'hat',
    part: 'right handle',
    verified: false,
    notes: 'Black ribbed square hat in a square bezel, middle of the thumb face; 4-way + push. ' + GRIP,
    inputs: hat(17, 18, 19, 20, 21),
  },
  {
    id: 'rh-boat',
    name: 'Boat switch',
    kind: 'switch',
    part: 'right handle',
    verified: false,
    notes:
      'Grey ribbed knob with a raised fin, top aft of the thumb face; 3 positions. Position order = ' +
      'template row order. ' + GRIP,
    inputs: [btn(22, 'Fwd', '↑'), btn(23, 'Centre', '·'), btn(24, 'Aft', '↓')],
  },
  {
    id: 'rh-side-5way',
    name: 'Thumb wheel',
    kind: 'hat',
    part: 'right handle',
    verified: false,
    notes:
      'Black geared wheel at the top front of the thumb face, lying parallel to the face with its ' +
      'teeth showing past the front corner; a round hub cap with a small dome in its middle clicks it ' +
      '(product pictures). Template lists 43, 25, 26 (PUSH), 27, 44 without direction tags; directions ' +
      'inferred from row order (Up / Down roll the wheel).',
    inputs: [btn(43, 'Up', '↑'), btn(25, 'Right', '→'), btn(27, 'Down', '↓'), btn(44, 'Left', '←'), btn(26, 'Push', '●')],
  },
  // ---------------------------------------------------------------- right grip, front face (upper band)
  {
    id: 'rh-front-hat',
    name: 'Front hat',
    kind: 'hat',
    part: 'right handle',
    verified: false,
    notes: 'Domed hat with concentric steps at the inboard end of the front face; 4-way + push. ' + GRIP,
    inputs: hat(28, 29, 32, 33, 34),
  },
  {
    id: 'rh-tdc',
    name: 'TDC ministick',
    short: 'TDC',
    kind: 'ministick',
    part: 'right handle',
    verified: false,
    notes:
      'Analogue ministick (target designator) in a square bezel on the front face. Template: AXIS_X / ' +
      'AXIS_Y, push = 35, and in SimAppPro "Button mode" 36/37/38/39 = up/right/down/left. The user\'s ' +
      'file also binds Joy_POV1 on this device; the ministick is the only control with an alternative ' +
      'digital mode, so POV1 is assumed to be its hat mode. Inferred.',
    inputs: [
      axis('Joy_XAxis', 'X', '↔'),
      axis('Joy_YAxis', 'Y', '↕'),
      btn(35, 'Push', '●'),
      btn(36, 'Up (btn mode)', '↑'),
      btn(37, 'Right (btn mode)', '→'),
      btn(38, 'Down (btn mode)', '↓'),
      btn(39, 'Left (btn mode)', '←'),
      { key: 'Joy_POV1Up', label: 'Up (POV)', type: 'digital', glyph: '↑' },
      { key: 'Joy_POV1Right', label: 'Right (POV)', type: 'digital', glyph: '→' },
      { key: 'Joy_POV1Down', label: 'Down (POV)', type: 'digital', glyph: '↓' },
      { key: 'Joy_POV1Left', label: 'Left (POV)', type: 'digital', glyph: '←' },
    ],
  },
  {
    id: 'rh-antenna-wheel',
    name: 'Antenna elevation wheel',
    short: 'Ant. wheel',
    kind: 'axis',
    part: 'right handle',
    verified: false,
    notes:
      'Knurled thumbwheel on the front face towards the outboard end (AXIS_Z). Buttons 40/41/42 are ' +
      'grouped with it in the template without position tags; assumed to be its three detent zones. ' + GRIP,
    inputs: [axis('Joy_ZAxis', 'Wheel', '↕'), btn(40, 'Zone 1', '1'), btn(41, 'Zone 2', '2'), btn(42, 'Zone 3', '3')],
  },

  // ---------------------------------------------------------------- left grip
  {
    id: 'lh-top-button',
    name: 'Front button, inboard',
    short: 'Front in',
    kind: 'button',
    part: 'left handle',
    verified: false,
    notes:
      'One of the two small round buttons either side of the mic hat on the front face. Which of 50/56 ' +
      'is the inboard one is not established. ' + GRIP,
    inputs: [btn(50)],
  },
  {
    id: 'lh-mic-hat',
    name: 'Mic switch hat',
    short: 'Mic hat',
    kind: 'hat',
    part: 'left handle',
    verified: false,
    notes: 'Black castle hat on a round boss in the middle of the front face (F-15 mic switch position); 4-way + push. ' + GRIP,
    inputs: hat(51, 52, 53, 54, 55),
  },
  {
    id: 'lh-front-button',
    name: 'Front button, outboard',
    short: 'Front out',
    kind: 'button',
    part: 'left handle',
    verified: false,
    notes: 'Small round button outboard of the mic hat on the front face (see Front button, inboard). ' + GRIP,
    inputs: [btn(56)],
  },
  {
    id: 'lh-toggle',
    name: 'End toggle switch',
    short: 'End toggle',
    kind: 'switch',
    part: 'left handle',
    verified: false,
    notes:
      'Silver square-bat 3-position toggle on the outboard end, below and forward of the white knob. ' +
      'Position order = template row order. ' + GRIP,
    inputs: [btn(57, 'Up', '↑'), btn(58, 'Centre', '·'), btn(59, 'Down', '↓')],
  },
  {
    id: 'lh-rotary',
    name: 'White end knob',
    short: 'End knob',
    kind: 'axis',
    part: 'left handle',
    verified: false,
    notes:
      'Large white castellated knob on the outboard end (AXIS_RZ). Buttons 60/61/62 share its template ' +
      'box without position tags; assumed detent zones. ' + GRIP,
    inputs: [axis('Joy_RZAxis', 'Knob', '↻'), btn(60, 'Zone 1', '1'), btn(61, 'Zone 2', '2'), btn(62, 'Zone 3', '3')],
  },

  // ---------------------------------------------------------------- base: front legend strip
  {
    id: 'launch-bar',
    name: 'LAUNCH BAR',
    kind: 'switch',
    part: 'base',
    verified: false,
    notes: 'Printed LAUNCH BAR: RETRACT (forward) / EXTEND (aft). ' + ORDER,
    inputs: [btn(65, 'RETRACT', '↑'), btn(66, 'EXTEND', '↓')],
  },
  {
    id: 'hook',
    name: 'HOOK',
    kind: 'switch',
    part: 'base',
    verified: false,
    notes: 'Printed HOOK: UP / DN. ' + ORDER,
    inputs: [btn(67, 'UP', '↑'), btn(68, 'DN', '↓')],
  },
  {
    id: 'wing-fold',
    name: 'WING FOLD',
    kind: 'switch',
    part: 'base',
    verified: true,
    notes:
      'Light grey rotary knob printed WING FOLD: FOLD / HOLD / SPREAD, PUSH REL/LOCK. 69 = FOLD, 70 = HOLD, ' +
      '71 = SPREAD, 72 = the push, as in the manual; FOLD reads as 69 on a real unit. ' + MANUAL,
    inputs: [btn(69, 'FOLD', '↶'), btn(70, 'HOLD', '·'), btn(71, 'SPREAD', '↷'), btn(72, 'PUSH (REL/LOCK)', '●')],
  },
  {
    id: 'ldg-gear',
    name: 'LDG GEAR',
    kind: 'switch',
    part: 'base',
    verified: false,
    notes: 'Printed LDG GEAR: UP / DN. ' + ORDER,
    inputs: [btn(73, 'UP', '↑'), btn(74, 'DN', '↓')],
  },
  {
    id: 'park-brake',
    name: 'PARK BRK',
    kind: 'switch',
    part: 'base',
    verified: false,
    notes: 'Printed PARK BRK: PARK / OFF. ' + ORDER,
    inputs: [btn(75, 'PARK', '↑'), btn(76, 'OFF', '↓')],
  },
  {
    id: 'flap',
    name: 'FLAP',
    kind: 'switch',
    part: 'base',
    verified: false,
    notes: 'Flat-tab toggle printed FLAP: AUTO / HALF / FULL. ' + ORDER,
    inputs: [btn(77, 'AUTO', '↑'), btn(78, 'HALF', '·'), btn(79, 'FULL', '↓')],
  },

  // ---------------------------------------------------------------- base: right-hand column
  {
    id: 'panel-button',
    name: 'Red panel button',
    short: 'Red button',
    kind: 'button',
    part: 'base',
    verified: true,
    notes: 'Unlabelled round red button below the SYSTEM STATUS INDICATOR. ' + MANUAL,
    inputs: [btn(80)],
  },
  {
    id: 'ag',
    name: 'A/G',
    kind: 'button',
    part: 'base',
    verified: true,
    notes: 'Square lit A/G button. ' + MANUAL,
    inputs: [btn(81)],
  },
  {
    id: 'aa',
    name: 'A/A',
    kind: 'button',
    part: 'base',
    verified: true,
    notes: 'Square lit A/A button. ' + MANUAL,
    inputs: [btn(82)],
  },
  {
    id: 'hmd',
    name: 'HMD',
    kind: 'encoder',
    part: 'base',
    verified: true,
    notes: 'Grey knob printed HMD, - PUSH +. Manual: 83 (-) / 85 (push) / 84 (+). ' + MANUAL,
    inputs: enc(83, 84, 85),
  },
  {
    id: 'slider',
    name: 'Slider',
    kind: 'axis',
    part: 'base',
    verified: false,
    notes:
      'Light grey finned lever standing in a slot, printed Slider, INCR (forward) / DECR (aft): push the fin ' +
      'forward to increase. AXIS_SLIDER_1 = ED Joy_UAxis (fin fully forward reads -1). ' +
      'The manual lists 106/107/108 beside it without saying which is which; assumed INCR end / middle / ' +
      'DECR end zones.',
    inputs: [axis('Joy_UAxis', 'Slider', '↕'), btn(106, 'INCR zone', '1'), btn(107, 'Mid zone', '2'), btn(108, 'DECR zone', '3')],
  },
  {
    id: 'dial',
    name: 'Dial',
    kind: 'axis',
    part: 'base',
    verified: false,
    notes:
      'Light grey finned lever standing in a slot, printed Dial, INCR (forward) / DECR (aft): push the fin ' +
      'forward to increase. AXIS_SLIDER_2 = ED Joy_VAxis (fin fully forward reads -1). ' +
      '109/110/111 assumed INCR end / middle / DECR end zones (manual gives no order).',
    inputs: [axis('Joy_VAxis', 'Dial', '↕'), btn(109, 'INCR zone', '1'), btn(110, 'Mid zone', '2'), btn(111, 'DECR zone', '3')],
  },

  // ---------------------------------------------------------------- base: aft panels
  {
    id: 'roll',
    name: 'ROLL',
    kind: 'switch',
    part: 'base',
    verified: false,
    notes: 'Printed ROLL: HDG SEL / ATT HOLD / STRG SEL. ' + ORDER,
    inputs: [btn(86, 'HDG SEL', '↑'), btn(87, 'ATT HOLD', '·'), btn(88, 'STRG SEL', '↓')],
  },
  {
    id: 'pitch',
    name: 'PITCH',
    kind: 'switch',
    part: 'base',
    verified: false,
    notes:
      'Printed PITCH: ALT HOLD forward, A/P OFF beside the switch (centre), ATT HOLD aft. Key positions measured ' +
      'on this unit: 89 = forward, 90 = centre (every move passes through it), 91 = aft. Which printed ' +
      'name belongs to the centre and aft positions is read from the legend layout.',
    inputs: [btn(89, 'ALT HOLD', '↑'), btn(90, 'A/P OFF', '·'), btn(91, 'ATT HOLD', '↓')],
  },
  {
    id: 'adv-mode',
    name: 'ADV MODE',
    kind: 'button',
    part: 'base',
    verified: true,
    notes: 'Red button printed ADV MODE, ENG/DIS. ' + MANUAL,
    inputs: [btn(92)],
  },
  {
    id: 'master-arm',
    name: 'MASTER ARM',
    kind: 'switch',
    part: 'base',
    verified: false,
    notes: 'Printed MASTER ARM: ARM / SAFE / SIM. ' + ORDER,
    inputs: [btn(93, 'ARM', '↑'), btn(94, 'SAFE', '·'), btn(95, 'SIM', '↓')],
  },
  {
    id: 'jett',
    name: 'JETT',
    kind: 'button',
    part: 'base',
    verified: true,
    notes: 'Red button on the orange/white hazard-striped JETT plate. ' + MANUAL,
    inputs: [btn(96)],
  },
  {
    id: 'hdg',
    name: 'HDG',
    kind: 'encoder',
    part: 'base',
    verified: true,
    notes: 'Grey knob printed HDG, - PUSH +. Manual: 97 (-) / 99 (push) / 98 (+). ' + MANUAL,
    inputs: enc(97, 98, 99),
  },
  {
    id: 'crs',
    name: 'CRS',
    kind: 'encoder',
    part: 'base',
    verified: true,
    notes: 'Grey knob printed CRS, - PUSH +. Manual: 100 (-) / 102 (push) / 101 (+). ' + MANUAL,
    inputs: enc(100, 101, 102),
  },
  {
    id: 'panel-lts',
    name: 'PANEL LTS',
    kind: 'encoder',
    part: 'base',
    verified: true,
    notes: 'Grey knob printed PANEL LTS, - PUSH +. Manual: 103 (-) / 105 (push) / 104 (+). ' + MANUAL,
    inputs: enc(103, 104, 105),
  },
]

/** Short names for ED's own controls menu (DeviceButtonMaps/4098BD64.buttonMap). */
const prefix: Record<string, string> = {
  'rh-lever': 'R throttle',
  'rh-lever-detent': 'R detent',
  'rh-speedbrake': 'Spd brake',
  'rh-coolie': 'Rocker hat',
  'rh-top-button': 'R thumb btn',
  'rh-dome-hat': 'Castle',
  'rh-square-hat': 'Square hat',
  'rh-boat': 'Boat sw',
  'rh-side-5way': 'Thumb wheel',
  'rh-front-hat': 'Front hat',
  'rh-tdc': 'TDC',
  'rh-antenna-wheel': 'Ant elev',
  'lh-lever': 'L throttle',
  'lh-lever-detent': 'L detent',
  'lh-top-button': 'L btn in',
  'lh-mic-hat': 'Mic hat',
  'lh-front-button': 'L btn out',
  'lh-toggle': 'L end toggle',
  'lh-rotary': 'L white knob',
  'launch-bar': 'LAUNCH BAR',
  hook: 'HOOK',
  'wing-fold': 'WING FOLD',
  'ldg-gear': 'LDG GEAR',
  'park-brake': 'PARK BRK',
  flap: 'FLAP',
  'panel-button': 'Red btn',
  ag: 'A/G',
  aa: 'A/A',
  hmd: 'HMD',
  slider: 'Slider',
  dial: 'Dial',
  roll: 'ROLL',
  pitch: 'PITCH',
  'adv-mode': 'ADV MODE',
  'master-arm': 'MASTER ARM',
  jett: 'JETT',
  hdg: 'HDG',
  crs: 'CRS',
  'panel-lts': 'PANEL LTS',
}

function shortRole(c: DeviceControl, i: ControlInput): string {
  if (c.inputs.length === 1 && i.label === 'Press') return ''
  return i.label
    .replace(' (btn mode)', ' btn')
    .replace(' (POV)', ' POV')
    .replace('OFF (cut-off)', 'OFF')
    .replace('IDLE detent', 'IDLE')
    .replace('PUSH (REL/LOCK)', 'PUSH')
}

function buildButtonMapNames(cs: DeviceControl[]): Record<string, string> {
  const out: Record<string, string> = {}
  for (const c of cs) {
    for (const i of c.inputs) {
      const base = prefix[c.id] ?? c.name
      let role = shortRole(c, i)
      // "R detent" + "Detent" is "R detent", not "R detent detent". A printed position that repeats
      // the legend (WING FOLD: FOLD) stays, so each position keeps a name of its own.
      if (role && role !== role.toUpperCase() && role.toLowerCase() === base.split(' ').pop()!.toLowerCase()) role = ''
      let name = nameCase(role ? `${base} ${role}` : base)
      if (name.length > 24) name = name.slice(0, 24).trimEnd()
      out[i.key] = name
    }
  }
  return out
}

export const winwingOrion2F15ex: DeviceDef = {
  id: '4098BD64',
  name: 'WinWing Orion Throttle Base II + F-15EX handles',
  short: 'Throttle',
  role: 'throttle',
  vendor: 'WinWing',
  controls,
  // The base's lever lock couples the two levers.
  pairedLevers: ['rh-lever', 'lh-lever'],
  // Behind IDLE each lever's OFF key; through the front of its channel, its front detent key.
  leverZones: { 'rh-lever': { reverse: 'Joy_1', turbo: 'Joy_112' }, 'lh-lever': { reverse: 'Joy_2', turbo: 'Joy_113' } },
  buttonMapNames: buildButtonMapNames(controls),
  notes:
    'Base numbering confirmed by the official T2 THROTTLE BASE II manual (V1.1, section 2.1), which ' +
    'agrees with the Joystick Diagrams template; base names are the printed panel legends. Grip ' +
    'numbering is from the template only and grip names follow the real grips\' shapes and positions ' +
    '(factory numbering assumed throughout).',
}
