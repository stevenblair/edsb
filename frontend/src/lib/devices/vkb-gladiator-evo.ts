// VKB Gladiator NXT EVO (right hand, Space Combat Edition / Premium grip) on the NXT EVO base.
// Key numbers follow VKB's default profile as documented by EDRefCard / Joystick Diagrams. Control
// names and positions were checked against photos of the author's unit and VKB's product photos.
import type { ControlInput, DeviceControl, DeviceDef } from './types'
import { nameCaseAll } from './name-case'

const dirs = ['Up', 'Right', 'Down', 'Left'] as const
const dirGlyph: Record<(typeof dirs)[number], string> = { Up: '↑', Right: '→', Down: '↓', Left: '←' }

/** 4-way hat with push on five consecutive buttons (up, right, down, left, push). */
function hatInputs(first: number): ControlInput[] {
  const out: ControlInput[] = dirs.map((d, i) => ({
    key: `Joy_${first + i}`,
    label: d,
    type: 'digital' as const,
    glyph: dirGlyph[d],
  }))
  out.push({ key: `Joy_${first + 4}`, label: 'Push', type: 'digital', glyph: '●' })
  return out
}

function btn(n: number, label = 'Press', glyph = '●'): ControlInput {
  return { key: `Joy_${n}`, label, type: 'digital', glyph }
}

const controls: DeviceControl[] = [
  // ---- grip (Space Combat Grip Premium, right hand)
  {
    id: 'trigger',
    name: 'Trigger',
    kind: 'trigger',
    part: 'grip',
    verified: true,
    notes:
      'Orange-red curved two-stage trigger under the front of the head (index finger). Confirmed on a real unit: this lever fires Joy_1.',
    inputs: [btn(1, '1st stage', '1'), btn(2, '2nd stage', '2')],
  },
  {
    id: 'rapid-fire',
    name: 'Rapid-fire trigger',
    short: 'Rapid-fire',
    kind: 'switch',
    part: 'grip',
    verified: true,
    notes: 'Black ribbed flip trigger hanging under the nose of the head, in front of the orange trigger; momentary both ways.',
    inputs: [btn(21, 'Push', '↑'), btn(22, 'Pull', '↓')],
  },
  {
    id: 'hat-a1',
    name: 'A1 ministick',
    short: 'A1',
    kind: 'ministick',
    part: 'grip',
    verified: true,
    notes:
      'Top-left of the thumb faceplate: square, diamond-knurled cap. POV in 8-way mode (diagonals are the POV ' +
      'in-betweens); pressing it toggles the mode and is not reported as a button. In analogue mode it is a ' +
      'ministick on RX/RY.',
    inputs: [
      { key: 'Joy_POV1Up', label: 'Up', type: 'digital', glyph: '↑' },
      { key: 'Joy_POV1Right', label: 'Right', type: 'digital', glyph: '→' },
      { key: 'Joy_POV1Down', label: 'Down', type: 'digital', glyph: '↓' },
      { key: 'Joy_POV1Left', label: 'Left', type: 'digital', glyph: '←' },
      { key: 'Joy_RXAxis', label: 'X', type: 'analog', glyph: '↔' },
      { key: 'Joy_RYAxis', label: 'Y', type: 'analog', glyph: '↕' },
    ],
  },
  { id: 'button-a2', name: 'A2', kind: 'button', part: 'grip', verified: true, notes: 'Orange-red round button, bottom-left of the thumb faceplate.', inputs: [btn(3)] },
  { id: 'hat-a3', name: 'A3 hat', kind: 'hat', part: 'grip', verified: true, notes: 'Round hat with concentric rings, bottom-centre of the faceplate.', inputs: hatInputs(6) },
  { id: 'hat-a4', name: 'A4 hat', kind: 'hat', part: 'grip', verified: true, notes: 'Ribbed rectangular hat, top-right of the faceplate.', inputs: hatInputs(11) },
  { id: 'button-b1', name: 'B1', kind: 'button', part: 'grip', verified: true, notes: 'Light-grey round button on the right side of the head, low and forward.', inputs: [btn(4)] },
  { id: 'hat-c1', name: 'C1 hat', kind: 'hat', part: 'grip', verified: true, notes: 'Light-grey ribbed disc hat on the wing on the left (thumb) side of the grip, below the head.', inputs: hatInputs(16) },
  { id: 'button-d1', name: 'D1', kind: 'button', part: 'grip', verified: true, notes: 'Small light-grey button low on the front of the grip (little finger).', inputs: [btn(5)] },
  {
    id: 'stick-xy',
    name: 'Stick X/Y',
    kind: 'axis',
    part: 'grip',
    verified: true,
    inputs: [
      { key: 'Joy_XAxis', label: 'X (roll)', type: 'analog', glyph: '↔' },
      { key: 'Joy_YAxis', label: 'Y (pitch)', type: 'analog', glyph: '↕' },
    ],
  },
  {
    id: 'stick-twist',
    name: 'Twist',
    kind: 'axis',
    part: 'grip',
    verified: true,
    inputs: [{ key: 'Joy_RZAxis', label: 'Twist', type: 'analog', glyph: '⟲' }],
  },
  // ---- base (NXT EVO base): pod on the pilot side, F2 F1 F3 above Sw1, throttle wheel, En1
  {
    id: 'throttle-lever',
    name: 'Throttle wheel',
    short: 'Thr. wheel',
    kind: 'axis',
    part: 'base',
    verified: true,
    notes: 'Centre wheel with a finger paddle on the base pod, between Sw1 and En1.',
    inputs: [{ key: 'Joy_ZAxis', label: 'Throttle', type: 'analog', glyph: '↕' }],
  },
  {
    id: 'sw1',
    name: 'Sw1',
    kind: 'switch',
    part: 'base',
    verified: true,
    notes:
      'Left control on the base pod, labelled Sw1: narrow ribbed rocker with a small tab, auto-centring ' +
      '(momentary up/down). Joy_25/26 confirmed on a real unit; which of the two is up is still an assumption.',
    inputs: [btn(25, 'Up', '↑'), btn(26, 'Down', '↓')],
  },
  {
    id: 'en1',
    name: 'En1',
    kind: 'encoder',
    part: 'base',
    verified: true,
    notes:
      'Right control on the base pod, labelled En1: the largest plain ribbed wheel, a rotary encoder that sends ' +
      'one short pulse per detent. Joy_23/24 confirmed on a real unit; which of the two is up is still an assumption.',
    inputs: [btn(23, 'Turn up', '↑'), btn(24, 'Turn down', '↓')],
  },
  { id: 'button-f1', name: 'F1', kind: 'button', part: 'base', verified: true, notes: 'Centre button of the three on the base pod.', inputs: [btn(27)] },
  { id: 'button-f2', name: 'F2', kind: 'button', part: 'base', verified: true, notes: 'Left button of the three on the base pod.', inputs: [btn(28)] },
  { id: 'button-f3', name: 'F3', kind: 'button', part: 'base', verified: true, notes: 'Right button of the three on the base pod.', inputs: [btn(29)] },
]

