// Minimal-diff writer. Unchanged actions are copied byte-for-byte from the original text; only the
// elements of changed actions are re-rendered, in the game's own style.
import { actionEquals } from './equal'
import { AXIS_CHILDREN, BUTTON_CHILDREN, SLOT_CHILDREN, parseTree } from './parse'
import {
  NO_DEVICE,
  type ActionState,
  type BindingsDoc,
  type ButtonBinding,
  type KeyRef,
} from './types'
import { attr, attrNode, escapeAttr, escapeText, type XElement } from './xml'

interface Ctx {
  src: string
  eol: string
}

interface Edit {
  start: number
  end: number
  text: string
}

/** Format a deadzone the way the game does: 8 decimals. */
export function formatDeadzone(n: number): string {
  return (Number.isFinite(n) ? n : 0).toFixed(8)
}

const keyAttrs = (k: KeyRef | null) =>
  k ? `Device="${escapeAttr(k.device)}" Key="${escapeAttr(k.key)}"` : `Device="${NO_DEVICE}" Key=""`

/**
 * Attributes of the original element that state does not model (the game writes none, but a file
 * edited elsewhere may carry some): written back as they were, after the ones rendered from state.
 */
function extraAttrs(orig: XElement | undefined, modelled: readonly string[]): string {
  if (!orig) return ''
  return orig.attrs
    .filter((a) => !modelled.includes(a.name))
    .map((a) => ` ${a.name}="${escapeAttr(a.value)}"`)
    .join('')
}
const KEY_ATTRS = ['Device', 'Key'] as const

/**
 * The same for an element that names a key. `DeviceIndex` says which of several devices with one id
 * the key is on (the game writes it for a stick split into virtual controllers), so it goes when the
 * key is another one: kept, it would send the new key to the wrong device.
 */
function keyExtraAttrs(orig: XElement | undefined, k: KeyRef | null): string {
  const same = !!k && !!orig && attr(orig, 'Device') === k.device && attr(orig, 'Key') === k.key
  return extraAttrs(orig, same ? KEY_ATTRS : [...KEY_ATTRS, 'DeviceIndex'])
}

/** Indentation of the line an offset sits on, if only whitespace precedes it; else the fallback. */
function indentAt(src: string, offset: number, fallback: string): string {
  let s = offset
  while (s > 0 && src[s - 1] !== '\n') s--
  const lead = src.slice(s, offset)
  return /^[ \t]*$/.test(lead) ? lead : fallback
}

/**
 * Render a container element, keeping unknown children (and comments) of the original element in
 * place and rendering the known ones from state in `known` order.
 */
function renderContainer(
  name: string,
  known: readonly string[],
  renderKnown: (tag: string, orig: XElement | undefined, childIndent: string) => string | null,
  orig: XElement | undefined,
  indent: string,
  ctx: Ctx,
  // A slot's Device and Key are put on by renderSlot; anything else the element had is kept.
  attrs = extraAttrs(orig, KEY_ATTRS),
): string {
  const childIndent = indent + '\t'
  const parts: string[] = []
  const emitted = new Set<string>()
  const knownLower = known.map((k) => k.toLowerCase())
  const emit = (tag: string, el: XElement | undefined) => {
    emitted.add(tag)
    const r = renderKnown(tag, el, childIndent)
    if (r !== null) parts.push(r)
  }
  const emitUpTo = (idx: number) => {
    for (let j = 0; j < idx; j++) if (!emitted.has(known[j])) emit(known[j], undefined)
  }
  if (orig) {
    for (const c of orig.children) {
      if (c.type === 'text') continue
      if (c.type === 'element') {
        const idx = knownLower.indexOf(c.name.toLowerCase())
        if (idx >= 0) {
          const tag = known[idx]
          if (emitted.has(tag)) continue // duplicate known child: dropped, state has one value
          emitUpTo(idx)
          emit(tag, c)
          continue
        }
      }
      parts.push(ctx.src.slice(c.start, c.end))
    }
  }
  emitUpTo(known.length)
  const open = name + attrs
  if (!parts.length) return `<${open} />`
  return `<${open}>${parts.map((p) => ctx.eol + childIndent + p).join('')}${ctx.eol}${indent}</${name}>`
}

function renderSlot(tag: string, b: ButtonBinding | null, orig: XElement | undefined, indent: string, ctx: Ctx): string {
  if (!b) return `<${tag} ${keyAttrs(null)}${keyExtraAttrs(orig, null)} />`
  const head = `${tag} ${keyAttrs(b)}`
  const hasExtra = b.modifiers.length > 0 || b.hold !== undefined || (orig?.children.some((c) => c.type !== 'text') ?? false)
  if (!hasExtra) return `<${head}${keyExtraAttrs(orig, b)} />`
  let mi = 0
  const body = renderContainer(
    tag,
    SLOT_CHILDREN,
    (t) => {
      if (t === 'Hold') return b.hold === undefined ? null : `<Hold Value="${b.hold ? 1 : 0}" />`
      // Modifier: render all modifiers at the first Modifier position
      if (mi++ > 0) return null
      return b.modifiers.length ? b.modifiers.map((m) => `<Modifier ${keyAttrs(m)} />`).join(ctx.eol + indent + '\t') : null
    },
    orig,
    indent,
    ctx,
    keyExtraAttrs(orig, b),
  )
  // renderContainer opened with <tag>; put the attributes back on the start tag.
  return body.replace(new RegExp(`^<${tag}(?=[ />])`), `<${head}`)
}

