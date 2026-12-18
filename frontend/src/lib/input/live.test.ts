import { describe, expect, it } from 'vitest'
import { LiveInput, type LivePress } from './live.svelte'
import { SIM_STICK, SIM_THROTTLE, SimSource } from './sim'
import { FRESH_MS } from './derive'

async function setup() {
  const live = new LiveInput()
  const sim = new SimSource(0) // frozen at rest: only the hook moves things
  await live.init(sim)
  live.flush()
  const presses: LivePress[][] = []
  live.onPress((p) => presses.push(p))
  return { live, sim, presses }
}

describe('LiveInput', () => {
  it('starts automatically for the simulator and learns rest without activity', async () => {
    const { live } = await setup()
    expect(live.on).toBe(true)
    expect(live.phase).toBe('on')
    expect(live.controls).toEqual([])
    expect(live.heard.has(SIM_STICK)).toBe(true)
  })

  it('lights the control and the exact key, logs press and release', async () => {
    const { live, sim, presses } = await setup()
    sim.hook.press('stick', 6)
    live.flush()
    expect(live.isKeyActive(SIM_STICK, 'Joy_6')).toBe(true)
    // Pressed, not moved: the 3D view opens its callout in full.
    expect(live.controls).toEqual([{ deviceId: SIM_STICK, controlId: 'hat-a3', amount: 1, pressed: true }])
    expect(presses.at(-1)).toEqual([{ device: SIM_STICK, key: 'Joy_6', kind: 'button' }])
    expect(live.lastEvent).toMatchObject({ key: 'Joy_6', kind: 'press' })
    sim.hook.release('stick', 6)
    live.flush()
    expect(live.isKeyActive(SIM_STICK, 'Joy_6')).toBe(false)
    // A button pressed and let go stops glowing at once (only a switch moved off a rest flashes).
    expect(live.controls).toEqual([])
    expect(live.log.map((e) => e.kind)).toEqual(['release', 'press'])
  })

  it('records inputs the model does not know and counts seen inputs', async () => {
    const { live, sim } = await setup()
    sim.hook.press('throttle', 63)
    live.flush()
    expect(live.unmapped).toMatchObject([{ device: SIM_THROTTLE, key: 'Joy_63', count: 1 }])
    expect(live.controls).toEqual([])
    sim.hook.release('throttle', 63)
    sim.hook.press('throttle', 22)
    live.flush()
    const th = live.seenSummary.find((s) => s.device.id === SIM_THROTTLE)!
    // 14 resting inputs plus button 22; the four POV inputs are "not reported".
    expect(th.seen).toBe(15)
    expect(th.missing.length).toBe(th.total - 15 - 4)
  })

  it('keeps the last input on one lever while both are pushed together (no flicking between them)', async () => {
    const { live, sim } = await setup()
    sim.hook.axis('throttle', 'RX', 0.5)
    live.flush()
    expect(live.lastEvent).toMatchObject({ key: 'Joy_RXAxis' })
    for (const v of [0.4, 0.1, -0.2, -0.5]) {
      sim.hook.axis('throttle', 'RY', v + 0.02)
      sim.hook.axis('throttle', 'RX', v)
      live.flush()
      expect(live.lastEvent).toMatchObject({ key: 'Joy_RXAxis' })
    }
  })

  it('coalesces snapshots to one update per flush and reports decisive axis moves with the half key', async () => {
    const { live, sim, presses } = await setup()
    // The throttle levers rest at +1; movement is measured from there.
    sim.hook.axis('throttle', 'RX', 0.8)
    sim.hook.axis('throttle', 'RX', 0.5)
    live.flush()
    expect(presses.length).toBe(0)
    const c = live.controls.find((x) => x.controlId === 'rh-lever')!
    expect(c.amount).toBe(0.25)
    // Moved, not pressed: its callout stays a single line.
    expect(c.pressed).toBeUndefined()
    sim.hook.axis('throttle', 'RX', -0.4) // 70 % of its travel
    live.flush()
    expect(presses.at(-1)).toEqual([{ device: SIM_THROTTLE, key: 'Joy_RXAxis', kind: 'axis', value: -0.4, halfKey: 'Neg_Joy_RXAxis' }])
    expect(live.axisValue(SIM_THROTTLE, 'Joy_RXAxis')).toBe(-0.4)
    // One log entry for the whole movement.
    expect(live.log.filter((e) => e.kind === 'axis').length).toBe(1)
    expect(live.log[0].value).toBe(-0.4)
  })

  it('a stick wobbling near rest neither fills the log nor replaces the last input', async () => {
    const { live, sim } = await setup()
    sim.hook.press('stick', 6)
    live.flush()
    sim.hook.release('stick', 6)
    live.flush()
    // In and out of AXIS_ON, as a stick under a resting hand does (the values seen on a real unit).
    for (const y of [0.1, 0.02, -0.13, 0, 0.12, 0.01, -0.07, 0]) {
      sim.hook.axis('stick', 'Y', y)
      live.flush()
    }
    // Still for a moment after the wobble: it ends, and its log entry goes with it.
    sim.hook.axis('stick', 'Y', 0.001)
    live.flush(performance.now() + 1000)
    expect(live.lastEvent).toMatchObject({ key: 'Joy_6', kind: 'press' })
    expect(live.log.map((e) => e.kind)).toEqual(['release', 'press'])
    // A real movement is an input of its own.
    sim.hook.axis('stick', 'Y', 0.6)
    live.flush()
    expect(live.lastEvent).toMatchObject({ key: 'Joy_YAxis', kind: 'axis', value: 0.6 })
    expect(live.log.filter((e) => e.kind === 'axis').length).toBe(1)
  })

  it('shows resting inputs as calm state: no glow, no log, no follow', async () => {
    const { live, presses } = await setup()
    // The simulator's throttle rests with its real idle buttons held.
    expect(live.isKeyHeld(SIM_THROTTLE, 'Joy_73')).toBe(true)
    expect(live.isKeyActive(SIM_THROTTLE, 'Joy_73')).toBe(false)
    expect(live.isControlHeld(SIM_THROTTLE, 'ldg-gear')).toBe(true)
    // Switches and levers resting in a position are not being pressed.
    expect(live.heldControls.length).toBeGreaterThan(0)
    expect(live.heldControls.filter((h) => h.down)).toEqual([])
    expect(live.controls).toEqual([])
    expect(live.log).toEqual([])
    expect(presses).toEqual([])
    // Resting inputs prove they exist: they count as seen, and are never "unmapped".
    expect(live.seen.get(SIM_THROTTLE)?.has('Joy_73')).toBe(true)
    expect(live.unmapped).toEqual([])
  })

  it('moving a toggle: the release and the new position are activity, the new position comes last', async () => {
    const { live, sim, presses } = await setup()
    sim.hook.release('throttle', 73)
    sim.hook.press('throttle', 74)
    live.flush()
    expect(presses.at(-1)).toEqual([
      { device: SIM_THROTTLE, key: 'Joy_73', kind: 'button', released: true },
      { device: SIM_THROTTLE, key: 'Joy_74', kind: 'button' },
    ])
    expect(live.isControlActive(SIM_THROTTLE, 'ldg-gear')).toBe(true)
    expect(live.lastEvent).toMatchObject({ key: 'Joy_74', kind: 'press' })
  })

  it('decays a held press to the calm held state', () => {
    const live = new LiveInput()
    const s = (buttons: number[]) => ({ device: SIM_STICK, buttons, axes: {}, pov: [], t: 0 })
    live.ingest(s([]))
    live.flush(0)
    live.ingest(s([5]))
    live.flush(100)
    expect(live.isControlActive(SIM_STICK, 'button-d1')).toBe(true)
    live.ingest(s([5])) // what the refresh timer does: same snapshot, later time
    live.flush(100 + FRESH_MS + 1)
    expect(live.isControlActive(SIM_STICK, 'button-d1')).toBe(false)
    expect(live.isControlHeld(SIM_STICK, 'button-d1')).toBe(true)
    expect(live.isKeyHeld(SIM_STICK, 'Joy_5')).toBe(true)
    // Still held down (a button springs back when let go): still being pressed.
    expect(live.heldControls).toEqual([{ deviceId: SIM_STICK, controlId: 'button-d1', down: true }])
  })

  it('marks pressed controls among several at once, but not an axis being moved', async () => {
    const { live, sim } = await setup()
    sim.hook.press('stick', 6)
    sim.hook.press('stick', 5)
    sim.hook.axis('stick', 'X', 0.6)
    live.flush()
    const byId = Object.fromEntries(live.controls.map((c) => [c.controlId, !!c.pressed]))
    expect(byId).toEqual({ 'hat-a3': true, 'button-d1': true, 'stick-xy': false })
  })

  it('flags an unknown axis only when it moves decisively', () => {
    const live = new LiveInput()
    const s = (u: number) => ({ device: SIM_STICK, buttons: [], axes: { Joy_UAxis: u }, pov: [], t: 0 })
    live.ingest(s(0))
    live.flush(0)
    live.ingest(s(0.2))
    live.flush(10)
    expect(live.unmapped).toEqual([])
    live.ingest(s(0.8))
    live.flush(20)
    expect(live.unmapped).toMatchObject([{ device: SIM_STICK, key: 'Joy_UAxis' }])
  })

  it('lists POV inputs a device does not report separately in the numbering check', async () => {
    const { live } = await setup()
    const th = live.seenSummary.find((x) => x.device.id === SIM_THROTTLE)!
    expect(th.notReported.map((m) => m.input.key)).toEqual(['Joy_POV1Up', 'Joy_POV1Right', 'Joy_POV1Down', 'Joy_POV1Left'])
    expect(th.notReportedWhy).toMatch(/not reported by this device/)
    const st = live.seenSummary.find((x) => x.device.id === SIM_STICK)!
    expect(st.notReported).toEqual([])
  })

  it('puts axis moves before button presses of the same frame', async () => {
    const { live, sim, presses } = await setup()
    sim.hook.press('stick', 1)
    sim.hook.axis('stick', 'X', 0.9)
    live.flush()
    expect(presses.at(-1)!.map((p) => p.kind)).toEqual(['axis', 'button'])
  })

  it('exposes the raw pose per device, resting keys included', async () => {
    const { live, sim } = await setup()
    const th = live.poses[SIM_THROTTLE]
    expect([...th.keys].sort()).toEqual(
      ['Joy_4', 'Joy_23', 'Joy_30', 'Joy_31', 'Joy_58', 'Joy_65', 'Joy_67', 'Joy_71', 'Joy_73', 'Joy_75', 'Joy_79', 'Joy_88', 'Joy_91', 'Joy_95'].sort(),
    )
    expect(th.axes.Joy_RXAxis).toBe(1)
    expect(th.axes.Joy_VAxis).toBe(-0.68)
    expect(live.poses[SIM_STICK].keys.size).toBe(0)
    sim.hook.pov('stick', 'Up+Right')
    sim.hook.press('stick', 6)
    sim.hook.axis('stick', 'X', 0.5)
    live.flush()
    expect([...live.poses[SIM_STICK].keys].sort()).toEqual(['Joy_6', 'Joy_POV1Right', 'Joy_POV1Up'])
    expect(live.poses[SIM_STICK].axes.Joy_XAxis).toBe(0.5)
    // The throttle did not change: same object.
    expect(live.poses[SIM_THROTTLE]).toBe(th)
  })

  it('includes buttons already held in the first snapshot (not only changes)', () => {
    const live = new LiveInput()
    live.ingest({ device: SIM_STICK, buttons: [1, 5], axes: { Joy_XAxis: 0.2 }, pov: ['Down'], t: 0 })
    live.flush(0)
    expect([...live.poses[SIM_STICK].keys].sort()).toEqual(['Joy_1', 'Joy_5', 'Joy_POV1Down'])
    // Nothing is "active" (rest is learned from the first snapshot), but the pose has it all.
    expect(live.controls).toEqual([])
  })

  it('keeps pose identity when a snapshot repeats or only jitters', () => {
    const live = new LiveInput()
    const s = (x: number, b: number[] = [3]) => ({ device: SIM_STICK, buttons: b, axes: { Joy_XAxis: x }, pov: [], t: 0 })
    live.ingest(s(0.1))
    live.flush(0)
    const p = live.poses
    const ps = p[SIM_STICK]
    live.ingest(s(0.1))
    live.flush(10)
    live.ingest(s(0.1001))
    live.flush(20)
    expect(live.poses).toBe(p)
    expect(live.poses[SIM_STICK]).toBe(ps)
    live.ingest(s(0.3))
    live.flush(30)
    expect(live.poses).not.toBe(p)
    expect(live.poses[SIM_STICK].axes.Joy_XAxis).toBe(0.3)
    const p2 = live.poses[SIM_STICK]
    live.ingest(s(0.3, [4]))
    live.flush(40)
    expect(live.poses[SIM_STICK]).not.toBe(p2)
    expect([...live.poses[SIM_STICK].keys]).toEqual(['Joy_4'])
  })

  it('drops the pose of an unplugged device', () => {
    const live = new LiveInput()
    live.ingest({ device: SIM_STICK, buttons: [1], axes: {}, pov: [], t: 0 })
    live.ingest({ device: SIM_THROTTLE, buttons: [73], axes: {}, pov: [], t: 0 })
    live.flush(0)
    expect(Object.keys(live.poses).sort()).toEqual([SIM_STICK, SIM_THROTTLE].sort())
    const info = (device: string, connected: boolean) => ({ device, name: '', connected, buttons: 0, axes: [], hasPov: false })
    ;(live as unknown as { setStatus(s: unknown): void }).setStatus({
      kind: 'desktop',
      supported: true,
      running: true,
      devices: [info(SIM_STICK, false), info(SIM_THROTTLE, true)],
      note: '',
    })
    expect(Object.keys(live.poses)).toEqual([SIM_THROTTLE])
  })

  it('clears poses when capture stops', async () => {
    const { live } = await setup()
    expect(Object.keys(live.poses).length).toBe(2)
    await live.stop()
    expect(live.poses).toEqual({})
  })

  it('stop clears everything that was lit', async () => {
    const { live, sim } = await setup()
    sim.hook.press('stick', 1)
    live.flush()
    await live.stop()
    expect(live.on).toBe(false)
    expect(live.controls).toEqual([])
    expect(live.keySet.size).toBe(0)
  })
})
