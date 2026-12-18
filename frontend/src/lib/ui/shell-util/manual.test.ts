import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { app } from '../../app/store.svelte'
import { ControlIndex } from '../../three/viewer/picking'
import { actuate } from './manual'

const THROTTLE = '4098BD64'
const axes = () => app.input.poses[THROTTLE]?.axes ?? {}

describe('the throttle levers, worked on the model with the right mouse button', () => {
  afterEach(() => {
    app.leversLocked = true
  })

  it('move together while locked (the default), and alone when not', () => {
    expect(app.leversLocked).toBe(true)
    const r = { deviceId: THROTTLE, controlId: 'rh-lever' }
    actuate(r, 'down', 0, 0)
    actuate(r, 'move', 0, -45) // pushed forward half way from idle
    app.input.flush(1000)
    expect(axes().Joy_RXAxis).toBe(0.5)
    expect(axes().Joy_RYAxis).toBe(0.5)
    actuate(r, 'up', 0, 0)
    app.input.flush(1100)
    // Left where they were let go, both.
    expect(axes().Joy_RYAxis).toBe(0.5)

    app.leversLocked = false
    const l = { deviceId: THROTTLE, controlId: 'lh-lever' }
    actuate(l, 'down', 0, 0)
    actuate(l, 'move', 0, -45)
    app.input.flush(1200)
    actuate(l, 'up', 0, 0)
    app.input.flush(1300)
    expect(axes().Joy_RYAxis).toBe(0) // from 0.5, another half forward
    expect(axes().Joy_RXAxis).toBe(0.5) // the right lever stayed
  })

  it('go into reverse together while locked: both OFF keys', () => {
    const keys = () => [...(app.input.poses[THROTTLE]?.keys ?? [])].filter((k) => /^Joy_(1|2|112|113)$/.test(k)).sort()
    const r = { deviceId: THROTTLE, controlId: 'rh-lever' }
    // Back to idle, then on past it.
    actuate(r, 'down', 0, 0)
    actuate(r, 'move', 0, 200)
    actuate(r, 'up', 0, 0)
    app.input.flush(4000)
    expect(keys()).toEqual(['Joy_1', 'Joy_2'])
    expect(axes().Joy_RXAxis).toBe(1)
    expect(axes().Joy_RYAxis).toBe(1)
    // Pushed right through: out of reverse and into turbo, both levers.
    actuate(r, 'down', 0, 0)
    actuate(r, 'move', 0, -500)
    actuate(r, 'up', 0, 0)
    app.input.flush(4100)
    expect(keys()).toEqual(['Joy_112', 'Joy_113'])
    expect(axes().Joy_RYAxis).toBe(-1)
  })
})

describe('a switch with a push', () => {
  it('keeps its position when clicked: the click only pushes', async () => {
    const wing = { deviceId: THROTTLE, controlId: 'wing-fold' }
    const keys = () => [...(app.input.poses[THROTTLE]?.keys ?? [])].filter((k) => /^Joy_(69|70|71|72)$/.test(k))
    // Turned to SPREAD (71) and let go.
    actuate(wing, 'down', 0, 0)
    actuate(wing, 'move', 0, -30)
    actuate(wing, 'up', 0, 0)
    app.input.flush(2000)
    expect(keys()).toEqual(['Joy_71'])
    // A quick click: the push (72) comes and goes; SPREAD stays.
    actuate(wing, 'down', 0, 0)
    actuate(wing, 'up', 0, 0)
    app.input.flush(2100)
    expect(keys().sort()).toEqual(['Joy_71', 'Joy_72'])
    await new Promise((r) => setTimeout(r, 200))
    app.input.flush(2400)
    expect(keys()).toEqual(['Joy_71'])
  })
})

describe('a part that only shows a state key', () => {
  it('presses the pad’s Guide button while held, on the model only', async () => {
    const guide = { deviceId: 'GamePad', controlId: 'state:GamePad_Guide' }
    actuate(guide, 'down', 0, 0)
    app.input.flush(3000)
    expect(app.input.poses.GamePad?.keys.has('GamePad_Guide')).toBe(true)
    // Not an input: nothing glows or is logged for it.
    expect(app.input.controls.some((c) => c.deviceId === 'GamePad')).toBe(false)
    await new Promise((r) => setTimeout(r, 100))
    actuate(guide, 'up', 0, 0)
    app.input.flush(3200)
    expect(app.input.poses.GamePad?.keys.has('GamePad_Guide')).toBe(false)
    // A key the device does not have is ignored.
    actuate({ deviceId: 'GamePad', controlId: 'state:Nonsense' }, 'down', 0, 0)
    app.input.flush(3300)
    expect(app.input.poses.GamePad?.keys.has('Nonsense')).toBe(false)
  })
})

describe('the bodies that work a control', () => {
  // The models draw their textures on canvases; node has none, so give them inert stand-ins.
  let models: { stick: () => { handles?: Record<string, unknown> }; throttle: () => { handles?: Record<string, unknown> } }
  beforeAll(async () => {
    const ctx = new Proxy({}, { get: () => () => undefined })
    const g = globalThis as Record<string, unknown>
    if (!g.document) g.document = { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) }
    if (!g.ImageData) g.ImageData = class { constructor(public data: unknown, public width: number, public height: number) {} }
    models = { stick: (await import('../../three/stick')).buildStickModel, throttle: (await import('../../three/throttle')).buildThrottleModel }
  })

  it('the stick grip works X/Y, each throttle handle its lever', () => {
    const stick = models.stick()
    expect(Object.keys(stick.handles ?? {})).toEqual(['stick-xy'])
    const throttle = models.throttle()
    expect(Object.keys(throttle.handles ?? {}).sort()).toEqual(['lh-lever', 'rh-lever'])
  })

  it('picks the handle for the right button, but a control on it still answers for itself', () => {
    // A grip (a handle of "stick-xy") with a button on it.
    const root = new THREE.Group()
    const grip = new THREE.Group()
    const body = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1))
    grip.add(body)
    const button = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.2))
    button.position.set(0, 0, 0.55)
    grip.add(button)
    root.add(grip)
    root.updateMatrixWorld(true)
    const index = new ControlIndex()
    index.set([{ deviceId: 'D', root, controls: { button }, handles: { 'stick-xy': [grip] } }])
    const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 100)
    cam.position.set(0, 0, 5)
    cam.lookAt(0, 0, 0)
    cam.updateMatrixWorld(true)
    // Straight at the button: the button.
    expect(index.pickToOperate(new THREE.Vector2(0, 0), cam)).toEqual({ deviceId: 'D', controlId: 'button' })
    // The grip body beside it: the stick.
    expect(index.pickToOperate(new THREE.Vector2(0.25, 0.25), cam)).toEqual({ deviceId: 'D', controlId: 'stick-xy' })
    // A plain pick (hover, select) never lands on the handle.
    expect(index.pick(new THREE.Vector2(0.25, 0.25), cam)).toBeNull()
  })
})
