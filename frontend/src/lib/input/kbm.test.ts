import { describe, expect, it } from 'vitest'
import { KbmCapture, MOUSE_RETURN_S, MOUSE_TRAVEL_PX, WHEEL_HOLD_MS, type KbmEnd, type KbmEnv } from './kbm'
import { edKeyForCode } from './kbm-keys'
import { DeviceTracker } from './derive'
import { poseFromSnapshot } from './pose'
import type { InputSnapshot } from './types'

/** A capture wired to stand-ins for the window, the document and the clock. */
function rig(opts: { refuseLock?: boolean; layout?: Record<string, string> } = {}) {
  const win = new EventTarget()
  const doc = Object.assign(new EventTarget(), {
    pointerLockElement: null as unknown,
    visibilityState: 'visible',
    exitPointerLock() {
      doc.pointerLockElement = null
      doc.dispatchEvent(new Event('pointerlockchange'))
    },
  })
  const view = Object.assign(new EventTarget(), {
    requestPointerLock() {
      if (opts.refuseLock) return Promise.reject(new Error('refused'))
      doc.pointerLockElement = view
      doc.dispatchEvent(new Event('pointerlockchange'))
      return Promise.resolve()
    },
  })
  const state = { t: 1000, typing: false }
  const frames: (() => void)[] = []
  const env: KbmEnv = {
    win,
    doc,
    now: () => state.t,
    frame: (cb) => void frames.push(cb),
    isTyping: () => state.typing,
    layout: opts.layout ? async () => new Map(Object.entries(opts.layout!)) : undefined,
  }
  const cap = new KbmCapture(env)
  const snaps: InputSnapshot[] = []
  const ends: KbmEnd[] = []
  cap.onSnapshot((s) => snaps.push(s))
  cap.onEnd((w) => ends.push(w))
  const fire = (on: EventTarget, type: string, props: Record<string, unknown> = {}) => {
    const e = Object.assign(new Event(type, { cancelable: true }), props)
    on.dispatchEvent(e)
    return e
  }
  const last = (device: string) => snaps.filter((s) => s.device === device).at(-1)!
  /** Run the frames that are due, advancing the clock by `ms` before each. */
  const run = (ms: number, max = 1) => {
    for (let i = 0; i < max && frames.length; i++) {
      state.t += ms
      frames.shift()!()
    }
  }
  return { cap, win, doc, view, state, snaps, ends, fire, last, run, frames }
}

