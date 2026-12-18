// Keyboard, full size, UK (ISO) layout, graphite: modelled procedurally from
// product photos of the UK keyboard and the published dimensions.
// Contract: see ./types.ts (100 mm = 1 unit, Y up, resting on y = 0, the function row towards -Z).
//
// Built in millimetres under an inner group scaled by 0.01. keyboard-parts/: plan.ts (dimensions and
// frames), geom.ts (outlines, the dished keycap), legends.ts (the printed legends, one shared atlas),
// body.ts (plate, rear bar, feet), keys.ts (one group per key), rig.ts (key travel, legend colours).
import * as THREE from 'three'
import { KEYBOARD_KEYS } from '../devices/keyboard-layout'
import type { DeviceModel } from './types'
import { buildBody } from './keyboard-parts/body'
import { buildKeys, keyHole } from './keyboard-parts/keys'
import { buildLegendAtlas } from './keyboard-parts/legends'
import { U } from './keyboard-parts/plan'
import { createKeyRig } from './keyboard-parts/rig'

export function buildKeyboardModel(): DeviceModel {
  const object = new THREE.Group()
  object.name = 'keyboard'
  const mm = new THREE.Group()
  mm.name = 'mm'
  mm.scale.setScalar(U)
  object.add(mm)

  const body = buildBody(KEYBOARD_KEYS.map(keyHole))
  mm.add(body.group)
  const atlas = buildLegendAtlas(KEYBOARD_KEYS)
  const { parts, controls } = buildKeys(KEYBOARD_KEYS, body.deck, atlas)
  object.updateMatrixWorld(true)
  const rig = createKeyRig(parts)

  return {
    object,
    controls,
    setInput: rig.setInput,
    update: rig.update,
    setTones: rig.setTones,
    dispose() {
      const geos = new Set<THREE.BufferGeometry>()
      const mats = new Set<THREE.Material>()
      const texs = new Set<THREE.Texture>([atlas.texture])
      object.traverse((o) => {
        const m = o as THREE.Mesh
        if (!m.isMesh) return
        geos.add(m.geometry)
        for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
          mats.add(mat)
          const sm = mat as THREE.MeshStandardMaterial
          for (const t of [sm.map, sm.alphaMap, sm.roughnessMap, sm.normalMap]) if (t) texs.add(t)
        }
      })
      geos.forEach((g) => g.dispose())
      mats.forEach((m) => m.dispose())
      texs.forEach((t) => t.dispose())
      object.removeFromParent()
    },
  }
}
