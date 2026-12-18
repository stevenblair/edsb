// Pure "label column" layout for callouts. No DOM, no three.js: screen-space numbers in, boxes out.
//
// Anchors are split into a left and a right column by screen x relative to the model's projected
// centre (with hysteresis so callouts do not flip sides while orbiting). Each column hugs the
// model's projected bounding box when there is room (short leader lines when zoomed out) and sits
// at the viewport edge otherwise. Within a column boxes keep the vertical order of their anchors
// and are de-overlapped by merging colliding boxes into blocks centred on the mean of their
// desired positions (minimal total displacement). When a column does not fit we degrade in steps:
// (1) move the boxes nearest the centre line to the other column if it has room, (2) compact
// individual boxes to a single line - hidden-anchor boxes and biggest savings first, pinned boxes
// last and the least important of those first - (3) rebalance again with compact sizes, (4) drop
// the lowest-priority boxes and report how many were hidden per side.
// Compaction has hysteresis: a box compacted last frame only expands again when there is spare
// room, so nothing flickers at the threshold.
// With `compactByDefault` every box starts as a single line and only those marked `expand` (the
// selected, the hovered and every pressed control) are shown in full, room allowing; the steps
// above still apply.

export type Side = 'left' | 'right'

export interface LayoutItem {
  key: string
  /** Anchor in viewport px. */
  ax: number
  ay: number
  /** Box sizes in px for full and compact (single-line) rendering. */
  wFull: number
  wCompact: number
  hFull: number
  hCompact: number
  /** Higher = kept (and kept full) longer when space runs out. */
  priority: number
  /** Compact/drop only as a last resort (selected, hovered, live and pressed controls). */
  pinned?: boolean
  /** Anchor hidden from the camera: compacted and dropped before visible ones. */
  dim?: boolean
  /** With `compactByDefault`: shown in full (room allowing) while the rest are single lines. Any number of boxes. */
  expand?: boolean
}

export interface Rect {
  minX: number
  maxX: number
  minY: number
  maxY: number
}

export interface LayoutOptions {
  width: number
  height: number
  /** Usable vertical band (px from top / from bottom). */
  top: number
  bottom: number
  /** Gap between a column and the viewport edge. */
  margin: number
  /** Vertical gap between boxes. */
  gap: number
  /** Gap between a column and the model's projected bounds when hugging. */
  hug: number
  /** Minimum horizontal gap between the two columns. */
  midGap: number
  /** Projected model centre x used to split sides. */
  centerX: number
  /** Projected model bounds (viewport px), or null to place columns at the edges. */
  model: Rect | null
  /** Height reserved at the bottom of a column for the "+N more" hint when anything is hidden. */
  hintH: number
  /** Previous side per key: an anchor must cross the centre by this many px to switch. */
  prevSide?: ReadonlyMap<string, Side>
  sideHysteresis?: number
  /** Keys compacted in the previous frame; they expand only with `compactSlack` spare room. */
  prevCompact?: ReadonlySet<string>
  compactSlack?: number
  /** Compact every box. */
  forceCompact?: boolean
  /** Single-line boxes except those marked `expand`, which are compacted only when they do not fit. */
  compactByDefault?: boolean
}

export interface PlacedItem {
  key: string
  shown: boolean
  compact: boolean
  side: Side
  /** Top-left of the box. */
  x: number
  y: number
  w: number
  h: number
  /** Point on the box edge where the leader line starts. */
  px: number
  py: number
}

export interface LayoutResult {
  /** Same order as the input items. */
  items: PlacedItem[]
  /** Number of shown boxes rendered compact. */
  compacted: number
  hidden: Record<Side, number>
  /** Where the "+N more" hint goes per side (top-left), null when nothing is hidden on that side. */
  hints: Record<Side, { x: number; y: number; w: number } | null>
}

interface Work {
  item: LayoutItem
  idx: number
  side: Side
  compact: boolean
  shown: boolean
}

const clamp = (v: number, lo: number, hi: number) => (hi < lo ? lo : v < lo ? lo : v > hi ? hi : v)
const hOf = (w: Work) => (w.compact ? w.item.hCompact : w.item.hFull)
const wOf = (w: Work) => (w.compact ? w.item.wCompact : w.item.wFull)

function stackHeight(list: readonly Work[], gap: number): number {
  let s = 0
  let n = 0
  for (const w of list) {
    if (!w.shown) continue
    s += hOf(w)
    n++
  }
  return s + Math.max(0, n - 1) * gap
}