function renderAction(st: ActionState, orig: XElement | undefined, indent: string, ctx: Ctx): string {
  const name = st.name
  if (st.kind === 'setting') {
    const useText = orig ? attr(orig, 'Value') === undefined : name === 'KeyboardLayout'
    return useText
      ? `<${name}${extraAttrs(orig, [])}>${escapeText(st.value)}</${name}>`
      : `<${name} Value="${escapeAttr(st.value)}"${extraAttrs(orig, ['Value'])} />`
  }
  if (st.kind === 'axis') {
    return renderContainer(
      name,
      AXIS_CHILDREN,
      (t, el) => {
        if (t === 'Binding') return `<Binding ${keyAttrs(st.binding)}${keyExtraAttrs(el, st.binding)} />`
        if (t === 'Inverted') return `<Inverted Value="${st.inverted ? 1 : 0}" />`
        return `<Deadzone Value="${formatDeadzone(st.deadzone)}" />`
      },
      orig,
      indent,
      ctx,
    )
  }
  return renderContainer(
    name,
    BUTTON_CHILDREN,
    (t, el, ci) => {
      if (t === 'ToggleOn') return st.toggleOn === undefined ? null : `<ToggleOn Value="${st.toggleOn ? 1 : 0}" />`
      const b = t === 'Primary' ? st.primary : st.secondary
      return renderSlot(t, b, el, ci, ctx)
    },
    orig,
    indent,
    ctx,
  )
}

function rootAttrs(doc: BindingsDoc): [string, string][] {
  const out: [string, string][] = [['PresetName', doc.presetName]]
  if (doc.majorVersion !== '') out.push(['MajorVersion', doc.majorVersion])
  if (doc.minorVersion !== '') out.push(['MinorVersion', doc.minorVersion])
  return out
}

/**
 * Write `doc` back over `originalXml` with the smallest possible change.
 *
 * - Actions whose state equals the original are byte-identical (whitespace, attribute order,
 *   line endings, comments, BOM and the XML declaration are all kept).
 * - Changed actions are re-rendered in the game's style at their original position; unknown
 *   children are kept verbatim. If a name occurs more than once in the original, every
 *   occurrence is rewritten so the game sees the new state whichever copy it reads.
 * - Actions new to the doc are inserted after the nearest preceding action in `doc.order`.
 * - Actions present in the original but missing from `doc.actions` are left untouched (the
 *   engine never deletes elements).
 * - Root PresetName/MajorVersion/MinorVersion are patched in place only if they changed.
 */
export function serializeBinds(doc: BindingsDoc, originalXml: string): string {
  const { xml, doc: orig, nodes } = parseTree(originalXml)
  const ctx: Ctx = { src: originalXml, eol: originalXml.includes('\r\n') ? '\r\n' : '\n' }
  const root = xml.root
  const edits: Edit[] = []

  // Root attributes
  const missing: string[] = []
  for (const [name, value] of rootAttrs(doc)) {
    const a = attrNode(root, name)
    if (a) {
      if (a.value !== value) edits.push({ start: a.valueStart, end: a.valueEnd, text: escapeAttr(value) })
    } else if (value !== '') missing.push(` ${name}="${escapeAttr(value)}"`)
  }
  if (missing.length) {
    let at = root.openEnd - 1 // the '>'
    if (root.selfClosing) at--
    while (at > 0 && /\s/.test(originalXml[at - 1])) at--
    edits.push({ start: at, end: at, text: missing.join('') })
  }

  const childIndentFallback = '\t'
  const firstEl = root.children.find((c) => c.type === 'element')
  const defaultIndent = firstEl ? indentAt(originalXml, firstEl.start, childIndentFallback) : childIndentFallback
  let anchor = root.selfClosing ? -1 : root.openEnd
  let anchorIndent = defaultIndent
  let pending = ''
  const flush = () => {
    if (!pending) return
    if (anchor < 0) throw new Error('Cannot add actions to a self-closing <Root />; use renderBinds')
    edits.push({ start: anchor, end: anchor, text: pending })
    pending = ''
  }

  for (const name of doc.order) {
    const st = doc.actions[name]
    if (!st) continue
    const els = nodes.get(name)
    if (els) {
      flush()
      if (!actionEquals(st, orig.actions[name])) {
        for (const el of els) {
          const ind = indentAt(originalXml, el.start, defaultIndent)
          edits.push({ start: el.start, end: el.end, text: renderAction(st, el, ind, ctx) })
        }
      }
      anchor = els[0].end
      anchorIndent = indentAt(originalXml, els[0].start, defaultIndent)
    } else {
      pending += ctx.eol + anchorIndent + renderAction(st, undefined, anchorIndent, ctx)
    }
  }
  flush()

  if (!edits.length) return originalXml
  edits.sort((a, b) => a.start - b.start)
  let out = ''
  let pos = 0
  for (const e of edits) {
    out += originalXml.slice(pos, e.start) + e.text
    pos = e.end
  }
  return out + originalXml.slice(pos)
}

/** Write a complete .binds file from scratch in the game's style (CRLF, tabs). */
export function renderBinds(doc: BindingsDoc, opts: { eol?: string } = {}): string {
  const ctx: Ctx = { src: '', eol: opts.eol ?? '\r\n' }
  const attrs = rootAttrs(doc).map(([k, v]) => ` ${k}="${escapeAttr(v)}"`).join('')
  let out = `<?xml version="1.0" encoding="UTF-8" ?>${ctx.eol}<Root${attrs}>${ctx.eol}`
  for (const name of doc.order) {
    const st = doc.actions[name]
    if (st) out += '\t' + renderAction(st, undefined, '\t', ctx) + ctx.eol
  }
  return out + '</Root>' + ctx.eol
}
