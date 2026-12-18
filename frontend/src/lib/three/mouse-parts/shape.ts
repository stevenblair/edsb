// The outer skin of the Mouse as numbers: no three.js here.
//
// Frame (millimetres): x to the user's right, y up from the desk, +z towards the user. The front
// of the mouse (buttons, scroll wheel) is at -z, the thumb rest on the user's left at -x.
//
// The body is a loft through cross-sections taken every millimetre or so along z. A section is a
// closed ring through 22 key points whose positions come from the outline and profile curves
// below, which were measured off product images and a CC BY 4.0 photo set on Wikimedia
// Commons ("Logitech MX Master 3S HS01..HS21", by Hayden Schiff). Going round a ring, seen from behind:
//
//   bottom centre -> right toe -> right flank (a superellipse quadrant) -> peak of the hump
//   -> left shoulder -> thumb wall -> concave sweep into the thumb rest -> its rim -> bottom
//
// Where there is no thumb rest (the front third) the sweep collapses onto the wall, and at the two
// ends the whole ring shrinks to the lip of the buttons and to the tail.

export const LENGTH = 124.9
export const WIDTH = 84.3
export const HEIGHT = 51
/** Front and rear ends. */
export const ZF = -LENGTH / 2
export const ZR = LENGTH / 2

export type Knots = readonly (readonly [number, number])[]

/** Monotone cubic (Fritsch-Carlson) through (t, value) knots: smooth, never overshoots, clamped. */
export function mono(knots: Knots): (t: number) => number {
  const n = knots.length
  const xs = knots.map((k) => k[0])
  const ys = knots.map((k) => k[1])
  const d: number[] = []
  for (let i = 0; i < n - 1; i++) d.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]))
  const m: number[] = [d[0]]
  for (let i = 1; i < n - 1; i++) {
    if (d[i - 1] * d[i] <= 0) m.push(0)
    else {
      const h0 = xs[i] - xs[i - 1]
      const h1 = xs[i + 1] - xs[i]
      const w1 = 2 * h1 + h0
      const w2 = h1 + 2 * h0
      m.push((w1 + w2) / (w1 / d[i - 1] + w2 / d[i]))
    }
  }
  m.push(d[n - 2])
  return (t: number) => {
    if (t <= xs[0]) return ys[0]
    if (t >= xs[n - 1]) return ys[n - 1]
    let i = 0
    while (t > xs[i + 1]) i++
    const h = xs[i + 1] - xs[i]
    const u = (t - xs[i]) / h
    const u2 = u * u
    const u3 = u2 * u
    return (2 * u3 - 3 * u2 + 1) * ys[i] + (u3 - 2 * u2 + u) * h * m[i] + (-2 * u3 + 3 * u2) * ys[i + 1] + (u3 - u2) * h * m[i + 1]
  }
}

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t
export function smooth(e0: number, e1: number, x: number) {
  const t = clamp((x - e0) / (e1 - e0), 0, 1)
  return t * t * (3 - 2 * t)
}

// ------------------------------------------------------------------ outline and profile curves
// All by z (mm). Plan outline first: the right edge, the left edge of the upper body (buttons and
// hump), and the left-most extent (the thumb rest where there is one).

/** Right edge. The front runs back at a slant from the tip under the index finger. */
export const xRight = mono([
  [-62.45, -7.6], [-62.2, -4.5], [-61.5, 1], [-60.5, 6.5], [-59, 13], [-57, 20], [-55, 26.5], [-53, 31.5], [-51.4, 34],
  [-49, 35.8], [-45, 36.9], [-40, 37.7], [-30, 39], [-14, 40.3], [-1, 41.6], [11.7, 42.15], [24.7, 41.6], [37.7, 38.4],
  [48, 31.9], [54, 25.5], [57.5, 20], [60, 14.5], [61.5, 9], [62.2, 3], [62.45, -6.2],
])

/** Left edge of the upper body: the left button, then the lip of the hump over the thumb wheel. */
export const xLeft = mono([
  [-62.45, -8.2], [-62.2, -10.5], [-61.5, -12.6], [-60.5, -14], [-59, -15.1], [-57, -15.9], [-54.6, -16.3], [-50, -16.5],
  [-23, -16.5], [0, -16.8], [12, -16.5], [20, -16.2], [28, -16], [36, -15.5], [45, -14], [52, -12.5], [58, -10.5],
  [61.5, -8.5], [62.45, -7],
])

