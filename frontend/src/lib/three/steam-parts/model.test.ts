import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { steamController2 } from '../../devices/steam-controller-2'
import { buildSteamControllerModel } from '../steam-controller'
import { surfaceY } from '../sdf'
import { foldCount } from '../mesh-quality.testutil'
import { SIZE, bodySdf, shellSdf } from './layout'

const model = buildSteamControllerModel()
const world = (o: THREE.Object3D) => {
  model.object.updateMatrixWorld(true)
  return o.getWorldPosition(new THREE.Vector3())
}
/** A control's anchor in the shell's own millimetres. */
const mm = (o: THREE.Object3D) => model.object.getObjectByName('pad-body')!.worldToLocal(world(o))
const pose = (keys: string[] = [], axes: Record<string, number> = {}) => {
  model.setInput!({ keys: new Set(keys), axes })
  for (let i = 0; i < 200; i++) model.update!(0.02)
}

describe('the Steam Controller model', () => {
  it('has a part for every input of the device, each with its own materials', () => {
    for (const c of steamController2.controls) expect(model.controls[c.id], c.id).toBeDefined()
    const owner = new Map<THREE.Material, string>()
    for (const [id, o] of Object.entries(model.controls))
      o.traverse((m) => {
        const mesh = m as THREE.Mesh
        if (!mesh.isMesh) return
        for (const mat of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
          const was = owner.get(mat)
          expect(was === undefined || was === id, `${id} shares a material with ${was}`).toBe(true)
          owner.set(mat, id)
        }
      })
  })

  it("stands on the floor, centred, Valve's size", () => {
    const box = new THREE.Box3().setFromObject(model.object)
    expect(box.min.y).toBeCloseTo(0, 3)
    expect(Math.abs(box.min.x + box.max.x)).toBeLessThan(0.02)
    expect(Math.abs(box.min.z + box.max.z)).toBeLessThan(0.03)
    const shell = new THREE.Box3().setFromObject(model.object.getObjectByName('pad-shell')!)
    const size = shell.getSize(new THREE.Vector3()).multiplyScalar(100)
    expect(Math.abs(size.x - SIZE.width)).toBeLessThan(1.5)
    // The shell itself, without the bumpers and triggers in front of it.
    expect(Math.abs(size.z - SIZE.depth)).toBeLessThan(2)
    expect(Math.abs(box.max.y * 100 - SIZE.height)).toBeLessThan(3)
  })

  it("puts the controls where Valve's drawing does, from the middle of the top view", () => {
    const geo = (model.object.getObjectByName('pad-shell') as THREE.Mesh).geometry
    geo.computeBoundingBox()
    const b = geo.boundingBox!
    const centre = { x: (b.min.x + b.max.x) / 2, z: (b.min.z + b.max.z) / 2 }
    // Traced from the drawing (steam-parts/layout.ts lists the sources), mm.
    const SOURCE: Record<string, [number, number]> = {
      'left-stick': [-23.4, -24.6],
      'right-stick': [23.4, -24.6],
      dpad: [-49.3, -35.7],
      y: [49.6, -43.1],
      x: [40.3, -35.4],
      b: [58.9, -35.4],
      a: [49.6, -27.6],
      back: [-28.6, -46.1],
      start: [28.6, -46.1],
    }
    for (const [id, [x, z]] of Object.entries(SOURCE)) {
      const at = mm(model.controls[id])
      expect(Math.abs(at.x - centre.x - x), `${id} across`).toBeLessThan(1)
      expect(Math.abs(at.z - centre.z - z), `${id} front to back`).toBeLessThan(1)
    }
  })

  it('puts every callout anchor outside the shell, the bumpers and triggers at the front', () => {
    const f = shellSdf()
    for (const [id, o] of Object.entries(model.controls)) expect(f(...(mm(o).toArray() as [number, number, number])), id).toBeGreaterThan(-0.5)
    const dpadZ = mm(model.controls.dpad).z
    for (const id of ['lb', 'rb', 'lt', 'rt']) expect(mm(model.controls[id]).z, id).toBeLessThan(dpadZ)
  })

  it('keeps the face buttons a little proud of the shell', () => {
    const body = bodySdf()
    for (const id of ['a', 'b', 'x', 'y']) {
      const top = mm(model.controls[id])
      const shell = surfaceY(body, top.x, top.z, 70)!
      expect(top.y - shell, id).toBeGreaterThan(1.2)
      expect(top.y - shell, id).toBeLessThan(3)
    }
  })

  it('has the trackpads, the Quick Access button and the four grip buttons, on the grips’ undersides', () => {
    const names: string[] = []
    model.object.traverse((o) => names.push(o.name))
    expect(names.filter((n) => n === 'trackpad')).toHaveLength(2)
    for (const id of ['l4', 'l5', 'r4', 'r5']) expect(model.controls[id], id).toBeDefined()
    for (const id of ['l4', 'r5']) expect(mm(model.controls[id]).y).toBeLessThan(15)
    // Left on the left, upper (4) ahead of lower (5).
    expect(mm(model.controls.l4).x).toBeLessThan(0)
    expect(mm(model.controls.r4).x).toBeGreaterThan(0)
    expect(mm(model.controls.r4).z).toBeLessThan(mm(model.controls.r5).z)
  })

  it('presses a grip button in while it is held', () => {
    pose()
    const before = mm(model.controls.r4).clone()
    pose(['SteamGrip_R4'])
    const moved = mm(model.controls.r4).distanceTo(before)
    const other = mm(model.controls.l4).clone()
    pose()
    expect(moved).toBeGreaterThan(0.5)
    expect(mm(model.controls.l4).distanceTo(other)).toBeLessThan(0.01)
    expect(mm(model.controls.r4).distanceTo(before)).toBeLessThan(0.01)
  })

  it('presses the Steam and Quick Access buttons, which are no controls, and lets the right button press them', () => {
    const quick = model.object.getObjectByName('quick-access')!
    const steam = model.object.getObjectByName('guide')!
    pose()
    const q0 = world(quick).clone()
    const s0 = world(steam).clone()
    pose(['SteamQAM', 'GamePad_Guide'])
    expect(world(quick).distanceTo(q0)).toBeGreaterThan(0.002)
    expect(world(steam).distanceTo(s0)).toBeGreaterThan(0.002)
    pose()
    expect(world(quick).distanceTo(q0)).toBeLessThan(1e-4)
    expect(model.handles?.['state:SteamQAM']).toEqual([quick])
    expect(model.handles?.['state:GamePad_Guide']).toEqual([steam])
    // The game never sees them: they are the controller's state keys.
    expect(Object.keys(steamController2.stateKeys ?? {}).sort()).toEqual(['GamePad_Guide', 'SteamQAM'])
  })

  it('tilts as a whole about its middle as the real one is held, and settles back without it', () => {
    pose()
    const box = () => new THREE.Box3().setFromObject(model.object)
    const rest = box()
    const middle = rest.getCenter(new THREE.Vector3())
    const front = () => world(model.controls.rt)
    const atRest = front().clone()
    // Rolled 30° right side down (about the viewer's -z, as input/tilt.ts gives it).
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, -1), Math.PI / 6)
    model.setInput!({ keys: new Set(), axes: {}, tilt: [q.x, q.y, q.z, q.w] })
    for (let i = 0; i < 200; i++) model.update!(0.02)
    expect(world(model.controls.rt).y).toBeLessThan(atRest.y - 0.05) // the right trigger went down
    expect(world(model.controls.lt).y).toBeGreaterThan(atRest.y) // the left one up
    expect(box().getCenter(new THREE.Vector3()).distanceTo(middle)).toBeLessThan(0.15)
    expect(model.update!(0.02)).toBe(false) // settled
    pose()
    expect(front().distanceTo(atRest)).toBeLessThan(1e-3)
  })

  it('lights the status light only while the controller reports', () => {
    let light: THREE.MeshStandardMaterial | undefined
    model.object.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined
      if (m?.emissive?.getHex() === 0xf4f7ff) light = m
    })
    expect(light).toBeDefined()
    model.setInput!(null)
    expect(light!.emissiveIntensity).toBe(0)
    model.setInput!({ keys: new Set(), axes: {} })
    expect(light!.emissiveIntensity).toBeGreaterThan(0)
    model.setInput!(null)
  })

  it('meshes the shell smoothly, without jagged creases', () => {
    // Before its creases were eased (rings, rims, steps) the shell had hundreds of folds, which showed
    // as jagged, noisy edges; now a few dozen, scattered.
    const shell = model.object.getObjectByName('pad-shell') as THREE.Mesh
    expect(foldCount(shell.geometry)).toBeLessThan(80)
  })

  it('moves each part the way the real one goes', () => {
    pose()
    const rest = Object.fromEntries(Object.entries(model.controls).map(([id, o]) => [id, mm(o)]))
    pose([], { GamePad_RStickX: 1, GamePad_RStickY: 1 })
    expect(mm(model.controls['right-stick']).x).toBeGreaterThan(rest['right-stick'].x + 2)
    expect(mm(model.controls['right-stick']).z).toBeLessThan(rest['right-stick'].z - 2)
    pose([], { GamePad_LTrigger: 1 })
    expect(mm(model.controls.lt).z).toBeGreaterThan(rest.lt.z + 1)
    pose(['GamePad_FaceRight', 'GamePad_LBumper'])
    expect(mm(model.controls.b).y).toBeLessThan(rest.b.y - 1)
    expect(mm(model.controls.lb).y).toBeLessThan(rest.lb.y - 0.5)
    pose()
    for (const [id, o] of Object.entries(model.controls)) expect(mm(o).distanceTo(rest[id]), id).toBeLessThan(0.01)
  })
})
