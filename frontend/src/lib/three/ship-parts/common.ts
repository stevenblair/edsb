// What the ships the app can show (three/ship.ts) are built from: shape helpers (lofted sections,
// mirroring, curves), the glow materials, the parts a ship model hands to three/ship.ts, and the
// pieces every ship has the same way (bay-door hardpoints shaped to the hull, beams, and the
// one-shot effects). The hulls themselves are in ./hull.ts (the Mandalay) and ./sidewinder.ts.
// Built in METRES, nose towards -Z, +X to the pilot's right, +Y up.
import * as THREE from 'three'

export type P2 = [number, number]
export type Station = { at: number; pts: P2[] }

// ------------------------------------------------------------------ geometry helpers

/** Rounded cross-section, counter-clockwise seen from +Z. `p` below 1 squares the corners. */
export function sect(w: number, top: number, bot: number, cx = 0, cy = 0, n = 20, p = 0.5): P2[] {
  const pts: P2[] = []
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2
    const c = Math.cos(a)
    const s = Math.sin(a)
    pts.push([cx + (w / 2) * Math.sign(c) * Math.abs(c) ** p, cy + (s >= 0 ? top : bot) * Math.sign(s) * Math.abs(s) ** p])
  }
  return pts
}

/**
 * Skin over cross-sections placed along Z (increasing), with end caps. `flat` gives every face its
 * own vertices (crisp plates); otherwise the skin is smooth. `shade` darkens faces by position.
 */
export function loft(sections: Station[], flat = false, shade?: (x: number, y: number, z: number) => number): THREE.BufferGeometry {
  const n = sections[0].pts.length
  const pos: number[] = []
  for (const s of sections) for (const [x, y] of s.pts) pos.push(x, y, s.at)
  const idx: number[] = []
  for (let i = 0; i < sections.length - 1; i++)
    for (let j = 0; j < n; j++) {
      const a = i * n + j
      const b = i * n + ((j + 1) % n)
      const c = (i + 1) * n + ((j + 1) % n)
      const d = (i + 1) * n + j
      idx.push(a, b, c, a, c, d)
    }
  // Caps get their own vertices so they stay flat.
  const cap = (s: Station, facingPlus: boolean) => {
    const base = pos.length / 3
    let mx = 0
    let my = 0
    for (const [x, y] of s.pts) {
      pos.push(x, y, s.at)
      mx += x / n
      my += y / n
    }
    pos.push(mx, my, s.at)
    const centre = base + n
    for (let j = 0; j < n; j++) {
      const a = base + j
      const b = base + ((j + 1) % n)
      if (facingPlus) idx.push(centre, a, b)
      else idx.push(centre, b, a)
    }
  }
  cap(sections[0], false)
  cap(sections[sections.length - 1], true)
  let geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setIndex(idx)
  if (flat) geo = geo.toNonIndexed()
  geo.computeVertexNormals()
  if (shade) {
    const p = geo.getAttribute('position')
    const col = new Float32Array(p.count * 3)
    // Non-indexed: three vertices per face, coloured together from the face centre.
    for (let i = 0; i < p.count; i += 3) {
      const v = shade((p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3, (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3, (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3)
      for (let k = 0; k < 9; k++) col[i * 3 + k] = v
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3))
  }
  return geo
}

/** Mirror image across the YZ plane, with the triangles turned so the outside stays outside. */
export function mirrorX(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = geo.clone()
  g.scale(-1, 1, 1)
  const idx = g.getIndex()
  if (idx) {
    const a = idx.array
    for (let i = 0; i < a.length; i += 3) {
      const t = a[i + 1]
      a[i + 1] = a[i + 2]
      a[i + 2] = t
    }
    idx.needsUpdate = true
  } else {
    for (const name of ['position', 'color', 'uv']) {
      const at = g.getAttribute(name) as THREE.BufferAttribute | undefined
      if (!at) continue
      const a = at.array
      const s = at.itemSize
      for (let i = 0; i < at.count; i += 3)
        for (let k = 0; k < s; k++) {
          const t = a[(i + 1) * s + k]
          a[(i + 1) * s + k] = a[(i + 2) * s + k]
          a[(i + 2) * s + k] = t
        }
      at.needsUpdate = true
    }
  }
  g.computeVertexNormals()
  return g
}

/** Piecewise-linear curve through (x, value) points, clamped at the ends. */
export function curve(points: P2[]): (x: number) => number {
  return (x) => {
    if (x <= points[0][0]) return points[0][1]
    for (let i = 1; i < points.length; i++) {
      const [x1, v1] = points[i]
      if (x <= x1) {
        const [x0, v0] = points[i - 1]
        return v0 + ((v1 - v0) * (x - x0)) / (x1 - x0)
      }
    }
    return points[points.length - 1][1]
  }
}

/** Texture coordinates from straight above, for a surface map that is a plan view `w` x `d` metres centred on the origin. */
export function planUVFor(geo: THREE.BufferGeometry, w: number, d: number): THREE.BufferGeometry {
  const p = geo.getAttribute('position')
  const uv = new Float32Array(p.count * 2)
  for (let i = 0; i < p.count; i++) {
    uv[i * 2] = (p.getX(i) + w / 2) / w
    uv[i * 2 + 1] = (p.getZ(i) + d / 2) / d
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  return geo
}

export const hasCanvas = (): boolean => typeof document !== 'undefined' && typeof document.createElement === 'function' && !!globalThis.HTMLCanvasElement

// ------------------------------------------------------------------ effects

/** Additive glow: engine light, beams, thruster puffs. `fade` uses the geometry's vertex colours. */
export function glow(color: number, opacity = 1, fade = false): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    color,
    vertexColors: fade,
    transparent: true,
    opacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
    side: THREE.DoubleSide,
  })
}

