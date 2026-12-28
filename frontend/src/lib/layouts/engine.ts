// Applying a layout to a bindings document, and describing what that changes. Pure. A layout
// arranges one rig (`layout.rig`): only that rig's bindings are compared, replaced or reported.
import { CONTEXTS, contextsOf, isKnownAction } from '../catalog'
import type { ContextId } from '../catalog/types'
import { assignAxis, assignButton, setAxisOptions, setSetting, setToggle, triggerId, usageIndex } from '../core'
import type { ActionState, BindingsDoc, ButtonBinding, KeyRef, Slot } from '../core/types'
import { rigHasDevice, type RigId } from '../devices/rigs'
import type { Layout, LayoutAction, LayoutBinding, LayoutScope } from './types'

const ALL_CONTEXTS = CONTEXTS.map((c) => c.id)

/** Whether a device is part of the rig: the stick (either hand) and throttle, or the keyboard and mouse. */
export function onRig(rig: RigId, device: string): boolean {
  return rigHasDevice(rig, device)
}

/** The devices a layout arranges: its rig's, but for those it leaves alone (Layout.leaves). */
const arranges = (layout: Layout) => (device: string) => onRig(layout.rig, device) && !layout.leaves?.includes(device)

function bindId(b: LayoutBinding): string {
  return `${triggerId({ ...b, modifiers: b.modifiers ?? [] })}${b.hold ? '|hold' : ''}`
}

/** One side of an action as it stands in a document: its bindings on the devices `mine` takes. */
function sideOf(st: ActionState | undefined, mine: (device: string) => boolean): LayoutBinding[] {
  if (!st || st.kind === 'setting') return []
  if (st.kind === 'axis') return st.binding && mine(st.binding.device) ? [{ device: st.binding.device, key: st.binding.key }] : []
  const out: LayoutBinding[] = []
  for (const slot of ['primary', 'secondary'] as Slot[]) {
    const b = st[slot]
    if (!b || !mine(b.device)) continue
    const lb: LayoutBinding = { device: b.device, key: b.key, slot }
    if (b.modifiers.length) lb.modifiers = b.modifiers.map((m) => ({ device: m.device, key: m.key }))
    if (b.hold) lb.hold = true
    out.push(lb)
  }
  return out
}

/**
 * Capture one rig's side of a document as a layout that covers every situation: applying it
 * later puts that rig back exactly as it is in `doc`. Actions that are not on the rig are
 * captured too, with no bindings, so that their toggle / hold and axis options come back when a
 * layout that had put them on the rig is replaced by this one.
 */
export function layoutFromDoc(
  doc: BindingsDoc,
  meta: Pick<Layout, 'id' | 'name' | 'summary' | 'description'> & Partial<Pick<Layout, 'sources'>>,
  rig: RigId = 'hotas',
): Layout {
  const actions: Record<string, LayoutAction> = {}
  for (const name of doc.order) {
    const st = doc.actions[name]
    if (st.kind === 'setting') continue
    const a: LayoutAction = { binds: sideOf(st, (device) => onRig(rig, device)) }
    if (st.kind === 'axis') {
      a.inverted = st.inverted
      a.deadzone = st.deadzone
    } else if (st.kind === 'button' && st.toggleOn !== undefined) a.toggleOn = st.toggleOn
    actions[name] = a
  }
  return { sources: [], ...meta, rig, covers: [...ALL_CONTEXTS], actions }
}

/** The situations an application with this scope arranges. */
export function scopeContexts(layout: Layout, scope: LayoutScope): ContextId[] {
  if (scope === 'all') return layout.covers
  return layout.covers.includes(scope) ? [scope] : []
}

export interface Skipped {
  action: string
  /** Why the layout's binding could not be placed. */
  why: string
}

export interface ApplyResult {
  doc: BindingsDoc
  /** Bindings of the layout that were left out, so as not to push another device's binding out. */
  skipped: Skipped[]
}

/**
 * Arrange the layout's rig as `layout` has it, in the situations of `scope`.
 *
 * Every action that is live in those situations ends up with exactly the bindings on the rig the
 * layout gives it (none, if the layout leaves it out). Bindings on other devices are never touched
 * or pushed out, and an action whose side on the rig already matches is left as it is. An action
 * that is not on the rig, before or after, is not touched at all. Actions the file does not
 * contain are not added.
 */