function hatNames(prefix: string, first: number): Record<string, string> {
  const out: Record<string, string> = {}
  ;[...dirs, 'Push'].forEach((d, i) => (out[`Joy_${first + i}`] = `${prefix} ${d}`))
  return out
}

const buttonMapNames: Record<string, string> = nameCaseAll({
  Joy_1: 'Trigger 1st stage',
  Joy_2: 'Trigger 2nd stage',
  Joy_3: 'A2 red button',
  Joy_4: 'B1 head button',
  Joy_5: 'D1 pinky button',
  ...hatNames('A3 hat', 6),
  ...hatNames('A4 hat', 11),
  ...hatNames('C1 hat', 16),
  Joy_21: 'Rapid-fire push',
  Joy_22: 'Rapid-fire pull',
  Joy_23: 'Base En1 Up',
  Joy_24: 'Base En1 Down',
  Joy_25: 'Base Sw1 Up',
  Joy_26: 'Base Sw1 Down',
  Joy_27: 'Base F1',
  Joy_28: 'Base F2',
  Joy_29: 'Base F3',
  Joy_POV1Up: 'A1 hat Up',
  Joy_POV1Right: 'A1 hat Right',
  Joy_POV1Down: 'A1 hat Down',
  Joy_POV1Left: 'A1 hat Left',
  Joy_RXAxis: 'A1 ministick X',
  Joy_RYAxis: 'A1 ministick Y',
  Joy_XAxis: 'Stick X (roll)',
  Joy_YAxis: 'Stick Y (pitch)',
  Joy_RZAxis: 'Stick Twist',
  Joy_ZAxis: 'Base throttle wheel',
})

export const vkbGladiatorEvo: DeviceDef = {
  id: '231D0200',
  name: 'VKB Gladiator NXT EVO (right)',
  short: 'Stick',
  role: 'stick',
  vendor: 'VKB',
  controls,
  buttonMapNames,
  stateKeys: {
    Joy_261: 'A1 click: toggles A1 between 8-way hat (normal) and analogue ministick (alternate, LED lit)',
  },
  notes:
    'Numbering is VKB\'s default profile (EDRefCard). A custom VKBDevCfg profile can renumber everything; ' +
    'A1 push is the 8-way/analogue mode switch and has no button of its own. On the EVO base the right pod ' +
    'control is the En1 encoder (Joy_23/24, as on the older base) and the left one the Sw1 rocker (Joy_25/26), ' +
    'confirmed on a real unit.',
}

