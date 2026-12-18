import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { buildKeyboardModel } from '../keyboard'
import { keyboard } from '../../devices/keyboard'
import { KEYBOARD_KEYS } from '../../devices/keyboard-layout'
import type { DeviceInputState, DeviceModel } from '../types'
import { COLOR, PLATE } from './plan'
import { RIG } from './rig'

const st = (keys: string[] = []): DeviceInputState => ({ keys: new Set(keys), axes: {} })

/** setInput + update(1/60) until settled; returns the number of frames it took. */
function settle(m: DeviceModel, s: DeviceInputState | null): number {
  m.setInput!(s)
  let i = 0
  while (m.update!(1 / 60)) if (++i > 600) throw new Error('never settled')
  return i
}
const wpos = (o: THREE.Object3D) => o.getWorldPosition(new THREE.Vector3())
const legendOf = (m: DeviceModel, id: string) => m.object.getObjectByName(id)!.getObjectByName('legend') as THREE.Mesh
const legendHex = (m: DeviceModel, id: string) => (legendOf(m, id).material as THREE.MeshBasicMaterial).color.getHex()
const glowOf = (m: DeviceModel, id: string) => m.object.getObjectByName(`glow-${id}`) as THREE.Mesh

describe('keyboard rig', () => {
  it('idles without input', () => {
    const m = buildKeyboardModel()
    expect(m.update!(1 / 60)).toBe(false)
    m.setInput!(null)
    expect(m.update!(1 / 60)).toBe(false)
    m.setInput!(st())
    expect(m.update!(1 / 60)).toBe(false)
  })

  it('sinks a held key 1.8 mm into the plate, square to it, and nothing else', () => {
    const m = buildKeyboardModel()
    m.object.updateMatrixWorld(true)
    const rest = Object.fromEntries(Object.entries(m.controls).map(([id, o]) => [id, wpos(o)]))
    settle(m, st(['Key_W']))
    const d = wpos(m.controls['key-w']).sub(rest['key-w'])
    expect(d.length()).toBeCloseTo(0.018, 6)
    expect(RIG.travel).toBe(1.8)
    // along the plate's normal: mostly down, leaning back with the slope
    expect(d.y).toBeCloseTo(-0.018 * Math.cos(PLATE.tilt), 6)
    expect(d.z).toBeCloseTo(-0.018 * Math.sin(PLATE.tilt), 6)
    expect(Math.abs(d.x)).toBeLessThan(1e-9)
    for (const [id, p] of Object.entries(rest)) if (id !== 'key-w') expect(wpos(m.controls[id]).distanceTo(p), id).toBeLessThan(1e-9)
    settle(m, st([]))
    expect(wpos(m.controls['key-w']).distanceTo(rest['key-w'])).toBeLessThan(1e-9)
  })

  it('travels in about 60 ms and settles soon after', () => {
    const m = buildKeyboardModel()
    const y0 = m.controls['key-space'].position.y
    m.setInput!(st(['Key_Space']))
    const travelled = () => (y0 - m.controls['key-space'].position.y) / RIG.travel
    expect(m.update!(0.016)).toBe(true)
    expect(travelled()).toBeGreaterThan(0.4)
    expect(travelled()).toBeLessThan(0.7)
    m.update!(0.016)
    m.update!(0.016)
    m.update!(0.016) // 64 ms
    expect(travelled()).toBeGreaterThan(0.93)
    let frames = 4
    while (m.update!(0.016)) frames++
    expect(travelled()).toBe(1)
    expect(frames * 0.016).toBeLessThan(0.2)
    // release: back the same way
    m.setInput!(st())
    m.update!(0.064)
    expect(travelled()).toBeLessThan(0.07)
    expect(settle(m, st())).toBeLessThan(10)
    expect(m.controls['key-space'].position.y).toBe(y0)
    // a zero or negative step neither moves nor finishes anything
    m.setInput!(st(['Key_Space']))
    expect(m.update!(0)).toBe(true)
    expect(m.update!(-1)).toBe(true)
    expect(travelled()).toBe(0)
  })

  it('answers every bindable key by its ED name, and only those', () => {
    const m = buildKeyboardModel()
    const rest = new Map(KEYBOARD_KEYS.map((k) => [k.id, m.object.getObjectByName(k.id)!.position.y]))
    settle(m, st([...keyboard.controls.map((c) => c.inputs[0].key), 'Key_Escape', 'Key_LeftWin', 'Joy_1', 'nonsense']))
    for (const k of KEYBOARD_KEYS) {
      const moved = rest.get(k.id)! - m.object.getObjectByName(k.id)!.position.y
      expect(moved, k.id).toBeCloseTo(k.ed === null ? 0 : RIG.travel, 9)
    }
    m.object.traverse((o) => {
      for (const v of o.matrixWorld.elements) expect(Number.isNaN(v), o.name).toBe(false)
    })
    settle(m, null)
    for (const k of KEYBOARD_KEYS) expect(m.object.getObjectByName(k.id)!.position.y, k.id).toBe(rest.get(k.id))
    expect(m.update!(1 / 60)).toBe(false)
  })

  it('turns a held key\'s legend to the live colour and lights the plate round it', () => {
    const m = buildKeyboardModel()
    expect(legendHex(m, 'key-w')).toBe(COLOR.legend)
    expect(glowOf(m, 'key-w').visible).toBe(false)
    m.setInput!(st(['Key_W']))
    m.update!(0.016)
    // part way: between white and cyan, glow coming up
    const mid = (legendOf(m, 'key-w').material as THREE.MeshBasicMaterial).color
    expect(mid.getHex()).not.toBe(COLOR.legend)
    expect(mid.getHex()).not.toBe(COLOR.live)
    expect(glowOf(m, 'key-w').visible).toBe(true)
    settle(m, st(['Key_W']))
    expect(legendHex(m, 'key-w')).toBe(COLOR.live)
    expect(COLOR.live).toBe(0x5ce1ff)
    expect((glowOf(m, 'key-w').material as THREE.MeshBasicMaterial).opacity).toBeCloseTo(RIG.glow, 9)
    expect(legendHex(m, 'key-e')).toBe(COLOR.legend)
    expect(glowOf(m, 'key-e').visible).toBe(false)
    settle(m, st())
    expect(legendHex(m, 'key-w')).toBe(COLOR.legend)
    expect(glowOf(m, 'key-w').visible).toBe(false)
  })

  it('shows what is bound: tone colours on bound keys, dim grey on the rest, at once', () => {
    const m = buildKeyboardModel()
    // until told, the print is the product's white
    for (const k of KEYBOARD_KEYS) if (k.legend) expect(legendHex(m, k.id), k.id).toBe(COLOR.legend)
    m.setTones!({ 'key-w': 'flight', 'key-1': 'combat', 'key-enter': 'ui', 'key-m': 'other', 'key-k': 'none' })
    expect(legendHex(m, 'key-w')).toBe(0x6cb2ff)
    expect(legendHex(m, 'key-1')).toBe(0xe8641c)
    expect(legendHex(m, 'key-enter')).toBe(0x86d66b)
    expect(legendHex(m, 'key-m')).toBe(0xb7a6ff)
    expect(legendHex(m, 'key-k')).toBe(COLOR.tone.none)
    expect(legendHex(m, 'key-a')).toBe(COLOR.unbound)
    expect(legendHex(m, 'key-fn')).toBe(COLOR.unbound)
    expect(m.update!(1 / 60)).toBe(false)
    // a press goes to the live colour and comes back to the tone
    settle(m, st(['Key_W', 'Key_A']))
    expect(legendHex(m, 'key-w')).toBe(COLOR.live)
    expect(legendHex(m, 'key-a')).toBe(COLOR.live)
    settle(m, st())
    expect(legendHex(m, 'key-w')).toBe(0x6cb2ff)
    expect(legendHex(m, 'key-a')).toBe(COLOR.unbound)
    // tones can change while a key is held, and be cleared
    m.setInput!(st(['Key_W']))
    m.update!(1)
    m.setTones!({ 'key-a': 'combat' })
    expect(legendHex(m, 'key-w')).toBe(COLOR.live)
    expect(legendHex(m, 'key-a')).toBe(0xe8641c)
    settle(m, st())
    expect(legendHex(m, 'key-w')).toBe(COLOR.unbound)
  })

  it('marks the blank space bar only while it is bound or held', () => {
    const m = buildKeyboardModel()
    const mark = legendOf(m, 'key-space')
    expect(mark.visible).toBe(false)
    settle(m, st(['Key_Space']))
    expect(mark.visible).toBe(true)
    expect(legendHex(m, 'key-space')).toBe(COLOR.live)
    settle(m, st())
    expect(mark.visible).toBe(false)
    m.setTones!({ 'key-space': 'flight' })
    expect(mark.visible).toBe(true)
    expect(legendHex(m, 'key-space')).toBe(0x6cb2ff)
    m.setTones!({})
    expect(mark.visible).toBe(false)
    // every other legend is always shown
    for (const k of KEYBOARD_KEYS) if (k.id !== 'key-space') expect(legendOf(m, k.id).visible, k.id).toBe(true)
  })
})