/**
 * A ball of light with a soft edge: brightest where the surface faces the viewer, fading to
 * nothing at the rim. Set its strength with `setGlow`.
 */
export function softGlow(color: number, power = 2.2): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color) }, uOpacity: { value: 0 }, uPower: { value: power } },
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
    vertexShader: /* glsl */ `
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vView = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uOpacity; uniform float uPower;
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        float k = pow(max(dot(normalize(vNormal), normalize(vView)), 0.0), uPower);
        gl_FragColor = vec4(uColor * k * uOpacity, 1.0);
        #include <colorspace_fragment>
      }`,
  })
}

/** Strength of a `softGlow` ball (0 = dark). */
export function setGlow(mesh: THREE.Mesh, strength: number): void {
  ;(mesh.material as THREE.ShaderMaterial).uniforms.uOpacity.value = strength
}

/**
 * Vertex colours for a cone built along Y: white at one end fading to black at the other. With
 * additive blending black adds nothing, so the cone fades out instead of ending in a hard edge.
 */
export function fadeAlongY(g: THREE.BufferGeometry, brightAtTop: boolean): void {
  const pos = g.getAttribute('position')
  const col = new Float32Array(pos.count * 3)
  for (let i = 0; i < pos.count; i++) {
    const t = pos.getY(i) + 0.5 // 0 at the base, 1 at the tip
    const v = brightAtTop ? t : 1 - t
    col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = v * v
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3))
}

/** Unit cone: base (radius 1) at the origin, tip one unit along +Z, fading towards the tip. */
export function plumeGeo(): THREE.BufferGeometry {
  const g = new THREE.ConeGeometry(1, 1, 24, 8, true)
  fadeAlongY(g, false)
  g.translate(0, 0.5, 0)
  g.rotateX(Math.PI / 2)
  return g
}

/** Unit light cone: tip at the origin, opening to radius 1 one unit along -Z, fading as it spreads. */
export function beamConeGeo(): THREE.BufferGeometry {
  const g = new THREE.ConeGeometry(1, 1, 24, 6, true)
  fadeAlongY(g, true)
  g.translate(0, -0.5, 0)
  g.rotateX(Math.PI / 2)
  return g
}

export interface Plume {
  mesh: THREE.Mesh
  radius: number
  /** Length at idle, added per unit of drive, and added at full boost (metres). */
  idle: number
  gain: number
  boost: number
  /** The lit disc inside the nozzle, and its colour at full light (it goes dark in supercruise). */
  throat: THREE.Mesh
  color: THREE.Color
}

export interface Puff {
  mesh: THREE.Mesh
  /** Which command lights it, and for which sign of that command. */
  on: 'lateral' | 'vertical' | 'ahead'
  sign: 1 | -1
  length: number
}

