// Pure helpers about an action's current bindings, for the picker and the overview.
import { isAxisKey, isNoDevice, sameTrigger } from '../../core'
import type { ActionState, BindingsDoc, KeyRef, Slot } from '../../core/types'

export type KeyFormat = (k: KeyRef) => string

/** Where an action is bound now, as display strings in slot order. Empty when unbound. */
export function boundWhere(state: ActionState | undefined, fmt: KeyFormat): string[] {
  if (!state) return []
  if (state.kind === 'axis') return state.binding && !isNoDevice(state.binding) ? [fmt(state.binding)] : []
  if (state.kind === 'button') {
    const out: string[] = []
    for (const b of [state.primary, state.secondary]) if (b && !isNoDevice(b)) out.push(fmt(b))
    return out
  }
  return []
}

export function isUnbound(state: ActionState | undefined): boolean {
  if (!state) return true
  if (state.kind === 'axis') return !state.binding || isNoDevice(state.binding)
  if (state.kind === 'button') return (!state.primary || isNoDevice(state.primary)) && (!state.secondary || isNoDevice(state.secondary))
  return true
}

export interface BindPreview {
  /** Already bound to exactly this input: picking it changes nothing. */
  already: boolean
  /** The binding that picking this would replace, if any. */
  replaces: KeyRef | null
  slot: Slot | 'axis'
}

/**
 * What `bindInput` will do when binding `want` to `action`. Mirrors its slot choice: same trigger
 * keeps its slot, else the first free slot, else the slot on the same device, else secondary.
 */
export function previewBind(doc: BindingsDoc, action: string, want: KeyRef & { modifiers?: KeyRef[] }): BindPreview {
  const st = doc.actions[action]
  if (st?.kind === 'axis' || (!st && isAxisKey(want.key))) {
    const prev = st?.kind === 'axis' && st.binding && !isNoDevice(st.binding) ? st.binding : null
    const already = !!prev && prev.device === want.device && prev.key === want.key
    return { already, replaces: already ? null : prev, slot: 'axis' }
  }
  const p = st?.kind === 'button' && st.primary && !isNoDevice(st.primary) ? st.primary : null
  const s = st?.kind === 'button' && st.secondary && !isNoDevice(st.secondary) ? st.secondary : null
  const w = { ...want, modifiers: want.modifiers ?? [] }
  if (p && sameTrigger(p, w)) return { already: true, replaces: null, slot: 'primary' }
  if (s && sameTrigger(s, w)) return { already: true, replaces: null, slot: 'secondary' }
  if (!p) return { already: false, replaces: null, slot: 'primary' }
  if (!s) return { already: false, replaces: null, slot: 'secondary' }
  if (p.device === want.device) return { already: false, replaces: p, slot: 'primary' }
  return { already: false, replaces: s, slot: 'secondary' }
}

/** Percent text for a 0..1 deadzone. */
export function pct(v: number): string {
  return `${Math.round(v * 100)}%`
}
