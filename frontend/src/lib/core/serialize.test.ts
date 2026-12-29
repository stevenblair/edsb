import { describe, expect, it } from 'vitest'
import { fixtureExists, readFixture } from './fixtures.testutil'
import { assignAxis, assignButton, bindInput, setAxisOptions, setSetting, setToggle } from './ops'
import { parseBinds } from './parse'
import { renderBinds, serializeBinds } from './serialize'
import type { BindingsDoc, ButtonActionState } from './types'
import { validateXml } from './validate'

const FIXTURES = ['testdata/Bindings/Custom.4.2.binds', 'testdata/Bindings/Custom.4.1.binds']
const REFERENCE = ['reference/ed-controlschemes/Empty.binds', 'reference/ed-controlschemes/KeyboardMouseOnly.binds']

const x42 = readFixture(FIXTURES[0])
const d42 = parseBinds(x42)

/** Lines of `b` that differ from `a`, assuming the same line count. */
function changedLines(a: string, b: string): [string, string][] {
  const al = a.split('\r\n')
  const bl = b.split('\r\n')
  expect(bl.length).toBe(al.length)
  const out: [string, string][] = []
  al.forEach((l, i) => {
    if (l !== bl[i]) out.push([l, bl[i]])
  })
  return out
}

describe('exact round trip', () => {
  for (const f of FIXTURES) {
    it(f, () => {
      const x = readFixture(f)
      expect(serializeBinds(parseBinds(x), x)).toBe(x)
    })
  }
  for (const f of REFERENCE) {
    it.skipIf(!fixtureExists(f))(f, () => {
      const x = readFixture(f)
      const d = parseBinds(x)
      expect(serializeBinds(d, x)).toBe(x)
      // and a change still produces a well-formed, re-parseable file
      const name = d.order.find((n) => d.actions[n].kind === 'button')!
      const out = serializeBinds(assignButton(d, name, 'secondary', { device: 'Keyboard', key: 'Key_K', modifiers: [] }), x)
      expect(validateXml(out)).toBeNull()
      expect((parseBinds(out).actions[name] as ButtonActionState).secondary?.key).toBe('Key_K')
    })
  }
})

