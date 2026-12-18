// Game situations in which a set of bindings is live.
import type { ContextDef, ContextId } from './types'

export const CONTEXTS: ContextDef[] = [
  { id: 'general', label: 'Everywhere', hint: 'Always available: mic mute, main menu, Galnet audio.' },
  { id: 'ship', label: 'Ship', hint: 'Flying your ship in normal space and supercruise.' },
  { id: 'landing', label: 'Landing', hint: 'Landing overrides, live while the landing gear is down.' },
  { id: 'fighter', label: 'Fighter orders', hint: 'Orders for your NPC fighter pilot while a fighter is out.' },
  { id: 'multicrew', label: 'Multicrew', hint: 'Crewing someone else’s ship as gunner or in the third-person view.' },
  { id: 'srv', label: 'SRV', hint: 'Driving the surface reconnaissance vehicle.' },
  { id: 'onfoot', label: 'On foot', hint: 'Walking around as your commander (Odyssey).' },
  { id: 'ui', label: 'Panels', hint: 'Navigating cockpit panels and menus.' },
  { id: 'headlook', label: 'Headlook', hint: 'Looking around the cockpit with headlook.' },
  { id: 'galmap', label: 'Galaxy map', hint: 'Moving the camera in the galaxy and system maps.' },
  { id: 'fss', label: 'FSS', hint: 'Full Spectrum System Scanner mode.' },
  { id: 'dss', label: 'DSS', hint: 'Detailed Surface Scanner (probe) mode.' },
  { id: 'camera', label: 'Camera', hint: 'Camera suite and free camera.' },
  { id: 'holome', label: 'Holo-Me', hint: 'The Holo-Me commander creator.' },
  { id: 'store', label: 'Store', hint: 'Previewing items in the in-game store.' },
  { id: 'colonisation', label: 'Colonisation', hint: 'Placing settlements and construction sites.' },
]

const byId = new Map(CONTEXTS.map((c) => [c.id, c]))

export function contextDef(id: ContextId): ContextDef | undefined {
  return byId.get(id)
}