/** Left-most extent: the edge of the thumb rest, which grows out of the body from z = -22. */
export const xWing = mono([
  [-62.45, -8.4], [-62.2, -10.9], [-61.5, -13], [-60.5, -14.4], [-59, -15.4], [-57, -16.1], [-54.6, -16.4], [-50, -16.5],
  [-30, -16.6], [-24, -17.2], [-22, -18.6], [-20, -21.5], [-16, -27], [-13, -30.5], [-11, -33], [-9, -35.8], [-6.5, -38],
  [-4, -39], [6.5, -40.3], [18, -41.6], [27, -42.15], [35, -41.2], [43, -38.4], [50.7, -31.9], [58.5, -20.2],
  [60.5, -15.5], [61.7, -11.5], [62.2, -9.5], [62.45, -7.4],
])

/** Foot of the thumb wall, where it turns out into the thumb rest. */
const xWallFoot = mono([
  [-62.45, -8], [-60.5, -13.7], [-57, -15.6], [-50, -16.2], [-30, -16.2], [-24, -16.4], [-20, -18], [-15, -20.5],
  [-8, -22], [0, -22.8], [10, -23.2], [20, -23.5], [30, -24.5], [40, -25.5], [50, -23], [58, -16], [62.45, -7.1],
])

/** Height of the ridge along the left of the top: the side silhouette. Peaks at 51 mm. */
export const yTop = mono([
  [-62.45, 12.9], [-61, 14.6], [-58, 16.9], [-52.9, 20.8], [-42.3, 27.6], [-31.7, 33.7], [-21.2, 39.3], [-10.6, 45.2],
  [0, 48.7], [10.6, 50.6], [16.9, 51], [26.5, 50.2], [37, 47.4], [47.6, 41.7], [55, 35], [58, 31], [60.3, 26],
  [61.5, 20], [62.2, 12], [62.45, 5.8],
])

/** Underside: the button lip floats over a chin that slopes back to the desk; the tail tucks under. */
export const yBottom = mono([
  [-62.45, 10.9], [-59.5, 10.9], [-57, 8.6], [-54, 5], [-51, 1.6], [-49, 0], [54, 0], [56, 0.2], [58, 0.9], [59.5, 1.8],
  [61, 3.2], [62, 4.5], [62.45, 5.2],
])

/** Width and drop of the rounded left shoulder. Tight over the buttons, broad over the tail. */
const shoulderX = mono([
  [-62.45, 0.3], [-60, 2.2], [-50, 2.5], [-21, 3], [-10, 4.2], [0, 4.3], [20, 5], [30, 8], [40, 10], [50, 9], [58, 6],
  [62.45, 0.3],
])
const shoulderY = mono([
  [-62.45, 0.5], [-60, 2], [-50, 2.5], [-21, 3], [0, 4.4], [20, 5], [30, 6], [40, 7], [50, 7], [58, 5], [62, 2],
  [62.45, 0.5],
])

/** Height of the foot of the thumb wall above the underside, and of the top of the thumb rest's rim above the desk. */
const hWallFoot = mono([
  [-62.45, 1], [-59, 1.2], [-53, 4], [-47, 7], [-30, 7], [-24, 9], [-20, 13], [-12, 16.5], [0, 17], [20, 17], [30, 16.5],
  [40, 15.5], [50, 13.5], [57, 10], [61, 5], [62.45, 0.3],
])
const hRim = mono([
  [-62.45, 0.6], [-59, 0.7], [-53, 2.5], [-47, 4.5], [-24, 4.5], [-20, 5], [-10, 5.5], [0, 5.6], [20, 5.8], [35, 6.2],
  [45, 6.2], [55, 5.6], [60, 4.5], [62.45, 0.2],
])

/** Superellipse exponent of the right flank: boxy under the buttons, round over the palm. */
const nRight = mono([
  [-62.45, 3], [-56, 4.5], [-45, 5.5], [-30, 5], [-15, 3.8], [0, 2.9], [17, 2.5], [35, 2.35], [50, 2.3], [62.45, 2.2],
])
/** Sideways fall of the button tops towards the right (mm per mm). */
const tiltRight = mono([[-62.45, 0.07], [-40, 0.075], [-20, 0.05], [-5, 0.015], [5, 0], [62.45, 0]])
/** Height above the desk of the top of the lighter base band up the right flank and round the tail. */
const hSkirt = mono([[-62.45, 2.2], [-5, 2.2], [10, 2.6], [25, 3.4], [40, 4.4], [55, 5], [62.45, 5]])

