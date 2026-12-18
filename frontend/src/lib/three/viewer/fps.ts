// Frame-rate meter for the 3D view's optional FPS counter.
// The view only draws when something changes (a drag, a moving part, a resize), so there is not
// always a rate to report: `read` returns null once drawing has stopped.

/** Frames older than this no longer count towards the rate (ms). */
export const FPS_WINDOW_MS = 1000
/** No frame for this long means the view is idle (ms). */
export const FPS_IDLE_MS = 400

export class FpsMeter {
  private times: number[] = []

  /** Note a drawn frame at `now` (ms, same clock as `read`). */
  frame(now: number): void {
    const t = this.times
    // Two draws can share one animation frame (a resize draws at once); count them as one.
    if (t.length && now - t[t.length - 1] < 1) return
    t.push(now)
    while (t.length && now - t[0] > FPS_WINDOW_MS) t.shift()
  }

  /** Frames per second over the recent window, or null when nothing is being drawn. */
  read(now: number): number | null {
    const t = this.times
    while (t.length && now - t[0] > FPS_WINDOW_MS) t.shift()
    if (t.length < 2 || now - t[t.length - 1] > FPS_IDLE_MS) return null
    const span = t[t.length - 1] - t[0]
    return span > 0 ? ((t.length - 1) * 1000) / span : null
  }

  reset(): void {
    this.times = []
  }
}

/** Text for the counter. */
export function fpsText(fps: number | null): string {
  return fps === null ? 'idle' : `${Math.round(fps)} fps`
}
