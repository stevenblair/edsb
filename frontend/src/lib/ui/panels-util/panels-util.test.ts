import { describe, expect, it } from 'vitest'
import type { BindingsDoc, Change } from '../../core/types'
import { formatBytes, plural, reasonLabel, relativeAge } from './format'
import { actionCount, changeVerb, groupChanges } from './changes'
import { boundKeys, factsFor, filterCounts, passes, type ActionFacts } from './actions'

describe('format', () => {
  it('formats bytes', () => {
    expect(formatBytes(0)).toBe('0 B')
    expect(formatBytes(812)).toBe('812 B')
    expect(formatBytes(1024)).toBe('1 KB')
    expect(formatBytes(4300)).toBe('4.2 KB')
    expect(formatBytes(150 * 1024)).toBe('150 KB')
    expect(formatBytes(1.3 * 1024 * 1024)).toBe('1.3 MB')
    expect(formatBytes(-1)).toBe('—')
  })

  it('describes relative ages', () => {
    const now = Date.parse('2026-11-11T12:00:00Z')
    const ago = (s: number) => new Date(now - s * 1000).toISOString()
    expect(relativeAge(ago(10), now)).toBe('just now')
    expect(relativeAge(ago(5 * 60), now)).toBe('5 min ago')
    expect(relativeAge(ago(3 * 3600), now)).toBe('3 h ago')
    expect(relativeAge(ago(26 * 3600), now)).toBe('yesterday')
    expect(relativeAge(ago(4 * 86400), now)).toBe('4 days ago')
    expect(relativeAge(ago(21 * 86400), now)).toBe('3 weeks ago')
    expect(relativeAge(ago(150 * 86400), now)).toBe('5 months ago')
    expect(relativeAge(ago(400 * 86400), now)).toBe('1 year ago')
    expect(relativeAge('not a date', now)).toBe('')
  })

  it('words backup reasons and plurals', () => {
    expect(reasonLabel('manual')).toBe('Manual')
    expect(reasonLabel('auto-apply')).toBe('Before apply')
    expect(reasonLabel('auto-restore')).toBe('Before restore')
    expect(reasonLabel('')).toBe('Manual')
    expect(plural(1, 'change')).toBe('1 change')
    expect(plural(7, 'change')).toBe('7 changes')
  })
})

describe('changes', () => {
  const ch = (action: string, slot: Change['slot'], type: Change['type']): Change => ({
    action,
    slot,
    type,
    before: 'a',
    after: 'b',
  })
  const sections: Record<string, { id: string; title: string; order: number }> = {
    Fire: { id: 'w', title: 'Weapons', order: 2 },
    Shield: { id: 'w', title: 'Weapons', order: 2 },
    Yaw: { id: 'r', title: 'Flight Rotation', order: 1 },
  }

  it('groups by section in menu order, then action in first-seen order', () => {
    const list = [ch('Fire', 'primary', 'bound'), ch('Yaw', 'inverted', 'option'), ch('Shield', 'secondary', 'unbound'), ch('Fire', 'secondary', 'rebound')]
    const g = groupChanges(list, (a) => sections[a])
    expect(g.map((s) => s.title)).toEqual(['Flight Rotation', 'Weapons'])
    expect(g[1].actions.map((a) => a.action)).toEqual(['Fire', 'Shield'])
    expect(g[1].actions[0].changes.map((c) => c.slot)).toEqual(['primary', 'secondary'])
    expect(actionCount(list)).toBe(3)
  })

  it('picks a verb per change type', () => {
    expect(changeVerb(ch('x', 'primary', 'bound'))).toBe('Added')
    expect(changeVerb(ch('x', 'primary', 'unbound'))).toBe('Removed')
    expect(changeVerb(ch('x', 'primary', 'rebound'))).toBe('Moved')
    expect(changeVerb(ch('x', 'inverted', 'option'))).toBe('Changed')
  })
})

