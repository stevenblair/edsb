// The phone layout (docs/MOBILE-PLAN.md): one panel at a time, bottom tabs, the selected control
// as a sheet. On when the window is narrow, or is a touch screen held sideways. The desktop app is
// never in it (its window is at least 1100 px wide, and it is not checked there at all), so
// everything it changes sits behind `mobile.on`.
import { desktopAvailable } from '../backend/desktop'

/** The same test as the stylesheets' mobile media queries (kept in step by hand). */
export const MOBILE_QUERY = '(max-width: 760px), (pointer: coarse) and (max-height: 500px)'

/** A phone held sideways: too short for rows above and below the view. */
export const LANDSCAPE_QUERY = '(max-height: 500px) and (orientation: landscape)'

export type MobileView = 'model' | 'list'
export type SheetState = 'peek' | 'open'

class MobileLayout {
  /** The phone layout is showing. */
  on = $state(false)
  /** Held sideways: the tabs are a rail on the left and the details a panel on the right. */
  land = $state(false)
  /** The 3D view, or the list of the side panel (Controls, Actions or layouts: app.sideTab). */
  view = $state<MobileView>('model')
  /** The selected control's sheet: one line, or opened up over the view. */
  sheet = $state<SheetState>('peek')

  constructor() {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function' || desktopAvailable()) return
    const mq = window.matchMedia(MOBILE_QUERY)
    this.on = mq.matches
    mq.addEventListener?.('change', (e) => (this.on = e.matches))
    const lq = window.matchMedia(LANDSCAPE_QUERY)
    this.land = lq.matches
    lq.addEventListener?.('change', (e) => (this.land = e.matches))
  }
}

export const mobile = new MobileLayout()
