// Materials, a geometry cache and the small procedural parts of the Orion 2 / F-15EX model.
// Everything here is built in MILLIMETRES (the model root scales by 0.01). Each part is built
// standing on its mounting surface at the local origin and pointing along +Y; callers orient it.
// Every mesh gets its own material instance (the viewer tints per control).
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

export type MatKind =
  | 'panel' // black anodised top plates
  | 'body' // black anodised housing
  | 'cast' // black grip castings
  | 'alu' // light grey aluminium lever arms, slider/dial levers
  | 'greyKnob' // light grey plastic knobs
  | 'whiteKnob' // the big white knob
  | 'black' // black plastic hats, finger lifts
  | 'rubber'
  | 'chrome'
  | 'steel'
  | 'screw' // screw heads: dark steel, so they do not catch the eye
  | 'brass'
  | 'cream' // toggle bezel rings
  | 'red'
  | 'capGrey' // A/G A/A caps
  | 'clear' // suction cups
  | 'cavity'

const DEFS: Record<MatKind, THREE.MeshStandardMaterialParameters> = {
  panel: { color: 0x1c1d20, metalness: 0.35, roughness: 0.62 },
  body: { color: 0x161719, metalness: 0.25, roughness: 0.6 },
  cast: { color: 0x1d1e21, metalness: 0.4, roughness: 0.5 },
  alu: { color: 0xa4a7ab, metalness: 0.55, roughness: 0.42 },
  greyKnob: { color: 0x9a9da1, metalness: 0.05, roughness: 0.6 },
  whiteKnob: { color: 0xc9c9c6, metalness: 0.02, roughness: 0.65 },
  black: { color: 0x0a0b0c, metalness: 0.2, roughness: 0.55 },
  rubber: { color: 0x0b0b0c, metalness: 0, roughness: 0.95 },
  chrome: { color: 0xe4e7ec, metalness: 0.55, roughness: 0.22 },
  steel: { color: 0xa9aeb5, metalness: 0.5, roughness: 0.38 },
  screw: { color: 0x3c3f44, metalness: 0.45, roughness: 0.5 },
  brass: { color: 0xc2a568, metalness: 0.55, roughness: 0.38 },
  cream: { color: 0xd9d4c4, metalness: 0.05, roughness: 0.5 },
  red: { color: 0xb3261c, metalness: 0.05, roughness: 0.45 },
  capGrey: { color: 0x3a3c40, metalness: 0.1, roughness: 0.5 },
  clear: { color: 0xd8e2e8, metalness: 0, roughness: 0.2, transparent: true, opacity: 0.35 },
  cavity: { color: 0x0a0a0b, metalness: 0.1, roughness: 0.9 },
}

export function mat(kind: MatKind, extra?: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ ...DEFS[kind], ...extra })
}

export const hasCanvas = (): boolean =>
  typeof document !== 'undefined' && typeof document.createElement === 'function' && !!globalThis.HTMLCanvasElement

/**
 * Fine cast / powder-coat grain: a speckled height field turned into a normal map plus a matching
 * roughness map (canvas-generated; null where no canvas exists, e.g. unit tests).
 */
function makeCastMaps(): { normal: THREE.CanvasTexture; rough: THREE.CanvasTexture } | null {
  if (!hasCanvas()) return null
  const N = 256
  const h = new Float32Array(N * N)
  let s = 987654321
  const rnd = () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
  for (let i = 0; i < N * N; i++) h[i] = rnd()
  // one light box blur pass so the grain reads as cast texture, not pixel noise
  const b = new Float32Array(N * N)
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      let t = 0
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) t += h[((y + dy + N) % N) * N + ((x + dx + N) % N)]
      b[y * N + x] = t / 9 + (h[y * N + x] - 0.5) * 0.35
    }
  const nc = document.createElement('canvas')
  const rc = document.createElement('canvas')
  nc.width = nc.height = rc.width = rc.height = N
  const nx = nc.getContext('2d')
  const rx = rc.getContext('2d')
  if (!nx || !rx) return null
  const ni = nx.createImageData(N, N)
  const ri = rx.createImageData(N, N)
  const k = 2.2
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const i = y * N + x
      const gx = (b[y * N + ((x + 1) % N)] - b[y * N + ((x - 1 + N) % N)]) * k
      const gy = (b[((y + 1) % N) * N + x] - b[((y - 1 + N) % N) * N + x]) * k
      const l = Math.hypot(gx, gy, 1)
      ni.data[i * 4] = ((-gx / l) * 0.5 + 0.5) * 255
      ni.data[i * 4 + 1] = ((-gy / l) * 0.5 + 0.5) * 255
      ni.data[i * 4 + 2] = ((1 / l) * 0.5 + 0.5) * 255
      ni.data[i * 4 + 3] = 255
      // satin: mostly ~0.5, the bright speckles a little glossier (sparkle)
      const r = 0.58 - (h[i] > 0.93 ? 0.25 : 0) + (b[i] - 0.5) * 0.18
      const v = Math.max(0, Math.min(255, r * 255))
      ri.data[i * 4] = ri.data[i * 4 + 1] = ri.data[i * 4 + 2] = v
      ri.data[i * 4 + 3] = 255
    }
  nx.putImageData(ni, 0, 0)
  rx.putImageData(ri, 0, 0)
  const normal = new THREE.CanvasTexture(nc)
  const rough = new THREE.CanvasTexture(rc)
  for (const t of [normal, rough]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.anisotropy = 4
  }
  return { normal, rough }
}

