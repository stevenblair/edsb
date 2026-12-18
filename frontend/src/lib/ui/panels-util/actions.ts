// Per-action facts for the actions browser, computed once per document change.
import type { ActionState, BindingsDoc, ButtonBinding, KeyRef } from '../../core/types'
import { actionEquals } from '../../core'

export type ActionFilter = 'hotas' | 'offhotas' | 'unbound' | 'axes' | 'changed' | 'conflicts'

export interface ActionFacts {
  state: ActionState | undefined
  /** At least one slot is bound to a supported device. */
  onHotas: boolean
  /** An analogue action (takes an axis). */
  axis: boolean
  /** No slot is bound at all (settings are never "unbound"). */
  unbound: boolean
  /** Differs from the loaded file. */
  changed: boolean
  /** Part of a HOTAS conflict. */
  conflict: boolean
}

/** Every trigger key an action is bound to (not counting held modifiers). */
export function boundKeys(st: ActionState | undefined): KeyRef[] {
  if (!st) return []
  if (st.kind === 'button') return [st.primary, st.secondary].filter((b): b is ButtonBinding => !!b)
  if (st.kind === 'axis') return st.binding ? [st.binding] : []
  return []
}

export function factsFor(
  name: string,
  doc: BindingsDoc | null,
  base: BindingsDoc | null,
  isSupported: (device: string) => boolean,
  conflicted: ReadonlySet<string>,
  kind?: ActionState['kind'],
): ActionFacts {
  const state = doc?.actions[name]
  const keys = boundKeys(state)
  return {
    state,
    onHotas: keys.some((k) => isSupported(k.device)),
    axis: (state?.kind ?? kind) === 'axis',
    unbound: state?.kind !== 'setting' && keys.length === 0,
    changed: !!doc && !!base && doc !== base && !actionEquals(base.actions[name], state),
    conflict: conflicted.has(name),
  }
}

export const ACTION_FILTERS: readonly ActionFilter[] = ['hotas', 'offhotas', 'unbound', 'axes', 'changed', 'conflicts']

/**
 * What each filter chip shows: how many of `names` would be listed with that filter added to the
 * ones already on (filters combine with AND, so "Not on HOTAS" leaves no conflicts). For a filter
 * that is on, that is what the list shows. `clashes` counts conflicts as the app does elsewhere:
 * clashes (one input, several actions) that still have an action in the filtered list.
 */
export function filterCounts(
  names: Iterable<string>,
  facts: ReadonlyMap<string, ActionFacts>,
  active: ReadonlySet<ActionFilter>,
  clashes: readonly { actions: readonly string[] }[] = [],
): Record<ActionFilter, number> & { clashes: number } {
  const out = { hotas: 0, offhotas: 0, unbound: 0, axes: 0, changed: 0, conflicts: 0, clashes: 0 }
  const listed = new Set<string>()
  for (const name of names) {
    const f = facts.get(name)
    if (!f) continue
    for (const k of ACTION_FILTERS) if (passes(f, new Set([...active, k]))) out[k]++
    if (passes(f, new Set([...active, 'conflicts']))) listed.add(name)
  }
  out.clashes = clashes.filter((c) => c.actions.some((a) => listed.has(a))).length
  return out
}

/** An action passes when it matches every active filter. */
export function passes(f: ActionFacts, filters: ReadonlySet<ActionFilter>): boolean {
  for (const k of filters) {
    if (k === 'hotas' && !f.onHotas) return false
    if (k === 'offhotas' && f.onHotas) return false
    if (k === 'axes' && !f.axis) return false
    if (k === 'unbound' && !f.unbound) return false
    if (k === 'changed' && !f.changed) return false
    if (k === 'conflicts' && !f.conflict) return false
  }
  return true
}
