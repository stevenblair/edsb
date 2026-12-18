import { afterEach, describe, expect, it, vi } from 'vitest'
import { chooseSource, pickInputSource, simFreeze, StaticSource, type Env } from './index'
import { edIdOf, vidPid } from './emitter'
import { GAMEPAD_NOTE, GamepadSource, padDevice, padSnapshot } from './gamepad'
import { DesktopSource, desktopInputAvailable } from './desktop'
import { LOOP_MS, SIM_STICK, SIM_THROTTLE, SimSource, THROTTLE_IDLE_BUTTONS, momentState, scriptAt } from './sim'
import { WebHidSource } from './webhid'
import type { InputSnapshot } from './types'

const env = (p: Partial<Env> = {}): Env => ({ search: '', hash: '', desktop: false, webhid: false, gamepad: false, ...p })

describe('chooseSource', () => {
  it('prefers sim, then desktop, WebHID, Gamepad, none', () => {
    expect(chooseSource(env({ search: '?siminput=1', desktop: true, webhid: true }))).toBe('sim')
    expect(chooseSource(env({ hash: '#siminput' }))).toBe('sim')
    expect(chooseSource(env({ search: '?siminput=0', desktop: true }))).toBe('desktop')
    expect(chooseSource(env({ desktop: true, webhid: true, gamepad: true }))).toBe('desktop')
    expect(chooseSource(env({ webhid: true, gamepad: true }))).toBe('webhid')
    expect(chooseSource(env({ gamepad: true }))).toBe('gamepad')
    expect(chooseSource(env())).toBe('none')
  })
  it('honours the dev overrides', () => {
    expect(chooseSource(env({ search: '?liveforce=perm', desktop: true }))).toBe('force-perm')
    expect(chooseSource(env({ search: '?liveforce=unsupported' }))).toBe('force-unsupported')
    // the Gamepad fallback can be tried where WebHID exists, but never replaces the desktop source
    expect(chooseSource(env({ search: '?liveforce=gamepad', webhid: true, gamepad: true }))).toBe('gamepad')
    expect(chooseSource(env({ search: '?liveforce=gamepad', webhid: true }))).toBe('webhid')
    expect(chooseSource(env({ search: '?liveforce=gamepad', desktop: true, gamepad: true }))).toBe('desktop')
  })
  it('builds the matching source objects', () => {
    expect(pickInputSource(env({ search: '?siminput=1' }))).toBeInstanceOf(SimSource)
    expect(pickInputSource(env({ desktop: true }))).toBeInstanceOf(DesktopSource)
    expect(pickInputSource(env({ webhid: true }))).toBeInstanceOf(WebHidSource)
    expect(pickInputSource(env({ gamepad: true }))).toBeInstanceOf(GamepadSource)
    expect(pickInputSource(env())).toBeInstanceOf(StaticSource)
  })
  it('none explains what would work', async () => {
    const s = await pickInputSource(env()).status()
    expect(s.supported).toBe(false)
    expect(s.note).toMatch(/Chrome or Edge/)
  })
  it('parses simfreeze', () => {
    expect(simFreeze('?simfreeze=3')).toBe(3)
    expect(simFreeze('?simfreeze=x')).toBeNull()
    expect(simFreeze('')).toBeNull()
  })
})

describe('ids', () => {
  it('splits ED ids into vendor / product and back', () => {
    expect(vidPid('231D0200')).toEqual({ vendorId: 0x231d, productId: 0x0200 })
    expect(vidPid('4098BD64')).toEqual({ vendorId: 0x4098, productId: 0xbd64 })
    expect(vidPid('Keyboard')).toBeNull()
    expect(edIdOf(0x4098, 0xbd64)).toBe('4098BD64')
    expect(edIdOf(0x231d, 0x200)).toBe('231D0200')
  })
})

