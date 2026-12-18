import { describe, expect, it } from 'vitest'
import { actionMeta, isKnownAction } from '../catalog'
import { parseBinds } from '../core'
import { fixtureExists, readFixture } from '../core/fixtures.testutil'
import type { BindingsDoc } from '../core/types'
import { resolveInput } from '../devices'
import sampleBinds from '../../assets/sample.binds?raw'
import { FRONTIER_PAD, FRONTIER_PAD_CONTEXT } from './frontier-pad'
import {
  FRONTIER_PAD_CONTEXT_ID,
  FRONTIER_PAD_ID,
  applyLayout,
  builtinLayouts,
  frontierPadContextLayout,
  frontierPadLayout,
  inputChanges,
  layoutFromDoc,
  openedLayout,
  presetBinding,
} from './index'
import type { Layout, LayoutBinding } from './types'

const sample = parseBinds(sampleBinds)

function setting(doc: BindingsDoc, name: string): string | undefined {
  const st = doc.actions[name]
  return st?.kind === 'setting' ? st.value : undefined
}

describe("the game's own controller presets", () => {
  it.each([
    ['Control Pad Default', FRONTIER_PAD],
    ['Default Context', FRONTIER_PAD_CONTEXT],
  ] as const)('%s names only actions the app knows, of the right kind, on inputs the controller has', (_, table) => {
    expect(Object.keys(table).length).toBeGreaterThan(140)
    for (const [name, a] of Object.entries(table)) {
      expect(isKnownAction(name), name).toBe(true)
      expect(actionMeta(name).kind, name).toBe(a.axis ? 'axis' : 'button')
      const specs = a.axis ? [a.axis] : [a.p, a.s].filter((x): x is string => !!x)
      expect(specs.length, name).toBeGreaterThan(0)
      for (const spec of specs) {
        const b = presetBinding(spec)
        for (const r of [b, ...(b.modifiers ?? [])]) {
          expect(r.device, name).toBe('GamePad')
          const hit = resolveInput(r)
          expect(hit, `${name}: ${r.key}`).not.toBeNull()
          if (a.axis) expect(hit!.input.type, name).toBe('analog')
          // A button, or the pulled half of a trigger, presses a button action; keys held with it are buttons.
          else if (r === b) expect(hit!.input.type === 'digital' || hit!.half === '+', `${name}: ${r.key}`).toBe(true)
          else expect(hit!.input.type, `${name}: ${r.key}`).toBe('digital')
        }
      }
    }
  })

  it('reads a button held with another, a trigger used as a button and the hold flag', () => {
    expect(presetBinding('GamePad_FaceDown+GamePad_DPadUp')).toEqual({
      device: 'GamePad',
      key: 'GamePad_DPadUp',
      modifiers: [{ device: 'GamePad', key: 'GamePad_FaceDown' }],
    })
    expect(presetBinding('Pos_GamePad_RTrigger')).toEqual({ device: 'GamePad', key: 'Pos_GamePad_RTrigger' })
    expect(presetBinding('GamePad_LBumper (hold)')).toEqual({ device: 'GamePad', key: 'GamePad_LBumper', hold: true })
  })

  it('are the layouts offered for the controller', () => {
    expect(builtinLayouts('pad').map((l) => l.id)).toEqual([FRONTIER_PAD_ID, FRONTIER_PAD_CONTEXT_ID])
    expect(builtinLayouts('pad').every((l) => l.rig === 'pad')).toBe(true)
    expect(openedLayout(sample, 'pad').summary).toMatch(/controller/)
  })

  it('leave the stick, throttle, keyboard and mouse alone, and their layouts leave the controller alone', () => {
    for (const l of builtinLayouts('pad')) {
      const doc = applyLayout(sample, l, 'all').doc
      expect(inputChanges(sample, doc, 'pad').length, l.id).toBeGreaterThan(15)
      expect(inputChanges(sample, doc, 'hotas'), l.id).toEqual([])
      expect(inputChanges(sample, doc, 'kbm'), l.id).toEqual([])
    }
    for (const l of [...builtinLayouts('hotas'), ...builtinLayouts('kbm')]) {
      expect(inputChanges(sample, applyLayout(sample, l, 'all').doc, 'pad'), l.id).toEqual([])
    }
  })

  it('the console layout turns the menu groups on, the PC preset turns them off, and the file as opened puts them back', () => {
    expect(setting(sample, 'EnableMenuGroups')).toBe('0')
    const consoleDoc = applyLayout(sample, frontierPadContextLayout(), 'all').doc
    expect(setting(consoleDoc, 'EnableMenuGroups')).toBe('1')
    expect(setting(consoleDoc, 'EnableMenuGroupsSRV')).toBe('1')
    expect(setting(consoleDoc, 'EnableMenuGroupsOnFoot')).toBe('0')
    expect(setting(applyLayout(consoleDoc, frontierPadLayout(), 'all').doc, 'EnableMenuGroups')).toBe('0')

    const back = applyLayout(consoleDoc, openedLayout(sample, 'pad'), 'all').doc
    expect(setting(back, 'EnableMenuGroups')).toBe('0')
    expect(setting(back, 'EnableMenuGroupsSRV')).toBe('0')
    expect(inputChanges(sample, back, 'pad')).toEqual([])

    // One situation at a time: each option goes with its own situation.
    const srv = applyLayout(sample, frontierPadContextLayout(), 'srv').doc
    expect(setting(srv, 'EnableMenuGroupsSRV')).toBe('1')
    expect(setting(srv, 'EnableMenuGroups')).toBe('0')
  })
})

