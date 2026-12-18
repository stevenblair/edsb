// Pure: which ED key a physical press offers to an action in "pick a control" mode.
import type { LivePress } from './live.svelte'

/**
 * Button actions take buttons, hat directions, or the half of an axis it was moved towards;
 * axis actions take an axis moved decisively. A switch leaving a position never binds that
 * position (for a multi-position toggle the position that turned on wins). Null = cannot take it.
 */
export function keyForAction(p: LivePress, kind: string): string | null {
  if (p.released) return null
  if (kind === 'axis') return p.kind === 'axis' ? p.key : null
  if (kind === 'button') return p.kind === 'axis' ? (p.halfKey ?? null) : p.key
  return null
}

/** The press to use from one frame's presses (latest compatible first), or null. */
export function pickForAction(presses: LivePress[], kind: string): { press: LivePress; key: string } | null {
  for (let i = presses.length - 1; i >= 0; i--) {
    const key = keyForAction(presses[i], kind)
    if (key) return { press: presses[i], key }
  }
  return null
}
