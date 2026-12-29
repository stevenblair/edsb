// The VKB STECS throttles: one base, with the ATEM and STEM panels the size has and either grip
// (devices/vkb-stecs.ts STECS_VARIANTS). Contract: see ./types.ts. Built in millimetres with the
// levers' axle at z = 0, then centred on its plate and scaled.
import * as THREE from 'three'
import { hasAtem, hasStem, STECS_VARIANTS } from '../devices/vkb-stecs'
import type { DeviceDef } from '../devices/types'
import { buildModernGrip, buildSpaceGrip } from './stecs-parts/grips'
import { StecsKit } from './stecs-parts/kit'
import { buildAtem, buildBase, buildStemFlat, buildStemRaised } from './stecs-parts/panels'
import { StecsRig } from './stecs-parts/rig'
import type { DeviceModel } from './types'

export function buildStecsModel(def: DeviceDef): DeviceModel {
  const { grip, size, hand } = STECS_VARIANTS[def.id]
  const object = new THREE.Group()
  object.name = `vkb-stecs-${grip}-${size}-${hand}`
  const mm = new THREE.Group()
  mm.name = 'mm'
  mm.scale.setScalar(0.01)
  object.add(mm)
  const body = new THREE.Group()
  mm.add(body)

  const controls: Record<string, THREE.Object3D> = {}
  const rig = new StecsRig(def)
  const b = { kit: new StecsKit(), rig, controls }
  buildBase(b, body, size, hand)
  if (hasAtem(size)) buildAtem(b, body)
  if (hasStem(size)) (size === 'max' ? buildStemRaised : buildStemFlat)(b, body)
  const { handles } = grip === 'space' ? buildSpaceGrip(b, body, hand) : buildModernGrip(b, body, size)

  // Centred front to back on what stands on the desk (the levers, upright, never reach past it).
  object.updateMatrixWorld(true)
  const box = new THREE.Box3().setFromObject(object)
  body.position.z = -((box.min.z + box.max.z) / 2) * 100
  object.updateMatrixWorld(true)

  return {
    object,
    controls,
    handles,
    setInput: (s) => rig.setInput(s),
    update(dt) {
      const moving = rig.update(dt)
      object.updateMatrixWorld()
      return moving
    },
    dispose() {
      const seen = new Set<{ dispose(): void }>()
      object.traverse((o) => {
        const m = o as THREE.Mesh
        if (!m.isMesh) return
        const s = m.material as THREE.MeshStandardMaterial
        for (const x of [m.geometry, s, s.map, s.roughnessMap, s.normalMap]) if (x) seen.add(x)
      })
      seen.forEach((x) => x.dispose())
      object.removeFromParent()
    },
  }
}
