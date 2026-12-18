// Orion Throttle Base II: housing, bottom plate, nameplate bar, the printed top panel, the quadrant
// well and every panel control. Built in millimetres (see plan.ts for the coordinate system).
import * as THREE from 'three'
import { AFT, BASE, FRONT, RIGHT, TOGGLE_X, WELL } from './plan'
import { ART, nameplateTexture, panelGlowTexture, panelTexture } from './panel-art'
import { BACKLIGHT_GREEN, Kit, SECTOR_LEVER, encoderKnob, hasCanvas, legendButton, mat, roundButton, screwHead, sectorLever, toggle } from './parts'

export interface Built {
  group: THREE.Group
  controls: Record<string, THREE.Object3D>
  /** What the throttle's lights change (throttle.ts setLights). */
  lights: BodyLights
}

/** The panel backlight and the two button lights. */
export interface BodyLights {
  /** Panel plates (their artwork changes while the backlight is on). */
  panels: THREE.MeshStandardMaterial[]
  /** The plates' artwork as printed, and with the legends in dark ink for while the backlight is on. */
  art: { printed: THREE.Texture | null; lit: THREE.Texture | null }
  /**
   * The light itself, laid over each plate: `legend` is the legends and symbols lit (the same green
   * as the A/A and A/G legends at full), `halo` a soft glow round them for the higher settings.
   */
  backlight: { legend: THREE.MeshBasicMaterial; halo: THREE.MeshBasicMaterial; meshes: THREE.Mesh[] }
  /** The SYSTEM STATUS INDICATOR legend's light: always on, like the indicator. */
  statusLegend: THREE.MeshBasicMaterial
  aa: ButtonLight
  ag: ButtonLight
}

/** A softened copy of a canvas texture, at half size: the glow round lit legends. */
function blurred(src: THREE.CanvasTexture | null, px: number): THREE.CanvasTexture | null {
  const from = src?.image as HTMLCanvasElement | undefined
  if (!from) return null
  const c = document.createElement('canvas')
  c.width = Math.round(from.width / 2)
  c.height = Math.round(from.height / 2)
  const ctx = c.getContext('2d')
  if (!ctx) return null
  ctx.filter = `blur(${px}px)`
  // twice: one blurred copy alone is too faint to read as a glow
  ctx.drawImage(from, 0, 0, c.width, c.height)
  ctx.drawImage(from, 0, 0, c.width, c.height)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

/**
 * A back-lit legend button's light: its legend lit green at `brightness` (0..1 of full); the cap
 * itself does not change.
 */
export class ButtonLight {
  constructor(
    readonly glow: THREE.Mesh,
    readonly cap: THREE.MeshStandardMaterial,
  ) {}
  set(on: boolean, brightness = 1) {
    this.glow.visible = on
    ;(this.glow.material as THREE.MeshBasicMaterial).color.setHex(BACKLIGHT_GREEN).multiplyScalar(brightness)
  }
  get on(): boolean {
    return this.glow.visible
  }
}

const buttonLight = (g: THREE.Object3D) =>
  new ButtonLight(g.getObjectByName('legend-glow') as THREE.Mesh, (g.getObjectByName('legend-top') as THREE.Mesh).material as THREE.MeshStandardMaterial)

const T = BASE.top

function control(id: string, parent: THREE.Object3D, x: number, y: number, z: number): THREE.Group {
  const g = new THREE.Group()
  g.name = id
  g.position.set(x, y, z)
  parent.add(g)
  return g
}

function rectPath(p: THREE.Path, x0: number, z0: number, x1: number, z1: number, r = 0) {
  // shape space is (x, -z)
  if (r <= 0) {
    p.moveTo(x0, -z0)
    p.lineTo(x0, -z1)
    p.lineTo(x1, -z1)
    p.lineTo(x1, -z0)
    p.lineTo(x0, -z0)
    return
  }
  // The rounded corners are drawn for z0 < z1 and x0 < x1: given the other way round they would
  // curl outwards and the path would cross itself (a hole drawn so is not cut).
  if (z0 > z1) [z0, z1] = [z1, z0]
  if (x0 > x1) [x0, x1] = [x1, x0]
  p.moveTo(x0 + r, -z0)
  p.lineTo(x1 - r, -z0)
  p.quadraticCurveTo(x1, -z0, x1, -z0 - r)
  p.lineTo(x1, -z1 + r)
  p.quadraticCurveTo(x1, -z1, x1 - r, -z1)
  p.lineTo(x0 + r, -z1)
  p.quadraticCurveTo(x0, -z1, x0, -z1 + r)
  p.lineTo(x0, -z0 - r)
  p.quadraticCurveTo(x0, -z0, x0 + r, -z0)
}

/** Flat horizontal shape (x, -z) laid on y = 0 facing up, with UVs mapped to the panel art. */
function flatShape(shape: THREE.Shape): THREE.BufferGeometry {
  const g = new THREE.ShapeGeometry(shape, 12)
  g.rotateX(-Math.PI / 2)
  const pos = g.attributes.position as THREE.BufferAttribute
  const uv = new Float32Array(pos.count * 2)
  for (let i = 0; i < pos.count; i++) {
    uv[i * 2] = (pos.getX(i) - ART.x0) / (ART.x1 - ART.x0)
    uv[i * 2 + 1] = 1 - (pos.getZ(i) - ART.z0) / (ART.z1 - ART.z0)
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  return g
}

/** Quad strip (bevel wall) from rect a at ya down to rect b at yb. */
function bevelRing(a: [number, number, number, number], ya: number, b: [number, number, number, number], yb: number): THREE.BufferGeometry {
  const ca: [number, number][] = [[a[0], a[1]], [a[2], a[1]], [a[2], a[3]], [a[0], a[3]]]
  const cb: [number, number][] = [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]]
  const p: number[] = []
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4
    const A = [ca[i][0], ya, ca[i][1]]
    const B = [ca[j][0], ya, ca[j][1]]
    const C = [cb[j][0], yb, cb[j][1]]
    const D = [cb[i][0], yb, cb[i][1]]
    p.push(...A, ...C, ...B, ...A, ...D, ...C)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3))
  g.computeVertexNormals()
  return g
}

