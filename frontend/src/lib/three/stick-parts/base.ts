// Gladiator NXT EVO base: steel plate, a low tapered body whose side cheeks slope out to the plate
// (GLADIATOR NXT moulding + vents on the slope), a raised rounded collar around the gimbal on a small
// top deck, and the control pod on the pilot side (F2 F1 F3 buttons set back above Sw1, throttle
// wheel, En1). Millimetres, +z towards the pilot.
import * as THREE from 'three'
import { V, circlePath, extrude, frameAt, loft, mk, rbox, roundedRect, smoothOutline, stick, type Mats, type V2 } from './kit'
import { buildPod } from './pod'

export const PLATE_T = 3.5

function plate(m: Mats): THREE.Mesh {
  // outline in (x, z); rear edge just behind the pod, longer at the front with tapered ears
  const half: V2[] = [
    [0, 98],
    [65.4, 98],
    [80.2, 100],
    [90.2, 105],
    [94.9, 100.5],
    [92.8, 92],
    [85.5, 83],
    [84.9, 40],
    [84.9, -80],
    [90, -98],
    [97.5, -103],
    [99, -110],
    [94, -115.5],
    [80, -115],
    [55, -110],
    [0, -108],
  ]
  const pts: V2[] = [...half, ...half.slice(1, -1).reverse().map(([x, z]) => [-x, z] as V2)]
  const outline = smoothOutline(
    pts.map(([x, z]) => [x, -z] as V2),
    220,
  )
  const s = new THREE.Shape(outline)
  for (const sx of [-1, 1]) {
    s.holes.push(circlePath(2.8, sx * 88, -100.5, 20))
    s.holes.push(circlePath(2.8, sx * 93, 108.5, 20))
  }
  const g = extrude(s, { depth: PLATE_T - 1, bevel: 0.5, segments: 1, curveSegments: 2, crease: 60 })
  g.rotateX(-Math.PI / 2) // (x, y, z) -> (x, z, -y): shape y (= -z) becomes world z
  g.translate(0, PLATE_T / 2, 0)
  return mk(g, m.plate, 'base-plate')
}

