// VKB STECS throttles: two families (the split-lever Modern grip and the one-piece Space grip), each
// in four sizes. They are modular, so one builder makes every definition: the base, then the ATEM
// panel (Mini Plus and Max), the grip, and the STEM panel (Standard and Max), numbered in that order.
//
// USB ids and numbering: the button maps of EDCD's EliteCustomButtonNames (github.com/EDCD/
// EliteCustomButtonNames, MIT), made by owners of each unit. There is one for every id here but the
// Modern Mini (231D012B), whose id and first 28 buttons come from MobiFlight's joystick file; the rest
// are the Mini Plus's without the ATEM. A right-hand Space Max has no source for its id, so it is not
// listed. Nobody has tried any of them with this app, hence `verified: false` throughout.
//
// The Modern grip's hats are modules the owner can swap, and VKB renumbers what follows them: the maps
// disagree past the grip's 21st button. Each size here follows its own map.
import type { ControlInput, ControlKind, DeviceControl, DeviceDef } from './types'
import { nameCase } from './name-case'

export type StecsSize = 'mini' | 'mini-plus' | 'standard' | 'max'
export type StecsGrip = 'modern' | 'space'

/** Which of the STECS throttles a device is: what its model is built from (three/stecs.ts). */
export interface StecsVariant {
  grip: StecsGrip
  size: StecsSize
  hand: 'left' | 'right'
}

export const STECS_VARIANTS: Readonly<Record<string, StecsVariant>> = {
  '231D012B': { grip: 'modern', size: 'mini', hand: 'left' },
  '231D012C': { grip: 'modern', size: 'mini-plus', hand: 'left' },
  '231D012D': { grip: 'modern', size: 'standard', hand: 'left' },
  '231D012E': { grip: 'modern', size: 'max', hand: 'left' },
  '231D0136': { grip: 'space', size: 'mini', hand: 'left' },
  '231D0137': { grip: 'space', size: 'mini-plus', hand: 'left' },
  '231D0138': { grip: 'space', size: 'standard', hand: 'left' },
  '231D0139': { grip: 'space', size: 'max', hand: 'left' },
  '231D013A': { grip: 'space', size: 'mini', hand: 'right' },
  '231D013B': { grip: 'space', size: 'mini-plus', hand: 'right' },
  '231D013C': { grip: 'space', size: 'standard', hand: 'right' },
}

export const hasAtem = (size: StecsSize) => size === 'mini-plus' || size === 'max'
export const hasStem = (size: StecsSize) => size === 'standard' || size === 'max'

const btn = (n: number, label = 'Press', glyph = '●'): ControlInput => ({ key: `Joy_${n}`, label, type: 'digital', glyph })
const axis = (name: string, label: string, glyph = '↕'): ControlInput => ({ key: `Joy_${name}Axis`, label, type: 'analog', glyph })
const push = (n: number) => btn(n, 'Push')
const up = (n: number) => btn(n, 'Up', '↑')
const right = (n: number) => btn(n, 'Right', '→')
const down = (n: number) => btn(n, 'Down', '↓')
const left = (n: number) => btn(n, 'Left', '←')
const minus = (n: number) => btn(n, 'Turn −', '−')
const plus = (n: number) => btn(n, 'Turn +', '+')

function control(part: string) {
  return (id: string, name: string, kind: ControlKind, inputs: ControlInput[], more: { short?: string; notes?: string } = {}): DeviceControl => ({
    id,
    name,
    ...(more.short ? { short: more.short } : {}),
    kind,
    part,
    inputs,
    verified: false,
    ...(more.notes ? { notes: more.notes } : {}),
  })
}

function baseControls(): DeviceControl[] {
  const c = control('base')
  return [
    c('sys', 'SYS', 'button', [btn(1)], { notes: 'The round white button beside the mode knob.' }),
    c('start', 'START', 'button', [btn(2)], { notes: 'The red button.' }),
    c('mode', 'Mode knob', 'switch', [1, 2, 3, 4, 5].map((n) => btn(2 + n, `Mode ${n}`, String(n))), {
      short: 'Mode',
      notes: 'Five positions; the one it sits in is taken to be held for as long as it stays there.',
    }),
  ]
}

/** Buttons 8 to 20. */
function atemControls(): DeviceControl[] {
  const c = control('ATEM')
  return [
    c('atem-armed', 'ARMED', 'button', [btn(15)], { notes: 'Under the striped lid on the left.' }),
    ...[1, 2, 3, 4].map((n) => c(`atem-${n}`, `ATEM ${n}`, 'button', [btn(10 + n)])),
    c('atem-dial', 'ATEM dial', 'encoder', [minus(8), plus(9)], { notes: 'The ribbed ring. Its cap tilts and pushes: see the dial cap.' }),
    c('atem-cap', 'ATEM dial cap', 'hat', [up(16), right(18), down(17), left(19), push(20)], {
      short: 'Dial cap',
      notes: 'The dial marked PUSH, tilted four ways or pushed.',
    }),
    c('atem-safe', 'SAFE', 'button', [btn(10)], { notes: 'Under the striped lid on the right.' }),
  ]
}

