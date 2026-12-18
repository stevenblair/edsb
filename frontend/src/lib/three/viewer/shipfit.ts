// Sizing the ship so that it never costs the devices their zoom.

/** Smallest the ship is ever drawn, as a fraction of its full size. */
export const SHIP_MIN_SCALE = 0.3

/**
 * The largest scale in [min, 1] at which `need(scale)` stays within `limit`. `need` is how much
 * room the ship takes at that scale (for the viewer: how far its box sticks out of the free
 * screen area) and must not decrease as the scale grows. Returns `min` when even the smallest
 * ship needs more than that.
 */
export function largestScaleWithin(dist: (scale: number) => number, limit: number, min = SHIP_MIN_SCALE, steps = 12): number {
  if (dist(1) <= limit) return 1
  if (dist(min) > limit) return min
  let lo = min
  let hi = 1
  for (let i = 0; i < steps; i++) {
    const mid = (lo + hi) / 2
    if (dist(mid) <= limit) lo = mid
    else hi = mid
  }
  return lo
}
