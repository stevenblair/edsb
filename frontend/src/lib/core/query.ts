import { bindingEquals } from './equal'
import { describeKeyWithDevice, isAxisKey, keyId, modifierSetId, type KeyNames } from './keys'
import { formatDeadzone } from './serialize'
import {
  NO_DEVICE,
  type ActionState,
  type BindingsDoc,
  type ButtonBinding,
  type Change,
  type Conflict,
  type DeviceId,
  type KeyRef,
  type Slot,
  type Usage,
} from './types'

function* eachUse(doc: BindingsDoc): Generator<[KeyRef, Usage]> {
  for (const name of doc.order) {
    const st = doc.actions[name]
    if (!st) continue
    if (st.kind === 'axis') {
      if (st.binding) yield [st.binding, { action: name, slot: 'axis', asModifier: false }]
    } else if (st.kind === 'button') {
      for (const slot of ['primary', 'secondary'] as const) {
        const b = st[slot]
        if (!b) continue
        yield [b, { action: name, slot, asModifier: false }]
        for (const m of b.modifiers) yield [m, { action: name, slot, asModifier: true }]
      }
    }
  }
}

/**
 * Every use of exactly this device+key across the doc, as trigger or modifier, in file order.
 * Index for the whole doc at once: Map<keyId, Usage[]>. Half-axis keys (Pos_/Neg_) have their
 * own ids; use usagesOf(..., { includeHalfAxes: true }) for the physical-axis view.
 */
export function usageIndex(doc: BindingsDoc): Map<string, Usage[]> {
  const idx = new Map<string, Usage[]>()
  for (const [k, u] of eachUse(doc)) {
    const id = keyId(k)
    const list = idx.get(id)
    if (list) list.push(u)
    else idx.set(id, [u])
  }
  return idx
}

export interface UsageOptions {
  /**
   * When `keyRef` is a full axis (Joy_ZAxis), also report uses of its Pos_/Neg_ half-axis keys
   * on the same device. Default false (exact key only).
   */
  includeHalfAxes?: boolean
}

/** Where an input is used. See UsageOptions for half-axis awareness. */
export function usagesOf(doc: BindingsDoc, keyRef: KeyRef, opts: UsageOptions = {}): Usage[] {
  const ids = new Set([keyId(keyRef)])
  if (opts.includeHalfAxes && isAxisKey(keyRef.key)) {
    ids.add(keyId({ device: keyRef.device, key: `Pos_${keyRef.key}` }))
    ids.add(keyId({ device: keyRef.device, key: `Neg_${keyRef.key}` }))
  }
  const out: Usage[] = []
  for (const [k, u] of eachUse(doc)) if (ids.has(keyId(k))) out.push(u)
  return out
}

/** Distinct device ids referenced (triggers and modifiers), in first-seen file order. */
export function devicesIn(doc: BindingsDoc): DeviceId[] {
  const seen = new Set<DeviceId>()
  for (const [k] of eachUse(doc)) if (k.device && k.device !== NO_DEVICE) seen.add(k.device)
  return [...seen]
}

/**
 * Two or more different actions with the same trigger (device, key and modifier set) that share
 * at least one context. One Conflict per trigger and distinct set of colliding actions; its
 * `contexts` lists every context where exactly that set collides. A binding used as another's
 * modifier is never a conflict (it is a different trigger), nor is "Joy_2" vs "Joy_1 + Joy_2".
 * Two slots of the same action on the same trigger are not a conflict. Axis bindings take part
 * with an empty modifier set. Actions for which contextsOf returns [] never conflict.
 */
export function findConflicts(doc: BindingsDoc, contextsOf: (action: string) => string[]): Conflict[] {
  const groups = new Map<string, { key: KeyRef; modifiers: KeyRef[]; actions: string[] }>()
  for (const [k, u] of eachUse(doc)) {
    if (u.asModifier) continue
    const st = doc.actions[u.action]
    const mods = st.kind === 'button' ? (st[u.slot as Slot] as ButtonBinding).modifiers : []
    const id = `${keyId(k)}|${modifierSetId(mods)}`
    let g = groups.get(id)
    if (!g) {
      const uniq = new Map(mods.map((m) => [keyId(m), { device: m.device, key: m.key }]))
      g = { key: { device: k.device, key: k.key }, modifiers: [...uniq.values()], actions: [] }
      groups.set(id, g)
    }
    if (!g.actions.includes(u.action)) g.actions.push(u.action)
  }
  const out: Conflict[] = []
  for (const g of groups.values()) {
    if (g.actions.length < 2) continue
    const byContext = new Map<string, string[]>()
    for (const a of g.actions) {
      for (const c of new Set(contextsOf(a))) {
        const l = byContext.get(c)
        if (l) l.push(a)
        else byContext.set(c, [a])
      }
    }
    const bySet = new Map<string, Conflict>()
    for (const [ctx, acts] of byContext) {
      if (acts.length < 2) continue
      const sid = acts.join('\n')
      const c = bySet.get(sid)
      if (c) c.contexts.push(ctx)
      else bySet.set(sid, { key: g.key, modifiers: g.modifiers, actions: acts, contexts: [ctx] })
    }
    out.push(...bySet.values())
  }
  return out
}

