import { describe, expect, it } from 'vitest'
import { SHIP_MIN_SCALE, largestScaleWithin } from './shipfit'

describe('largestScaleWithin', () => {
  // A view that needs distance 10 for the devices; the ship starts to matter above scale 0.6.
  const dist = (s: number) => Math.max(10, 10 + (s - 0.6) * 20)

  it('keeps the ship full size when there is room for it', () => {
    expect(largestScaleWithin(() => 10, 10.1)).toBe(1)
  })

  it('shrinks the ship to what fits without zooming the devices out', () => {
    const s = largestScaleWithin(dist, 10.1)
    expect(s).toBeGreaterThan(0.6)
    expect(s).toBeLessThanOrEqual(0.605)
    expect(dist(s)).toBeLessThanOrEqual(10.1)
  })

  it('stops at the smallest size when even that needs more room', () => {
    expect(largestScaleWithin((s) => 12 + s, 10.1)).toBe(SHIP_MIN_SCALE)
  })
})
