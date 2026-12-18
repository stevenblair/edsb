// The mouse's body: the lofted shell (graphite top over the lighter base) and everything fixed to
// it that the game cannot bind: the thumb wheel in its panel, the battery light, the mode-shift
// button behind the scroll wheel, the gesture mark on the thumb rest, the wheel slot, the charging
// port. All of it hangs under the `movement` control, so clicking any of it selects the body.
import * as THREE from 'three'
import { V, extrude, frameAt, knurled, mk, roundedRect } from '../stick-parts/kit'
import { BASE_OVER_SHELL, PLAN, anchored, drape, stadium, type MouseMats } from './kit'
import { RING, baseTint, isBase, lerp, ring, skinNormal, skinY, stations, wallNormal, wallX, yBottom } from './shape'

const D = THREE.MathUtils.DEG2RAD

/** Where things sit (mm). Plan positions are (x, z); thumb-wall positions are (height, z). */
export const LAYOUT = {
  /** Centre line of the strip between the main buttons: scroll wheel, mode-shift button. */
  spineX: 10.4,
  /** Scroll wheel: centre along z, radius, how far it stands out of the strip, width of each rim. */
  /** `teeth` is coarser than the real knurling (about 100) so that the wheel can be seen to turn. */
  wheel: { z: -36.9, r: 12.2, proud: 4.4, rim: 3.1, groove: 1.5, teeth: 60 },
  slot: { w: 8.9, len: 19.8 },
  modeShift: { z: -12.8, w: 5.6, len: 8.7 },
  /** Callout anchor of the body: the middle of the palm hump. */
  palm: { x: 3, z: 22 },
  /** Thumb panel (wheel + battery light): centre, size, and how much its rear end is raised. */
  panel: { y: 38, z: 6.5, len: 34, h: 12, tilt: 9 },
  thumbWheel: { z: -0.3, r: 6.6, proud: 3.4, drum: 8.2, waist: 1.6 },
  led: { z: 15.3, up: 1.2 },
  /** Back / forward pair under the thumb wheel: centres, size, slope of the pair. */
  forward: { y: 25.5, z: -3.2, len: 11.9, h: 4.3 },
  back: { y: 29.5, z: 10.7, len: 12.3, h: 4.3 },
  sideTilt: 16,
  gesture: { x: -35.5, z: 11.7 },
  port: { z: -54 },
} as const

/** Group on the thumb wall: local +Y out of the wall, +X towards the front, +Z up the wall. */
export function wallFrame(name: string, y: number, z: number, tiltDeg: number): THREE.Group {
  const n = wallNormal(y, z)
  const t = tiltDeg * D
  return frameAt(name, V(wallX(y, z), y, z), V(n[0], n[1], n[2]), V(0, Math.cos(t), -Math.sin(t)))
}

/** Group on the top skin: local +Y out of the surface, +Z towards the user. */
export function skinFrame(name: string, x: number, z: number): THREE.Group {
  const n = skinNormal(x, z)
  return frameAt(name, V(x, skinY(x, z), z), V(n[0], n[1], n[2]), V(0, 0, 1))
}

/** Extruded outline lying in a frame's surface: the outline's x-y becomes the frame's x-z. */
function slab(shape: THREE.Shape, depth: number, bevel: number): THREE.BufferGeometry {
  const g = extrude(shape, { depth, bevel, segments: 2, curveSegments: 10 })
  g.rotateX(Math.PI / 2)
  return g
}

