import {
  NO_DEVICE,
  type ActionState,
  type BindingsDoc,
  type ButtonBinding,
  type KeyRef,
} from './types'
import { attr, child, childrenNamed, elements, parseXml, textOf, type XDocument, type XElement } from './xml'

/** Element names inside an action that the engine understands; everything else is preserved verbatim. */
export const BUTTON_CHILDREN = ['Primary', 'Secondary', 'ToggleOn'] as const
export const AXIS_CHILDREN = ['Binding', 'Inverted', 'Deadzone'] as const
export const SLOT_CHILDREN = ['Modifier', 'Hold'] as const

export interface ParsedTree {
  xml: XDocument
  doc: BindingsDoc
  /** Every element per action name, in file order (a few names appear twice in real files). */
  nodes: Map<string, XElement[]>
}

function keyRefOf(el: XElement): KeyRef | null {
  const device = attr(el, 'Device') ?? ''
  const key = attr(el, 'Key') ?? ''
  if (device === NO_DEVICE || device === '') return null
  return { device, key }
}

function parseSlot(el: XElement | undefined): ButtonBinding | null {
  if (!el) return null
  const k = keyRefOf(el)
  if (!k) return null
  const modifiers: KeyRef[] = []
  for (const m of childrenNamed(el, 'Modifier')) {
    const mk = keyRefOf(m)
    if (mk) modifiers.push(mk)
  }
  const b: ButtonBinding = { device: k.device, key: k.key, modifiers }
  const hold = child(el, 'Hold')
  if (hold) b.hold = attr(hold, 'Value') === '1'
  return b
}

/** Classify and read one direct child of <Root>. */
export function parseAction(el: XElement): ActionState {
  const name = el.name
  const binding = child(el, 'Binding')
  if (binding) {
    const inv = child(el, 'Inverted')
    const dz = child(el, 'Deadzone')
    const dzNum = dz ? parseFloat(attr(dz, 'Value') ?? '') : 0
    return {
      kind: 'axis',
      name,
      binding: keyRefOf(binding),
      inverted: inv ? attr(inv, 'Value') === '1' : false,
      deadzone: Number.isFinite(dzNum) ? dzNum : 0,
    }
  }
  const primary = child(el, 'Primary')
  const secondary = child(el, 'Secondary')
  if (primary || secondary) {
    const st: ActionState = {
      kind: 'button',
      name,
      primary: parseSlot(primary),
      secondary: parseSlot(secondary),
    }
    const t = child(el, 'ToggleOn')
    // <ToggleOn /> without a Value (seen in Frontier's KeyboardMouseOnly preset) reads as false.
    if (t) st.toggleOn = attr(t, 'Value') === '1'
    return st
  }
  const v = attr(el, 'Value')
  return { kind: 'setting', name, value: v ?? textOf(el).trim() }
}

export function parseTree(xmlText: string): ParsedTree {
  const xml = parseXml(xmlText)
  const root = xml.root
  if (root.name !== 'Root') throw new Error(`Not a .binds file: root element is <${root.name}>, expected <Root>`)
  const order: string[] = []
  // No prototype: element names come from the file, and one named __proto__ (or constructor)
  // must be an ordinary entry, not a change to the object's prototype.
  const actions: Record<string, ActionState> = Object.create(null)
  const nodes = new Map<string, XElement[]>()
  for (const el of elements(root)) {
    const list = nodes.get(el.name)
    if (list) {
      // Duplicate element (e.g. MouseGUI appears twice in real files): first one wins for state.
      list.push(el)
      continue
    }
    nodes.set(el.name, [el])
    order.push(el.name)
    actions[el.name] = parseAction(el)
  }
  return {
    xml,
    nodes,
    doc: {
      presetName: attr(root, 'PresetName') ?? '',
      majorVersion: attr(root, 'MajorVersion') ?? '',
      minorVersion: attr(root, 'MinorVersion') ?? '',
      order,
      actions,
    },
  }
}

/**
 * Parse a .binds file. Throws an Error (XmlError for malformed XML) when it cannot be read.
 * Unknown elements are tolerated: they are classified by the rules above and anything the
 * engine does not model survives serializeBinds untouched.
 */
export function parseBinds(xml: string): BindingsDoc {
  return parseTree(xml).doc
}
