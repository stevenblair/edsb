import { describe, expect, it } from 'vitest'
import { nameCase } from './name-case'
import { DEVICES, buttonMapEntries, buttonMapXml, parseButtonMap } from '.'

describe('hardware names in sentence case', () => {
  it('lowers plain capitalised words after the first, and keeps legends and codes', () => {
    expect(nameCase('Rapid-fire Pull')).toBe('Rapid-fire pull')
    expect(nameCase('A4 hat Up')).toBe('A4 hat up')
    expect(nameCase('Base En1 Down')).toBe('Base En1 down')
    expect(nameCase('LDG GEAR UP')).toBe('LDG GEAR UP')
    expect(nameCase('TDC POV Left')).toBe('TDC POV left')
  })

  it('writes no name with a capitalised word after the first', () => {
    for (const d of DEVICES)
      for (const [key, name] of buttonMapEntries(d)) {
        if (d.role === 'keyboard') continue
        const later = name.split(' ').slice(1)
        expect(later.filter((w) => /^[A-Z][a-z]+$/.test(w)), `${d.id} ${key}: ${name}`).toEqual([])
      }
  })

  it('reads back the names it writes', () => {
    for (const d of DEVICES) expect(parseButtonMap(buttonMapXml(d))).toEqual(Object.fromEntries(buttonMapEntries(d)))
  })
})

describe('throttle names', () => {
  it('does not repeat a word of the control in the input', async () => {
    const { winwingOrion2F15ex } = await import('./winwing-orion2-f15ex')
    const names = Object.fromEntries(buttonMapEntries(winwingOrion2F15ex))
    expect(names.Joy_112).toBe('R detent')
    expect(names.Joy_UAxis).toBe('Slider')
    expect(names.Joy_69).toBe('WING FOLD FOLD')
  })
})
