import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import type { ShipControls } from '../ship/controls'
import { FSD_CHARGE_S, HYPER_COUNTDOWN_S } from '../ship/sim'
import { FSD_FX, HARDPOINTS, SHIP_MOTION, SHIP_SPAN_UNITS, WING_ENGINE_SWING, WING_THRUSTER_HOT, buildShipModel } from './ship'
import { FUSELAGE_TAIL_Z, SHIP_LENGTH, SHIP_SPAN, WING_THRUSTER_COLOR, WING_THRUSTER_HALO } from './ship-parts/hull'

function controls(over: Partial<Omit<ShipControls, 'held' | 'holdActions'>> & { held?: string[] } = {}): ShipControls {
  const { held = [], ...rest } = over
  return { pitch: 0, roll: 0, yaw: 0, lateral: 0, vertical: 0, ahead: 0, throttle: null, forwardOnly: false, devices: 'test', ...rest, held: new Set(held), holdActions: new Set() }
}

/** Steps the model until it reports nothing moving; fails if it never settles. */
function settle(m: ReturnType<typeof buildShipModel>, max = 2000): number {
  let n = 0
  while (m.update(1 / 60)) if (++n > max) throw new Error('ship never settled')
  return n
}

const find = (m: ReturnType<typeof buildShipModel>, name: string) => {
  const out: THREE.Object3D[] = []
  m.object.traverse((o) => {
    if (o.name === name) out.push(o)
  })
  return out
}

/** The direction the nose points, in the frame of the model's root. */
function nose(m: ReturnType<typeof buildShipModel>): THREE.Vector3 {
  m.object.updateMatrixWorld(true)
  const hull = find(m, 'mandalay')[0]
  const tip = hull.localToWorld(new THREE.Vector3(0, 0, -10))
  const tail = hull.localToWorld(new THREE.Vector3(0, 0, 10))
  return tip.sub(tail).normalize()
}

/** World height of a point on the hull, x metres to the right of the centreline. */
function wingHeight(m: ReturnType<typeof buildShipModel>, x: number): number {
  m.object.updateMatrixWorld(true)
  return find(m, 'mandalay')[0].localToWorld(new THREE.Vector3(x, 0, 0)).y
}

