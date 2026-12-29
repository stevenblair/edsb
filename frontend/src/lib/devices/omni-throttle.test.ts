import { describe, expect, it } from 'vitest'
import { assignAxis, assignButton, bindInput, parseBinds } from '../core'
import type { BindingsDoc } from '../core/types'
import { LiveInput } from '../input/live.svelte'
import { padDevice } from '../input/gamepad'
import { SIM_OMNI, SIM_STICK, SimSource } from '../input/sim'
import { applyLayout, builtinLayouts, openedLayout } from '../layouts'
import sampleBinds from '../../assets/sample.binds?raw'
import { CONTROLLERS, DEVICES, LEFT_DEVICES, alternativesTo, deviceById, hardwareNameWithDevice, isSupportedDevice, resolveInput, stillWanted } from './index'
import { chooseHand, hotasDevices, rigHasDevice } from './rigs'

const OMNI_L = '231D3201'
const OMNI_R = '231D3200'
const STICK = '231D0200'
const STICK_L = '231D0201'
const SEM = '231D0204'
const WINWING = '4098BD64'
const ev = (connected: string[] = [], inFile: string[] = []) => ({ connected: new Set(connected), inFile: new Set(inFile) })
const shown = (connected: string[] = [], inFile: string[] = []) => {
  const e = ev(connected, inFile)
  return hotasDevices(chooseHand('auto', e), e).map((d) => d.id)
}

describe('the Omni Throttle and the SEM stick', () => {
  it('are controllers of the stick and throttle rig, read by every backend', () => {
    for (const id of [OMNI_L, OMNI_R, SEM]) {
      expect(isSupportedDevice(id), id).toBe(true)
      expect(rigHasDevice('hotas', id), id).toBe(true)
      expect(CONTROLLERS.some((d) => d.id === id), id).toBe(true)
      expect(padDevice({ id: `VKB (Vendor: 231d Product: ${id.slice(4).toLowerCase()})` }), id).toBe(id)
    }
  })

  it('have the stick’s keys, marked as not confirmed, under names of their own', () => {
    const keys = (id: string) => deviceById(id)!.controls.map((c) => [c.id, c.inputs.map((i) => i.key)])
    for (const id of [OMNI_L, OMNI_R, SEM]) {
      expect(keys(id)).toEqual(keys(STICK))
      expect(deviceById(id)!.controls.every((c) => c.verified === false), id).toBe(true)
    }
    // Two grips in view: which one is meant has to be plain.
    expect(hardwareNameWithDevice({ device: OMNI_L, key: 'Joy_1' })).toBe('Omni throttle · Trigger 1st stage')
    expect(resolveInput({ device: OMNI_L, key: 'Joy_YAxis' })?.control.name).toBe('Grip X/Y')
    // The left-hand grip's notes speak of its own sides.
    const c1 = (id: string) => deviceById(id)!.controls.find((c) => c.id === 'hat-c1')!.notes
    expect(c1(OMNI_L)).toMatch(/right \(thumb\) side/)
    expect(c1(OMNI_R)).toMatch(/left \(thumb\) side/)
  })
})

