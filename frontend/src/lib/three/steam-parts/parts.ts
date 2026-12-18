// The meshes of the Steam Controller (2026), the black one: a matte charcoal shell (meshed from
// layout.ts's distance field) with black sticks in raised collars, a glossy black D-pad, face,
// View, Menu and Steam buttons with light grey markings, two square trackpads in the deck, glossy
// black bumpers and triggers, and the two rear buttons on each grip. Each control the game sees is a
// group placed at its callout anchor, as for the Xbox pad (../gamepad-parts/parts.ts, whose PadParts
// it fills, so the same rig moves it). Frame and units: see layout.ts.
import * as THREE from 'three'
import { meshSdf, normalAt, slopeScale, smoothstep, surfaceY, type Sdf } from '../sdf'
import { alignTo, coarseHits, css, dome, drawn, glossy, group, roundedRect, rubber, sweep, type PadMats, type PadParts } from '../gamepad-parts/parts'
import { FACE, LAYOUT, bodySdf, crossDist, padDist, shellSdf, topY } from './layout'
import { GRIPS } from '../../devices/steam-controller-2'

// Colours as they read under the viewer's lights.
const SHELL = 0x1e1f22
const GLOSS_BLACK = 0x0d0e10
const STICK_BLACK = 0x141518
const PAD_BLACK = 0x17181b
/** The grip buttons: matte like the shell and a shade lighter, so their raised rims read against it. */
/** How far a grip button's flat top stands out of the shell (mm, besides its bevel), as in the photos. */
const GRIP_RISE = 1.9
const GRIP_GREY = 0x34363b
/** The light grey of the printed letters and icons. */
const MARK = '#b9bdc3'

export function makeMats(): PadMats {
  return {
    shell: new THREE.MeshPhysicalMaterial({ color: SHELL, roughness: 0.72, metalness: 0, clearcoat: 0.08, clearcoatRoughness: 0.6 }),
    textures: [],
  }
}

/** The shell's height and outward normal at plan position (x, z), as if there were no hole there. */
function seat(f: Sdf, x: number, z: number): { y: number; n: THREE.Vector3 } {
  const y = surfaceY(f, x, z, 70) ?? topY(x, z)
  return { y, n: normalAt(f, x, y, z) }
}

/** A glossy black button top: a dome `w` across and `d` front to back, `h` high, its rim at y = 0, a wall below. */
/**
 * A grip button as on the real controller (Valve's underside drawing; teardown photos): a matte,
 * flat-topped pebble, egg-shaped (`taper`: how much narrower its narrow end is), `w` across and
 * `d` long, standing `h` proud of the shell with a softly bevelled rim. Built lying in the local
 * xz plane with its top towards +y and its narrow end towards -z.
 */
function pebble(w: number, d: number, h: number, taper: number): THREE.BufferGeometry {
  const bevel = 0.7
  const shape = new THREE.Shape()
  const n = 48
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * Math.PI * 2
    // An egg: y along its length, narrower towards +y.
    const y = (d / 2 - bevel) * Math.cos(t)
    const x = (w / 2 - bevel) * Math.sin(t) * (1 - taper * Math.cos(t))
    if (i === 0) shape.moveTo(x, y)
    else shape.lineTo(x, y)
  }
  const g = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 4, curveSegments: 1 })
  // Extruded along +z with its narrow end at +y: stood up, the extrusion is +y (outwards) and the
  // narrow end -z. The back bevel sinks into the shell.
  g.rotateX(-Math.PI / 2)
  g.translate(0, -bevel * 0.5, 0)
  g.computeVertexNormals()
  return g
}

function button(mats: PadMats, w: number, d: number, h: number, wall: number, mark?: (ctx: CanvasRenderingContext2D, n: number) => void): THREE.Group {
  const g = new THREE.Group()
  const side = glossy(GLOSS_BLACK)
  const tex = mark
    ? drawn(mats, (ctx, n) => {
        ctx.fillStyle = css(GLOSS_BLACK)
        ctx.fillRect(0, 0, n, n)
        // The texture is stretched across with the dome: draw the marking squeezed to match.
        ctx.save()
        ctx.translate(n / 2, n / 2)
        ctx.scale(d / w, 1)
        ctx.translate(-n / 2, -n / 2)
        ctx.fillStyle = MARK
        ctx.strokeStyle = MARK
        mark(ctx, n)
        ctx.restore()
      })
    : null
  const top = glossy(tex ? 0xffffff : GLOSS_BLACK, { map: tex ?? undefined })
  const r = d / 2
  const cap = new THREE.Mesh(dome(r, h), top)
  const side_ = new THREE.Mesh(new THREE.CylinderGeometry(r, r, wall, 36, 1, true), side)
  side_.position.y = -wall / 2
  for (const m of [cap, side_]) {
    m.scale.x = w / d
    g.add(m)
  }
  return g
}