// ------------------------------------------------------------------ the ring

/** Key points of a section, in order round the ring. */
export const K = {
  bottomCentre: 0,
  bottomRight: 1,
  toe: 2,
  skirtTop: 3,
  // 4..9: up the right flank
  peak: 10,
  shoulder: 11,
  wallTop: 12,
  wallMid: 13,
  wallFoot: 14,
  // 15..17: the sweep into the thumb rest
  rimTop: 18,
  rim: 19,
  rimBottom: 20,
  bottomLeft: 21,
  count: 22,
} as const

/** Samples per segment (segment k runs from key k to key k + 1). */
export const SEG_SAMPLES: readonly number[] = [3, 2, 2, 4, 4, 4, 4, 4, 4, 4, 3, 3, 3, 3, 3, 3, 3, 3, 2, 2, 2, 3]
/** Index of each segment's first sample; the last entry is the ring size. */
export const SEG_START: readonly number[] = (() => {
  const out = [0]
  for (const n of SEG_SAMPLES) out.push(out[out.length - 1] + n)
  return out
})()
/** Points per ring. */
export const RING = SEG_START[K.count]

/** Segment each ring sample belongs to. */
const SEG_OF: readonly number[] = SEG_SAMPLES.flatMap((n, k) => Array.from({ length: n }, () => k))

/**
 * Which shell the skin from ring sample i to the next belongs to: the graphite top (false) or the
 * lighter base (true). The base is the underside, the toe and the lower half of the rim.
 */
export function isBase(i: number): boolean {
  const seg = SEG_OF[i]
  return seg <= K.toe || seg >= K.rim
}

/**
 * How much of the base plastic shows at ring sample i, station z (0..1), where it is not a whole
 * strip of the ring. Two places: the side of the body under the left button, back to the front
 * edge of the thumb rest's rubber, which runs down and back from the corner of that button; and
 * the upper half of the rim round the back of the thumb rest, where the base shows as a band.
 */
export function baseTint(i: number, z: number): number {
  const a = SEG_START[K.wallTop]
  const r = SEG_START[K.rimTop]
  const b = SEG_START[K.rim]
  if (i < a || i > b) return 0
  const front = 1 - smooth(-1.2, 1.2, z - lerp(-21.5, -11.5, (i - a) / (b - a)))
  return Math.max(front, i > r ? smooth(22, 40, z) : 0)
}