/** The lofted shell, in two material groups: 0 the graphite top, 1 the base. */
export function shellGeometry(): THREE.BufferGeometry {
  const zs = stations()
  const R = zs.length
  const N = RING
  const pos = new Float32Array((R * N + 2) * 3)
  const uv = new Float32Array((R * N + 2) * 2)
  const put = (v: number, x: number, y: number, z: number) => {
    pos[v * 3] = x
    pos[v * 3 + 1] = y
    pos[v * 3 + 2] = z
    uv[v * 2] = (x - PLAN.x0) / (PLAN.x1 - PLAN.x0)
    uv[v * 2 + 1] = (z - PLAN.z0) / (PLAN.z1 - PLAN.z0)
  }
  // vertex colour multiplies the graphite: 1 everywhere except where the base plastic shows
  const col = new Float32Array((R * N + 2) * 3).fill(1)
  for (let j = 0; j < R; j++) {
    const r = ring(zs[j])
    for (let i = 0; i < N; i++) {
      put(j * N + i, r[i * 2], r[i * 2 + 1], zs[j])
      const t = baseTint(i, zs[j])
      for (let c = 0; c < 3; c++) col[(j * N + i) * 3 + c] = lerp(1, BASE_OVER_SHELL[c], t)
    }
  }
  const top: number[] = []
  const base: number[] = []
  for (let j = 0; j < R - 1; j++) {
    for (let i = 0; i < N; i++) {
      const a = j * N + i
      const b = j * N + ((i + 1) % N)
      const c = a + N
      const d = b + N
      ;(isBase(i) ? base : top).push(a, b, c, b, d, c)
    }
  }
  // close the two ends
  for (const [j, v] of [[0, R * N], [R - 1, R * N + 1]] as const) {
    let cx = 0
    let cy = 0
    for (let i = 0; i < N; i++) {
      cx += pos[(j * N + i) * 3]
      cy += pos[(j * N + i) * 3 + 1]
    }
    put(v, cx / N, cy / N, zs[j])
    for (let i = 0; i < N; i++) {
      const a = j * N + i
      const b = j * N + ((i + 1) % N)
      if (j === 0) base.push(v, b, a)
      else base.push(v, a, b)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  g.setAttribute('color', new THREE.BufferAttribute(col, 3))
  g.setIndex([...top, ...base])
  g.addGroup(0, top.length, 0)
  g.addGroup(top.length, base.length, 1)
  g.computeVertexNormals()
  return g
}

export interface Body {
  /** The `movement` control: origin on the palm hump. */
  group: THREE.Group
}

export function buildBody(m: MouseMats, seams: THREE.BufferGeometry): Body {
  const L = LAYOUT
  const { g, add } = anchored('movement', V(L.palm.x, skinY(L.palm.x, L.palm.z), L.palm.z))

  const shell = new THREE.Mesh(shellGeometry(), [m.shell.clone(), m.base.clone()])
  shell.name = 'shell'
  shell.castShadow = shell.receiveShadow = true
  add(shell)

  // dark lines in the gaps round the main buttons
  add(mk(seams, m.dark, 'seams'))

  // ---- spine: wheel slot and the mode-shift button behind it
  add(mk(drape(new THREE.ShapeGeometry(roundedRect(L.slot.w, L.slot.len, 1.3), 6), L.spineX, L.wheel.z, 0.22), m.dark, 'wheel-slot'))
  const ms = L.modeShift
  add(mk(drape(new THREE.ShapeGeometry(roundedRect(ms.w + 1, ms.len + 1, 1.7), 6), L.spineX, ms.z, 0.12), m.dark, 'mode-shift-gap'))
  const msFrame = skinFrame('mode-shift', L.spineX, ms.z)
  const msCap = mk(slab(roundedRect(ms.w - 0.6, ms.len - 0.6, 1), 0.5, 0.3), m.button, 'mode-shift-cap')
  msCap.position.y = 0.25
  msFrame.add(msCap)
  add(msFrame)

  // ---- thumb panel: the wheel, and the battery light behind it
  const p = L.panel
  const panel = wallFrame('thumb-panel', p.y, p.z, p.tilt)
  const plate = mk(slab(stadium(p.len, p.h), 0.5, 0.3), m.panel, 'thumb-panel-plate')
  plate.position.y = -0.15
  panel.add(plate)
  const tw = L.thumbWheel
  const twX = p.z - tw.z // local +X runs towards the front
  for (const side of [-1, 1]) {
    const drum = mk(knurled(tw.r, tw.drum, 52, 0.22, 0.5).rotateZ(Math.PI / 2), m.steel, side < 0 ? 'thumb-wheel-rear' : 'thumb-wheel-front')
    drum.position.set(twX + side * (tw.drum + tw.waist) / 2, tw.proud - tw.r, 0)
    panel.add(drum)
  }
  const waist = mk(new THREE.CylinderGeometry(tw.r - 0.9, tw.r - 0.9, tw.waist + 0.4, 40, 1, true).rotateZ(Math.PI / 2), m.polished, 'thumb-wheel-waist')
  waist.position.set(twX, tw.proud - tw.r, 0)
  panel.add(waist)
  const led = mk(slab(stadium(3.4, 0.9), 0.2, 0.1), m.led, 'battery-led')
  led.position.set(p.z - L.led.z, 0.4, L.led.up)
  panel.add(led)
  add(panel)

  // ---- the hollow the back / forward buttons sit in
  const midY = (L.forward.y + L.back.y) / 2
  const midZ = (L.forward.z + L.back.z) / 2
  const well = wallFrame('side-button-well', midY, midZ, L.sideTilt)
  const span = L.back.z - L.forward.z + (L.forward.len + L.back.len) / 2
  const wellPlate = mk(slab(stadium(span + 2.2, L.forward.h + 2), 0.3, 0.12), m.dark, 'side-button-well-plate')
  wellPlate.position.y = -0.05
  well.add(wellPlate)
  add(well)

  // ---- gesture button: only a small moulded dash shows on the thumb rest
  add(mk(drape(new THREE.ShapeGeometry(stadium(4.6, 1.3), 8).rotateZ(Math.PI / 2), L.gesture.x, L.gesture.z, 0.2), m.button, 'gesture-mark'))

  // ---- charging port in the chin
  const pz = L.port.z
  const slope = (yBottom(pz + 0.5) - yBottom(pz - 0.5)) / 1
  const port = frameAt('usb-c', V(L.spineX, yBottom(pz), pz), V(0, -1, slope), V(0, 1, 0))
  const portHole = mk(slab(stadium(8.8, 2.9), 0.3, 0.1), m.dark, 'usb-c-port')
  portHole.position.y = 0.05
  port.add(portHole)
  add(port)

  return { group: g }
}
