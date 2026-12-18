import { describe, expect, it } from 'vitest'
import { CORNER, EDGE, edgeAt } from './frameless'

const W = 1440
const H = 900

describe('edgeAt', () => {
  it('is empty away from the edges', () => {
    expect(edgeAt(700, 450, W, H)).toBe('')
    expect(edgeAt(EDGE, EDGE, W, H)).toBe('')
    expect(edgeAt(W - EDGE - 1, H - EDGE - 1, W, H)).toBe('')
  })

  it('finds the four sides', () => {
    expect(edgeAt(700, 0, W, H)).toBe('n-resize')
    expect(edgeAt(700, H - 1, W, H)).toBe('s-resize')
    expect(edgeAt(0, 450, W, H)).toBe('w-resize')
    expect(edgeAt(W - 1, 450, W, H)).toBe('e-resize')
    expect(edgeAt(W - EDGE, 450, W, H)).toBe('e-resize')
    expect(edgeAt(700, EDGE - 1, W, H)).toBe('n-resize')
  })

  it('gives corners a larger zone along both edges', () => {
    expect(edgeAt(0, 0, W, H)).toBe('nw-resize')
    expect(edgeAt(CORNER - 1, 2, W, H)).toBe('nw-resize')
    expect(edgeAt(2, CORNER - 1, W, H)).toBe('nw-resize')
    expect(edgeAt(W - 2, CORNER - 1, W, H)).toBe('ne-resize')
    expect(edgeAt(W - CORNER, 2, W, H)).toBe('ne-resize')
    expect(edgeAt(2, H - CORNER, W, H)).toBe('sw-resize')
    expect(edgeAt(W - 1, H - 1, W, H)).toBe('se-resize')
    expect(edgeAt(W - CORNER, H - 2, W, H)).toBe('se-resize')
    // just past the corner zone it is a plain side again
    expect(edgeAt(CORNER, 2, W, H)).toBe('n-resize')
    expect(edgeAt(2, CORNER, W, H)).toBe('w-resize')
  })
})
