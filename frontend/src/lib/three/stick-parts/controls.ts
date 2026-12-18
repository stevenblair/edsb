// Control caps for the VKB stick, each built in a local frame: +Y out of the surface it sits on,
// +Z = "up" on that surface, the surface at y = 0. Sizes in mm.
import * as THREE from 'three'
import { knurled, lathe, mk, rbox, type Mats } from './kit'

/** A1: analogue ministick — square, diamond-knurled cap with a stepped rim on a short shaft. */
export function ministickA1(m: Mats): THREE.Group {
  const g = new THREE.Group()
  const shaft = mk(new THREE.CylinderGeometry(2.6, 3.2, 6, 16), m.cap, 'a1-shaft')
  shaft.position.y = 2
  g.add(shaft)
  const lower = mk(rbox(17, 3, 17, 4.5), m.cap, 'a1-cap-rim')
  lower.position.y = 5.5
  g.add(lower)
  const mid = mk(rbox(14.5, 2, 14.5, 3.6), m.cap, 'a1-cap-step')
  mid.position.y = 7.5
  g.add(mid)
  const topMat = m.cap.clone()
  topMat.normalMap = m.maps.knurl
  topMat.normalScale = new THREE.Vector2(1.4, 1.4)
  const top = new THREE.Mesh(rbox(11.5, 1.6, 11.5, 2.6), topMat)
  top.name = 'a1-cap-knurl'
  top.castShadow = top.receiveShadow = true
  top.position.y = 8.9
  g.add(top)
  return g
}

/** A4: ribbed roller-style hat cap, ridges horizontal (across the face). */
export function ribbedHatA4(m: Mats): THREE.Group {
  const g = new THREE.Group()
  // drum along X, ridges parallel to X; sunk so ~7 mm stands proud
  const drum = mk(knurled(7.5, 11, 22, 0.7, 0.5), m.cap, 'a4-drum')
  drum.rotation.z = Math.PI / 2
  drum.scale.set(1, 1, 1.15)
  drum.position.y = 0
  g.add(drum)
  // side cheeks of the rocker
  for (const s of [-1, 1]) {
    const cheek = mk(rbox(2.2, 6, 13, 1), m.cap, 'a4-cheek')
    cheek.position.set(s * 6.4, 2.5, 0)
    g.add(cheek)
  }
  return g
}

/** A3: round cap with concentric rings, centre dimple and four notches (4-way hat). */
export function ringHatA3(m: Mats): THREE.Group {
  const g = new THREE.Group()
  const pts: [number, number][] = [[0, 5.2], [0.8, 5.0], [1.4, 5.4], [2.2, 5.5]]
  for (let r = 3; r < 9; r += 1.25) pts.push([r, 5.5 - (r / 9) * 0.6], [r + 0.4, 5.1 - (r / 9) * 0.6], [r + 0.8, 5.5 - (r / 9) * 0.6])
  pts.push([9.2, 4.6], [9.4, 3.2], [9.2, 0], [0, 0])
  const capGeo = lathe(pts.reverse() as [number, number][], 40)
  capGeo.computeVertexNormals()
  const cap = mk(capGeo, m.cap, 'a3-cap')
  cap.position.y = 0.5
  g.add(cap)
  for (let i = 0; i < 4; i++) {
    const n = mk(rbox(2.2, 1.6, 6.5, 0.5), m.hole, 'a3-notch')
    const a = (i * Math.PI) / 2 + Math.PI / 4
    n.position.set(Math.cos(a) * 5.6, 5.4, Math.sin(a) * 5.6)
    n.rotation.y = -a + Math.PI / 2
    g.add(n)
  }
  return g
}

/** Round push button with a domed top; bezel ring optional. */
export function roundButton(mat: THREE.Material, m: Mats, r: number, h: number, bezel = 0): THREE.Group {
  const g = new THREE.Group()
  const b = mk(
    lathe(
      [
        [0, 0],
        [r, 0],
        [r, h - 1.2],
        [r - 0.6, h - 0.5],
        [r * 0.6, h - 0.15],
        [0, h],
      ],
      32,
    ),
    mat,
    'button',
  )
  g.add(b)
  if (bezel > 0) {
    const ring = mk(new THREE.TorusGeometry(r + bezel * 0.5, bezel * 0.5, 8, 32), m.face, 'bezel')
    ring.rotation.x = Math.PI / 2
    ring.position.y = 0.2
    g.add(ring)
  }
  return g
}

/** C1: light-grey disc hat with parallel ribs across its face, on a short stem. */
export function discHatC1(m: Mats): THREE.Group {
  const g = new THREE.Group()
  const R = 8.2
  const stem = mk(new THREE.CylinderGeometry(3, 3.4, 4, 16), m.cap, 'c1-stem')
  stem.position.y = 2
  g.add(stem)
  const disc = mk(new THREE.CylinderGeometry(R, R, 3, 36), m.light, 'c1-disc')
  disc.position.y = 5
  g.add(disc)
  for (let i = -3; i <= 3; i++) {
    const x = i * 2.15
    const len = 2 * Math.sqrt(Math.max(0, R * R - x * x)) - 1.2
    if (len < 2) continue
    const rib = mk(rbox(1.2, 1.2, len, 0.5), m.light, 'c1-rib')
    rib.position.set(x, 6.8, 0)
    g.add(rib)
  }
  return g
}

/** Base pod wheel (axis along X), ridged, partially proud; optional tab. */
export function podWheel(m: Mats, r: number, w: number, ridges: number): THREE.Mesh {
  const geo = knurled(r, w, ridges, 0.8, 0.8)
  geo.rotateZ(Math.PI / 2)
  return mk(geo, m.grey, 'wheel')
}
