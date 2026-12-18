import { describe, expect, it } from 'vitest'
import { readFixture } from './fixtures.testutil'
import { keyId } from './keys'
import { assignAxis, assignButton, setAxisOptions, setSetting, setToggle } from './ops'
import { parseBinds } from './parse'
import { devicesIn, diffDocs, findConflicts, usageIndex, usagesOf } from './query'
import type { BindingsDoc } from './types'
import { validateDoc, validateXml } from './validate'

const doc = parseBinds(readFixture('testdata/Bindings/Custom.4.2.binds'))

const mini = (actions: BindingsDoc['actions']): BindingsDoc => ({
  presetName: 'T',
  majorVersion: '4',
  minorVersion: '2',
  order: Object.keys(actions),
  actions,
})
const K = (key: string, device = 'D') => ({ device, key })
const B = (key: string, mods: string[] = [], device = 'D') => ({ device, key, modifiers: mods.map((m) => K(m, device)) })

describe('usages', () => {
  it('usagesOf finds triggers and modifier uses', () => {
    const u = usagesOf(doc, K('Joy_1', '4098BD64'))
    expect(u).toContainEqual({ action: 'SetSpeedMinus25', slot: 'primary', asModifier: true })
    expect(usagesOf(doc, K('Joy_RZAxis', '231D0200'))).toContainEqual({ action: 'YawAxisRaw', slot: 'axis', asModifier: false })
  })
  it('half-axis awareness is opt-in', () => {
    const z = K('Joy_ZAxis', '4098BD64')
    expect(usagesOf(doc, z).some((u) => u.action === 'CycleNextTarget')).toBe(false)
    expect(usagesOf(doc, z, { includeHalfAxes: true })).toContainEqual({
      action: 'CycleNextTarget',
      slot: 'secondary',
      asModifier: false,
    })
  })
  it('usageIndex agrees with usagesOf', () => {
    const idx = usageIndex(doc)
    const k = K('Joy_1', '4098BD64')
    expect(idx.get(keyId(k))).toEqual(usagesOf(doc, k))
    expect(idx.has(keyId(K('', '{NoDevice}')))).toBe(false)
  })
  it('devicesIn', () => {
    expect(new Set(devicesIn(doc))).toEqual(new Set(['Keyboard', 'Mouse', '231D0200', '4098BD64']))
  })
})

describe('findConflicts', () => {
  const ctx = (m: Record<string, string[]>) => (a: string) => m[a] ?? []
  it('reports same trigger in a shared context only', () => {
    const d = mini({
      A: { kind: 'button', name: 'A', primary: B('Joy_1'), secondary: null },
      B: { kind: 'button', name: 'B', primary: null, secondary: B('Joy_1') },
      C: { kind: 'button', name: 'C', primary: B('Joy_1'), secondary: null },
    })
    const c = findConflicts(d, ctx({ A: ['ship'], B: ['ship', 'srv'], C: ['onfoot'] }))
    expect(c).toEqual([{ key: K('Joy_1'), modifiers: [], actions: ['A', 'B'], contexts: ['ship'] }])
  })
  it('modifier sets must match (order-free); being a modifier is not a conflict', () => {
    const d = mini({
      A: { kind: 'button', name: 'A', primary: B('Joy_2', ['Joy_1', 'Joy_3']), secondary: null },
      B: { kind: 'button', name: 'B', primary: B('Joy_2', ['Joy_3', 'Joy_1']), secondary: null },
      C: { kind: 'button', name: 'C', primary: B('Joy_2'), secondary: B('Joy_1') },
      D: { kind: 'button', name: 'D', primary: B('Joy_3'), secondary: null },
    })
    const c = findConflicts(d, () => ['ship'])
    expect(c.length).toBe(1)
    expect(c[0].actions).toEqual(['A', 'B'])
    expect(c[0].modifiers.map((m) => m.key).sort()).toEqual(['Joy_1', 'Joy_3'])
  })
  it('both slots of one action on the same input is not a conflict', () => {
    const d = mini({ A: { kind: 'button', name: 'A', primary: B('Joy_1'), secondary: B('Joy_1') } })
    expect(findConflicts(d, () => ['ship'])).toEqual([])
  })
  it('splits by action set across contexts', () => {
    const d = mini({
      A: { kind: 'button', name: 'A', primary: B('Joy_1'), secondary: null },
      B: { kind: 'button', name: 'B', primary: B('Joy_1'), secondary: null },
      C: { kind: 'button', name: 'C', primary: B('Joy_1'), secondary: null },
    })
    const c = findConflicts(d, ctx({ A: ['ship', 'srv'], B: ['ship', 'srv'], C: ['srv'] }))
    expect(c.map((x) => [x.actions, x.contexts])).toEqual([
      [['A', 'B'], ['ship']],
      [['A', 'B', 'C'], ['srv']],
    ])
  })
  it('runs on the real file', () => {
    expect(Array.isArray(findConflicts(doc, () => ['all']))).toBe(true)
  })
})