/** Geometry cache for one build (geometry may be shared, materials never are). */
export class Kit {
  private cache = new Map<string, THREE.BufferGeometry>()
  private cast: ReturnType<typeof makeCastMaps> | undefined

  /** Black casting material (fresh instance) with the shared grain maps when available. */
  castMat(extra?: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial {
    if (this.cast === undefined) this.cast = makeCastMaps()
    const m = mat('cast', extra)
    if (this.cast) {
      m.normalMap = this.cast.normal
      m.normalScale = new THREE.Vector2(0.3, 0.3)
      m.roughnessMap = this.cast.rough
      m.roughness = 1
    }
    return m
  }

  geo<T extends THREE.BufferGeometry>(key: string, make: () => T): T {
    let g = this.cache.get(key)
    if (!g) {
      g = make()
      this.cache.set(key, g)
    }
    return g as T
  }

  mesh(geo: THREE.BufferGeometry, kind: MatKind | THREE.Material, parent?: THREE.Object3D): THREE.Mesh {
    const m = new THREE.Mesh(geo, typeof kind === 'string' ? mat(kind) : kind)
    m.castShadow = true
    m.receiveShadow = true
    if (parent) parent.add(m)
    return m
  }

  cyl(r: number, h: number, seg = 24, rTop = r): THREE.CylinderGeometry {
    return this.geo(`cyl:${r}:${h}:${seg}:${rTop}`, () => {
      const g = new THREE.CylinderGeometry(rTop, r, h, seg)
      g.translate(0, h / 2, 0)
      return g
    })
  }

  rbox(w: number, h: number, d: number, r: number, seg = 2): RoundedBoxGeometry {
    return this.geo(`rbox:${w}:${h}:${d}:${r}:${seg}`, () => new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2, h / 2, d / 2) * 0.999))
  }

  box(w: number, h: number, d: number): THREE.BoxGeometry {
    return this.geo(`box:${w}:${h}:${d}`, () => new THREE.BoxGeometry(w, h, d))
  }

  sphere(r: number, seg = 16): THREE.SphereGeometry {
    return this.geo(`sph:${r}:${seg}`, () => new THREE.SphereGeometry(r, seg, Math.max(8, seg / 2)))
  }

  torus(r: number, tube: number, seg = 32): THREE.TorusGeometry {
    return this.geo(`tor:${r}:${tube}:${seg}`, () => new THREE.TorusGeometry(r, tube, 8, seg))
  }

  /** Lathe about +Y from (radius, y) points. */
  lathe(key: string, pts: [number, number][], seg = 28): THREE.LatheGeometry {
    return this.geo(`lathe:${key}:${seg}`, () => {
      let area = 0
      for (let i = 0; i < pts.length; i++) {
        const [x1, y1] = pts[i]
        const [x2, y2] = pts[(i + 1) % pts.length]
        area += x1 * y2 - x2 * y1
      }
      const ordered = area < 0 ? [...pts].reverse() : pts
      return new THREE.LatheGeometry(ordered.map(([r, y]) => new THREE.Vector2(r, y)), seg)
    })
  }

  /** Ribbed (knurled) cylinder, axis +Y from y=0 to h. */
  knurl(r: number, h: number, ridges: number, depth = 0.1, chamfer = 0.12, rTop = r): THREE.BufferGeometry {
    return this.geo(`knurl:${r}:${h}:${ridges}:${depth}:${chamfer}:${rTop}`, () => {
      // four vertices per ridge: two on the crest, two in the groove -> square castellations
      const seg = ridges * 4
      const c = Math.min(h * chamfer, r * 0.2)
      const prof: [number, number][] = [
        [0, 0],
        [r - c, 0],
        [r, c],
        [rTop, h - c],
        [rTop - c, h],
        [0, h],
      ]
      const lathe = new THREE.LatheGeometry(prof.map(([a, b]) => new THREE.Vector2(a, b)), seg)
      const pos = lathe.attributes.position as THREE.BufferAttribute
      const v = new THREE.Vector3()
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i)
        const rad = Math.hypot(v.x, v.z)
        if (rad < Math.min(r, rTop) * 0.86) continue
        const ang = Math.atan2(v.z, v.x)
        const k = Math.round((ang / (Math.PI * 2)) * seg)
        if (((k % 4) + 4) % 4 >= 2) {
          const s = 1 - depth
          pos.setXYZ(i, v.x * s, v.y, v.z * s)
        }
      }
      const g = lathe.toNonIndexed()
      lathe.dispose()
      g.computeVertexNormals()
      return g
    })
  }
}