/** Moves items from an overflowing side to the other while it has room. Closest to centre first. */
function rebalance(left: Work[], right: Work[], avail: number, gap: number) {
  const move = (from: Work[], to: Work[], toSide: Side) => {
    const order = [...from].sort((a, b) =>
      toSide === 'right' ? b.item.ax - a.item.ax || a.idx - b.idx : a.item.ax - b.item.ax || a.idx - b.idx,
    )
    for (const w of order) {
      if (stackHeight(from, gap) <= avail) break
      if (stackHeight(to, gap) + gap + hOf(w) > avail) break
      from.splice(from.indexOf(w), 1)
      to.push(w)
      w.side = toSide
    }
  }
  if (stackHeight(left, gap) > avail) move(left, right, 'right')
  if (stackHeight(right, gap) > avail) move(right, left, 'left')
}

/**
 * Compacts boxes in one column until it fits, then re-expands previously compact ones if room.
 * `stay` marks boxes that are single lines by default and are never re-expanded here.
 */
function compactColumn(list: Work[], avail: number, gap: number, slack: number, stay: (w: Work) => boolean = () => false) {
  const saving = (w: Work) => w.item.hFull - w.item.hCompact
  const order = [...list].sort(
    (a, b) =>
      Number(!!a.item.pinned) - Number(!!b.item.pinned) ||
      // Pinned boxes give way in order of importance (several can be open at once: the selected one
      // and every control being pressed), so the selected one keeps its lines longest.
      (a.item.pinned && b.item.pinned ? a.item.priority - b.item.priority : 0) ||
      Number(!!b.item.dim) - Number(!!a.item.dim) ||
      saving(b) - saving(a) ||
      a.item.priority - b.item.priority ||
      a.idx - b.idx,
  )
  for (const w of order) {
    if (stackHeight(list, gap) <= avail) break
    if (!w.compact && saving(w) > 0) w.compact = true
  }
  // Expand (highest priority first) while it still leaves `slack` spare.
  const room = avail * (1 - slack)
  for (let i = order.length - 1; i >= 0; i--) {
    const w = order[i]
    if (!w.compact || stay(w)) continue
    if (stackHeight(list, gap) + saving(w) <= room) w.compact = false
  }
}

/** Keeps the highest-priority items that fit in `avail`; returns the number hidden. */
function prune(list: Work[], avail: number, gap: number, hintH: number): number {
  if (stackHeight(list, gap) <= avail) return 0
  const budget = avail - hintH
  const order = [...list].sort(
    (a, b) =>
      Number(!!b.item.pinned) - Number(!!a.item.pinned) ||
      Number(!!a.item.dim) - Number(!!b.item.dim) ||
      b.item.priority - a.item.priority ||
      a.idx - b.idx,
  )
  let used = 0
  let n = 0
  let hidden = 0
  for (const w of order) {
    const need = hOf(w) + (n > 0 ? gap : 0)
    if (used + need <= budget) {
      used += need
      n++
    } else {
      w.shown = false
      hidden++
    }
  }
  return hidden
}

/** De-overlaps one column vertically, preserving anchor order. Returns each box's top. */
function distribute(list: Work[], top: number, bottom: number, gap: number): Map<Work, number> {
  const sorted = list.filter((w) => w.shown).sort((a, b) => a.item.ay - b.item.ay || a.idx - b.idx)
  interface Block {
    members: Work[]
    /** Sum over members of the block top each member would like. */
    sumTop: number
    height: number
    top: number
  }
  const blocks: Block[] = []
  const place = (b: Block) => {
    b.top = clamp(b.sumTop / b.members.length, top, bottom - b.height)
  }
  for (const w of sorted) {
    const h = hOf(w)
    const b: Block = { members: [w], sumTop: w.item.ay - h / 2, height: h, top: 0 }
    place(b)
    blocks.push(b)
    while (blocks.length > 1) {
      const cur = blocks[blocks.length - 1]
      const prev = blocks[blocks.length - 2]
      if (prev.top + prev.height + gap <= cur.top + 1e-6) break
      // Members of `cur` sit `shift` lower inside the merged block.
      const shift = prev.height + gap
      prev.sumTop += cur.sumTop - shift * cur.members.length
      prev.members.push(...cur.members)
      prev.height += gap + cur.height
      place(prev)
      blocks.pop()
    }
  }
  const out = new Map<Work, number>()
  for (const b of blocks) {
    let y = b.top
    for (const w of b.members) {
      out.set(w, y)
      y += hOf(w) + gap
    }
  }
  return out
}