describe('diffDocs', () => {
  it('describes every kind of change', () => {
    let d = assignButton(doc, 'PrimaryFire', 'secondary', { device: '231D0200', key: 'Joy_2' })
    d = assignButton(d, 'PrimaryFire', 'primary', null)
    d = assignButton(d, 'CycleNextTarget', 'primary', { device: 'Keyboard', key: 'Key_T', modifiers: [K('Key_LeftShift', 'Keyboard')] })
    d = setToggle(d, 'ToggleFlightAssist', false)
    d = assignAxis(d, 'YawAxisRaw', null)
    d = setAxisOptions(d, 'RollAxisRaw', { inverted: true, deadzone: 0.1 })
    d = setSetting(d, 'KeyboardLayout', 'en-US')
    const changes = diffDocs(doc, d)
    expect(changes).toEqual(
      expect.arrayContaining([
        { action: 'PrimaryFire', slot: 'primary', type: 'unbound', before: 'Key F', after: '' },
        { action: 'PrimaryFire', slot: 'secondary', type: 'rebound', before: '231D0200 Joy 1', after: '231D0200 Joy 2' },
        { action: 'CycleNextTarget', slot: 'primary', type: 'bound', before: '', after: 'Key Left Shift + Key T' },
        { action: 'ToggleFlightAssist', slot: 'toggle', type: 'option', before: 'Toggle', after: 'Hold' },
        { action: 'YawAxisRaw', slot: 'axis', type: 'unbound', before: '231D0200 RZ axis', after: '' },
        { action: 'RollAxisRaw', slot: 'inverted', type: 'option', before: 'No', after: 'Yes' },
        { action: 'RollAxisRaw', slot: 'deadzone', type: 'option', before: '0%', after: '10%' },
        { action: 'KeyboardLayout', slot: 'value', type: 'option', before: 'en-GB', after: 'en-US' },
      ]),
    )
    expect(changes.length).toBe(8)
    expect(diffDocs(doc, doc)).toEqual([])
  })
  it('accepts a formatter', () => {
    const d = assignButton(doc, 'PrimaryFire', 'secondary', { device: '231D0200', key: 'Joy_2' })
    expect(diffDocs(doc, d, (k) => `<${k.key}>`)[0]).toMatchObject({ before: '<Joy_1>', after: '<Joy_2>' })
  })
})

describe('validation', () => {
  it('real file is valid', () => {
    expect(validateDoc(doc)).toEqual([])
  })
  it('flags problems', () => {
    const d = mini({
      A: { kind: 'axis', name: 'A', binding: K('Joy_1'), inverted: false, deadzone: 0 },
      B: { kind: 'button', name: 'B', primary: B('Joy_XAxis'), secondary: { device: 'D', key: '', modifiers: [] } },
      C: { kind: 'button', name: 'C', primary: { device: 'D', key: 'Joy_2', modifiers: [K('Joy_2'), K('')] }, secondary: null },
    })
    const p = validateDoc(d)
    expect(p.some((s) => s.startsWith('A: axis action bound to button key'))).toBe(true)
    expect(p.some((s) => s.includes('full axis Joy_XAxis'))).toBe(true)
    expect(p.some((s) => s.startsWith('B secondary: device D has no key'))).toBe(true)
    expect(p.some((s) => s.includes('its own modifier'))).toBe(true)
    expect(p.some((s) => s.startsWith('C primary modifier'))).toBe(true)
  })
  it('validateXml', () => {
    expect(validateXml('<Root><A Value="1" /></Root>')).toBeNull()
    expect(validateXml('<Root><A Value="1"></Root>')).toMatch(/line 1/)
    expect(validateXml('<Root a=1 />')).not.toBeNull()
    expect(validateXml('<Foo />')).toMatch(/expected <Root>/)
    expect(validateXml('')).not.toBeNull()
  })
})