describe('gamepad', () => {
  it('matches only supported pads', () => {
    expect(padDevice({ id: 'VKB-Sim Gladiator (Vendor: 231d Product: 0200)' })).toBe('231D0200')
    expect(padDevice({ id: '4098-bd64-WINWING Orion Throttle' })).toBe('4098BD64')
    expect(padDevice({ id: 'Xbox 360 Controller (XInput STANDARD GAMEPAD)' })).toBeNull()
    expect(padDevice({ id: 'Foo (Vendor: 045e Product: 028e)' })).toBeNull()
  })
  it('maps buttons to i+1 and axes in order, no POV', () => {
    const s = padSnapshot(
      'D',
      { id: '', index: 0, buttons: [{ pressed: true }, { pressed: false }, { pressed: true }], axes: [0.5, -2, 0, 0, 0, 0, 0, 0, 0, 0.3] },
      7,
    )
    expect(s.buttons).toEqual([1, 3])
    expect(Object.keys(s.axes)).toEqual(['Joy_XAxis', 'Joy_YAxis', 'Joy_ZAxis', 'Joy_RXAxis', 'Joy_RYAxis', 'Joy_RZAxis', 'Joy_UAxis', 'Joy_VAxis'])
    expect(s.axes.Joy_YAxis).toBe(-1)
    expect(s.pov).toEqual([])
  })
  it('says plainly that only ~32 buttons are reported', () => {
    expect(GAMEPAD_NOTE).toMatch(/32 buttons/)
  })
})

describe('desktop', () => {
  afterEach(() => vi.unstubAllGlobals())
  it('reports unsupported outside the app or on builds without input methods', async () => {
    expect(desktopInputAvailable()).toBe(false)
    expect((await new DesktopSource().status()).supported).toBe(false)
    vi.stubGlobal('window', { go: { main: { App: { ReadBinds: () => {} } } } })
    expect(desktopInputAvailable()).toBe(false)
    const s = await new DesktopSource().start(['231D0200'])
    expect(s.supported).toBe(false)
    expect(s.note).toMatch(/Update the app/)
  })
  it('calls the Go methods when present', async () => {
    const StartInput = vi.fn(async (d: string[]) => ({ kind: 'desktop', supported: true, running: true, devices: [], note: '', d }))
    const runtime = { EventsOnMultiple: vi.fn(() => () => {}) }
    vi.stubGlobal('window', { go: { main: { App: { StartInput, StopInput: vi.fn(async () => {}), InputStatus: vi.fn() } } }, runtime })
    const s = await new DesktopSource().start(['231D0200', '4098BD64'])
    expect(StartInput).toHaveBeenCalledWith(['231D0200', '4098BD64'])
    expect(s.running).toBe(true)
    expect(runtime.EventsOnMultiple).toHaveBeenCalledTimes(2)
  })
})