/**
 * A gun under its bay doors. The gun travels straight up (or down, on the underside) between its
 * stowed and deployed heights; over it, two door leaves shaped to the skin cover a dark well.
 */
export interface Gun {
  obj: THREE.Object3D
  /** Stowed and deployed height of the gun on its mount (metres along +Y). */
  stowed: number
  out: number
  /** The door leaves: each turns about its hinge's local Z axis by `open` radians to stand open. */
  doors: { hinge: THREE.Object3D; open: number }[]
}

/**
 * A landing leg in its bay. Lowering, the doors open, the leg swings down out of its well about its
 * hinge (pivot.rotation.x from `stowed` to 0, leaning out to `splay` about Z as it comes down), and
 * then its lower strut slides out (slide.position.y from `inY` to `outY`). The foot stays level all
 * the while. Raising runs the other way; three/ship.ts sequences it.
 */
export interface GearLeg {
  pivot: THREE.Object3D
  stowed: number
  splay: number
  slide: THREE.Object3D
  inY: number
  outY: number
  /** Kept level: turned back by however the leg is turned. */
  foot: THREE.Object3D
  doors: { hinge: THREE.Object3D; open: number }[]
}

/**
 * A frame shift drive heat vent: a cylinder in a socket in the wing root. Stowed, only its cap
 * shows, flush with the wing; it rises out of the socket and glows while the drive charges.
 */
export interface FsdVent {
  obj: THREE.Object3D
  /** Height of the cap when stowed and when raised (metres along +Y). */
  stowed: number
  out: number
  /** Soft light around the raised vent. */
  halo: THREE.Mesh
}

export interface ShipParts {
  /** Everything, in metres. */
  root: THREE.Group
  /** Wing span (metres): the ship is drawn at SHIP_SPAN_UNITS across, its effects sized to match. */
  span: number
  /** Drawn at this share of SHIP_SPAN_UNITS across (default 1): a smaller ship looks smaller. */
  displayScale?: number
  /** Solid meshes (they cast and receive shadows; effects do not). */
  solids: THREE.Mesh[]
  /** Bounds of the fixed hull (no gear, guns or effects), in metres. */
  bounds: THREE.Box3
  gear: GearLeg[]
  smallGuns: Gun[]
  mediumGuns: Gun[]
  scoopHinge: THREE.Object3D
  /** The scoop hatch's turn about X when fully open, radians (default +52°: its aft edge drops). */
  scoopOpen?: number
  scoopGlow: THREE.Mesh
  /**
   * Wing engine nozzles, right then left: each swivels on its ball joint behind the fixed nacelle
   * (about X for pitch and roll, about Y for yaw) to steer the ship. Lateral and vertical thrust
   * leave them alone.
   */
  wingEngines: THREE.Object3D[]
  plumes: Plume[]
  /**
   * The glowing panels of the two wing thrusters share this material; three/ship.ts brightens it
   * (and their halos) while the frame shift drive charges and while it is overcharged.
   */
  wingThrusterGlow: THREE.MeshBasicMaterial
  /** Their colour in ordinary flight (they brighten towards WING_THRUSTER_HOT). */
  wingThrusterColor: number
  wingThrusterHalos: THREE.Mesh[]
  puffs: Puff[]
  primaryBeams: THREE.Mesh[]
  secondaryBeams: THREE.Mesh[]
  headlights: THREE.Mesh[]
  shield: THREE.Mesh
  /** Frame shift drive: the vents on the wing roots, and the material of their glowing bands. */
  fsdVents: FsdVent[]
  ventGlow: THREE.MeshStandardMaterial
  /** A ball of light (entering and leaving supercruise and hyperspace). Unit radius. */
  flash: THREE.Mesh
  /** Lines of light streaming past in supercruise and witchspace: STREAK_COUNT segments. */
  streaks: THREE.LineSegments
  heatsink: THREE.Mesh
  chaff: THREE.Points
}

/** The wing thrusters' panel colour, and the strength of their halo, in ordinary flight. */
export const WING_THRUSTER_COLOR = 0xf09a2a
export const WING_THRUSTER_HALO = 0.3

export const CHAFF_COUNT = 40
export const STREAK_COUNT = 90

