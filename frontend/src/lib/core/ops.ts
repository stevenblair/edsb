// Immutable edit operations. Every op returns a new BindingsDoc that shares untouched action
// objects with the input; inputs are never mutated. An op that changes nothing returns `doc`.
import { actionEquals } from './equal'
import { baseAxisOf, isAxisKey, isHalfAxisKey, isNoDevice, keyId, keyRefEquals, sameTrigger } from './keys'
import type {
  ActionState,
  AxisActionState,
  BindingsDoc,
  ButtonActionState,
  ButtonBinding,
  KeyRef,
  SettingState,
  Slot,
} from './types'

/**
 * A copy of the action map with no prototype, as parseTree makes it: element names come from the
 * file, and "__proto__" or "constructor" must stay ordinary entries.
 */
function copyActions(actions: Record<string, ActionState>): Record<string, ActionState> {
  return Object.assign(Object.create(null) as Record<string, ActionState>, actions)
}

function put(doc: BindingsDoc, st: ActionState): BindingsDoc {
  const prev = doc.actions[st.name]
  if (prev && actionEquals(prev, st)) return doc
  return {
    ...doc,
    order: prev ? doc.order : [...doc.order, st.name],
    actions: Object.assign(copyActions(doc.actions), { [st.name]: st }),
  }
}

function kindError(action: string, have: string, want: string): Error {
  return new Error(`Action "${action}" is a ${have} action, not a ${want} action`)
}

/** Existing button state, or a fresh unbound one if the action is not in the file yet. */
function buttonOf(doc: BindingsDoc, action: string): ButtonActionState {
  const st = doc.actions[action]
  if (!st) return { kind: 'button', name: action, primary: null, secondary: null }
  if (st.kind !== 'button') throw kindError(action, st.kind, 'button')
  return st
}

function axisOf(doc: BindingsDoc, action: string): AxisActionState {
  const st = doc.actions[action]
  if (!st) return { kind: 'axis', name: action, binding: null, inverted: false, deadzone: 0 }
  if (st.kind !== 'axis') throw kindError(action, st.kind, 'axis')
  return st
}

function cleanKeyRef(k: KeyRef): KeyRef {
  return { device: k.device, key: k.key }
}

function cleanBinding(b: KeyRef & Partial<ButtonBinding>): ButtonBinding {
  const out: ButtonBinding = {
    device: b.device,
    key: b.key,
    modifiers: (b.modifiers ?? []).map(cleanKeyRef),
  }
  if (b.hold !== undefined) out.hold = b.hold
  return out
}

function checkButtonKey(action: string, b: KeyRef & { modifiers?: KeyRef[] }) {
  if (!b.device || !b.key) throw new Error(`Binding for "${action}" needs both a device and a key`)
  if (isAxisKey(b.key)) {
    throw new Error(
      `Cannot bind axis ${b.key} to button action "${action}"; use a half-axis key (Pos_${b.key} / Neg_${b.key})`,
    )
  }
  for (const m of b.modifiers ?? []) {
    if (isAxisKey(m.key)) throw new Error(`Modifier ${m.key} on "${action}" is a full axis; modifiers must be buttons`)
    if (keyRefEquals(m, b)) throw new Error(`"${action}": ${b.key} cannot be its own modifier`)
  }
}

function checkAxisKey(action: string, k: KeyRef) {
  if (!k.device || !k.key) throw new Error(`Binding for "${action}" needs both a device and a key`)
  if (!isAxisKey(k.key)) {
    const hint = isHalfAxisKey(k.key) ? ` (use the full axis ${baseAxisOf(k.key)})` : ''
    throw new Error(`Cannot bind ${k.key} to axis action "${action}": it is not an axis${hint}`)
  }
}

/** Set (or clear with null) one slot of a button action. Creates the action if absent. */
export function assignButton(
  doc: BindingsDoc,
  action: string,
  slot: Slot,
  binding: (KeyRef & Partial<ButtonBinding>) | null,
): BindingsDoc {
  const st = buttonOf(doc, action)
  let b: ButtonBinding | null = null
  if (binding && !isNoDevice(binding)) {
    checkButtonKey(action, binding)
    b = cleanBinding(binding)
  }
  return put(doc, { ...st, [slot]: b })
}

