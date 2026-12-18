import { describe, expect, it } from 'vitest'
import { VIEW_KEYS, viewCommandFor } from './view-keys'

const key = (k: string, mods: Partial<{ ctrlKey: boolean; metaKey: boolean; altKey: boolean }> = {}) => ({ key: k, ctrlKey: false, metaKey: false, altKey: false, ...mods })

describe('View menu keys', () => {
  it('gives every command its own key', () => {
    const keys = Object.values(VIEW_KEYS)
    expect(new Set(keys).size).toBe(keys.length)
    for (const k of keys) expect(k).toHaveLength(1)
  })

  it('maps a plain key press to its command, letters either case', () => {
    expect(viewCommandFor(key('d'))).toBe('pilot')
    expect(viewCommandFor(key('D'))).toBe('pilot')
    expect(viewCommandFor(key('1'))).toBe('front')
    expect(viewCommandFor(key('2'))).toBe('top')
    expect(viewCommandFor(key('3'))).toBe('left')
    expect(viewCommandFor(key('4'))).toBe('right')
    expect(viewCommandFor(key('0'))).toBe('fit')
    expect(viewCommandFor(key('i'))).toBe('save')
  })

  it('leaves other keys and modified presses alone (F frames the selection; Ctrl+P prints)', () => {
    expect(viewCommandFor(key('f'))).toBeNull()
    expect(viewCommandFor(key('5'))).toBeNull()
    expect(viewCommandFor(key('ArrowLeft'))).toBeNull()
    expect(viewCommandFor(key('p', { ctrlKey: true }))).toBeNull()
    expect(viewCommandFor(key('1', { altKey: true }))).toBeNull()
  })
})
