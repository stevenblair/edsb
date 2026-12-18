// Pure helpers about physical controls: grouping, filtering, and which inputs fit an action.
import { halfAxisKeys, isAxisKey } from '../../core'
import type { ActionKind } from '../../core/types'
import type { ControlInput, ControlKind, DeviceControl, DeviceDef } from '../../devices/types'

/** Small text glyph per control kind, for dense lists. */
export const KIND_GLYPH: Record<ControlKind, string> = {
  trigger: '⊐',
  button: '●',
  hat: '✛',
  ministick: '◎',
  axis: '↕',
  encoder: '↻',
  switch: '⇅',
  lever: '▮',
}

export const KIND_NAME: Record<ControlKind, string> = {
  trigger: 'Trigger',
  button: 'Button',
  hat: 'Hat',
  ministick: 'Ministick',
  axis: 'Axis',
  encoder: 'Encoder',
  switch: 'Switch',
  lever: 'Lever',
}

/** "right handle" -> "Right handle". */
export function partTitle(part: string): string {
  return part ? part[0].toUpperCase() + part.slice(1) : 'Other'
}

/**
 * Names for one line of text: "SRV", "Panels and SRV", "Panels, Galaxy map and SRV", and past
 * `max` the rest counted: "Panels, Galaxy map and 3 more". Duplicates dropped, order kept.
 */
export function namesLine(names: readonly string[], max = 3): string {
  const u = [...new Set(names)]
  if (u.length <= 1) return u[0] ?? ''
  if (u.length <= max) return `${u.slice(0, -1).join(', ')} and ${u[u.length - 1]}`
  return `${u.slice(0, Math.max(1, max - 1)).join(', ')} and ${u.length - Math.max(1, max - 1)} more`
}

export interface PartGroup {
  part: string
  controls: DeviceControl[]
}

/** A device's controls grouped by part, parts in first-seen order. */
export function groupByPart(device: DeviceDef): PartGroup[] {
  const map = new Map<string, DeviceControl[]>()
  for (const c of device.controls) {
    let list = map.get(c.part)
    if (!list) map.set(c.part, (list = []))
    list.push(c)
  }
  return [...map].map(([part, controls]) => ({ part, controls }))
}

/** Every word of `query` appears in the control's name, part, input labels or `extra` text. */
export function matchesControl(control: DeviceControl, query: string, extra = ''): boolean {
  const q = query.trim().toLowerCase()
  if (!q) return true
  const hay = [control.name, control.part, KIND_NAME[control.kind], ...control.inputs.map((i) => i.label), extra]
    .join(' ')
    .toLowerCase()
  return q.split(/\s+/).every((w) => hay.includes(w))
}

/** One input (or one half of an analogue input) an action could be bound to. */
export interface InputTarget {
  key: string
  input: ControlInput
  half: '+' | '-' | null
}

/** The half-axis targets of an analogue input ([] for digital ones or non-axis keys). */
export function halvesOf(input: ControlInput): InputTarget[] {
  if (input.type !== 'analog' || !isAxisKey(input.key)) return []
  const [pos, neg] = halfAxisKeys(input.key)
  return [
    { key: pos, input, half: '+' },
    { key: neg, input, half: '-' },
  ]
}

/**
 * Inputs of a control that can take an action of this kind: button actions go on digital inputs
 * and on either half of an analogue input; axis actions go on analogue inputs.
 */
export function compatibleTargets(control: DeviceControl, kind: ActionKind): InputTarget[] {
  const out: InputTarget[] = []
  for (const input of control.inputs) {
    if (kind === 'axis') {
      if (input.type === 'analog') out.push({ key: input.key, input, half: null })
    } else if (kind === 'button') {
      if (input.type === 'digital') out.push({ key: input.key, input, half: null })
      else out.push(...halvesOf(input))
    }
  }
  return out
}

/** The action kind an input target accepts. */
export function targetKind(input: ControlInput, half: '+' | '-' | null): ActionKind {
  return input.type === 'analog' && !half ? 'axis' : 'button'
}

/** Find an input target on a control by its key (including half-axis keys). */
export function findTarget(control: DeviceControl, key: string): InputTarget | null {
  for (const input of control.inputs) {
    if (input.key === key) return { key, input, half: null }
    const h = halvesOf(input).find((t) => t.key === key)
    if (h) return h
  }
  return null
}

/** "Up", "Lever +", "Lever −". */
export function targetLabel(t: InputTarget): string {
  return t.half ? `${t.input.label} ${t.half === '+' ? '+' : '−'}` : t.input.label
}