/** 24 buttons from `at`. */
function stemControls(at: number): DeviceControl[] {
  const c = control('STEM')
  const n = (k: number) => at + k
  const sw = 'Taken to be momentary: it springs back to the middle, which is also pushed.'
  return [
    c('stem-a1', 'STEM A1', 'button', [btn(n(0))]),
    c('stem-a2', 'STEM A2', 'button', [btn(n(1))]),
    c('stem-c1', 'STEM C1', 'button', [btn(n(2))], { notes: 'The red button.' }),
    ...[1, 2, 3, 4, 5].map((k) => c(`stem-b${k}`, `STEM B${k}`, 'button', [btn(n(2 + k))])),
    c('stem-sw1', 'STEM SW1', 'switch', [up(n(8)), push(n(9)), down(n(10))], { notes: sw }),
    c('stem-sw2', 'STEM SW2', 'switch', [up(n(11)), push(n(12)), down(n(13))], { notes: sw }),
    c('stem-tgl', 'STEM TGL', 'switch', [up(n(14)), down(n(15))], { notes: 'Taken to be momentary: it springs back to the middle.' }),
    c('stem-en1', 'STEM EN1', 'encoder', [minus(n(16)), plus(n(17)), push(n(20))]),
    c('stem-en2', 'STEM EN2', 'encoder', [minus(n(18)), plus(n(19)), push(n(21))]),
    c('stem-lever', 'STEM lever', 'switch', [up(n(22)), down(n(23))], { notes: 'Taken to be momentary: it springs back to the middle.' }),
  ]
}

/**
 * 22 buttons from `at`, in the same order for either hand: what differs is which way "left" and
 * "right" lie on the hats. (The right-hand Mini maps name H2 as the left hand's; the Standard's, which
 * says "back" and "fore", is the one followed.)
 */
function spaceGrip(at: number, hand: 'left' | 'right'): DeviceControl[] {
  const c = control('grip')
  const n = (k: number) => at + k
  const l = hand === 'left'
  const face = l ? 'right' : 'left'
  const fore = (key: number, aft: number) => (l ? [right(key), left(aft)] : [left(key), right(aft)])
  const forward = `The controls' face looks to the pilot's ${face}, so pushing this ${l ? 'right' : 'left'} pushes it forward.`
  return [
    c('lever', 'Throttle', 'lever', [axis('Z', 'Lever')], { notes: 'The whole grip, forward and back along the quadrant.' }),
    c('grip-xy', 'Grip X/Y', 'axis', [axis('X', 'X (tilt left / right)', '↔'), axis('Y', 'Y (tilt forward / back)')], {
      notes: 'The grip tilts on its post, and springs back.',
    }),
    c('space-brake', 'Space brake', 'axis', [axis('RX', 'Paddle')], { notes: 'The paddle under the fingers.' }),
    c('laser-power', 'Laser power', 'axis', [axis('RY', 'Wheel')], {
      notes: 'The wheel by the little finger. One owner reports that their unit does not send it until it is set up in VKB’s own software.',
    }),
    c('trigger', 'Trigger', 'button', [btn(n(1))]),
    c('grip-b1', 'Grip B1', 'button', [btn(n(0))]),
    c('grip-b2', 'Grip B2', 'button', [btn(n(2))]),
    c('speed-lim', 'Speed Lim', 'encoder', [up(n(4)), down(n(5)), push(n(3))], { notes: 'The wheel marked SPEED LIM.' }),
    c('pointer-hat', 'Pointer hat', 'hat', [up(n(8)), ...(l ? [right(n(11)), left(n(10))] : [right(n(10)), left(n(11))]), down(n(9)), push(n(6))], {
      notes: 'On the stalk by the index finger. Up is forward.',
    }),
    c('hat1', 'HAT1', 'hat', [up(n(15)), ...fore(n(13), n(12)), down(n(14)), push(n(7))], { notes: forward }),
    c('h1', 'H1', 'hat', [up(n(17)), down(n(16)), push(n(18))]),
    c('h2', 'H2', 'hat', [...fore(n(20), n(19)), push(n(21))], { notes: forward }),
  ]
}

const SWAPS =
  'The hats on this grip are modules that can be swapped, and the numbers after OP EXEC move with them. If what lights up here is not what you press, yours is set up another way.'