/**
 * One trigger, about its hinge (x across, y up, the finger face towards -z): a broad rounded paddle
 * hanging from under the bumper, wider and rounder than the Xbox pad's, its face curving back
 * towards the bottom. A distance field like the Xbox trigger's, so every edge is soft.
 */
function triggerGeometry(step: number): THREE.BufferGeometry {
  const T = LAYOUT.trigger
  const r = T.reach
  const top = 1.5
  const at = (y: number) => Math.min(1, Math.max(0, -y / r))
  const halfW = (t: number) => T.width / 2 - 1.5 * t
  const halfD = (t: number) => 6 - 1.6 * t
  /** How far forward of the hinge the cross-section's middle is: the face curves back lower down. */
  const fwd = (t: number) => 4.2 - 2.2 * t * t
  const R = 4.5
  const f: Sdf = (x, y, z) => {
    const t = at(y)
    const rho = 4
    const qx = Math.abs(x) - halfW(t) + rho
    const qz = Math.abs(-z - fwd(t)) - halfD(t) + rho
    const d2 = Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0) - rho
    const a = d2 + R
    const b = Math.max(-r - y, y - top) + R
    return Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0) - R
  }
  return meshSdf(f, { min: [-T.width / 2 - 1.5, -r - 1.5, -13], max: [T.width / 2 + 1.5, top + 1.5, 4], step })
}

/** The shell's mesh. */
function shellMesh(f: Sdf, mats: PadMats): THREE.Mesh {
  const box = { min: [-82, -2, -58], max: [82, 46, 58] } as const
  const mesh = new THREE.Mesh(meshSdf(f, { ...box, step: 0.8 }), mats.shell)
  mesh.name = 'pad-shell'
  // Ray tests against a coarse copy (the fine one is far too many triangles to test every frame).
  coarseHits(mesh, meshSdf(f, { ...box, step: 3 }))
  return mesh
}

/** Where a vertical line through (x, z) meets the underside, coming up from below the table. */
function undersideY(f: Sdf, x: number, z: number): number {
  let y = -5
  while (y < 40 && f(x, y, z) > 0.01) y += Math.max(f(x, y, z), 0.05)
  return y
}

