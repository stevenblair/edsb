import { describe, expect, it } from 'vitest'
import { FPS_IDLE_MS, FpsMeter, fpsText } from './fps'

/** Feed `count` frames `step` ms apart starting at `t0`; returns the time of the last one. */
function run(m: FpsMeter, t0: number, step: number, count: number): number {
  let t = t0
  for (let i = 0; i < count; i++) {
    t = t0 + i * step
    m.frame(t)
  }
  return t
}

describe('FpsMeter', () => {
  it('reports the rate of steady frames', () => {
    const m = new FpsMeter()
    const last = run(m, 1000, 1000 / 60, 90)
    expect(m.read(last)).toBeCloseTo(60, 0)
    const m2 = new FpsMeter()
    const last2 = run(m2, 0, 1000 / 144, 300)
    expect(m2.read(last2)).toBeCloseTo(144, 0)
  })

  it('follows a change of rate within a second', () => {
    const m = new FpsMeter()
    const a = run(m, 0, 1000 / 60, 120)
    const b = run(m, a + 1000 / 30, 1000 / 30, 45)
    expect(m.read(b)).toBeCloseTo(30, 0)
  })

  it('is idle before two frames and after drawing stops', () => {
    const m = new FpsMeter()
    expect(m.read(0)).toBeNull()
    m.frame(10)
    expect(m.read(10)).toBeNull()
    const last = run(m, 100, 16, 30)
    expect(m.read(last + FPS_IDLE_MS - 1)).not.toBeNull()
    expect(m.read(last + FPS_IDLE_MS + 1)).toBeNull()
    expect(m.read(last + 5000)).toBeNull()
  })

  it('counts two draws in the same animation frame once', () => {
    const m = new FpsMeter()
    for (let i = 0; i < 60; i++) {
      m.frame(i * 10)
      m.frame(i * 10 + 0.2)
    }
    expect(m.read(590.2)).toBeCloseTo(100, 0)
  })

  it('forgets everything on reset', () => {
    const m = new FpsMeter()
    const last = run(m, 0, 10, 50)
    m.reset()
    expect(m.read(last)).toBeNull()
  })
})

describe('fpsText', () => {
  it('rounds the rate and names the idle state', () => {
    expect(fpsText(59.6)).toBe('60 fps')
    expect(fpsText(null)).toBe('idle')
  })
})