describe('Mandalay model', () => {
  it('has the real ship’s proportions, nose away from the pilot', () => {
    const m = buildShipModel()
    expect(m.size.x).toBeCloseTo(SHIP_SPAN_UNITS, 1)
    expect(m.size.z / m.size.x).toBeCloseTo(SHIP_LENGTH / SHIP_SPAN, 1)
    expect(m.size.y).toBeLessThan(m.size.z / 2)
    expect(nose(m).z).toBeCloseTo(-1)
  })

  it('has no part ending flush with the fuselage’s tail cap (one plane, two faces: flicker)', () => {
    const m = buildShipModel()
    m.object.updateMatrixWorld(true)
    const hull = find(m, 'mandalay')[0]
    const toHull = hull.matrixWorld.clone().invert()
    const fuselage = new THREE.Box3().setFromObject(find(m, 'fuselage')[0]).applyMatrix4(toHull)
    expect(fuselage.max.z).toBeCloseTo(FUSELAGE_TAIL_Z)
    const flush: string[] = []
    hull.traverse((o) => {
      const mesh = o as THREE.Mesh
      if (!mesh.isMesh || mesh.name === 'fuselage') return
      const b = new THREE.Box3().setFromObject(mesh).applyMatrix4(toHull)
      // the cap's section: x within 4.2 m of the centreline, y from -2.6 to 1.6 m
      const overCap = b.min.x < 4.2 && b.max.x > -4.2 && b.min.y < 1.6 && b.max.y > -2.6
      if (overCap && Math.abs(b.max.z - FUSELAGE_TAIL_Z) < 0.1) flush.push(mesh.name || mesh.type)
    })
    expect(flush).toEqual([])
  })

  it('has four engines (two on the centreline, one under each wing) and two unpowered pods', () => {
    const m = buildShipModel()
    expect(find(m, 'engine')).toHaveLength(4)
    expect(find(m, 'wing-engine')).toHaveLength(2)
    const pods = find(m, 'tail-pod')
    expect(pods).toHaveLength(2)
    // A pod has no flame: nothing in it glows or is see-through.
    for (const pod of pods)
      pod.traverse((o) => {
        const mat = (o as THREE.Mesh).material as THREE.Material | undefined
        if (mat) expect(mat.transparent).toBe(false)
      })
  })

  it('has a lit thruster panel in each wing, outboard of the wing engine', () => {
    const m = buildShipModel()
    const thr = find(m, 'wing-thruster')
    const engines = find(m, 'wing-engine')
    expect(thr).toHaveLength(2)
    expect(thr.map((t) => Math.sign(t.position.x)).sort()).toEqual([-1, 1])
    for (const t of thr) {
      const engine = engines.find((e) => Math.sign(e.position.x) === Math.sign(t.position.x))!
      expect(Math.abs(t.position.x)).toBeGreaterThan(Math.abs(engine.position.x) + 4)
      // Lit whatever the controls are doing: its mouth is a plain bright surface.
      const glow = t.children.find((c) => c.name === 'wing-thruster-glow') as THREE.Mesh
      expect(glow.visible).toBe(true)
      expect((glow.material as THREE.MeshBasicMaterial).color.getHex()).toBe(WING_THRUSTER_COLOR)
    }
  })

  it('shapes each thruster panel as in the game: wide, chamfered corners (longer at the bottom), louvred, in a bezel', () => {
    const m = buildShipModel()
    for (const t of find(m, 'wing-thruster')) {
      const glow = t.children.find((c) => c.name === 'wing-thruster-glow') as THREE.Mesh
      glow.geometry.computeBoundingBox()
      const size = glow.geometry.boundingBox!.getSize(new THREE.Vector3())
      expect(size.x / size.y).toBeGreaterThan(1.6)
      expect(size.x / size.y).toBeLessThan(2.2)
      // Eight corners: a rectangle with all four corners cut off.
      const outline = new Set<string>()
      const pos = glow.geometry.getAttribute('position')
      for (let i = 0; i < pos.count; i++) outline.add(`${pos.getX(i).toFixed(3)},${pos.getY(i).toFixed(3)}`)
      expect(outline.size).toBe(8)
      // Louvres, top to bottom: the bottom one is the narrowest (long chamfers), the top one a
      // little narrower than the middle (short chamfers).
      const louvres = t.children
        .filter((c) => c.name === 'wing-thruster-louvre')
        .map((c) => {
          const g = (c as THREE.Mesh).geometry
          g.computeBoundingBox()
          return { y: g.boundingBox!.getCenter(new THREE.Vector3()).y, w: g.boundingBox!.getSize(new THREE.Vector3()).x }
        })
        .sort((a, b) => b.y - a.y)
      expect(louvres.length).toBeGreaterThanOrEqual(5)
      const top = louvres[0].w
      const mid = louvres[Math.floor(louvres.length / 2)].w
      const bottom = louvres[louvres.length - 1].w
      expect(top).toBeLessThan(mid)
      expect(bottom).toBeLessThan(top)
      expect(t.children.filter((c) => c.name === 'wing-thruster-bezel')).toHaveLength(1)
    }
  })

  it('swivels the wing engines for pitch, roll and (a little) yaw, and not for lateral or vertical thrust', () => {
    const m = buildShipModel()
    const engines = find(m, 'wing-engine')
    const right = engines.find((e) => e.position.x > 0)!
    const left = engines.find((e) => e.position.x < 0)!
    const swing = (c: Parameters<typeof controls>[0]) => {
      m.setControls(controls(c))
      settle(m)
      return { right: { x: right.rotation.x, y: right.rotation.y }, left: { x: left.rotation.x, y: left.rotation.y } }
    }
    m.setControls(controls())
    // Thrust up, down and sideways: they keep pointing aft.
    for (const c of [{ vertical: 1 }, { vertical: -1 }, { lateral: 1 }, { lateral: -1, vertical: 1, ahead: 1 }]) {
      const s = swing(c)
      for (const e of [s.right, s.left]) {
        expect(e.x).toBeCloseTo(0, 6)
        expect(e.y).toBeCloseTo(0, 6)
      }
    }
    // And the gear coming down does not swing them either.
    m.setControls(controls({ held: ['LandingGearToggle'] }))
    m.setControls(controls())
    settle(m)
    expect(find(m, 'gear')[0].visible).toBe(true)
    for (const e of engines) expect(e.rotation.x).toBeCloseTo(0, 6)

    // Nose up: both nozzles tilt up (negative about X), together.
    let s = swing({ pitch: 1 })
    expect(s.right.x).toBeCloseTo(-WING_ENGINE_SWING.pitch, 3)
    expect(s.left.x).toBeCloseTo(-WING_ENGINE_SWING.pitch, 3)
    // Roll right: opposite ways, the right (going down) one nozzle up.
    s = swing({ roll: 1 })
    expect(s.right.x).toBeCloseTo(-WING_ENGINE_SWING.roll, 3)
    expect(s.left.x).toBeCloseTo(WING_ENGINE_SWING.roll, 3)
    // Yaw: both the same way about Y, and only slightly.
    s = swing({ yaw: 1 })
    expect(s.right.y).toBeCloseTo(WING_ENGINE_SWING.yaw, 3)
    expect(s.left.y).toBeCloseTo(WING_ENGINE_SWING.yaw, 3)
    expect(s.right.x).toBeCloseTo(0, 6)
    expect(WING_ENGINE_SWING.yaw).toBeLessThan(WING_ENGINE_SWING.pitch / 2)
    expect(WING_ENGINE_SWING.yaw).toBeLessThan(WING_ENGINE_SWING.roll / 2)
    // Back to pointing aft.
    s = swing({})
    for (const e of [s.right, s.left]) {
      expect(e.x).toBeCloseTo(0, 6)
      expect(e.y).toBeCloseTo(0, 6)
    }
  })

  it('keeps the wing engines inside the hull at every full pitch, roll and yaw', () => {
    const m = buildShipModel()
    const engines = find(m, 'wing-engine')
    const hull = find(m, 'mandalay')[0]
    const inEngine = new Set<THREE.Object3D>()
    for (const e of engines) e.traverse((o) => inEngine.add(o))
    // The solid hull around the swivelling nozzles: everything opaque that does not swivel (the
    // wings, the pods over the engines and the engines' own fixed nacelles).
    const shell: THREE.Mesh[] = []
    hull.traverse((o) => {
      const mesh = o as THREE.Mesh
      if (mesh.isMesh && !inEngine.has(mesh) && !(mesh.material as THREE.Material).transparent) shell.push(mesh)
    })
    expect(find(m, 'wing-nacelle')).toHaveLength(2)
    const ray = new THREE.Raycaster()
    const down = new THREE.Vector3()
    /**
     * How far (metres) the highest point of a swivelling part stands above the hull's top surface
     * right over it, wherever there is hull over it: above it means it has come through the skin.
     */
    const poke = () => {
      m.object.updateMatrixWorld(true)
      down.set(0, -1, 0).transformDirection(hull.matrixWorld)
      let worst = -Infinity
      for (const e of engines)
        e.traverse((o) => {
          const mesh = o as THREE.Mesh
          if (!mesh.isMesh || (mesh.material as THREE.Material).transparent || mesh.name === 'engine-throat') return
          const pos = mesh.geometry.getAttribute('position')
          for (let i = 0; i < pos.count; i++) {
            const local = hull.worldToLocal(mesh.localToWorld(new THREE.Vector3().fromBufferAttribute(pos, i)))
            ray.set(hull.localToWorld(new THREE.Vector3(local.x, 60, local.z)), down)
            const hit = ray.intersectObjects(shell, false)[0]
            if (hit) worst = Math.max(worst, local.y - hull.worldToLocal(hit.point.clone()).y)
          }
        })
      return worst
    }
    // Every combination of full stick deflection (pitch and roll add up on one side), and rest.
    const out: string[] = []
    for (const pitch of [-1, 0, 1])
      for (const roll of [-1, 0, 1])
        for (const yaw of [-1, 0, 1]) {
          m.setControls(controls({ pitch, roll, yaw }))
          settle(m)
          const p = poke()
          if (p > -0.05) out.push(`pitch ${pitch} roll ${roll} yaw ${yaw}: ${p.toFixed(3)} m`)
        }
    expect(out, 'swivelling parts within 5 cm of, or through, the hull skin').toEqual([])
    // Tens of thousands of raycasts: a slow CI machine needs more than the default 5 s.
  }, 30_000)

  /** The six hardpoint bays: each one's gun, door hinges, dark well and opening (plan view, hull metres). */
  function bays(m: ReturnType<typeof buildShipModel>) {
    m.object.updateMatrixWorld(true)
    const hull = find(m, 'mandalay')[0]
    return find(m, 'hardpoint-bay').map((bay) => {
      const gun = bay.children.find((c) => c.name.includes('hardpoint') && !c.name.startsWith('hardpoint-'))!
      const doors = bay.children.filter((c) => c.name === 'hardpoint-door')
      const well = bay.children.find((c) => c.name === 'hardpoint-well') as THREE.Mesh
      const opening = new THREE.Box3().setFromObject(well).applyMatrix4(hull.matrixWorld.clone().invert())
      return { bay, gun, doors, well, opening, down: gun.name.endsWith('under'), stowedY: gun.position.y }
    })
  }

  /** Every vertex (and, with `centres`, every triangle's centre) of an object's meshes, in the frame of `to`. */
  function vertices(o: THREE.Object3D, to: THREE.Object3D, centres = false): THREE.Vector3[] {
    const out: THREE.Vector3[] = []
    o.updateMatrixWorld(true)
    const inv = to.matrixWorld.clone().invert()
    o.traverse((c) => {
      const mesh = c as THREE.Mesh
      if (!mesh.isMesh) return
      const pos = mesh.geometry.getAttribute('position')
      const at = (i: number) => new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld).applyMatrix4(inv)
      for (let i = 0; i < pos.count; i++) out.push(at(i))
      const index = mesh.geometry.getIndex()
      if (centres && index)
        for (let k = 0; k < index.count; k += 3)
          out.push(at(index.getX(k)).add(at(index.getX(k + 1))).add(at(index.getX(k + 2))).divideScalar(3))
    })
    return out
  }

  /** How far open a bay's doors are: 0 shut, 1 fully open (the least open of its two leaves). */
  const doorsOpen = (doors: THREE.Object3D[]) => Math.min(...doors.map((d) => d.rotation.z / (d.userData.open as number)))

  it('opens the bay doors before the guns move and shuts them only once the guns are stowed', () => {
    const m = buildShipModel()
    const all = bays(m)
    expect(all).toHaveLength(6)
    for (const b of all) {
      expect(b.doors).toHaveLength(2)
      // Each leaf swings out a sensible way to stand beside the gun's path.
      for (const d of b.doors) expect(Math.abs(d.userData.open as number)).toBeGreaterThan(0.5)
      for (const d of b.doors) expect(Math.abs(d.userData.open as number)).toBeLessThan(2.7)
      expect(b.doors.every((d) => d.rotation.z === 0)).toBe(true)
      expect(b.gun.visible).toBe(false)
      // Drawn from the front only: each leaf a closed solid wound outwards (positive volume),
      // the well a sheet facing out of the hull.
      for (const d of b.doors) {
        const g = (d.children[0] as THREE.Mesh).geometry
        const p = g.getAttribute('position')
        const ix = g.getIndex()!
        let vol = 0
        const v = [0, 1, 2].map(() => new THREE.Vector3())
        for (let k = 0; k < ix.count; k += 3) {
          for (let n = 0; n < 3; n++) v[n].fromBufferAttribute(p, ix.getX(k + n))
          vol += v[0].dot(v[1].clone().cross(v[2])) / 6
        }
        expect(vol).toBeGreaterThan(0)
      }
      const normals = b.well.geometry.getAttribute('normal')
      let outward = 0
      for (let i = 0; i < normals.count; i++) outward += normals.getY(i) * (b.down ? -1 : 1)
      expect(outward / normals.count).toBeGreaterThan(0.3)
    }
    /** One press of the hardpoint button, then every frame until the ship settles. */
    const run = () => {
      const frames: { doors: number; moved: boolean }[] = []
      m.setControls(controls({ held: ['DeployHardpointToggle'] }))
      m.setControls(controls())
      let t = 0
      for (let i = 0; i < 400; i++) {
        const moving = m.update(1 / 60)
        t += 1 / 60
        for (const b of all) frames.push({ doors: doorsOpen(b.doors), moved: b.gun.position.y !== b.stowedY })
        if (!moving) break
      }
      return { frames, t }
    }
    m.setControls(controls())
    const out = run()
    for (const b of all) {
      expect(doorsOpen(b.doors)).toBeCloseTo(1, 6)
      expect(b.gun.visible).toBe(true)
      expect(Math.abs(b.gun.position.y - b.stowedY)).toBeGreaterThan(2)
    }
    expect(out.t).toBeGreaterThan(HARDPOINTS.deploy - 0.05)
    expect(out.t).toBeLessThan(HARDPOINTS.deploy + 0.2)
    const back = run()
    for (const b of all) {
      expect(b.doors.every((d) => d.rotation.z === 0)).toBe(true)
      expect(b.gun.visible).toBe(false)
      expect(b.gun.position.y).toBe(b.stowedY)
    }
    // A gun only moves while its doors stand fully open; the doors start opening at once.
    for (const f of [...out.frames, ...back.frames]) if (f.moved) expect(f.doors).toBeCloseTo(1, 6)
    expect(out.frames.slice(0, 6).every((f) => f.doors > 0 && !f.moved)).toBe(true)
    // Stowing: the guns go back down first, the doors move only after that.
    const firstShut = back.frames.findIndex((f) => f.doors < 1 - 1e-9)
    expect(firstShut).toBeGreaterThan(0)
    expect(back.frames.slice(firstShut).every((f) => !f.moved)).toBe(true)
  })

  it('keeps every hardpoint part inside the hull except through its own open bay, all the way out and back', () => {
    const m = buildShipModel()
    m.object.updateMatrixWorld(true)
    const hull = find(m, 'mandalay')[0]
    const all = bays(m)
    // The fixed hull: every opaque mesh that does not move (no guns, doors, wells, gear, scoop,
    // vents, wing engine nozzles), each a closed solid. Double-sided so a ray counts every crossing.
    const moving = new Set<THREE.Object3D>()
    for (const name of ['hardpoint-bay', 'gear-bay', 'gear', 'scoop', 'fsd-vent', 'wing-engine']) for (const o of find(m, name)) o.traverse((c) => moving.add(c))
    const solids: THREE.Mesh[] = []
    hull.traverse((o) => {
      const mesh = o as THREE.Mesh
      if (!mesh.isMesh || moving.has(mesh)) return
      const mats = ([] as THREE.Material[]).concat(mesh.material)
      if (mats.some((x) => x.transparent || (x as THREE.MeshBasicMaterial).blending === THREE.AdditiveBlending || x.type === 'ShaderMaterial')) return
      for (const x of mats) x.side = THREE.DoubleSide
      solids.push(mesh)
    })
    // Only the solids near each bay matter to it (and checking fewer keeps this test quick).
    const near = new Map(
      all.map((b) => {
        const zone = new THREE.Box3().setFromObject(b.bay).expandByScalar(4)
        return [b, solids.filter((s) => new THREE.Box3().setFromObject(s).intersectsBox(zone))] as const
      }),
    )
    const ray = new THREE.Raycaster()
    /** Whether a point (hull metres) is inside any of the hull's solids: an odd number of crossings outwards. */
    const inside = (b: (typeof all)[number], p: THREE.Vector3) => {
      ray.set(hull.localToWorld(p.clone()), new THREE.Vector3(0.013, b.down ? -1 : 1, 0.007).normalize().transformDirection(hull.matrixWorld))
      const n = new Map<THREE.Object3D, number>()
      for (const h of ray.intersectObjects(near.get(b)!, false)) n.set(h.object, (n.get(h.object) ?? 0) + 1)
      return [...n.values()].some((k) => k % 2 === 1)
    }
    const bad: string[] = []
    const at = (v: THREE.Vector3) => v.toArray().map((k) => k.toFixed(2)).join(',')
    const seenOpen = new Set<(typeof all)[number]>()
    const check = (when: string) => {
      m.object.updateMatrixWorld(true)
      for (const b of all) {
        const o = b.opening
        const tag = `${b.gun.name} at ${o.getCenter(new THREE.Vector3()).x.toFixed(1)} ${when}`
        const open = doorsOpen(b.doors) > 1 - 1e-9
        const moved = b.gun.position.y !== b.stowedY
        // Over the opening, in the plan view.
        const overOpening = (v: THREE.Vector3, inset = 0) => v.x > o.min.x + inset && v.x < o.max.x - inset && v.z > o.min.z + inset && v.z < o.max.z - inset
        if (b.gun.visible)
          for (const v of vertices(b.gun, hull)) {
            if (inside(b, v)) continue
            if (!overOpening(v)) bad.push(`${tag}: gun out of the hull outside its bay at ${at(v)}`)
            if (!open) bad.push(`${tag}: gun out of the hull before its doors are open at ${at(v)}`)
          }
        // Every point of the doors shut and once fully open (between them, too, where the skin
        // folds); every fifth on the way.
        const settled = when === 'stowed' || (open && !seenOpen.has(b))
        if (open) seenOpen.add(b)
        for (const d of b.doors)
          for (const v of settled ? vertices(d, hull, true) : vertices(d, hull).filter((_, i) => i % 5 === 0)) {
            if (inside(b, v)) bad.push(`${tag}: door inside the hull at ${at(v)}`)
            if (moved && overOpening(v, 0.1)) bad.push(`${tag}: door in the gun's path at ${at(v)}`)
          }
      }
    }
    // The skin must not come through the dark wells anywhere (they do not move).
    for (const b of all) for (const v of vertices(b.well, hull, true)) if (inside(b, v)) bad.push(`${b.gun.name}: hull skin through the well at ${at(v)}`)
    check('stowed')
    m.setControls(controls())
    m.setControls(controls({ held: ['DeployHardpointToggle'] }))
    for (let i = 0; i < 100 && m.update(1 / 12); i++) check(`out, frame ${i}`)
    m.setControls(controls())
    m.setControls(controls({ held: ['DeployHardpointToggle'] }))
    m.setControls(controls())
    for (let i = 0; i < 100 && m.update(1 / 12); i++) check(`back, frame ${i}`)
    expect(bad.length, [...new Set(bad.map((x) => x.replace(/ at -?[\d.]+,.*$/, '')))].slice(0, 30).join('\n')).toBe(0)
  })

  it('fires the two small guns on primary and all four medium ones on secondary, clear of the hull', () => {
    const m = buildShipModel()
    const hull = find(m, 'mandalay')[0]
    m.setControls(controls())
    m.setControls(controls({ held: ['DeployHardpointToggle'] }))
    m.setControls(controls())
    settle(m)
    m.setControls(controls({ held: ['PrimaryFire', 'SecondaryFire'] }))
    for (let i = 0; i < 3; i++) m.update(1 / 60)
    m.object.updateMatrixWorld(true)
    const primary = find(m, 'primary-beam')
    const secondary = find(m, 'secondary-beam')
    expect(primary).toHaveLength(2)
    expect(secondary).toHaveLength(4)
    expect(secondary.every((b) => b.visible)).toBe(true)
    // Two of the medium guns fire from above the hull and two from below it.
    const toHull = hull.matrixWorld.clone().invert()
    const at = (b: THREE.Object3D) => b.getWorldPosition(new THREE.Vector3()).applyMatrix4(toHull)
    expect(secondary.filter((b) => at(b).y > 0)).toHaveLength(2)
    expect(secondary.filter((b) => at(b).y < 0)).toHaveLength(2)
    // Each beam runs ahead without passing through any fixed part of the ship.
    const moving = new Set<THREE.Object3D>()
    for (const name of ['hardpoint-bay', 'gear-bay', 'gear', 'scoop', 'fsd-vent', 'wing-engine']) for (const o of find(m, name)) o.traverse((c) => moving.add(c))
    const solids: THREE.Mesh[] = []
    hull.traverse((o) => {
      const mesh = o as THREE.Mesh
      if (mesh.isMesh && !moving.has(mesh) && !([] as THREE.Material[]).concat(mesh.material).some((x) => x.transparent || x.type === 'ShaderMaterial')) solids.push(mesh)
    })
    const ray = new THREE.Raycaster()
    for (const b of [...primary, ...secondary]) {
      ray.set(b.getWorldPosition(new THREE.Vector3()), new THREE.Vector3(0, 0, -1).transformDirection(hull.matrixWorld))
      ray.far = 90 * hull.getWorldScale(new THREE.Vector3()).z
      const hit = ray.intersectObjects(solids, false)[0]
      expect(hit?.object.name ?? 'clear', `${b.name} at ${at(b).toArray().map((k) => k.toFixed(1))}`).toBe('clear')
    }
  })

  it('asks for no frames while at rest', () => {
    const m = buildShipModel()
    expect(m.update(1 / 60)).toBe(false)
    m.setControls(controls())
    expect(settle(m)).toBeLessThan(5)
  })

  it('leans the way the controls ask and comes back level', () => {
    const m = buildShipModel()
    m.setControls(controls())
    m.setControls(controls({ pitch: 1 }))
    expect(m.update(1 / 60)).toBe(true)
    settle(m)
    expect(nose(m).y).toBeCloseTo(Math.sin(SHIP_MOTION.pitch), 2) // nose up

    m.setControls(controls({ yaw: 1 }))
    settle(m)
    expect(nose(m).x).toBeCloseTo(Math.sin(SHIP_MOTION.yaw), 2) // nose to the pilot's right
    expect(nose(m).y).toBeCloseTo(0, 2)

    m.setControls(controls({ roll: 1 }))
    settle(m)
    expect(wingHeight(m, 10)).toBeLessThan(wingHeight(m, -10)) // right wing down

    m.setControls(controls())
    settle(m)
    expect(nose(m).z).toBeCloseTo(-1, 3)
    expect(wingHeight(m, 10)).toBeCloseTo(wingHeight(m, -10), 3)
  })

  it('drifts with thrust: right, up and forward', () => {
    const m = buildShipModel()
    m.setControls(controls())
    const at = () => {
      m.object.updateMatrixWorld(true)
      return find(m, 'mandalay')[0].getWorldPosition(new THREE.Vector3())
    }
    const rest = at()
    m.setControls(controls({ lateral: 1, vertical: 1, ahead: 1 }))
    settle(m)
    const p = at()
    expect(p.x - rest.x).toBeCloseTo(SHIP_MOTION.slide, 2)
    expect(p.y - rest.y).toBeCloseTo(SHIP_MOTION.rise, 2)
    expect(p.z).toBeLessThan(rest.z)
  })

  it('lowers the gear, runs out the hardpoints and opens the scoop on their presses', () => {
    const m = buildShipModel()
    const gear = find(m, 'gear')
    const guns = [...find(m, 'small-hardpoint'), ...find(m, 'medium-hardpoint-top'), ...find(m, 'medium-hardpoint-under')]
    const scoop = find(m, 'scoop')[0]
    expect(gear).toHaveLength(3)
    expect(guns).toHaveLength(6)
    expect(gear.some((g) => g.visible) || guns.some((g) => g.visible)).toBe(false)

    m.setControls(controls())
    m.setControls(controls({ held: ['LandingGearToggle', 'DeployHardpointToggle', 'ToggleCargoScoop'] }))
    m.setControls(controls())
    settle(m)
    // Down: swung out of their wells, straight (their own lean aside) and fully extended.
    expect(gear.every((g) => g.visible && Math.abs(g.rotation.x) < 1e-6)).toBe(true)
    expect(guns.every((g) => g.visible)).toBe(true)
    expect(Math.abs(scoop.rotation.x)).toBeGreaterThan(0.5)

    m.setControls(null)
    settle(m)
    expect(gear.some((g) => g.visible) || guns.some((g) => g.visible)).toBe(false)
    expect(Math.abs(scoop.rotation.x)).toBe(0)
  })

  it('opens the cargo scoop under the SRV bay, its forward edge dropping', () => {
    const m = buildShipModel()
    const hull = find(m, 'mandalay')[0]
    const scoop = find(m, 'scoop')[0]
    const toHull = (o: THREE.Object3D, p: THREE.Vector3) => hull.worldToLocal(o.localToWorld(p.clone()))
    m.object.updateMatrixWorld(true)
    const shut = new THREE.Box3().setFromObject(scoop).applyMatrix4(hull.matrixWorld.clone().invert())
    // Under the SRV bay: between 1 m and 9.5 m aft of the middle of the ship, on the belly.
    expect(shut.min.z).toBeGreaterThan(1)
    expect(shut.max.z).toBeLessThan(9.5)
    m.setControls(controls())
    m.setControls(controls({ held: ['ToggleCargoScoop'] }))
    m.setControls(controls())
    settle(m)
    m.object.updateMatrixWorld(true)
    const hatch = scoop.children[0] as THREE.Mesh
    hatch.geometry.computeBoundingBox()
    const bb = hatch.geometry.boundingBox!
    const front = toHull(hatch, new THREE.Vector3(0, 0, bb.min.z))
    const back = toHull(hatch, new THREE.Vector3(0, 0, bb.max.z))
    // Hinged at the back: the forward edge is the one that has gone down.
    expect(front.y).toBeLessThan(back.y - 2)
    // The lit interior shows in the opening: on, and outside the belly skin (inside, the closed
    // hull would hide it).
    const glowMesh = find(m, 'scoop-glow')[0] as THREE.Mesh
    expect(glowMesh.visible).toBe(true)
    expect((glowMesh.material as THREE.MeshBasicMaterial).opacity).toBeGreaterThan(0.5)
    const g = new THREE.Box3().setFromObject(glowMesh).applyMatrix4(hull.matrixWorld.clone().invert())
    const fuselage = find(m, 'fuselage')[0]
    const down = new THREE.Raycaster(hull.localToWorld(new THREE.Vector3(0, 20, (g.min.z + g.max.z) / 2)), new THREE.Vector3(0, -1, 0).transformDirection(hull.matrixWorld))
    const hits = down.intersectObject(fuselage, false).map((h) => hull.worldToLocal(h.point.clone()).y)
    expect(g.max.y).toBeLessThanOrEqual(Math.min(...hits) + 1e-3)
  })

  it.each([
    ['mandalay', ['fuselage', 'spine', 'ridge-']],
    ['sidewinder', ['hull']],
  ] as const)('%s: each stowed gun, with its mount and post, is wholly inside the hull', (kind, skinNames) => {
    const m = buildShipModel(kind)
    const hull = find(m, kind)[0]
    m.object.updateMatrixWorld(true)
    // The skin and the closed bay doors: what a stowed gun must have both below and above it.
    const skin: THREE.Object3D[] = []
    hull.traverse((o) => {
      if ((o as THREE.Mesh).isMesh && (o.name === 'hardpoint-door' || o.parent?.name === 'hardpoint-door' || skinNames.some((n) => o.name.startsWith(n)))) skin.push(o)
    })
    const ray = new THREE.Raycaster()
    const skyward = new THREE.Vector3(0, 1, 0).transformDirection(hull.matrixWorld)
    const earthward = skyward.clone().negate()
    const guns = find(m, 'hardpoint-bay').map((bay) => bay.children.find((c) => c.name.includes('hardpoint') && !c.name.startsWith('hardpoint-'))!)
    expect(guns.length).toBeGreaterThan(0)
    for (const gun of guns)
      for (const v of vertices(gun, hull)) {
        const at = v.toArray().map((k) => k.toFixed(2))
        ray.set(hull.localToWorld(new THREE.Vector3(v.x, -60, v.z)), skyward)
        const below = ray.intersectObjects(skin, false)[0]
        ray.set(hull.localToWorld(new THREE.Vector3(v.x, 60, v.z)), earthward)
        const above = ray.intersectObjects(skin, false)[0]
        expect(below && above, `${gun.name} not within the hull at ${at}`).toBeTruthy()
        expect(v.y, `${gun.name} through the underside at ${at}`).toBeGreaterThan(hull.worldToLocal(below!.point.clone()).y)
        expect(v.y, `${gun.name} through the top at ${at}`).toBeLessThan(hull.worldToLocal(above!.point.clone()).y)
      }
  })

  it('Sidewinder: the cargo scoop opens with its forward edge dropping, lit inside', () => {
    const m = buildShipModel('sidewinder')
    const hull = find(m, 'sidewinder')[0]
    const scoop = find(m, 'scoop')[0]
    const toHull = (o: THREE.Object3D, p: THREE.Vector3) => hull.worldToLocal(o.localToWorld(p.clone()))
    m.setControls(controls())
    m.setControls(controls({ held: ['ToggleCargoScoop'] }))
    m.setControls(controls())
    settle(m)
    m.object.updateMatrixWorld(true)
    const hatch = scoop.children[0] as THREE.Mesh
    hatch.geometry.computeBoundingBox()
    const bb = hatch.geometry.boundingBox!
    const front = toHull(hatch, new THREE.Vector3(0, 0, bb.min.z))
    const back = toHull(hatch, new THREE.Vector3(0, 0, bb.max.z))
    expect(front.y).toBeLessThan(back.y - 1)
    const glowMesh = find(m, 'scoop-glow')[0] as THREE.Mesh
    expect(glowMesh.visible).toBe(true)
  })

  it('Sidewinder: each folded landing leg fits in the hull, above its closed doors', () => {
    const m = buildShipModel('sidewinder')
    const hull = find(m, 'sidewinder')[0]
    m.object.updateMatrixWorld(true)
    const legs = find(m, 'gear')
    expect(legs).toHaveLength(3)
    expect(find(m, 'gear-door')).toHaveLength(6)
    // Everything that is not a leg: looking up from under the ship, the first thing met right
    // below any part of a folded leg is its closed door or the skin, never the leg itself.
    const others: THREE.Object3D[] = []
    hull.traverse((o) => {
      if ((o as THREE.Mesh).isMesh && !legs.some((l) => l === o || l.getObjectById(o.id))) others.push(o)
    })
    const ray = new THREE.Raycaster()
    const skyward = new THREE.Vector3(0, 1, 0).transformDirection(hull.matrixWorld)
    for (const leg of legs)
      for (const v of vertices(leg, hull)) {
        ray.set(hull.localToWorld(new THREE.Vector3(v.x, -60, v.z)), skyward)
        const hit = ray.intersectObjects(others, false)[0]
        const at = v.toArray().map((k) => k.toFixed(2))
        expect(hit, `folded leg not under the hull at ${at}`).toBeDefined()
        expect(v.y, `folded leg through the underside at ${at}`).toBeGreaterThan(hull.worldToLocal(hit.point.clone()).y + 0.03)
      }
  })

  it('folds each landing leg into a well under bay doors: doors first, then the leg swings down and extends', () => {
    const m = buildShipModel()
    const hull = find(m, 'mandalay')[0]
    m.object.updateMatrixWorld(true)
    const legs = find(m, 'gear')
    const doors = find(m, 'gear-door')
    expect(legs).toHaveLength(3)
    expect(doors).toHaveLength(6)
    // Folded, every part of each leg is above the underside right below it (looking up from under
    // the ship, the first skin it meets), so none of it shows through the closed doors.
    const fuselage = find(m, 'fuselage')
    const ray = new THREE.Raycaster()
    const skyward = new THREE.Vector3(0, 1, 0).transformDirection(hull.matrixWorld)
    for (const leg of legs)
      for (const v of vertices(leg, hull)) {
        ray.set(hull.localToWorld(new THREE.Vector3(v.x, -60, v.z)), skyward)
        const hit = ray.intersectObjects(fuselage, false)[0]
        const at = v.toArray().map((k) => k.toFixed(2))
        expect(hit, `folded leg not under the hull at ${at}`).toBeDefined()
        expect(v.y, `folded leg through the underside at ${at}`).toBeGreaterThan(hull.worldToLocal(hit.point.clone()).y + 0.03)
      }
    const opened = () => Math.min(...doors.map((d) => d.rotation.z / (d.userData.open as number)))
    const run = () => {
      const frames: { doors: number; out: boolean }[] = []
      for (let i = 0; i < 600 && m.update(1 / 30); i++) frames.push({ doors: opened(), out: legs.some((l) => l.visible) })
      return frames
    }
    m.setControls(controls())
    m.setControls(controls({ held: ['LandingGearToggle'] }))
    m.setControls(controls())
    const down = run()
    const first = down.findIndex((f) => f.out)
    expect(first).toBeGreaterThan(0)
    // The legs only start to move once the doors are fully open.
    expect(down[first].doors).toBeGreaterThan(1 - 1e-6)
    // Down: each foot level, its sole on one common ground line about 4 m below the belly.
    m.object.updateMatrixWorld(true)
    const toHull = hull.matrixWorld.clone().invert()
    const soles = legs.map((l) => {
      const pad = l.getObjectByName('gear-foot')!.children[0]
      const box = new THREE.Box3().setFromObject(pad, true).applyMatrix4(toHull)
      const thick = ((pad as THREE.Mesh).geometry as THREE.BoxGeometry).parameters.height
      expect(box.max.y - box.min.y).toBeCloseTo(thick, 2)
      return box.min.y
    })
    for (const y of soles) expect(y).toBeCloseTo(-10.5, 1)
    // Raising: the doors only start to close once every leg is folded away.
    m.setControls(controls({ held: ['LandingGearToggle'] }))
    m.setControls(controls())
    const up = run()
    const shutting = up.findIndex((f) => f.doors < 1 - 1e-9)
    expect(shutting).toBeGreaterThan(0)
    expect(up.slice(shutting).every((f) => !f.out)).toBe(true)
    expect(opened()).toBe(0)
  })

  it('keeps animating while a trigger is held and stops when it is released', () => {
    const m = buildShipModel()
    m.setControls(controls())
    m.setControls(controls({ held: ['PrimaryFire'] }))
    for (let i = 0; i < 300; i++) expect(m.update(1 / 60)).toBe(true)
    m.setControls(controls())
    settle(m)
  })

  it('carries a boost on when boost is pressed again, without dropping back to start', () => {
    const m = buildShipModel()
    const flame = find(m, 'plume')[0]
    const boost = () => {
      m.setControls(controls({ held: ['UseBoostJuice'] }))
      m.setControls(controls())
    }
    m.setControls(controls())
    const idle = flame.scale.z
    boost()
    for (let i = 0; i < 40; i++) m.update(1 / 60)
    const lit = flame.scale.z
    expect(lit).toBeGreaterThan(idle * 3)
    // Three more presses in quick succession: the flame never falls back towards idle.
    for (let press = 0; press < 3; press++) {
      boost()
      for (let i = 0; i < 12; i++) {
        m.update(1 / 60)
        expect(flame.scale.z).toBeGreaterThanOrEqual(lit * 0.999)
      }
    }
    // And it still ends: the flame returns to idle once the presses stop.
    settle(m)
    expect(flame.scale.z).toBeCloseTo(idle, 3)
  })

  it('finishes its one-shot effects', () => {
    const m = buildShipModel()
    m.setControls(controls())
    m.setControls(controls({ held: ['UseBoostJuice', 'FireChaffLauncher', 'DeployHeatSink', 'UseShieldCell'] }))
    m.setControls(controls())
    expect(m.update(1 / 60)).toBe(true)
    expect(settle(m)).toBeGreaterThan(60)
  })
})