describe('minimal diff', () => {
  it('changing one slot changes only that line', () => {
    const d = assignButton(d42, 'PrimaryFire', 'secondary', { device: '231D0200', key: 'Joy_2', modifiers: [] })
    const out = serializeBinds(d, x42)
    expect(changedLines(x42, out)).toEqual([
      ['\t\t<Secondary Device="231D0200" Key="Joy_1" />', '\t\t<Secondary Device="231D0200" Key="Joy_2" />'],
    ])
    expect(parseBinds(out)).toEqual(d)
  })

  it('adding a modifier renders it as a child in game style', () => {
    const d = assignButton(d42, 'PrimaryFire', 'primary', {
      device: 'Keyboard',
      key: 'Key_F',
      modifiers: [{ device: 'Keyboard', key: 'Key_LeftShift' }],
    })
    const out = serializeBinds(d, x42)
    const before = '\t<PrimaryFire>\r\n\t\t<Primary Device="Keyboard" Key="Key_F" />\r\n'
    const after =
      '\t<PrimaryFire>\r\n\t\t<Primary Device="Keyboard" Key="Key_F">\r\n' +
      '\t\t\t<Modifier Device="Keyboard" Key="Key_LeftShift" />\r\n\t\t</Primary>\r\n'
    expect(out).toBe(x42.replace(before, after))
    expect(parseBinds(out)).toEqual(d)
  })

  it('removing a modifier and hold collapses the slot to one line', () => {
    const d = assignButton(d42, 'SetSpeedMinus25', 'primary', { device: '4098BD64', key: 'Joy_2' })
    const out = serializeBinds(d, x42)
    expect(out).toBe(
      x42.replace(
        '\t\t<Primary Device="4098BD64" Key="Joy_2">\r\n\t\t\t<Modifier Device="4098BD64" Key="Joy_1" />\r\n\t\t</Primary>',
        '\t\t<Primary Device="4098BD64" Key="Joy_2" />',
      ),
    )
  })

  it('unbinding writes the game empty-slot form', () => {
    const d = assignButton(d42, 'PrimaryFire', 'primary', null)
    expect(changedLines(x42, serializeBinds(d, x42))).toEqual([
      ['\t\t<Primary Device="Keyboard" Key="Key_F" />', '\t\t<Primary Device="{NoDevice}" Key="" />'],
    ])
  })

  it('axis options use the game number format', () => {
    let d = setAxisOptions(d42, 'YawAxisRaw', { inverted: false, deadzone: 0.05 })
    d = assignAxis(d, 'RollAxisRaw', null)
    expect(changedLines(x42, serializeBinds(d, x42))).toEqual([
      ['\t\t<Inverted Value="1" />', '\t\t<Inverted Value="0" />'],
      ['\t\t<Deadzone Value="0.00000000" />', '\t\t<Deadzone Value="0.05000000" />'],
      ['\t\t<Binding Device="231D0200" Key="Joy_XAxis" />', '\t\t<Binding Device="{NoDevice}" Key="" />'],
    ])
  })

  it('toggle and settings', () => {
    let d = setToggle(d42, 'ToggleFlightAssist', false)
    d = setSetting(d, 'KeyboardLayout', 'en-US')
    d = setSetting(d, 'MouseXMode', 'Bindings_MouseRoll')
    expect(changedLines(x42, serializeBinds(d, x42))).toEqual([
      ['\t<KeyboardLayout>en-GB</KeyboardLayout>', '\t<KeyboardLayout>en-US</KeyboardLayout>'],
      ['\t<MouseXMode Value="" />', '\t<MouseXMode Value="Bindings_MouseRoll" />'],
      ['\t\t<ToggleOn Value="1" />', '\t\t<ToggleOn Value="0" />'],
    ])
  })

  it('a duplicated element is rewritten at every occurrence', () => {
    const d = setSetting(d42, 'MouseGUI', '1')
    const out = serializeBinds(d, x42)
    expect(changedLines(x42, out)).toEqual([
      ['\t<MouseGUI Value="0" />', '\t<MouseGUI Value="1" />'],
      ['\t<MouseGUI Value="0" />', '\t<MouseGUI Value="1" />'],
    ])
  })

  it('preserves unknown children, comments and LF line endings of a changed action', () => {
    const x =
      '<?xml version="1.0" encoding="UTF-8" ?>\n<Root PresetName="T" MajorVersion="4" MinorVersion="2">\n' +
      '\t<Fire>\n\t\t<!-- keep me -->\n\t\t<Primary Device="Keyboard" Key="Key_A">\n\t\t\t<Future X="1" />\n\t\t</Primary>\n' +
      '\t\t<Mystery Foo="1" />\n\t\t<Secondary Device="{NoDevice}" Key="" />\n\t</Fire>\n</Root>\n'
    const d = assignButton(parseBinds(x), 'Fire', 'primary', { device: 'Keyboard', key: 'Key_B' })
    const out = serializeBinds(d, x)
    expect(out).toBe(x.replace('Key="Key_A"', 'Key="Key_B"'))
    // ToggleOn added after Secondary, before nothing else
    const out2 = serializeBinds(setToggle(d, 'Fire', true), x)
    expect(out2).toContain('\t\t<Secondary Device="{NoDevice}" Key="" />\n\t\t<ToggleOn Value="1" />\n\t</Fire>')
    expect(out2).toContain('<Mystery Foo="1" />')
  })

  it('inserts new actions after their predecessor in order', () => {
    const r = bindInput(d42, 'BrandNewAction', { device: 'Keyboard', key: 'Key_9', modifiers: [] })
    const out = serializeBinds(r.doc, x42)
    expect(out.endsWith(
      '\t<PlacementCamMouseYDecay Value="1" />\r\n\t<BrandNewAction>\r\n\t\t<Primary Device="Keyboard" Key="Key_9" />\r\n' +
        '\t\t<Secondary Device="{NoDevice}" Key="" />\r\n\t</BrandNewAction>\r\n</Root>\r\n',
    )).toBe(true)
    expect(parseBinds(out)).toEqual(r.doc)
  })

  it('patches root attributes in place', () => {
    const d: BindingsDoc = { ...d42, presetName: 'Mine' }
    expect(changedLines(x42, serializeBinds(d, x42))).toEqual([
      [
        '<Root PresetName="Custom" MajorVersion="4" MinorVersion="2">',
        '<Root PresetName="Mine" MajorVersion="4" MinorVersion="2">',
      ],
    ])
  })
})

