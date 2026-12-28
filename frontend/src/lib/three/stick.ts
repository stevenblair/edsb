// Procedural model of the VKB Gladiator NXT EVO, right hand, Space Combat Grip Premium, on the
// NXT EVO base. Modelled in millimetres in stick-parts/ (x right as the pilot sees it, y up,
// +z towards the pilot) and scaled here to 100 mm = 1 unit: Y up, standing on y = 0, the side away
// from the pilot towards -Z, the gimbal on x = z = 0.
import * as THREE from 'three'
import type { DeviceModel } from './types'
import { BASE_COLLAR_TOP, buildBase } from './stick-parts/base'
import { OMNI_SEAT_Y, buildGrip } from './stick-parts/grip'
import { makeMats } from './stick-parts/kit'
import { buildOmniAdapter, omniSeat } from './stick-parts/omni'
import { rigStick } from './stick-parts/rig'
import { mirrorInput, type MirrorTable } from './mirror'

/**
 * The left-hand grip is the mirror image of the right-hand one on the same base, so only the grip
 * is mirrored. The gimbal and twist turn it in the base's frame, so the stick's own axes keep
 * their directions. Inside the grip, a hat's Right and Left would tilt the wrong way and the A1
 * ministick's X axis would be reversed: these are swapped back, so Right still tilts to the right.
 */
export const LEFT_GRIP_MIRROR: MirrorTable = {
  keys: [
    ['Joy_7', 'Joy_9'], // A3 right / left
    ['Joy_12', 'Joy_14'], // A4
    ['Joy_17', 'Joy_19'], // C1
    ['Joy_POV1Right', 'Joy_POV1Left'], // A1 as a hat
  ],
  axes: ['Joy_RXAxis'], // A1 as a ministick
}

export interface StickOptions {
  leftHand?: boolean
  /** The Omni Throttle: the grip on VKB's adapter, lying back across the base, instead of upright. */
  omni?: boolean
}

export function buildStickModel(opts: StickOptions = {}): DeviceModel {
  const mats = makeMats()
  const controls: Record<string, THREE.Object3D> = {}
  const object = new THREE.Group()
  object.name = `vkb-gladiator-nxt-evo${opts.omni ? '-omni' : ''}${opts.leftHand ? '-left' : ''}`
  const mm = new THREE.Group()
  mm.name = 'stick-mm'
  mm.scale.setScalar(0.01)
  object.add(mm)
  mm.add(buildBase(mats, controls))
  const grip = buildGrip(mats, controls, { omni: opts.omni })
  if (opts.leftHand) grip.scale.x = -1
  let seat: THREE.Group | undefined
  if (opts.omni) {
    // The adapter moves with the shaft, so it belongs to the same control: working either works X/Y.
    const adapter = buildOmniAdapter(mats)
    if (opts.leftHand) adapter.scale.x = -1
    const shaft = controls['stick-xy']
    adapter.position.copy(shaft.position).negate()
    shaft.add(adapter)
    const at = omniSeat(!!opts.leftHand)
    seat = new THREE.Group()
    seat.name = 'omni-seat'
    seat.position.copy(at.position)
    seat.quaternion.copy(at.quaternion)
    grip.position.y = -OMNI_SEAT_Y
    seat.add(grip)
    mm.add(seat)
  } else {
    // the grip model's clamp sits at y ~101 mm; lower it onto the base's gimbal collar
    grip.position.y = BASE_COLLAR_TOP + 12 - 101
    mm.add(grip)
  }
  // moving parts: grip on the gimbal, controls on their hinges (stick-parts/rig.ts)
  const rig = rigStick(mm, grip, controls, seat)
  object.updateMatrixWorld(true)

  const dispose = () => {
    const geos = new Set<THREE.BufferGeometry>()
    const materials = new Set<THREE.Material>()
    object.traverse((o) => {
      const m = o as THREE.Mesh
      if (!m.isMesh) return
      geos.add(m.geometry)
      for (const mat of Array.isArray(m.material) ? m.material : [m.material]) materials.add(mat)
    })
    for (const v of Object.values(mats)) if (v instanceof THREE.Material) materials.add(v)
    const textures = new Set<THREE.Texture>(Object.values(mats.maps))
    for (const mat of materials) for (const v of Object.values(mat)) if (v instanceof THREE.Texture) textures.add(v)
    geos.forEach((g) => g.dispose())
    materials.forEach((m) => m.dispose())
    textures.forEach((t) => t.dispose())
  }

  const setInput = opts.leftHand ? (s: Parameters<typeof rig.setInput>[0]) => rig.setInput(mirrorInput(LEFT_GRIP_MIRROR, s)) : rig.setInput
  // The grip itself works the stick (right mouse button), as the gimbal does.
  return { object, controls, handles: { 'stick-xy': [grip] }, setInput, update: rig.update, setLights: rig.setLights, dispose }
}
