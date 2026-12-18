// Minimal, dependency-free XML tokenizer that keeps source offsets so the serializer can splice
// edits into the original text. Handles what .binds files contain: an XML declaration, an
// optional BOM, comments, elements, attributes and text. CDATA and DOCTYPE are skipped over.
// Internal to core; not part of the public API.

export interface XAttr {
  name: string
  value: string
  /** Offsets of the value text between the quotes. */
  valueStart: number
  valueEnd: number
}

export interface XElement {
  type: 'element'
  name: string
  attrs: XAttr[]
  children: XChild[]
  /** Offset of '<' of the start tag. */
  start: number
  /** Offset just past the start tag's '>'. */
  openEnd: number
  /** Offset of '<' of the end tag (equals openEnd - 2 for self-closing, unused then). */
  closeStart: number
  /** Offset just past the element (end tag or self-closing '/>'). */
  end: number
  selfClosing: boolean
}

export interface XOther {
  type: 'comment' | 'text' | 'cdata' | 'pi'
  start: number
  end: number
  /** Decoded text for 'text' and 'cdata'. */
  text: string
}

export type XChild = XElement | XOther

export class XmlError extends Error {
  constructor(
    message: string,
    public readonly offset: number,
    public readonly line: number,
    public readonly column: number,
  ) {
    super(`${message} (line ${line}, column ${column})`)
    this.name = 'XmlError'
  }
}

const NAME_START = /[A-Za-z_:À-￿]/
const NAME_CHAR = /[A-Za-z0-9_:.\-·À-￿]/

export function decodeEntities(s: string): string {
  if (s.indexOf('&') < 0) return s
  return s.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|amp|lt|gt|quot|apos);/g, (_, e: string) => {
    switch (e) {
      case 'amp': return '&'
      case 'lt': return '<'
      case 'gt': return '>'
      case 'quot': return '"'
      case 'apos': return "'"
    }
    const code = e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)
    // XML allows only real characters: not NUL, not a lone surrogate, nothing past U+10FFFF.
    if (!(code > 0 && code <= 0x10ffff) || (code >= 0xd800 && code <= 0xdfff)) throw new Error(`Invalid character reference &${e};`)
    return String.fromCodePoint(code)
  })
}

