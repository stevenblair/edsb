import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { buildThrottleModel } from '../throttle'
import { winwingOrion2F15ex } from '../../devices/winwing-orion2-f15ex'

describe('throttle model', () => {
  const model = buildThrottleModel()
  const pos = (id: string) => model.controls[id].getWorldPosition(new THREE.Vector3())

  it('has exactly one named object per DeviceControl', () => {
    const ids = winwingOrion2F15ex.controls.map((c) => c.id).sort()
    expect(Object.keys(model.controls).sort()).toEqual(ids)
    for (const id of ids) expect(model.controls[id].name).toBe(id)
  })

  it('gives every control mesh its own material and stays within budget', () => {
    const seen = new Set<THREE.Material>()
    let tris = 0
    model.object.traverse((o) => {
      const m = o as THREE.Mesh
      if (!m.isMesh) return
      const g = m.geometry
      tris += (g.index ? g.index.count : g.attributes.position.count) / 3
    })
    for (const obj of Object.values(model.controls)) {
      let meshes = 0
      obj.traverse((o) => {
        const m = o as THREE.Mesh
        if (!m.isMesh) return
        meshes++
        const mat = m.material as THREE.Material
        expect(seen.has(mat)).toBe(false)
        seen.add(mat)
      })
      expect(meshes, obj.name).toBeGreaterThan(0)
    }
    expect(tris).toBeLessThan(250_000)
  })

  it('keeps the panel edge band a ring, nothing just under the printed panel', () => {
    // A filled band 0.02 mm under the print fought it for depth from a little way off: the print
    // shimmered with dark bands as the view turned.
    model.object.updateMatrixWorld(true)
    const top = model.object.getObjectByName('panel-top')!
    const edge = model.object.getObjectByName('panel-edge')!
    const box = new THREE.Box3().setFromObject(top)
    const ray = new THREE.Raycaster()
    for (const fx of [0.65, 0.85])
      for (const fz of [0.2, 0.5, 0.8]) {
        const x = box.min.x + (box.max.x - box.min.x) * fx
        const z = box.min.z + (box.max.z - box.min.z) * fz
        ray.set(new THREE.Vector3(x, box.max.y + 1, z), new THREE.Vector3(0, -1, 0))
        expect(ray.intersectObject(top).length, `print at ${fx}, ${fz}`).toBeGreaterThan(0)
        expect(ray.intersectObject(edge).length, `band at ${fx}, ${fz}`).toBe(0)
      }
  })

  it('does not nest one control inside another', () => {
    for (const obj of Object.values(model.controls)) {
      let p = obj.parent
      while (p) {
        expect(Object.values(model.controls).includes(p), `${obj.name} inside ${p.name}`).toBe(false)
        p = p.parent
      }
    }
  })

  it('stands on y = 0, centred, front towards -Z, at real scale', () => {
    const box = new THREE.Box3().setFromObject(model.object)
    expect(box.min.y).toBeCloseTo(0, 2)
    expect(Math.abs(box.min.z + box.max.z)).toBeLessThan(0.15)
    // base is 272 mm long (mounting ears included) -> 2.72 units
    expect(box.max.z - box.min.z).toBeGreaterThan(2.6)
    expect(box.max.z - box.min.z).toBeLessThan(2.9)
    // front legend strip is at the front, the autopilot panel at the back
    expect(pos('ldg-gear').z).toBeLessThan(-0.9)
    expect(pos('launch-bar').x).toBeLessThan(pos('flap').x)
    expect(pos('roll').z).toBeGreaterThan(0.8)
    // right-hand column is on the right, A/G left of A/A
    expect(pos('slider').x).toBeGreaterThan(0.3)
    expect(pos('ag').x).toBeLessThan(pos('aa').x)
    // grips stand above the panel, left grip outboard with the white knob at its outer end
    expect(pos('rh-boat').y).toBeGreaterThan(1.2)
    expect(pos('lh-rotary').x).toBeLessThan(pos('lh-mic-hat').x)
    expect(pos('rh-side-5way').x).toBeGreaterThan(pos('rh-tdc').x - 0.3)
  })

  it('disposes without throwing', () => {
    expect(() => model.dispose()).not.toThrow()
  })
})

