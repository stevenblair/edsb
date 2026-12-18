import { describe, expect, it } from 'vitest'
import { conflictContexts } from '../app/store.svelte'
import { CONTEXTS, actionMeta, contextsOf, isKnownAction } from '../catalog'
import { assignAxis, assignButton, bindInput, diffDocs, findConflicts, isAxisKey, parseBinds, setAxisOptions, setToggle } from '../core'
import type { BindingsDoc } from '../core/types'
import { isSupportedDevice, resolveInput } from '../devices'
import sampleBinds from '../../assets/sample.binds?raw'
import { defineLayout } from './author'
import { RECOMMENDED } from './data'
import { applyLayout, builtinLayouts, inputChanges, layoutFromDoc, openedLayout, originalLayout, scopeContexts } from './index'

const STICK = '231D0200'
const THROTTLE = '4098BD64'
const sample = parseBinds(sampleBinds)

/** Everything in a document that is not on the stick or throttle, to prove it is left alone. */
function offHotas(doc: BindingsDoc): string {
  const out: string[] = []
  for (const name of doc.order) {
    const st = doc.actions[name]
    if (st.kind === 'setting') out.push(`${name}=${st.value}`)
    else if (st.kind === 'axis') out.push(`${name}:${st.binding && !isSupportedDevice(st.binding.device) ? `${st.binding.device}/${st.binding.key}` : ''}`)
    else
      out.push(
        `${name}:${[st.primary, st.secondary]
          .filter((b) => b && !isSupportedDevice(b.device))
          .map((b) => `${b!.device}/${b!.key}`)
          .sort()
          .join(',')}`,
      )
  }
  return out.join('\n')
}

/** The stick and throttle side of a document, slot order aside. */
function onHotas(doc: BindingsDoc): string {
  return JSON.stringify(layoutFromDoc(doc, { id: 'x', name: '', summary: '', description: '' }).actions, (k, v) =>
    k === 'binds' ? [...v].sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))) : v,
  )
}

const hotasClashes = (doc: BindingsDoc) => findConflicts(doc, conflictContexts).filter((c) => isSupportedDevice(c.key.device))

describe('the original layout', () => {
  it('is the bundled sample, and changes nothing when the file already has it', () => {
    const original = originalLayout()
    expect(original.covers).toEqual(CONTEXTS.map((c) => c.id))
    expect(Object.values(original.actions).filter((a) => a.binds.length).length).toBeGreaterThan(100)
    expect(applyLayout(sample, original, 'all')).toEqual({ doc: sample, skipped: [] })
    for (const c of CONTEXTS) expect(applyLayout(sample, original, c.id).doc, c.id).toBe(sample)
  })

  it('puts the stick and throttle back after edits, and leaves the keyboard and mouse alone', () => {
    let doc = sample
    doc = bindInput(doc, 'UpThrustButton', { device: STICK, key: 'Joy_11', modifiers: [] }).doc
    for (const slot of ['primary', 'secondary'] as const) {
      const st = doc.actions.UseBoostJuice
      if (st.kind === 'button' && st[slot] && isSupportedDevice(st[slot].device)) doc = assignButton(doc, 'UseBoostJuice', slot, null)
    }
    doc = assignAxis(doc, 'YawAxisRaw', { device: THROTTLE, key: 'Joy_ZAxis' })
    doc = setAxisOptions(doc, 'PitchAxisRaw', { inverted: false })
    doc = setToggle(doc, 'ToggleFlightAssist', false)
    doc = bindInput(doc, 'OrderHoldFire', { device: 'Keyboard', key: 'Key_F13', modifiers: [] }).doc
    expect(onHotas(doc)).not.toBe(onHotas(sample))
    const res = applyLayout(doc, originalLayout(), 'all')
    expect(res.skipped).toEqual([])
    expect(onHotas(res.doc)).toBe(onHotas(sample))
    // Slot for slot: the only difference left against the sample is the keyboard binding added above.
    expect(diffDocs(sample, res.doc).map((c) => c.action)).toEqual(['OrderHoldFire'])
    expect(offHotas(res.doc)).toBe(offHotas(doc))
    expect(applyLayout(res.doc, originalLayout(), 'all').doc).toBe(res.doc)
  })

  it('is always among the choices, with the file as opened', () => {
    expect(builtinLayouts()[0].id).toBe('original')
    const opened = openedLayout(sample)
    expect(opened.id).toBe('opened')
    expect(applyLayout(sample, opened, 'all').doc).toBe(sample)
  })
})

