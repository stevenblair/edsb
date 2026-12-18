// How the situation bar is laid out: a few situations as tabs, the rest in a "More" menu.

export interface SituationChoice {
  id: string
  label: string
  hint: string
  /** Bindings on the devices in view that are live there; null for "All". */
  count: number | null
}

/** Always tabs, in this order. Everywhere is always among them. */
export const MAIN_SITUATIONS: readonly string[] = ['general', 'ship', 'srv', 'onfoot']

export const ALL_SITUATIONS: SituationChoice = { id: 'all', label: 'All', hint: 'Every binding, whatever the situation.', count: null }

/**
 * The bar's tabs and its "More" menu. Tabs: the main situations (whatever their counts), then the
 * situation in view if it is another one (so the bar always shows where you are), then All. More:
 * every other situation with something bound in it, and the one in view.
 */
export function situationTabs(
  counts: readonly { id: string; label: string; hint: string; count: number }[],
  current: string,
): { tabs: SituationChoice[]; more: SituationChoice[] } {
  const main = MAIN_SITUATIONS.map((id) => counts.find((c) => c.id === id)).filter((c) => c !== undefined)
  const more = counts.filter((c) => !MAIN_SITUATIONS.includes(c.id) && (c.count > 0 || c.id === current))
  const inView = more.find((c) => c.id === current)
  return { tabs: [...main, ...(inView ? [inView] : []), ALL_SITUATIONS], more }
}
