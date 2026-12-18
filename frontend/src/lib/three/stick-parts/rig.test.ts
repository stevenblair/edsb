import { A1_LED, A1_MODE_KEY, AXIS_SIGN } from './rig'
import * as THREE from 'three'
import { beforeAll, describe, expect, it } from 'vitest'
import type { DeviceInputState, DeviceLights, DeviceModel, LightLook } from '../types'
import { vkbGladiatorEvo } from '../../devices/vkb-gladiator-evo'

// The model draws its textures on canvases; node has none, so give it inert stand-ins.
beforeAll(() => {
  const ctx = new Proxy({}, { get: () => () => undefined })
  const g = globalThis as Record<string, unknown>
  if (!g.document) g.document = { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) }
  if (!g.ImageData) g.ImageData = class { constructor(public data: unknown, public width: number, public height: number) {} }
})

let build: () => DeviceModel
beforeAll(async () => {
  build = (await import('../stick')).buildStickModel
})

const st = (keys: string[] = [], axes: Record<string, number> = {}): DeviceInputState => ({ keys: new Set(keys), axes })

function settle(m: DeviceModel) {
  let n = 0
  while (m.update!(1 / 60)) if (++n > 600) throw new Error('never settled')
  m.object.updateMatrixWorld(true)
  return n
}
const wp = (o: THREE.Object3D) => o.getWorldPosition(new THREE.Vector3())
const head = (m: DeviceModel) => wp(m.object.getObjectByName('head')!)

function snapshot(m: DeviceModel) {
  m.object.updateMatrixWorld(true)
  return Object.fromEntries(Object.entries(m.controls).map(([id, o]) => [id, wp(o)]))
}