/** Swap the words "left" and "right" (a note about one side of the grip, for the other hand). */
function otherSide(text: string): string {
  return text.replace(/\b(left|right|Left|Right)\b/g, (w) => ({ left: 'right', right: 'left', Left: 'Right', Right: 'Left' })[w as 'left'])
}

/**
 * The left-hand Gladiator NXT EVO: VKB sells the grip in a left-hand version, the mirror image of the
 * right-hand one, on the same base. The game sees it as a separate device (EDRefCard:
 * "VKB-Gladiator-NXT-Premium-Left", 231D0201), so its bindings are kept apart from the right-hand
 * stick's. Its inputs are taken to be numbered like the right-hand grip's (VKB's default profile);
 * that is not confirmed on a unit, so the grip's controls are marked as such. Hat directions are
 * where they point (Right is to the pilot's right), not mirrored.
 */
export const vkbGladiatorEvoLeft: DeviceDef = {
  ...vkbGladiatorEvo,
  id: '231D0201',
  name: 'VKB Gladiator NXT EVO (left)',
  short: 'Left stick', // it can be there beside a right-hand one
  hand: 'left',
  controls: controls.map((c) =>
    c.part === 'grip'
      ? {
          ...c,
          verified: false,
          notes: `${c.notes ? `${otherSide(c.notes)} ` : ''}Numbering assumed to match the right-hand grip.`,
        }
      : c,
  ),
  notes:
    'Left-hand grip (the mirror image of the right-hand one) on the same EVO base. Numbering is taken to be ' +
    'VKB\'s default profile, as on the right-hand grip; not yet confirmed on a left-hand unit.',
}

const UNCONFIRMED = "Numbering taken to be VKB's default profile, as on the right-hand Gladiator EVO; not yet confirmed on a unit."

/** The same controls with every key marked as inferred: devices whose numbering nobody has checked. */
function unconfirmed(list: DeviceControl[]): DeviceControl[] {
  return list.map((c) => ({ ...c, verified: false, notes: `${c.notes ? `${c.notes} ` : ''}Numbering not confirmed on this device.` }))
}

/**
 * The right-hand Gladiator NXT EVO with VKB's SEM module on its base. It has a USB id of its own, so
 * to the game it is another device. The module's switches are not on the model.
 */
export const vkbGladiatorEvoSem: DeviceDef = {
  ...vkbGladiatorEvo,
  id: '231D0204',
  name: 'VKB Gladiator NXT EVO SEM (right)',
  controls: unconfirmed(controls),
  notes: `${UNCONFIRMED} The SEM module's own switches are not shown.`,
}

/**
 * The Omni Throttle: a Gladiator NXT EVO whose grip stands on an adapter that carries it outboard and
 * lays it back across the base (three/stick-parts/omni.ts), held in the other hand from the stick and
 * used as a throttle that also moves sideways and twists. Same grip and base as the stick, with USB
 * ids of its own (231D3201 left, 231D3200 right). Its axes are named for what the hand does, since
 * what they fly (thrust, usually) is the player's choice.
 */
function omniThrottle(id: string, base: DeviceDef, side: 'left' | 'right'): DeviceDef {
  return {
    ...base,
    id,
    name: `VKB Gladiator NXT EVO Omni Throttle (${side})`,
    short: 'Omni throttle',
    place: 'throttle',
    controls: unconfirmed(controls).map((c, i) => {
      // The notes are written for the right-hand grip.
      const notes = c.part === 'grip' && side === 'left' ? otherSide(c.notes ?? '') : c.notes
      if (controls[i].id !== 'stick-xy') return { ...c, notes }
      return {
        ...c,
        name: 'Grip X/Y',
        notes,
        inputs: [
          { key: 'Joy_XAxis', label: 'X (left / right)', type: 'analog', glyph: '↔' },
          { key: 'Joy_YAxis', label: 'Y (forward / back)', type: 'analog', glyph: '↕' },
        ],
      }
    }),
    buttonMapNames: {
      ...buttonMapNames,
      ...nameCaseAll({ Joy_XAxis: 'Grip X (left / right)', Joy_YAxis: 'Grip Y (forward / back)', Joy_RZAxis: 'Grip Twist' }),
    },
    notes: `${UNCONFIRMED} The adapter's shape was measured from VKB's product photos.`,
  }
}

export const vkbOmniThrottleLeft: DeviceDef = omniThrottle('231D3201', vkbGladiatorEvoLeft, 'left')
export const vkbOmniThrottleRight: DeviceDef = omniThrottle('231D3200', vkbGladiatorEvo, 'right')
