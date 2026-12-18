import { describe, expect, it } from 'vitest'
import { parseBinds } from '../../core'
import type { BindingsDoc } from '../../core/types'
import { DEVICES, deviceById } from '../../devices'
import { boundWhere, isUnbound, pct, previewBind } from './bindings'
import { compatibleTargets, findTarget, groupByPart, matchesControl, namesLine, targetKind, targetLabel } from './controls'
import { edDeviceId, isTypingTarget, navIndex, parseGamepadId, snapshotFileName } from './misc'
import { WORTH_BINDING, worthBinding } from './suggest'
import { isKnownAction } from '../../catalog'

const STICK = '231D0200'
const stick = deviceById(STICK)!
const control = (id: string) => stick.controls.find((c) => c.id === id)!

const XML = `<?xml version="1.0" encoding="UTF-8" ?>
<Root PresetName="Custom" MajorVersion="4" MinorVersion="2">
  <YawAxisRaw><Binding Device="${STICK}" Key="Joy_RZAxis" /><Inverted Value="0" /><Deadzone Value="0.00000000" /></YawAxisRaw>
  <PrimaryFire><Primary Device="Keyboard" Key="Key_F" /><Secondary Device="${STICK}" Key="Joy_1" /></PrimaryFire>
  <SecondaryFire><Primary Device="${STICK}" Key="Joy_2" /><Secondary Device="{NoDevice}" Key="" /></SecondaryFire>
  <UseShieldCell><Primary Device="{NoDevice}" Key="" /><Secondary Device="{NoDevice}" Key="" /></UseShieldCell>
  <DeployHeatSink><Primary Device="Keyboard" Key="Key_V" /><Secondary Device="{NoDevice}" Key="" /></DeployHeatSink>
</Root>`
const doc: BindingsDoc = parseBinds(XML)
const fmt = (k: { device: string; key: string }) => `${k.device}/${k.key}`

describe('controls', () => {
  it('groups by part in first-seen order', () => {
    const parts = groupByPart(stick).map((g) => g.part)
    expect(parts).toEqual(['grip', 'base'])
    expect(groupByPart(stick).flatMap((g) => g.controls)).toHaveLength(stick.controls.length)
  })

  it('filters on name, part, input labels and extra text', () => {
    const hat = control('hat-a4')
    expect(matchesControl(hat, '')).toBe(true)
    expect(matchesControl(hat, 'a4')).toBe(true)
    expect(matchesControl(hat, 'grip push')).toBe(true)
    expect(matchesControl(hat, 'base')).toBe(false)
    expect(matchesControl(hat, 'boost', 'Engine boost')).toBe(true)
  })

  it('lists compatible inputs per action kind', () => {
    const trigger = control('trigger')
    expect(compatibleTargets(trigger, 'button').map((t) => t.key)).toEqual(['Joy_1', 'Joy_2'])
    expect(compatibleTargets(trigger, 'axis')).toEqual([])
    const twist = control('stick-twist')
    expect(compatibleTargets(twist, 'axis').map((t) => t.key)).toEqual(['Joy_RZAxis'])
    expect(compatibleTargets(twist, 'button').map((t) => t.key)).toEqual(['Pos_Joy_RZAxis', 'Neg_Joy_RZAxis'])
    const a1 = control('hat-a1')
    expect(compatibleTargets(a1, 'axis')).toHaveLength(2)
    expect(compatibleTargets(a1, 'button')).toHaveLength(8)
  })

  it('finds targets including halves and names them', () => {
    const twist = control('stick-twist')
    const t = findTarget(twist, 'Neg_Joy_RZAxis')!
    expect(t.half).toBe('-')
    expect(targetKind(t.input, t.half)).toBe('button')
    expect(targetKind(t.input, null)).toBe('axis')
    expect(targetLabel(t)).toBe('Twist −')
    expect(findTarget(twist, 'Joy_1')).toBeNull()
  })

  it('every device control has at least one input', () => {
    for (const d of DEVICES) for (const c of d.controls) expect(c.inputs.length).toBeGreaterThan(0)
  })
})

describe('namesLine', () => {
  it('joins a few names for one line and counts the rest', () => {
    expect(namesLine([])).toBe('')
    expect(namesLine(['SRV'])).toBe('SRV')
    expect(namesLine(['Panels', 'SRV'])).toBe('Panels and SRV')
    expect(namesLine(['Panels', 'Galaxy map', 'SRV'])).toBe('Panels, Galaxy map and SRV')
    expect(namesLine(['Panels', 'Galaxy map', 'SRV', 'On foot', 'FSS'])).toBe('Panels, Galaxy map and 3 more')
    expect(namesLine(['SRV', 'Panels', 'SRV'])).toBe('SRV and Panels')
    expect(namesLine(['A', 'B', 'C'], 1)).toBe('A and 2 more')
  })
})

