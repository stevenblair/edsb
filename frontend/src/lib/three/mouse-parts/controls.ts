// The parts the game can bind: the two main button plates, the scroll wheel and the back / forward
// pair. Each is a group whose origin is the callout anchor; the rig moves them (rig.ts).
import * as THREE from 'three'
import { V, extrude, knurled, mk } from '../stick-parts/kit'
import { LAYOUT, wallFrame } from './body'
import { anchored, wedgeBar, type MouseMats } from './kit'
import { frontZ, lerp, skinY, smooth, upperLeftX, xLeft, xRight } from './shape'

/** How far a plate stands above the body skin: more at the fingertip end, so it can dip. */
const PROUD_REAR = 0.3
const PROUD_FRONT = 1.3
/** Depth of a plate's edge wall. */
const SKIRT = 2.4
/** Half the gap between the plates and the strip that carries the wheel. */
const GAP = 0.25
const TONGUE_HALF = 6.9

interface PlateSpec {
  /** Left and right edges as x by z; front and rear edges as z by x. */
  xl: (z: number) => number
  xr: (z: number) => number
  zf: (x: number) => number
  zr: (x: number) => number
}

/** The strip between the plates starts as a hair line at the front and opens round the wheel. */
const tongue = (z: number) => GAP + TONGUE_HALF * smooth(-50.4, -48.4, z)
// The front edge follows the body's lip between its two rounded corners; each corner is shared
// with the side edge that meets it, so no edge doubles back on another.
const lip = (x: number) => frontZ(Math.min(Math.max(x, -15.7), 32.4)) - 0.2

const LEFT: PlateSpec = {
  xl: (z) => xLeft(Math.max(z, -57.5)) - 0.45,
  xr: (z) => LAYOUT.spineX - tongue(z),
  zf: lip,
  zr: (x) => -17.2 + (3.5 - x) * (4.7 / 20.3),
}
const RIGHT: PlateSpec = {
  xl: (z) => LAYOUT.spineX + tongue(z),
  xr: (z) => Math.min(35.2 + (z + 51.4) * 0.019, xRight(Math.max(z, -52.5)) + 0.35),
  zf: lip,
  zr: (x) => -15.3 + (x - 17.3) * (6.5 / 18.1),
}

/** Grid fractions with two narrow cells at each end, for the rounded edge. */
function fractions(n: number, e1: number, e2: number): number[] {
  const out = [0, e1, e2]
  const inner = n - 6
  for (let i = 1; i < inner; i++) out.push(lerp(e2, 1 - e2, i / inner))
  out.push(1 - e2, 1 - e1, 1)
  return out
}
/** How far the top falls away at the edge, by distance (in cells) from it. */
const EDGE_DROP = [0.55, 0.12, 0]

interface Plate {
  geo: THREE.BufferGeometry
  /** Plan position at grid fractions (s across, t front to rear). */
  at: (s: number, t: number) => [number, number]
  /** Height of the plate's top surface at a plan position. */
  topY: (x: number, z: number) => number
  /** Plan points round the edges that face another part, in order, for the dark gap line. */
  seam: [number, number][]
}

