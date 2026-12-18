import { describe, expect, it } from 'vitest'
import { readFixture } from './fixtures.testutil'
import {
  assignAxis,
  assignButton,
  bindInput,
  clearAllBindings,
  clearInput,
  setAxisOptions,
  setSetting,
  setToggle,
  swapSlots,
  moveKey,
} from './ops'
import { parseBinds } from './parse'
import type { AxisActionState, BindingsDoc, ButtonActionState } from './types'

const x42 = readFixture('testdata/Bindings/Custom.4.2.binds')
const fresh = () => parseBinds(x42)
const btn = (d: BindingsDoc, n: string) => d.actions[n] as ButtonActionState

function deepFreeze<T>(o: T): T {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.freeze(o)
    for (const v of Object.values(o)) deepFreeze(v)
  }
  return o
}

describe('ops are non-mutating', () => {
  const doc = deepFreeze(fresh())
  const snapshot = JSON.stringify(doc)
  const k = { device: 'Keyboard', key: 'Key_K', modifiers: [] }
  const cases: [string, () => BindingsDoc][] = [
    ['assignButton', () => assignButton(doc, 'PrimaryFire', 'primary', k)],
    ['assignButton null', () => assignButton(doc, 'PrimaryFire', 'primary', null)],
    ['assignAxis', () => assignAxis(doc, 'YawAxisRaw', { device: '231D0200', key: 'Joy_ZAxis' })],
    ['setAxisOptions', () => setAxisOptions(doc, 'YawAxisRaw', { inverted: false, deadzone: 0.1 })],
    ['setToggle', () => setToggle(doc, 'ToggleFlightAssist', false)],
    ['setSetting', () => setSetting(doc, 'KeyboardLayout', 'de-DE')],
    ['clearInput', () => clearInput(doc, { device: '4098BD64', key: 'Joy_1' })],
    ['swapSlots', () => swapSlots(doc, 'PrimaryFire')],
    ['bindInput', () => bindInput(doc, 'PrimaryFire', k).doc],
  ]
  for (const [name, run] of cases) {
    it(name, () => {
      const out = run()
      expect(out).not.toBe(doc)
      expect(JSON.stringify(doc)).toBe(snapshot)
      // structural sharing: an untouched action is the same object
      expect(out.actions.MouseReset).toBe(doc.actions.MouseReset)
    })
  }
  it('no-op returns the same doc', () => {
    expect(setToggle(doc, 'ToggleFlightAssist', true)).toBe(doc)
    expect(clearInput(doc, { device: 'Nope', key: 'Joy_1' })).toBe(doc)
  })
})

describe('kind checks', () => {
  const doc = fresh()
  it('rejects a full axis on a button action but allows half axes', () => {
    expect(() => assignButton(doc, 'PrimaryFire', 'primary', { device: 'X', key: 'Joy_ZAxis' })).toThrow(/half-axis/)
    expect(btn(assignButton(doc, 'PrimaryFire', 'primary', { device: 'X', key: 'Neg_Joy_ZAxis' }), 'PrimaryFire').primary?.key).toBe(
      'Neg_Joy_ZAxis',
    )
  })
  it('rejects button and half-axis keys on an axis action', () => {
    expect(() => assignAxis(doc, 'YawAxisRaw', { device: 'X', key: 'Joy_1' })).toThrow(/not an axis/)
    expect(() => assignAxis(doc, 'YawAxisRaw', { device: 'X', key: 'Pos_Joy_ZAxis' })).toThrow(/full axis Joy_ZAxis/)
    expect(() => bindInput(doc, 'YawAxisRaw', { device: 'X', key: 'Joy_1' })).toThrow()
  })
  it('rejects wrong action kinds', () => {
    expect(() => assignButton(doc, 'YawAxisRaw', 'primary', { device: 'X', key: 'Joy_1' })).toThrow(/axis action/)
    expect(() => setSetting(doc, 'PrimaryFire', '1')).toThrow()
    expect(() => bindInput(doc, 'KeyboardLayout', { device: 'X', key: 'Joy_1' })).toThrow()
  })
})

describe('bindInput', () => {
  const doc = fresh()
  it('fills the first free slot', () => {
    const r = bindInput(doc, 'CycleNextTarget', { device: '231D0200', key: 'Joy_5' })
    expect(r.slot).toBe('primary')
    expect(r.displaced).toBeNull()
    expect(btn(r.doc, 'CycleNextTarget').primary).toEqual({ device: '231D0200', key: 'Joy_5', modifiers: [] })
  })
  it('replaces the slot on the same device when both are full', () => {
    const r = bindInput(doc, 'PrimaryFire', { device: '231D0200', key: 'Joy_2' })
    expect(r.slot).toBe('secondary')
    expect(r.displaced).toEqual({ device: '231D0200', key: 'Joy_1', modifiers: [] })
    const r2 = bindInput(doc, 'PrimaryFire', { device: 'Keyboard', key: 'Key_G' })
    expect(r2.slot).toBe('primary')
    expect(r2.displaced).toMatchObject({ key: 'Key_F' })
  })
  it('otherwise replaces the secondary', () => {
    const r = bindInput(doc, 'PrimaryFire', { device: '4098BD64', key: 'Joy_9' })
    expect(r.slot).toBe('secondary')
    expect(btn(r.doc, 'PrimaryFire').primary).toMatchObject({ key: 'Key_F' })
  })
  it('is a no-op for a trigger that is already bound', () => {
    const r = bindInput(doc, 'SetSpeedMinus25', {
      device: '4098BD64',
      key: 'Joy_2',
      modifiers: [{ device: '4098BD64', key: 'Joy_1' }],
    })
    expect(r.doc).toBe(doc)
    expect(r.slot).toBe('primary')
  })
  it('binds axes and reports the displaced axis', () => {
    const r = bindInput(doc, 'YawAxisRaw', { device: '231D0200', key: 'Joy_XAxis' })
    expect(r.slot).toBe('axis')
    expect(r.displaced).toEqual({ device: '231D0200', key: 'Joy_RZAxis' })
    expect((r.doc.actions.YawAxisRaw as AxisActionState).inverted).toBe(true)
  })
})