/**
 * Every binding of every action cleared (on every device), options and settings kept: a clean
 * file to start a new set of controls from.
 */
export function clearAllBindings(doc: BindingsDoc): BindingsDoc {
  let next = doc
  for (const name of doc.order) {
    const st = next.actions[name]
    if (st?.kind === 'axis' && st.binding) next = assignAxis(next, name, null)
    else if (st?.kind === 'button') {
      if (st.primary) next = assignButton(next, name, 'primary', null)
      if (st.secondary) next = assignButton(next, name, 'secondary', null)
    }
  }
  return next
}

/** Set (or clear with null) the <Binding> of an axis action. Creates the action if absent. */
export function assignAxis(doc: BindingsDoc, action: string, keyRef: KeyRef | null): BindingsDoc {
  const st = axisOf(doc, action)
  let k: KeyRef | null = null
  if (keyRef && !isNoDevice(keyRef)) {
    checkAxisKey(action, keyRef)
    k = cleanKeyRef(keyRef)
  }
  return put(doc, { ...st, binding: k })
}

export function setAxisOptions(
  doc: BindingsDoc,
  action: string,
  opts: { inverted?: boolean; deadzone?: number },
): BindingsDoc {
  const st = axisOf(doc, action)
  const next: AxisActionState = { ...st }
  if (opts.inverted !== undefined) next.inverted = opts.inverted
  if (opts.deadzone !== undefined) {
    if (!Number.isFinite(opts.deadzone) || opts.deadzone < 0 || opts.deadzone > 1) {
      throw new Error(`Deadzone for "${action}" must be between 0 and 1`)
    }
    next.deadzone = opts.deadzone
  }
  return put(doc, next)
}

/** true = toggle, false = hold. Adds a <ToggleOn> element if the action did not have one. */
export function setToggle(doc: BindingsDoc, action: string, on: boolean): BindingsDoc {
  return put(doc, { ...buttonOf(doc, action), toggleOn: on })
}

export function setSetting(doc: BindingsDoc, action: string, value: string): BindingsDoc {
  const st = doc.actions[action]
  if (st && st.kind !== 'setting') throw kindError(action, st.kind, 'setting')
  const base: SettingState = st ?? { kind: 'setting', name: action, value: '' }
  return put(doc, { ...base, value })
}

/** Swap primary and secondary of a button action. */
export function swapSlots(doc: BindingsDoc, action: string): BindingsDoc {
  const st = doc.actions[action]
  if (!st) throw new Error(`Unknown action "${action}"`)
  if (st.kind !== 'button') throw kindError(action, st.kind, 'button')
  return put(doc, { ...st, primary: st.secondary, secondary: st.primary })
}

export interface ClearInputOptions {
  /**
   * What to do with slots where the input is only a held modifier:
   * - 'unbind-slot' (default): unbind the whole slot. The combination needs that input, so
   *   dropping just the modifier would silently turn e.g. "Joy_1 + Joy_2" into plain "Joy_2"
   *   and create new conflicts.
   * - 'drop-modifier': remove only the modifier, keep the trigger.
   * - 'keep': leave modifier uses alone.
   */
  modifiers?: 'unbind-slot' | 'drop-modifier' | 'keep'
  /** For a full axis key, also clear Pos_/Neg_ half-axis uses of it (default true). */
  includeHalfAxes?: boolean
}

/** Unbind an input everywhere it is used. See ClearInputOptions for the modifier behaviour. */
export function clearInput(doc: BindingsDoc, keyRef: KeyRef, opts: ClearInputOptions = {}): BindingsDoc {
  const modMode = opts.modifiers ?? 'unbind-slot'
  const ids = new Set([keyId(keyRef)])
  if ((opts.includeHalfAxes ?? true) && isAxisKey(keyRef.key)) {
    ids.add(keyId({ device: keyRef.device, key: `Pos_${keyRef.key}` }))
    ids.add(keyId({ device: keyRef.device, key: `Neg_${keyRef.key}` }))
  }
  const hit = (k: KeyRef | null) => !!k && ids.has(keyId(k))

  const fixSlot = (b: ButtonBinding | null): ButtonBinding | null => {
    if (!b) return b
    if (hit(b)) return null
    if (modMode === 'keep' || !b.modifiers.some(hit)) return b
    if (modMode === 'unbind-slot') return null
    return { ...b, modifiers: b.modifiers.filter((m) => !hit(m)) }
  }

  let actions: Record<string, ActionState> | null = null
  for (const name of Object.keys(doc.actions)) {
    const st = doc.actions[name]
    let next: ActionState = st
    if (st.kind === 'axis' && hit(st.binding)) next = { ...st, binding: null }
    else if (st.kind === 'button') {
      const p = fixSlot(st.primary)
      const s = fixSlot(st.secondary)
      if (p !== st.primary || s !== st.secondary) next = { ...st, primary: p, secondary: s }
    }
    if (next !== st) {
      actions ??= copyActions(doc.actions)
      actions[name] = next
    }
  }
  return actions ? { ...doc, actions } : doc
}

