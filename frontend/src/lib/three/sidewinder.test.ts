import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import type { ShipControls } from '../ship/controls'
import { FSD_CHARGE_S, HYPER_COUNTDOWN_S } from '../ship/sim'
import { FSD_FX, HARDPOINTS, SHIP_SPAN_UNITS, buildShipModel, getShipModel } from './ship'
import { LOUVRE_COUNT, SIDEWINDER_LENGTH, SIDEWINDER_SPAN, buildSidewinderParts, louvres } from './ship-parts/sidewinder'

function controls(over: Partial<Omit<ShipControls, 'held' | 'holdActions'>> & { held?: string[] } = {}): ShipControls {
  const { held = [], ...rest } = over
  return { pitch: 0, roll: 0, yaw: 0, lateral: 0, vertical: 0, ahead: 0, throttle: null, forwardOnly: false, devices: 'test', ...rest, held: new Set(held), holdActions: new Set() }
}
const build = () => buildShipModel('sidewinder')
type Model = ReturnType<typeof build>
function settle(m: Model, max = 2000): number {
  let n = 0
  while (m.update(1 / 60)) if (++n > max) throw new Error('ship never settled')
  return n
}
const run = (m: Model, seconds: number) => {
  for (let t = 0; t < seconds; t += 1 / 60) m.update(1 / 60)
}
const press = (m: Model, action: string) => {
  m.setControls(controls({ held: [action] }))
  m.setControls(controls())
}
const find = (m: Model, name: string) => {
  const out: THREE.Object3D[] = []
  m.object.traverse((o) => {
    if (o.name === name) out.push(o)
  })
  return out
}

describe('Sidewinder model', () => {
  it('has the real ship’s proportions (Frontier: 21.4 m wide, 14.9 m long), drawn a little narrower than the Mandalay', () => {
    const p = buildSidewinderParts()
    const size = p.bounds.getSize(new THREE.Vector3())
    expect(size.x).toBeCloseTo(SIDEWINDER_SPAN, 0)
    // The hull, and the cockpit pod and engines standing a little proud of it.
    expect(size.z).toBeGreaterThan(SIDEWINDER_LENGTH)
    expect(size.z).toBeLessThan(SIDEWINDER_LENGTH + 2)
    // Slimmer than Frontier's overall 5.4 m (which takes in more than the hull): the author's pictures.
    expect(size.y).toBeGreaterThan(3.4)
    expect(size.y).toBeLessThan(5.6)
    // Nose away from the pilot (towards -Z): the cockpit at the back, at the broad end; it tapers to the front.
    const canopy = p.root.getObjectByName('canopy')!
    expect(canopy.getWorldPosition(new THREE.Vector3()).z).toBeGreaterThan(2)
    const hull = p.root.getObjectByName('hull') as THREE.Mesh
    const widthAt = (z: number) => {
      const pos = hull.geometry.getAttribute('position')
      const v = new THREE.Vector3()
      let w = 0
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(hull.matrixWorld)
        if (Math.abs(v.z - z) < 0.05) w = Math.max(w, 2 * Math.abs(v.x))
      }
      return w
    }
    expect(widthAt(SIDEWINDER_LENGTH / 2)).toBeGreaterThan(widthAt(-SIDEWINDER_LENGTH / 2) + 3)
    // A small ship: 85% of the Mandalay's drawn width.
    expect(build().size.x).toBeCloseTo(SHIP_SPAN_UNITS * 0.85, 1)
  })

  it('has its own parts: four engines, two blue thruster ports, two small guns, three legs, two drive vents', () => {
    const p = buildSidewinderParts()
    expect(p.root.name).toBe('sidewinder')
    expect(p.plumes).toHaveLength(4)
    expect(p.wingThrusterHalos).toHaveLength(2)
    expect(p.smallGuns).toHaveLength(2)
    expect(p.mediumGuns).toHaveLength(0)
    expect(p.gear).toHaveLength(3)
    expect(p.fsdVents).toHaveLength(2)
    expect(p.wingEngines).toHaveLength(0)
    // The engines are on the rear face, the guns under the forward half (where the wedge is deep
    // enough to stow them).
    for (const pl of p.plumes) expect(pl.mesh.getWorldPosition(new THREE.Vector3()).z).toBeGreaterThan(SIDEWINDER_LENGTH / 2)
    for (const g of p.smallGuns) expect(g.obj.position.z).toBeLessThan(0)
    // Stowed, the guns are inside the hull; out, below it.
    for (const g of p.smallGuns) {
      expect(g.stowed).toBeGreaterThan(p.bounds.min.y)
      expect(g.out).toBeLessThan(g.stowed)
    }
  })

  it('has four louvres a side running across the side panel, the front one longest (the author’s pictures)', () => {
    const p = buildSidewinderParts()
    const meshes: THREE.Mesh[] = []
    p.root.traverse((o) => {
      if (o.name === 'louvre') meshes.push(o as THREE.Mesh)
    })
    expect(meshes).toHaveLength(2 * LOUVRE_COUNT)
    expect(LOUVRE_COUNT).toBe(4)
    const ls = louvres()
    const len = (l: (typeof ls)[number]) => Math.hypot(l.outer[0] - l.inner[0], l.outer[1] - l.inner[1])
    for (const l of ls) {
      // Across the panel (more out than along), slanting forwards as it goes out (+Z is the front
      // before the hull is turned).
      const across = l.outer[0] - l.inner[0]
      const along = l.outer[1] - l.inner[1]
      expect(across).toBeGreaterThan(Math.abs(along))
      expect(along).toBeGreaterThan(0)
    }
    for (let i = 1; i < ls.length; i++) {
      // Back to front: one behind another, each further forward longer.
      expect(ls[i].outer[1]).toBeGreaterThan(ls[i - 1].outer[1] + 0.8)
      expect(len(ls[i])).toBeGreaterThan(len(ls[i - 1]))
    }
  })

  it('is blocky: a flat middle panel between two flat side panels', () => {
    const p = buildSidewinderParts()
    const hull = p.root.getObjectByName('hull') as THREE.Mesh
    const ray = new THREE.Raycaster()
    const top = (x: number, z: number) => {
      ray.set(new THREE.Vector3(x, 20, z), new THREE.Vector3(0, -1, 0))
      return ray.intersectObject(hull)[0].point.y
    }
    // Across the middle panel, beside the cockpit: level.
    expect(top(-2.5, 0)).toBeCloseTo(top(2.5, 0), 3)
    expect(top(0, 0)).toBeCloseTo(top(2.5, 0), 2)
    // A sharp crease (about 3.7 m out here), then each side panel falls away outwards.
    for (const sx of [1, -1]) {
      expect(top(sx * 3.5, 0)).toBeCloseTo(top(0, 0), 2)
      const [a, b, c] = [4.5, 6.5, 8].map((x) => top(sx * x, 0))
      expect(top(0, 0) - a).toBeGreaterThan(0.1)
      expect(b).toBeLessThan(a - 0.3)
      expect(c).toBeLessThan(b - 0.3)
    }
  })

  it('is built once per kind for the app, apart from the Mandalay', () => {
    expect(getShipModel('sidewinder')).toBe(getShipModel('sidewinder'))
    expect(getShipModel('sidewinder')).not.toBe(getShipModel('mandalay'))
  })
})