// ------------------------------------------------------------------ hardpoints

/**
 * The hull's skin as seen from above (or below), for shaping parts to it: `skinAt` gives its
 * height at a plan position, `skinPlate` a thin plate lying on it. From the hull's meshes, in
 * their world positions (update the root's matrices first).
 */
export function skinTools(meshes: readonly THREE.Mesh[]) {
  const skinTris: number[][] = []
  const skinCells = new Map<string, number[]>()
  const cell = (x: number, z: number) => `${Math.floor(x / 2)},${Math.floor(z / 2)}`
  for (const m of meshes) {
    const p = m.geometry.getAttribute('position')
    const ix = m.geometry.getIndex()
    const at = (k: number) => new THREE.Vector3().fromBufferAttribute(p, ix ? ix.getX(k) : k).applyMatrix4(m.matrixWorld)
    for (let k = 0; k < (ix ? ix.count : p.count); k += 3) {
      const [a, b, c] = [at(k), at(k + 1), at(k + 2)]
      const t = skinTris.push([a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z]) - 1
      for (let gx = Math.floor(Math.min(a.x, b.x, c.x) / 2); gx <= Math.floor(Math.max(a.x, b.x, c.x) / 2); gx++)
        for (let gz = Math.floor(Math.min(a.z, b.z, c.z) / 2); gz <= Math.floor(Math.max(a.z, b.z, c.z) / 2); gz++) {
          const key = `${gx},${gz}`
          const list = skinCells.get(key)
          if (list) list.push(t)
          else skinCells.set(key, [t])
        }
    }
  }
  /** Height of the hull's skin at (x, z), seen from above (or from below, for the underside). */
  const skinAt = (x: number, z: number, down: boolean): number => {
    let best = down ? Infinity : -Infinity
    for (const t of skinCells.get(cell(x, z)) ?? []) {
      const [ax, ay, az, bx, by, bz, cx, cy, cz] = skinTris[t]
      const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz)
      if (Math.abs(d) < 1e-9) continue // edge-on from above: an end cap
      const l1 = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d
      const l2 = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d
      if (l1 < -1e-7 || l2 < -1e-7 || l1 + l2 > 1 + 1e-7) continue
      const y = l1 * ay + l2 * by + (1 - l1 - l2) * cy
      best = down ? Math.min(best, y) : Math.max(best, y)
    }
    return Number.isFinite(best) ? best : 0
  }
  /**
   * A thin plate lying on the skin over a rectangle of the plan view, `lo` to `hi` metres off it
   * (outwards); with no `hi`, just a sheet `lo` off it. Sampled every 0.2 m across and 0.4 m along,
   * which is fine enough that the skin's folds stay under it at these offsets.
   */
  const skinPlate = (x0: number, x1: number, z0: number, z1: number, lo: number, hi: number | null, down: boolean): THREE.BufferGeometry => {
    const nu = Math.max(2, Math.ceil((x1 - x0) / 0.2))
    const nv = Math.max(2, Math.ceil((z1 - z0) / 0.4))
    const out = down ? -1 : 1
    const skin: number[][] = []
    for (let i = 0; i <= nu; i++) {
      skin.push([])
      for (let j = 0; j <= nv; j++) skin[i].push(skinAt(x0 + ((x1 - x0) * i) / nu, z0 + ((z1 - z0) * j) / nv, down))
    }
    const pos: number[] = []
    const idx: number[] = []
    const vert = (i: number, j: number, off: number) => {
      pos.push(x0 + ((x1 - x0) * i) / nu, skin[i][j] + out * off, z0 + ((z1 - z0) * j) / nv)
      return pos.length / 3 - 1
    }
    const grid = (off: number) => Array.from({ length: nu + 1 }, (_, i) => Array.from({ length: nv + 1 }, (_, j) => vert(i, j, off)))
    const quad = (a: number, b: number, c: number, d: number) => idx.push(a, b, c, a, c, d)
    const top = grid(hi ?? lo)
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) quad(top[i][j], top[i][j + 1], top[i + 1][j + 1], top[i + 1][j])
    if (hi !== null) {
      const bot = grid(lo)
      for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) quad(bot[i][j], bot[i + 1][j], bot[i + 1][j + 1], bot[i][j + 1])
      // The edges get vertices of their own, so they shade as edges, not as part of the faces.
      const edge = (i: number, j: number) => [vert(i, j, hi), vert(i, j, lo)]
      for (let i = 0; i < nu; i++) {
        const [t0, b0] = edge(i, 0)
        const [t1, b1] = edge(i + 1, 0)
        quad(t0, t1, b1, b0)
        const [u0, c0] = edge(i, nv)
        const [u1, c1] = edge(i + 1, nv)
        quad(u0, c0, c1, u1)
      }
      for (let j = 0; j < nv; j++) {
        const [t0, b0] = edge(0, j)
        const [t1, b1] = edge(0, j + 1)
        quad(t0, b0, b1, t1)
        const [u0, c0] = edge(nu, j)
        const [u1, c1] = edge(nu, j + 1)
        quad(u0, u1, c1, c0)
      }
    }
    // Wound to face outwards; on the underside "outwards" is down, so every face turns over.
    if (down) for (let k = 0; k < idx.length; k += 3) [idx[k + 1], idx[k + 2]] = [idx[k + 2], idx[k + 1]]
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setIndex(idx)
    g.computeVertexNormals()
    return g
  }
  return { skinAt, skinPlate }
}

