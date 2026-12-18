import { describe, expect, it } from 'vitest'
import { layoutCallouts, type LayoutItem, type LayoutOptions, type Side } from './layout'

function rng(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 2 ** 32
  }
}

function makeItems(n: number, seed: number, o: { width: number; height: number }): LayoutItem[] {
  const r = rng(seed)
  return Array.from({ length: n }, (_, i) => ({
    key: `k${i}`,
    ax: o.width * (0.3 + r() * 0.4),
    ay: o.height * (0.2 + r() * 0.6),
    wFull: 90 + Math.round(r() * 140),
    wCompact: 120,
    hFull: 24 + Math.floor(r() * 5) * 16,
    hCompact: 20,
    priority: Math.floor(r() * 4),
  }))
}

function opts(width: number, height: number, extra: Partial<LayoutOptions> = {}): LayoutOptions {
  return {
    width,
    height,
    top: 48,
    bottom: 16,
    margin: 16,
    gap: 6,
    hug: 40,
    midGap: 24,
    centerX: width / 2,
    model: { minX: width * 0.3, maxX: width * 0.7, minY: height * 0.2, maxY: height * 0.8 },
    hintH: 22,
    ...extra,
  }
}

function assertSane(items: LayoutItem[], o: LayoutOptions) {
  const res = layoutCallouts(items, o)
  const shown = res.items.filter((p) => p.shown)
  // In bounds.
  for (const p of shown) {
    expect(p.x).toBeGreaterThanOrEqual(o.margin - 0.01)
    expect(p.x + p.w).toBeLessThanOrEqual(o.width - o.margin + 0.01)
    expect(p.y).toBeGreaterThanOrEqual(o.top - 0.01)
    expect(p.y + p.h).toBeLessThanOrEqual(o.height - o.bottom + 0.01)
  }
  // No overlaps (any pair, either column).
  for (let i = 0; i < shown.length; i++)
    for (let j = i + 1; j < shown.length; j++) {
      const a = shown[i]
      const b = shown[j]
      const overlapX = a.x < b.x + b.w && b.x < a.x + a.w
      const overlapY = a.y < b.y + b.h && b.y < a.y + a.h
      expect(overlapX && overlapY, `${a.key} overlaps ${b.key}`).toBe(false)
    }
  // Order within a column follows anchor order (no leader-line crossings).
  for (const side of ['left', 'right'] as Side[]) {
    const col = shown
      .filter((p) => p.side === side)
      .map((p) => ({ p, it: items.find((i) => i.key === p.key)! }))
      .sort((a, b) => a.it.ay - b.it.ay || items.indexOf(a.it) - items.indexOf(b.it))
    for (let i = 1; i < col.length; i++) expect(col[i].p.y).toBeGreaterThan(col[i - 1].p.y)
  }
  // Hint bookkeeping matches.
  const hiddenCount = res.items.filter((p) => !p.shown).length
  expect(res.hidden.left + res.hidden.right).toBe(hiddenCount)
  return res
}

