import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { Highlighter, LIVE_RIG_TINT } from './highlight'

function part() {
  const g = new THREE.Group()
  const mat = new THREE.MeshStandardMaterial()
  g.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat))
  return { g, mat, shells: () => g.children[0].children.length }
}

describe('Highlighter on rigged (moving) models', () => {
  it('live: no outline shells and at most a faint tint (none by default)', () => {
    const h = new Highlighter()
    const a = part()
    const before = a.mat.emissive.getHex()
    h.set(null, null, [{ obj: a.g, amount: 1, rig: true }])
    expect(a.shells()).toBe(0)
    expect(LIVE_RIG_TINT).toBeLessThanOrEqual(0.15)
    if (LIVE_RIG_TINT === 0) expect(a.mat.emissive.getHex()).toBe(before)
    else expect(a.mat.emissiveIntensity).toBeCloseTo(LIVE_RIG_TINT)
    h.clear()
    expect(a.mat.emissive.getHex()).toBe(before)
  })

  it('unrigged live keeps the outline and the stronger glow', () => {
    const h = new Highlighter()
    const a = part()
    h.set(null, null, [{ obj: a.g, amount: 1 }])
    expect(a.shells()).toBeGreaterThan(0)
    expect(a.mat.emissiveIntensity).toBeGreaterThan(0.5)
  })

  it('held draws nothing on a rigged model, the thin outline otherwise', () => {
    const h = new Highlighter()
    const a = part()
    const b = part()
    h.set(null, null, [], [
      { obj: a.g, rig: true },
      { obj: b.g, rig: false },
    ])
    expect(a.shells()).toBe(0)
    expect(b.shells()).toBe(1)
  })

  it('live + selected on a rigged model is the selected outline in the live colour, with no fill', () => {
    const h = new Highlighter()
    const a = part()
    h.set(null, a.g, [{ obj: a.g, amount: 1, rig: true }])
    // no fill: the part's own look is kept, so a hat's tilt still shows
    expect(a.mat.emissiveIntensity).toBe(0)
    expect(a.shells()).toBe(2) // the selection's two layers, drawn in the live colour
  })
})