describe('action facts', () => {
  const base: BindingsDoc = {
    presetName: 'Custom',
    majorVersion: '4',
    minorVersion: '2',
    order: ['Fire', 'Yaw', 'Mode'],
    actions: {
      Fire: { kind: 'button', name: 'Fire', primary: { device: 'Keyboard', key: 'Key_F', modifiers: [] }, secondary: null },
      Yaw: { kind: 'axis', name: 'Yaw', binding: { device: 'STICK', key: 'Joy_XAxis' }, inverted: false, deadzone: 0 },
      Mode: { kind: 'setting', name: 'Mode', value: '1' },
    },
  }
  const doc: BindingsDoc = {
    ...base,
    actions: { ...base.actions, Fire: { ...base.actions.Fire, secondary: { device: 'STICK', key: 'Joy_1', modifiers: [] } } as never },
  }
  const sup = (d: string) => d === 'STICK'

  it('lists bound keys', () => {
    expect(boundKeys(doc.actions.Fire)).toHaveLength(2)
    expect(boundKeys(doc.actions.Mode)).toEqual([])
    expect(boundKeys(undefined)).toEqual([])
  })

  it('derives hotas / unbound / changed / conflict', () => {
    const fire = factsFor('Fire', doc, base, sup, new Set(['Fire']))
    expect(fire).toMatchObject({ onHotas: true, unbound: false, changed: true, conflict: true })
    const yaw = factsFor('Yaw', doc, base, sup, new Set())
    expect(yaw).toMatchObject({ onHotas: true, changed: false, conflict: false })
    const missing = factsFor('Nope', doc, base, sup, new Set())
    expect(missing).toMatchObject({ onHotas: false, unbound: true, changed: false })
    expect(factsFor('Mode', doc, base, sup, new Set()).unbound).toBe(false)
  })

  it('applies every active filter', () => {
    const fire = factsFor('Fire', doc, base, sup, new Set())
    expect(passes(fire, new Set())).toBe(true)
    expect(passes(fire, new Set(['hotas', 'changed']))).toBe(true)
    expect(passes(fire, new Set(['hotas', 'conflicts']))).toBe(false)
    expect(passes(fire, new Set(['unbound']))).toBe(false)
  })

  it('tells axes from buttons, and what is not on the HOTAS yet', () => {
    const fire = factsFor('Fire', doc, base, sup, new Set())
    const yaw = factsFor('Yaw', doc, base, sup, new Set())
    expect(fire.axis).toBe(false)
    expect(yaw.axis).toBe(true)
    expect(passes(yaw, new Set(['axes']))).toBe(true)
    expect(passes(fire, new Set(['axes']))).toBe(false)
    expect(passes(fire, new Set(['offhotas']))).toBe(false)
    // Not in the file at all: the catalogue says what kind it is.
    const missing = factsFor('Nope', doc, base, sup, new Set(), 'axis')
    expect(missing.axis).toBe(true)
    expect(passes(missing, new Set(['offhotas', 'axes', 'unbound']))).toBe(true)
  })

  it('counts each filter within the filters already on', () => {
    const f = (o: Partial<ActionFacts>): ActionFacts => ({ state: undefined, onHotas: false, axis: false, unbound: false, changed: false, conflict: false, ...o })
    const facts = new Map<string, ActionFacts>([
      ['A', f({ onHotas: true, conflict: true })],
      ['B', f({ onHotas: true, conflict: true, axis: true })],
      ['C', f({ unbound: true })],
      ['D', f({ unbound: true, axis: true })],
    ])
    const clashes = [{ actions: ['A', 'B'] }]
    const none = filterCounts(facts.keys(), facts, new Set(), clashes)
    expect(none).toEqual({ hotas: 2, offhotas: 2, unbound: 2, axes: 2, changed: 0, conflicts: 2, clashes: 1 })
    // Not on HOTAS: the conflicts (all on the HOTAS) drop to none; the chip that is on shows the list.
    const off = filterCounts(facts.keys(), facts, new Set(['offhotas']), clashes)
    expect(off).toEqual({ hotas: 0, offhotas: 2, unbound: 2, axes: 1, changed: 0, conflicts: 0, clashes: 0 })
    // Axes: one conflicted action left, so its clash still counts.
    const axes = filterCounts(facts.keys(), facts, new Set(['axes']), clashes)
    expect(axes).toEqual({ hotas: 1, offhotas: 1, unbound: 1, axes: 2, changed: 0, conflicts: 1, clashes: 1 })
  })
})