// ------------------------------------------------------------------------------------------ parts

/** Hex socket cap screw head, flush-ish on the surface. */
export function screwHead(kit: Kit, parent: THREE.Object3D, x: number, y: number, z: number, r = 2.6): void {
  const h = kit.mesh(kit.cyl(r, 1.2, 16), 'screw', parent)
  h.position.set(x, y, z)
  const s = kit.mesh(kit.cyl(r * 0.45, 0.3, 6), 'cavity', parent)
  s.position.set(x, y + 1.0, z)
}

/**
 * Panel toggle: cream bezel ring, brass bushing, chrome bat. `tilt` leans the bat towards local -Z.
 * tip: ball (standard), flat (FLAP style tab), long (AP-panel lozenge), square (grip toggle).
 */
export function toggle(
  kit: Kit,
  opts: { tip?: 'ball' | 'flat' | 'long' | 'square'; tilt?: number; len?: number; bezel?: boolean } = {},
): THREE.Group {
  const g = new THREE.Group()
  const len = opts.len ?? 10
  const bezel = opts.bezel !== false
  if (bezel) {
    kit.mesh(kit.lathe('tbezel', [[4.2, 0], [7.4, 0], [7.2, 1.2], [5.6, 1.6], [4.2, 1.4]], 32), 'cream', g)
  } else {
    kit.mesh(kit.lathe('twasher', [[3, 0], [5.6, 0], [5.4, 0.8], [3, 0.8]], 28), 'chrome', g)
  }
  const nut = kit.mesh(kit.cyl(4.0, 1.8, 6), bezel ? 'brass' : 'steel', g)
  nut.position.y = 0.6
  const bush = kit.mesh(kit.cyl(3.0, 3.2, 16), bezel ? 'brass' : 'chrome', g)
  bush.position.y = 2.2
  const pivot = new THREE.Group()
  pivot.name = 'bat' // the rig tilts this (rig.ts)
  pivot.position.y = 4.8
  pivot.rotation.x = -(opts.tilt ?? 0.32)
  g.add(pivot)
  const tip = opts.tip ?? 'ball'
  if (tip === 'square') {
    const bat = kit.mesh(kit.box(3.2, len, 2.4), 'chrome', pivot)
    bat.position.y = len / 2
    return g
  }
  kit.mesh(kit.lathe(`bat:${len}`, [[0, 0], [1.8, 0], [1.6, len * 0.25], [1.15, len * 0.9], [0, len]], 16), 'chrome', pivot)
  if (tip === 'ball') {
    const b = kit.mesh(kit.sphere(2.4, 16), 'chrome', pivot)
    b.position.y = len
  } else if (tip === 'long') {
    const b = kit.mesh(kit.lathe('lozenge', [[0, 0], [1.7, 0.8], [2.2, 3.2], [2, 5.6], [1.1, 7], [0, 7.4]], 16), 'chrome', pivot)
    b.position.y = len - 1
  } else {
    const t = kit.mesh(kit.rbox(6.5, 6, 2.2, 0.9), 'chrome', pivot)
    t.position.y = len - 1
  }
  return g
}