describe('clearInput', () => {
  const doc = fresh()
  const T1 = { device: '4098BD64', key: 'Joy_1' }
  it('unbinds triggers and, by default, slots where it is a modifier', () => {
    const d = clearInput(doc, T1)
    expect(btn(d, 'SetSpeedMinus25').primary).toBeNull()
    for (const n of d.order) {
      const st = d.actions[n]
      if (st.kind !== 'button') continue
      for (const b of [st.primary, st.secondary]) {
        expect(b?.device === T1.device && b.key === T1.key).toBe(false)
        expect(b?.modifiers.some((m) => m.device === T1.device && m.key === T1.key) ?? false).toBe(false)
      }
    }
  })
  it('can drop just the modifier', () => {
    const d = clearInput(doc, T1, { modifiers: 'drop-modifier' })
    expect(btn(d, 'SetSpeedMinus25').primary).toEqual({ device: '4098BD64', key: 'Joy_2', modifiers: [] })
  })
  it('clears half-axis uses of a full axis', () => {
    const d = clearInput(doc, { device: '4098BD64', key: 'Joy_ZAxis' })
    expect(btn(d, 'CycleNextTarget').secondary).toBeNull()
    const keep = clearInput(doc, { device: '4098BD64', key: 'Joy_ZAxis' }, { includeHalfAxes: false })
    expect(btn(keep, 'CycleNextTarget').secondary).not.toBeNull()
  })
})

describe('other ops', () => {
  const doc = fresh()
  it('swapSlots', () => {
    const d = swapSlots(doc, 'PrimaryFire')
    expect(btn(d, 'PrimaryFire').primary).toMatchObject({ key: 'Joy_1' })
    expect(btn(d, 'PrimaryFire').secondary).toMatchObject({ key: 'Key_F' })
  })
  it('setAxisOptions validates the deadzone', () => {
    expect(() => setAxisOptions(doc, 'YawAxisRaw', { deadzone: 2 })).toThrow()
  })
  it('creates missing actions at the end of order', () => {
    const d = setToggle(doc, 'NewToggle', true)
    expect(d.order[d.order.length - 1]).toBe('NewToggle')
    expect(d.actions.NewToggle).toEqual({ kind: 'button', name: 'NewToggle', primary: null, secondary: null, toggleOn: true })
  })
})

describe('clearAllBindings', () => {
  it('clears every binding on every device and keeps options and settings', async () => {
    const { parseBinds } = await import('./parse')
    const doc = parseBinds(readFixture('testdata/Bindings/Custom.4.2.binds'))
    const clean = clearAllBindings(doc)
    for (const name of clean.order) {
      const st = clean.actions[name]
      if (st.kind === 'axis') expect(st.binding, name).toBeNull()
      else if (st.kind === 'button') {
        expect(st.primary, name).toBeNull()
        expect(st.secondary, name).toBeNull()
      } else expect(st).toEqual(doc.actions[name])
    }
    const pitch = clean.actions.PitchAxisRaw
    const was = doc.actions.PitchAxisRaw
    expect(pitch.kind === 'axis' && was.kind === 'axis' && pitch.inverted === was.inverted).toBe(true)
  })
})

describe('moveKey', () => {
  it('moves every use of a key, as trigger and as modifier, to another', () => {
    let d = fresh()
    d = assignButton(d, 'BoostButton', 'primary', { device: 'Keyboard', key: 'Key_F5', modifiers: [] })
    d = assignButton(d, 'UseBoostJuice', 'secondary', { device: 'Keyboard', key: 'Key_X', modifiers: [{ device: 'Keyboard', key: 'Key_F5' }] })
    const before = deepFreeze(d)
    const after = moveKey(before, { device: 'Keyboard', key: 'Key_F5' }, { device: 'Keyboard', key: 'Key_F9' })
    expect(btn(after, 'BoostButton').primary).toEqual({ device: 'Keyboard', key: 'Key_F9', modifiers: [] })
    expect(btn(after, 'UseBoostJuice').secondary?.modifiers).toEqual([{ device: 'Keyboard', key: 'Key_F9' }])
    // Untouched actions are shared; nothing on the old key: the same document.
    const other = Object.keys(before.actions).find((n) => n !== 'BoostButton' && n !== 'UseBoostJuice')!
    expect(after.actions[other]).toBe(before.actions[other])
    expect(moveKey(after, { device: 'Keyboard', key: 'Key_F5' }, { device: 'Keyboard', key: 'Key_F6' })).toBe(after)
  })
})