export function buildBody(kit: Kit): Built {
  const group = new THREE.Group()
  group.name = 'base'
  const controls: Record<string, THREE.Object3D> = {}
  const art = hasCanvas() ? panelTexture() : null
  // The backlight: light added over each plate where its legends are (panel-art.ts
  // panelGlowTexture), dark until it is set (throttle.ts setLights).
  const glowMap = hasCanvas() ? panelGlowTexture() : null
  const artLit = hasCanvas() ? panelTexture(true) : null
  const light = (map: THREE.Texture | null) =>
    new THREE.MeshBasicMaterial({ color: 0x000000, map, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })
  const backlight = { legend: light(glowMap), halo: light(blurred(glowMap, 7)), meshes: [] as THREE.Mesh[] }
  // Lit with the status indicator: on whatever the backlight is set to.
  const statusLegend = light(hasCanvas() ? panelGlowTexture('status') : null)
  statusLegend.color.setHex(BACKLIGHT_GREEN).multiplyScalar(0.7)
  const panels: THREE.MeshStandardMaterial[] = []
  /** The backlight's two layers over a plate, just above it. */
  const backlightOver = (plate: THREE.Mesh) => {
    for (const [m, lift, name] of [
      [backlight.legend, 0.12, 'backlight'],
      [backlight.halo, 0.2, 'backlight-halo'],
      [statusLegend, 0.12, 'status-legend'],
    ] as const) {
      const o = new THREE.Mesh(plate.geometry, m)
      o.name = name
      o.position.copy(plate.position)
      o.position.y += lift
      o.quaternion.copy(plate.quaternion)
      // (no canvas, no legend map: nothing to light)
      o.visible = m === statusLegend && !!statusLegend.map
      o.raycast = () => {}
      plate.parent!.add(o)
      if (m !== statusLegend) backlight.meshes.push(o)
    }
  }

  // ------------------------------------------------------------------ housing
  // bottom plate with mounting ears front and aft, chamfered corners
  const plate = new THREE.Shape()
  {
    const ex = BASE.ex
    const ez = BASE.ez
    const c = 10
    plate.moveTo(-ex + c, -ez)
    plate.lineTo(ex - c, -ez)
    plate.lineTo(ex, -ez + c)
    plate.lineTo(ex, ez - c)
    plate.lineTo(ex - c, ez)
    plate.lineTo(-ex + c, ez)
    plate.lineTo(-ex, ez - c)
    plate.lineTo(-ex, -ez + c)
    plate.closePath()
  }
  const plateGeo = new THREE.ExtrudeGeometry(plate, { depth: 5, bevelEnabled: true, bevelSize: 0.8, bevelThickness: 0.8, bevelSegments: 1 })
  plateGeo.rotateX(Math.PI / 2)
  const pm = kit.mesh(plateGeo, 'body', group)
  pm.position.y = 6.6
  // mounting holes in the ears
  for (const sz of [-1, 1]) for (const sx of [-1, 0, 1]) {
    const h = kit.mesh(kit.cyl(3.2, 0.4, 16), 'cavity', group)
    h.position.set(sx * 55, 6.65, sz * 129)
  }
  // suction cups (clear discs) under the four corners
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
    const cup = kit.mesh(kit.cyl(24, 0.8, 40, 21), 'clear', group)
    cup.position.set(sx * 50, 0, sz * 100)
    const stem = kit.mesh(kit.cyl(6, 1, 16), 'clear', group)
    stem.position.set(sx * 50, 0.8, sz * 100)
  }
  // lower housing (slightly inset) + upper housing
  const lower = kit.mesh(kit.rbox(BASE.bx * 2 - 6, 30, BASE.bz * 2 - 8, 2), 'body', group)
  lower.position.y = 6.6 + 15
  // upper housing as an extruded frame so the well opening stays open
  {
    const s = new THREE.Shape()
    rectPath(s, -BASE.bx, -BASE.bz, BASE.bx, BASE.bz, 3)
    const hole = new THREE.Path()
    rectPath(hole, WELL.open.x0, WELL.open.z1, WELL.open.x1, WELL.open.z0)
    s.holes.push(hole)
    const g = new THREE.ExtrudeGeometry(s, { depth: 56, bevelEnabled: false, curveSegments: 4 })
    g.rotateX(-Math.PI / 2) // extrude along +y
    const m = kit.mesh(g, 'body', group)
    m.position.y = T - 0.6 - 56
  }
  // printed top panel (texture) with the well hole
  {
    const s = new THREE.Shape()
    rectPath(s, -BASE.px, -BASE.pz, BASE.px, BASE.pz, 2.5)
    const hole = new THREE.Path()
    rectPath(hole, WELL.open.x0, WELL.open.z1, WELL.open.x1, WELL.open.z0)
    s.holes.push(hole)
    const pm = mat('panel', art ? { map: art, color: 0xffffff } : {})
    panels.push(pm)
    const m = kit.mesh(flatShape(s), pm, group)
    m.position.y = T
    m.name = 'panel-top'
    backlightOver(m)
  }
  // panel edge band (the plates sit ~2.5 mm proud of the housing)
  {
    const s = new THREE.Shape()
    rectPath(s, -BASE.px, -BASE.pz, BASE.px, BASE.pz, 2.5)
    const hole = new THREE.Path()
    rectPath(hole, -BASE.px + 1, BASE.pz - 1, BASE.px - 1, -BASE.pz + 1, 2)
    s.holes.push(hole)
    const g = new THREE.ExtrudeGeometry(s, { depth: 2.6, bevelEnabled: false, curveSegments: 4 })
    g.rotateX(-Math.PI / 2)
    const m = kit.mesh(g, 'panel', group)
    m.position.y = T - 2.62
    m.name = 'panel-edge'
  }
  // front bar (with two screws) on the left of the front face, aft nameplate bar
  {
    const fb = kit.mesh(kit.rbox(84, 12, 13, 1.5), 'body', group)
    fb.position.set(-35, T - 9, -BASE.bz - 6)
    for (const sx of [-62, -12]) {
      const s = kit.mesh(kit.cyl(2.6, 1, 16), 'screw', group)
      s.position.set(sx, T - 3, -BASE.bz - 6)
    }
    // nameplate: chamfered bar, texture on its aft (pilot-facing) face
    const bar = new THREE.Shape()
    bar.moveTo(0, 0)
    bar.lineTo(15, 0)
    bar.lineTo(15, 25)
    bar.lineTo(5, 35)
    bar.lineTo(0, 35)
    bar.closePath()
    const bg = new THREE.ExtrudeGeometry(bar, { depth: 104, bevelEnabled: false })
    // shape x = outward (+z), shape y = up; rotateY(-90deg) sends the depth along -x
    bg.rotateY(-Math.PI / 2)
    const b = kit.mesh(bg, 'body', group)
    b.position.set(-84 + 104, 52, BASE.bz - 1)
    const npTex = hasCanvas() ? nameplateTexture() : null
    if (npTex) {
      const face = kit.mesh(kit.geo('np-face', () => new THREE.PlaneGeometry(96, 24)), mat('body', { map: npTex, color: 0xffffff }), group)
      face.position.set(-32, 52 + 12.5, BASE.bz - 1 + 15.05)
    }
  }
  // side bulge on the left (cable channel), seen beside the well
  {
    const sb = kit.mesh(kit.rbox(8, 26, 70, 3), 'body', group)
    sb.position.set(-BASE.bx - 2, T - 22, -8)
  }

  // ------------------------------------------------------------------ quadrant well
  {
    const o = WELL.open
    const fl = WELL.floorY
    const inset = 4
    const bot: [number, number, number, number] = [o.x0 + inset, o.z0 + inset, o.x1 - inset, o.z1 - inset]
    kit.mesh(bevelRing([o.x0, o.z0, o.x1, o.z1], T, bot, fl), mat('panel', { side: THREE.DoubleSide }), group)
    // floor with the inner opening
    const s = new THREE.Shape()
    rectPath(s, bot[0], bot[1], bot[2], bot[3])
    const i = WELL.inner
    const hole = new THREE.Path()
    rectPath(hole, i.x0, i.z1, i.x1, i.z0)
    s.holes.push(hole)
    const fmm = mat('panel', art ? { map: art, color: 0xd0d2d6 } : { color: 0x2a2b2f })
    panels.push(fmm)
    const fm = kit.mesh(flatShape(s), fmm, group)
    fm.position.y = fl
    backlightOver(fm)
    // inner opening: aluminium walls and a dark bottom
    const depth = 16
    kit.mesh(bevelRing([i.x0, i.z0, i.x1, i.z1], fl, [i.x0, i.z0, i.x1, i.z1], fl - depth), mat('alu', { side: THREE.DoubleSide, color: 0x8e9196 }), group)
    const bottom = kit.mesh(kit.box(i.x1 - i.x0, 1, i.z1 - i.z0), 'cavity', group)
    bottom.position.set((i.x0 + i.x1) / 2, fl - depth, (i.z0 + i.z1) / 2)
    // steel cross rod and the black central hub between the two levers
    const rod = kit.mesh(kit.cyl(3, i.x1 - i.x0 - 2, 16), 'steel', group)
    rod.rotation.z = Math.PI / 2
    rod.position.set(i.x1 - 1, fl - 5, -22)
    const hub = kit.mesh(kit.rbox(12, 22, 34, 2), 'black', group)
    hub.position.set((WELL.slotRY + WELL.slotRX) / 2, fl - 3, -18)
    // RY / RX friction screw holes on the bevel floor
    for (const x of [bot[0] + 3, bot[2] - 3]) {
      const h = kit.mesh(kit.cyl(1.6, 0.3, 12), 'cavity', group)
      h.position.set(x, fl + 0.05, 0)
    }
  }
  // lever detent / finger-lift switches at the front end of each lever channel (112 / 113)
  for (const [id, x] of [['rh-lever-detent', WELL.slotRX], ['lh-lever-detent', WELL.slotRY]] as const) {
    const g = control(id, group, x, WELL.floorY, WELL.inner.z0 - 2.5)
    const blk = kit.mesh(kit.rbox(9, 5, 5, 1), 'black', g)
    blk.position.y = 2.5
    const pin = kit.mesh(kit.cyl(1.4, 2.5, 10), 'steel', g)
    pin.position.y = 5
    controls[id] = g
  }

  // ------------------------------------------------------------------ front strip
  const tg = (id: string, x: number, tip: 'ball' | 'flat' = 'ball') => {
    const g = control(id, group, x, T, FRONT.row)
    g.add(toggle(kit, { tip, len: 9.5 }))
    controls[id] = g
  }
  tg('launch-bar', TOGGLE_X.launchBar)
  tg('hook', TOGGLE_X.hook)
  tg('ldg-gear', TOGGLE_X.ldgGear)
  tg('park-brake', TOGGLE_X.parkBrk)
  tg('flap', TOGGLE_X.flap, 'flat')
  {
    // WING FOLD: light grey hex-ish rotary knob with a dark pointer bar
    const g = control('wing-fold', group, TOGGLE_X.wingFold, T, FRONT.row + 1)
    kit.mesh(kit.cyl(9.2, 1.2, 32), 'black', g)
    // the turning part (rig.ts rotates it about y and sinks it on PUSH); the bezel stays
    const knob = new THREE.Group()
    knob.name = 'knob'
    g.add(knob)
    const k = kit.mesh(kit.cyl(8.6, 10, 7, 8.0), 'greyKnob', knob)
    k.position.y = 1
    k.rotation.y = 0.2
    // pointer: the bar's forward (-z) end aims at the HOLD tick at rest (rig.ts wingFold)
    const bar = kit.mesh(kit.rbox(2.2, 2.4, 14, 0.8), 'greyKnob', knob)
    bar.position.set(0, 11.6, 0)
    bar.rotation.y = -0.42
    const line = kit.mesh(kit.box(1, 0.4, 9), 'black', knob)
    line.position.set(0, 12.9, 0)
    line.rotation.y = -0.42
    controls['wing-fold'] = g
  }

  // ------------------------------------------------------------------ right column
  {
    // system status indicator (not a control): small dark window
    // Lit whenever the throttle has power, whatever the backlight is set to (the author's photos).
    const indicator = mat('black', { emissive: BACKLIGHT_GREEN, emissiveIntensity: 0.9 })
    const ind = kit.mesh(kit.rbox(13, 1.2, 5.2, 0.6), indicator, group)
    ind.position.set(RIGHT.indicator.x, T + 0.6, RIGHT.indicator.z)
    ind.name = 'status-indicator'
    const g80 = control('panel-button', group, RIGHT.red.x, T, RIGHT.red.z)
    g80.add(roundButton(kit, 4.6, 6.5))
    controls['panel-button'] = g80
    const ag = control('ag', group, RIGHT.ag.x, T, RIGHT.ag.z)
    ag.add(legendButton(kit, 14, 'A/G'))
    controls.ag = ag
    const aa = control('aa', group, RIGHT.aa.x, T, RIGHT.aa.z)
    aa.add(legendButton(kit, 14, 'A/A'))
    controls.aa = aa
    const hmd = control('hmd', group, RIGHT.hmd.x, T, RIGHT.hmd.z)
    hmd.add(encoderKnob(kit, 6.4, 11))
    controls.hmd = hmd
    // Slider / Dial: wheel-segment levers standing in their slots. The control sits on the panel at
    // the middle of the slot; 'swing' is the axle under it (rig.ts turns it about x).
    for (const id of ['slider', 'dial'] as const) {
      const slot = RIGHT[id]
      const g = control(id, group, slot.x, T, (slot.z0 + slot.z1) / 2)
      const s = new THREE.Group()
      s.name = 'swing'
      s.position.y = -SECTOR_LEVER.axle
      s.add(sectorLever(kit))
      g.add(s)
      controls[id] = g
    }
  }

  // ------------------------------------------------------------------ aft panels
  {
    const ap = (id: string, p: { x: number; z: number }, tip: 'long' | 'ball' = 'long') => {
      const g = control(id, group, p.x, T, p.z)
      g.add(toggle(kit, { tip, len: 6.5, tilt: 0.25, bezel: false }))
      controls[id] = g
    }
    ap('roll', AFT.roll)
    ap('pitch', AFT.pitch)
    ap('master-arm', AFT.masterArm)
    const adv = control('adv-mode', group, AFT.adv.x, T, AFT.adv.z)
    adv.add(roundButton(kit, 4.6, 7.5))
    controls['adv-mode'] = adv
    const jett = control('jett', group, AFT.jett.x, T, AFT.jett.z + 1.5)
    jett.add(roundButton(kit, 5, 7))
    controls.jett = jett
    for (const [id, p] of [['hdg', AFT.hdg], ['crs', AFT.crs], ['panel-lts', AFT.panelLts]] as const) {
      const g = control(id, group, p.x, T, p.z)
      g.add(encoderKnob(kit, 6.6, 12))
      controls[id] = g
    }
  }

  // a few real screw heads at the plate corners (texture carries the rest)
  for (const [x, z] of [[-73, -118], [73, -118], [-73, 116], [72, 116], [72, 61], [-70, 50], [-2, 50]] as const) {
    screwHead(kit, group, x, T, z, 2.4)
  }
  return { group, controls, lights: { panels, art: { printed: art, lit: artLit }, backlight, statusLegend, aa: buttonLight(controls.aa), ag: buttonLight(controls.ag) } }
}