/**
 * Move every use of one button key to another (as the trigger or as a held modifier): what a
 * Steam Controller grip does goes with it when the key Steam sends for it changes. Uses the new key
 * already had stay as they are.
 */
export function moveKey(doc: BindingsDoc, from: KeyRef, to: KeyRef): BindingsDoc {
  if (keyRefEquals(from, to)) return doc
  const id = keyId(from)
  const swap = <T extends KeyRef>(k: T): T => (keyId(k) === id ? { ...k, device: to.device, key: to.key } : k)
  const fix = (b: ButtonBinding | null): ButtonBinding | null =>
    b && (keyId(b) === id || b.modifiers.some((m) => keyId(m) === id)) ? { ...swap(b), modifiers: b.modifiers.map(swap) } : b
  let actions: Record<string, ActionState> | null = null
  for (const name of Object.keys(doc.actions)) {
    const st = doc.actions[name]
    if (st.kind !== 'button') continue
    const p = fix(st.primary)
    const s = fix(st.secondary)
    if (p === st.primary && s === st.secondary) continue
    actions ??= copyActions(doc.actions)
    actions[name] = { ...st, primary: p, secondary: s }
  }
  return actions ? { ...doc, actions } : doc
}

export interface BindInputOptions {
  /** Force a slot instead of choosing one. */
  slot?: Slot
}

export interface BindInputResult {
  doc: BindingsDoc
  /** Where the binding ended up ('axis' for axis actions). */
  slot: Slot | 'axis'
  /** What was in that slot before, if anything was replaced. */
  displaced: ButtonBinding | KeyRef | null
}

/**
 * The friendly bind used by the UI.
 * Button actions: if the same trigger is already bound, nothing changes. Otherwise the first free
 * slot (primary, then secondary); when both are full, the slot already on the same device is
 * replaced (primary first), else the secondary. Axis actions: replaces the <Binding>.
 * Throws on kind mismatch (full axis key on a button action, non-axis key on an axis action,
 * or a setting).
 */
export function bindInput(
  doc: BindingsDoc,
  action: string,
  binding: KeyRef & Partial<ButtonBinding>,
  opts: BindInputOptions = {},
): BindInputResult {
  const st = doc.actions[action]
  if (st?.kind === 'setting') throw kindError(action, 'setting', 'button or axis')
  if (st?.kind === 'axis' || (!st && isAxisKey(binding.key))) {
    const prev = st?.kind === 'axis' ? st.binding : null
    return { doc: assignAxis(doc, action, binding), slot: 'axis', displaced: prev }
  }
  const b = buttonOf(doc, action)
  checkButtonKey(action, binding)
  const want = cleanBinding(binding)
  let slot: Slot
  if (opts.slot) slot = opts.slot
  else if (sameTrigger(b.primary, want)) slot = 'primary'
  else if (sameTrigger(b.secondary, want)) slot = 'secondary'
  else if (!b.primary) slot = 'primary'
  else if (!b.secondary) slot = 'secondary'
  else if (b.primary.device === want.device) slot = 'primary'
  else slot = 'secondary'
  const prev = b[slot]
  const displaced = prev && !sameTrigger(prev, want) ? prev : null
  // Re-binding the same trigger keeps the existing slot as-is unless a hold flag was given.
  if (prev && !displaced && want.hold === undefined) return { doc, slot, displaced: null }
  return { doc: assignButton(doc, action, slot, want), slot, displaced }
}