/**
 * Makes guns under bay doors shaped to the skin (see Gun): each stows inside the hull under a pair
 * of leaves meeting along the middle and hinged along their outer edges. Deploying, the doors swing
 * out until they stand beside the gun's path, uncovering a dark well, and the gun rises out of it
 * on its post; stowing runs the other way (three/ship.ts sequences it).
 */
export function gunFactory(ctx: {
  root: THREE.Object3D
  solids: THREE.Mesh[]
  skinAt: (x: number, z: number, down: boolean) => number
  skinPlate: (x0: number, x1: number, z0: number, z1: number, lo: number, hi: number | null, down: boolean) => THREE.BufferGeometry
  darkMat: THREE.Material
  panelMat: THREE.Material
  ribMat: THREE.Material
  engineMat: THREE.Material
}) {
  const { root, solids, darkMat, panelMat, ribMat } = ctx
  const gunGeo = (len: number, w: number) => {
    const g = new THREE.BoxGeometry(w, w, len)
    g.translate(0, 0, -len * 0.3)
    return g
  }
  /** `stow`: how far inside the skin the stowed gun's barrel sits (a thin hull needs less). */
  const makeGun = (x: number, y: number, z: number, down: boolean, len: number, w: number, name: string, stow = 1.5): Gun => {
    const bay = new THREE.Group()
    bay.name = 'hardpoint-bay'
    root.add(bay)
    const obj = new THREE.Group()
    obj.name = name
    obj.position.set(x, y, z)
    const inward = down ? 1 : -1
    const barrel = new THREE.Mesh(gunGeo(len, w), darkMat)
    const mount = new THREE.Mesh(new THREE.BoxGeometry(w * 1.6, w * 0.9, len * 0.45), panelMat)
    mount.position.y = inward * w * 0.6
    // The post it rises on, reaching back into the hull from the mount.
    const postH = 0.8
    const post = new THREE.Mesh(new THREE.BoxGeometry(w * 0.7, postH, w * 0.7), ribMat)
    post.position.y = inward * (w * 1.05 + postH / 2 - 0.05)
    obj.add(barrel, mount, post)
    solids.push(barrel, mount, post)
    obj.visible = false
    bay.add(obj)

    // The opening: the gun's outline seen along its path, with a margin all round.
    const hw = 0.8 * w + 0.15
    const doors = bayDoors(ctx, bay, x - hw, x + hw, z - 0.8 * len - 0.15, z + 0.225 * len + 0.15, down, 'hardpoint')
    const [stowed, out] = down ? [y + stow, y - 0.8] : [y - stow, y + 0.8]
    obj.position.y = stowed
    return { obj, stowed, out, doors }
  }
  return makeGun
}

/** What bayDoors and the gear builder need of a ship's build. */
interface BayCtx {
  solids: THREE.Mesh[]
  skinAt: (x: number, z: number, down: boolean) => number
  skinPlate: (x0: number, x1: number, z0: number, z1: number, lo: number, hi: number | null, down: boolean) => THREE.BufferGeometry
  panelMat: THREE.Material
  engineMat: THREE.Material
}