describe('applying a layout', () => {
  const tiny = defineLayout({
    id: 'tiny',
    name: 'Tiny',
    summary: '',
    description: '',
    sources: [],
    situations: {
      srv: {
        BuggyPrimaryFireButton: 'S>Trigger>1st stage',
        SteeringAxis: 'S>Stick X/Y>X (roll); inv',
        DriveSpeedAxis: 'T>Right throttle (RX)>Lever',
        ToggleDriveAssist: { on: 'S>B1>Press', toggle: false },
        AutoBreakBuggyButton: ['S>A2>Press', 'T>Small thumb button>Press; hold'],
        SteerLeftButton: 'S>Twist>Twist>-',
      },
    },
  })

  it('reads the hardware names', () => {
    expect(tiny.covers).toEqual(['srv'])
    expect(tiny.actions.BuggyPrimaryFireButton.binds).toEqual([{ device: STICK, key: 'Joy_1' }])
    // A captured layout also remembers which slot each binding was in.
    expect(originalLayout().actions.PrimaryFire.binds).toEqual([{ device: STICK, key: 'Joy_1', slot: 'secondary' }])
    expect(tiny.actions.SteeringAxis).toEqual({ binds: [{ device: STICK, key: 'Joy_XAxis' }], inverted: true })
    expect(tiny.actions.DriveSpeedAxis.inverted).toBe(false)
    expect(tiny.actions.AutoBreakBuggyButton.binds).toEqual([
      { device: STICK, key: 'Joy_3' },
      { device: THROTTLE, key: 'Joy_11', hold: true },
    ])
    expect(tiny.actions.SteerLeftButton.binds).toEqual([{ device: STICK, key: 'Neg_Joy_RZAxis' }])
    expect(tiny.actions.ToggleDriveAssist.toggleOn).toBe(false)
  })

  it('fails loudly on a name the hardware does not have', () => {
    const bad = (on: string) => () => defineLayout({ id: 'b', name: '', summary: '', description: '', sources: [], situations: { ship: { PrimaryFire: on } } })
    expect(bad('S>Triger>1st stage')).toThrow(/no control "Triger"/)
    expect(bad('S>Trigger>3rd stage')).toThrow(/no input "3rd stage"/)
    expect(bad('X>Trigger>1st stage')).toThrow(/unknown device/)
    expect(bad('S>Trigger>1st stage>+')).toThrow(/not an axis/)
    expect(bad('S>Trigger>1st stage; sometimes')).toThrow(/unknown flag/)
    expect(bad('S>Trigger>1st stage; inv')).toThrow(/cannot be inverted/)
  })

  it('arranges only the situations it covers, and only the one asked for', () => {
    expect(scopeContexts(tiny, 'all')).toEqual(['srv'])
    expect(scopeContexts(tiny, 'ship')).toEqual([])
    expect(applyLayout(sample, tiny, 'ship').doc).toBe(sample)
    const { doc, skipped } = applyLayout(sample, tiny, 'all')
    expect(skipped).toEqual([])
    for (const name of doc.order) {
      if (doc.actions[name] === sample.actions[name]) continue
      expect(contextsOf(name), name).toContain('srv')
    }
    // What the layout gives is there; what it leaves out is off the stick and throttle.
    expect(doc.actions.SteeringAxis).toMatchObject({ binding: { device: STICK, key: 'Joy_XAxis' }, inverted: true })
    expect(doc.actions.ToggleDriveAssist).toMatchObject({ primary: { device: STICK, key: 'Joy_4' }, toggleOn: false })
    expect(doc.actions.BuggyRollAxisRaw).toMatchObject({ binding: null })
    expect(doc.actions.HeadlightsBuggyButton).toMatchObject({ primary: null, secondary: null })
    // Ship flight is untouched.
    expect(doc.actions.RollAxisRaw).toBe(sample.actions.RollAxisRaw)
    expect(offHotas(doc)).toBe(offHotas(sample))
    expect(applyLayout(doc, tiny, 'all').doc).toBe(doc)
  })

  it('leaves an axis that another device has, and an action that is nowhere near the HOTAS', () => {
    let doc = assignAxis(sample, 'DriveSpeedAxis', { device: 'T16000MTHROTTLE', key: 'Joy_ZAxis' })
    doc = setToggle(doc, 'AutoBreakBuggyButton', true)
    const res = applyLayout(doc, tiny, 'srv')
    expect(res.skipped).toEqual([{ action: 'DriveSpeedAxis', why: 'it is on an axis of another device' }])
    expect(res.doc.actions.DriveSpeedAxis).toBe(doc.actions.DriveSpeedAxis)
    // The original layout says nothing about an action that is off the HOTAS in both.
    const back = applyLayout(doc, originalLayout(), 'srv')
    expect(back.doc.actions.EjectAllCargo_Buggy).toBe(doc.actions.EjectAllCargo_Buggy)
  })

  it('never pushes a keyboard or mouse binding out of its slot', () => {
    let doc = sample
    doc = assignButton(doc, 'BuggyPrimaryFireButton', 'primary', { device: 'Keyboard', key: 'Key_A', modifiers: [] })
    doc = assignButton(doc, 'BuggyPrimaryFireButton', 'secondary', { device: 'Mouse', key: 'Mouse_1', modifiers: [] })
    const res = applyLayout(doc, tiny, 'srv')
    expect(res.skipped.map((s) => s.action)).toEqual(['BuggyPrimaryFireButton'])
    expect(res.doc.actions.BuggyPrimaryFireButton).toBe(doc.actions.BuggyPrimaryFireButton)
  })

  it('says what each input loses and gains', () => {
    const { doc } = applyLayout(sample, tiny, 'srv')
    const changes = inputChanges(sample, doc)
    const of = (device: string, key: string) => changes.find((c) => c.key.device === device && c.key.key === key)
    // The stick's X was SRV roll and the turret's yaw; it becomes steering.
    expect(of(STICK, 'Joy_XAxis')).toMatchObject({ added: ['SteeringAxis'] })
    expect(of(STICK, 'Joy_XAxis')!.removed).toEqual(expect.arrayContaining(['BuggyRollAxisRaw', 'BuggyTurretYawAxisRaw']))
    // The trigger keeps primary fire: no entry for an input whose actions stay the same.
    expect(of(STICK, 'Joy_1')).toBeUndefined()
    expect(of(STICK, 'Joy_4')).toMatchObject({ added: ['ToggleDriveAssist'], removed: ['VerticalThrustersButton'] })
    expect(inputChanges(sample, sample)).toEqual([])
    expect(changes.every((c) => isSupportedDevice(c.key.device))).toBe(true)
  })
})