describe('bindings', () => {
  it('reports where an action is bound', () => {
    expect(boundWhere(doc.actions.PrimaryFire, fmt)).toEqual(['Keyboard/Key_F', `${STICK}/Joy_1`])
    expect(boundWhere(doc.actions.YawAxisRaw, fmt)).toEqual([`${STICK}/Joy_RZAxis`])
    expect(boundWhere(doc.actions.UseShieldCell, fmt)).toEqual([])
    expect(boundWhere(undefined, fmt)).toEqual([])
    expect(isUnbound(doc.actions.UseShieldCell)).toBe(true)
    expect(isUnbound(doc.actions.SecondaryFire)).toBe(false)
  })

  it('predicts the slot bindInput will use', () => {
    // Both slots full, different device from primary -> replaces secondary.
    expect(previewBind(doc, 'PrimaryFire', { device: STICK, key: 'Joy_3' })).toMatchObject({
      replaces: { device: STICK, key: 'Joy_1' },
      slot: 'secondary',
    })
    // Same device as primary -> replaces primary.
    expect(previewBind(doc, 'PrimaryFire', { device: 'Keyboard', key: 'Key_G' }).slot).toBe('primary')
    expect(previewBind(doc, 'PrimaryFire', { device: STICK, key: 'Joy_1' }).already).toBe(true)
    expect(previewBind(doc, 'SecondaryFire', { device: STICK, key: 'Joy_3' })).toMatchObject({ replaces: null, slot: 'secondary' })
    expect(previewBind(doc, 'YawAxisRaw', { device: STICK, key: 'Joy_XAxis' }).replaces?.key).toBe('Joy_RZAxis')
    expect(previewBind(doc, 'UnknownAxisThing', { device: STICK, key: 'Joy_XAxis' }).slot).toBe('axis')
  })

  it('formats percent', () => {
    expect(pct(0.15)).toBe('15%')
  })
})

describe('suggestions', () => {
  it('lists only known, fully unbound actions', () => {
    const s = worthBinding(doc, 50)
    expect(s).toContain('UseShieldCell')
    expect(s).not.toContain('DeployHeatSink')
    expect(worthBinding(doc, 50, ['NotARealAction', 'UseShieldCell'])).toEqual(['UseShieldCell'])
    expect(worthBinding(null)).toEqual([])
    expect(worthBinding(doc, 2)).toHaveLength(2)
  })

  it('curated names all exist in the catalogue', () => {
    for (const n of WORTH_BINDING) expect(isKnownAction(n), n).toBe(true)
  })
})

describe('misc', () => {
  it('parses gamepad ids', () => {
    expect(parseGamepadId('VKB-Sim Gladiator EVO R (Vendor: 231d Product: 0200)')).toEqual({ vendor: '231d', product: '0200' })
    expect(parseGamepadId('231d-0200-VKB')).toEqual({ vendor: '231d', product: '0200' })
    expect(parseGamepadId('Xbox 360 Controller (XInput STANDARD GAMEPAD)')).toBeNull()
    expect(edDeviceId('4098', 'bd64')).toBe('4098BD64')
  })

  it('names snapshots', () => {
    expect(snapshotFileName('Galaxy map', new Date(2026, 10, 11, 1, 5))).toBe('ed-sidebinder-galaxy-map-2026-11-11-0105.png')
  })

  it('detects text fields', () => {
    expect(isTypingTarget(null)).toBe(false)
    expect(isTypingTarget({ tagName: 'INPUT', type: 'search' } as unknown as EventTarget)).toBe(true)
    expect(isTypingTarget({ tagName: 'INPUT', type: 'checkbox' } as unknown as EventTarget)).toBe(false)
    expect(isTypingTarget({ tagName: 'BUTTON' } as unknown as EventTarget)).toBe(false)
  })

  it('moves through lists', () => {
    expect(navIndex('ArrowDown', -1, 5)).toBe(0)
    expect(navIndex('ArrowDown', 4, 5)).toBe(4)
    expect(navIndex('ArrowUp', -1, 5)).toBe(4)
    expect(navIndex('End', 0, 5)).toBe(4)
    expect(navIndex('x', 0, 5)).toBe(-1)
    expect(navIndex('ArrowDown', 0, 0)).toBe(-1)
  })
})
