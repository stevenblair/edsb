// The keyboard body: the sloping graphite top plate with an opening for every key, and the darker
// bar along the rear that holds the battery (pill-shaped in plan, upright sides,
// status light, power switch and USB-C at the back right). Millimetres; see plan.ts for the frames.
import * as THREE from 'three'
import { BAR, COLOR, DECK_Y, DEPTH, KEY, PLATE, W, mx } from './plan'
import { MeshBuilder, edgeRings, inset, ringAt, roundedPolygon, type Pt } from './geom'
import { speckleTexture } from './legends'

export interface Body {
  /** Everything, in the model frame (mm). */
  group: THREE.Group
  /** The plate's frame: keys are added to this. */
  deck: THREE.Group
}

/** One tile of the plate's speckle covers this many mm. */
const TILE = 64

function mesh(geo: THREE.BufferGeometry, mat: THREE.Material, name: string, shadow = true): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat)
  m.name = name
  m.castShadow = shadow
  m.receiveShadow = shadow
  return m
}

const rect = (x0: number, z0: number, x1: number, z1: number): [number, number][] => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]

/**
 * The part of a closed outline with z <= zs, closed by a straight edge facing +z. Each of the two
 * new corners is one point whose "normal" is the mitre of the curve's normal and the edge's: not a
 * unit vector, so that insetting the outline moves the corner to where the two inset sides meet.
 */
export function clipFront(pts: readonly Pt[], zs: number): Pt[] {
  const out: Pt[] = []
  const n = pts.length
  for (let i = 0; i < n; i++) {
    const a = pts[i]
    const b = pts[(i + 1) % n]
    const ain = a.z <= zs
    const bin = b.z <= zs
    if (ain) out.push(a)
    if (ain === bin) continue
    const t = (zs - a.z) / (b.z - a.z)
    const curve = ain ? a : b
    const k = 1 / Math.max(0.2, 1 + curve.nz) // 1 + (curve normal . edge normal), edge normal = (0, 1)
    out.push({ x: a.x + (b.x - a.x) * t, z: zs, nx: curve.nx * k, nz: (curve.nz + 1) * k })
  }
  return out
}

/** A pad or strip with upright sides: closed at `y1` (facing up) or at `y0` (facing down), or both. */
function prism(outline: readonly Pt[], y0: number, y1: number, caps: 'top' | 'bottom' | 'both'): THREE.BufferGeometry {
  const b = new MeshBuilder()
  b.loft([ringAt(outline, y0), ringAt(outline, y1)])
  if (caps !== 'bottom') b.flat(outline, [], y1, true)
  if (caps !== 'top') b.flat(outline, [], y0, false)
  return b.build()
}

/**
 * `holes`: the opening for each key, in the deck frame (x right, z = 0 at the plate's front edge and
 * negative towards the rear).
 */