export function buildParts(mats: PadMats, f: Sdf = shellSdf()): PadParts {
  const body = new THREE.Group()
  body.name = 'pad-body'
  body.add(shellMesh(f, mats))
  const plain = bodySdf()

  const controls: Record<string, THREE.Object3D> = {}
  const L = LAYOUT

  // --- thumb sticks: black, a ball in the collar's hole, a shaft and a cap with a dished top.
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
    // The ball in the collar is glossy black, the cap matte.
    const ball = new THREE.Mesh(new THREE.SphereGeometry(S.ball, 40, 16, 0, Math.PI * 2, 0, Math.PI * 0.45), glossy(GLOSS_BLACK))
    ball.position.y = -below
    g.add(ball)
    const r = S.capD / 2
    const h = S.capH
    // From the underside up the rounded rim and in over the dished top (a lathe faces outwards
    // when its profile climbs the outside).
    const capProfile = [
      new THREE.Vector2(0.01, -h),
      new THREE.Vector2(r * 0.7, -h),
      new THREE.Vector2(r * 0.9, -h * 0.94),
      new THREE.Vector2(r * 0.99, -h * 0.74),
      new THREE.Vector2(r, -h * 0.45),
      new THREE.Vector2(r * 0.98, -h * 0.2),
      new THREE.Vector2(r * 0.93, -h * 0.03),
      new THREE.Vector2(r * 0.86, 0),
      new THREE.Vector2(r * 0.78, -0.3),
      new THREE.Vector2(r * 0.5, -1.05),
      new THREE.Vector2(r * 0.22, -1.35),
      new THREE.Vector2(0.01, -1.4),
    ]
    g.add(new THREE.Mesh(new THREE.LatheGeometry(capProfile, 48), rubber(STICK_BLACK, 0.7)))
    const from = -below + S.ball * 0.9
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(S.shaftD / 2, S.shaftD / 2 + 0.6, -h - from, 28), rubber(STICK_BLACK, 0.5))
    shaft.position.y = (from - h) / 2
    g.add(shaft)
    body.add(g)
    controls[id] = g
    sticks[id] = { pivot, up }
  }

  // --- D-pad: a glossy black cross in its cross-shaped well, dished a little towards the middle.
  {
    const at = L.dpad
    const floor = topY(at.x, at.z) - 2.6
    const h = 3.6
    const g = group('dpad', new THREE.Vector3(at.x, floor + h, at.z))
    const geo = meshSdf(
      (x, y, z) => {
        const d2 = crossDist(x + at.x, z + at.z)
        // The top dips by 0.6 mm towards the middle.
        const top = -0.6 * (1 - smoothstep(0, at.d / 2, Math.hypot(x, z)))
        const a = d2 + 0.9
        const b = Math.max(-h - 1 - y, y - top) + 0.9
        return Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0) - 0.9
      },
      { min: [-at.d / 2 - 1, -h - 2, -at.d / 2 - 1], max: [at.d / 2 + 1, 1, at.d / 2 + 1], step: 0.3 },
    )
    g.add(new THREE.Mesh(geo, glossy(GLOSS_BLACK)))
    body.add(g)
    controls.dpad = g
  }

  // --- face buttons A, B, X, Y: glossy black domes, the letters light grey.
  for (const b of FACE) {
    const x = L.face.x + b.dx * L.face.dx
    const z = L.face.z + b.dz * L.face.dz
    const s = seat(plain, x, z)
    // They stand about 3 mm proud of the shell, their sides upright.
    const domeH = 1.4
    const rise = 1.3
    const g = group(b.id, new THREE.Vector3(x, s.y + rise + domeH, z))
    alignTo(g, s.n)
    const btn = button(mats, L.face.d, L.face.d, domeH, 4.5, (ctx, n) => {
      ctx.font = `bold ${n * 0.58}px "Segoe UI", Arial, sans-serif`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(b.letter, n / 2, n / 2 + n * 0.04)
    })
    btn.position.y = -domeH
    g.add(btn)
    body.add(g)
    controls[b.id] = g
  }

  // --- View (two overlapping windows) and Menu (three lines): glossy black pills.
  for (const [id, at] of [
    ['back', L.view],
    ['start', L.menu],
  ] as const) {
    const s = seat(plain, at.x, at.z)
    const domeH = 0.8
    const g = group(id, new THREE.Vector3(at.x, s.y + 0.6 + domeH, at.z))
    alignTo(g, s.n)
    const btn = button(mats, at.w, at.d, domeH, 2.6, (ctx, n) => {
      ctx.lineWidth = n * 0.05
      const c = n / 2
      if (id === 'back') {
        ctx.strokeRect(c - n * 0.2, c - n * 0.17, n * 0.26, n * 0.22)
        ctx.fillRect(c - n * 0.06, c - n * 0.05, n * 0.26, n * 0.22)
      } else {
        for (const dy of [-0.13, 0, 0.13]) ctx.fillRect(c - n * 0.2, c + dy * n - n * 0.025, n * 0.4, n * 0.05)
      }
    })
    btn.position.y = -domeH
    g.add(btn)
    body.add(g)
    controls[id] = g
  }

  // --- the Steam button (Steam keeps it; the game never sees it) and the status light in front of it.
  let guide: THREE.Object3D
  {
    const at = L.steam
    const floor = topY(at.x, at.z) - 2.2
    const g = new THREE.Group()
    g.name = 'guide'
    g.position.set(at.x, floor + 2.6, at.z)
    const btn = button(mats, at.d, at.d, 1.3, 2.6, (ctx, n) => {
      // The Steam logo: a large and a small ring joined by a rod, in a circle.
      const c = n / 2
      ctx.lineWidth = n * 0.06
      ctx.beginPath()
      ctx.arc(c, c, n * 0.36, 0, Math.PI * 2)
      ctx.stroke()
      ctx.beginPath()
      ctx.arc(c + n * 0.1, c - n * 0.06, n * 0.11, 0, Math.PI * 2)
      ctx.stroke()
      ctx.beginPath()
      ctx.arc(c - n * 0.13, c + n * 0.1, n * 0.06, 0, Math.PI * 2)
      ctx.fill()
      ctx.lineWidth = n * 0.07
      ctx.beginPath()
      ctx.moveTo(c + n * 0.02, c)
      ctx.lineTo(c - n * 0.13, c + n * 0.1)
      ctx.stroke()
    })
    btn.position.y = -1.3
    g.add(btn)
    body.add(g)
    guide = g
  }
  const ledMat = new THREE.MeshStandardMaterial({ color: 0x2b2d31, roughness: 0.3, emissive: 0xf4f7ff, emissiveIntensity: 0 })
  const setPlayerLight = (on: boolean) => {
    ledMat.color.setHex(on ? 0xdfe6f0 : 0x2b2d31)
    ledMat.emissiveIntensity = on ? 0.9 : 0
  }
  {
    const at = L.led
    const led = new THREE.Mesh(new THREE.CylinderGeometry(at.d / 2, at.d / 2, 0.6, 20), ledMat)
    led.position.set(at.x, topY(at.x, at.z) - 0.4 + 0.25, at.z)
    body.add(led)
  }

  // --- the trackpads (set up in Steam, not seen by the game) and the Quick Access button.
  for (const side of [-1, 1] as const) {
    const P = L.pad
    // A plate in the well, its face just under the deck's surface and following its curve (the deck
    // falls away towards the grips), its edges softly rounded.
    const cx = side * P.x
    const t = 1.8
    const e = 0.5
    const geo = meshSdf(
      (x, y, z) => {
        const top = topY(x, z) - 0.2
        const a = padDist(side, x, z) + e
        const b = Math.max(top - t - y, y - top) * slopeScale(topY, x, z) + e
        return Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0) - e
      },
      { min: [cx - P.size / 2 - 3, topY(cx, P.z) - 9, P.z - P.size / 2 - 3], max: [cx + P.size / 2 + 3, topY(cx, P.z) + 2, P.z + P.size / 2 + 3], step: 0.35 },
    )
    const pad = new THREE.Mesh(geo, rubber(PAD_BLACK, 0.6))
    pad.name = 'trackpad'
    body.add(pad)
  }
  let quick: THREE.Object3D
  {
    const at = L.quick
    const s = seat(plain, at.x, at.z)
    const btn = button(mats, at.w, at.d, 0.8, 2.6, (ctx, n) => {
      for (const dx of [-0.16, 0, 0.16]) {
        ctx.beginPath()
        ctx.arc(n / 2 + dx * n * (at.w / at.d) * 0.55, n / 2, n * 0.05, 0, Math.PI * 2)
        ctx.fill()
      }
    })
    // In a holder of its own, so the rig can press it (it is no control: the game never sees it).
    const g = new THREE.Group()
    g.name = 'quick-access'
    g.position.set(at.x, s.y - 0.2, at.z)
    alignTo(g, s.n)
    g.add(btn)
    body.add(g)
    quick = g
  }

  // --- bumpers: glossy black bars along the front edge at the corners, under the shell's top edge.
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
      const top = topY(x, -45)
      const y = top - 9
      let z = -70
      while (z < 0 && plain(x, y, z) > out) z += 0.2
      // Standing out about 3 mm in front of the shell, as the humps over the corners do.
      path.push(new THREE.Vector3(side * x, top - 3.5 - B.h / 2, z + B.depth / 2 - 3.2))
    }
    if (side < 0) path.reverse()
    const geo = sweep(path, roundedRect(B.depth, B.h, 2))
    const mid = path[Math.floor(path.length / 2)]
    const anchor = new THREE.Vector3(mid.x, mid.y, mid.z - B.depth / 2)
    geo.translate(-anchor.x, -anchor.y, -anchor.z)
    const g = group(id, anchor)
    g.add(new THREE.Mesh(geo, glossy(GLOSS_BLACK)))
    body.add(g)
    controls[id] = g
  }

  // --- the USB-C port in the middle of the front face.
  {
    const y = 28
    let z = -70
    while (z < 0 && plain(0, y, z) > out) z += 0.1
    const port = new THREE.Mesh(new THREE.BoxGeometry(9, 3.2, 1.2), rubber(0x08090a, 0.7))
    port.position.set(0, y, z + 0.3)
    body.add(port)
  }

  // --- the grip buttons (L4, L5, R4, R5): matte discs on the grips' undersides. The game sees
  // them only as the keys Steam sends (devices/steam-controller-2.ts); each is a control here.
  const presses: NonNullable<PadParts['presses']> = []
  for (const side of [-1, 1] as const)
    for (const R of L.rear) {
      const x = side * R.x
      const y = undersideY(plain, x, R.z)
      const n = normalAt(plain, x, y, R.z)
      const id = `${side < 0 ? 'l' : 'r'}${R.id}`
      const holder = group(id, new THREE.Vector3(x, y, R.z))
      alignTo(holder, n)
      // A raised matte pebble (Valve's drawing and photos): the upper one (4) an egg, the lower one (5)
      // a longer, slimmer one; each leans with its narrow end back and out, towards the grip's tail.
      const knob = new THREE.Group()
      knob.name = 'grip-button'
      const peb = new THREE.Mesh(pebble(R.w, R.d, GRIP_RISE, R.id === '4' ? 0.24 : 0.14), rubber(GRIP_GREY, 0.66))
      knob.add(peb)
      // Its label, engraved across the top, running along its length.
      const label = `${side < 0 ? 'L' : 'R'}${R.id}`
      const tex = drawn(mats, (ctx, sz) => {
        ctx.clearRect(0, 0, sz, sz)
        ctx.translate(sz / 2, sz / 2)
        ctx.rotate(-Math.PI / 2)
        // Engraved: darker than the face, as in the photos.
        ctx.fillStyle = 'rgba(14, 15, 17, 0.7)'
        ctx.font = `600 ${Math.round(sz * 0.34)}px system-ui, sans-serif`
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText(label, 0, 0)
      })
      if (tex) {
        const mark = new THREE.Mesh(new THREE.PlaneGeometry(R.w * 0.62, R.w * 0.62), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }))
        mark.rotation.x = -Math.PI / 2
        mark.position.y = GRIP_RISE + 0.7 * 0.5 + 0.03
        knob.add(mark)
      }
      // Turn it in the holder so its narrow end points back (+z) and out across the grip.
      const lean = R.id === '4' ? 0.42 : 0.2
      const want = new THREE.Vector3(side * Math.sin(lean), 0, Math.cos(lean)).applyQuaternion(holder.quaternion.clone().invert())
      knob.rotation.y = Math.atan2(-want.x, -want.z)
      holder.add(knob)
      body.add(holder)
      controls[id] = holder
      const live = GRIPS.find((g) => g.id === id)?.live
      if (live) presses.push({ id, key: live })
    }
  presses.push({ obj: quick, key: 'SteamQAM' })

  // --- triggers: broad glossy paddles hanging under the bumpers, hinged at the top.
  const triggers = {} as PadParts['triggers']
  const toothGeo = triggerGeometry(0.35)
  const toothHits = triggerGeometry(1.4)
  for (const [id, side] of [
    ['lt', -1],
    ['rt', 1],
  ] as const) {
    const T = L.trigger
    const pivot = new THREE.Vector3(side * T.x, T.hingeY, T.hingeZ)
    const anchor = new THREE.Vector3(side * T.x, T.hingeY - T.reach * 0.5, T.hingeZ - 9)
    const [geo, hits] = [toothGeo.clone(), toothHits.clone()]
    for (const x of [geo, hits]) x.translate(pivot.x - anchor.x, pivot.y - anchor.y, pivot.z - anchor.z)
    const g = group(id, anchor)
    const tooth = new THREE.Mesh(geo, glossy(GLOSS_BLACK, { roughness: 0.3 }))
    coarseHits(tooth, hits)
    g.add(tooth)
    body.add(g)
    controls[id] = g
    triggers[id] = { pivot }
  }

  return { body, controls, sticks, triggers, guide, setPlayerLight, presses }
}