describe('sim', () => {
  it('rests like the real hardware: stick centred, throttle levers at +1 with toggles held', () => {
    const s = momentState(0)
    expect(s[SIM_STICK].axes.Joy_XAxis).toBe(0)
    expect(s[SIM_THROTTLE].axes.Joy_RXAxis).toBe(1)
    expect(s[SIM_THROTTLE].axes.Joy_VAxis).toBe(-0.68)
    expect([...s[SIM_THROTTLE].buttons]).toEqual(THROTTLE_IDLE_BUTTONS)
  })
  it('script covers taps, a held button, hats, a diagonal, sweeps and an unmapped button', () => {
    const seen = { buttons: new Set<string>(), pov: new Set<string>(), axes: new Set<string>() }
    for (let t = 0; t < LOOP_MS; t += 20) {
      const s = scriptAt(t)
      for (const [id, d] of Object.entries(s)) {
        for (const b of d.buttons) seen.buttons.add(`${id}:${b}`)
        if (d.pov.length) seen.pov.add(d.pov.join('+'))
        for (const [k, v] of Object.entries(d.axes)) if (Math.abs(v - momentState(0)[id].axes[k]) > 0.5) seen.axes.add(`${id}:${k}`)
      }
    }
    expect(seen.buttons.has(`${SIM_STICK}:1`)).toBe(true)
    expect(seen.buttons.has(`${SIM_STICK}:6`)).toBe(true)
    expect(seen.buttons.has(`${SIM_THROTTLE}:63`)).toBe(true)
    expect(seen.buttons.has(`${SIM_THROTTLE}:74`)).toBe(true)
    expect(seen.pov.has('Up+Right')).toBe(true)
    expect(seen.axes.has(`${SIM_THROTTLE}:Joy_RXAxis`)).toBe(true)
    expect(seen.axes.has(`${SIM_STICK}:Joy_XAxis`)).toBe(true)
  })
  it('script exercises motion: both levers, twist during the circle, encoder pulses, a toggle, detents', () => {
    const seen = new Set<string>()
    let pulses98 = 0
    let prev98 = false
    for (let t = 0; t < LOOP_MS; t += 10) {
      const s = scriptAt(t)
      const th = s[SIM_THROTTLE]
      const st = s[SIM_STICK]
      if (th.axes.Joy_RYAxis < -0.8) seen.add('left lever forward')
      if (th.axes.Joy_RXAxis < -0.3) seen.add('right lever forward')
      if (th.axes.Joy_RXAxis < 0.9 && !th.buttons.has(30)) seen.add('right detent released')
      if (Math.hypot(st.axes.Joy_XAxis, st.axes.Joy_YAxis) > 0.7 && Math.abs(st.axes.Joy_RZAxis) > 0.3) seen.add('circle + twist')
      if (th.buttons.has(93) && !th.buttons.has(95)) seen.add('master arm moved')
      if (st.axes.Joy_ZAxis > 0.5) seen.add('stick wheel')
      if (th.axes.Joy_UAxis < 0) seen.add('slider')
      const on = th.buttons.has(98)
      if (on && !prev98) pulses98++
      prev98 = on
    }
    expect([...seen].sort()).toEqual(
      ['circle + twist', 'left lever forward', 'master arm moved', 'right detent released', 'right lever forward', 'slider', 'stick wheel'].sort(),
    )
    expect(pulses98).toBe(4)
    // At t = 0 the script is the resting state (levers aft, detents held).
    expect(scriptAt(0)[SIM_THROTTLE].buttons.has(30)).toBe(true)
  })
  it('posed moments: stick hard right/back with twist, left lever forward while the right is aft', () => {
    const s = momentState(8)
    expect(s[SIM_STICK].axes).toMatchObject({ Joy_XAxis: 0.95, Joy_YAxis: 0.85, Joy_RZAxis: 0.6 })
    expect(s[SIM_THROTTLE].axes.Joy_RYAxis).toBe(-0.9)
    expect(s[SIM_THROTTLE].axes.Joy_RXAxis).toBe(1)
    expect(s[SIM_THROTTLE].buttons.has(31)).toBe(false)
    expect(s[SIM_THROTTLE].buttons.has(30)).toBe(true)
  })
  it('emits rest first, then follows the tester hook', async () => {
    const sim = new SimSource(0)
    const got: InputSnapshot[] = []
    sim.onSnapshot((s) => got.push(s))
    await sim.start([SIM_STICK, SIM_THROTTLE])
    expect(got.length).toBe(2)
    sim.hook.press('stick', 7)
    expect(got.at(-1)).toMatchObject({ device: SIM_STICK, buttons: [7] })
    sim.hook.pov('stick', 'Up+Left')
    expect(got.at(-1)!.pov).toEqual(['Up', 'Left'])
    sim.hook.axis('throttle', 'RX', 0.3)
    expect(got.at(-1)).toMatchObject({ device: SIM_THROTTLE })
    expect(got.at(-1)!.axes.Joy_RXAxis).toBe(0.3)
    const n = got.length
    sim.hook.axis('throttle', 'RX', 0.3) // unchanged: nothing sent
    expect(got.length).toBe(n)
    await sim.stop()
  })
})
