// Procedural model of the mouse (graphite), a right-handed mouse: the thumb rest is
// on the user's left. Modelled in millimetres in mouse-parts/ (x to the user's right, y up, +z
// towards the user) and scaled here to 100 mm = 1 unit: Y up, resting on y = 0, the buttons and
// wheel end towards -Z, centred on x = z = 0.
import * as THREE from 'three'
import type { DeviceModel } from './types'
import { buildBody } from './mouse-parts/body'
import { buildControls } from './mouse-parts/controls'
import { makeMats } from './mouse-parts/kit'
import { rigMouse } from './mouse-parts/rig'

export function buildMouseModel(): DeviceModel {
  const mats = makeMats()
  const object = new THREE.Group()
  object.name = 'mouse'
  const mm = new THREE.Group()
  mm.name = 'mouse-mm'
  mm.scale.setScalar(0.01)
  object.add(mm)
  // everything rides on this: it is what slides on the desk
  const slide = new THREE.Group()
  slide.name = 'mouse-slide'
  mm.add(slide)

  const parts = buildControls(mats)
  const body = buildBody(mats, parts.seams)
  const controls: Record<string, THREE.Object3D> = { movement: body.group, ...parts.controls }
  for (const c of Object.values(controls)) slide.add(c)
  // `movement` is the whole body: the viewer tints a selected control's materials, and on this
  // dark shell even a little emissive tint floods the whole mouse with the highlight colour. The
  // outline alone marks it (viewer/highlight.ts, TINT_SCALE_KEY).
  body.group.userData.hvTintScale = 0
  const rig = rigMouse({ slide, controls, hinge: parts.hinge, wheelSpin: parts.wheelSpin })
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
    geos.forEach((g) => g.dispose())
    materials.forEach((m) => m.dispose())
    mats.textures.forEach((t) => t.dispose())
  }

  return { object, controls, setInput: rig.setInput, update: rig.update, dispose }
}
