import { describe, expect, it } from 'vitest'
import { situationTabs } from './situations'

const c = (id: string, label: string, count: number) => ({ id, label, hint: `${label} hint`, count })
const COUNTS = [
  c('general', 'Everywhere', 1),
  c('ship', 'Ship', 62),
  c('landing', 'Landing', 0),
  c('multicrew', 'Multicrew', 2),
  c('srv', 'SRV', 37),
  c('onfoot', 'On foot', 0),
  c('ui', 'Panels', 8),
  c('fss', 'FSS', 14),
]
const ids = (l: { id: string }[]) => l.map((x) => x.id)

describe('situationTabs', () => {
  it('keeps Everywhere, Ship, SRV and On foot as tabs, then All; the rest with bindings in More', () => {
    const { tabs, more } = situationTabs(COUNTS, 'ship')
    expect(ids(tabs)).toEqual(['general', 'ship', 'srv', 'onfoot', 'all'])
    expect(ids(more)).toEqual(['multicrew', 'ui', 'fss'])
    // A main situation stays a tab with nothing bound in it.
    expect(tabs.find((t) => t.id === 'onfoot')?.count).toBe(0)
  })

  it('shows the situation in view as a tab when it is one from More', () => {
    const { tabs, more } = situationTabs(COUNTS, 'ui')
    expect(ids(tabs)).toEqual(['general', 'ship', 'srv', 'onfoot', 'ui', 'all'])
    expect(ids(more)).toContain('ui')
  })

  it('lists the situation in view in More even with nothing bound in it', () => {
    const { tabs, more } = situationTabs(COUNTS, 'landing')
    expect(ids(more)).toEqual(['landing', 'multicrew', 'ui', 'fss'])
    expect(ids(tabs)).toContain('landing')
  })
})
