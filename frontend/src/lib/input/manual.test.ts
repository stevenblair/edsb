import { describe, expect, it } from 'vitest'
import type { DeviceDef } from '../devices/types'
import { mouse } from '../devices/mouse'
import { vkbGladiatorEvo } from '../devices/vkb-gladiator-evo'
import { winwingOrion2F15ex } from '../devices/winwing-orion2-f15ex'
import { xbox360 } from '../devices/xbox360'
import { LiveInput } from './live.svelte'
import { DETENT_PX, FULL_PX, HOLD_MS, ManualDrag, STAGE_PX, SWITCH_STEP_PX, ZONE_PAST } from './manual'

const drag = (def: DeviceDef, id: string, opts: { at?: Record<string, number>; reported?: boolean; bound?: string[]; mirrored?: boolean; held?: string[] } = {}) => {
  const control = def.controls.find((c) => c.id === id)!
  return new ManualDrag({ def, control, mirrored: opts.mirrored, bound: (k) => !!opts.bound?.includes(k) }, opts.at ?? {}, opts.reported ?? false, new Set(opts.held))
}

describe('operating a control on the model with the right mouse button', () => {
  it('holds a button while it is held, wherever the pointer goes', () => {
    const d = drag(vkbGladiatorEvo, 'button-a2')
    expect(d.at(0, 0)).toEqual({ held: ['Joy_3'], axes: {} })
    expect(d.at(60, 40).held).toEqual(['Joy_3'])
    expect(d.release(d.at(60, 40))).toEqual({ held: [], axes: {} })
  })

  it('pulls a two-stage trigger to its second stage when dragged a little', () => {
    const d = drag(vkbGladiatorEvo, 'trigger')
    expect(d.at(0, 0).held).toEqual(['Joy_1'])
    expect(d.at(0, STAGE_PX + 2).held).toEqual(['Joy_1', 'Joy_2'])
  })

  it('holds the way a hat is dragged (diagonals too), and nothing while the pointer stays put', () => {
    const d = drag(vkbGladiatorEvo, 'hat-a4') // 11 up, 12 right, 13 down, 14 left, 15 push
    expect(d.at(2, 1).held).toEqual([])
    expect(d.at(0, -40).held).toEqual(['Joy_11'])
    expect(d.at(40, 2).held).toEqual(['Joy_12'])
    expect(d.at(30, 30).held.sort()).toEqual(['Joy_12', 'Joy_13'])
    // Back to the middle after a drag: centred, not pushed.
    expect(d.at(1, 1).held).toEqual([])
  })

  it('pushes a control with a push only on a quick click: holding it is for dragging', () => {
    const hat = drag(vkbGladiatorEvo, 'hat-a4') // 15 = push
    // Pressed and held still: nothing (holding never pushes).
    expect(hat.at(0, 0).held).toEqual([])
    // Let go quickly without dragging: one push.
    expect(hat.release(hat.at(0, 0), 120)).toEqual({ held: [], axes: {}, click: 'Joy_15' })
    // Held a while, still: let go, nothing.
    const held = drag(vkbGladiatorEvo, 'hat-a4')
    expect(held.release(held.at(0, 0), HOLD_MS + 100).click).toBeUndefined()
    // Dragged, however quickly: a direction, never a click.
    const flick = drag(vkbGladiatorEvo, 'hat-a4')
    expect(flick.at(0, -30).held).toEqual(['Joy_11'])
    expect(flick.release(flick.at(0, -30), 100).click).toBeUndefined()
    // A knob clicked: its push, and held to turn it, no push. A pad stick clicked: its thumb button.
    const hdg = drag(winwingOrion2F15ex, 'hdg')
    expect(hdg.at(0, 0).held).toEqual([])
    expect(hdg.release(hdg.at(0, 0), 90).click).toBe('Joy_99')
    const ls = drag(xbox360, 'left-stick')
    expect(ls.at(0, 0).held).toEqual([])
    expect(ls.release(ls.at(0, 0), 90).click).toBe('GamePad_LThumb')
    // A plain button is down at once, and held.
    expect(drag(vkbGladiatorEvo, 'button-a2').at(0, 0).held).toEqual(['Joy_3'])
    expect(drag(vkbGladiatorEvo, 'button-a2').clickable).toBe(false)
  })

  it('steps a switch that stays put through its positions, and leaves it there', () => {
    // FLAP: AUTO (77) / HALF (78) / FULL (79), sitting at HALF.
    const flap = drag(winwingOrion2F15ex, 'flap', { held: ['Joy_78'] })
    expect(flap.at(0, 0).held).toEqual(['Joy_78'])
    expect(flap.at(0, -SWITCH_STEP_PX).held).toEqual(['Joy_77'])
    expect(flap.at(0, SWITCH_STEP_PX).held).toEqual(['Joy_79'])
    // Let go at FULL: it stays at FULL.
    expect(flap.release(flap.at(0, SWITCH_STEP_PX), 500)).toEqual({ held: ['Joy_79'], axes: {} })
    // From AUTO, two steps down reach FULL; more do not go further.
    const fromTop = drag(winwingOrion2F15ex, 'flap', { held: ['Joy_77'] })
    expect(fromTop.at(0, SWITCH_STEP_PX * 2).held).toEqual(['Joy_79'])
    expect(fromTop.at(0, SWITCH_STEP_PX * 6).held).toEqual(['Joy_79'])
    // Not known where it sits: a three-way switch counts from its centre.
    expect(drag(winwingOrion2F15ex, 'flap').at(0, -SWITCH_STEP_PX).held).toEqual(['Joy_77'])
    const unknown = drag(winwingOrion2F15ex, 'flap')
    expect(unknown.at(0, 0).held).toEqual([]) // a press alone does not move it
    unknown.at(0, -SWITCH_STEP_PX)
    expect(unknown.at(0, 0).held).toEqual(['Joy_78']) // back where it was pressed: the centre
    // A two-way switch (LDG GEAR: UP 73 / DN 74): up is UP, down is DN, and it stays.
    const gear = drag(winwingOrion2F15ex, 'ldg-gear')
    expect(gear.at(0, 0).held).toEqual([])
    expect(gear.at(0, 20).held).toEqual(['Joy_74'])
    expect(gear.release(gear.at(0, 20), 300).held).toEqual(['Joy_74'])
    expect(drag(winwingOrion2F15ex, 'ldg-gear').at(0, -20).held).toEqual(['Joy_73'])
    // A click, no drag, flips a two-way switch; not known where it sits, to its second position.
    const flip = drag(winwingOrion2F15ex, 'ldg-gear', { held: ['Joy_73'] })
    expect(flip.release(flip.at(2, 1), 120).held).toEqual(['Joy_74'])
    const back = drag(winwingOrion2F15ex, 'ldg-gear', { held: ['Joy_74'] })
    expect(back.release(back.at(0, 0), 600).held).toEqual(['Joy_73'])
    const fresh = drag(winwingOrion2F15ex, 'park-brake')
    expect(fresh.release(fresh.at(0, 0), 120).held).toEqual(['Joy_76'])
    // Dragged and brought back: no flip.
    const undo = drag(winwingOrion2F15ex, 'ldg-gear', { held: ['Joy_73'] })
    undo.at(0, 30)
    expect(undo.release(undo.at(0, 0), 400).held).toEqual(['Joy_73'])
    // A three-way switch is not flipped by a click.
    const three = drag(winwingOrion2F15ex, 'flap', { held: ['Joy_78'] })
    expect(three.release(three.at(0, 0), 120).held).toEqual(['Joy_78'])
    // The hardware's own report wins when it is plugged in.
    const plugged = drag(winwingOrion2F15ex, 'flap', { held: ['Joy_78'], reported: true })
    expect(plugged.release(plugged.at(0, SWITCH_STEP_PX), 300).held).toEqual([])
    // WING FOLD turns: up is SPREAD (clockwise); a click is its push.
    const wing = drag(winwingOrion2F15ex, 'wing-fold', { held: ['Joy_70'] })
    expect(wing.at(0, -SWITCH_STEP_PX).held).toEqual(['Joy_71'])
    expect(drag(winwingOrion2F15ex, 'wing-fold').release(drag(winwingOrion2F15ex, 'wing-fold').at(0, 0), 80).click).toBe('Joy_72')
  })

  it('works a part the way it moves on screen, where the view says (seen from the side, say)', () => {
    const seen = (def: DeviceDef, id: string, screen: Record<string, { x: number; y: number }>, held: string[] = [], at: Record<string, number> = {}) =>
      new ManualDrag({ def, control: def.controls.find((c) => c.id === id)!, screen }, at, false, new Set(held))
    // FLAP's lever goes left on screen towards AUTO: dragging left is AUTO, right is FULL.
    const flap = () => seen(winwingOrion2F15ex, 'flap', { Joy_77: { x: -1, y: 0 } }, ['Joy_78'])
    expect(flap().at(-SWITCH_STEP_PX, 0).held).toEqual(['Joy_77'])
    expect(flap().at(SWITCH_STEP_PX, 0).held).toEqual(['Joy_79'])
    // Up and down the screen now go nowhere.
    expect(flap().at(0, -SWITCH_STEP_PX * 2).held).toEqual(['Joy_78'])
    // LDG GEAR seen from the front (UP is down the screen): dragging down is UP.
    expect(seen(winwingOrion2F15ex, 'ldg-gear', { Joy_73: { x: 0, y: 1 } }, ['Joy_74']).at(0, 30).held).toEqual(['Joy_73'])
    // The Slider's fin goes right on screen as it increases: dragged right, it increases.
    const slider = seen(winwingOrion2F15ex, 'slider', { Joy_UAxis: { x: 1, y: 0 } }, [], { Joy_UAxis: 0 })
    expect(slider.at(FULL_PX / 2, 0).axes).toEqual({ Joy_UAxis: 0.5 })
    expect(slider.at(0, FULL_PX / 2).axes).toEqual({ Joy_UAxis: 0 })
    // A hat tilted with up to the left and right up the screen (the stick seen turned).
    const hat = seen(vkbGladiatorEvo, 'hat-a4', { Joy_11: { x: -1, y: 0 }, Joy_12: { x: 0, y: -1 }, Joy_13: { x: 1, y: 0 }, Joy_14: { x: 0, y: 1 } })
    expect(hat.at(-40, 0).held).toEqual(['Joy_11'])
    expect(hat.at(0, -40).held).toEqual(['Joy_12'])
    expect(hat.at(-30, -30).held.sort()).toEqual(['Joy_11', 'Joy_12'])
    expect(hat.at(2, 1).held).toEqual([])
  })

  it('works a rocker and an encoder up and down', () => {
    const sw = drag(vkbGladiatorEvo, 'sw1') // 25 up, 26 down
    expect(sw.at(0, 0).held).toEqual([])
    expect(sw.at(3, -30).held).toEqual(['Joy_25'])
    expect(sw.at(-3, 30).held).toEqual(['Joy_26'])
    // The rapid-fire trigger's "Push" is a direction (↑), not a press in the middle.
    const rf = drag(vkbGladiatorEvo, 'rapid-fire')
    expect(rf.at(0, 0).held).toEqual([])
    expect(rf.at(0, -30).held).toEqual(['Joy_21'])
  })

  it('turns a rotary knob one detent per step dragged: up turns it +, down −, each a pulse', () => {
    const hdg = drag(winwingOrion2F15ex, 'hdg') // 97 −, 98 +, 99 push
    expect(hdg.at(0, 0)).toEqual({ held: [], axes: {}, pulses: [] })
    expect(hdg.at(2, -DETENT_PX * 2 - 1)).toEqual({ held: [], axes: {}, pulses: ['Joy_98', 'Joy_98'] })
    // Sideways is not turning; back down past where it started turns it the other way.
    expect(hdg.at(40, -DETENT_PX * 2 - 1).pulses).toEqual([])
    expect(hdg.at(0, DETENT_PX).pulses).toEqual(['Joy_97', 'Joy_97', 'Joy_97'])
    expect(hdg.release(hdg.at(0, DETENT_PX))).toEqual({ held: [], axes: {} })
    // The stick base's En1 wheel: Turn up / Turn down.
    const en = drag(vkbGladiatorEvo, 'en1')
    expect(en.at(0, 0).held).toEqual([])
    expect(en.at(0, -DETENT_PX).pulses).toEqual(['Joy_23'])
    expect(en.at(0, DETENT_PX).pulses).toEqual(['Joy_24', 'Joy_24'])
    // The mouse wheel is no clicking knob here: it rolls as an axis.
    expect(drag(mouse, 'wheel').at(0, -DETENT_PX).pulses).toBeUndefined()
  })

  it('moves the stick with the drag, pulled back = down the screen = +Y, and centres it when let go', () => {
    const d = drag(vkbGladiatorEvo, 'stick-xy')
    expect(d.at(0, 0).axes).toEqual({ Joy_XAxis: 0, Joy_YAxis: 0 })
    const out = d.at(FULL_PX / 2, FULL_PX * 2)
    expect(out.axes).toEqual({ Joy_XAxis: 0.5, Joy_YAxis: 1 })
    expect(d.release(out)).toEqual({ held: [], axes: {} })
    // Twist: across, right = clockwise.
    expect(drag(vkbGladiatorEvo, 'stick-twist').at(-FULL_PX / 2, 0).axes).toEqual({ Joy_RZAxis: -0.5 })
    // Mirrored for the left hand: across is turned over for the axes the mirror turns over.
    const m = drag(vkbGladiatorEvo, 'stick-xy', { mirrored: true })
    const turned = vkbGladiatorEvo.mirror?.axes?.includes('Joy_XAxis')
    expect(m.at(FULL_PX / 2, 0).axes.Joy_XAxis).toBe(turned ? -0.5 : 0.5)
  })

  it('moves a throttle lever from where it is and leaves it there, unless the throttle reports itself', () => {
    const d = drag(winwingOrion2F15ex, 'rh-lever', { at: { Joy_RXAxis: 1 } })
    // Pushed forward (up the screen) half way from idle.
    const out = d.at(0, -FULL_PX / 2)
    expect(out.axes).toEqual({ Joy_RXAxis: 0.5 })
    expect(out.held).toEqual([]) // its detent buttons are the hardware's business
    expect(d.release(out)).toEqual({ held: [], axes: { Joy_RXAxis: 0.5 } })
    // Never reported: starts from idle.
    expect(drag(winwingOrion2F15ex, 'rh-lever').at(0, 0).axes).toEqual({ Joy_RXAxis: 1 })
    const plugged = drag(winwingOrion2F15ex, 'rh-lever', { at: { Joy_RXAxis: 1 }, reported: true })
    expect(plugged.release(plugged.at(0, -40))).toEqual({ held: [], axes: {} })
  })

  it('turns a rotary knob axis right (+) when dragged up, as a knob turns with the mouse', () => {
    const knob = drag(winwingOrion2F15ex, 'lh-rotary', { at: { Joy_RZAxis: 0 } })
    expect(knob.at(0, -FULL_PX / 2).axes).toEqual({ Joy_RZAxis: 0.5 })
    expect(knob.at(0, FULL_PX / 2).axes).toEqual({ Joy_RZAxis: -0.5 })
    expect(knob.at(0, FULL_PX / 2).held).toEqual([]) // its zone buttons are the hardware's business
  })

  it('takes a throttle lever past idle into reverse (OFF) and through the front detent into turbo', () => {
    const past = (ZONE_PAST + 0.03) * FULL_PX
    // From idle (+1): pulled back past the zone's edge, the OFF key; the axis stays at idle.
    const back = drag(winwingOrion2F15ex, 'rh-lever', { at: { Joy_RXAxis: 1 } })
    expect(back.at(0, past)).toEqual({ held: ['Joy_1'], axes: { Joy_RXAxis: 1 } })
    expect(back.at(0, past / 2).held).toEqual([]) // not far enough
    // Let go in reverse: it stays there.
    expect(back.release(back.at(0, past), 500)).toEqual({ held: ['Joy_1'], axes: { Joy_RXAxis: 1 } })
    // Pushed all the way and through the front detent: turbo, the axis at full (-1).
    const fwd = drag(winwingOrion2F15ex, 'rh-lever', { at: { Joy_RXAxis: 1 } })
    expect(fwd.at(0, -(2 * FULL_PX + past))).toEqual({ held: ['Joy_112'], axes: { Joy_RXAxis: -1 } })
    expect(fwd.at(0, -2 * FULL_PX).held).toEqual([])
    // Sitting in reverse, a push forward brings it out again.
    const out = drag(winwingOrion2F15ex, 'lh-lever', { at: { Joy_RYAxis: 1 }, held: ['Joy_2'] })
    expect(out.at(0, 0).held).toEqual(['Joy_2'])
    expect(out.at(0, -0.6 * FULL_PX)).toEqual({ held: [], axes: { Joy_RYAxis: 0.775 } })
    // The zone keys are this drag's to set.
    expect(out.inputs).toEqual(expect.arrayContaining(['Joy_2', 'Joy_113']))
    // A plugged-in throttle's own report wins on letting go.
    const plugged = drag(winwingOrion2F15ex, 'rh-lever', { at: { Joy_RXAxis: 1 }, reported: true })
    expect(plugged.release(plugged.at(0, past), 300).held).toEqual([])
  })

  it('uses whichever way of reporting the file binds, for a ministick that has two', () => {
    // The TDC ministick: axes, a push, button-mode directions and POV directions.
    const axes = drag(winwingOrion2F15ex, 'rh-tdc')
    expect(Object.keys(axes.at(30, 0).axes).sort()).toEqual(['Joy_XAxis', 'Joy_YAxis'])
    const pov = drag(winwingOrion2F15ex, 'rh-tdc', { bound: ['Joy_POV1Up', 'Joy_POV1Down'] })
    expect(pov.at(0, -30)).toEqual({ held: ['Joy_POV1Up'], axes: {} })
    expect(pov.at(0, 0).held).toEqual([])
  })

  it('flies a pad: sticks up = +, triggers pulled by how far, the D-pad by direction', () => {
    expect(drag(xbox360, 'left-stick').at(0, -FULL_PX).axes).toEqual({ GamePad_LStickX: 0, GamePad_LStickY: 1 })
    expect(drag(xbox360, 'left-stick').at(0, 0).held).toEqual([])
    expect(drag(xbox360, 'rt').at(-FULL_PX / 2, 0).axes).toEqual({ GamePad_RTrigger: 0.5 })
    expect(drag(xbox360, 'dpad').at(-30, 0).held).toEqual(['GamePad_DPadLeft'])
  })

  it('rolls the mouse wheel away up the screen, and moves the mouse towards you down it', () => {
    expect(drag(mouse, 'wheel').at(0, -FULL_PX).axes).toEqual({ Mouse_ZAxis: 1 })
    expect(drag(mouse, 'movement').at(0, FULL_PX).axes.Mouse_YAxis).toBe(1)
  })
})

