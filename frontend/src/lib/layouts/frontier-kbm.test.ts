import { describe, expect, it } from 'vitest'
import { isKnownAction } from '../catalog'
import { parseBinds } from '../core'
import { fixtureExists, readFixture } from '../core/fixtures.testutil'
import { resolveInput } from '../devices'
import sampleBinds from '../../assets/sample.binds?raw'
import { FRONTIER_KBM } from './frontier-kbm'
import { FRONTIER_KBM_ID, applyLayout, builtinLayouts, frontierKbmLayout, inputChanges, layoutFromDoc, openedLayout, presetBinding } from './index'

/** The game's own preset, when the author's reference copy is there (reference/ is not in git). */
const PRESET = 'reference/ed-controlschemes/KeyboardMouseOnly.binds'

describe("the game's own keyboard and mouse preset", () => {
  it('names only actions the app knows, on keys the keyboard and mouse models have', () => {
    expect(Object.keys(FRONTIER_KBM).length).toBeGreaterThan(150)
    for (const [name, a] of Object.entries(FRONTIER_KBM)) {
      expect(isKnownAction(name), name).toBe(true)
      expect(a.p ?? a.s, name).toBeTruthy()
      for (const spec of [a.p, a.s]) {
        if (!spec) continue
        const b = presetBinding(spec)
        for (const r of [b, ...(b.modifiers ?? [])]) expect(resolveInput(r), `${name}: ${r.device} ${r.key}`).not.toBeNull()
      }
    }
  })

  it('reads keys held with a binding and the hold flag', () => {
    expect(presetBinding('Key_LeftControl+Key_LeftAlt+Key_Space')).toEqual({
      device: 'Keyboard',
      key: 'Key_Space',
      modifiers: [
        { device: 'Keyboard', key: 'Key_LeftControl' },
        { device: 'Keyboard', key: 'Key_LeftAlt' },
      ],
    })
    expect(presetBinding('Key_Q (hold)')).toEqual({ device: 'Keyboard', key: 'Key_Q', hold: true })
    expect(presetBinding('Pos_Mouse_ZAxis')).toEqual({ device: 'Mouse', key: 'Pos_Mouse_ZAxis' })
  })

  it.skipIf(!fixtureExists(PRESET))('matches the preset file, binding for binding', () => {
    // The table writes key names as the game does when binding in its menu ("Key_BackSlash");
    // the preset file differs in case only, so names are compared without case.
    const fold = (o: unknown) => JSON.parse(JSON.stringify(o), (k, v) => (k === 'key' && typeof v === 'string' ? v.toLowerCase() : v))
    const fromFile = layoutFromDoc(parseBinds(readFixture(PRESET)), { id: 'file', name: '', summary: '', description: '' }, 'kbm')
    const bound = Object.entries(fromFile.actions).filter(([name, a]) => a.binds.length && isKnownAction(name))
    const table = frontierKbmLayout().actions
    expect(Object.keys(table).sort()).toEqual(bound.map(([name]) => name).sort())
    for (const [name, a] of bound) {
      expect(fold(table[name].binds), name).toEqual(fold(a.binds))
      expect(table[name].toggleOn, name).toBe(a.toggleOn)
    }
  })
})

describe('layouts follow the rig', () => {
  const sample = parseBinds(sampleBinds)

  it('offers each rig its own layouts', () => {
    const hotas = builtinLayouts('hotas')
    expect(hotas.length).toBeGreaterThan(1)
    expect(hotas.every((l) => l.rig === 'hotas')).toBe(true)
    expect(builtinLayouts('kbm').map((l) => l.id)).toEqual([FRONTIER_KBM_ID])
    expect(frontierKbmLayout().rig).toBe('kbm')
    const opened = openedLayout(sample, 'kbm')
    expect(opened.rig).toBe('kbm')
    expect(opened.summary).toMatch(/keyboard and mouse/)
    expect(openedLayout(sample).summary).toMatch(/stick and throttle/)
  })

  it('a keyboard and mouse layout leaves the stick and throttle alone, and the other way round', () => {
    const kbm = applyLayout(sample, frontierKbmLayout(), 'all').doc
    expect(inputChanges(sample, kbm, 'kbm').length).toBeGreaterThan(20)
    expect(inputChanges(sample, kbm, 'hotas')).toEqual([])
    for (const l of builtinLayouts('hotas')) {
      const hotas = applyLayout(sample, l, 'all').doc
      expect(inputChanges(sample, hotas, 'kbm'), l.id).toEqual([])
    }
  })

  it('"Your file as opened" puts the keyboard and mouse back after the preset', () => {
    const changed = applyLayout(sample, frontierKbmLayout(), 'all').doc
    const back = applyLayout(changed, openedLayout(sample, 'kbm'), 'all').doc
    expect(inputChanges(sample, back, 'kbm')).toEqual([])
    expect(inputChanges(sample, back, 'hotas')).toEqual([])
  })

  it('one situation at a time changes only that situation', () => {
    const srv = applyLayout(sample, frontierKbmLayout(), 'srv').doc
    const all = applyLayout(sample, frontierKbmLayout(), 'all').doc
    const n = inputChanges(sample, srv, 'kbm').length
    expect(n).toBeGreaterThan(0)
    expect(n).toBeLessThan(inputChanges(sample, all, 'kbm').length)
  })
})