/** Light-grey ribbed encoder knob with a black pictogram on top (HDG/CRS/PANEL LTS/HMD). */
export function encoderKnob(kit: Kit, r = 6.6, h = 12): THREE.Group {
  const g = new THREE.Group()
  g.name = 'knob' // the rig turns and pushes this (rig.ts)
  const ring = kit.mesh(kit.cyl(r * 1.2, 0.8, 32), 'black', g)
  ring.position.y = 0
  const body = kit.mesh(kit.knurl(r, h, 18, 0.07, 0.08, r * 0.93), 'greyKnob', g)
  body.position.y = 0.6
  // pictogram: black bar + arrow head on the cap
  const bar = kit.mesh(kit.box(1.6, 0.5, r * 1.1), 'black', g)
  bar.position.set(0, h + 0.7, r * 0.1)
  const head = kit.mesh(kit.cyl(1.9, 0.5, 3), 'black', g)
  head.position.set(0, h + 0.65, -r * 0.55)
  return g
}

/** Round push button cap (red etc.) with a thin dark bezel. */
export function roundButton(kit: Kit, r = 4.6, h = 6, kind: MatKind = 'red'): THREE.Group {
  const g = new THREE.Group()
  kit.mesh(kit.lathe(`rbz:${r}`, [[r * 0.98, 0], [r * 1.5, 0], [r * 1.45, 1.0], [r * 0.98, 1.2]], 32), 'black', g)
  kit.mesh(kit.lathe(`rbtn:${r}:${h}`, [[0, h], [r * 0.8, h], [r * 0.97, h * 0.88], [r, h * 0.6], [r, 0]], 28), kind, g)
  return g
}

/** The backlight's green, as the author's photos show it. */
export const BACKLIGHT_GREEN = 0x35e88a

/**
 * Square back-lit legend button (A/G, A/A). The cap's top is `legend-top`; `legend-glow` over it is
 * the legend lit in green (hidden until the button's light is on: see body.ts ButtonLight).
 */
export function legendButton(kit: Kit, size: number, legend: string): THREE.Group {
  const g = new THREE.Group()
  kit.mesh(kit.rbox(size + 3, 2, size + 3, 0.6), 'black', g).position.y = 1
  const capMat = mat('capGrey')
  /** The legend on `bg` (null: transparent), in `ink`; `edge` thickens the letters a little. */
  const legendCanvas = (bg: string | null, ink: string, edge = 0) => {
    if (!hasCanvas()) return null
    const c = document.createElement('canvas')
    c.width = c.height = 128
    const ctx = c.getContext('2d')
    if (!ctx) return null
    if (bg) {
      ctx.fillStyle = bg
      ctx.fillRect(0, 0, 128, 128)
    }
    ctx.fillStyle = ink
    ctx.font = 'bold 40px Arial, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(legend, 64, 66)
    if (edge) {
      ctx.strokeStyle = ink
      ctx.lineWidth = edge
      ctx.strokeText(legend, 64, 66)
    }
    const tex = new THREE.CanvasTexture(c)
    tex.colorSpace = THREE.SRGBColorSpace
    tex.anisotropy = 4
    return tex
  }
  const printed = legendCanvas('#3c3e42', '#e8e8e4')
  if (printed) {
    capMat.map = printed
    capMat.color.set(0xffffff)
  }
  // cap: rounded body + flat textured top so the legend maps cleanly
  kit.mesh(kit.rbox(size, 4.4, size, 0.9), 'capGrey', g).position.y = 3.2
  const plane = kit.geo(`lbtop:${size}`, () => new THREE.PlaneGeometry(size - 1.4, size - 1.4).rotateX(-Math.PI / 2))
  const top = kit.mesh(plane, capMat, g)
  top.name = 'legend-top'
  top.position.y = 5.42
  // The lit legend: green letters laid exactly over the printed ones (a touch heavier, so no white
  // edge shows), the rest of the cap untouched: the LED lights the legend only.
  const glowMap = legendCanvas(null, '#ffffff', 2)
  const glow = new THREE.Mesh(
    plane,
    new THREE.MeshBasicMaterial({ color: BACKLIGHT_GREEN, map: glowMap, transparent: true, depthWrite: false, toneMapped: false }),
  )
  glow.name = 'legend-glow'
  glow.position.y = 5.46
  glow.visible = false
  glow.raycast = () => {}
  g.add(glow)
  return g
}

/** Slider / Dial lever dimensions (mm), estimated from the author's close-up photos. */
export const SECTOR_LEVER = {
  /** axle below the panel surface */
  axle: 22,
  /** wheel rim radius: the rim rises 8 mm out of the slot at its middle */
  rim: 30,
  /** fin tip above the axle at mid travel (30 mm above the panel) */
  finTop: 52,
  /** where the fin's two faces sit along the slot at mid travel (z, aft positive) */
  finFront: -6.5,
  finAft: -1.5,
  width: 11,
  /** tail: how far round the rim it reaches aft of upright, degrees */
  tailEnd: 68,
  /** translucent light guide ahead of the fin: how far round the rim it reaches forward, degrees */
  guideEnd: -76,
}