describe('layoutCallouts', () => {
  it('places a handful of callouts in full mode on the side of their anchor', () => {
    const o = opts(1400, 900)
    const items: LayoutItem[] = [
      { key: 'a', ax: 500, ay: 300, wFull: 140, wCompact: 100, hFull: 40, hCompact: 20, priority: 1 },
      { key: 'b', ax: 520, ay: 305, wFull: 120, wCompact: 100, hFull: 56, hCompact: 20, priority: 1 },
      { key: 'c', ax: 900, ay: 400, wFull: 160, wCompact: 100, hFull: 40, hCompact: 20, priority: 1 },
    ]
    const res = assertSane(items, o)
    expect(res.compacted).toBe(0)
    expect(res.items.map((p) => p.side)).toEqual(['left', 'left', 'right'])
    // Left column hugs the model: right edges aligned at model.minX - hug.
    expect(res.items[0].x + res.items[0].w).toBeCloseTo(o.model!.minX - o.hug)
    // Leader start point is on the inner edge.
    expect(res.items[2].px).toBe(res.items[2].x)
  })

  it('never overlaps or leaves bounds across many random scenes', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const w = 700 + (seed % 7) * 150
      const h = 500 + (seed % 5) * 120
      assertSane(makeItems(5 + (seed % 70), seed, { width: w, height: h }), opts(w, h))
    }
  })

  it('degrades: compact first, then prunes low priority with a hint count', () => {
    const o = opts(1200, 700)
    const items = makeItems(90, 7, o)
    items[3].priority = 100
    items[3].pinned = true
    const res = assertSane(items, o)
    expect(res.compacted).toBeGreaterThan(0)
    expect(res.hidden.left + res.hidden.right).toBeGreaterThan(0)
    expect(res.items[3].shown).toBe(true)
    const side = res.hidden.left ? 'left' : 'right'
    expect(res.hints[side]).not.toBeNull()
  })

  it('is deterministic and keeps input order in the output', () => {
    const o = opts(1100, 800)
    const items = makeItems(30, 3, o)
    const a = layoutCallouts(items, o)
    const b = layoutCallouts(items, o)
    expect(a).toEqual(b)
    expect(a.items.map((p) => p.key)).toEqual(items.map((i) => i.key))
  })

  it('keeps a callout on its previous side within the hysteresis band', () => {
    const o = opts(1000, 800, { sideHysteresis: 30 })
    const items: LayoutItem[] = [{ key: 'a', ax: 510, ay: 300, wFull: 100, wCompact: 100, hFull: 40, hCompact: 20, priority: 1 }]
    expect(layoutCallouts(items, o).items[0].side).toBe('right')
    expect(layoutCallouts(items, { ...o, prevSide: new Map([['a', 'left']]) }).items[0].side).toBe('left')
    items[0].ax = 560
    expect(layoutCallouts(items, { ...o, prevSide: new Map([['a', 'left']]) }).items[0].side).toBe('right')
  })

  it('needs spare room before leaving compact mode (no flicker at the threshold)', () => {
    const o = opts(1200, 400, { model: null })
    // 6 boxes of 50px + gaps = 330 per side; avail = 336.
    const items: LayoutItem[] = Array.from({ length: 12 }, (_, i) => ({
      key: `k${i}`,
      ax: i < 6 ? 300 : 900,
      ay: 100 + (i % 6) * 30,
      wFull: 100,
      wCompact: 90,
      hFull: 50,
      hCompact: 20,
      priority: 1,
    }))
    expect(layoutCallouts(items, o).compacted).toBe(0)
    const prev = new Set(items.map((i) => i.key))
    expect(layoutCallouts(items, { ...o, prevCompact: prev }).compacted).toBeGreaterThan(0)
  })

  it('compacts only as many boxes as needed, lowest priority first, pinned last', () => {
    const o = opts(1200, 400, { model: null })
    // One side: 7 boxes of 50px + 6 gaps = 386 > 336 available.
    const items: LayoutItem[] = Array.from({ length: 14 }, (_, i) => ({
      key: `k${i}`,
      ax: i < 7 ? 300 : 900,
      ay: 80 + (i % 7) * 40,
      wFull: 100,
      wCompact: 90,
      hFull: 50,
      hCompact: 20,
      priority: i % 7 === 0 ? 1 : 5,
      pinned: i === 1,
    }))
    const res = assertSane(items, o)
    expect(res.hidden.left + res.hidden.right).toBe(0)
    expect(res.items[0].compact).toBe(true)
    expect(res.items[1].compact).toBe(false)
    expect(res.compacted).toBeLessThan(14)
  })

  it('rebalances an overflowing side onto the free one before going compact', () => {
    const o = opts(1400, 500, { model: null })
    const items: LayoutItem[] = Array.from({ length: 10 }, (_, i) => ({
      key: `k${i}`,
      ax: 300 + i * 10,
      ay: 100 + i * 20,
      wFull: 120,
      wCompact: 90,
      hFull: 50,
      hCompact: 20,
      priority: 1,
    }))
    const res = assertSane(items, o)
    expect(res.compacted).toBe(0)
    expect(res.items.some((p) => p.side === 'right')).toBe(true)
  })

  describe('compactByDefault', () => {
    const box = (key: string, ax: number, ay: number, extra: Partial<LayoutItem> = {}): LayoutItem => ({
      key,
      ax,
      ay,
      wFull: 160,
      wCompact: 120,
      hFull: 72,
      hCompact: 20,
      priority: 1,
      ...extra,
    })

    it('shows single lines however much room there is, except the box to expand', () => {
      const o = opts(1400, 900, { compactByDefault: true })
      const items = [box('a', 500, 300), box('b', 520, 360, { expand: true }), box('c', 900, 400)]
      const res = assertSane(items, o)
      expect(res.items.map((p) => p.compact)).toEqual([true, false, true])
      expect(res.items[1].h).toBe(72)
      // Without it the same boxes are full, as before.
      expect(layoutCallouts(items, opts(1400, 900)).compacted).toBe(0)
    })

    it('squeezes the expanded box only when there is no room for it', () => {
      // Twelve boxes a side, so moving boxes across cannot help. Single lines take 12 x 20 + 11 x 6
      // = 306 px a column; with the expanded box in full the left one needs 358.
      const items = Array.from({ length: 24 }, (_, i) => box(`k${i}`, i < 12 ? 300 : 900, 60 + (i % 12) * 20, { expand: i === 5 }))
      const roomy = assertSane(items, opts(1200, 900, { model: null, compactByDefault: true }))
      expect(roomy.items[5].compact).toBe(false)
      expect(roomy.compacted).toBe(23)
      // 320 px usable: every single line fits, the full box does not.
      const tight = assertSane(items, opts(1200, 384, { model: null, compactByDefault: true }))
      expect(tight.items[5].compact).toBe(true)
      expect(tight.hidden.left + tight.hidden.right).toBe(0)
    })

    it('opens several boxes at once and, short of room, keeps the selected one full', () => {
      // Left: twelve boxes, three of them to open (pinned, as the overlay marks them): two pressed
      // controls (priority 800) and the selected one (1000), which has the most lines. Right: sixteen
      // single lines, so nothing can move across. Single lines take 306 px on the left, 392 with the
      // selected box in full and 496 with all three.
      const open: Record<number, Partial<LayoutItem>> = {
        2: { expand: true, pinned: true, priority: 800 },
        5: { expand: true, pinned: true, priority: 1000, hFull: 106 },
        8: { expand: true, pinned: true, priority: 800 },
      }
      const items = [
        ...Array.from({ length: 12 }, (_, i) => box(`l${i}`, 300, 60 + i * 20, open[i])),
        ...Array.from({ length: 16 }, (_, i) => box(`r${i}`, 900, 60 + i * 15)),
      ]
      const roomy = assertSane(items, opts(1200, 900, { model: null, compactByDefault: true }))
      expect([2, 5, 8].map((i) => roomy.items[i].compact)).toEqual([false, false, false])
      // 420 px usable: the single lines and one full box. The selected one keeps its lines, although
      // shrinking it would save the most.
      const tight = assertSane(items, opts(1200, 484, { model: null, compactByDefault: true }))
      expect([2, 5, 8].map((i) => tight.items[i].compact)).toEqual([true, false, true])
      expect(tight.hidden.left + tight.hidden.right).toBe(0)
    })

    it('never overlaps or leaves bounds across many random scenes', () => {
      for (let seed = 1; seed <= 40; seed++) {
        const w = 700 + (seed % 7) * 150
        const h = 500 + (seed % 5) * 120
        const items = makeItems(5 + (seed % 70), seed, { width: w, height: h })
        items[seed % items.length].expand = true
        // Several open at once, as when buttons are held: pinned, like the overlay marks them.
        for (const i of [seed % 3, (seed * 7) % items.length]) Object.assign(items[i], { expand: true, pinned: true, priority: 800 })
        assertSane(items, opts(w, h, { compactByDefault: true }))
      }
    })
  })

  it('caps widths so columns fit a narrow viewport', () => {
    const o = opts(320, 600)
    const items: LayoutItem[] = [
      { key: 'a', ax: 100, ay: 200, wFull: 260, wCompact: 100, hFull: 40, hCompact: 20, priority: 1 },
      { key: 'b', ax: 220, ay: 200, wFull: 260, wCompact: 100, hFull: 40, hCompact: 20, priority: 1 },
    ]
    const res = assertSane(items, o)
    expect(res.items[0].w).toBeLessThan(260)
  })
})