// ---- diff ----

export type KeyFormatter = (k: KeyRef) => string

/** "Joy 1 + Joy 2 (hold)" style text for a slot, "" when unbound. */
export function formatBinding(b: ButtonBinding | KeyRef | null, fmt: KeyFormatter = (k) => describeKeyWithDevice(k)): string {
  if (!b) return ''
  const mods = 'modifiers' in b ? b.modifiers : []
  const parts = [...mods.map(fmt), fmt(b)]
  const hold = 'hold' in b && b.hold ? ' (hold)' : ''
  return parts.join(' + ') + hold
}

const toggleText = (t: boolean | undefined) => (t === undefined ? '' : t ? 'Toggle' : 'Hold')
const yesNo = (b: boolean) => (b ? 'Yes' : 'No')

function bindChange(
  action: string,
  slot: Change['slot'],
  a: ButtonBinding | KeyRef | null,
  b: ButtonBinding | KeyRef | null,
  fmt: KeyFormatter,
): Change | null {
  if (bindingEquals(a, b)) return null
  const type = !a ? 'bound' : !b ? 'unbound' : 'rebound'
  return { action, slot, type, before: formatBinding(a, fmt), after: formatBinding(b, fmt) }
}

function emptyLike(st: ActionState): ActionState {
  if (st.kind === 'button') return { kind: 'button', name: st.name, primary: null, secondary: null }
  if (st.kind === 'axis') return { kind: 'axis', name: st.name, binding: null, inverted: false, deadzone: 0 }
  return { kind: 'setting', name: st.name, value: '' }
}

/**
 * Human-readable list of what changed between two docs, in `after` file order (then actions
 * only in `before`). Keys are formatted with `formatKey` (default describeKeyWithDevice).
 * An action whose kind changed is reported as fully unbound then bound.
 */
export function diffDocs(before: BindingsDoc, after: BindingsDoc, formatKey?: KeyFormatter): Change[] {
  const fmt: KeyFormatter = formatKey ?? ((k) => describeKeyWithDevice(k))
  const names = [...after.order, ...before.order.filter((n) => !(n in after.actions))]
  const out: Change[] = []
  for (const name of new Set(names)) {
    const a = before.actions[name]
    const b = after.actions[name]
    if (a === b) continue
    if (a && b && a.kind === b.kind) diffAction(name, a, b, fmt, out)
    else {
      if (a) diffAction(name, a, emptyLike(a), fmt, out)
      if (b) diffAction(name, emptyLike(b), b, fmt, out)
    }
  }
  return out
}

function diffAction(name: string, a: ActionState, bb: ActionState, fmt: KeyFormatter, out: Change[]) {
  const push = (c: Change | null) => {
    if (c) out.push(c)
  }
  {
    if (a.kind === 'button' && bb.kind === 'button') {
      push(bindChange(name, 'primary', a.primary, bb.primary, fmt))
      push(bindChange(name, 'secondary', a.secondary, bb.secondary, fmt))
      if (a.toggleOn !== bb.toggleOn) {
        out.push({ action: name, slot: 'toggle', type: 'option', before: toggleText(a.toggleOn), after: toggleText(bb.toggleOn) })
      }
    } else if (a.kind === 'axis' && bb.kind === 'axis') {
      push(bindChange(name, 'axis', a.binding, bb.binding, fmt))
      if (a.inverted !== bb.inverted) {
        out.push({ action: name, slot: 'inverted', type: 'option', before: yesNo(a.inverted), after: yesNo(bb.inverted) })
      }
      if (formatDeadzone(a.deadzone) !== formatDeadzone(bb.deadzone)) {
        out.push({
          action: name,
          slot: 'deadzone',
          type: 'option',
          before: `${+(a.deadzone * 100).toFixed(2)}%`,
          after: `${+(bb.deadzone * 100).toFixed(2)}%`,
        })
      }
    } else if (a.kind === 'setting' && bb.kind === 'setting') {
      if (a.value !== bb.value) out.push({ action: name, slot: 'value', type: 'option', before: a.value, after: bb.value })
    }
  }
}
