import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import type { DeviceModel } from '../types'
import { MAX_DT, MotionDiag, settleToRest, stepDt } from './motion'

describe('stepDt', () => {
  it('uses one 60 Hz frame for the first step and clamps long gaps', () => {
    expect(stepDt(0, 1234)).toBeCloseTo(1 / 60)
    expect(stepDt(1000, 1016)).toBeCloseTo(0.016)
    expect(stepDt(1000, 3000)).toBe(MAX_DT)
    expect(stepDt(1000, 990)).toBe(0)
  })
})

describe('settleToRest', () => {
  it('resets a posable model and steps it until done (bounded)', () => {
    const calls: unknown[] = []
    let left = 3
    const m: DeviceModel = {
      object: new THREE.Group(),
      controls: {},
      setInput: (s) => calls.push(s),
      update: () => left-- > 0,
      dispose() {},
    }
    settleToRest(m)
    expect(calls).toEqual([null])
    expect(left).toBe(-1)
    let n = 0
    settleToRest({ ...m, update: () => (n++, true) }, 10)
    expect(n).toBe(10)
    // A static model is left alone.
    settleToRest({ object: new THREE.Group(), controls: {}, dispose() {} })
  })
})

describe('MotionDiag', () => {
  it('logs start / settle transitions, at most one line per interval', () => {
    const lines: string[] = []
    const d = new MotionDiag((l) => lines.push(l), 500)
    d.note('A', true, 1000)
    d.note('A', true, 1016) // no transition
    d.note('A', false, 1300) // throttled
    d.note('A', true, 1400) // throttled
    d.note('A', false, 1600)
    expect(lines).toEqual(['parts moving A', 'parts settled A after 200 ms (+2 more transitions)'])
  })
})
