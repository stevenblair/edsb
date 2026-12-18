import { describe, expect, it } from 'vitest'
import { AXIS_HOLD_MS, AXIS_NOTE, AXIS_ON, DeviceTracker, FLASH_MS, FRESH_MS, InputLog, LOG_LIMIT, SETTLE_MS, SWITCH_GLOW_MS, axisAmount } from './derive'
import type { InputSnapshot, PovDir } from './types'

const snap = (p: Partial<InputSnapshot> = {}): InputSnapshot => ({ device: 'D', buttons: [], axes: {}, pov: [], t: 0, ...p })
const keys = (a: { key: string }[]) => a.map((k) => k.key)

describe('axisAmount', () => {
  it('measures travel used in the direction of movement', () => {
    expect(axisAmount(0.5, 0)).toBe(0.5)
    expect(axisAmount(-0.5, 0)).toBe(0.5)
    // Lever resting fully back: half way is 50% of its travel.
    expect(axisAmount(0, -1)).toBe(0.5)
    expect(axisAmount(1, -1)).toBe(1)
    expect(axisAmount(-1, -1)).toBe(0)
  })
})

describe('DeviceTracker', () => {
  it('diffs buttons and POV between snapshots', () => {
    const t = new DeviceTracker('D')
    let r = t.step(snap(), 0)
    r = t.step(snap({ buttons: [1, 63] }), 5)
    expect(r.pressed).toEqual(['Joy_1', 'Joy_63'])
    r = t.step(snap({ buttons: [63], pov: ['Up', 'Right'] as PovDir[] }), 10)
    expect(r.pressed).toEqual(['Joy_POV1Up', 'Joy_POV1Right'])
    expect(r.released).toEqual(['Joy_1'])
    expect(keys(r.active)).toEqual(['Joy_63', 'Joy_POV1Up', 'Joy_POV1Right'])
    r = t.step(snap({ buttons: [63], pov: ['Right'] }), 20)
    expect(r.pressed).toEqual([])
    expect(r.released).toEqual(['Joy_POV1Up'])
    r = t.step(snap(), 30)
    expect(r.released.sort()).toEqual(['Joy_63', 'Joy_POV1Right'])
    expect(r.active).toEqual([])
  })

  it('treats inputs held in the first snapshot as resting state, not activity', () => {
    const t = new DeviceTracker('D')
    // The real throttle at idle: toggle positions and lever detents held.
    const idle = [4, 23, 30, 31, 58, 65, 67, 71, 73, 75, 79, 88, 91, 95]
    let r = t.step(snap({ buttons: idle, axes: { Joy_RXAxis: 1, Joy_UAxis: 1, Joy_VAxis: -0.68 } }), 0)
    expect(r.pressed).toEqual([])
    expect(r.active).toEqual([])
    expect(r.held).toContain('Joy_73')
    // Half-axis keys of a lever resting at +1 are state too.
    expect(r.held).toContain('Pos_Joy_RXAxis')
    r = t.step(snap({ buttons: [...idle, 11], axes: { Joy_RXAxis: 1, Joy_UAxis: 1, Joy_VAxis: -0.68 } }), 100)
    expect(r.pressed).toEqual(['Joy_11'])
    expect(keys(r.active)).toEqual(['Joy_11'])
    expect(r.held.length).toBe(idle.length + 4) // + Joy_11, Pos_RX, Pos_U, Neg_V
  })

  it('decays a held input from bright activity to calm state after FRESH_MS', () => {
    const t = new DeviceTracker('D')
    t.step(snap(), 0)
    let r = t.step(snap({ buttons: [7] }), 1000)
    expect(keys(r.active)).toEqual(['Joy_7'])
    expect(r.nextChange).toBe(1000 + FRESH_MS)
    r = t.refresh(1000 + FRESH_MS - 1)!
    expect(keys(r.active)).toEqual(['Joy_7'])
    r = t.refresh(1000 + FRESH_MS)!
    expect(r.active).toEqual([])
    expect(r.held).toEqual(['Joy_7'])
    expect(r.pressed).toEqual([])
  })

  it('counts releasing a resting or long-held input as a switch being moved', () => {
    const t = new DeviceTracker('D')
    t.step(snap({ buttons: [73] }), 0)
    let r = t.step(snap({ buttons: [] }), 50)
    expect(r.released).toEqual(['Joy_73'])
    expect(r.releasedLong).toEqual(['Joy_73'])
    expect(r.flash).toEqual(['Joy_73'])
    expect(r.nextChange).toBe(50 + FLASH_MS)
    expect(t.refresh(50 + FLASH_MS)!.flash).toEqual([])
    // A quick tap is not a "long" release.
    t.step(snap({ buttons: [5] }), 1000)
    r = t.step(snap(), 1100)
    expect(r.releasedLong).toEqual([])
  })

  it('a toggle moving positions reports the new position as the press', () => {
    const t = new DeviceTracker('D')
    t.step(snap({ buttons: [73] }), 0) // LDG GEAR resting UP
    const r = t.step(snap({ buttons: [74] }), 40)
    expect(r.pressed).toEqual(['Joy_74'])
    expect(r.releasedLong).toEqual(['Joy_73'])
    expect(keys(r.active)).toEqual(['Joy_74'])
  })

  it('learns axis rest from the first snapshot and applies hysteresis', () => {
    const t = new DeviceTracker('D')
    let r = t.step(snap({ axes: { Joy_RXAxis: -1 } }), 0)
    expect(r.active).toEqual([])
    r = t.step(snap({ axes: { Joy_RXAxis: -0.86 } }), 10) // 7% of travel: not yet
    expect(r.axisOn).toEqual([])
    r = t.step(snap({ axes: { Joy_RXAxis: -0.8 } }), 20) // 10%
    expect(r.axisOn).toEqual(['Joy_RXAxis'])
    expect(r.active[0].amount).toBeCloseTo(0.1)
    r = t.step(snap({ axes: { Joy_RXAxis: -0.88 } }), 30) // 6%: still on (hysteresis)
    expect(keys(r.active)).toContain('Joy_RXAxis')
    // Near the back stop the lever also reads as ED's Neg_ half (absolute position < -50%).
    expect(keys(r.active)).toContain('Neg_Joy_RXAxis')
    r = t.step(snap({ axes: { Joy_RXAxis: -0.92 } }), 40) // 4%: off (a small move ends at once)
    expect(r.axisOff).toEqual(['Joy_RXAxis'])
    expect(r.active).toEqual([])
  })

  it('a wobble near rest ends at once; jitter after a real movement does not keep it on', () => {
    const t = new DeviceTracker('D')
    t.step(snap({ axes: { Joy_YAxis: 0 } }), 0)
    // a hand resting on the stick: in and out of AXIS_ON, never far
    for (const [v, at] of [[0.1, 10], [0.02, 20]] as const) t.step(snap({ axes: { Joy_YAxis: v } }), at)
    expect(keys(t.step(snap({ axes: { Joy_YAxis: 0.01 } }), 30).active)).not.toContain('Joy_YAxis')
    // a real movement, then back to rest with the same jitter: off once the hold has run
    t.step(snap({ axes: { Joy_YAxis: 0.7 } }), 100)
    t.step(snap({ axes: { Joy_YAxis: 0.02 } }), 110)
    t.step(snap({ axes: { Joy_YAxis: 0.07 } }), 200)
    t.step(snap({ axes: { Joy_YAxis: 0.03 } }), 300)
    const r = t.step(snap({ axes: { Joy_YAxis: 0.06 } }), 110 + AXIS_HOLD_MS)
    expect(r.axisOff).toEqual(['Joy_YAxis'])
    expect(keys(r.active)).not.toContain('Joy_YAxis')
  })

  it('reports a decisive move once per activation', () => {
    const t = new DeviceTracker('D')
    t.step(snap({ axes: { Joy_XAxis: 0 } }), 0)
    expect(t.step(snap({ axes: { Joy_XAxis: 0.3 } }), 1).decisive).toEqual([])
    expect(t.step(snap({ axes: { Joy_XAxis: 0.6 } }), 2).decisive).toEqual(['Joy_XAxis'])
    expect(t.step(snap({ axes: { Joy_XAxis: 0.9 } }), 3).decisive).toEqual([])
    // Swept straight through the centre: still the same movement.
    t.step(snap({ axes: { Joy_XAxis: 0 } }), 4)
    expect(t.step(snap({ axes: { Joy_XAxis: -0.7 } }), 5).decisive).toEqual([])
    // Back at rest for a while, then out again: a new movement.
    t.step(snap({ axes: { Joy_XAxis: 0 } }), 10)
    t.step(snap({ axes: { Joy_XAxis: 0 } }), 10 + AXIS_HOLD_MS)
    t.step(snap({ axes: { Joy_XAxis: -0.2 } }), 11 + AXIS_HOLD_MS)
    expect(t.step(snap({ axes: { Joy_XAxis: -0.7 } }), 12 + AXIS_HOLD_MS).decisive).toEqual(['Joy_XAxis'])
  })

  it('stays active while swept through the centre (no flicker out of the highlight)', () => {
    const t = new DeviceTracker('D')
    t.step(snap({ axes: { Joy_XAxis: 0 } }), 0)
    t.step(snap({ axes: { Joy_XAxis: 0.6 } }), 10)
    for (const [v, at] of [[0.03, 20], [0, 30], [-0.04, 40], [-0.6, 50]] as const) {
      const r = t.step(snap({ axes: { Joy_XAxis: v } }), at)
      expect(r.axisOff).toEqual([])
      expect(keys(r.active)).toContain('Joy_XAxis')
    }
  })

  it('adds Pos_/Neg_ half-axis keys past ±50% with hysteresis', () => {
    const t = new DeviceTracker('D')
    t.step(snap({ axes: { Joy_ZAxis: 0 } }), 0)
    let r = t.step(snap({ axes: { Joy_ZAxis: 0.49 } }), 1)
    expect(keys(r.active)).toEqual(['Joy_ZAxis'])
    r = t.step(snap({ axes: { Joy_ZAxis: 0.55 } }), 2)
    expect(keys(r.active)).toEqual(['Joy_ZAxis', 'Pos_Joy_ZAxis'])
    expect(r.pressed).toEqual(['Pos_Joy_ZAxis'])
    r = t.step(snap({ axes: { Joy_ZAxis: 0.47 } }), 3)
    expect(keys(r.active)).toContain('Pos_Joy_ZAxis')
    r = t.step(snap({ axes: { Joy_ZAxis: 0.4 } }), 4)
    expect(r.released).toEqual(['Pos_Joy_ZAxis'])
    r = t.step(snap({ axes: { Joy_ZAxis: -0.8 } }), 5)
    expect(r.pressed).toEqual(['Neg_Joy_ZAxis'])
  })

  it('does not hold a half-axis key for an axis parked at its end stop since capture began', () => {
    const t = new DeviceTracker('D')
    const r = t.step(snap({ axes: { Joy_RXAxis: -1 } }), 0)
    expect(r.active).toEqual([])
    expect(t.step(snap({ axes: { Joy_RXAxis: -1 } }), 50).active).toEqual([])
  })

  it('re-learns rest when an active axis is left still', () => {
    const t = new DeviceTracker('D')
    t.step(snap({ axes: { Joy_RXAxis: -1 } }), 0)
    expect(t.step(snap({ axes: { Joy_RXAxis: 0.2 } }), 100).axisOn).toEqual(['Joy_RXAxis'])
    expect(t.step(snap({ axes: { Joy_RXAxis: 0.205 } }), 100 + SETTLE_MS - 10).active.length).toBeGreaterThan(0)
    const r = t.step(snap({ axes: { Joy_RXAxis: 0.21 } }), 100 + SETTLE_MS + 10)
    expect(r.axisOff).toEqual(['Joy_RXAxis'])
    expect(t.restOf('Joy_RXAxis')).toBeCloseTo(0.21)
  })

  it('ends when the axis stops moving, even left far from where it started, despite jitter', () => {
    const t = new DeviceTracker('D')
    t.step(snap({ axes: { Joy_RXAxis: 1 } }), 0) // lever at idle
    expect(t.step(snap({ axes: { Joy_RXAxis: 0.2 } }), 100).axisOn).toEqual(['Joy_RXAxis'])
    // left part-way, the sensor jittering a little
    let r = t.step(snap({ axes: { Joy_RXAxis: 0.21 } }), 100 + SETTLE_MS / 4)
    expect(keys(r.active)).toContain('Joy_RXAxis')
    r = t.step(snap({ axes: { Joy_RXAxis: 0.19 } }), 100 + SETTLE_MS / 2)
    expect(keys(r.active)).toContain('Joy_RXAxis')
    r = t.step(snap({ axes: { Joy_RXAxis: 0.205 } }), 100 + SETTLE_MS)
    expect(r.axisOff).toEqual(['Joy_RXAxis'])
    expect(keys(r.active)).not.toContain('Joy_RXAxis')
    // the jitter goes on: it stays done
    r = t.step(snap({ axes: { Joy_RXAxis: 0.215 } }), 100 + 2 * SETTLE_MS)
    expect(keys(r.active)).not.toContain('Joy_RXAxis')
    // moved again from where it was left: in use again
    expect(t.step(snap({ axes: { Joy_RXAxis: -0.2 } }), 100 + 3 * SETTLE_MS).axisOn).toEqual(['Joy_RXAxis'])
  })

  it('a switch moved to a new position glows only briefly; a button held down keeps glowing', () => {
    // Joy_22..24: a three-position switch resting in the middle (Joy_23). Joy_5: a button.
    const t = new DeviceTracker('D', FRESH_MS, new Set(['Joy_22', 'Joy_23', 'Joy_24']))
    t.step(snap({ buttons: [23] }), 0)
    let r = t.step(snap({ buttons: [22, 5] }), 100) // switch forward, button pressed and held
    expect(keys(r.active).sort()).toEqual(['Joy_22', 'Joy_5'])
    r = t.refresh(100 + Math.max(SWITCH_GLOW_MS, FLASH_MS))!
    expect(keys(r.active)).toEqual(['Joy_5'])
    expect(r.flash).toEqual([])
    expect(r.held.sort()).toEqual(['Joy_22', 'Joy_5'])
  })

  it('reset forgets state and returns what was on', () => {
    const t = new DeviceTracker('D')
    t.step(snap({ buttons: [4] }), 0)
    expect(t.reset()).toEqual(['Joy_4'])
    expect(t.learned).toBe(false)
  })
})

