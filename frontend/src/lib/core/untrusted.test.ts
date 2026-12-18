// A .binds file is input from outside: odd element names, attributes the game never writes and bad
// character references must neither corrupt the output nor fail obscurely.
import { describe, expect, it } from 'vitest'
import { assignButton } from './ops'
import { parseBinds } from './parse'
import { serializeBinds } from './serialize'
import type { ButtonActionState } from './types'
import { validateDoc, validateXml } from './validate'
import { XmlError } from './xml'

const file = (body: string) =>
  `<?xml version="1.0" encoding="UTF-8" ?>\r\n<Root PresetName="Custom" MajorVersion="4" MinorVersion="2">\r\n${body}</Root>\r\n`

const button = (name: string, attrs = '') =>
  `\t<${name}>\r\n\t\t<Primary Device="Keyboard" Key="Key_A"${attrs} />\r\n\t\t<Secondary Device="{NoDevice}" Key="" />\r\n\t</${name}>\r\n`

describe('element names from the file', () => {
  it('keeps <__proto__> and <constructor> as ordinary actions through an edit', () => {
    const x = file(button('__proto__') + button('constructor') + button('UseBoostJuice'))
    const d = parseBinds(x)
    expect(Object.getPrototypeOf(d.actions)).toBeNull()
    expect(d.order).toEqual(['__proto__', 'constructor', 'UseBoostJuice'])
    expect(serializeBinds(d, x)).toBe(x)
    const edited = assignButton(d, 'UseBoostJuice', 'secondary', { device: 'Keyboard', key: 'Key_K', modifiers: [] })
    expect(Object.keys(edited.actions)).toEqual(['__proto__', 'constructor', 'UseBoostJuice'])
    expect(validateDoc(edited)).toEqual([])
    const out = serializeBinds(edited, x)
    expect(validateXml(out)).toBeNull()
    expect(out).not.toContain('undefined')
    expect(out).toContain('<__proto__>')
    expect((parseBinds(out).actions['UseBoostJuice'] as ButtonActionState).secondary?.key).toBe('Key_K')
  })
})

describe('attributes the engine does not model', () => {
  it('survive when their element is rewritten', () => {
    const x = file(button('UseBoostJuice', ' Note="mine"'))
    const d = parseBinds(x)
    const out = serializeBinds(assignButton(d, 'UseBoostJuice', 'primary', { device: 'Keyboard', key: 'Key_B', modifiers: [] }), x)
    expect(out).toContain('<Primary Device="Keyboard" Key="Key_B" Note="mine" />')
  })
})

describe('character references', () => {
  it('reports one outside Unicode as malformed XML with its position', () => {
    const x = file('\t<KeyboardLayout>&#1114112;</KeyboardLayout>\r\n')
    expect(() => parseBinds(x)).toThrow(XmlError)
    expect(() => parseBinds(x)).toThrow(/Invalid character reference/)
  })
  it('rejects NUL and lone surrogates', () => {
    expect(() => parseBinds(file('\t<KeyboardLayout>&#0;</KeyboardLayout>\r\n'))).toThrow(XmlError)
    expect(() => parseBinds(file('\t<KeyboardLayout>&#xD800;</KeyboardLayout>\r\n'))).toThrow(XmlError)
  })
  it('still decodes ordinary ones', () => {
    const d = parseBinds(file('\t<KeyboardLayout>en&#x2D;GB</KeyboardLayout>\r\n'))
    expect(d.actions['KeyboardLayout']).toMatchObject({ kind: 'setting', value: 'en-GB' })
  })
})