describe('Sidewinder behaviour (the same as the Mandalay’s)', () => {
  it('asks for no frames at rest, and leans, drifts and comes back level', () => {
    const m = build()
    settle(m)
    expect(m.update(1 / 60)).toBe(false)
    m.setControls(controls({ pitch: 1, roll: 1, lateral: 1 }))
    settle(m)
    const att = m.object.children[0].children[0]
    expect(att.rotation.x).toBeGreaterThan(0.3)
    expect(m.object.children[0].position.x).toBeGreaterThan(0.2)
    m.setControls(null)
    settle(m)
    expect(att.rotation.x).toBeCloseTo(0, 3)
  })

  it('lowers its gear, runs out its guns and opens its scoop, and fires its guns once they are out', () => {
    const m = build()
    m.setControls(controls())
    m.setControls(controls({ held: ['LandingGearToggle', 'DeployHardpointToggle', 'ToggleCargoScoop'] }))
    m.setControls(controls())
    run(m, HARDPOINTS.deploy + 0.5)
    settle(m)
    expect(find(m, 'gear').every((g) => g.visible && g.scale.y === 1)).toBe(true)
    expect(find(m, 'small-hardpoint').every((g) => g.visible)).toBe(true)
    expect(Math.abs(find(m, 'scoop')[0].rotation.x)).toBeGreaterThan(0.5)
    m.setControls(controls({ held: ['PrimaryFire', 'SecondaryFire'] }))
    m.update(1 / 60)
    expect(find(m, 'secondary-beam').every((b) => b.visible)).toBe(true)
    m.setControls(null)
    settle(m)
    expect(find(m, 'gear').some((g) => g.visible)).toBe(false)
  })

  it('lights its engines with the throttle and boosts', () => {
    const m = build()
    m.setControls(controls({ throttle: 1, forwardOnly: true }))
    settle(m)
    const plumes = find(m, 'plume')
    expect(plumes).toHaveLength(4)
    const len = plumes[0].scale.z
    press(m, 'UseBoostJuice')
    run(m, 0.5)
    expect(plumes[0].scale.z).toBeGreaterThan(len)
  })

  it('raises its vents as the drive charges, streams light in supercruise, and jumps through the tunnel', () => {
    const m = build()
    const rest = find(m, 'fsd-vent').map((v) => v.position.y)
    m.setControls(controls())
    press(m, 'Supercruise')
    run(m, FSD_CHARGE_S * 0.6)
    expect(find(m, 'fsd-vent').every((v, i) => v.position.y > rest[i])).toBe(true)
    run(m, FSD_CHARGE_S + FSD_FX.vent)
    expect(find(m, 'streaks')[0].visible).toBe(true)
    // The streaks stay near the ship at its size: within a few spans of it.
    const streaks = find(m, 'streaks')[0] as THREE.LineSegments
    streaks.geometry.computeBoundingSphere()
    expect(streaks.geometry.boundingSphere!.radius).toBeLessThan(3 * 21.4)
    press(m, 'Supercruise')
    settle(m)
    expect(find(m, 'streaks')[0].visible).toBe(false)
    press(m, 'Hyperspace')
    run(m, FSD_CHARGE_S + HYPER_COUNTDOWN_S + 1)
    expect(find(m, 'streaks')[0].visible).toBe(true)
  })

  it('finishes its one-shot effects', () => {
    const m = build()
    m.setControls(controls())
    for (const a of ['DeployHeatSink', 'FireChaffLauncher', 'UseShieldCell']) press(m, a)
    settle(m)
    expect(find(m, 'flash')[0].visible).toBe(false)
  })
})