describe('renderBinds', () => {
  it('reproduces the game file (minus the duplicated MouseGUI line)', () => {
    const expected = x42.replace(/(\t<MouseGUI Value="0" \/>\r\n[\s\S]*)\t<MouseGUI Value="0" \/>\r\n/, '$1')
    expect(renderBinds(d42)).toBe(expected)
  })
  it('re-parses to the same doc', () => {
    const x41 = readFixture(FIXTURES[1])
    const d = parseBinds(x41)
    expect(parseBinds(renderBinds(d))).toEqual(d)
  })
})

/** The game's own mark for one of several devices with the same id (a stick split into virtual controllers). */
describe('DeviceIndex', () => {
  const x = [
    '<Root PresetName="T" MajorVersion="4" MinorVersion="2">',
    '\t<PrimaryFire>',
    '\t\t<Primary Device="231D0138" DeviceIndex="1" Key="Joy_3" />',
    '\t\t<Secondary Device="231D0138" DeviceIndex="1" Key="Joy_4">',
    '\t\t\t<Modifier Device="231D0138" Key="Joy_9" />',
    '\t\t</Secondary>',
    '\t</PrimaryFire>',
    '\t<YawAxisRaw>',
    '\t\t<Binding Device="231D0138" DeviceIndex="1" Key="Joy_XAxis" />',
    '\t\t<Inverted Value="0" />',
    '\t\t<Deadzone Value="0.00000000" />',
    '\t</YawAxisRaw>',
    '</Root>',
  ].join('\r\n')
  const d = parseBinds(x)
  const lines = (doc: BindingsDoc) => serializeBinds(doc, x).split('\r\n').map((l) => l.trim())

  it('stays while the key does', () => {
    expect(serializeBinds(d, x)).toBe(x)
    const other = lines(setAxisOptions(assignButton(d, 'PrimaryFire', 'secondary', null), 'YawAxisRaw', { inverted: true }))
    expect(other.find((l) => l.startsWith('<Primary '))).toMatch(/DeviceIndex="1"/)
    expect(other.find((l) => l.startsWith('<Binding '))).toMatch(/DeviceIndex="1"/)
  })

  it('goes when the key is another one, or cleared', () => {
    let doc = assignButton(d, 'PrimaryFire', 'primary', { device: '231D0200', key: 'Joy_1', modifiers: [] })
    doc = assignButton(doc, 'PrimaryFire', 'secondary', { device: '231D0138', key: 'Joy_5', modifiers: [{ device: '231D0138', key: 'Joy_9' }] })
    doc = assignAxis(doc, 'YawAxisRaw', { device: '231D0200', key: 'Joy_XAxis' })
    expect(serializeBinds(doc, x)).not.toMatch(/DeviceIndex/)
    expect(serializeBinds(assignAxis(assignButton(assignButton(d, 'PrimaryFire', 'primary', null), 'PrimaryFire', 'secondary', null), 'YawAxisRaw', null), x)).not.toMatch(/DeviceIndex/)
  })
})