/**
 * An opening in the skin over the plan rectangle x0..x1 by z0..z1, on top (or, `down`, on the
 * underside): a dark well, and two door leaves shaped to the skin, meeting along the middle and
 * hinged along their outer edges. Opened (each turned about its hinge's local Z by `open`), the
 * leaves stand beside the path of what comes out, straight out of the skin. Named `${kind}-well` and
 * `${kind}-door`; added to `bay`.
 */
export function bayDoors(ctx: BayCtx, bay: THREE.Object3D, x0: number, x1: number, z0: number, z1: number, down: boolean, kind: string): { hinge: THREE.Object3D; open: number }[] {
  const { solids, skinAt, skinPlate, panelMat, engineMat } = ctx
  /** How far the door leaves' inner and outer faces stand off the skin. */
  const DOOR_LO = 0.05
  const DOOR_HI = 0.09
  const x = (x0 + x1) / 2
  const well = new THREE.Mesh(skinPlate(x0, x1, z0, z1, 0.03, null, down), engineMat)
  well.name = `${kind}-well`
  bay.add(well)
  solids.push(well)
  const travel = new THREE.Vector3(0, down ? -1 : 1, 0)
  return ([
      [x0, x - 0.006, x0],
      [x + 0.006, x1, x1],
    ] as const).map(([a, b, hingeX]) => {
      const freeX = hingeX === x0 ? b : a
      const zm = (z0 + z1) / 2
      /**
       * A hinge along the leaf's outer edge, `lift` metres off the skin, with its local Z along that
       * line; and the turn that stands the leaf along the gun's path, beside it.
       */
      const hingeAt = (lift: number) => {
        const out = down ? -1 : 1
        // A straight hinge over skin that bends along its length: raised to clear it all along.
        const y0 = skinAt(hingeX, z0, down)
        const y1 = skinAt(hingeX, z1, down)
        let raise = 0
        for (let k = 1; k < 24; k++) {
          const z = z0 + ((z1 - z0) * k) / 24
          raise = Math.max(raise, out * (skinAt(hingeX, z, down) - (y0 + ((y1 - y0) * k) / 24)))
        }
        const off = out * (lift + raise)
        const front = new THREE.Vector3(hingeX, y0 + off, z0)
        const back = new THREE.Vector3(hingeX, y1 + off, z1)
        const hinge = new THREE.Group()
        hinge.name = `${kind}-door`
        hinge.position.copy(front)
        hinge.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), back.clone().sub(front).normalize())
        hinge.updateMatrix()
        const toHinge = hinge.matrix.clone().invert()
        const mid = new THREE.Vector3(freeX, skinAt(freeX, zm, down) + out * lift, zm).applyMatrix4(toHinge)
        const dir = travel.clone().applyQuaternion(hinge.quaternion.clone().invert())
        const turn = Math.atan2(dir.y, dir.x) - Math.atan2(mid.y, mid.x)
        return { hinge, toHinge, open: Math.atan2(Math.sin(turn), Math.cos(turn)) }
      }
      // Hinged on its underside, a leaf turned past upright would swing its inner face into the
      // skin beside the hinge; such a leaf is hinged on its outer face instead.
      let h = hingeAt(DOOR_LO)
      if (Math.abs(h.open) > Math.PI / 2) h = hingeAt(DOOR_HI)
      const { hinge, toHinge } = h
      const leafGeo = skinPlate(a, b, z0, z1, DOOR_LO, DOOR_HI, down).applyMatrix4(toHinge)
      // A leaf shaped to a twisting stretch of skin is twisted too, so standing it upright can
      // leave one end leaning over the opening: turn it on until all of it is clear.
      const pts = leafGeo.getAttribute('position')
      const clear = (angle: number) => {
        const turn = new THREE.Matrix4().makeRotationZ(angle).premultiply(hinge.matrix)
        const v = new THREE.Vector3()
        for (let i = 0; i < pts.count; i++) {
          v.fromBufferAttribute(pts, i).applyMatrix4(turn)
          if (hingeX === x0 ? v.x > x0 + 0.06 : v.x < x1 - 0.06) return false
        }
        return true
      }
      let open = h.open
      for (let extra = 0; extra <= 40 && !clear(open); extra += 2) open = h.open + Math.sign(h.open) * extra * (Math.PI / 180)
      const leaf = new THREE.Mesh(leafGeo, panelMat)
      hinge.add(leaf)
      solids.push(leaf)
      bay.add(hinge)
      hinge.userData.open = open
      return { hinge, open }
    })
}

