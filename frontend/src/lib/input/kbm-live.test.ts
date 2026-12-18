// The keyboard and mouse through the live-input store: the same activity, state, poses and
// "press" stream the stick and throttle produce, and a clean hand-back on release.
import { describe, expect, it } from 'vitest'
import { LiveInput, type LivePress } from './live.svelte'
import { SIM_STICK, SimSource } from './sim'
import { createKbmSim, KBM_HOLD } from './kbm-sim'
import { KbmCapture, type KbmEnd, type KbmEnv } from './kbm'
import { pickForAction } from './assign'

/** A capture on stand-in window and document, plus a way to send it events. */
function capture() {
  const win = new EventTarget()
  const doc = Object.assign(new EventTarget(), {
    pointerLockElement: null as unknown,
    visibilityState: 'visible',
    exitPointerLock() {
      doc.pointerLockElement = null
    },
  })
  const view = Object.assign(new EventTarget(), {
    requestPointerLock() {
      doc.pointerLockElement = view
      doc.dispatchEvent(new Event('pointerlockchange'))
      return Promise.resolve()
    },
  })
  const frames: (() => void)[] = []
  let t = 0
  const env: KbmEnv = { win, doc, now: () => (t += 16), frame: (cb) => void frames.push(cb) }
  const source = new KbmCapture(env)
  const fire = (type: string, props: Record<string, unknown> = {}) => win.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), props))
  const frame = () => frames.shift()?.()
  return { source, view, fire, frame }
}

async function setup(hotas = false) {
  const live = new LiveInput()
  if (hotas) {
    await live.init(new SimSource(0))
    live.flush()
  }
  const c = capture()
  const presses: LivePress[][] = []
  live.onPress((p) => presses.push(p))
  const ends: [KbmEnd, string][] = []
  live.onKbmEnd((why, was) => ends.push([why, was]))
  return { live, presses, ends, ...c }
}

