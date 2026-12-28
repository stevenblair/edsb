// The Omni Throttle Adapter (OTA): the arm VKB fits between the Gladiator's shaft and its grip to
// make an Omni Throttle. A round collar on the shaft, a flat arm running outboard, an elbow rising
// at its end, and the grip seated on the elbow's upper face, so that the grip lies back across the
// base with its faceplate still towards the pilot.
//
// VKB publishes no dimensions. These were measured off its product photos: the cameras of five
// photos (left- and right-hand units) were solved together from points on the base and the grip,
// and the grip's own controls set the scale. Expect a few mm of error, not more.
//
// Built for the right hand (the arm runs towards +x); the left-hand part is its mirror image.
// Millimetres, in the model's frame: the shaft at x = z = 0, y up, +z towards the pilot.
import * as THREE from 'three'
import { V, creased, frameAt, loft, mk, rbox, type Mats, type V2 } from './kit'
import { BASE_COLLAR_TOP } from './base'

const D = THREE.MathUtils.DEG2RAD

/** The measured shape. Heights are above the bottom of the collar. */
export const OTA = {
  /** Clear shaft between the base's gimbal collar and the adapter. */
  gap: 16,
  /** Half the arm's width; its two ends are round, about the shaft and about the grip's axis. */
  r: 17.1,
  /** Underside and top of the arm. */
  armBottom: 3.9,
  armTop: 22.6,
  /** From here to the shaft end the top slopes down, by this much. */
  slopeFrom: 18.5,
  slopeDrop: 8,
  /** Where the arm's underside and top meet the elbow's faces (x), were the corners sharp. */
  cornerBottom: 61,
  cornerTop: 57,
  /** How steeply the elbow rises: the grip's axis is square to it, so it leans this far over. */
  rise: 51 * D,
  /** Thickness of the elbow. */
  elbow: 14.9,
  /** Centre of the grip's seat, along the elbow from the lower corner. */
  seat: 32.7,
  /** The grip also leans a little away from the pilot on its seat. */
  lean: 0.1,
} as const

/** Along the elbow, up and outboard; and square to it, the way the grip points. */
const ALONG: V2 = [Math.cos(OTA.rise), Math.sin(OTA.rise)]
const OUT: V2 = [-Math.sin(OTA.rise), Math.cos(OTA.rise)]
/** Height of the collar's underside. */
const Y = BASE_COLLAR_TOP + OTA.gap

/** A point of the elbow: `u` along it from the lower corner, `n` up from its underside. */
const onElbow = (u: number, n: number): V2 => [
  OTA.cornerBottom + ALONG[0] * u + OUT[0] * n,
  Y + OTA.armBottom + ALONG[1] * u + OUT[1] * n,
]

/** Where the grip sits: the seat's centre, and the turn that points the grip's own +Y along its axis. */
export function omniSeat(leftHand: boolean): { position: THREE.Vector3; quaternion: THREE.Quaternion } {
  const [x, y] = onElbow(OTA.seat, OTA.elbow)
  const s = leftHand ? -1 : 1
  const over = new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), s * OTA.rise)
  const away = new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -OTA.lean)
  return { position: V(s * x, y, 0), quaternion: away.multiply(over) }
}

/** One slice across the arm: its underside and top in the x-y plane, and its half width. */
interface Slice {
  b: V2
  t: V2
  w: number
}

const mix = (a: number, b: number, k: number) => a + (b - a) * k
const mix2 = (a: V2, b: V2, k: number): V2 => [mix(a[0], b[0], k), mix(a[1], b[1], k)]

/** The rounded corner from the arm to the elbow: `k` 0..1 round an arc of radius `r`. */
function bend(corner: V2, r: number, k: number): V2 {
  const tan = r * Math.tan(OTA.rise / 2)
  const a = k * OTA.rise
  return [corner[0] - tan + r * Math.sin(a), corner[1] + r * (1 - Math.cos(a))]
}

