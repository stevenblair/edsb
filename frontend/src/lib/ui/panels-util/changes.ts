// Turn the engine's flat Change list into something a pilot can review: grouped by menu section,
// then by action, each line saying which slot changed and how.
import type { Change } from '../../core/types'

export const SLOT_LABEL: Record<Change['slot'], string> = {
  primary: 'Primary',
  secondary: 'Secondary',
  axis: 'Axis',
  toggle: 'Toggle / hold',
  inverted: 'Inverted',
  deadzone: 'Deadzone',
  value: 'Setting',
}

/** One-word verb for a change line. */
export function changeVerb(c: Change): string {
  if (c.type === 'bound') return 'Added'
  if (c.type === 'unbound') return 'Removed'
  if (c.type === 'rebound') return 'Moved'
  return 'Changed'
}

export interface ActionChanges {
  action: string
  changes: Change[]
}

export interface ChangeSection {
  id: string
  title: string
  order: number
  actions: ActionChanges[]
}

export interface SectionInfo {
  id: string
  title: string
  order: number
}

/**
 * Group changes by menu section (in menu order) and action (in first-seen order within a section).
 * `sectionOf` maps an action element name to its section.
 */
export function groupChanges(changes: readonly Change[], sectionOf: (action: string) => SectionInfo): ChangeSection[] {
  const sections = new Map<string, ChangeSection>()
  const byAction = new Map<string, ActionChanges>()
  for (const c of changes) {
    let a = byAction.get(c.action)
    if (!a) {
      const info = sectionOf(c.action)
      let s = sections.get(info.id)
      if (!s) sections.set(info.id, (s = { ...info, actions: [] }))
      a = { action: c.action, changes: [] }
      byAction.set(c.action, a)
      s.actions.push(a)
    }
    a.changes.push(c)
  }
  return [...sections.values()].sort((x, y) => x.order - y.order)
}

/** Count of distinct actions touched. */
export function actionCount(changes: readonly Change[]): number {
  return new Set(changes.map((c) => c.action)).size
}
