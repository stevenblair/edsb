// What the colours of bound actions mean (ActionMeta.tone): one list for the side panel's legend
// (ToneLegend.svelte) and Help.
import type { LabelTone } from '../../three/types'

export const TONES: readonly [tone: Exclude<LabelTone, 'none'>, name: string, what: string][] = [
  ['flight', 'Flight', 'flying and driving: rotation, thrust, throttle'],
  ['combat', 'Combat', 'weapons, targeting, defences'],
  ['ui', 'Interface', 'panels, maps, cameras, modes'],
  ['other', 'Other', 'everything else: scanners, cosmetics, misc'],
]