describe('InputLog', () => {
  it('keeps newest first and bounds the length', () => {
    const log = new InputLog()
    for (let i = 0; i < LOG_LIMIT + 20; i++) log.press('D', `Joy_${i}`, i)
    expect(log.entries.length).toBe(LOG_LIMIT)
    expect(log.entries[0].key).toBe(`Joy_${LOG_LIMIT + 19}`)
  })

  it('coalesces axis movement into one entry per activation', () => {
    const log = new InputLog()
    expect(log.axis('D', 'Joy_XAxis', 0.1, 1)).toBe(true)
    log.press('D', 'Joy_1', 2)
    expect(log.axis('D', 'Joy_XAxis', 0.4, 3)).toBe(true)
    expect(log.axis('D', 'Joy_XAxis', 0.4, 4)).toBe(false)
    expect(log.entries.length).toBe(2)
    const ax = log.entries.find((e) => e.kind === 'axis')!
    expect(ax.value).toBe(0.4)
    expect(ax.time).toBe(1)
    log.closeAxis('D', 'Joy_XAxis')
    log.axis('D', 'Joy_XAxis', -0.2, 5)
    expect(log.entries.filter((e) => e.kind === 'axis').length).toBe(2)
    // Same key on another device is a separate entry.
    log.axis('E', 'Joy_XAxis', 0.3, 6)
    expect(log.entries.filter((e) => e.kind === 'axis').length).toBe(3)
  })

  it('replaces (does not mutate) an updated axis entry', () => {
    const log = new InputLog()
    log.axis('D', 'Joy_XAxis', 0.1, 1)
    const before = log.entries[0]
    log.axis('D', 'Joy_XAxis', 0.2, 2)
    expect(log.entries[0]).not.toBe(before)
    expect(before.value).toBe(0.1)
  })

  it('drops a wobble that never got past AXIS_NOTE', () => {
    // A stick touched lightly: in and out of AXIS_ON, never further.
    const small = (AXIS_ON + AXIS_NOTE) / 2
    const log = new InputLog()
    log.press('D', 'Joy_1', 1)
    log.axis('D', 'Joy_YAxis', 0.09, 2, AXIS_ON + 0.01)
    log.axis('D', 'Joy_YAxis', small, 3, small)
    expect(log.entries[0]).toMatchObject({ kind: 'axis', value: small, peak: small })
    expect(log.takeNoticed()).toEqual([])
    expect(log.closeAxis('D', 'Joy_YAxis')).toBe(true)
    expect(log.entries.map((e) => e.kind)).toEqual(['press'])
    // Closing an axis that is not open changes nothing.
    expect(log.closeAxis('D', 'Joy_YAxis')).toBe(false)
  })

  it('keeps a real movement and reports it once, when it passes AXIS_NOTE', () => {
    const log = new InputLog()
    log.axis('D', 'Joy_YAxis', 0.1, 1, 0.1)
    const id = log.entries[0].id
    expect(log.takeNoticed()).toEqual([])
    log.axis('D', 'Joy_YAxis', 0.6, 2, 0.6)
    expect(log.takeNoticed()).toEqual([id])
    // Further along, and back towards rest: still the same entry, not reported again.
    log.axis('D', 'Joy_YAxis', 0.9, 3, 0.9)
    log.axis('D', 'Joy_YAxis', 0.06, 4, 0.06)
    expect(log.takeNoticed()).toEqual([])
    expect(log.closeAxis('D', 'Joy_YAxis')).toBe(false)
    expect(log.entries).toMatchObject([{ id, kind: 'axis', value: 0.06, peak: 0.9 }])
    // A movement that starts past the mark is reported straight away.
    log.axis('D', 'Joy_XAxis', -0.5, 5, 0.5)
    expect(log.takeNoticed()).toEqual([log.entries[0].id])
  })
})
