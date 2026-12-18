import { describe, expect, it } from 'vitest'
import { keyForAction, pickForAction } from './assign'
import type { LivePress } from './live.svelte'

const D = '4098BD64'
describe('assign by pressing', () => {
  it('binds the toggle position that turned on, not the one that released', () => {
    const frame: LivePress[] = [
      { device: D, key: 'Joy_73', kind: 'button', released: true },
      { device: D, key: 'Joy_74', kind: 'button' },
    ]
    expect(pickForAction(frame, 'button')?.key).toBe('Joy_74')
    // Order inside the frame does not matter: a release is never bound.
    expect(pickForAction([...frame].reverse(), 'button')?.key).toBe('Joy_74')
    expect(pickForAction([frame[0]], 'button')).toBeNull()
  })
  it('matches input kinds to action kinds', () => {
    const btn: LivePress = { device: D, key: 'Joy_5', kind: 'button' }
    const pov: LivePress = { device: D, key: 'Joy_POV1Up', kind: 'pov' }
    const ax: LivePress = { device: D, key: 'Joy_RXAxis', kind: 'axis', value: -0.4, halfKey: 'Neg_Joy_RXAxis' }
    expect(keyForAction(btn, 'button')).toBe('Joy_5')
    expect(keyForAction(pov, 'button')).toBe('Joy_POV1Up')
    expect(keyForAction(ax, 'button')).toBe('Neg_Joy_RXAxis')
    expect(keyForAction(ax, 'axis')).toBe('Joy_RXAxis')
    expect(keyForAction(btn, 'axis')).toBeNull()
    expect(keyForAction(btn, 'setting')).toBeNull()
  })
})