describe('live input takes what is operated on the model like a report from the device', () => {
  it('lights a control, poses the model and logs it, with no hardware read', () => {
    const live = new LiveInput()
    expect(live.live).toBe(false)
    live.operate('231D0200', ['Joy_11', 'Joy_12', 'Joy_13', 'Joy_14', 'Joy_15'], ['Joy_11'], {})
    live.flush(100)
    expect(live.live).toBe(true)
    expect(live.controls.find((c) => c.controlId === 'hat-a4')?.pressed).toBe(true)
    expect(live.poses['231D0200'].keys.has('Joy_11')).toBe(true)
    expect(live.log.some((e) => e.key === 'Joy_11' && e.kind === 'press')).toBe(true)
    // Let go.
    live.operate('231D0200', ['Joy_11', 'Joy_12', 'Joy_13', 'Joy_14', 'Joy_15'], [], {})
    live.flush(200)
    expect(live.poses['231D0200'].keys.size).toBe(0)
  })

  it('takes a control over from the device while it is operated, so a switch is never in two positions', () => {
    const live = new LiveInput()
    const wing = ['Joy_69', 'Joy_70', 'Joy_71', 'Joy_72']
    // The throttle itself reports WING FOLD at FOLD (69), and a button elsewhere (30).
    const snap = { device: '4098BD64', buttons: [30, 69], axes: {}, pov: [], t: 0 }
    live.ingest(snap)
    live.flush(0)
    live.operate('4098BD64', wing, ['Joy_71'], {}) // dragged to SPREAD
    live.flush(50)
    live.ingest({ ...snap, t: 60 }) // the hardware keeps reporting FOLD
    live.flush(100)
    expect([...live.poses['4098BD64'].keys].sort()).toEqual(['Joy_30', 'Joy_71'])
    // Let go (a plugged-in throttle's own position wins): FOLD again.
    live.operate('4098BD64', wing, [], {})
    live.flush(150)
    expect([...live.poses['4098BD64'].keys].sort()).toEqual(['Joy_30', 'Joy_69'])
  })

  it('lays it over what the device reports, which keeps coming', () => {
    const live = new LiveInput()
    const snap = (buttons: number[], x: number) => ({ device: '231D0200', buttons, axes: { Joy_XAxis: x }, pov: [], t: 0 })
    live.ingest(snap([], 0))
    live.flush(0)
    live.operate('231D0200', ['Joy_3'], ['Joy_3'], {})
    live.flush(50)
    live.ingest(snap([4], 0.3)) // the hardware: B1 pressed, the stick moved
    live.flush(100)
    const pose = live.poses['231D0200']
    expect([...pose.keys].sort()).toEqual(['Joy_3', 'Joy_4'])
    expect(pose.axes.Joy_XAxis).toBe(0.3)
    live.operate('231D0200', ['Joy_3'], [], {})
    live.flush(150)
    expect([...live.poses['231D0200'].keys]).toEqual(['Joy_4'])
  })
})