/** The Modern grip from `at`, then the hats' directions as the map for that size has them. */
function modernGrip(at: number, size: StecsSize): DeviceControl[] {
  const c = control('grip')
  const n = (k: number) => at + k
  const five = hasStem(size) // the maps for the two larger ones have RADIO and MB2 as hats
  // Each map was made on its own unit: the Standard's has the left lever on X, the other two on Y.
  const [lx, rx] = size === 'standard' ? ['X', 'Y'] : ['Y', 'X']
  const levers = 'Which lever is X and which is Y differs between the sources. If the wrong one moves here, tell us.'
  const ots = n(five ? 27 : 21)
  const hats = `The face looks to the pilot's right, so pushing this right pushes it forward. ${SWAPS}`
  return [
    c('lever-l', 'Left lever', 'lever', [axis(lx, 'Lever')], { notes: levers }),
    c('lever-r', 'Right lever', 'lever', [axis(rx, 'Lever')], { notes: levers }),
    c('trig-aft-l', 'Aft trigger L', 'button', [btn(n(0))], { short: 'TRIG L', notes: 'The bar marked TRIG L, on the pilot’s side.' }),
    c('trig-aft-r', 'Aft trigger R', 'button', [btn(n(8))], { short: 'TRIG R', notes: 'The bar marked TRIG R, on the pilot’s side.' }),
    c('trig-front-l', 'Front trigger L', 'button', [btn(n(1))], { short: 'Front trg L' }),
    c('trig-front-r', 'Front trigger R', 'button', [btn(n(9))], { short: 'Front trg R' }),
    c('weapon', 'Weapon Select', 'button', [btn(n(2))], { short: 'Weapon sel', notes: 'The red button at the front.' }),
    c('rst', 'RST', 'button', [btn(n(3))]),
    c('ent', 'ENT', 'button', [btn(n(10))]),
    c('enc-front', 'Front encoder', 'encoder', [up(n(4)), down(n(5))], { short: 'Front enc' }),
    c('enc-side', 'Side encoder', 'encoder', [up(n(6)), down(n(7))], { short: 'Side enc', notes: 'The knob on the outer end of the left lever. Up is forward.' }),
    c('ots', 'OTS', 'hat', [up(ots + 2), right(ots + 3), down(ots), left(ots + 1), push(n(11))], { notes: hats }),
    c('brk', 'BRK', 'hat', [up(n(17)), right(n(19)), down(n(18)), left(n(20)), push(n(12))], { notes: hats }),
    c('radio', 'RADIO', 'hat', five ? [up(n(22)), down(n(21)), push(n(14))] : [push(n(14))], { notes: SWAPS }),
    c('mb1', 'MB1 stick', 'ministick', [axis('RX', 'X', '↔'), axis('RY', 'Y'), push(n(13))], { notes: 'The small stick at the front.' }),
    c('mb2', 'MB2', 'hat', five ? [up(n(26)), right(n(24)), down(n(25)), left(n(23)), push(n(15))] : [push(n(15))], { notes: SWAPS }),
    c('op-exec', 'OP EXEC', 'button', [btn(n(16))]),
    c('thumb-wheel', 'Thumb wheel', 'axis', [axis('Z', 'Wheel')], { short: 'Wheel', notes: 'The grey wheel low on the thumb side.' }),
  ]
}

/** "Trigger", "HAT1 up", "Mode 3": what the game's own menu shows for each input. */
function names(controls: DeviceControl[]): Record<string, string> {
  const out: Record<string, string> = {}
  for (const c of controls)
    for (const i of c.inputs) {
      const alone = c.inputs.length === 1 && c.kind !== 'hat'
      const role = c.id === 'grip-xy' ? i.label[0] : i.label
      out[i.key] = nameCase(alone ? c.name : c.id === 'mode' ? i.label : c.id === 'grip-xy' ? `Grip ${role}` : `${c.name} ${role}`)
    }
  return out
}

const SIZE_NAMES: Record<StecsSize, string> = { mini: 'Mini', 'mini-plus': 'Mini Plus', standard: 'Standard', max: 'Max' }

function stecs(id: string): DeviceDef {
  const { grip, size, hand } = STECS_VARIANTS[id]
  const gripAt = hasAtem(size) ? 21 : 8
  const body = grip === 'space' ? spaceGrip(gripAt, hand) : modernGrip(gripAt, size)
  const stemAt = gripAt + (grip === 'space' ? 22 : 31)
  const controls = [...body, ...baseControls(), ...(hasAtem(size) ? atemControls() : []), ...(hasStem(size) ? stemControls(stemAt) : [])]
  const many = controls.flatMap((c) => c.inputs).filter((i) => i.type === 'digital').length > 32
  return {
    id,
    name: `VKB STECS ${grip === 'space' ? 'Space' : 'Modern'} ${SIZE_NAMES[size]} (${hand})`,
    short: 'Throttle',
    role: 'throttle',
    vendor: 'VKB',
    hand,
    controls,
    ...(grip === 'modern' ? { pairedLevers: ['lever-l', 'lever-r'] as const } : {}),
    ...(grip === 'space' ? { sprungAxes: ['Joy_XAxis', 'Joy_YAxis'] } : {}),
    buttonMapNames: names(controls),
    notes:
      'Button numbers follow the maps other owners have published for this throttle, with VKB’s factory profile; ' +
      'they have not been tried with this app. The shape was drawn from VKB’s dimension sheets and product photos.' +
      (many
        ? ' It has more than 32 buttons: if VKB’s software is set to split it into several virtual controllers, the game sees more than one device with the same id, and this app does not tell them apart.'
        : ''),
  }
}

export const STECS_DEVICES: DeviceDef[] = Object.keys(STECS_VARIANTS).map(stecs)