describe('keyboard and mouse as live input', () => {
  it('is off until started, and then counts as live input with both devices connected', async () => {
    const { live, source, view } = await setup()
    expect(live.live).toBe(false)
    expect(live.kbm).toBe('off')
    await live.startKbm({ source, lockTarget: view })
    live.flush()
    expect(live.kbm).toBe('full')
    expect(live.live).toBe(true)
    expect(live.hotasLive).toBe(false)
    expect([...live.connected].sort()).toEqual(['Keyboard', 'Mouse'])
    expect(live.hotasConnected.size).toBe(0)
    expect(live.controls).toEqual([])
  })

  it('lights the key pressed, poses the keyboard and reports the press', async () => {
    const { live, source, view, fire, presses } = await setup()
    await live.startKbm({ source, lockTarget: view })
    live.flush()
    fire('keydown', { code: 'KeyW' })
    live.flush()
    expect(live.isKeyActive('Keyboard', 'Key_W')).toBe(true)
    expect(live.controls).toEqual([{ deviceId: 'Keyboard', controlId: 'key-w', amount: 1, pressed: true }])
    expect([...live.poses.Keyboard.keys]).toEqual(['Key_W'])
    expect(presses.at(-1)).toEqual([{ device: 'Keyboard', key: 'Key_W', kind: 'button' }])
    expect(live.lastEvent).toMatchObject({ device: 'Keyboard', key: 'Key_W', kind: 'press' })
    // A key that is not on the keyboard model is not reported as a numbering fault.
    expect(live.unmapped).toEqual([])
  })

  it('offers a mouse button to a button action and wheel-up as the wheel\'s positive half', async () => {
    const { live, source, view, fire, presses } = await setup()
    await live.startKbm({ source, lockTarget: view })
    live.flush()
    fire('mousedown', { button: 2 })
    live.flush()
    expect(live.controls).toEqual([{ deviceId: 'Mouse', controlId: 'right-button', amount: 1, pressed: true }])
    expect(pickForAction(presses.at(-1)!, 'button')?.key).toBe('Mouse_2')
    fire('mouseup', { button: 2 })
    fire('wheel', { deltaY: -100 })
    live.flush()
    expect(pickForAction(presses.at(-1)!, 'button')?.key).toBe('Pos_Mouse_ZAxis')
    expect(live.controlSet.has('Mouse:wheel')).toBe(true)
  })

  it('moves the mouse axes with the pointer', async () => {
    const { live, source, view, fire, frame } = await setup()
    await live.startKbm({ source, lockTarget: view })
    live.flush()
    fire('mousemove', { movementX: 90, movementY: 0 })
    frame()
    live.flush()
    expect(live.poses.Mouse.axes.Mouse_XAxis).toBeGreaterThan(0.6)
    expect(live.controlSet.has('Mouse:movement')).toBe(true)
  })

  it('gives everything back on Esc: nothing held, models at rest, live input off', async () => {
    const { live, source, view, fire, ends } = await setup()
    await live.startKbm({ source, lockTarget: view })
    live.flush()
    fire('keydown', { code: 'Space' })
    fire('mousedown', { button: 0 })
    live.flush()
    expect(live.heldSet.size).toBe(2)
    fire('keydown', { code: 'Escape' })
    expect(ends).toEqual([['escape', 'full']])
    expect(live.kbm).toBe('off')
    expect(live.live).toBe(false)
    expect(live.poses).toEqual({})
    expect(live.heldSet.size).toBe(0)
    expect(live.controls).toEqual([])
    expect(live.connected.size).toBe(0)
    // The releases are in the history.
    expect(live.log.filter((e) => e.kind === 'release').map((e) => e.key).sort()).toEqual(['Key_Space', 'Mouse_1'])
  })

  it('takes one key for "pick a control" without counting as live input', async () => {
    const { live, source, fire, presses, ends } = await setup()
    await live.startKbm({ source, assign: true })
    live.flush()
    expect(live.kbm).toBe('assign')
    expect(live.live).toBe(false)
    fire('keydown', { code: 'KeyL' })
    live.flush()
    expect(pickForAction(presses.at(-1)!, 'button')?.key).toBe('Key_L')
    live.stopKbm()
    expect(ends).toEqual([['stopped', 'assign']])
    expect(live.kbm).toBe('off')
  })

  it('runs beside the stick and throttle without disturbing them', async () => {
    const { live, source, view, fire } = await setup(true)
    expect(live.hotasLive).toBe(true)
    await live.startKbm({ source, lockTarget: view })
    live.flush()
    expect([...live.connected].sort()).toEqual([SIM_STICK, '4098BD64', 'Keyboard', 'Mouse'].sort())
    fire('keydown', { code: 'KeyW' })
    live.flush()
    expect(Object.keys(live.poses).sort()).toEqual([SIM_STICK, '4098BD64', 'Keyboard', 'Mouse'].sort())
    live.stopKbm()
    // The controllers are still there, still live, still posed.
    expect(live.live).toBe(true)
    expect(Object.keys(live.poses).sort()).toEqual([SIM_STICK, '4098BD64'].sort())
    expect(live.hotasConnected.size).toBe(2)
  })
})

describe('the scripted keyboard and mouse', () => {
  it('plays through a real capture into the live pipeline', async () => {
    const live = new LiveInput()
    const sim = createKbmSim(true)
    await live.startKbm({ source: sim.capture, lockTarget: sim.view })
    expect(live.kbm).toBe('full')
    sim.play()
    live.flush()
    expect(KBM_HOLD.length).toBeGreaterThan(0)
    expect([...live.poses.Keyboard.keys].sort()).toEqual(['Key_LeftShift', 'Key_Numpad_8', 'Key_Space', 'Key_W'])
    expect([...live.poses.Mouse.keys]).toEqual(['Mouse_1'])
    live.stopKbm()
    expect(live.kbm).toBe('off')
  })
})

describe('the controllers restarting during a keyboard capture', () => {
  it('leaves the capture as it is: a key held stays held, the next key is still a press', async () => {
    const { live, source, view, fire, presses } = await setup(true)
    await live.startKbm({ source, lockTarget: view })
    live.flush()
    fire('keydown', { code: 'KeyW' })
    live.flush()
    // The stick and throttle backend is stopped and started again (the top-bar switch, or "pick a control").
    await live.stop()
    expect([...live.poses.Keyboard.keys]).toEqual(['Key_W'])
    expect(live.isKeyHeld('Keyboard', 'Key_W')).toBe(true)
    expect(live.live).toBe(true)
    await live.start(false)
    live.flush()
    fire('keydown', { code: 'KeyL' })
    live.flush()
    expect(presses.at(-1)).toEqual([{ device: 'Keyboard', key: 'Key_L', kind: 'button' }])
  })
})
