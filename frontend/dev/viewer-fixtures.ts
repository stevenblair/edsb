// Harness-only fixtures: small fake DeviceDefs (used with placeholder models when the real ones
// are missing) and a deterministic sample-label generator that works for any DeviceDef.
import type { ControlInput, ControlKind, DeviceControl, DeviceDef } from '../src/lib/devices/types'
import type { ControlLabel, LabelTone } from '../src/lib/three/types'

const HAT: [string, string][] = [
  ['Up', '↑'],
  ['Right', '→'],
  ['Down', '↓'],
  ['Left', '←'],
  ['Push', '●'],
]

let joy = 1
function inputs(kind: ControlKind): ControlInput[] {
  switch (kind) {
    case 'hat':
      return HAT.map(([label, glyph]) => ({ key: `Joy_${joy++}`, label, type: 'digital', glyph }))
    case 'ministick':
      return [
        { key: `Joy_X${joy}`, label: 'X', type: 'analog', glyph: '↔' },
        { key: `Joy_Y${joy++}`, label: 'Y', type: 'analog', glyph: '↕' },
        { key: `Joy_${joy++}`, label: 'Push', type: 'digital', glyph: '●' },
      ]
    case 'axis':
    case 'lever':
      return [{ key: `Joy_A${joy++}`, label: 'Axis', type: 'analog', glyph: '↕' }]
    case 'encoder':
    case 'switch':
      return [
        { key: `Joy_${joy++}`, label: '+', type: 'digital', glyph: '+' },
        { key: `Joy_${joy++}`, label: '−', type: 'digital', glyph: '−' },
      ]
    case 'trigger':
      return [
        { key: `Joy_${joy++}`, label: '1st stage', type: 'digital', glyph: '1' },
        { key: `Joy_${joy++}`, label: '2nd stage', type: 'digital', glyph: '2' },
      ]
    default:
      return [{ key: `Joy_${joy++}`, label: 'Press', type: 'digital', glyph: '●' }]
  }
}

function c(id: string, name: string, kind: ControlKind, part: string): DeviceControl {
  return { id, name, kind, part, inputs: inputs(kind) }
}

export function fakeStick(): DeviceDef {
  joy = 1
  return {
    id: '231D0200',
    name: 'VKB Gladiator EVO (right) — placeholder',
    short: 'Stick',
    role: 'stick',
    vendor: 'VKB',
    buttonMapNames: {},
    controls: [
      c('trigger', 'Trigger', 'trigger', 'grip'),
      c('rapid-fire', 'Rapid-fire lever', 'switch', 'grip'),
      c('hat-a1', 'A1 hat', 'hat', 'grip'),
      c('button-a2', 'A2 red button', 'button', 'grip'),
      c('hat-a3', 'A3 hat', 'hat', 'grip'),
      c('hat-a4', 'A4 hat', 'hat', 'grip'),
      c('button-b1', 'B1 side', 'button', 'grip'),
      c('hat-c1', 'C1 hat', 'hat', 'grip'),
      c('button-d1', 'D1 pinky', 'button', 'grip'),
      c('stick-xy', 'Stick X/Y', 'axis', 'grip'),
      c('twist', 'Twist', 'axis', 'grip'),
      c('sw1', 'Sw1 rocker', 'switch', 'base'),
      c('en1', 'En1 encoder', 'encoder', 'base'),
      c('button-f1', 'F1', 'button', 'base'),
      c('button-f2', 'F2', 'button', 'base'),
      c('button-f3', 'F3', 'button', 'base'),
      c('base-lever', 'Base throttle', 'lever', 'base'),
    ],
  }
}

