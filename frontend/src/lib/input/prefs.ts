// Live-input preferences, stored with the app's other preferences (same localStorage entry,
// merged so neither side overwrites the other's keys).
export const PREFS_KEY = 'ed-hotas:prefs'

export interface LivePrefs {
  liveOn?: boolean
  liveFollow?: boolean
  liveMonitor?: boolean
  /**
   * The rig the player switched to while a stick or throttle was plugged in / while a game
   * controller was and no stick or throttle / while neither was (app/rig.svelte.ts).
   */
  rigConnected?: 'hotas' | 'kbm' | 'pad' | 'steam'
  rigPad?: 'hotas' | 'kbm' | 'pad' | 'steam'
  rigDisconnected?: 'hotas' | 'kbm' | 'pad' | 'steam'
  /** A controller was plugged in when the app last knew. */
  controllerSeen?: boolean
  /** The player's hand (Settings). */
  hand?: 'right' | 'left' | 'auto'
  /** The device the player says is in each hand (its ED id); empty or absent: worked out (Settings, Devices). */
  leftDevice?: string
  rightDevice?: string
}

export function readPrefs(): LivePrefs & Record<string, unknown> {
  try {
    if (typeof localStorage === 'undefined') return {}
    return JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}') ?? {}
  } catch {
    return {}
  }
}

export function writePrefs(patch: LivePrefs): void {
  try {
    if (typeof localStorage === 'undefined') return
    localStorage.setItem(PREFS_KEY, JSON.stringify({ ...readPrefs(), ...patch }))
  } catch {
    // Preferences are a convenience only.
  }
}