/**
 * Makes landing legs that fold into the hull (see GearLeg). Each leg hangs from a hinge a little
 * inside the underside: an upper strut, a lower strut that slides out of it, and a foot. Stowed, the
 * leg is swung up to lie along the underside (forward or aft, at whatever angle keeps all of it
 * inside the skin), its lower strut slid in, under two bay doors. `footY` is how low the feet stand.
 */
export function gearFactory(ctx: BayCtx & { root: THREE.Object3D; darkMat: THREE.Material; ribMat: THREE.Material; footY: number }) {
  const { root, solids, skinAt, darkMat, ribMat, footY } = ctx
  return (
    x: number,
    z: number,
    o: {
      /** Which way it folds: forward (-Z) or aft. */
      fold: 'fwd' | 'aft'
      /** Outward lean when down (radians; the sign of `x` says which way is out). */
      splay?: number
      /** Strut radius, and the foot: across, thick, along. */
      r: number
      foot: [number, number, number]
      /** How far inside the skin the hinge is. */
      inset?: number
    },
  ): GearLeg => {
    // Deep enough that the hinge block (turning with the leg) stays inside the skin.
    const inset = Math.max(o.inset ?? 0.6, o.r * 2.3 + 0.1)
    const splay = (o.splay ?? 0) * (x === 0 ? 0 : Math.sign(x))
    const [fw, fh, fl] = o.foot
    // Under a V-shaped keel the skin rises either side: hang the hinge from the highest skin under
    // its block, so the block's corners are inside too.
    const kw = o.r * 1.5
    const skinTop = Math.max(...[-kw, 0, kw].flatMap((dx) => [-kw, 0, kw].map((dz) => skinAt(x + dx, z + dz, true))))
    const hingeY = skinTop + inset
    // Long enough to put the foot's sole on footY, leaning out by `splay`.
    const len = (hingeY - (footY + fh)) / Math.cos(splay)
    const upperLen = 0.55 * len
    const lowerLen = 0.5 * len

    const bay = new THREE.Group()
    bay.name = 'gear-bay'
    root.add(bay)
    const pivot = new THREE.Group()
    pivot.name = 'gear'
    pivot.position.set(x, hingeY, z)
    const knuckle = new THREE.Mesh(new THREE.BoxGeometry(o.r * 3, o.r * 2.4, o.r * 3), darkMat)
    const upperGeo = new THREE.CylinderGeometry(o.r, o.r, upperLen, 14)
    upperGeo.translate(0, -upperLen / 2, 0)
    const upper = new THREE.Mesh(upperGeo, ribMat)
    const slide = new THREE.Group()
    const lowerGeo = new THREE.CylinderGeometry(o.r * 0.72, o.r * 0.72, lowerLen, 14)
    lowerGeo.translate(0, -lowerLen / 2, 0)
    const lower = new THREE.Mesh(lowerGeo, ribMat)
    const foot = new THREE.Group()
    foot.name = 'gear-foot'
    foot.position.y = -lowerLen
    const pad = new THREE.Mesh(new THREE.BoxGeometry(fw, fh, fl), darkMat)
    pad.position.y = -fh / 2
    // The ankle: a short block the pad pivots on.
    const ankle = new THREE.Mesh(new THREE.BoxGeometry(o.r * 2.2, o.r * 1.6, o.r * 2.2), darkMat)
    foot.add(pad, ankle)
    slide.add(lower, foot)
    pivot.add(knuckle, upper, slide)
    solids.push(knuckle, upper, lower, pad, ankle)
    const inY = -0.1
    const outY = -(len - lowerLen)
    slide.position.y = inY
    root.add(pivot)

    // Folded, the leg (lower strut slid in) and its level foot reach `folded` along the fold, from
    // the hinge. Find the turn that keeps every part of it at least `clear` inside the skin.
    const sign = o.fold === 'fwd' ? 1 : -1
    const folded = Math.max(upperLen, -inY + lowerLen)
    const clear = 0.12
    const along = (angle: number, d: number) => new THREE.Vector3(x, hingeY - d * Math.cos(angle), z - sign * d * Math.sin(angle))
    const inside = (p: THREE.Vector3, extra = 0) => p.y - skinAt(p.x, p.z, true) >= clear + extra
    const fits = (angle: number) => {
      // Along the folded leg its struts' underside, a radius below their axis, must be inside too.
      for (let k = 1; k <= 16; k++) {
        const p = along(angle, (folded * k) / 16)
        for (const dx of [-o.r, 0, o.r]) if (!inside(new THREE.Vector3(p.x + dx, p.y, p.z), o.r)) return false
      }
      const tip = along(angle, folded)
      // The pad hangs level below the tip: all four corners of its sole must be inside too.
      for (const dz of [-fl / 2, fl / 2]) for (const dx of [-fw / 2, fw / 2]) if (!inside(new THREE.Vector3(tip.x + dx, tip.y - fh, tip.z + dz))) return false
      return true
    }
    let stowAngle = (125 * Math.PI) / 180
    for (let deg = 70; deg <= 125; deg++) {
      if (fits((deg * Math.PI) / 180)) {
        stowAngle = (deg * Math.PI) / 180
        break
      }
    }
    const stowed = sign * stowAngle
    pivot.rotation.x = stowed
    foot.rotation.x = -stowed
    pivot.visible = false

    // The opening: what the folded leg covers in the plan view, with a margin.
    const tip = along(stowAngle, folded)
    const hw = Math.max(fw / 2, o.r * 1.5) + 0.15
    const zs = [z, tip.z - fl / 2, tip.z + fl / 2]
    const doors = bayDoors(ctx, bay, x - hw, x + hw, Math.min(...zs) - 0.3, Math.max(...zs) + 0.3, true, 'gear')
    return { pivot, stowed, splay, slide, inY, outY, foot, doors }
  }
}