export function buildBody(holes: readonly (readonly Pt[])[]): Body {
  const group = new THREE.Group()
  group.name = 'body'

  const speckle = speckleTexture()
  const plateMat = new THREE.MeshStandardMaterial({ color: COLOR.plate, metalness: 0.45, roughness: 0.55, map: speckle })
  const barMat = new THREE.MeshStandardMaterial({ color: COLOR.bar, metalness: 0.2, roughness: 0.55 })
  const wellMat = new THREE.MeshStandardMaterial({ color: COLOR.well, metalness: 0, roughness: 0.95 })
  const footMat = new THREE.MeshStandardMaterial({ color: COLOR.foot, metalness: 0, roughness: 0.95 })

  // ------------------------------------------------------------------ top plate (deck frame)
  const deck = new THREE.Group()
  deck.name = 'deck'
  deck.position.set(0, DECK_Y, DEPTH / 2)
  deck.rotation.x = PLATE.tilt
  group.add(deck)
  {
    const L = PLATE.length
    const T = PLATE.thickness
    const e = PLATE.edge
    const outline = roundedPolygon(rect(-W / 2, -L, W / 2, 0), [PLATE.rearRadius, PLATE.rearRadius, PLATE.frontRadius, PLATE.frontRadius], 12)
    const uv = (x: number, z: number): [number, number] => [x / TILE, z / TILE]
    const b = new MeshBuilder()
    const face = inset(outline, e)
    b.flat(face, holes, 0, true, uv)
    // on the edge the speckle has to vary with height too, or it smears into streaks along a wall
    const withUv = (ring: ReturnType<typeof ringAt>) => ring.map((v) => ({ ...v, u: (v.x + v.y * 1.3) / TILE, v: (v.z + v.y * 1.7) / TILE }))
    b.loft([...edgeRings(outline, 0, e, true, 3), ...edgeRings(outline, -T, e, false, 3).reverse()].map(withUv))
    b.flat(face, [], -T, false, uv)
    deck.add(mesh(b.build(), plateMat, 'plate'))

    // the openings: dark walls down to a dark floor
    const w = new MeshBuilder()
    for (const h of holes) {
      const inward = (y: number) => ringAt(h, y).map((v) => ({ ...v, nx: -v.nx, nz: -v.nz }))
      w.loft([inward(0), inward(-KEY.well)])
    }
    // (the floor follows the plate's outline: a plain rectangle would show past the rounded corners)
    w.flat(inset(outline, 3), [], -KEY.well, true)
    deck.add(mesh(w.build(), wellMat, 'wells', false))
  }

  // ------------------------------------------------------------------------ rear bar (model frame)
  const zr = -DEPTH / 2
  const x0 = mx(BAR.inset)
  const x1 = mx(W - BAR.inset)
  {
    const pill = roundedPolygon(rect(x0, zr, x1, zr + BAR.depth), [BAR.depth / 2, BAR.depth / 2, BAR.depth / 2, BAR.depth / 2], 14)
    const e = BAR.edge
    const b = new MeshBuilder()
    // the full pill, up to where the plate lies on it
    b.flat(inset(pill, e), [], BAR.bottom, false)
    b.loft([...edgeRings(pill, BAR.bottom, e, false, 3), ringAt(pill, BAR.under)])
    b.flat(pill, [], BAR.under, true)
    // the raised strip behind the plate
    const strip = clipFront(pill, zr + BAR.shoulder)
    b.loft([ringAt(strip, BAR.under - 0.5), ...edgeRings(strip, BAR.top, e, true, 3).reverse()])
    b.flat(inset(strip, e), [], BAR.top, true)
    group.add(mesh(b.build(), barMat, 'bar'))
  }

  // status light on top near the right end; power switch and USB-C on the back face below it
  {
    // Centred between the bar's back edge and the plate as seen from the front and above (the usual
    // view, and how the product photos show it). The strip's rounded front lip shows from there, so
    // this is a little in front of the strip's middle (BAR.shoulder / 2) seen from straight above.
    const zc = zr + 7
    const led = roundedPolygon(rect(mx(393.7), zc - 0.65, mx(398.7), zc + 0.65), [0.64, 0.64, 0.64, 0.64], 4)
    const ledMat = new THREE.MeshStandardMaterial({ color: 0x50545a, metalness: 0.1, roughness: 0.35 })
    group.add(mesh(prism(led, BAR.top - 0.2, BAR.top + 0.03, 'top'), ledMat, 'status-light', false))

    const dark = new THREE.MeshStandardMaterial({ color: 0x050506, metalness: 0.2, roughness: 0.6 })
    const slot = new THREE.Mesh(new THREE.BoxGeometry(9.5, 3.4, 0.5), dark)
    slot.name = 'switch-slot'
    slot.position.set(mx(395.3), 14.4, zr + 0.2)
    const nub = new THREE.Mesh(new THREE.BoxGeometry(3.8, 2.3, 1.4), new THREE.MeshStandardMaterial({ color: 0x3c3f45, metalness: 0.2, roughness: 0.5 }))
    nub.name = 'power-switch'
    nub.position.set(mx(397), 14.4, zr - 0.3)
    const usb = new THREE.Mesh(new THREE.BoxGeometry(9, 3.1, 0.5), dark.clone())
    usb.name = 'usb-c'
    usb.position.set(mx(378), 9.6, zr + 0.2)
    group.add(slot, nub, usb)
  }

  // ------------------------------------------------------------------------------------- feet
  {
    const pad = (cx: number, cz: number, w: number, d: number, top: number, name: string) => {
      const o = roundedPolygon(rect(cx - w / 2, cz - d / 2, cx + w / 2, cz + d / 2), [d / 2, d / 2, d / 2, d / 2], 5)
      group.add(mesh(prism(o, 0, top, 'bottom'), footMat, name, false))
    }
    // two long pads under the bar, three short ones under the plate's front edge
    pad(mx(34.6), zr + BAR.depth / 2, 30, 9.4, BAR.bottom + 0.4, 'foot-bar-left')
    pad(mx(W - 34.6), zr + BAR.depth / 2, 30, 9.4, BAR.bottom + 0.4, 'foot-bar-right')
    for (const [x, name] of [[34.6, 'left'], [W / 2, 'middle'], [W - 34.6, 'right']] as const) pad(mx(x), DEPTH / 2 - 10.9, 29.6, 5.3, 2.9, `foot-front-${name}`)
  }

  return { group, deck }
}