/** Rounded-rectangle ring (squircle) at height y: x0..x1, z0..z1; same point order for every ring. */
function rr(x0: number, x1: number, z0: number, z1: number, y: number, n = 7, N = 96): THREE.Vector3[] {
  const cx = (x0 + x1) / 2
  const cz = (z0 + z1) / 2
  const ax = (x1 - x0) / 2
  const az = (z1 - z0) / 2
  const e = 2 / n
  const out: THREE.Vector3[] = []
  for (let i = 0; i < N; i++) {
    const t = (i / N) * Math.PI * 2
    const c = Math.cos(t)
    const s = Math.sin(t)
    out.push(V(cx + ax * Math.sign(c) * Math.pow(Math.abs(c), e), y, cz + az * Math.sign(s) * Math.pow(Math.abs(s), e)))
  }
  return out
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t

/** Body footprint at the plate and at the top deck (mm). The sides and the front slope inwards. */
const FOOT = { x: 79, z0: -84, z1: 50 }
const DECK = { x: 65, z0: -54, z1: 40, y: 72 }
const SLOPE_TOP = DECK.y - 4
/** Top of the sloped cheek; above it the walls rise almost vertically to the deck. */
const CHEEK_TOP = 46
const WALL_X = DECK.x + 4.5
/** Body half-width at height y (for parts placed on the sloped cheeks). */
const sideX = (y: number) =>
  y <= CHEEK_TOP ? lerp(FOOT.x, WALL_X, (y - PLATE_T) / (CHEEK_TOP - PLATE_T)) : lerp(WALL_X, DECK.x + 2, Math.min(1, (y - CHEEK_TOP) / (SLOPE_TOP - CHEEK_TOP)))
/** Front (away from the pilot) edge of the body at height y: a steep wedge. */
const frontZ = (y: number) => (y <= CHEEK_TOP ? lerp(FOOT.z0, -62, (y - PLATE_T) / (CHEEK_TOP - PLATE_T)) : lerp(-62, DECK.z0 - 2, Math.min(1, (y - CHEEK_TOP) / (SLOPE_TOP - CHEEK_TOP))))
/** Outward normal of the +x cheek. */
const SIDE_N = new THREE.Vector3(CHEEK_TOP - PLATE_T, FOOT.x - WALL_X, 0).normalize()

/** Height of the top of the gimbal collar; the grip sits just above it. */
export const BASE_COLLAR_TOP = DECK.y + 8.5

export function buildBase(m: Mats, controls: Record<string, THREE.Object3D>): THREE.Group {
  const base = new THREE.Group()
  base.name = 'base'
  base.add(plate(m))

  // ---- body: one tapered form, cheeks sloping out to the plate, small rounded top deck
  {
    const at = (y: number, inset = 0) => {
      const hx = sideX(y) - inset
      return rr(-hx, hx, frontZ(y) + inset, lerp(FOOT.z1, DECK.z1 + 2, Math.min(1, (y - PLATE_T) / (SLOPE_TOP - PLATE_T))) - inset, y)
    }
    const rings = [at(PLATE_T), at(PLATE_T + 3), at(22), at(CHEEK_TOP), at(CHEEK_TOP + 6), at(SLOPE_TOP), at(DECK.y - 1.2, 2.2), at(DECK.y, 6.5)]
    base.add(mk(loft(rings, { capEnd: true }), m.base, 'base-body'))
  }

  // ---- raised rounded collar around the gimbal opening, recessed floor inside
  const collarShape = roundedRect(74, 68, 22)
  collarShape.holes.push(new THREE.Path(roundedRect(50, 44, 13).getPoints(8)))
  const collar = mk(extrude(collarShape, { depth: 2, bevel: 4, bevelThickness: 4, segments: 5, curveSegments: 8 }), m.base, 'gimbal-collar')
  collar.rotation.x = -Math.PI / 2
  collar.position.set(0, DECK.y + 3.5, -6)
  base.add(collar)
  const floor = mk(rbox(56, 4, 50, 8), m.base, 'gimbal-floor')
  floor.position.set(0, DECK.y + 0.5, -6)
  base.add(floor)

  // ---- moulded logo and vent slots on the sloped cheeks
  for (const sx of [-1, 1]) {
    const n = SIDE_N.clone().setX(SIDE_N.x * sx)
    const up = V(-sx * SIDE_N.y, SIDE_N.x, 0) // up along the slope
    for (let i = 0; i < 15; i++) {
      const y = 15
      const f = frameAt('vent', V(sx * (sideX(y) - 0.3), y, -42 + i * 3.6), n, up)
      f.add(mk(rbox(1.7, 1.6, 14, 0.6), m.hole, 'vent'))
      base.add(f)
    }
    const logo = m.legend('GLADIATOR NXT', 54, 6.5, { color: '#2e3035', opacity: 0.95, font: '800 120px "Segoe UI", Arial, sans-serif' })
    base.add(stick(logo, V(sx * sideX(33), 33, -14), n, up, 0.35))
  }

  // ---- control pod on the pilot side (see pod.ts)
  base.add(buildPod(m, controls, { plateT: PLATE_T, deckY: DECK.y }))

  // ---- gimbal: grey slider plate in the collar and the shaft (moves with X/Y)
  {
    const sy = DECK.y + 3
    const anchor = V(0, sy + 1, 12)
    const g = new THREE.Group()
    g.name = 'stick-xy'
    g.position.copy(anchor)
    const sliderMat = m.grey.clone()
    sliderMat.color.set(0x9a9da1)
    const slider = mk(rbox(36, 1.2, 28, 4), sliderMat, 'gimbal-slider')
    slider.position.set(0, sy, -6).sub(anchor)
    g.add(slider)
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2
      const tick = mk(rbox(0.6, 0.4, 3.2, 0.2), m.hole, 'slider-tick')
      const r = 13.5
      tick.position.set(Math.cos(a) * r * 1.1, sy + 0.7, -6 + Math.sin(a) * r * 0.85).sub(anchor)
      tick.rotation.y = -a + Math.PI / 2
      g.add(tick)
    }
    for (const [w, d] of [[13, 11]]) {
      const slot = mk(rbox(w, 0.6, d, 3), m.hole, 'slider-slot')
      slot.position.set(0, sy + 0.55, -6).sub(anchor)
      g.add(slot)
    }
    const shaft = mk(new THREE.CylinderGeometry(8.5, 8.5, 22, 28), m.cap, 'shaft')
    shaft.position.set(0, sy + 11, 0).sub(anchor)
    g.add(shaft)
    base.add(g)
    controls['stick-xy'] = g
  }

  return base
}