describe('stick rig', () => {
  let m: DeviceModel
  let rest: Record<string, THREE.Vector3>
  let headRest: THREE.Vector3
  beforeAll(() => {
    m = build()
    rest = snapshot(m)
    headRest = head(m)
  })
  const reset = () => {
    m.setInput!(null)
    settle(m)
  }

  it('keeps every control and is still at rest', () => {
    expect(Object.keys(m.controls).sort()).toEqual(vkbGladiatorEvo.controls.map((c) => c.id).sort())
    expect(m.update!(1 / 60)).toBe(false)
    m.setInput!(st())
    expect(m.update!(1 / 60)).toBe(false)
  })

  it('tilts the grip about the gimbal: X right, Y back towards the pilot', () => {
    m.setInput!(st([], { Joy_XAxis: 1 }))
    expect(m.update!(1 / 60)).toBe(true)
    settle(m)
    const h = head(m)
    expect(h.x - headRest.x).toBeGreaterThan(0.5) // ~70 mm at 20 degrees
    expect(h.y).toBeLessThan(headRest.y)
    // a grip-mounted control rides along
    expect(wp(m.controls['hat-a3']).x - rest['hat-a3'].x).toBeGreaterThan(0.4)
    // the base never moves
    expect(wp(m.controls['button-f1']).distanceTo(rest['button-f1'])).toBeLessThan(1e-9)
    m.setInput!(st([], { Joy_YAxis: 1 }))
    settle(m)
    expect(head(m).z - headRest.z).toBeGreaterThan(0.5)
    m.setInput!(st([], { Joy_XAxis: -1, Joy_YAxis: -1 }))
    settle(m)
    // round gate: a full diagonal tilts about 0.7 of the full angle on each axis
    expect(head(m).x).toBeLessThan(headRest.x - 0.3)
    expect(head(m).z).toBeLessThan(headRest.z - 0.3)
    reset()
  })

  it('twists in the direction the rig table gives for +RZ', () => {
    m.setInput!(st([], { Joy_RZAxis: 1 }))
    settle(m)
    // seen from above with the pilot at the bottom, clockwise moves the front (-z) of the grip to
    // the right: the trigger, ahead of the shaft, goes +x. AXIS_SIGN.twist = -1 is anticlockwise.
    const t = wp(m.controls.trigger)
    expect((t.x - rest.trigger.x) * AXIS_SIGN.twist).toBeGreaterThan(0.05)
    reset()
  })

  it('pulls the trigger further on stage 2 than on stage 1', () => {
    m.setInput!(st(['Joy_1']))
    settle(m)
    const s1 = wp(m.controls.trigger)
    m.setInput!(st(['Joy_1', 'Joy_2']))
    settle(m)
    const s2 = wp(m.controls.trigger)
    expect(s1.z).toBeGreaterThan(rest.trigger.z)
    expect(s2.z).toBeGreaterThan(s1.z)
    reset()
  })

  it('presses buttons inward along their normal', () => {
    for (const [id, k] of [
      ['button-a2', 'Joy_3'],
      ['button-b1', 'Joy_4'],
      ['button-f1', 'Joy_27'],
    ] as const) {
      const o = m.controls[id]
      const n = new THREE.Vector3(0, 1, 0).transformDirection(o.matrixWorld)
      m.setInput!(st([k]))
      settle(m)
      const d = wp(o).sub(rest[id])
      expect(d.dot(n)).toBeLessThan(-0.01) // 1.5 mm = 0.015 units
      expect(d.length()).toBeCloseTo(0.015, 4)
      reset()
    }
  })

  it('tilts hats towards the pressed direction', () => {
    const o = m.controls['hat-a3']
    m.object.updateMatrixWorld(true)
    const upDir = new THREE.Vector3(0, 0, 1).transformDirection(o.matrixWorld)
    m.setInput!(st(['Joy_6'])) // A3 Up
    settle(m)
    expect(wp(o).sub(rest['hat-a3']).dot(upDir)).toBeGreaterThan(0)
    m.setInput!(st(['Joy_7'])) // A3 Right: towards the pilot's right (+x on the faceplate)
    settle(m)
    expect(wp(o).x).toBeGreaterThan(rest['hat-a3'].x)
    reset()
  })

  describe('A1 (hat in normal mode, analogue ministick in the alternate mode)', () => {
    // values recorded from the real stick: both ministick axes rest a hair off centre
    const REST = { Joy_RXAxis: 0.001, Joy_RYAxis: 0.001 }
    const upOf = () => {
      m.object.updateMatrixWorld(true)
      return new THREE.Vector3(0, 0, 1).transformDirection(m.controls['hat-a1'].matrixWorld)
    }
    const moved = () => wp(m.controls['hat-a1']).sub(rest['hat-a1'])
    const led = () => (m.object.getObjectByName('led-dot') as THREE.Mesh).material as THREE.MeshStandardMaterial

    it('tilts up for the hat Up direction even though the axes rest slightly off zero', () => {
      const up = upOf()
      m.setInput!(st(['Joy_POV1Up'], REST))
      settle(m)
      expect(moved().dot(up)).toBeGreaterThan(0)
      m.setInput!(st(['Joy_POV1Down'], REST))
      settle(m)
      expect(moved().dot(up)).toBeLessThan(0)
      reset()
    })

    it('tilts up when the analogue Y axis goes to its maximum (a push up on the real stick)', () => {
      const up = upOf()
      m.setInput!(st([], { Joy_RXAxis: 0.001, Joy_RYAxis: 1 }))
      settle(m)
      expect(moved().dot(up)).toBeGreaterThan(0)
      m.setInput!(st([], { Joy_RXAxis: 1, Joy_RYAxis: 0.001 }))
      settle(m)
      expect(wp(m.controls['hat-a1']).x).toBeGreaterThan(rest['hat-a1'].x)
      reset()
    })

    it('lights the mode LED on a click, and from what A1 sends', () => {
      const off = 0
      const halo = () => m.object.getObjectByName('led-halo')!
      m.setInput!(st([], REST))
      settle(m)
      expect(led().emissiveIntensity).toBe(off)
      expect(halo().visible).toBe(false)

      // the capture latches each click: the key flips, and every flip is one click
      m.setInput!(st([A1_MODE_KEY], REST)) // first click: alternate mode
      settle(m)
      expect(led().emissiveIntensity).toBe(A1_LED.intensity)
      expect(halo().visible).toBe(true)
      m.setInput!(st([A1_MODE_KEY], REST)) // nothing changed: stays lit
      settle(m)
      expect(led().emissiveIntensity).toBe(A1_LED.intensity)
      m.setInput!(st([], REST)) // second click: back to normal
      settle(m)
      expect(led().emissiveIntensity).toBe(off)
      m.setInput!(st([A1_MODE_KEY], REST)) // third click: alternate again
      settle(m)
      expect(led().emissiveIntensity).toBe(A1_LED.intensity)

      m.setInput!(st(['Joy_POV1Left'], REST)) // a hat direction can only come from normal mode
      settle(m)
      expect(led().emissiveIntensity).toBe(off)

      m.setInput!(st([], { Joy_RXAxis: -0.8, Joy_RYAxis: 0 })) // ministick movement: alternate mode
      settle(m)
      expect(led().emissiveIntensity).toBe(A1_LED.intensity)

      m.setInput!(null)
      settle(m)
      expect(led().emissiveIntensity).toBe(off)
      reset()
    })
  })

  it('rotates En1 (right wheel) one detent per rising edge of Joy_23/24, accumulating', () => {
    const wheel = m.controls.en1.getObjectByName('en1-wheel')!
    const q0 = wheel.quaternion.clone()
    const deg = (d: number) => THREE.MathUtils.degToRad(d)
    m.setInput!(st(['Joy_23']))
    m.setInput!(st(['Joy_23'])) // held: no new click
    settle(m)
    expect(wheel.quaternion.angleTo(q0)).toBeCloseTo(deg(15), 4)
    m.setInput!(st())
    m.setInput!(st(['Joy_23']))
    m.setInput!(st())
    settle(m)
    expect(wheel.quaternion.angleTo(q0)).toBeCloseTo(deg(30), 4)
    m.setInput!(st(['Joy_24']))
    settle(m)
    expect(wheel.quaternion.angleTo(q0)).toBeCloseTo(deg(15), 4)
    // Sw1's keys do not turn the wheel
    m.setInput!(st(['Joy_25']))
    m.setInput!(st(['Joy_26']))
    settle(m)
    expect(wheel.quaternion.angleTo(q0)).toBeCloseTo(deg(15), 4)
    // the anchor stays on the front of the wheel, which is the pilot's right of the pod
    expect(wp(m.controls.en1).distanceTo(rest.en1)).toBeLessThan(1e-9)
    expect(rest.en1.x).toBeGreaterThan(0)
    reset()
  })

  it('moves the base wheel paddle down for +Z and the Sw1 rocker (left) with Joy_25/26', () => {
    const paddle = m.controls['throttle-lever'].getObjectByName('throttle-paddle')!
    m.object.updateMatrixWorld(true)
    const p0 = wp(paddle)
    m.setInput!(st([], { Joy_ZAxis: 1 }))
    settle(m)
    expect(wp(paddle).y).toBeLessThan(p0.y)
    reset()
    expect(rest.sw1.x).toBeLessThan(0)
    const tab = m.controls.sw1.getObjectByName('sw1-tab')!
    const t0 = wp(tab)
    m.setInput!(st(['Joy_25']))
    settle(m)
    expect(wp(tab).y).toBeGreaterThan(t0.y)
    m.setInput!(st(['Joy_26']))
    settle(m)
    expect(wp(tab).y).toBeLessThan(t0.y)
    m.setInput!(st(['Joy_23', 'Joy_24']))
    settle(m)
    expect(wp(tab).distanceTo(t0)).toBeLessThan(1e-9)
    reset()
  })

  it('returns everything to rest on null, without NaN', () => {
    const all = [
      'Joy_1', 'Joy_2', 'Joy_3', 'Joy_4', 'Joy_5', 'Joy_6', 'Joy_7', 'Joy_10', 'Joy_11', 'Joy_14', 'Joy_17', 'Joy_20', 'Joy_21',
      'Joy_23', 'Joy_25', 'Joy_27', 'Joy_28', 'Joy_29', 'Joy_POV1Up',
    ]
    m.setInput!(st(all, { Joy_XAxis: 0.7, Joy_YAxis: -0.4, Joy_RZAxis: 0.9, Joy_ZAxis: -0.354, Joy_RXAxis: 0.5, Joy_RYAxis: NaN }))
    settle(m)
    m.object.traverse((o) => {
      for (const v of [o.position.x, o.position.y, o.position.z, o.quaternion.w]) expect(Number.isFinite(v)).toBe(true)
    })
    m.setInput!(null)
    settle(m)
    expect(m.update!(1 / 60)).toBe(false)
    const now = snapshot(m)
    for (const id of Object.keys(rest)) expect(now[id].distanceTo(rest[id])).toBeLessThan(1e-6)
  })
})