describe('the recommended layouts', () => {
  it('are offered alongside the original', () => {
    expect(RECOMMENDED.length).toBeGreaterThanOrEqual(2)
    const ids = builtinLayouts().map((l) => l.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  for (const layout of RECOMMENDED) {
    describe(layout.name, () => {
      it('says what it is and where it comes from', () => {
        expect(layout.summary.length).toBeGreaterThan(10)
        expect(layout.description.length).toBeGreaterThan(40)
        expect(layout.sources.length).toBeGreaterThan(0)
        for (const s of layout.sources) expect(s.url).toMatch(/^https:\/\//)
      })

      it('binds real actions to inputs of the right kind, in situations it covers', () => {
        for (const [name, a] of Object.entries(layout.actions)) {
          expect(isKnownAction(name), name).toBe(true)
          const meta = actionMeta(name)
          expect(meta.kind, name).not.toBe('setting')
          expect(contextsOf(name).some((c) => layout.covers.includes(c)), `${name} is outside ${layout.covers}`).toBe(true)
          expect(a.binds.length, name).toBeGreaterThan(0)
          expect(a.binds.length, name).toBeLessThanOrEqual(meta.kind === 'axis' ? 1 : 2)
          for (const b of a.binds) {
            expect(resolveInput(b), `${name}: ${b.key}`).not.toBeNull()
            expect(isAxisKey(b.key), `${name}: ${b.key}`).toBe(meta.kind === 'axis')
          }
          if (a.inverted !== undefined) expect(meta.kind, name).toBe('axis')
          if (a.toggleOn !== undefined) expect(meta.kind, name).toBe('button')
        }
      })

      it('lands whole on the sample file, with no clashes on the stick and throttle', () => {
        const { doc, skipped } = applyLayout(sample, layout, 'all')
        expect(skipped).toEqual([])
        const want = Object.entries(layout.actions)
        for (const [name, a] of want) {
          const st = doc.actions[name]
          expect(st, `${name} is not in the sample file`).toBeDefined()
          const keys = st.kind === 'axis' ? [st.binding?.key] : st.kind === 'button' ? [st.primary?.key, st.secondary?.key] : []
          for (const b of a.binds) expect(keys, `${name} on ${b.key}`).toContain(b.key)
        }
        expect(hotasClashes(doc).map((c) => `${c.key.device}:${c.key.key} ${c.actions.join(' + ')} in ${c.contexts.join(',')}`)).toEqual([])
        expect(offHotas(doc)).toBe(offHotas(sample))
        // Applying it again changes nothing, and the original brings the sample back.
        expect(applyLayout(doc, layout, 'all').doc).toBe(doc)
        expect(diffDocs(sample, applyLayout(doc, originalLayout(), 'all').doc)).toEqual([])
      })

      it('can be taken one situation at a time', () => {
        for (const c of layout.covers) {
          const { doc } = applyLayout(sample, layout, c)
          for (const name of doc.order) if (doc.actions[name] !== sample.actions[name]) expect(contextsOf(name), `${name} changed by ${c}`).toContain(c)
        }
      })
    })
  }
})
