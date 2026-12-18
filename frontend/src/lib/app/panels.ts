// Widths of the two side panels, set by dragging the dividers either side of the 3D view.
// A width of null means "not chosen": the panel uses its default, which follows the window size.
// The choice is a per-machine convenience, so it lives in localStorage and the app works without it.

export type PanelSide = 'left' | 'right'
export type PanelWidths = Record<PanelSide, number | null>

/** Narrowest each panel may be dragged, and the least the 3D view keeps between them (px). */
export const PANEL_MIN: Record<PanelSide, number> = { left: 220, right: 280 }
export const CENTRE_MIN = 360

/** Default column widths (CSS), used until a divider is dragged. */
export const PANEL_DEFAULT: Record<PanelSide, string> = {
  left: 'clamp(250px, 21vw, 340px)',
  right: 'clamp(300px, 26vw, 420px)',
}

const KEY = 'ed-hotas:panels'

/** A dragged width kept within what the row can hold: `total` wide, the other panel taking `other`. */
export function clampPanel(side: PanelSide, width: number, total: number, other: number): number {
  const min = PANEL_MIN[side]
  const max = Math.max(min, total - other - CENTRE_MIN)
  if (!Number.isFinite(width)) return min
  return Math.round(Math.min(Math.max(width, min), max))
}

/** CSS width of a panel's grid column. A chosen width still gives way when the window gets small. */
export function panelColumn(side: PanelSide, width: number | null): string {
  return width === null ? PANEL_DEFAULT[side] : `min(${width}px, 40vw)`
}

const valid = (v: unknown, side: PanelSide): number | null =>
  typeof v === 'number' && Number.isFinite(v) && v >= PANEL_MIN[side] && v < 4000 ? Math.round(v) : null

export function loadPanelWidths(): PanelWidths {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, unknown>
    return { left: valid(raw.left, 'left'), right: valid(raw.right, 'right') }
  } catch {
    return { left: null, right: null }
  }
}

export function savePanelWidths(w: PanelWidths): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ left: w.left, right: w.right }))
  } catch {
    // Storage unavailable: the widths simply last for this session.
  }
}