// The game's own files, when the author's reference copies are there (reference/ is not in git).
// Older presets name the pad "XB360 Pad" and its keys "Pad_A"..; a trigger in a button slot may be
// written whole. Both are brought to the names the game writes today before comparing.
const PRESETS: [string, () => Layout][] = [
  ['reference/ed-controlschemes/ControlPad.binds', frontierPadLayout],
  ['reference/ed-controlschemes/ConsoleX360.binds', frontierPadContextLayout],
]
const FACE: Record<string, string> = { A: 'FaceDown', B: 'FaceRight', X: 'FaceLeft', Y: 'FaceUp' }

function modernNames(xml: string): string {
  return xml.replace(/Device="XB360 Pad" Key="Pad_(\w+)"/g, (_, k: string) => `Device="GamePad" Key="GamePad_${FACE[k] ?? k}"`)
}

function asWritten(b: LayoutBinding): LayoutBinding {
  const half = (k: string) => (/^GamePad_[LR]Trigger$/.test(k) ? `Pos_${k}` : k)
  return b.slot ? { ...b, key: half(b.key), modifiers: b.modifiers?.map((m) => ({ ...m, key: half(m.key) })) } : b
}

describe.each(PRESETS)('%s', (file, layout) => {
  it.skipIf(!fixtureExists(file))('matches the preset file, binding for binding', () => {
    const doc = parseBinds(modernNames(readFixture(file)))
    const fromFile = layoutFromDoc(doc, { id: 'file', name: '', summary: '', description: '' }, 'pad')
    const bound = Object.entries(fromFile.actions).filter(([name, a]) => a.binds.length && isKnownAction(name))
    const table = layout().actions
    expect(Object.keys(table).sort()).toEqual(bound.map(([name]) => name).sort())
    for (const [name, a] of bound) {
      expect(table[name].binds, name).toEqual(a.binds.map(asWritten))
      expect(table[name].toggleOn, name).toBe(a.toggleOn)
      if (a.binds[0] && !a.binds[0].slot) {
        expect(table[name].inverted, name).toBe(a.inverted)
        expect(table[name].deadzone ?? 0, name).toBe(a.deadzone ?? 0)
      }
    }
    for (const [name, value] of Object.entries(layout().settings ?? {})) expect(setting(doc, name), name).toBe(value)
  })
})