describe('keyboard and mouse capture', () => {
  it('reads nothing until started, then sends each device at rest first', async () => {
    const r = rig()
    r.fire(r.win, 'keydown', { code: 'KeyW' })
    expect(r.snaps).toEqual([])
    expect(await r.cap.start({ lockTarget: r.view })).toBe('full')
    expect(r.cap.pointerLocked).toBe(true)
    expect(r.snaps.map((s) => s.device)).toEqual(['Keyboard', 'Mouse'])
    expect(r.last('Keyboard').keys).toEqual([])
    expect(r.last('Mouse')).toMatchObject({ keys: [], axes: { Mouse_XAxis: 0, Mouse_YAxis: 0, Mouse_ZAxis: 0 } })
  })

  it('takes keys before the page sees them and names them as Elite does', async () => {
    const r = rig()
    await r.cap.start({ lockTarget: r.view })
    let seen = 0
    r.win.addEventListener('keydown', () => seen++)
    const e = r.fire(r.win, 'keydown', { code: 'KeyW' })
    expect(e.defaultPrevented).toBe(true)
    expect(seen).toBe(0)
    r.fire(r.win, 'keydown', { code: 'ShiftLeft' })
    r.fire(r.win, 'keydown', { code: 'KeyW', repeat: true })
    expect(r.last('Keyboard').keys).toEqual(['Key_LeftShift', 'Key_W'])
    r.fire(r.win, 'keyup', { code: 'KeyW' })
    expect(r.last('Keyboard').keys).toEqual(['Key_LeftShift'])
    // A key the game cannot bind is swallowed and ignored.
    const n = r.snaps.length
    expect(r.fire(r.win, 'keydown', { code: 'MetaLeft' }).defaultPrevented).toBe(true)
    expect(r.snaps.length).toBe(n)
  })

  it('names character keys by what they type: UK by default, the browser layout when known', async () => {
    expect(edKeyForCode('Backslash')).toBe('Key_Hash')
    expect(edKeyForCode('IntlBackslash')).toBe('Key_BackSlash')
    expect(edKeyForCode('Backquote')).toBe('Key_Grave')
    expect(edKeyForCode('Numpad7')).toBe('Key_Numpad_7')
    expect(edKeyForCode('ArrowUp')).toBe('Key_UpArrow')
    expect(edKeyForCode('MetaLeft')).toBeNull()
    // AZERTY: the key in the Q position types "a"; a US keyboard's backslash key types "\".
    const r = rig({ layout: { KeyQ: 'a', Backslash: '\\' } })
    await r.cap.start({ lockTarget: r.view })
    await Promise.resolve()
    r.fire(r.win, 'keydown', { code: 'KeyQ' })
    r.fire(r.win, 'keydown', { code: 'Backslash' })
    expect(r.last('Keyboard').keys).toEqual(['Key_A', 'Key_BackSlash'])
  })

  it('Esc releases: everything is let go, the pointer is freed, and the page never sees the key', async () => {
    const r = rig()
    await r.cap.start({ lockTarget: r.view })
    r.fire(r.win, 'keydown', { code: 'Space' })
    r.fire(r.win, 'mousedown', { button: 0 })
    let seen = 0
    r.win.addEventListener('keydown', () => seen++)
    const e = r.fire(r.win, 'keydown', { code: 'Escape' })
    expect(e.defaultPrevented).toBe(true)
    expect(seen).toBe(0)
    expect(r.ends).toEqual(['escape'])
    expect(r.cap.mode).toBeNull()
    expect(r.doc.pointerLockElement).toBeNull()
    expect(r.last('Keyboard').keys).toEqual([])
    expect(r.last('Mouse').keys).toEqual([])
    // Released means released: later keys belong to the page again.
    const n = r.snaps.length
    expect(r.fire(r.win, 'keydown', { code: 'KeyW' }).defaultPrevented).toBe(false)
    expect(seen).toBe(1)
    expect(r.snaps.length).toBe(n)
  })

  it('ends when the browser drops the pointer lock, the window loses focus or the page is hidden', async () => {
    const a = rig()
    await a.cap.start({ lockTarget: a.view })
    a.doc.pointerLockElement = null
    a.fire(a.doc, 'pointerlockchange')
    expect(a.ends).toEqual(['pointer'])

    const b = rig()
    await b.cap.start({ lockTarget: b.view })
    b.fire(b.win, 'keydown', { code: 'KeyA' })
    b.fire(b.win, 'blur')
    expect(b.ends).toEqual(['blur'])
    expect(b.last('Keyboard').keys).toEqual([])

    const c = rig()
    await c.cap.start({ lockTarget: c.view })
    c.doc.visibilityState = 'hidden'
    c.fire(c.doc, 'visibilitychange')
    expect(c.ends).toEqual(['hidden'])
  })

  it('maps mouse buttons and swallows what clicks would do', async () => {
    const r = rig()
    await r.cap.start({ lockTarget: r.view })
    r.fire(r.win, 'mousedown', { button: 0 })
    r.fire(r.win, 'mousedown', { button: 2 })
    r.fire(r.win, 'mousedown', { button: 3 })
    expect(r.last('Mouse').keys).toEqual(['Mouse_1', 'Mouse_2', 'Mouse_4'])
    r.fire(r.win, 'mouseup', { button: 0 })
    r.fire(r.win, 'mousedown', { button: 1 })
    r.fire(r.win, 'mousedown', { button: 4 })
    expect(r.last('Mouse').keys).toEqual(['Mouse_2', 'Mouse_3', 'Mouse_4', 'Mouse_5'])
    for (const type of ['click', 'auxclick', 'contextmenu', 'dblclick']) expect(r.fire(r.win, type).defaultPrevented).toBe(true)
  })

  it('turns mouse travel into a virtual stick that springs back', async () => {
    const r = rig()
    await r.cap.start({ lockTarget: r.view })
    r.fire(r.win, 'mousemove', { movementX: MOUSE_TRAVEL_PX / 2, movementY: -MOUSE_TRAVEL_PX * 3 })
    r.run(16)
    expect(r.last('Mouse').axes).toMatchObject({ Mouse_XAxis: 0.5, Mouse_YAxis: -1 })
    // One time constant later it has fallen to 1/e of that.
    r.run(MOUSE_RETURN_S * 1000 / 10, 10)
    expect(r.last('Mouse').axes.Mouse_XAxis).toBeCloseTo(0.5 / Math.E, 2)
    r.run(100, 200)
    expect(r.last('Mouse').axes).toMatchObject({ Mouse_XAxis: 0, Mouse_YAxis: 0 })
    expect(r.frames.length).toBe(0)
  })

  it('reports each wheel notch as the wheel axis held over for a moment', async () => {
    const r = rig()
    await r.cap.start({ lockTarget: r.view })
    expect(r.fire(r.win, 'wheel', { deltaY: -100 }).defaultPrevented).toBe(true)
    expect(r.last('Mouse').axes.Mouse_ZAxis).toBe(1)
    r.run(WHEEL_HOLD_MS / 2)
    expect(r.last('Mouse').axes.Mouse_ZAxis).toBe(1)
    r.run(WHEEL_HOLD_MS, 3)
    expect(r.last('Mouse').axes.Mouse_ZAxis).toBe(0)
    r.fire(r.win, 'wheel', { deltaY: 100 })
    expect(r.last('Mouse').axes.Mouse_ZAxis).toBe(-1)
  })

  it('keys mode takes the keyboard only and leaves typing alone', async () => {
    const r = rig()
    expect(await r.cap.start({ mode: 'keys' })).toBe('keys')
    expect(r.snaps.map((s) => s.device)).toEqual(['Keyboard'])
    expect(r.fire(r.win, 'mousedown', { button: 0 }).defaultPrevented).toBe(false)
    r.state.typing = true
    expect(r.fire(r.win, 'keydown', { code: 'KeyL' }).defaultPrevented).toBe(false)
    expect(r.last('Keyboard').keys).toEqual([])
    r.state.typing = false
    r.fire(r.win, 'keydown', { code: 'KeyL' })
    expect(r.last('Keyboard').keys).toEqual(['Key_L'])
    // Esc still releases, even from a field.
    r.state.typing = true
    r.fire(r.win, 'keydown', { code: 'Escape' })
    expect(r.ends).toEqual(['escape'])
  })

  it('falls back to the keyboard alone when the browser refuses the pointer lock', async () => {
    const r = rig({ refuseLock: true })
    expect(await r.cap.start({ lockTarget: r.view })).toBe('keys')
    expect(r.cap.pointerLocked).toBe(false)
    expect(r.fire(r.win, 'mousedown', { button: 0 }).defaultPrevented).toBe(false)
    r.fire(r.win, 'keydown', { code: 'KeyW' })
    expect(r.last('Keyboard').keys).toEqual(['Key_W'])
  })

  it('feeds the same tracker and pose as the stick and throttle', async () => {
    const r = rig()
    await r.cap.start({ lockTarget: r.view })
    const tr = new DeviceTracker('Keyboard')
    tr.step(r.last('Keyboard'), 0)
    r.fire(r.win, 'keydown', { code: 'KeyW' })
    const step = tr.step(r.last('Keyboard'), 10)
    expect(step.pressed).toEqual(['Key_W'])
    expect(step.active).toEqual([{ key: 'Key_W', amount: 1 }])
    const pose = poseFromSnapshot(r.last('Keyboard'))
    expect([...pose.keys]).toEqual(['Key_W'])
    expect(poseFromSnapshot(r.last('Keyboard'), pose)).toBe(pose)

    // A wheel notch is a decisive move of the wheel axis: "wheel up" is its positive half.
    const mouse = new DeviceTracker('Mouse')
    mouse.step(r.last('Mouse'), 0)
    r.fire(r.win, 'wheel', { deltaY: -100 })
    const w = mouse.step(r.last('Mouse'), 10)
    expect(w.decisive).toEqual(['Mouse_ZAxis'])
    expect(w.held).toContain('Pos_Mouse_ZAxis')
  })
})