describe('stick lights (Settings: Lights and vibration)', () => {
  const REST_A1 = { Joy_RXAxis: 0.001, Joy_RYAxis: 0.001 }
  const lights = (o: Partial<Record<'base' | 'rgb' | 'hat', { look: LightLook; color: string }>> = {}): DeviceLights => ({
    stick: { base: { look: 'own', color: '#0000ff' }, rgb: { look: 'own', color: '#ff8a1f' }, hat: { look: 'own', color: '#ff0000' }, ...o },
    throttle: { backlight: null, aa: null, ag: null },
  })
  const lamp = (m: DeviceModel, name: string) => {
    const meshes: THREE.Mesh[] = []
    m.object.traverse((o) => {
      if (o.name === name && (o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh)
    })
    return meshes.sort((a, b) => wp(a).x - wp(b).x)
  }
  const lit = (mesh: THREE.Mesh) => {
    const mat = mesh.material as THREE.MeshStandardMaterial
    return mat.emissiveIntensity === 1 && mat.color.getHex() === 0 && mesh.children.some((c) => c.name.endsWith('halo') && c.visible)
  }
  const glowOf = (mesh: THREE.Mesh) => (mesh.material as THREE.MeshStandardMaterial).emissive

  it('lights the grip light in its colour, and leaves it as modelled when left to the stick', () => {
    const m = build()
    const [slot] = lamp(m, 'led-slot')
    m.setLights!(lights({ rgb: { look: 'on', color: '#ff0000' } }))
    settle(m)
    expect(lit(slot)).toBe(true)
    expect(glowOf(slot).r).toBeGreaterThan(0.5)
    expect(glowOf(slot).g + glowOf(slot).b).toBe(0)
    m.setLights!(lights())
    settle(m)
    expect(lit(slot)).toBe(false)
  })

  it('shows the base light on its two elements: red left of F1, blue right of it', () => {
    const m = build()
    const [left, right] = lamp(m, 'pod-led')
    m.setLights!(lights({ base: { look: 'on', color: '#0000ff' } }))
    settle(m)
    expect([lit(left), lit(right)]).toEqual([false, true])
    m.setLights!(lights({ base: { look: 'on', color: '#ff0000' } }))
    settle(m)
    expect([lit(left), lit(right)]).toEqual([true, false])
    expect(glowOf(left).r).toBeGreaterThan(0.5)
    m.setLights!(lights({ base: { look: 'on', color: '#ff00ff' } }))
    settle(m)
    expect([lit(left), lit(right)]).toEqual([true, true])
    m.setLights!(lights({ base: { look: 'off', color: '#ff00ff' } }))
    settle(m)
    expect([lit(left), lit(right)]).toEqual([false, false])
  })

  it('A1 light: set on or off it overrides the mode; left to the stick it follows the mode', () => {
    const m = build()
    const [dot] = lamp(m, 'led-dot')
    m.setInput!(st([A1_MODE_KEY], REST_A1)) // alternate mode: lit by the stick itself
    settle(m)
    expect(lit(dot)).toBe(true)
    m.setLights!(lights({ hat: { look: 'off', color: '#ff0000' } }))
    settle(m)
    expect(lit(dot)).toBe(false)
    m.setLights!(lights({ hat: { look: 'own', color: '#ff0000' } }))
    settle(m)
    expect(lit(dot)).toBe(true)
  })

  it('blinks a blinking light, and keeps the viewer drawing while it does', () => {
    const m = build()
    const [slot] = lamp(m, 'led-slot')
    m.setLights!(lights({ rgb: { look: 'slow', color: '#00ff00' } }))
    const seen = new Set<boolean>()
    for (let i = 0; i < 90; i++) {
      expect(m.update!(1 / 60)).toBe(true)
      seen.add(lit(slot))
    }
    expect([...seen].sort()).toEqual([false, true])
    m.setLights!(lights({ rgb: { look: 'on', color: '#00ff00' } }))
    settle(m)
    expect(lit(slot)).toBe(true)
  })
})
