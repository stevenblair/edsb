// WinWing Orion Throttle Base II + F-15EX ("StrikeAce EX") split grips L + R, modelled procedurally
// from the author's photos, the official T2 base manual and the Joystick Diagrams line art.
// Contract: see ./types.ts (100 mm = 1 unit, Y up, standing on y = 0, front towards -Z).
// Parts are built in millimetres under an inner group scaled by 0.01; see throttle-parts/plan.ts.
// Moving parts (levers, toggles, hats, knobs, buttons) are driven by throttle-parts/rig.ts, whose RIG
// table holds every direction and travel.
import * as THREE from 'three'
import type { DeviceLights, DeviceModel } from './types'
import { BACKLIGHT_GREEN, Kit } from './throttle-parts/parts'
import { U } from './throttle-parts/plan'
import { buildBody } from './throttle-parts/body'
import { buildGrips } from './throttle-parts/grips'
import { createRig } from './throttle-parts/rig'

/** The panel backlight's LEDs switch off below this (the hardware's own cut-off). */
export const BACKLIGHT_CUTOFF = 0.03

/**
 * How the backlight looks at a setting (0..255, null: not set from here, shown unlit): whether it
 * is on, the legends' brightness (0..1 of full) and the strength of the glow round them, which
 * only builds up in the upper half. Brightness follows the setting closely, as the LEDs do.
 */
export function backlightLook(value: number | null): { on: boolean; brightness: number; halo: number; buttons: number } {
  const level = value === null ? 0 : Math.max(0, Math.min(1, value / 255))
  const bright = (l: number) => 0.1 + 0.9 * l ** 0.8
  // A/A and A/G are dimmed by the same setting, but their own switches turn them off, not the
  // cut-off: below it they stay at the lowest level. Not set from here: full.
  const buttons = value === null ? 1 : bright(Math.max(level, BACKLIGHT_CUTOFF))
  if (level < BACKLIGHT_CUTOFF) return { on: false, brightness: 0, halo: 0, buttons }
  return { on: true, brightness: bright(level), halo: 0.75 * Math.max(0, (level - 0.35) / 0.65) ** 1.4, buttons }
}

export function buildThrottleModel(): DeviceModel {
  const kit = new Kit()
  const object = new THREE.Group()
  object.name = 'winwing-orion2-f15ex'
  const mm = new THREE.Group()
  mm.name = 'mm'
  mm.scale.setScalar(U)
  object.add(mm)

  const body = buildBody(kit)
  const grips = buildGrips(kit)
  mm.add(body.group, grips.group)

  const controls: Record<string, THREE.Object3D> = { ...body.controls, ...grips.controls }
  object.updateMatrixWorld(true)
  // Lights (Settings: Lights and vibration). The backlight shines through every legend and symbol
  // printed on the base and round the lever slots: while it is on, the legends are drawn in dark ink
  // with the light added over them, in the same green as the A/A and A/G legends, so they look
  // alike. Below 3% the hardware switches these LEDs off. A/A and A/G follow the same brightness
  // but only their own switches turn them off. The status indicator and its legend are lit regardless.
  const guides: THREE.MeshStandardMaterial[] = []
  object.traverse((o) => {
    if (o.name === 'light-guide') guides.push((o as THREE.Mesh).material as THREE.MeshStandardMaterial)
  })
  const guideRest = guides[0]?.emissiveIntensity ?? 0
  const setLights = (l: DeviceLights) => {
    const t = l.throttle
    const look = backlightLook(t.backlight)
    const { printed, lit } = body.lights.art
    for (const m of body.lights.panels) {
      const map = look.on && lit ? lit : printed
      if (map && m.map !== map) {
        m.map = map
        m.needsUpdate = true
      }
    }
    const bl = body.lights.backlight
    bl.legend.color.setHex(BACKLIGHT_GREEN).multiplyScalar(look.brightness)
    bl.halo.color.setHex(BACKLIGHT_GREEN).multiplyScalar(look.halo)
    for (const m of bl.meshes) m.visible = m.material === bl.halo ? look.halo > 0 : look.on
    for (const g of guides) g.emissiveIntensity = t.backlight === null ? guideRest : look.on ? 0.7 * look.brightness : 0
    body.lights.aa.set(t.aa === true, look.buttons)
    body.lights.ag.set(t.ag === true, look.buttons)
  }

  const rig = createRig(controls, { leverR: grips.leverR, leverL: grips.leverL, gripR: grips.gripR, gripL: grips.gripL, base: body.group })

  return {
    object,
    controls,
    // Each handle works its lever (right mouse button), as the lever arm does.
    handles: { 'rh-lever': [grips.gripR], 'lh-lever': [grips.gripL] },
    setInput: rig.setInput,
    setLights,
    update(dt: number) {
      const moving = rig.update(dt)
      object.updateMatrixWorld()
      return moving
    },
    dispose() {
      const geos = new Set<THREE.BufferGeometry>()
      const mats = new Set<THREE.Material>()
      const texs = new Set<THREE.Texture>()
      object.traverse((o) => {
        const m = o as THREE.Mesh
        if (!m.isMesh) return
        geos.add(m.geometry)
        for (const mm of Array.isArray(m.material) ? m.material : [m.material]) {
          mats.add(mm)
          const sm = mm as THREE.MeshStandardMaterial
          for (const t of [sm.map, sm.emissiveMap, sm.roughnessMap, sm.normalMap]) if (t) texs.add(t)
        }
      })
      // the artwork not in use at the moment is on no material
      for (const t of [body.lights.art.printed, body.lights.art.lit]) if (t) texs.add(t)
      geos.forEach((g) => g.dispose())
      mats.forEach((m) => m.dispose())
      texs.forEach((t) => t.dispose())
      object.removeFromParent()
    },
  }
}
