import { describe, expect, it } from 'vitest'
import { readFixture } from './fixtures.testutil'
import { parseBinds } from './parse'
import type { AxisActionState, ButtonActionState, SettingState } from './types'

const x42 = readFixture('testdata/Bindings/Custom.4.2.binds')
const doc = parseBinds(x42)
const btn = (n: string) => doc.actions[n] as ButtonActionState
const axis = (n: string) => doc.actions[n] as AxisActionState

describe('parseBinds on Custom.4.2.binds', () => {
  it('reads the root attributes', () => {
    expect(doc.presetName).toBe('Custom')
    expect(doc.majorVersion).toBe('4')
    expect(doc.minorVersion).toBe('2')
    expect(doc.order[0]).toBe('KeyboardLayout')
    expect(doc.order.length).toBe(Object.keys(doc.actions).length)
  })

  it('reads settings', () => {
    expect(doc.actions.KeyboardLayout).toEqual({ kind: 'setting', name: 'KeyboardLayout', value: 'en-GB' })
    expect((doc.actions.MouseSensitivity as SettingState).value).toBe('1.00000000')
    expect((doc.actions.MouseXMode as SettingState).value).toBe('')
  })

  it('YawAxisRaw is 231D0200 Joy_RZAxis inverted', () => {
    expect(axis('YawAxisRaw')).toEqual({
      kind: 'axis',
      name: 'YawAxisRaw',
      binding: { device: '231D0200', key: 'Joy_RZAxis' },
      inverted: true,
      deadzone: 0,
    })
    expect(axis('LateralThrustRaw').deadzone).toBeCloseTo(0.080625)
  })

  it('PrimaryFire is Keyboard Key_F + 231D0200 Joy_1', () => {
    expect(btn('PrimaryFire').primary).toEqual({ device: 'Keyboard', key: 'Key_F', modifiers: [] })
    expect(btn('PrimaryFire').secondary).toEqual({ device: '231D0200', key: 'Joy_1', modifiers: [] })
    expect(btn('PrimaryFire').toggleOn).toBeUndefined()
  })

  it('SetSpeedMinus25 has a modifier', () => {
    expect(btn('SetSpeedMinus25').primary).toEqual({
      device: '4098BD64',
      key: 'Joy_2',
      modifiers: [{ device: '4098BD64', key: 'Joy_1' }],
    })
    expect(btn('SetSpeedMinus25').secondary).toBeNull()
  })

  it('ToggleFlightAssist is a toggle on two throttle buttons', () => {
    const t = btn('ToggleFlightAssist')
    expect(t.toggleOn).toBe(true)
    expect(t.primary).toMatchObject({ device: '4098BD64', key: 'Joy_57' })
    expect(t.secondary).toMatchObject({ device: '4098BD64', key: 'Joy_59' })
  })

  it('CycleNextTarget secondary is a half axis', () => {
    expect(btn('CycleNextTarget').secondary).toEqual({ device: '4098BD64', key: 'Pos_Joy_ZAxis', modifiers: [] })
  })

  it('reads Hold on a slot', () => {
    expect(btn('DeployHeatSink').secondary).toEqual({ device: '4098BD64', key: 'Joy_3', modifiers: [], hold: true })
    expect(btn('DeployHeatSink').primary?.hold).toBeUndefined()
  })

  it('unbound slots and unbound axes are null', () => {
    expect(btn('MouseReset').primary).toBeNull()
    expect(btn('MouseReset').secondary).toBeNull()
    expect(btn('BlockMouseDecay').toggleOn).toBe(false)
  })

  it('keeps only the first of a duplicated element', () => {
    expect(doc.order.filter((n) => n === 'MouseGUI').length).toBe(1)
  })
})

describe('parseBinds tolerance', () => {
  it('handles unknown children, lowercase key=, bare ToggleOn, comments and a BOM', () => {
    const xml =
      '﻿<?xml version="1.0" encoding="utf-8"?>\n<Root PresetName="T">\n' +
      '\t<!-- comment -->\n' +
      '\t<Fire>\n\t\t<Primary Device="Keyboard" key="Key_A"/>\n\t\t<Secondary Device="{NoDevice}" Key="" />\n' +
      '\t\t<ToggleOn />\n\t\t<Mystery Foo="1" />\n\t</Fire>\n' +
      '\t<Odd><Thing /></Odd>\n' +
      '</Root>\n'
    const d = parseBinds(xml)
    expect(d.actions.Fire).toEqual({
      kind: 'button',
      name: 'Fire',
      primary: { device: 'Keyboard', key: 'Key_A', modifiers: [] },
      secondary: null,
      toggleOn: false,
    })
    expect(d.actions.Odd).toEqual({ kind: 'setting', name: 'Odd', value: '' })
    expect(d.majorVersion).toBe('')
  })

  it('rejects malformed XML and non-binds roots', () => {
    expect(() => parseBinds('<Root><A></Root>')).toThrow(/Mismatched/)
    expect(() => parseBinds('<Other />')).toThrow(/expected <Root>/)
  })
})
