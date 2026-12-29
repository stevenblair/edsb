import { describe, expect, it } from 'vitest'
import { applyLayout, builtinLayouts } from '../layouts'
import { assignAxis, assignButton, parseBinds } from '../core'
import sampleBinds from '../../assets/sample.binds?raw'
import { padDevice } from '../input/gamepad'
import { ManualDrag } from '../input/manual'
import { CONTROLLERS, DEVICES, alternativesTo, buttonMapXml, deviceById, hardwareName, isSupportedDevice, parseButtonMap, resolveInput, stillWanted } from './index'
import { chooseHand, hotasDevices, rigHasDevice } from './rigs'
import { STECS_DEVICES, STECS_VARIANTS } from './vkb-stecs'

const STICK = '231D0200'
const STICK_L = '231D0201'
const ids = Object.keys(STECS_VARIANTS)
const at = (id: string, n: number) => {
  const r = resolveInput({ device: id, key: `Joy_${n}` })
  return r ? `${r.control.id}:${r.input.label}` : undefined
}
const shown = (connected: string[]) => {
  const e = { connected: new Set(connected), inFile: new Set<string>() }
  return hotasDevices(chooseHand('auto', e), e).map((d) => d.id)
}

describe('the VKB STECS throttles', () => {
  it('are controllers of the stick and throttle rig, read by every backend', () => {
    expect(STECS_DEVICES.length).toBe(11)
    for (const id of ids) {
      expect(isSupportedDevice(id), id).toBe(true)
      expect(rigHasDevice('hotas', id), id).toBe(true)
      expect(padDevice({ id: `VKB (Vendor: 231d Product: ${id.slice(4).toLowerCase()})` }), id).toBe(id)
      expect(deviceById(id)!.controls.every((c) => c.verified === false), id).toBe(true)
    }
    expect(alternativesTo('4098BD64')).toEqual(expect.arrayContaining(ids))
  })

  // How many buttons each has: one run of numbers from 1, each used once.
  it.each([
    ['231D012B', 32], ['231D012C', 45], ['231D012D', 62], ['231D012E', 75],
    ['231D0136', 29], ['231D0137', 42], ['231D0138', 53], ['231D0139', 66],
    ['231D013A', 29], ['231D013B', 42], ['231D013C', 53],
  ])('%s has buttons 1 to %i, each on one control', (id, count) => {
    const def = deviceById(id)!
    const keys = def.controls.flatMap((c) => c.inputs).map((i) => i.key)
    expect(new Set(keys).size).toBe(keys.length)
    const n = keys.filter((k) => /^Joy_\d+$/.test(k)).map((k) => Number(k.slice(4))).sort((a, b) => a - b)
    expect(n).toEqual(Array.from({ length: count }, (_, i) => i + 1))
    expect(keys.filter((k) => k.endsWith('Axis')).sort()).toEqual(['Joy_RXAxis', 'Joy_RYAxis', 'Joy_XAxis', 'Joy_YAxis', 'Joy_ZAxis'])
    // The names file the game reads round-trips with a different name for every input.
    const names = parseButtonMap(buttonMapXml(def))
    expect(Object.keys(names).sort()).toEqual([...keys].sort())
    expect(new Set(Object.values(names)).size).toBe(keys.length)
  })

  it('number their parts as the published maps do', () => {
    for (const id of ids) {
      expect([1, 2, 3, 7].map((n) => at(id, n)), id).toEqual(['sys:Press', 'start:Press', 'mode:Mode 1', 'mode:Mode 5'])
    }
    expect([8, 10, 15, 20].map((n) => at('231D0139', n))).toEqual(['atem-dial:Turn −', 'atem-safe:Press', 'atem-armed:Press', 'atem-cap:Push'])
    // Space: the grip from 8, or from 21 after the ATEM; the STEM after it.
    expect([9, 11, 23, 25, 29].map((n) => at('231D0136', n))).toEqual(['trigger:Press', 'speed-lim:Push', 'hat1:Up', 'h1:Up', 'h2:Push'])
    expect([22, 24, 36].map((n) => at('231D0137', n))).toEqual(['trigger:Press', 'speed-lim:Push', 'hat1:Up'])
    expect([30, 37, 39, 50, 53].map((n) => at('231D0138', n))).toEqual(['stem-a1:Press', 'stem-b5:Press', 'stem-sw1:Push', 'stem-en1:Push', 'stem-lever:Down'])
    expect(at('231D0139', 43)).toBe('stem-a1:Press')
    // Modern.
    expect([8, 10, 24, 30, 34, 37, 39, 62].map((n) => at('231D012D', n))).toEqual([
      'trig-aft-l:Press', 'weapon:Press', 'op-exec:Press', 'radio:Up', 'mb2:Up', 'ots:Up', 'stem-a1:Press', 'stem-lever:Down',
    ])
    expect([44, 45].map((n) => at('231D012C', n))).toEqual(['ots:Up', 'ots:Right'])
    expect([50, 52, 75].map((n) => at('231D012E', n))).toEqual(['ots:Up', 'stem-a1:Press', 'stem-lever:Down'])
    expect(hardwareName({ device: '231D012D', key: 'Joy_XAxis' })).toBe('Left lever')
    expect(hardwareName({ device: '231D012E', key: 'Joy_XAxis' })).toBe('Right lever')
  })

  it('turn the sideways hats over for the right hand: the same number is forward on both', () => {
    expect([at('231D0136', 21), at('231D013A', 21)]).toEqual(['hat1:Right', 'hat1:Left'])
    expect([at('231D0136', 18), at('231D013A', 18)]).toEqual(['pointer-hat:Left', 'pointer-hat:Right'])
    expect([at('231D0138', 28), at('231D013C', 28)]).toEqual(['h2:Right', 'h2:Left'])
  })

  it('stand opposite the stick, and say which hand when there is none', () => {
    expect(shown([STICK, '231D0136'])).toEqual(['231D0136', STICK])
    expect(shown(['231D0136'])).toEqual(['231D0136', STICK])
    expect(shown(['231D013A'])).toEqual([STICK_L, '231D013A'])
    expect(shown([])).toEqual(DEVICES.map((d) => d.id))
    const there = new Set([STICK, '231D012D'])
    expect(CONTROLLERS.filter((d) => !there.has(d.id) && stillWanted(d.id, there))).toEqual([])
  })

  it('work with the right mouse button: the grip springs back, the lever stays, the mode knob steps', () => {
    const def = deviceById('231D0136')!
    const drag = (id: string, held: string[] = []) => new ManualDrag({ def, control: def.controls.find((c) => c.id === id)! }, {}, false, new Set(held))
    const grip = drag('grip-xy')
    expect(grip.at(45, 0).axes.Joy_XAxis).toBe(0.5)
    expect(grip.release(grip.at(45, 0)).axes).toEqual({})
    const lever = drag('lever')
    expect(lever.release(lever.at(0, -90)).axes).toEqual({ Joy_ZAxis: 0 })
    const mode = drag('mode', ['Joy_4'])
    expect(mode.at(0, -24).held).toEqual(['Joy_5'])
    expect(mode.at(0, 200).held).toEqual(['Joy_3'])
  })

  it('keep their bindings when a layout for another throttle is taken', () => {
    let doc = assignAxis(parseBinds(sampleBinds), 'AheadThrust', { device: '231D0138', key: 'Joy_ZAxis' })
    doc = assignButton(doc, 'UseBoostJuice', 'secondary', { device: '231D0138', key: 'Joy_53' })
    for (const layout of builtinLayouts('hotas')) {
      const out = applyLayout(doc, layout, 'all').doc.actions
      expect(out.AheadThrust, layout.id).toMatchObject({ binding: { device: '231D0138', key: 'Joy_ZAxis' } })
      expect(out.UseBoostJuice, layout.id).toMatchObject({ secondary: { device: '231D0138', key: 'Joy_53' } })
    }
  })
})
