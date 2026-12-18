import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { xbox360 } from '../../devices/xbox360'
import { buildGamepadModel } from '../gamepad'
import { surfaceY } from '../sdf'
import { foldCount } from '../mesh-quality.testutil'
import { SIZE, bodySdf, shellSdf } from './layout'
import { roundedRect, sweep } from './parts'

const model = buildGamepadModel()
const world = (o: THREE.Object3D) => {
  model.object.updateMatrixWorld(true)
  return o.getWorldPosition(new THREE.Vector3())
}
/** A control's anchor in the shell's own millimetres. */
const mm = (o: THREE.Object3D) => {
  const body = model.object.getObjectByName('pad-body')!
  return body.worldToLocal(world(o))
}
const settle = () => {
  for (let i = 0; i < 200; i++) model.update!(0.02)
}
const pose = (keys: string[] = [], axes: Record<string, number> = {}) => {
  model.setInput!({ keys: new Set(keys), axes })
  settle()
}

describe('the Xbox 360 controller model', () => {
  it('has a part for every input of the device, each with its own materials', () => {
    for (const c of xbox360.controls) expect(model.controls[c.id], c.id).toBeDefined()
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

  it('stands on the floor, centred, the size of the real one', () => {
    const box = new THREE.Box3().setFromObject(model.object)
    expect(box.min.y).toBeCloseTo(0, 3)
    expect(Math.abs(box.min.x + box.max.x)).toBeLessThan(0.02)
    expect(Math.abs(box.min.z + box.max.z)).toBeLessThan(0.02)
    // The shell's top view against Microsoft's figures (154 x 105 mm), the sticks' tops against the height (61.3 mm).
    const shell = new THREE.Box3().setFromObject(model.object.getObjectByName('pad-shell')!)
    const size = shell.getSize(new THREE.Vector3()).multiplyScalar(100)
    expect(Math.abs(size.x - SIZE.width)).toBeLessThan(1.5)
    expect(Math.abs(size.z - SIZE.depth)).toBeLessThan(1.5)
    expect(Math.abs(box.max.y * 100 - SIZE.height)).toBeLessThan(3)
  })

  it('puts the controls where the sources do, from the middle of the top view', () => {
    // The shell's own box, in the body's millimetres (the shell mesh sits in the body untransformed).
    const geo = (model.object.getObjectByName('pad-shell') as THREE.Mesh).geometry
    geo.computeBoundingBox()
    const b = geo.boundingBox!
    const centre = { x: (b.min.x + b.max.x) / 2, z: (b.min.z + b.max.z) / 2 }
    // x across, z towards the player, in mm (gamepad-parts/layout.ts lists the sources).
    const SOURCE: Record<string, [number, number]> = {
      'left-stick': [-45.5, -27],
      'right-stick': [22, 0.5],
      dpad: [-24, 0],
      y: [44.5, -38],
      x: [33, -26.5],
      b: [56, -26.5],
      a: [44.5, -15],
      back: [-16.5, -25],
      start: [16.5, -25],
    }
    for (const [id, [x, z]] of Object.entries(SOURCE)) {
      const at = mm(model.controls[id])
      expect(Math.abs(at.x - centre.x - x), `${id} across`).toBeLessThan(1)
      expect(Math.abs(at.z - centre.z - z), `${id} front to back`).toBeLessThan(1)
    }
  })

  it('puts every callout anchor outside the shell, and the controls where the real ones are', () => {
    const f = shellSdf()
    for (const [id, o] of Object.entries(model.controls)) {
      const p = mm(o)
      expect(f(p.x, p.y, p.z), id).toBeGreaterThan(-0.5)
    }
    // Left stick and face buttons high on the left and right; D-pad and right stick lower and inboard.
    const at = (id: string) => mm(model.controls[id])
    expect(at('left-stick').x).toBeLessThan(at('dpad').x)
    expect(at('left-stick').z).toBeLessThan(at('dpad').z)
    expect(at('a').z).toBeGreaterThan(at('y').z)
    expect(at('b').x).toBeGreaterThan(at('x').x)
    expect(at('right-stick').x).toBeLessThan(at('b').x)
    // Bumpers and triggers along the front.
    for (const id of ['lb', 'rb', 'lt', 'rt']) expect(at(id).z, id).toBeLessThan(at('dpad').z)
  })

  it('keeps the face buttons only a little proud of the shell', () => {
    const body = bodySdf()
    for (const id of ['a', 'b', 'x', 'y']) {
      const top = mm(model.controls[id])
      const shell = surfaceY(body, top.x, top.z, 70)!
      expect(top.y - shell, id).toBeGreaterThan(1.2)
      expect(top.y - shell, id).toBeLessThan(2.5)
    }
  })

  it('lights player 1 on the Guide ring only while the controller reports', () => {
    let light: THREE.MeshStandardMaterial | undefined
    model.object.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined
      if (m?.emissive?.getHex() === 0x5cff6e) light = m
    })
    expect(light).toBeDefined()
    model.setInput!(null)
    expect(light!.emissiveIntensity).toBe(0)
    model.setInput!({ keys: new Set(), axes: {} })
    expect(light!.emissiveIntensity).toBeGreaterThan(0)
    model.setInput!(null)
    expect(light!.emissiveIntensity).toBe(0)
  })

  it('sweeps a bar with its faces outwards', () => {
    const path = [0, 10, 20, 30].map((x) => new THREE.Vector3(x, 5, -3))
    const g = sweep(path, roundedRect(6, 4, 1))
    const p = g.getAttribute('position')
    const index = g.getIndex()!
    const a = new THREE.Vector3()
    const b = new THREE.Vector3()
    const c = new THREE.Vector3()
    let out = 0
    for (let t = 0; t < index.count; t += 3) {
      a.fromBufferAttribute(p, index.getX(t))
      b.fromBufferAttribute(p, index.getX(t + 1))
      c.fromBufferAttribute(p, index.getX(t + 2))
      const n = b.clone().sub(a).cross(c.clone().sub(a))
      // Away from the bar's axis (y = 5, z = -3), or along it at the end caps.
      const mid = a.clone().add(b).add(c).divideScalar(3)
      const away = new THREE.Vector3(mid.x < 0.01 ? -1 : mid.x > 29.99 ? 1 : 0, mid.y - 5, mid.z + 3)
      if (n.dot(away) > 0) out++
    }
    expect(out).toBe(index.count / 3)
  })

  it('builds every part with its faces outwards (not inside out)', () => {
    const a = new THREE.Vector3()
    const b = new THREE.Vector3()
    const c = new THREE.Vector3()
    for (const [id, o] of Object.entries(model.controls))
      o.traverse((m) => {
        const mesh = m as THREE.Mesh
        // Swept bars (the bumpers) curve round their own centre: tested on their own above.
        if (!mesh.isMesh || id === 'lb' || id === 'rb') return
        const g = mesh.geometry
        const p = g.getAttribute('position')
        const centre = new THREE.Box3().setFromBufferAttribute(p as THREE.BufferAttribute).getCenter(new THREE.Vector3())
        const index = g.getIndex()
        const tri = (t: number) => (index ? index.getX(t) : t)
        let out = 0
        let all = 0
        const count = index ? index.count : p.count
        for (let t = 0; t < count; t += 3) {
          a.fromBufferAttribute(p, tri(t))
          b.fromBufferAttribute(p, tri(t + 1))
          c.fromBufferAttribute(p, tri(t + 2))
          const n = b.clone().sub(a).cross(c.clone().sub(a))
          if (n.lengthSq() < 1e-12) continue
          all++
          if (n.dot(a.clone().add(b).add(c).divideScalar(3).sub(centre)) > 0) out++
        }
        expect(out / all, `${id}: ${mesh.name || mesh.geometry.type}`).toBeGreaterThan(0.6)
      })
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
    // Left stick pushed right and up: its cap goes right and forwards.
    pose([], { GamePad_LStickX: 1, GamePad_LStickY: 1 })
    expect(mm(model.controls['left-stick']).x).toBeGreaterThan(rest['left-stick'].x + 2)
    expect(mm(model.controls['left-stick']).z).toBeLessThan(rest['left-stick'].z - 2)
    // Right trigger pulled: it comes back towards the player.
    pose([], { GamePad_RTrigger: 1 })
    expect(mm(model.controls.rt).z).toBeGreaterThan(rest.rt.z + 1)
    // A pressed: it goes in.
    pose(['GamePad_FaceDown'])
    expect(mm(model.controls.a).y).toBeLessThan(rest.a.y - 1)
    // Released: everything back.
    pose()
    for (const [id, o] of Object.entries(model.controls)) expect(mm(o).distanceTo(rest[id]), id).toBeLessThan(0.01)
  })
})