export function fakeThrottle(many = false): DeviceDef {
  joy = 1
  const controls: DeviceControl[] = [
    c('lh-lever', 'Left lever', 'lever', 'left handle'),
    c('lh-hat-1', 'Comms hat', 'hat', 'left handle'),
    c('lh-hat-2', 'Mic switch', 'hat', 'left handle'),
    c('lh-ministick', 'Ministick', 'ministick', 'left handle'),
    c('lh-button-1', 'Pinky', 'button', 'left handle'),
    c('lh-switch-1', 'Chaff/flare', 'switch', 'left handle'),
    c('lh-button-2', 'Cage', 'button', 'left handle'),
    c('lh-encoder', 'Antenna knob', 'encoder', 'left handle'),
    c('rh-lever', 'Right lever', 'lever', 'right handle'),
    c('rh-coolie', 'Coolie hat', 'hat', 'right handle'),
    c('rh-dome', 'Dome hat', 'hat', 'right handle'),
    c('rh-boat', 'Boat switch', 'switch', 'right handle'),
    c('rh-speedbrake', 'Speedbrake', 'switch', 'right handle'),
    c('rh-button-1', 'Top button', 'button', 'right handle'),
    c('rh-button-2', 'Side button', 'button', 'right handle'),
    c('rh-square', 'Square hat', 'hat', 'right handle'),
    c('base-friction', 'Friction', 'axis', 'base'),
    c('base-enc-1', 'Encoder 1', 'encoder', 'base'),
    c('base-enc-2', 'Encoder 2', 'encoder', 'base'),
    c('base-switch-1', 'Toggle 1', 'switch', 'base'),
    c('base-switch-2', 'Toggle 2', 'switch', 'base'),
    c('base-button-1', 'Base B1', 'button', 'base'),
    c('base-button-2', 'Base B2', 'button', 'base'),
    c('base-button-3', 'Base B3', 'button', 'base'),
  ]
  if (many) for (let i = 1; i <= 40; i++) controls.push(c(`panel-${i}`, `Panel ${i}`, i % 7 === 0 ? 'switch' : 'button', 'panel'))
  return {
    id: '4098BD64',
    name: 'WinWing Orion Throttle II + F15EX — placeholder',
    short: 'Throttle',
    role: 'throttle',
    vendor: 'WinWing',
    buttonMapNames: {},
    controls,
  }
}

const POOL: Record<Exclude<LabelTone, 'none'>, string[]> = {
  combat: [
    'Primary fire',
    'Secondary fire',
    'Next hostile',
    'Previous hostile',
    'Target ahead',
    'Highest threat',
    'Next subsystem',
    'Cycle fire group',
    'Deploy hardpoints',
    'Deploy heat sink',
    'Deploy chaff',
    'Use shield cell',
  ],
  flight: [
    'Engine boost',
    'Flight assist',
    'Supercruise',
    'Hyperspace jump',
    'Landing gear',
    'Thrust up',
    'Thrust down',
    'Thrust left',
    'Thrust right',
    'Throttle 0%',
    'Reverse throttle',
    'Silent running',
    'Roll',
    'Pitch',
    'Yaw',
  ],
  ui: ['Galaxy map', 'System map', 'Target panel', 'Comms panel', 'UI up', 'UI right', 'UI down', 'UI left', 'UI select', 'UI back'],
  other: ['Ship lights', 'Night vision', 'Cargo scoop', 'Headlook', 'Orbit lines', 'Photo mode'],
}
const TONES: Exclude<LabelTone, 'none'>[] = ['combat', 'flight', 'ui', 'other']

/**
 * Sample labels for a device. `count` controls get bindings (hats get one line per direction);
 * `all` binds every control.
 */
export function sampleLabels(def: DeviceDef, count: number, all = false): ControlLabel[] {
  const used: Record<string, number> = { combat: 0, flight: 0, ui: 0, other: 0 }
  const next = (tone: Exclude<LabelTone, 'none'>) => POOL[tone][used[tone]++ % POOL[tone].length]
  const out: ControlLabel[] = []
  // Spread picks over the device so both sides and all parts get some.
  const step = all ? 1 : Math.max(1, def.controls.length / count)
  const picked = new Set<number>()
  if (all) def.controls.forEach((_, i) => picked.add(i))
  else for (let k = 0; k < count && k * step < def.controls.length; k++) picked.add(Math.floor(k * step))
  def.controls.forEach((ctrl, i) => {
    if (!picked.has(i)) return
    const tone = TONES[(i * 7 + def.id.length) % TONES.length]
    const digital = ctrl.inputs.filter((x) => x.type === 'digital')
    const analog = ctrl.inputs.filter((x) => x.type === 'analog')
    const lines: ControlLabel['lines'] = []
    if (ctrl.kind === 'hat' || ctrl.kind === 'ministick') {
      const t = i % 3 === 0 ? 'ui' : tone
      for (const inp of digital.slice(0, i % 2 ? 5 : 4)) lines.push({ glyph: inp.glyph, text: next(t), tone: t })
      if (!digital.length) for (const inp of analog) lines.push({ glyph: inp.glyph, text: next('flight'), tone: 'flight' })
    } else if (analog.length && !digital.length) {
      for (const inp of analog.slice(0, 2)) lines.push({ glyph: inp.glyph, text: next('flight'), tone: 'flight' })
    } else {
      const ins = digital.slice(0, 2)
      ins.forEach((inp, j) => {
        const t = j === 0 ? tone : TONES[(i + 1) % TONES.length]
        lines.push({ glyph: ins.length > 1 ? inp.glyph : undefined, text: next(t), tone: t })
      })
    }
    out.push({ deviceId: def.id, controlId: ctrl.id, title: ctrl.name, lines })
  })
  return out
}