export function applyLayout(doc: BindingsDoc, layout: Layout, scope: LayoutScope): ApplyResult {
  const live = new Set(scopeContexts(layout, scope))
  const skipped: Skipped[] = []
  if (!live.size) return { doc, skipped }
  const mine = arranges(layout)
  let next = doc
  for (const name of doc.order) {
    const st = doc.actions[name]
    if (!st || st.kind === 'setting' || !isKnownAction(name)) continue
    if (!contextsOf(name).some((c) => live.has(c))) continue
    const want = layout.actions[name]
    const wantBinds = want?.binds ?? []
    const have = sideOf(st, mine)
    // Not on the rig now, and not put there: none of this layout's business.
    if (!have.length && !wantBinds.length) continue
    const same = have.length === wantBinds.length && have.map(bindId).sort().join('\n') === wantBinds.map(bindId).sort().join('\n')

    if (st.kind === 'axis') {
      if (st.binding && !mine(st.binding.device)) {
        // An axis has one binding only, and this one belongs to another device.
        skipped.push({ action: name, why: 'it is on an axis of another device' })
        continue
      }
      if (!same) next = assignAxis(next, name, wantBinds[0] ? { device: wantBinds[0].device, key: wantBinds[0].key } : null)
      if (want && (want.inverted !== undefined || want.deadzone !== undefined)) {
        const cur = next.actions[name]
        if (cur.kind === 'axis' && ((want.inverted !== undefined && want.inverted !== cur.inverted) || (want.deadzone !== undefined && want.deadzone !== cur.deadzone)))
          next = setAxisOptions(next, name, { inverted: want.inverted, deadzone: want.deadzone })
      }
      continue
    }

    if (!same) {
      // Take the rig off the action, then put the layout's bindings into the free slots.
      for (const slot of ['primary', 'secondary'] as Slot[]) {
        const b = st[slot]
        if (b && mine(b.device)) next = assignButton(next, name, slot, null)
      }
      // A binding that remembers its slot goes back there when it can, so that putting a
      // captured layout back gives the file it was captured from.
      for (const b of [...wantBinds].sort((x, y) => Number(!x.slot) - Number(!y.slot))) {
        const cur = next.actions[name]
        if (cur.kind !== 'button') break
        const slot: Slot | null = b.slot && !cur[b.slot] ? b.slot : !cur.primary ? 'primary' : !cur.secondary ? 'secondary' : null
        if (!slot) {
          skipped.push({ action: name, why: 'both slots are taken by bindings on other devices' })
          continue
        }
        const binding: KeyRef & Partial<ButtonBinding> = { device: b.device, key: b.key, modifiers: b.modifiers ?? [] }
        if (b.hold) binding.hold = true
        next = assignButton(next, name, slot, binding)
      }
    }
    if (want?.toggleOn !== undefined) {
      const cur = next.actions[name]
      if (cur.kind === 'button' && cur.toggleOn !== undefined && cur.toggleOn !== want.toggleOn) next = setToggle(next, name, want.toggleOn)
    }
  }
  // Options the arrangement relies on, where they belong to a situation being arranged (and the
  // file has them: like actions, none are added).
  for (const [name, value] of Object.entries(layout.settings ?? {})) {
    const st = next.actions[name]
    if (!st || st.kind !== 'setting' || st.value === value) continue
    if (!contextsOf(name).some((c) => live.has(c))) continue
    next = setSetting(next, name, value)
  }
  return { doc: next, skipped }
}

/** What one physical input does before and after, for the inputs where that differs. */
export interface InputChange {
  key: KeyRef
  /** Actions that leave this input. */
  removed: string[]
  /** Actions that arrive on it. */
  added: string[]
  /** Actions that stay. */
  kept: string[]
}

/** Per-input difference between two documents, on one rig's devices only. */
export function inputChanges(before: BindingsDoc, after: BindingsDoc, rig: RigId = 'hotas'): InputChange[] {
  if (before === after) return []
  const a = usageIndex(before)
  const b = usageIndex(after)
  const out: InputChange[] = []
  for (const id of new Set([...a.keys(), ...b.keys()])) {
    const device = id.slice(0, id.indexOf(':'))
    if (!onRig(rig, device)) continue
    const was = new Set((a.get(id) ?? []).filter((u) => !u.asModifier).map((u) => u.action))
    const is = new Set((b.get(id) ?? []).filter((u) => !u.asModifier).map((u) => u.action))
    const removed = [...was].filter((x) => !is.has(x))
    const added = [...is].filter((x) => !was.has(x))
    if (!removed.length && !added.length) continue
    out.push({ key: { device, key: id.slice(id.indexOf(':') + 1) }, removed, added, kept: [...is].filter((x) => was.has(x)) })
  }
  return out
}