describe('Mandalay frame shift drive', () => {
  const press = (m: ReturnType<typeof buildShipModel>, action: string) => {
    m.setControls(controls({ held: [action] }))
    m.setControls(controls())
  }
  /** Runs the model for `seconds`; true if it asked for a frame every step. */
  const run = (m: ReturnType<typeof buildShipModel>, seconds: number) => {
    let always = true
    for (let t = 0; t < seconds; t += 1 / 60) if (!m.update(1 / 60)) always = false
    return always
  }

  /** How far each vent stands out of its socket (metres). */
  const raised = (m: ReturnType<typeof buildShipModel>, rest: number[]) => find(m, 'fsd-vent').map((v, i) => v.position.y - rest[i])

  it('has two sockets in each wing root, each with a vent sitting flush in it', () => {
    const m = buildShipModel()
    const vents = find(m, 'fsd-vent')
    const sockets = find(m, 'fsd-socket')
    expect(vents).toHaveLength(4)
    expect(sockets).toHaveLength(4)
    for (const v of vents) {
      const socket = sockets.find((s) => Math.abs(s.position.x - v.position.x) < 0.01 && Math.abs(s.position.z - v.position.z) < 0.01)
      expect(socket, 'a socket under every vent').toBeTruthy()
      expect(Math.abs(v.position.y - socket!.position.y)).toBeLessThan(0.1)
    }
    expect(vents.filter((v) => v.position.x > 0)).toHaveLength(2)
  })

  it('raises the vents out of their sockets while the drive charges', () => {
    const m = buildShipModel()
    const rest = find(m, 'fsd-vent').map((v) => v.position.y)
    m.setControls(controls())
    press(m, 'Supercruise')
    // They rise steadily, not all at once.
    expect(run(m, FSD_FX.vent / 2)).toBe(true)
    for (const up of raised(m, rest)) {
      expect(up).toBeGreaterThan(0.3)
      expect(up).toBeLessThan(0.55)
    }
    run(m, FSD_FX.vent / 2 + 0.1)
    for (const up of raised(m, rest)) expect(up).toBeCloseTo(0.85, 2)
    // A second press cancels: the vents go back down and the ship comes to rest.
    press(m, 'Supercruise')
    settle(m)
    for (const up of raised(m, rest)) expect(up).toBe(0)
    expect(find(m, 'streaks')[0].visible).toBe(false)
  })

  it('still thrusts sideways and up while the drive charges, and not at all in supercruise', () => {
    const m = buildShipModel()
    const hull = find(m, 'mandalay')[0]
    const wingEngines = find(m, 'wing-engine')
    const at = () => {
      m.object.updateMatrixWorld(true)
      return hull.getWorldPosition(new THREE.Vector3())
    }
    const thrust = { lateral: 1, vertical: 1 }
    m.setControls(controls())
    const rest = at()
    // In normal space: over to the right and up; the wing engines keep pointing aft.
    m.setControls(controls(thrust))
    settle(m)
    expect(at().x - rest.x).toBeCloseTo(SHIP_MOTION.slide, 2)
    expect(at().y - rest.y).toBeCloseTo(SHIP_MOTION.rise, 2)
    for (const e of wingEngines) expect(e.rotation.x).toBeCloseTo(0, 6)

    // The drive charges with the thrust still held: the thrusters keep working.
    m.setControls(controls({ ...thrust, held: ['Supercruise'] }))
    m.setControls(controls(thrust))
    run(m, FSD_CHARGE_S - 0.5)
    expect(at().x - rest.x).toBeCloseTo(SHIP_MOTION.slide, 2)
    expect(at().y - rest.y).toBeCloseTo(SHIP_MOTION.rise, 2)

    // In supercruise, with nothing about the input changed: back to the middle, engines level.
    run(m, 0.5 + FSD_FX.engage + 3)
    expect(find(m, 'streaks')[0].visible).toBe(true)
    expect(at().x - rest.x).toBeCloseTo(0, 3)
    expect(at().y - rest.y).toBeCloseTo(0, 3)
    for (const e of wingEngines) expect(e.rotation.x).toBeCloseTo(0, 3)

    // Dropping out with the thrust still held: it takes effect again.
    m.setControls(controls({ ...thrust, held: ['Supercruise'] }))
    m.setControls(controls(thrust))
    settle(m)
    expect(at().x - rest.x).toBeCloseTo(SHIP_MOTION.slide, 2)
    expect(at().y - rest.y).toBeCloseTo(SHIP_MOTION.rise, 2)
    for (const e of wingEngines) expect(e.rotation.x).toBeCloseTo(0, 6)
  })

  /** The round engines: their flames, and the lit discs in their nozzles. */
  const roundEngines = (m: ReturnType<typeof buildShipModel>) => {
    const flames = find(m, 'plume') as THREE.Mesh[]
    const throats = find(m, 'engine-throat') as THREE.Mesh[]
    const glowing = (t: THREE.Mesh) => (t.material as THREE.MeshBasicMaterial).color.getHex() !== 0
    return {
      flames,
      throats,
      anyLit: () => flames.some((f) => f.visible) || throats.some(glowing),
      allLit: () => flames.every((f) => f.visible) && throats.every(glowing),
    }
  }

  it('puts out all four round engines in supercruise and lights them again on dropping out', () => {
    const m = buildShipModel()
    const engines = roundEngines(m)
    expect(engines.flames).toHaveLength(4)
    expect(engines.throats).toHaveLength(4)
    m.setControls(controls({ throttle: 0.5 }))
    settle(m)
    expect(engines.allLit()).toBe(true)
    // Still lit while the drive charges.
    press(m, 'Supercruise')
    run(m, FSD_CHARGE_S - 0.2)
    expect(engines.allLit()).toBe(true)
    run(m, 0.2 + FSD_FX.engage + 3)
    expect(engines.anyLit()).toBe(false)
    // Overcharged: still dark.
    press(m, 'UseBoostJuice')
    run(m, 3)
    expect(engines.anyLit()).toBe(false)
    press(m, 'Supercruise')
    settle(m)
    expect(engines.allLit()).toBe(true)
  })

  /** Lightness of the wing thrusters' panels, and the strength of their halos. */
  const thrusterLight = (m: ReturnType<typeof buildShipModel>) => {
    const glow = find(m, 'wing-thruster-glow')[0] as THREE.Mesh
    const halos = find(m, 'wing-thruster-halo') as THREE.Mesh[]
    const hsl = (glow.material as THREE.MeshBasicMaterial).color.getHSL({ h: 0, s: 0, l: 0 })
    return { l: hsl.l, halo: (halos[0].material as THREE.ShaderMaterial).uniforms.uOpacity.value as number, halos }
  }
  const hotL = new THREE.Color(WING_THRUSTER_HOT.color).getHSL({ h: 0, s: 0, l: 0 }).l

  it('brightens the wing thrusters as the drive charges and while it is overcharged', () => {
    const m = buildShipModel()
    m.setControls(controls())
    settle(m)
    const idle = thrusterLight(m)
    expect(idle.halos).toHaveLength(2)
    expect(idle.halo).toBeCloseTo(WING_THRUSTER_HALO, 6)

    press(m, 'Supercruise')
    run(m, FSD_CHARGE_S * 0.4)
    const part = thrusterLight(m)
    run(m, FSD_CHARGE_S * 0.55)
    const nearly = thrusterLight(m)
    expect(part.l).toBeGreaterThan(idle.l)
    expect(nearly.l).toBeGreaterThan(part.l)
    expect(part.halo).toBeGreaterThan(idle.halo)
    expect(nearly.halo).toBeGreaterThan(part.halo)

    // In ordinary supercruise they settle back to their usual light (still lit, unlike the round engines).
    run(m, 0.05 * FSD_CHARGE_S + FSD_FX.engage + 3)
    const cruise = thrusterLight(m)
    expect(cruise.l).toBeCloseTo(idle.l, 3)
    expect(cruise.halo).toBeCloseTo(idle.halo, 3)
    expect(find(m, 'wing-thruster-glow').every((g) => g.visible)).toBe(true)

    // Overcharge: at their brightest for as long as it lasts.
    press(m, 'UseBoostJuice')
    run(m, 4)
    expect(thrusterLight(m).l).toBeCloseTo(hotL, 2)
    expect(thrusterLight(m).halo).toBeCloseTo(WING_THRUSTER_HOT.halo, 2)
    run(m, 5)
    expect(thrusterLight(m).halo).toBeCloseTo(WING_THRUSTER_HOT.halo, 2)

    // Overcharge off: back to normal.
    press(m, 'UseBoostJuice')
    run(m, 4)
    expect(thrusterLight(m).halo).toBeCloseTo(idle.halo, 3)
    expect(thrusterLight(m).l).toBeCloseTo(idle.l, 3)
  })

  it('keeps the wing thrusters at their brightest through the hyperspace countdown', () => {
    const m = buildShipModel()
    m.setControls(controls())
    settle(m)
    press(m, 'Hyperspace')
    run(m, FSD_CHARGE_S + HYPER_COUNTDOWN_S / 2)
    expect(thrusterLight(m).l).toBeCloseTo(hotL, 2)
    expect(thrusterLight(m).halo).toBeCloseTo(WING_THRUSTER_HOT.halo, 2)
  })

  it('streams light past for as long as the ship is in supercruise', () => {
    const m = buildShipModel()
    const streaks = find(m, 'streaks')[0]
    const rest = find(m, 'fsd-vent').map((v) => v.position.y)
    m.setControls(controls())
    press(m, 'Supercruise')
    run(m, FSD_CHARGE_S + FSD_FX.vent + 0.5)
    expect(streaks.visible).toBe(true)
    for (const up of raised(m, rest)) expect(up).toBe(0)
    expect(run(m, 10)).toBe(true)
    // Dropping out ends it.
    press(m, 'Supercruise')
    settle(m)
    expect(streaks.visible).toBe(false)
    expect(nose(m).z).toBeCloseTo(-1, 3)
  })

  it('brings the vents back up and shakes the ship while the drive is overcharged', () => {
    const m = buildShipModel()
    const rest = find(m, 'fsd-vent').map((v) => v.position.y)
    m.setControls(controls())
    press(m, 'Supercruise')
    run(m, FSD_CHARGE_S + FSD_FX.vent + 0.5)
    for (const up of raised(m, rest)) expect(up).toBe(0)
    // Steady in ordinary supercruise: the nose stays put.
    const steady = nose(m).clone()
    run(m, 1)
    expect(nose(m).distanceTo(steady)).toBeLessThan(1e-6)

    press(m, 'UseBoostJuice')
    run(m, FSD_FX.vent + 0.5)
    for (const up of raised(m, rest)) expect(up).toBeCloseTo(0.85, 2)
    // Overcharged: the nose wanders from frame to frame.
    let wander = 0
    for (let i = 0; i < 120; i++) {
      const before = nose(m).clone()
      m.update(1 / 60)
      wander = Math.max(wander, nose(m).distanceTo(before))
    }
    expect(wander).toBeGreaterThan(1e-4)

    // Boost again ends it: vents down, and the ship is steady once more.
    press(m, 'UseBoostJuice')
    run(m, FSD_FX.vent + 3)
    for (const up of raised(m, rest)) expect(up).toBe(0)
    const calm = nose(m).clone()
    run(m, 1)
    expect(nose(m).distanceTo(calm)).toBeLessThan(1e-6)
  })

  it('jumps through the tunnel after the hyperspace countdown and comes out in supercruise', () => {
    const m = buildShipModel()
    const flash = find(m, 'flash')[0]
    const streaks = find(m, 'streaks')[0]
    const rest = find(m, 'fsd-vent').map((v) => v.position.y)
    m.setControls(controls())
    press(m, 'Hyperspace')
    run(m, FSD_CHARGE_S + HYPER_COUNTDOWN_S - 0.5)
    // Still counting down: vents up, nothing streaming yet.
    for (const up of raised(m, rest)) expect(up).toBeGreaterThan(0.8)
    expect(streaks.visible).toBe(false)
    run(m, 0.5 + FSD_FX.hyperIn)
    expect(flash.visible).toBe(true)
    expect(streaks.visible).toBe(true)
    run(m, FSD_FX.hyper)
    expect(flash.visible).toBe(false)
    expect(streaks.visible).toBe(true)
    expect(run(m, 3)).toBe(true)
    // Live input off: everything stops.
    m.setControls(null)
    settle(m)
    expect(streaks.visible).toBe(false)
  })
})
