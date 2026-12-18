// The meshes of the Xbox 360 controller, the black one: a matte black shell with the grey trim round
// its lower edge (meshed from layout.ts's distance field), grey sticks and D-pad, coloured face
// buttons, a silver Guide button in its ring of lights, glossy black bumpers and triggers. Each
// control is a group placed at its callout anchor (the top of a stick's cap, the top of a button, the
// front of a trigger); moving parts also record the pivot they turn about, for the rig. Frame and
// units: see layout.ts.
import * as THREE from 'three'
import { meshSdf, normalAt, smoothstep, surfaceY, type Sdf } from '../sdf'
import { FACE, LAYOUT, bodySdf, shellSdf, topY, trimAt } from './layout'

const D = THREE.MathUtils.DEG2RAD

// ------------------------------------------------------------------ materials
// Every control gets its own material instances (the viewer tints a selected control's materials).

export interface PadMats {
  /** The shell: matte black, grey along the trim (vertex colours). */
  shell: THREE.MeshPhysicalMaterial
  textures: THREE.Texture[]
}

// Colours as they read under the viewer's lights (its key light is bright: the photos' greys need
// darker values here).
const SHELL_BLACK = 0x131417
const TRIM_GREY = 0x55585d
/** The black controller's sticks and D-pad. */
const PART_GREY = 0x5c6064
const GLOSS_BLACK = 0x0e0f11

export const glossy = (color: number, extra: THREE.MeshPhysicalMaterialParameters = {}) =>
  new THREE.MeshPhysicalMaterial({ color, roughness: 0.28, metalness: 0, clearcoat: 0.7, clearcoatRoughness: 0.18, ...extra })
export const rubber = (color: number, roughness = 0.78) => new THREE.MeshStandardMaterial({ color, roughness, metalness: 0 })

export function makeMats(): PadMats {
  return {
    shell: new THREE.MeshPhysicalMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.62, metalness: 0, clearcoat: 0.12, clearcoatRoughness: 0.55 }),
    textures: [],
  }
}

const canDraw = () => typeof document !== 'undefined' && typeof document.createElement === 'function' && !!globalThis.HTMLCanvasElement

/** A square texture drawn by `draw` on a 128 px canvas, or null where there is no canvas (tests). */
export function drawn(mats: PadMats, draw: (ctx: CanvasRenderingContext2D, s: number) => void): THREE.CanvasTexture | null {
  if (!canDraw()) return null
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const ctx = c.getContext('2d')
  if (!ctx) return null
  draw(ctx, 128)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  mats.textures.push(t)
  return t
}

export const css = (hex: number) => `#${hex.toString(16).padStart(6, '0')}`

// ------------------------------------------------------------------ helpers

/** A group at `anchor`; meshes built around the origin go in it as they are. */
export function group(name: string, anchor: THREE.Vector3): THREE.Group {
  const g = new THREE.Group()
  g.name = name
  g.position.copy(anchor)
  return g
}

/** The shell's height and outward normal at plan position (x, z), as if there were no hole there. */
function seat(f: Sdf, x: number, z: number): { y: number; n: THREE.Vector3 } {
  const y = surfaceY(f, x, z, 70) ?? topY(x, z)
  return { y, n: normalAt(f, x, y, z) }
}

/** Turn a group so its +y points along `n` (a part seated square to a sloping shell). */
export function alignTo(o: THREE.Object3D, n: THREE.Vector3): void {
  o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), n)
}

/**
 * A domed top (a spherical cap) of base radius `a` and height `h`, its rim at y = 0 and its UVs
 * projected from above (the texture's top towards the front, -z), for a button's printed face.
 */
export function dome(a: number, h: number, seg = 36): THREE.BufferGeometry {
  const R = (a * a + h * h) / (2 * h)
  const g = new THREE.SphereGeometry(R, seg, 6, 0, Math.PI * 2, 0, Math.asin(a / R))
  g.translate(0, h - R, 0)
  const p = g.getAttribute('position')
  const uv = g.getAttribute('uv')
  for (let i = 0; i < p.count; i++) uv.setXY(i, 0.5 + p.getX(i) / (2 * a), 0.5 - p.getZ(i) / (2 * a))
  return g
}

/**
 * Sweep a closed profile (u across, v up; convex) along a path of points, with "up" kept near +y:
 * for bars that follow the shell's edge (the bumpers). Both ends are capped.
 */