/** A beam of light out of each gun's muzzle, along -Z (hidden until fired). */
export function gunBeams(root: THREE.Object3D, guns: Gun[], color: number, r: number, name: string, len = 90): THREE.Mesh[] {
  const beamGeo = (r: number, len: number) => {
    const g = new THREE.CylinderGeometry(r, r, len, 8, 1, true)
    g.rotateX(Math.PI / 2)
    g.translate(0, 0, -len / 2)
    return g
  }
  return guns.map((g) => {
    const m = new THREE.Mesh(beamGeo(r, len), glow(color, 0.9))
    m.name = name
    m.position.set(g.obj.position.x, g.out, g.obj.position.z - 2)
    m.visible = false
    root.add(m)
    return m
  })
}

// ------------------------------------------------------------------ one-shot effects

/** The flash, the streaks, the heat sink (of radius `heatsinkR`) and the chaff, hidden, added to `root`. */
export function oneShotEffects(root: THREE.Object3D, heatsinkR: number) {
  const flash = new THREE.Mesh(new THREE.SphereGeometry(1, 36, 24), softGlow(0xe2f2ff))
  flash.name = 'flash'
  flash.visible = false
  root.add(flash)

  const streakGeo = new THREE.BufferGeometry()
  streakGeo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(STREAK_COUNT * 6), 3))
  streakGeo.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(STREAK_COUNT * 6), 3))
  const streaks = new THREE.LineSegments(
    streakGeo,
    new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
  )
  streaks.name = 'streaks'
  streaks.frustumCulled = false
  streaks.visible = false
  root.add(streaks)

  const heatsink = new THREE.Mesh(new THREE.CylinderGeometry(heatsinkR, heatsinkR, 0.5 * (heatsinkR / 0.95), 16), glow(0xffc27a, 0))
  heatsink.visible = false
  root.add(heatsink)

  const chaffGeo = new THREE.BufferGeometry()
  chaffGeo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(CHAFF_COUNT * 3), 3))
  const chaff = new THREE.Points(
    chaffGeo,
    new THREE.PointsMaterial({
      color: 0xfff2c8,
      size: 0.09,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    }),
  )
  chaff.frustumCulled = false
  chaff.visible = false
  root.add(chaff)

  return { flash, streaks, heatsink, chaff }
}
