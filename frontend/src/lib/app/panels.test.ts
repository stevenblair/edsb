import { describe, expect, it } from 'vitest'
import { CENTRE_MIN, PANEL_DEFAULT, PANEL_MIN, clampPanel, panelColumn } from './panels'

describe('clampPanel', () => {
  it('keeps a width that fits', () => {
    expect(clampPanel('left', 300, 1920, 400)).toBe(300)
    expect(clampPanel('right', 512.4, 1920, 300)).toBe(512)
  })

  it('does not go below the panel minimum', () => {
    expect(clampPanel('left', 40, 1920, 400)).toBe(PANEL_MIN.left)
    expect(clampPanel('right', -10, 1920, 300)).toBe(PANEL_MIN.right)
    expect(clampPanel('left', NaN, 1920, 400)).toBe(PANEL_MIN.left)
  })

  it('leaves room for the 3D view and the other panel', () => {
    expect(clampPanel('left', 5000, 1920, 400)).toBe(1920 - 400 - CENTRE_MIN)
    expect(clampPanel('right', 5000, 1440, 300)).toBe(1440 - 300 - CENTRE_MIN)
  })

  it('falls back to the minimum when the row is too small for everything', () => {
    expect(clampPanel('right', 600, 800, 400)).toBe(PANEL_MIN.right)
  })
})

describe('panelColumn', () => {
  it('uses the default until a width is chosen', () => {
    expect(panelColumn('left', null)).toBe(PANEL_DEFAULT.left)
    expect(panelColumn('right', null)).toBe(PANEL_DEFAULT.right)
  })

  it('caps a chosen width against the window', () => {
    expect(panelColumn('left', 380)).toBe('min(380px, 40vw)')
  })
})