describe('which stick and throttle are shown', () => {
  it('are the usual ones when nothing says otherwise', () => {
    expect(hotasDevices('right', ev())).toBe(DEVICES)
    expect(hotasDevices('left', ev())).toBe(LEFT_DEVICES)
    expect(shown([STICK])).toEqual([WINWING, STICK])
  })

  it('put a plugged-in Omni Throttle in the throttle’s place, opposite the stick', () => {
    expect(shown([STICK, OMNI_L])).toEqual([OMNI_L, STICK])
    expect(shown([STICK_L, OMNI_R])).toEqual([STICK_L, OMNI_R])
    // On its own it still says which hand it is held in, so where the stick goes.
    expect(shown([OMNI_L])).toEqual([OMNI_L, STICK])
    expect(shown([OMNI_R])).toEqual([STICK_L, OMNI_R])
  })

  it('go by the file with nothing plugged in, and by the hardware before the file', () => {
    expect(shown([], [STICK, OMNI_L])).toEqual([OMNI_L, STICK])
    expect(shown([STICK], [STICK, OMNI_L])).toEqual([OMNI_L, STICK])
    expect(shown([STICK, WINWING], [STICK, OMNI_L])).toEqual([WINWING, STICK])
    // Both throttles plugged in: the one the file uses.
    expect(shown([STICK, WINWING, OMNI_L], [STICK, OMNI_L])).toEqual([OMNI_L, STICK])
    expect(shown([STICK, WINWING, OMNI_L], [STICK, WINWING])).toEqual([WINWING, STICK])
  })

  it('show the SEM stick as the right-hand stick', () => {
    expect(shown([SEM, WINWING])).toEqual([WINWING, SEM])
    expect(shown([SEM, OMNI_L])).toEqual([OMNI_L, SEM])
  })

  it('do not report the throttle or stick the player has another of as missing', () => {
    const there = new Set([STICK, OMNI_L])
    expect(CONTROLLERS.filter((d) => !there.has(d.id) && stillWanted(d.id, there))).toEqual([])
    // With no throttle there, the browser's chooser offers all of them.
    expect(alternativesTo(WINWING).slice(0, 3)).toEqual([WINWING, OMNI_L, OMNI_R])
  })
})

describe('live input from an Omni Throttle', () => {
  it('lights its controls and counts it in the numbering check, in the WinWing’s stead', async () => {
    const live = new LiveInput()
    const sim = new SimSource(0, SIM_OMNI.left)
    await live.init(sim)
    live.flush()
    expect([...live.hotasConnected].sort()).toEqual([STICK, OMNI_L].sort())
    sim.hook.press(OMNI_L, 1)
    live.flush()
    expect(live.controls).toMatchObject([{ deviceId: OMNI_L, controlId: 'trigger', pressed: true }])
    expect(live.isKeyActive(SIM_STICK, 'Joy_1')).toBe(false)
    expect(live.seenSummary.map((s) => s.device.id).sort()).toEqual([STICK, OMNI_L].sort())
  })
})

describe('layouts written for another throttle', () => {
  const sample = parseBinds(sampleBinds)
  /** The bindings on the Omni Throttle, action by action. */
  const onOmni = (doc: BindingsDoc) =>
    doc.order.flatMap((name) => {
      const st = doc.actions[name]
      if (st.kind === 'setting') return []
      const all = st.kind === 'axis' ? [st.binding] : [st.primary, st.secondary]
      return all.filter((b) => b?.device === OMNI_L).map((b) => `${name}:${b!.key}`)
    })
  // A player with an Omni Throttle: thrust on its axes, two buttons on its grip.
  let doc = assignAxis(sample, 'AheadThrust', { device: OMNI_L, key: 'Joy_YAxis' })
  doc = assignAxis(doc, 'LateralThrustRaw', { device: OMNI_L, key: 'Joy_XAxis' })
  doc = assignButton(doc, 'UseBoostJuice', 'secondary', { device: OMNI_L, key: 'Joy_1' })
  doc = bindInput(doc, 'LandingGearToggle', { device: OMNI_L, key: 'Joy_27', modifiers: [] }).doc
  const before = onOmni(doc)

  it('never take the Omni Throttle’s bindings away', () => {
    expect(before.length).toBe(4)
    for (const layout of builtinLayouts('hotas')) expect(onOmni(applyLayout(doc, layout, 'all').doc), layout.id).toEqual(before)
  })

  it('but the player’s own file puts them back', () => {
    const opened = openedLayout(doc, 'hotas')
    let edited = assignAxis(doc, 'AheadThrust', null)
    edited = assignButton(edited, 'UseBoostJuice', 'secondary', { device: OMNI_L, key: 'Joy_5' })
    expect(onOmni(edited)).not.toEqual(before)
    expect(onOmni(applyLayout(edited, opened, 'all').doc)).toEqual(before)
  })
})
