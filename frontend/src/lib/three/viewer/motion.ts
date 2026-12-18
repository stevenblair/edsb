// Pure helpers for the viewer's live part motion (frame timing, settling, diagnostics).
import type { DeviceModel } from '../types'

/** Longest step handed to a model's `update` (a stalled tab must not make parts jump). */
export const MAX_DT = 0.05
const FIRST_DT = 1 / 60

/** Seconds since the previous motion frame (`last` = 0: first frame of a motion), clamped. */
export function stepDt(last: number, now: number): number {
  if (!last) return FIRST_DT
  const dt = (now - last) / 1000
  return dt > MAX_DT ? MAX_DT : dt > 0 ? dt : 0
}

/**
 * Snaps a posable model to its rest pose by stepping it to completion (bounded: a model that
 * never reports done cannot hang the viewer).
 */
export function settleToRest(m: DeviceModel, maxSteps = 400): void {
  if (!m.setInput) return
  m.setInput(null)
  if (!m.update) return
  for (let i = 0; i < maxSteps && m.update(MAX_DT); i++);
}

/**
 * One diag line when a device starts / stops moving, at most one line per `minMs` overall
 * (transitions in between are counted and reported on the next line).
 */
export class MotionDiag {
  private moving = new Map<string, number>()
  private lastLine = -Infinity
  private skipped = 0

  constructor(
    private out: (line: string) => void,
    private minMs = 500,
  ) {}

  note(device: string, moving: boolean, now: number): void {
    const since = this.moving.get(device)
    if (moving === (since !== undefined)) return
    if (moving) this.moving.set(device, now)
    else this.moving.delete(device)
    if (now - this.lastLine < this.minMs) {
      this.skipped++
      return
    }
    this.lastLine = now
    const extra = this.skipped ? ` (+${this.skipped} more transitions)` : ''
    this.skipped = 0
    this.out(moving ? `parts moving ${device}${extra}` : `parts settled ${device} after ${Math.round(now - (since ?? now))} ms${extra}`)
  }
}