function buildPlate(spec: PlateSpec, inner: 'left' | 'right'): Plate {
  const at = (s: number, t: number): [number, number] => {
    // z solves z = lerp(front(x), rear(x), t) with x = lerp(left(z), right(z), s)
    let lo = -64
    let hi = -6
    let x = 0
    for (let i = 0; i < 36; i++) {
      const z = (lo + hi) / 2
      x = lerp(spec.xl(z), spec.xr(z), s)
      if (z < lerp(spec.zf(x), spec.zr(x), t)) lo = z
      else hi = z
    }
    return [x, (lo + hi) / 2]
  }
  const proud = (x: number, z: number) => {
    const f = spec.zf(x)
    const t = Math.min(1, Math.max(0, (z - f) / (spec.zr(x) - f)))
    return lerp(PROUD_FRONT, PROUD_REAR, t)
  }
  // under the overhanging front and outer edges, read the skin just inside the body's own edge
  const topY = (x: number, z: number) => {
    const zz = Math.max(z, lip(x) + 0.6)
    return skinY(Math.max(x, upperLeftX(zz) + 0.1), zz) + proud(x, z)
  }

  const ss = fractions(22, 0.022, 0.06)
  const ts = fractions(38, 0.01, 0.028)
  const NS = ss.length
  const NT = ts.length
  const pos: number[] = []
  const idx: number[] = []
  const plan: [number, number][] = []
  for (let j = 0; j < NT; j++)
    for (let i = 0; i < NS; i++) {
      const [x, z] = at(ss[i], ts[j])
      const edge = Math.min(i, NS - 1 - i, j, NT - 1 - j)
      plan.push([x, z])
      pos.push(x, topY(x, z) - (EDGE_DROP[edge] ?? 0), z)
    }
  const v = (i: number, j: number) => j * NS + i
  for (let j = 0; j < NT - 1; j++)
    for (let i = 0; i < NS - 1; i++) idx.push(v(i, j), v(i, j + 1), v(i + 1, j), v(i + 1, j), v(i, j + 1), v(i + 1, j + 1))
  // edge wall: round the perimeter (front, right, rear, left), with its own vertices for a crisp edge
  const loop: number[] = []
  for (let i = 0; i < NS - 1; i++) loop.push(v(i, 0))
  for (let j = 0; j < NT - 1; j++) loop.push(v(NS - 1, j))
  for (let i = NS - 1; i > 0; i--) loop.push(v(i, NT - 1))
  for (let j = NT - 1; j > 0; j--) loop.push(v(0, j))
  const first = pos.length / 3
  for (const p of loop) {
    pos.push(pos[p * 3], pos[p * 3 + 1], pos[p * 3 + 2])
    pos.push(pos[p * 3], pos[p * 3 + 1] - SKIRT, pos[p * 3 + 2])
  }
  for (let k = 0; k < loop.length; k++) {
    const a = first + k * 2
    const b = first + ((k + 1) % loop.length) * 2
    idx.push(a, b, a + 1, b, b + 1, a + 1)
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setIndex(idx)
  geo.computeVertexNormals()

  // seam, clockwise seen from above: the right edge (for the right-hand plate only behind the
  // lip, where the flank shows beside it), the rear edge, and the left edge if that faces the spine
  const seam: [number, number][] = []
  for (let j = inner === 'right' ? 0 : 5; j < NT; j++) seam.push(plan[v(NS - 1, j)])
  for (let i = NS - 2; i >= 0; i--) seam.push(plan[v(i, NT - 1)])
  if (inner === 'left') for (let j = NT - 2; j >= 0; j--) seam.push(plan[v(0, j)])
  return { geo, at, topY, seam }
}

/** Thin ribbon lying on the skin just outside a run of plate edge. */
function ribbon(line: [number, number][], pos: number[], idx: number[]) {
  const first = pos.length / 3
  const n = line.length
  for (let k = 0; k < n; k++) {
    const a = line[Math.max(0, k - 1)]
    const b = line[Math.min(n - 1, k + 1)]
    const dx = b[0] - a[0]
    const dz = b[1] - a[1]
    const l = Math.hypot(dx, dz) || 1
    // the edges run clockwise seen from above, so outwards is the tangent turned to its left
    const ox = dz / l
    const oz = -dx / l
    for (const off of [-0.2, 0.65]) {
      const x = line[k][0] + ox * off
      const z = line[k][1] + oz * off
      pos.push(x, skinY(x, z) + 0.1, z)
    }
  }
  for (let k = 0; k < n - 1; k++) {
    const a = first + k * 2
    idx.push(a, a + 2, a + 1, a + 2, a + 3, a + 1)
  }
}

export interface MouseControls {
  controls: Record<string, THREE.Object3D>
  /** Dark gap lines round the main buttons; fixed to the body. */
  seams: THREE.BufferGeometry
  /** Hinge of each main button (mm, body coordinates) and the distance from it to the fingertip end. */
  hinge: Record<'left' | 'right', { at: THREE.Vector3; reach: number }>
  /** The part of the scroll wheel that turns (about its local x). */
  wheelSpin: THREE.Object3D
}

export function buildControls(m: MouseMats): MouseControls {
  const controls: Record<string, THREE.Object3D> = {}
  const seamPos: number[] = []
  const seamIdx: number[] = []

  // ---- main buttons
  const plates = { left: buildPlate(LEFT, 'right'), right: buildPlate(RIGHT, 'left') }
  const hinge = {} as MouseControls['hinge']
  for (const side of ['left', 'right'] as const) {
    const p = plates[side]
    const [cx, cz] = p.at(0.5, 0.5)
    const { g, add } = anchored(`${side}-button`, V(cx, p.topY(cx, cz), cz))
    add(mk(p.geo, m.plate, `${side}-plate`))
    controls[`${side}-button`] = g
    // hinged across the middle of the rear edge; the fingertip end is the foremost point of the lip
    const [hx, hz] = p.at(0.5, 1)
    let tip = hz
    for (let s = 0; s <= 1; s += 0.05) tip = Math.min(tip, p.at(s, 0)[1])
    hinge[side] = { at: V(hx, skinY(hx, hz), hz), reach: hz - tip }
    ribbon(p.seam, seamPos, seamIdx)
  }
  const seams = new THREE.BufferGeometry()
  seams.setAttribute('position', new THREE.Float32BufferAttribute(seamPos, 3))
  seams.setIndex(seamIdx)
  seams.computeVertexNormals()

  // ---- scroll wheel: two knurled steel rims either side of a polished groove
  const W = LAYOUT.wheel
  const x = LAYOUT.spineX
  const top = skinY(x, W.z) + W.proud
  const wheel = anchored('wheel', V(x, top, W.z))
  const spin = new THREE.Group()
  spin.name = 'wheel-spin'
  spin.position.set(x, top - W.r, W.z)
  wheel.add(spin)
  for (const side of [-1, 1]) {
    const rim = mk(knurled(W.r, W.rim, W.teeth, 0.34, 0.45).rotateZ(Math.PI / 2), m.steel, side < 0 ? 'wheel-rim-left' : 'wheel-rim-right')
    rim.position.x = (side * (W.rim + W.groove)) / 2
    spin.add(rim)
  }
  spin.add(mk(new THREE.CylinderGeometry(W.r - 1.1, W.r - 1.1, W.groove + 0.3, 48, 1, true).rotateZ(Math.PI / 2), m.polished, 'wheel-groove'))
  controls.wheel = wheel.g

  // ---- back / forward: a wedge-shaped pair, round at the outer ends, cut at a slant where they meet
  for (const id of ['forward', 'back'] as const) {
    const b = LAYOUT[id]
    const g = wallFrame(`${id}-button`, b.y, b.z, LAYOUT.sideTilt)
    const geo = extrude(wedgeBar(b.len - 0.9, b.h - 0.9, 1.3), { depth: 1, bevel: 0.45, segments: 2, curveSegments: 10 }).rotateX(Math.PI / 2)
    if (id === 'back') geo.rotateY(Math.PI) // its round end faces the rear
    const cap = mk(geo, m.button, `${id}-cap`)
    cap.position.y = -0.95 // top face on the group's origin, 1 mm proud of the wall
    g.position.addScaledVector(V(0, 1, 0).applyQuaternion(g.quaternion), 1)
    g.add(cap)
    controls[`${id}-button`] = g
  }

  return { controls, seams, hinge, wheelSpin: spin }
}