export function layoutCallouts(items: readonly LayoutItem[], o: LayoutOptions): LayoutResult {
  const hyst = o.sideHysteresis ?? 0
  const top = o.top
  const bottom = o.height - o.bottom
  const avail = Math.max(0, bottom - top)

  /** A single line by default (compactByDefault and not to be expanded). */
  const stay = (w: Work) => !!o.compactByDefault && !w.item.expand
  const work: Work[] = items.map((item, idx) => {
    const prev = o.prevSide?.get(item.key)
    let side: Side = item.ax < o.centerX ? 'left' : 'right'
    if (prev === 'left' && item.ax < o.centerX + hyst) side = 'left'
    else if (prev === 'right' && item.ax >= o.centerX - hyst) side = 'right'
    const compact = !!o.forceCompact || (!!o.compactByDefault && !item.expand) || !!o.prevCompact?.has(item.key)
    return { item, idx, side, compact, shown: true }
  })
  const left = work.filter((w) => w.side === 'left')
  const right = work.filter((w) => w.side === 'right')

  // (1) rebalance using full (default) sizes, (2) compact, (3) prune.
  if (!o.forceCompact) {
    const hDefault = (w: Work) => (stay(w) ? w.item.hCompact : w.item.hFull)
    const full = (l: Work[]) => l.reduce((s, w) => s + hDefault(w), 0) + Math.max(0, l.length - 1) * o.gap
    if (full(left) > avail || full(right) > avail) {
      const saved = work.map((w) => w.compact)
      for (const w of work) w.compact = stay(w)
      rebalance(left, right, avail, o.gap)
      work.forEach((w, i) => (w.compact = saved[i]))
    }
    const slack = o.compactSlack ?? 0.1
    compactColumn(left, avail, o.gap, slack, stay)
    compactColumn(right, avail, o.gap, slack, stay)
    if (stackHeight(left, o.gap) > avail || stackHeight(right, o.gap) > avail) {
      // Still overflowing: rebalance with everything compact, then re-expand where room allows.
      for (const w of work) w.compact = true
      rebalance(left, right, avail, o.gap)
      compactColumn(left, avail, o.gap, slack, stay)
      compactColumn(right, avail, o.gap, slack, stay)
    }
  } else if (stackHeight(left, o.gap) > avail || stackHeight(right, o.gap) > avail) {
    rebalance(left, right, avail, o.gap)
  }
  const hidden: Record<Side, number> = {
    left: prune(left, avail, o.gap, o.hintH),
    right: prune(right, avail, o.gap, o.hintH),
  }

  // Column x positions. Widths are capped so the two columns can never collide.
  const maxW = Math.max(40, (o.width - 2 * o.margin - o.midGap) / 2)
  const colW = (list: Work[]) => list.reduce((m, w) => (w.shown ? Math.max(m, Math.min(wOf(w), maxW)) : m), 0)
  const wl = colW(left)
  const wr = colW(right)
  const mid = o.width / 2
  const leftEdgeMin = o.margin + wl
  let leftRight = o.model ? o.model.minX - o.hug : leftEdgeMin
  leftRight = clamp(leftRight, leftEdgeMin, Math.max(leftEdgeMin, mid - o.midGap / 2))
  const rightEdgeMax = o.width - o.margin - wr
  let rightLeft = o.model ? o.model.maxX + o.hug : rightEdgeMax
  rightLeft = clamp(rightLeft, Math.min(rightEdgeMax, mid + o.midGap / 2), rightEdgeMax)
  if (wl > 0 && wr > 0 && leftRight + o.midGap > rightLeft) {
    const m = clamp((leftRight + rightLeft) / 2, leftEdgeMin + o.midGap / 2, rightEdgeMax - o.midGap / 2)
    leftRight = m - o.midGap / 2
    rightLeft = m + o.midGap / 2
  }

  const ysL = distribute(left, top, bottom - (hidden.left ? o.hintH : 0), o.gap)
  const ysR = distribute(right, top, bottom - (hidden.right ? o.hintH : 0), o.gap)

  const placed: PlacedItem[] = new Array(items.length)
  let compacted = 0
  for (const w of work) {
    const bw = Math.min(wOf(w), maxW)
    const h = hOf(w)
    const y = (w.side === 'left' ? ysL : ysR).get(w) ?? 0
    const x = w.side === 'left' ? leftRight - bw : rightLeft
    if (w.shown && w.compact) compacted++
    placed[w.idx] = {
      key: w.item.key,
      shown: w.shown,
      compact: w.compact,
      side: w.side,
      x,
      y,
      w: bw,
      h,
      px: w.side === 'left' ? x + bw : x,
      py: y + h / 2,
    }
  }

  const hintFor = (side: Side) => {
    if (!hidden[side]) return null
    const w = Math.max(side === 'left' ? wl : wr, 90)
    return { x: side === 'left' ? leftRight - w : rightLeft, y: bottom - o.hintH + 2, w }
  }

  return { items: placed, compacted, hidden, hints: { left: hintFor('left'), right: hintFor('right') } }
}
