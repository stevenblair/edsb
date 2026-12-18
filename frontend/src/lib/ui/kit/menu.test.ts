import { describe, expect, it } from 'vitest'
import { menuStep } from './menu'

describe('menuStep', () => {
  it('moves down and up with wrap-around, and jumps to the ends', () => {
    expect(menuStep('ArrowDown', 0, 4)).toBe(1)
    expect(menuStep('ArrowDown', 3, 4)).toBe(0)
    expect(menuStep('ArrowUp', 0, 4)).toBe(3)
    expect(menuStep('Home', 2, 4)).toBe(0)
    expect(menuStep('End', 1, 4)).toBe(3)
  })

  it('starts from the first or last item when nothing has focus', () => {
    expect(menuStep('ArrowDown', -1, 4)).toBe(0)
    expect(menuStep('ArrowUp', -1, 4)).toBe(3)
  })

  it('skips disabled items, and ignores other keys', () => {
    const disabled = new Set([1, 3])
    const skip = (j: number) => disabled.has(j)
    expect(menuStep('ArrowDown', 0, 4, skip)).toBe(2)
    expect(menuStep('ArrowDown', 2, 4, skip)).toBe(0)
    expect(menuStep('End', 0, 4, skip)).toBe(2)
    expect(menuStep('Enter', 0, 4)).toBe(-1)
    expect(menuStep('ArrowDown', 0, 2, () => true)).toBe(-1)
    expect(menuStep('Home', -1, 0)).toBe(-1)
  })
})
