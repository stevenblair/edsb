import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { winwingOrion2F15ex as def } from '../../devices/winwing-orion2-f15ex'
import { buildThrottleModel } from '../throttle'
import type { DeviceInputState, DeviceModel } from '../types'
import { probeScreenDirs } from './probe'

const W = 1600
const H = 1000

/** A camera looking at `target` from `from` (world). */
function cameraAt(from: THREE.Vector3, target: THREE.Vector3): THREE.PerspectiveCamera {
  const cam = new THREE.PerspectiveCamera(35, W / H, 0.01, 100)
  cam.position.copy(from)
  cam.lookAt(target)
  cam.updateMatrixWorld()
  return cam
}

function settle(m: DeviceModel, s: DeviceInputState | null): void {
  m.setInput!(s)
  while (m.update!(0.05));
}

/** The top of the moving part of a control, as if grabbed there. */
function grab(m: DeviceModel, id: string, name: string) {
  const part = m.controls[id].getObjectByName(name)
  if (!part) throw new Error(`${id} has no ${name}`)
  const box = new THREE.Box3().setFromObject(part)
  return { object: part, point: box.getCenter(new THREE.Vector3()).setY(box.max.y) }
}

describe('which way a grabbed part moves on screen', () => {
  const m = buildThrottleModel()
  m.object.updateMatrixWorld(true)
  const centre = new THREE.Box3().setFromObject(m.object).getCenter(new THREE.Vector3())
  // Model frame: z towards the pilot, x to the pilot's right.
  const fromSeat = cameraAt(centre.clone().add(new THREE.Vector3(0, 3, 4)), centre)
  const fromRight = cameraAt(centre.clone().add(new THREE.Vector3(5, 3, 0)), centre)
  const probe = (id: string, part: string, camera: THREE.Camera, state: DeviceInputState | null = null) =>
    probeScreenDirs({ model: m, def, control: def.controls.find((c) => c.id === id)!, state, grab: grab(m, id, part), part: m.controls[id], camera, width: W, height: H })

  it('from the seat: forward is up the screen', () => {
    settle(m, null)
    const flap = probe('flap', 'bat', fromSeat)
    // AUTO (↑) is forward: up the screen.
    expect(flap.Joy_77.y).toBeLessThan(-0.8)
    expect(flap.Joy_79.y).toBeGreaterThan(0.8)
    // The Slider's + is its fin aft, towards the pilot: down the screen.
    const slider = probe('slider', 'swing', fromSeat)
    expect(slider.Joy_UAxis.y).toBeGreaterThan(0.8)
  })

  it('from the right: forward is to the right of the screen, so the drag goes across', () => {
    settle(m, null)
    expect(probe('flap', 'bat', fromRight).Joy_77.x).toBeGreaterThan(0.8)
    expect(probe('slider', 'swing', fromRight).Joy_UAxis.x).toBeLessThan(-0.8)
  })

  it('goes by the part that moves when the point grabbed does not (a switch collar), or with none grabbed', () => {
    settle(m, null)
    const flap = def.controls.find((c) => c.id === 'flap')!
    const still = { object: m.controls.flap, point: m.controls.flap.getWorldPosition(new THREE.Vector3()) }
    const fromCollar = probeScreenDirs({ model: m, def, control: flap, state: null, grab: still, part: m.controls.flap, camera: fromSeat, width: W, height: H })
    expect(fromCollar.Joy_77.y).toBeLessThan(-0.8)
    const none = probeScreenDirs({ model: m, def, control: flap, state: null, part: m.controls.flap, camera: fromRight, width: W, height: H })
    expect(none.Joy_77.x).toBeGreaterThan(0.8)
  })

  it('puts the model back as it was', () => {
    const s: DeviceInputState = { keys: new Set(['Joy_78']), axes: { Joy_UAxis: 0.4 } }
    settle(m, s)
    const before = new Map<THREE.Object3D, THREE.Matrix4>()
    m.object.traverse((o) => before.set(o, o.matrixWorld.clone()))
    probe('slider', 'swing', fromRight, s)
    probe('flap', 'bat', fromRight, s)
    m.object.updateMatrixWorld(true)
    m.object.traverse((o) => expect(o.matrixWorld.equals(before.get(o)!)).toBe(true))
  })

  it('leaves out a motion straight at the camera, and clicking knobs', () => {
    settle(m, null)
    // Looking straight down the slot from in front: the fin comes at the camera.
    const slot = m.controls.slider.getWorldPosition(new THREE.Vector3())
    const along = cameraAt(slot.clone().add(new THREE.Vector3(0, 0.05, -4)), slot)
    expect(probe('slider', 'swing', along).Joy_UAxis).toBeUndefined()
    expect(probeScreenDirs({ model: m, def, control: def.controls.find((c) => c.id === 'hdg')!, state: null, grab: grab(m, 'hdg', 'knob'), part: m.controls.hdg, camera: fromSeat, width: W, height: H })).toEqual({})
  })
})
