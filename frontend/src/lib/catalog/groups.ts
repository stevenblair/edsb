// Sections of ED's Options > Controls screen, in menu order (tab, then section).
import type { GroupDef, MenuTab } from './types'

type Row = [id: string, title: string]

const TABS: [MenuTab, Row[]][] = [
  [
    'general',
    [
      ['g-interface', 'Interface Mode'],
      ['g-headlook', 'Headlook Mode'],
      ['g-galmap', 'Galaxy Map'],
      ['g-camera', 'Camera Suite'],
      ['g-freecam', 'Free Camera'],
      ['g-holome', 'Holo-Me'],
      ['g-store', 'Store'],
      ['g-colonisation', 'Colonisation'],
      ['g-misc', 'Miscellaneous'],
    ],
  ],
  [
    'ship',
    [
      ['s-mouse', 'Mouse Controls'],
      ['s-rotation', 'Flight Rotation'],
      ['s-thrust', 'Flight Thrust'],
      ['s-alt', 'Alternate Flight Controls'],
      ['s-throttle', 'Flight Throttle'],
      ['s-landing', 'Flight Landing Overrides'],
      ['s-flightmisc', 'Flight Miscellaneous'],
      ['s-targeting', 'Targeting'],
      ['s-weapons', 'Weapons'],
      ['s-cooling', 'Cooling'],
      ['s-misc', 'Miscellaneous'],
      ['s-modes', 'Mode Switches'],
      ['s-multicrew', 'Multicrew'],
      ['s-fighter', 'Fighter Orders'],
      ['s-fss', 'Full Spectrum System Scanner'],
      ['s-dss', 'Detailed Surface Scanner'],
    ],
  ],
  [
    'srv',
    [
      ['v-driving', 'Driving'],
      ['v-targeting', 'Driving Targeting'],
      ['v-turret', 'Driving Turret'],
      ['v-throttle', 'Driving Throttle'],
      ['v-misc', 'Driving Miscellaneous'],
      ['v-modes', 'Driving Mode Switches'],
    ],
  ],
  [
    'onfoot',
    [
      ['f-mouse', 'Mouse Controls'],
      ['f-movement', 'Movement'],
      ['f-interact', 'Interaction'],
      ['f-wheel', 'Item Wheel'],
      ['f-weapons', 'Weapons'],
      ['f-equipment', 'Tools and Consumables'],
      ['f-modes', 'Mode Switches'],
      ['f-emotes', 'Emotes'],
    ],
  ],
]

/** Catch-all section for element names the catalogue does not know (newer game versions). */
export const OTHER_GROUP = 'other'

export const GROUPS: GroupDef[] = (() => {
  const out: GroupDef[] = []
  let order = 0
  for (const [tab, rows] of TABS) for (const [id, title] of rows) out.push({ id, tab, title, order: ++order })
  out.push({ id: OTHER_GROUP, tab: 'general', title: 'Other', order: ++order })
  return out
})()

const byId = new Map(GROUPS.map((g) => [g.id, g]))

export function groupDef(id: string): GroupDef | undefined {
  return byId.get(id)
}