function slices(): { list: Slice[]; hollow: [number, number] } {
  const { r, armBottom, armTop, slopeFrom, slopeDrop, cornerBottom, cornerTop, elbow, seat } = OTA
  const list: Slice[] = []
  const yb = Y + armBottom
  const yt = Y + armTop
  const top = (x: number) => yt - (x < slopeFrom ? (slopeDrop * (slopeFrom - x)) / (slopeFrom + r) : 0)
  const round = (d: number) => Math.sqrt(Math.max(0.04, r * r - d * d))
  // the round end about the shaft, then the straight arm
  for (let i = 0; i <= 16; i++) {
    const x = -r * Math.cos((i / 16) * (Math.PI / 2))
    list.push({ b: [x, yb], t: [x, top(x)], w: round(x) })
  }
  list.push({ b: [slopeFrom - 0.01, yb], t: [slopeFrom - 0.01, top(slopeFrom - 0.01)], w: r })
  const from = list.length
  list.push({ b: [slopeFrom, yb], t: [slopeFrom, yt], w: r })
  // the corner
  const RB = 12.5
  const RT = 10
  for (let i = 0; i <= 12; i++) list.push({ b: bend([cornerBottom, yb], RB, i / 12), t: bend([cornerTop, yt], RT, i / 12), w: r })
  // the elbow up to the seat's centre, then its round end, the lower edge cut away
  const last = list[list.length - 1]
  for (let i = 1; i <= 4; i++) list.push({ b: mix2(last.b, onElbow(seat, 0), i / 4), t: mix2(last.t, onElbow(seat, elbow), i / 4), w: r })
  const to = list.length + 4
  const cut = seat + r - 9.2
  for (let i = 1; i <= 16; i++) {
    const d = r * Math.sin((i / 16) * (Math.PI / 2))
    const u = seat + d
    list.push({ b: onElbow(u, Math.max(0, (u - cut) * 0.8)), t: onElbow(u, elbow), w: round(d) })
  }
  return { list, hollow: [from, to] }
}

/** The arm's body: a slab following the slices, its underside hollow between the two given ones. */
function armGeometry(list: Slice[], hollow: [number, number]): THREE.BufferGeometry {
  const WALL = 2
  const FLOOR = 4
  const rings: THREE.Vector3[][] = []
  const ring = (s: Slice, open: boolean) => {
    const h = Math.hypot(s.t[0] - s.b[0], s.t[1] - s.b[1])
    const e = Math.min(0.9, s.w * 0.3) // the small round on the long edges
    const wi = Math.max(0.02, s.w - WALL)
    const d = open ? h - FLOOR : 0
    const at = (z: number, n: number) => {
      const [x, y] = mix2(s.b, s.t, n / h)
      return V(x, y, z)
    }
    const { w } = s
    rings.push([
      at(-w, e), at(-w, h - e), at(-w + e * 0.3, h - e * 0.3), at(-w + e, h),
      at(w - e, h), at(w - e * 0.3, h - e * 0.3), at(w, h - e), at(w, e), at(w - e, 0),
      at(wi - 0.01, 0), at(wi - 0.01, d), at(-wi + 0.01, d), at(-wi + 0.01, 0), at(-w + e, 0),
    ])
  }
  list.forEach((s, i) => {
    if (i === hollow[0]) ring(s, false)
    ring(s, i >= hollow[0] && i <= hollow[1])
    if (i === hollow[1]) ring(s, false)
  })
  return creased(outwards(loft(rings, { capStart: true, capEnd: true })), 32)
}

/** Turn the triangles to face out (the loft decides that from one ring, which a hollow one can fool). */
function outwards(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const p = g.getAttribute('position')
  const ix = g.getIndex()!
  const [a, b, c] = [V(0, 0, 0), V(0, 0, 0), V(0, 0, 0)]
  let volume = 0
  for (let i = 0; i < ix.count; i += 3) {
    a.fromBufferAttribute(p, ix.getX(i))
    b.fromBufferAttribute(p, ix.getX(i + 1))
    c.fromBufferAttribute(p, ix.getX(i + 2))
    volume += a.dot(b.cross(c))
  }
  if (volume < 0)
    for (let i = 0; i < ix.count; i += 3) {
      const t = ix.getX(i + 1)
      ix.setX(i + 1, ix.getX(i + 2))
      ix.setX(i + 2, t)
    }
  return g
}