function keyPoints(z: number, out: Float64Array) {
  const yB = yBottom(z)
  const yT = Math.max(yTop(z), yB + 0.5)
  const h = yT - yB
  const xR = xRight(z)
  const xW = xWing(z)
  // interior x positions; near the two ends they are taken as fractions of the width so the
  // ring closes down to a point without folding
  const end = Math.max(smooth(-58.5, -62.3, z), smooth(54, 62.3, z))
  const sx = shoulderX(z)
  const xL = lerp(xLeft(z), lerp(xW, xR, 0.2), end)
  const xP = lerp(xL + sx, lerp(xW, xR, 0.45), end)
  const xF = Math.min(lerp(xWallFoot(z), lerp(xW, xR, 0.1), end), xL + 0.6)
  const sy = Math.min(shoulderY(z), 0.3 * h)
  const set = (i: number, x: number, y: number) => {
    out[i * 2] = x
    out[i * 2 + 1] = y
  }

  // ---- right: toe, then a superellipse quadrant from the base up to the peak
  const toe = Math.min(1.2, 0.25 * h)
  const yb = yB + toe
  const b = yT - yb
  const a = Math.max(0.05, xR - xP)
  const n = nRight(z)
  const tilt = tiltRight(z)
  const arc = (i: number, th: number) => {
    const dx = a * Math.pow(Math.sin(th), 2 / n)
    set(i, xP + dx, yb + Math.pow(Math.cos(th), 2 / n) * Math.max(0.2 * b, b - tilt * dx))
  }
  const skirt = clamp(hSkirt(z) - yB, toe + 0.08 * b, toe + 0.5 * b)
  const th0 = Math.acos(Math.pow((skirt - toe) / b, n / 2))
  const xc = (xW + xR) / 2
  set(K.bottomCentre, xc, yB)
  set(K.bottomRight, xR - Math.min(5, 0.3 * (xR - xc)) - toe, yB)
  set(K.toe, xR - 0.9 * toe, yB + 0.2 * toe)
  for (let i = 0; i < 7; i++) arc(K.skirtTop + i, th0 * (1 - i / 7))
  set(K.peak, xP, yT)

  // ---- left: shoulder, wall, sweep, rim
  const wx = xP - xL
  set(K.shoulder, xP - wx * 0.7071, yT - sy * 0.2929)
  set(K.wallTop, xL, yT - sy)
  const yF = yB + Math.min(hWallFoot(z), 0.55 * h)
  const yR = yB + Math.min(Math.max(hRim(z) - yB, 0.12 * h), 0.3 * h)
  const rw = Math.min(1.6, 0.4 * (yR - yB))
  const xTip = Math.min(xW + rw, xF - 0.15)
  const xEdge = xTip - rw
  // the wall is very slightly hollow where the thumb wheel sits
  set(K.wallMid, (xL + xF) / 2 + 0.4 * smooth(-22, -10, z) * (1 - smooth(22, 34, z)), (yT - sy + yF) / 2)
  set(K.wallFoot, xF, yF)
  const lx = xF - xTip
  const dy = yF - yR
  set(K.wallFoot + 1, xF - 0.11 * lx, yF - 0.5 * dy)
  set(K.wallFoot + 2, xF - 0.38 * lx, yF - 0.76 * dy)
  set(K.wallFoot + 3, xF - 0.72 * lx, yF - 0.9 * dy)
  set(K.rimTop, xTip, yR)
  // towards the tail the wall and the thumb rest melt into one dome: a plain arc from peak to rim
  const tail = smooth(36, 57, z)
  if (tail > 0)
    for (let i = 1; i <= 7; i++) {
      const th = (i / 8) * (Math.PI / 2)
      const k = (K.peak + i) * 2
      out[k] = lerp(out[k], xP - (xP - xTip) * Math.pow(Math.sin(th), 2 / 2.3), tail)
      out[k + 1] = lerp(out[k + 1], yR + (yT - yR) * Math.pow(Math.cos(th), 2 / 2.3), tail)
    }
  set(K.rim, xEdge, yB + 0.55 * (yR - yB))
  set(K.rimBottom, xEdge + 0.8 * rw, yB + 0.12 * (yR - yB))
  set(K.bottomLeft, xEdge + rw + Math.min(6, 0.3 * (xc - xEdge)), yB)
}

/** Centripetal Catmull-Rom between p1 and p2 at u, written into out[o], out[o + 1]. */
function catmull(k: Float64Array, i0: number, i1: number, i2: number, i3: number, u: number, out: Float64Array, o: number) {
  const x0 = k[i0 * 2], y0 = k[i0 * 2 + 1]
  const x1 = k[i1 * 2], y1 = k[i1 * 2 + 1]
  const x2 = k[i2 * 2], y2 = k[i2 * 2 + 1]
  const x3 = k[i3 * 2], y3 = k[i3 * 2 + 1]
  const d01 = Math.max(1e-4, Math.sqrt(Math.hypot(x1 - x0, y1 - y0)))
  const d12 = Math.max(1e-4, Math.sqrt(Math.hypot(x2 - x1, y2 - y1)))
  const d23 = Math.max(1e-4, Math.sqrt(Math.hypot(x3 - x2, y3 - y2)))
  const t1 = d01
  const t2 = t1 + d12
  const t3 = t2 + d23
  const t = t1 + u * d12
  for (let c = 0; c < 2; c++) {
    const p0 = c ? y0 : x0
    const p1 = c ? y1 : x1
    const p2 = c ? y2 : x2
    const p3 = c ? y3 : x3
    const a1 = ((t1 - t) * p0 + t * p1) / t1
    const a2 = ((t2 - t) * p1 + (t - t1) * p2) / d12
    const a3 = ((t3 - t) * p2 + (t - t2) * p3) / d23
    const b1 = ((t2 - t) * a1 + t * a2) / t2
    const b2 = ((t3 - t) * a2 + (t - t1) * a3) / (t3 - t1)
    out[o + c] = ((t2 - t) * b1 + (t - t1) * b2) / d12
  }
}

const cache = new Map<number, Float64Array>()
const keys = new Float64Array(K.count * 2)

/**
 * The section at station z: RING points as x, y pairs, in key-point order (counter-clockwise seen
 * from behind). Cached; treat the result as read-only.
 */