describe('throttle lights (Settings: Lights and vibration)', () => {
  const lights = (t: Partial<{ backlight: number | null; aa: boolean | null; ag: boolean | null }>) => ({
    stick: { base: { look: 'own' as const, color: '#0000ff' }, rgb: { look: 'own' as const, color: '#ff8a1f' }, hat: { look: 'own' as const, color: '#ff0000' } },
    throttle: { backlight: null, aa: null, ag: null, ...t },
  })
  const glow = (m: ReturnType<typeof buildThrottleModel>, id: string) => m.controls[id].getObjectByName('legend-glow')!

  it('lights the panel legends with the backlight: off below 3%, much brighter towards full, glowing near the top', () => {
    const m = buildThrottleModel()
    const layer = (name: string) => m.object.getObjectByName(name) as THREE.Mesh
    const lit = () => layer('backlight').visible
    const brightness = () => (layer('backlight').material as THREE.MeshBasicMaterial).color.g
    const halo = () => layer('backlight-halo').visible
    m.setLights!(lights({}))
    expect([lit(), halo()]).toEqual([false, false])
    // below the hardware's 3% cut-off: off
    m.setLights!(lights({ backlight: Math.floor(0.03 * 255) - 1 }))
    expect(lit()).toBe(false)
    m.setLights!(lights({ backlight: 8 }))
    expect(lit()).toBe(true)
    expect(halo()).toBe(false)
    const low = brightness()
    m.setLights!(lights({ backlight: 255 }))
    expect(brightness()).toBeGreaterThan(low * 4)
    expect(halo()).toBe(true)
    m.setLights!(lights({ backlight: 0 }))
    expect([lit(), halo()]).toEqual([false, false])
    m.dispose()
  })

  it('dims A/A and A/G with the backlight, but only their own switches turn them off', () => {
    const m = buildThrottleModel()
    const aa = () => m.controls.aa.getObjectByName('legend-glow') as THREE.Mesh
    const g = () => (aa().material as THREE.MeshBasicMaterial).color.g
    m.setLights!(lights({ backlight: 255, aa: true }))
    const full = g()
    m.setLights!(lights({ backlight: 40, aa: true }))
    expect(g()).toBeLessThan(full * 0.6)
    // below the 3% cut-off the backlight is off, but A/A stays on at its lowest
    m.setLights!(lights({ backlight: 2, aa: true }))
    expect(aa().visible).toBe(true)
    expect(g()).toBeGreaterThan(0)
    m.setLights!(lights({ backlight: 255, aa: false }))
    expect(aa().visible).toBe(false)
    m.dispose()
  })

  it('at full, lights the legends in the same green as the A/A and A/G legends', () => {
    const m = buildThrottleModel()
    m.setLights!(lights({ backlight: 255, aa: true }))
    const panel = ((m.object.getObjectByName('backlight') as THREE.Mesh).material as THREE.MeshBasicMaterial).color.getHex()
    const button = ((m.controls.aa.getObjectByName('legend-glow') as THREE.Mesh).material as THREE.MeshBasicMaterial).color.getHex()
    expect(panel).toBe(button)
    m.dispose()
  })

  it('keeps the status indicator lit whatever the backlight, and A/A and A/G on their own switches', () => {
    const m = buildThrottleModel()
    const status = () => ((m.object.getObjectByName('status-indicator') as THREE.Mesh).material as THREE.MeshStandardMaterial).emissiveIntensity
    const lit = status()
    expect(lit).toBeGreaterThan(0)
    m.setLights!(lights({ backlight: 0, aa: true, ag: true }))
    expect(status()).toBe(lit)
    expect([glow(m, 'aa').visible, glow(m, 'ag').visible]).toEqual([true, true])
    m.setLights!(lights({ backlight: 255, aa: false, ag: false }))
    expect(status()).toBe(lit)
    expect([glow(m, 'aa').visible, glow(m, 'ag').visible]).toEqual([false, false])
    m.dispose()
  })

  it('lights the A/A and A/G legends each on its own', () => {
    const m = buildThrottleModel()
    m.setLights!(lights({}))
    expect([glow(m, 'aa').visible, glow(m, 'ag').visible]).toEqual([false, false])
    m.setLights!(lights({ aa: true, ag: false }))
    expect([glow(m, 'aa').visible, glow(m, 'ag').visible]).toEqual([true, false])
    m.setLights!(lights({ aa: false, ag: true }))
    expect([glow(m, 'aa').visible, glow(m, 'ag').visible]).toEqual([false, true])
    m.dispose()
  })
})

describe('throttle button lights leave the cap alone', () => {
  it('keeps the A/A cap colour the same lit or not', () => {
    const m = buildThrottleModel()
    const cap = () => ((m.controls.aa.getObjectByName('legend-top') as THREE.Mesh).material as THREE.MeshStandardMaterial).color.getHex()
    const base = { stick: { base: { look: 'own' as const, color: '#0000ff' }, rgb: { look: 'own' as const, color: '#ff8a1f' }, hat: { look: 'own' as const, color: '#ff0000' } } }
    m.setLights!({ ...base, throttle: { backlight: null, aa: false, ag: null } })
    const off = cap()
    m.setLights!({ ...base, throttle: { backlight: null, aa: true, ag: null } })
    expect(cap()).toBe(off)
    m.dispose()
  })
})