/**
 * Slider / Dial lever: a wheel segment turning about a transverse axle under the panel, so only what
 * stands above the panel shows. Local origin = the axle, +y up, +z aft (DECR). Built at mid travel:
 * an upright fin, a thick tail that follows the wheel rim aft of it (it dives into the slot as the
 * lever goes aft), and a translucent light guide on the rim ahead of the fin.
 */
export function sectorLever(kit: Kit): THREE.Group {
  const L = SECTOR_LEVER
  const g = new THREE.Group()
  const D = Math.PI / 180
  /** point on radius r at `deg` round from upright towards aft, in shape space (x = z, y = y) */
  const pt = (r: number, deg: number): [number, number] => [r * Math.sin(deg * D), r * Math.cos(deg * D)]
  /** the same angle as a standard arc angle */
  const arc = (deg: number) => (90 - deg) * D
  /** extrude a side profile across the lever's width, centred on x */
  const extrude = (shape: THREE.Shape, width: number, bevel: number) => {
    const e = new THREE.ExtrudeGeometry(shape, { depth: width - 2 * bevel, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: 18 })
    e.rotateY(-Math.PI / 2) // shape x -> +z, extrusion -> -x
    e.translate(width / 2 - bevel, 0, 0)
    return e
  }

  const body = kit.geo('sector-lever:body', () => {
    const R = L.rim
    const Ri = R - 10
    const top = L.finTop
    const hubDeg = Math.asin(L.finFront / Ri) / D
    const s = new THREE.Shape()
    s.moveTo(L.finFront, Ri * Math.cos(hubDeg * D))
    // fin: front face, rounded top, aft face
    s.lineTo(L.finFront, top - 1.6)
    s.quadraticCurveTo(L.finFront, top, L.finFront + 1.6, top)
    s.lineTo(L.finAft - 1.6, top)
    s.quadraticCurveTo(L.finAft, top, L.finAft, top - 1.6)
    s.lineTo(L.finAft, R + 9)
    // concave sweep from the fin into the tail
    const f = pt(R, 14)
    s.quadraticCurveTo(L.finAft, R + 0.4, f[0], f[1])
    // tail along the rim, rounded end
    s.absarc(0, 0, R, arc(14), arc(L.tailEnd - 5), true)
    const e0 = pt(R, L.tailEnd)
    const e1 = pt(R - 3.2, L.tailEnd)
    s.quadraticCurveTo(e0[0], e0[1], e1[0], e1[1])
    const e2 = pt(Ri + 3, L.tailEnd)
    s.lineTo(e2[0], e2[1])
    const e3 = pt(Ri, L.tailEnd)
    const e4 = pt(Ri, L.tailEnd - 5)
    s.quadraticCurveTo(e3[0], e3[1], e4[0], e4[1])
    // underside (always below the panel) back to the fin's front face
    s.absarc(0, 0, Ri, arc(L.tailEnd - 5), arc(hubDeg), false)
    s.closePath()
    return extrude(s, L.width, 0.7)
  })
  kit.mesh(body, 'alu', g)

  const guide = kit.geo('sector-lever:guide', () => {
    const Ro = L.rim - 0.8
    const Ri = L.rim - 9
    const a1 = Math.asin(L.finFront / Ro) / D
    const s = new THREE.Shape()
    const p0 = pt(Ro, L.guideEnd)
    s.moveTo(p0[0], p0[1])
    s.absarc(0, 0, Ro, arc(L.guideEnd), arc(a1), true)
    const p1 = pt(Ri, a1)
    s.lineTo(p1[0], p1[1])
    s.absarc(0, 0, Ri, arc(a1), arc(L.guideEnd), false)
    s.closePath()
    return extrude(s, L.width - 2, 0.4)
  })
  const lg = kit.mesh(guide, mat('clear', { color: 0xeaf4ee, emissive: 0x35e88a, emissiveIntensity: 0.22, opacity: 0.82, roughness: 0.3 }), g)
  lg.name = 'light-guide'
  return g
}

/** Small round black push button (grip). */
export function smallButton(kit: Kit, r = 3.2): THREE.Group {
  const g = new THREE.Group()
  kit.mesh(kit.lathe(`sbtn:${r}`, [[0, 2.6], [r * 0.7, 2.4], [r, 1.4], [r, 0]], 20), 'black', g)
  return g
}