export function buildOmniAdapter(m: Mats): THREE.Group {
  const g = new THREE.Group()
  g.name = 'omni-adapter'
  const { r, armBottom, elbow, seat } = OTA
  const { list, hollow } = slices()
  g.add(mk(armGeometry(list, hollow), m.base, 'omni-arm'))

  // ---- the collar on the shaft: a ring standing a little below the arm, ribbed underneath
  {
    const h = armBottom + 1
    const collar = mk(new THREE.CylinderGeometry(r, r - 0.4, h, 56), m.base, 'omni-collar')
    collar.position.set(0, Y + h / 2, 0)
    g.add(collar)
    const under = mk(new THREE.CylinderGeometry(r - 1.8, r - 1.8, 0.2, 48), m.hole, 'omni-collar-hollow')
    under.position.set(0, Y - 0.05, 0)
    g.add(under)
    for (let i = 0; i < 4; i++) {
      const rib = mk(new THREE.BoxGeometry(2 * r - 2, 0.6, 1.3), m.base, 'omni-collar-rib')
      rib.position.set(0, Y - 0.05, 0)
      rib.rotation.y = (i / 4) * Math.PI + Math.PI / 8
      g.add(rib)
    }
  }

  // ---- the ribs in the hollow underside: two pairs running its whole length either side of an open
  // channel for the cable, and short ones across
  const open = list.slice(hollow[0], hollow[1] + 1)
  const NEAR = 3.6
  const FAR = 9.8
  for (const z of [-FAR, -NEAR, NEAR, FAR]) {
    const rings = open.map((s) => {
      const lo = mix2(s.b, s.t, 0.02)
      const hi = mix2(s.b, s.t, 0.82)
      return [V(lo[0], lo[1], z - 0.65), V(hi[0], hi[1], z - 0.65), V(hi[0], hi[1], z + 0.65), V(lo[0], lo[1], z + 0.65)]
    })
    g.add(mk(creased(outwards(loft(rings, { capStart: true, capEnd: true })), 32), m.base, 'omni-rib'))
  }
  const cross = (b: V2, t: V2) => {
    const dir = V(t[0] - b[0], t[1] - b[1], 0)
    const h = dir.length() * 0.78
    for (const s of [-1, 1]) {
      const f = frameAt('omni-cross', V(b[0], b[1], (s * (NEAR + r)) / 2), dir, V(0, 0, 1))
      const rib = mk(new THREE.BoxGeometry(1.3, h, r - NEAR - 1), m.base, 'omni-cross-rib')
      rib.position.y = h / 2 + 0.35
      f.add(rib)
      g.add(f)
    }
  }
  for (const x of [28, 41, 54]) cross([x, Y + armBottom], [x, Y + OTA.armTop])
  for (const u of [8, 22, 34]) cross(onElbow(u, 0), onElbow(u, elbow))
  // the round screw boss in the middle of the elbow
  {
    const [x, y] = onElbow(17, 0)
    const f = frameAt('omni-boss', V(x, y, 0), V(OUT[0], OUT[1], 0), V(0, 0, 1))
    const tube = mk(new THREE.CylinderGeometry(4.6, 4.6, elbow - 3, 28), m.base, 'omni-boss')
    tube.position.y = (elbow - 3) / 2 + 0.3
    const bore = mk(new THREE.CylinderGeometry(3.1, 3.1, 0.2, 24), m.hole, 'omni-boss-bore')
    bore.position.y = 0.25
    f.add(tube, bore)
    g.add(f)
  }
  // the two openings side by side on the cut-away lower edge of the elbow's end
  {
    const cut = seat + r - 9.2
    const [x, y] = onElbow(cut + 3.6, 3.6 * 0.8)
    const n = V(-OUT[0], -OUT[1], 0).addScaledVector(V(ALONG[0], ALONG[1], 0), 0.8)
    for (const z of [-5, 5]) {
      const f = frameAt('omni-opening', V(x, y, z), n, V(0, 0, 1))
      f.add(mk(new THREE.CylinderGeometry(3.4, 3.4, 0.3, 26), m.hole, 'omni-opening'))
      g.add(f)
    }
  }

  // ---- the small rectangular cover let into the sloping top, above the shaft
  {
    const slope = Math.atan2(OTA.slopeDrop, OTA.slopeFrom + r)
    const x = 6
    const y = Y + OTA.armTop - (OTA.slopeDrop * (OTA.slopeFrom - x)) / (OTA.slopeFrom + r)
    const cover = mk(rbox(9.5, 0.5, 5.6, 0.2), m.hole, 'omni-cover')
    cover.position.set(x, y - 0.12, 0)
    cover.rotation.z = slope
    g.add(cover)
  }
  return g
}