export function sweep(path: readonly THREE.Vector3[], profile: readonly [number, number][]): THREE.BufferGeometry {
  const pos: number[] = []
  const idx: number[] = []
  const up = new THREE.Vector3(0, 1, 0)
  const t = new THREE.Vector3()
  const s = new THREE.Vector3()
  const u = new THREE.Vector3()
  const m = profile.length
  for (let i = 0; i < path.length; i++) {
    t.subVectors(path[Math.min(i + 1, path.length - 1)], path[Math.max(i - 1, 0)]).normalize()
    s.crossVectors(t, up).normalize()
    u.crossVectors(s, t).normalize()
    for (const [pu, pv] of profile) {
      const p = path[i]
      pos.push(p.x + s.x * pu + u.x * pv, p.y + s.y * pu + u.y * pv, p.z + s.z * pu + u.z * pv)
    }
  }
  for (let i = 0; i < path.length - 1; i++)
    for (let j = 0; j < m; j++) {
      const a = i * m + j
      const b = i * m + ((j + 1) % m)
      const c = (i + 1) * m + j
      const d = (i + 1) * m + ((j + 1) % m)
      idx.push(a, c, b, b, c, d)
    }
  // End caps: a fan from each end ring's centre.
  for (const [ring, flip] of [
    [0, false],
    [path.length - 1, true],
  ] as const) {
    const centre = pos.length / 3
    let cx = 0
    let cy = 0
    let cz = 0
    for (let j = 0; j < m; j++) {
      cx += pos[(ring * m + j) * 3]
      cy += pos[(ring * m + j) * 3 + 1]
      cz += pos[(ring * m + j) * 3 + 2]
    }
    pos.push(cx / m, cy / m, cz / m)
    for (let j = 0; j < m; j++) {
      const a = ring * m + j
      const b = ring * m + ((j + 1) % m)
      if (flip) idx.push(centre, b, a)
      else idx.push(centre, a, b)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

/** Rounded rectangle profile (closed, convex), `w` across and `h` tall, corners of radius `r`. */
export function roundedRect(w: number, h: number, r: number, seg = 4): [number, number][] {
  const out: [number, number][] = []
  const corners: [number, number, number][] = [
    [w / 2 - r, h / 2 - r, 0],
    [-w / 2 + r, h / 2 - r, 90],
    [-w / 2 + r, -h / 2 + r, 180],
    [w / 2 - r, -h / 2 + r, 270],
  ]
  for (const [cx, cy, a0] of corners)
    for (let i = 0; i <= seg; i++) {
      const a = (a0 + (90 * i) / seg) * D
      out.push([cx + r * Math.cos(a), cy + r * Math.sin(a)])
    }
  return out
}

// ------------------------------------------------------------------ the parts

export interface Pivoted {
  /** Where the part turns about (mm, model frame). */
  pivot: THREE.Vector3
}

export interface PadParts {
  /** The shell and everything on it that is not a control (the Guide button and its ring). */
  body: THREE.Group
  controls: Record<string, THREE.Object3D>
  /** Each stick's centre of rotation (the ball under its cap) and its own up direction. */
  sticks: Record<'left-stick' | 'right-stick', Pivoted & { up: THREE.Vector3 }>
  /** Each trigger's hinge line (along x through the pivot). */
  triggers: Record<'lt' | 'rt', Pivoted>
  /** The Guide button, which the game cannot see: moved by the rig, but not a control. */
  guide: THREE.Object3D
  /** Light the Guide ring's player 1 quadrant (the controller is connected and reporting) or not. */
  setPlayerLight: (on: boolean) => void
  /**
   * Further buttons of this pad: a control's id (a Steam Controller's grip buttons) or a part that
   * is no control (its Quick Access button, `obj`), and the key live input reports it by. Each is
   * pressed in along its own up direction.
   */
  presses?: { id?: string; obj?: THREE.Object3D; key: string }[]
}

/**
 * One trigger, about its hinge (x across, y up, the finger face towards -z): a rounded tooth that
 * hangs from just under the bumper, its face flush with the bumper's front at the top, gently
 * rounded down its length, narrowing from about 15 mm across to a rounded tip about 9 mm across.
 * Modelled as a distance field (a rounded rectangle in cross-section, its size and position
 * changing down the tooth, the tip rounded) so every edge is soft, as on the moulded part.
 */
function triggerGeometry(step: number): THREE.BufferGeometry {
  const T = LAYOUT.trigger
  const r = T.reach
  const top = 1.5
  /** Down the tooth: 0 at the hinge, 1 at the tip. */
  const at = (y: number) => Math.min(1, Math.max(0, -y / r))
  /** Nearly parallel sides (13 mm across, 11 at the bottom), flaring a little where it meets the bumper. */
  const halfW = (t: number) => T.width / 2 - 1 * t + 1.1 * (1 - smoothstep(0, 0.18, t))
  /** About 9 mm deep, a little less at the bottom. */
  const halfD = (t: number) => 4.6 - 0.9 * t
  /** How far forward of the hinge the middle of the cross-section is: the face leans forward slightly lower down. */
  const fwd = (t: number) => 4.4 + 2.2 * t
  /** The bottom: flat, its corners rounded. */
  const R = 2.2
  const f: Sdf = (x, y, z) => {
    const t = at(y)
    const hw = halfW(t)
    const hd = halfD(t)
    // A flat face and sides, the edges between them rounded only a little, as on the moulding.
    const rho = 1.3
    const qx = Math.abs(x) - hw + rho
    const qz = Math.abs(-z - fwd(t)) - hd + rho
    const d2 = Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0) - rho
    const a = d2 + R
    const b = Math.max(-r - y, y - top) + R
    return Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0) - R
  }
  return meshSdf(f, { min: [-T.width / 2 - 1.5, -r - 1.5, -16], max: [T.width / 2 + 1.5, top + 1.5, 2], step })
}

/**
 * Give a finely meshed part a coarse stand-in for ray tests. The viewer casts rays every frame
 * (what the pointer is over, whether each callout's anchor is hidden), and three.js tests every
 * triangle: the shell's smooth mesh (about 150 000 triangles) made the view crawl. Hits on the
 * stand-in are reported as hits on the part.
 */
export function coarseHits(mesh: THREE.Mesh, coarse: THREE.BufferGeometry): void {
  const proxy = new THREE.Mesh(coarse, mesh.material)
  coarse.computeBoundingSphere()
  coarse.computeBoundingBox()
  mesh.raycast = (raycaster, out) => {
    proxy.matrixWorld.copy(mesh.matrixWorld)
    const n = out.length
    proxy.raycast(raycaster, out)
    for (let i = n; i < out.length; i++) out[i].object = mesh
  }
  mesh.userData.hitGeometry = coarse
}

/** The shell's mesh, black with the grey trim. */
function shellMesh(f: Sdf, mats: PadMats): THREE.Mesh {
  // 0.8 mm: fine enough that the rings' lips and the holes' edges come out smooth.
  const geo = meshSdf(f, { min: [-82, -2, -58], max: [82, 50, 60], step: 0.8 })
  const p = geo.getAttribute('position')
  const col = new Float32Array(p.count * 3)
  const black = new THREE.Color(SHELL_BLACK)
  const grey = new THREE.Color(TRIM_GREY)
  const c = new THREE.Color()
  for (let i = 0; i < p.count; i++) {
    c.copy(black).lerp(grey, trimAt(p.getX(i), p.getY(i), p.getZ(i)))
    col[i * 3] = c.r
    col[i * 3 + 1] = c.g
    col[i * 3 + 2] = c.b
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3))
  const mesh = new THREE.Mesh(geo, mats.shell)
  mesh.name = 'pad-shell'
  coarseHits(mesh, meshSdf(f, { min: [-82, -2, -58], max: [82, 50, 60], step: 3 }))
  return mesh
}