export function escapeAttr(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

export function escapeText(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function lineCol(src: string, offset: number): [number, number] {
  let line = 1
  let last = -1
  for (let i = 0; i < offset && i < src.length; i++) {
    if (src.charCodeAt(i) === 10) {
      line++
      last = i
    }
  }
  return [line, offset - last]
}

export interface XDocument {
  root: XElement
  /** Top-level nodes outside the root (declaration, comments, whitespace). */
  prolog: XChild[]
}

/** Parse an XML document. Throws XmlError on anything that is not well formed. */
export function parseXml(src: string): XDocument {
  let i = 0
  const n = src.length
  const fail = (msg: string, at = i): never => {
    const [l, c] = lineCol(src, at)
    throw new XmlError(msg, at, l, c)
  }
  if (src.charCodeAt(0) === 0xfeff) i = 1
  // A bad character reference is reported like any other malformed XML, with its line and column.
  const decode = (raw: string, at: number): string => {
    try {
      return decodeEntities(raw)
    } catch (e) {
      return fail((e as Error).message, at)
    }
  }

  const readName = (): string => {
    const s = i
    if (i >= n || !NAME_START.test(src[i])) fail('Expected a name')
    i++
    while (i < n && NAME_CHAR.test(src[i])) i++
    return src.slice(s, i)
  }
  const skipWs = () => {
    while (i < n && (src[i] === ' ' || src[i] === '\t' || src[i] === '\r' || src[i] === '\n')) i++
  }

  const stack: XElement[] = []
  const prolog: XChild[] = []
  let root: XElement | null = null
  const add = (c: XChild) => {
    if (stack.length) stack[stack.length - 1].children.push(c)
    else prolog.push(c)
  }

  while (i < n) {
    const ch = src[i]
    if (ch !== '<') {
      const s = i
      const lt = src.indexOf('<', i)
      i = lt < 0 ? n : lt
      const raw = src.slice(s, i)
      if (!stack.length && raw.trim() !== '') fail('Text outside the root element', s)
      add({ type: 'text', start: s, end: i, text: decode(raw, s) })
      continue
    }
    const s = i
    if (src.startsWith('<!--', i)) {
      const e = src.indexOf('-->', i + 4)
      if (e < 0) fail('Unterminated comment')
      i = e + 3
      add({ type: 'comment', start: s, end: i, text: src.slice(s + 4, e) })
      continue
    }
    if (src.startsWith('<![CDATA[', i)) {
      const e = src.indexOf(']]>', i + 9)
      if (e < 0) fail('Unterminated CDATA section')
      if (!stack.length) fail('CDATA outside the root element')
      i = e + 3
      add({ type: 'cdata', start: s, end: i, text: src.slice(s + 9, e) })
      continue
    }
    if (src.startsWith('<?', i)) {
      const e = src.indexOf('?>', i + 2)
      if (e < 0) fail('Unterminated processing instruction')
      i = e + 2
      add({ type: 'pi', start: s, end: i, text: src.slice(s + 2, e) })
      continue
    }
    if (src.startsWith('<!', i)) {
      if (stack.length || root) fail('Unexpected declaration')
      const e = src.indexOf('>', i)
      if (e < 0) fail('Unterminated declaration')
      i = e + 1
      add({ type: 'pi', start: s, end: i, text: src.slice(s + 2, e) })
      continue
    }
    if (src[i + 1] === '/') {
      i += 2
      const name = readName()
      skipWs()
      if (src[i] !== '>') fail(`Expected '>' to close </${name}`)
      i++
      const top = stack.pop()
      if (!top) fail(`Unexpected closing tag </${name}>`, s)
      if (top!.name !== name) fail(`Mismatched closing tag </${name}>, expected </${top!.name}>`, s)
      top!.closeStart = s
      top!.end = i
      continue
    }
    // start tag
    i++
    const name = readName()
    const attrs: XAttr[] = []
    let selfClosing = false
    for (;;) {
      const before = i
      skipWs()
      if (i >= n) fail(`Unterminated start tag <${name}`)
      if (src[i] === '>') {
        i++
        break
      }
      if (src[i] === '/' && src[i + 1] === '>') {
        i += 2
        selfClosing = true
        break
      }
      if (i === before) fail(`Expected whitespace before attribute in <${name}`)
      const an = readName()
      if (attrs.some((a) => a.name === an)) fail(`Duplicate attribute ${an}`)
      skipWs()
      if (src[i] !== '=') fail(`Expected '=' after attribute ${an}`)
      i++
      skipWs()
      const q = src[i]
      if (q !== '"' && q !== "'") fail(`Expected quoted value for attribute ${an}`)
      const vs = i + 1
      const ve = src.indexOf(q, vs)
      if (ve < 0) fail(`Unterminated value for attribute ${an}`)
      const raw = src.slice(vs, ve)
      if (raw.indexOf('<') >= 0) fail(`'<' in value of attribute ${an}`, vs)
      attrs.push({ name: an, value: decode(raw, vs), valueStart: vs, valueEnd: ve })
      i = ve + 1
    }
    if (!stack.length && root) fail('More than one root element', s)
    const el: XElement = {
      type: 'element',
      name,
      attrs,
      children: [],
      start: s,
      openEnd: i,
      closeStart: i,
      end: i,
      selfClosing,
    }
    add(el)
    if (!stack.length) root = el
    if (!selfClosing) stack.push(el)
  }
  if (stack.length) fail(`Unclosed element <${stack[stack.length - 1].name}>`, n)
  if (!root) fail('No root element', n)
  return { root: root!, prolog }
}

// ---- small helpers over the tree ----

export function attr(el: XElement, name: string): string | undefined {
  const lower = name.toLowerCase()
  for (const a of el.attrs) if (a.name === name) return a.value
  for (const a of el.attrs) if (a.name.toLowerCase() === lower) return a.value
  return undefined
}

export function attrNode(el: XElement, name: string): XAttr | undefined {
  const lower = name.toLowerCase()
  return el.attrs.find((a) => a.name === name) ?? el.attrs.find((a) => a.name.toLowerCase() === lower)
}

export function elements(el: XElement): XElement[] {
  return el.children.filter((c): c is XElement => c.type === 'element')
}

export function child(el: XElement, name: string): XElement | undefined {
  const lower = name.toLowerCase()
  for (const c of el.children) if (c.type === 'element' && c.name.toLowerCase() === lower) return c
  return undefined
}

export function childrenNamed(el: XElement, name: string): XElement[] {
  const lower = name.toLowerCase()
  return elements(el).filter((c) => c.name.toLowerCase() === lower)
}

export function textOf(el: XElement): string {
  let s = ''
  for (const c of el.children) if (c.type === 'text' || c.type === 'cdata') s += c.text
  return s
}
