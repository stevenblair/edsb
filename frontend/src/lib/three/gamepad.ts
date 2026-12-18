// Procedural model of the Xbox 360 controller, the standard black one. Modelled in millimetres in
// gamepad-parts/ (x to the player's right, y up, +z towards the player) and scaled here to
// 100 mm = 1 unit: Y up, resting on y = 0, the bumpers and triggers towards -Z, centred on x = z = 0.
import * as THREE from 'three'
import type { DeviceInputState, DeviceModel } from './types'
import { buildParts, makeMats, type PadMats, type PadParts } from './gamepad-parts/parts'
import { rigPad } from './gamepad-parts/rig'

export function buildGamepadModel(): DeviceModel {
  const mats = makeMats()
  return assemblePad('gamepad', buildParts(mats), mats)
}

/** A pad's parts as a model: scaled from mm, centred, on the floor, moved by the pad rig. */
export function assemblePad(name: string, parts: PadParts, mats: PadMats): DeviceModel {
  const object = new THREE.Group()
  object.name = name
  // The whole pad tilts about its middle as the real one is held (a motion sensor's, DeviceInputState.tilt).
  const tilt = new THREE.Group()
  tilt.name = `${name}-tilt`
  object.add(tilt)
  const mm = new THREE.Group()
  mm.name = `${name}-mm`
  mm.scale.setScalar(0.01)
  tilt.add(mm)

  mm.add(parts.body)
  // Centre it on x = z = 0 and stand it on y = 0, whatever the shell's numbers.
  mm.updateMatrixWorld(true)
  const box = new THREE.Box3().setFromObject(parts.body)
  parts.body.position.set(-(box.min.x + box.max.x) / 2 / 0.01, -box.min.y / 0.01, -(box.min.z + box.max.z) / 2 / 0.01)
  const mid = (box.max.y - box.min.y) / 2
  tilt.position.y = mid
  mm.position.y = -mid
  const rig = rigPad(parts)
  object.updateMatrixWorld(true)

  const target = new THREE.Quaternion()
  const setInput = (state: DeviceInputState | null) => {
    const q = state?.tilt
    if (q) target.set(q[0], q[1], q[2], q[3]).normalize()
    else target.identity()
    rig.setInput(state)
  }
  const update = (dt: number) => {
    const moving = rig.update(dt)
    const angle = tilt.quaternion.angleTo(target)
    if (angle < 1e-4) {
      if (angle > 0) tilt.quaternion.copy(target)
      return moving
    }
    // Readings arrive about 60 times a second; ease between them so the turn is smooth.
    tilt.quaternion.slerp(target, 1 - Math.exp(-dt * 25))
    return true
  }

  const dispose = () => {
    const geos = new Set<THREE.BufferGeometry>()
    const materials = new Set<THREE.Material>()
    object.traverse((o) => {
      const m = o as THREE.Mesh
      if (!m.isMesh) return
      geos.add(m.geometry)
      if (m.userData.hitGeometry) geos.add(m.userData.hitGeometry as THREE.BufferGeometry)
      for (const mat of Array.isArray(m.material) ? m.material : [m.material]) materials.add(mat)
    })
    geos.forEach((g) => g.dispose())
    materials.forEach((m) => m.dispose())
    mats.textures.forEach((t) => t.dispose())
  }

  // The Guide (Steam) button, and other parts that are no control (the Steam Controller's Quick
  // Access button), press with the right mouse button as their state keys (DeviceDef.stateKeys).
  const handles: Record<string, THREE.Object3D[]> = { 'state:GamePad_Guide': [parts.guide] }
  for (const p of parts.presses ?? []) if (p.obj) handles[`state:${p.key}`] = [p.obj]
  return { object, controls: parts.controls, handles, setInput, update, dispose }
}