export function ring(z: number): Float64Array {
  const zz = clamp(z, ZF, ZR)
  const id = Math.round(zz * 2000)
  let r = cache.get(id)
  if (r) return r
  keyPoints(zz, keys)
  r = new Float64Array(RING * 2)
  const n = K.count
  let o = 0
  for (let k = 0; k < n; k++) {
    const m = SEG_SAMPLES[k]
    for (let s = 0; s < m; s++, o += 2) {
      catmull(keys, (k + n - 1) % n, k, (k + 1) % n, (k + 2) % n, s / m, r, o)
      // the spline may overshoot by a fraction of a millimetre: keep it between underside and ridge
      r[o + 1] = clamp(r[o + 1], keys[K.bottomCentre * 2 + 1], keys[K.peak * 2 + 1])
    }
  }
  if (cache.size > 4000) cache.clear()
  cache.set(id, r)
  return r
}

/** Stations along z for the loft: close together at the lip, the chin and the tail. */
export function stations(): number[] {
  const zs: number[] = []
  for (const d of [0, 0.08, 0.25, 0.5, 0.85, 1.3, 1.85, 2.45]) zs.push(ZF + d)
  let z = ZF + 3.2
  for (; z < -44; z += 1) zs.push(z)
  for (; z < 54.6; z += 1.3) zs.push(z)
  for (const d of [7.2, 6.3, 5.5, 4.75, 4.05, 3.4, 2.8, 2.25, 1.75, 1.3, 0.9, 0.55, 0.28, 0.1, 0]) zs.push(ZR - d)
  return zs
}

// ------------------------------------------------------------------ queries on the skin

const TOP_FROM = SEG_START[K.skirtTop]
const TOP_TO = SEG_START[K.rimTop]
const WALL_FROM = SEG_START[K.peak]

/**
 * Height of the upward-facing skin at plan position (x, z): the top of the body, and left of the
 * thumb wall the thumb rest. Clamped to the ends of that stretch of the section.
 */
export function skinY(x: number, z: number): number {
  const r = ring(z)
  if (x >= r[TOP_FROM * 2]) return r[TOP_FROM * 2 + 1]
  for (let i = TOP_FROM; i < TOP_TO; i++) {
    const x0 = r[i * 2]
    const x1 = r[i * 2 + 2]
    if (x <= x0 && x >= x1) return x0 === x1 ? r[i * 2 + 1] : lerp(r[i * 2 + 1], r[i * 2 + 3], (x0 - x) / (x0 - x1))
  }
  return r[TOP_TO * 2 + 1]
}

/** x of the left edge of the top at station z: where the shoulder turns down into the wall. */
export function upperLeftX(z: number): number {
  return ring(z)[SEG_START[K.wallTop] * 2]
}

/** x of the thumb-side skin at height y, station z (the wall and what lies below the hump's lip). */
export function wallX(y: number, z: number): number {
  const r = ring(z)
  if (y >= r[WALL_FROM * 2 + 1]) return r[WALL_FROM * 2]
  for (let i = WALL_FROM; i < TOP_TO; i++) {
    const y0 = r[i * 2 + 1]
    const y1 = r[i * 2 + 3]
    if (y <= y0 && y >= y1) return y0 === y1 ? r[i * 2] : lerp(r[i * 2], r[i * 2 + 2], (y0 - y) / (y0 - y1))
  }
  return r[TOP_TO * 2]
}

/** Unit normal of the upward-facing skin at (x, z). */
export function skinNormal(x: number, z: number): [number, number, number] {
  const e = 0.6
  const dx = (skinY(x + e, z) - skinY(x - e, z)) / (2 * e)
  const dz = (skinY(x, z + e) - skinY(x, z - e)) / (2 * e)
  const l = Math.hypot(dx, 1, dz)
  return [-dx / l, 1 / l, -dz / l]
}

/** Unit normal of the thumb wall at height y, station z (points to the user's left and a little up). */
export function wallNormal(y: number, z: number): [number, number, number] {
  const e = 0.6
  const dy = (wallX(y + e, z) - wallX(y - e, z)) / (2 * e)
  const dz = (wallX(y, z + e) - wallX(y, z - e)) / (2 * e)
  const l = Math.hypot(1, dy, dz)
  return [-1 / l, dy / l, dz / l]
}

/** z of the front edge of the body at x (the slanted lip under the fingertips). */
export function frontZ(x: number): number {
  const tipX = xLeft(ZF)
  const f = x >= tipX ? xRight : xLeft
  const rising = x >= tipX
  let lo = ZF
  let hi = -46
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2
    const v = f(mid)
    if (rising ? v < x : v > x) lo = mid
    else hi = mid
  }
  return (lo + hi) / 2
}
