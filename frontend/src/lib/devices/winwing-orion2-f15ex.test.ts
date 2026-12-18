import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { winwingOrion2F15ex as dev } from './winwing-orion2-f15ex'

const bindsPath = fileURLToPath(new URL('../../../../testdata/Bindings/Custom.4.2.binds', import.meta.url))

const allKeys = dev.controls.flatMap((c) => c.inputs.map((i) => i.key))

describe('WinWing Orion 2 + F-15EX device definition', () => {
  it('has the expected id and role', () => {
    expect(dev.id).toBe('4098BD64')
    expect(dev.role).toBe('throttle')
  })

  it('has no duplicate control ids or keys', () => {
    const ids = dev.controls.map((c) => c.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(new Set(allKeys).size).toBe(allKeys.length)
    for (const id of ids) expect(id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/)
  })

  it('covers every key the user has bound on this device', () => {
    const text = readFileSync(bindsPath, 'utf8')
    const bound = new Set<string>()
    for (const m of text.matchAll(/Device="4098BD64" Key="([^"]+)"/g)) {
      bound.add(m[1].replace(/^(Pos|Neg)_/, ''))
    }
    expect(bound.size).toBeGreaterThan(10)
    const keys = new Set(allKeys)
    const missing = [...bound].filter((k) => !keys.has(k))
    expect(missing).toEqual([])
  })

  it('covers every template button (1-44, 50-62, 65-113) and the template axes', () => {
    const keys = new Set(allKeys)
    const notInTemplate = new Set([45, 46, 47, 48, 49, 63, 64])
    for (let n = 1; n <= 113; n++) {
      if (notInTemplate.has(n)) continue
      expect(keys.has(`Joy_${n}`), `Joy_${n}`).toBe(true)
    }
    for (const a of ['X', 'Y', 'Z', 'RX', 'RY', 'RZ', 'U', 'V']) expect(keys.has(`Joy_${a}Axis`)).toBe(true)
  })

  it('numbers the base as the official T2 base manual does', () => {
    const keysOf = (id: string) => dev.controls.find((c) => c.id === id)?.inputs.map((i) => i.key)
    const manual: Record<string, number[]> = {
      'launch-bar': [65, 66],
      hook: [67, 68],
      'wing-fold': [69, 70, 71, 72],
      'ldg-gear': [73, 74],
      'park-brake': [75, 76],
      flap: [77, 78, 79],
      'panel-button': [80],
      ag: [81],
      aa: [82],
      hmd: [83, 84, 85],
      roll: [86, 87, 88],
      pitch: [89, 90, 91],
      'adv-mode': [92],
      'master-arm': [93, 94, 95],
      jett: [96],
      hdg: [97, 98, 99],
      crs: [100, 101, 102],
      'panel-lts': [103, 104, 105],
    }
    for (const [id, nums] of Object.entries(manual)) expect(keysOf(id), id).toEqual(nums.map((n) => `Joy_${n}`))
    expect(keysOf('rh-lever')).toEqual(['Joy_RXAxis', 'Joy_30', 'Joy_1'])
    expect(keysOf('lh-lever')).toEqual(['Joy_RYAxis', 'Joy_31', 'Joy_2'])
  })

  it('marks only controls confirmed by the manual or on a real unit as verified', () => {
    const verified = dev.controls.filter((c) => c.verified).map((c) => c.id).sort()
    expect(verified).toEqual(
      ['aa', 'adv-mode', 'ag', 'crs', 'hdg', 'hmd', 'jett', 'lh-lever', 'panel-button', 'panel-lts', 'rh-lever', 'wing-fold'].sort(),
    )
  })

  it('names every key for the buttonMap within 24 characters', () => {
    for (const k of allKeys) {
      const n = dev.buttonMapNames[k]
      expect(n, k).toBeTruthy()
      expect(n.length, n).toBeLessThanOrEqual(24)
    }
    expect(Object.keys(dev.buttonMapNames).sort()).toEqual([...allKeys].sort())
  })
})