export function buildParts(mats: PadMats, f: Sdf = shellSdf()): PadParts {
  const body = new THREE.Group()
  body.name = 'pad-body'
  body.add(shellMesh(f, mats))
  const plain = bodySdf()

  const controls: Record<string, THREE.Object3D> = {}
  const L = LAYOUT

  // --- thumb sticks: a grey ball in the ring's hole, a shaft and a cap, slightly hollow on top with
  // four small bumps, as on the original pad.
  const sticks = {} as PadParts['sticks']
  for (const [id, at] of [
    ['left-stick', L.leftStick],
    ['right-stick', L.rightStick],
  ] as const) {
    const S = L.stick
    const rim = topY(at.x, at.z)
    const up = new THREE.Vector3(0, 1, 0)
    const pivot = new THREE.Vector3(at.x, rim - S.ballBelow, at.z)
    const g = group(id, new THREE.Vector3(at.x, rim + S.capAbove, at.z))
    const below = S.capAbove + S.ballBelow
    const ball = new THREE.Mesh(new THREE.SphereGeometry(S.ball, 40, 16, 0, Math.PI * 2, 0, Math.PI * 0.45), rubber(PART_GREY, 0.55))
    ball.position.y = -below
    g.add(ball)
    const r = S.capD / 2
    const h = S.capH
    // From the underside up the rounded rim and in over the hollow top (a lathe faces outwards when
    // its profile climbs the outside).
    const capProfile = [
      new THREE.Vector2(0.01, -h),
      new THREE.Vector2(r * 0.72, -h),
      new THREE.Vector2(r * 0.9, -h * 0.93),
      new THREE.Vector2(r * 0.99, -h * 0.72),
      new THREE.Vector2(r, -h * 0.5),
      new THREE.Vector2(r * 0.98, -h * 0.26),
      new THREE.Vector2(r * 0.91, -h * 0.05),
      new THREE.Vector2(r * 0.82, 0),
      new THREE.Vector2(r * 0.72, -0.25),
      new THREE.Vector2(r * 0.45, -0.85),
      new THREE.Vector2(r * 0.2, -1.1),
      new THREE.Vector2(0.01, -1.15),
    ]
    const capMat = rubber(PART_GREY)
    g.add(new THREE.Mesh(new THREE.LatheGeometry(capProfile, 48), capMat))
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2
      const bump = new THREE.Mesh(new THREE.SphereGeometry(0.75, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), capMat)
      bump.position.set(Math.cos(a) * r * 0.55, -0.95, Math.sin(a) * r * 0.55)
      g.add(bump)
    }
    // The shaft, from inside the ball up to the cap.
    const from = -below + S.ball * 0.9
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(S.shaftD / 2, S.shaftD / 2 + 0.6, -h - from, 28), rubber(PART_GREY, 0.5))
    shaft.position.y = (from - h) / 2
    g.add(shaft)
    body.add(g)
    controls[id] = g
    sticks[id] = { pivot, up }
  }

  // --- D-pad: a grey disc with a raised cross, in its ring.
  {
    const at = L.dpad
    const ring = topY(at.x, at.z)
    const disc = 2
    const crossH = 1.4
    const top = ring - L.dpadRing.depth + disc + crossH + 0.5
    const g = group('dpad', new THREE.Vector3(at.x, top, at.z))
    const mat = rubber(PART_GREY, 0.6)
    const base = new THREE.Mesh(new THREE.CylinderGeometry(at.d / 2 - 0.2, at.d / 2 - 0.2, disc, 48), mat)
    base.position.y = -crossH - 0.5 - disc / 2
    g.add(base)
    const w = 4.1
    const l = at.d / 2 - 1
    const plus = new THREE.Shape(
      [
        [w, l],
        [-w, l],
        [-w, w],
        [-l, w],
        [-l, -w],
        [-w, -w],
        [-w, -l],
        [w, -l],
        [w, -w],
        [l, -w],
        [l, w],
        [w, w],
      ].map(([x, y]) => new THREE.Vector2(x, y)),
    )
    const cross = new THREE.ExtrudeGeometry(plus, { depth: crossH, bevelEnabled: true, bevelThickness: 0.5, bevelSize: 0.7, bevelSegments: 3 })
    cross.rotateX(-Math.PI / 2)
    cross.translate(0, -crossH - 0.5, 0)
    g.add(new THREE.Mesh(cross, mat))
    body.add(g)
    controls.dpad = g
  }

  // --- face buttons A, B, X, Y: domed, see-through colours, the letter a lighter shade on top.
  for (const b of FACE) {
    const x = L.face.x + b.dx * L.face.spacing
    const z = L.face.z + b.dz * L.face.spacing
    const s = seat(plain, x, z)
    const a = L.face.d / 2
    // They stand only a little proud of the shell: about 2 mm to the top of the dome.
    const rise = 0.6
    const domeH = 1.3
    const g = group(b.id, new THREE.Vector3(x, s.y + rise + domeH, z))
    alignTo(g, s.n)
    const jewel = { roughness: 0.14, clearcoat: 1, clearcoatRoughness: 0.06, sheen: 0.3, sheenColor: new THREE.Color(b.color) }
    const side = glossy(b.color, jewel)
    const light = new THREE.Color(b.color).lerp(new THREE.Color(0xffffff), 0.42)
    const tex = drawn(mats, (ctx, n) => {
      ctx.fillStyle = css(b.color)
      ctx.fillRect(0, 0, n, n)
      ctx.fillStyle = `#${light.getHexString()}`
      ctx.font = `bold ${n * 0.6}px "Segoe UI", Arial, sans-serif`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(b.letter, n / 2, n / 2 + n * 0.04)
    })
    const topMat = glossy(tex ? 0xffffff : b.color, { ...jewel, map: tex ?? undefined })
    const wall = new THREE.Mesh(new THREE.CylinderGeometry(a, a, 4.5, 40, 1, true), side)
    wall.position.y = -domeH - 2.25
    g.add(wall)
    const cap = new THREE.Mesh(dome(a, domeH), topMat)
    cap.position.y = -domeH
    g.add(cap)
    body.add(g)
    controls[b.id] = g
  }

  // --- Back and Start: small glossy black ovals with their arrows.
  for (const [id, at, dir] of [
    ['back', L.back, -1],
    ['start', L.start, 1],
  ] as const) {
    const s = seat(plain, at.x, at.z)
    const domeH = 0.9
    const g = group(id, new THREE.Vector3(at.x, s.y + 0.7 + domeH, at.z))
    alignTo(g, s.n)
    const side = glossy(GLOSS_BLACK)
    const tex = drawn(mats, (ctx, n) => {
      ctx.fillStyle = css(GLOSS_BLACK)
      ctx.fillRect(0, 0, n, n)
      ctx.fillStyle = '#7d8187'
      ctx.beginPath()
      const c = n / 2
      ctx.moveTo(c + dir * n * 0.2, c)
      ctx.lineTo(c - dir * n * 0.12, c - n * 0.17)
      ctx.lineTo(c - dir * n * 0.12, c + n * 0.17)
      ctx.closePath()
      ctx.fill()
    })
    const topMat = glossy(tex ? 0xffffff : GLOSS_BLACK, { map: tex ?? undefined })
    const r = at.d / 2
    const wall = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 2.4, 32, 1, true), side)
    wall.position.y = -domeH - 1.2
    const cap = new THREE.Mesh(dome(r, domeH), topMat)
    cap.position.y = -domeH
    for (const m of [wall, cap]) {
      m.scale.x = at.w / at.d
      g.add(m)
    }
    body.add(g)
    controls[id] = g
  }

  // --- the Guide button (not an input the game sees) and its ring of four lights.
  let guide: THREE.Object3D
  let setPlayerLight: (on: boolean) => void
  {
    const at = L.guide
    const floor = topY(at.x, at.z) - 1.4
    const holder = new THREE.Group()
    holder.position.set(at.x, floor, at.z)
    body.add(holder)
    // The ring: four quadrants, dark until the controller reports; then the first (player 1, upper
    // left) lights green, as when a pad connects.
    const ringLight = new THREE.MeshStandardMaterial({ color: 0x2a2c30, roughness: 0.3, metalness: 0.5, emissive: 0x5cff6e, emissiveIntensity: 0 })
    const ringOff = new THREE.MeshStandardMaterial({ color: 0x2a2c30, roughness: 0.3, metalness: 0.5 })
    setPlayerLight = (on) => {
      ringLight.color.setHex(on ? 0x2c6b33 : 0x2a2c30)
      ringLight.metalness = on ? 0 : 0.5
      ringLight.roughness = on ? 0.35 : 0.3
      ringLight.emissiveIntensity = on ? 0.55 : 0
    }
    for (let q = 0; q < 4; q++) {
      const seg = new THREE.Mesh(new THREE.RingGeometry(at.d / 2 + 0.3, at.ring / 2, 24, 1, (90 + q * 90 + 4) * D, 82 * D), q === 0 ? ringLight : ringOff)
      seg.rotation.x = -Math.PI / 2
      seg.position.y = 0.3
      holder.add(seg)
    }
    const bezel = new THREE.Mesh(new THREE.TorusGeometry(at.d / 2 + 0.15, 0.45, 8, 48), new THREE.MeshStandardMaterial({ color: 0xc4c9cf, roughness: 0.25, metalness: 1 }))
    bezel.rotation.x = Math.PI / 2
    bezel.position.y = 0.45
    holder.add(bezel)
    const g = new THREE.Group()
    g.name = 'guide'
    g.position.y = 0.3
    // The silver dome with the green X of the Xbox logo.
    const logo = drawn(mats, (ctx, n) => {
      const c = n / 2
      const grad = ctx.createRadialGradient(c * 0.8, c * 0.75, n * 0.04, c, c, n * 0.52)
      grad.addColorStop(0, '#eef1f4')
      grad.addColorStop(0.6, '#b9bec5')
      grad.addColorStop(1, '#7d838b')
      ctx.fillStyle = grad
      ctx.fillRect(0, 0, n, n)
      ctx.strokeStyle = '#5fb52a'
      ctx.lineWidth = n * 0.12
      ctx.lineCap = 'round'
      const k = n * 0.27
      ctx.beginPath()
      ctx.moveTo(c - k, c - k)
      ctx.quadraticCurveTo(c - k * 0.15, c + k * 0.05, c + k, c + k)
      ctx.moveTo(c + k, c - k)
      ctx.quadraticCurveTo(c + k * 0.15, c + k * 0.05, c - k, c + k)
      ctx.stroke()
    })
    const cap = new THREE.Mesh(
      dome(at.d / 2, 2.6),
      new THREE.MeshStandardMaterial({ color: logo ? 0xffffff : 0xb9bec5, map: logo ?? undefined, roughness: 0.3, metalness: 0.75 }),
    )
    g.add(cap)
    holder.add(g)
    guide = g
  }

  // --- bumpers: flat-faced glossy black blocks set into the front face over the triggers, out to
  // the corners, just under the shell's top edge.
  const out = 0.1
  for (const [id, side] of [
    ['lb', -1],
    ['rb', 1],
  ] as const) {
    const B = L.bumper
    const path: THREE.Vector3[] = []
    const n = 16
    for (let i = 0; i <= n; i++) {
      const x = B.x0 + ((B.x1 - B.x0) * i) / n
      // The shell's front face (at the height where its side is upright), then the bar on the top
      // edge there, a little proud of the face.
      const top = topY(x, -40)
      const y = top - 10
      let z = -70
      while (z < 0 && plain(x, y, z) > out) z += 0.2
      // Its top a little under the shell's top edge, which rounds over it.
      path.push(new THREE.Vector3(side * x, top - 4 - B.h / 2, z + B.depth / 2 - 1))
    }
    if (side < 0) path.reverse()
    const geo = sweep(path, roundedRect(B.depth, B.h, 1.4))
    const mid = path[Math.floor(path.length / 2)]
    // The anchor: the middle of its front face (its top is under the shell's rounded edge).
    const anchor = new THREE.Vector3(mid.x, mid.y, mid.z - B.depth / 2)
    geo.translate(-anchor.x, -anchor.y, -anchor.z)
    const g = group(id, anchor)
    g.add(new THREE.Mesh(geo, glossy(GLOSS_BLACK)))
    body.add(g)
    controls[id] = g
  }

  // --- the charge port in the middle of the front face, between the bumpers.
  {
    // On the upright middle of the front face, square to it.
    const y = 33
    let z = -70
    while (z < 0 && plain(0, y, z) > out) z += 0.1
    const n = normalAt(plain, 0, y, z)
    const holder = new THREE.Group()
    holder.position.set(0, y, z)
    holder.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), n)
    const port = new THREE.Mesh(new THREE.BoxGeometry(17, 5, 1.4), rubber(0x55585d, 0.5))
    port.position.z = -0.25
    holder.add(port)
    const slot = new THREE.Mesh(new THREE.BoxGeometry(13.5, 2.2, 1.4), rubber(0x0c0d0f, 0.7))
    slot.position.z = -0.4
    holder.add(slot)
    body.add(holder)
  }

  // --- triggers: rounded teeth hanging from just under the bumpers, hinged at the top.
  const triggers = {} as PadParts['triggers']
  const toothGeo = triggerGeometry(0.3)
  const toothHits = triggerGeometry(1.2)
  for (const [id, side] of [
    ['lt', -1],
    ['rt', 1],
  ] as const) {
    const T = L.trigger
    const pivot = new THREE.Vector3(side * T.x, T.hingeY, T.hingeZ)
    // The anchor: the front of the pad, about half way down.
    const anchor = new THREE.Vector3(side * T.x, T.hingeY - T.reach * 0.5, T.hingeZ - 10)
    const [geo, hits] = [toothGeo.clone(), toothHits.clone()]
    for (const x of [geo, hits]) x.translate(pivot.x - anchor.x, pivot.y - anchor.y, pivot.z - anchor.z)
    const g = group(id, anchor)
    const tooth = new THREE.Mesh(geo, glossy(GLOSS_BLACK, { roughness: 0.32 }))
    coarseHits(tooth, hits)
    g.add(tooth)
    body.add(g)
    controls[id] = g
    triggers[id] = { pivot }
  }

  return { body, controls, sticks, triggers, guide, setPlayerLight }
}
