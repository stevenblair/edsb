// Generated stand-in model for a DeviceDef: a base slab, one block per part, and one small distinct
// shape per control laid out in a tidy grid on its part. Used when a real model is missing and for
// developing the viewer. Follows the DeviceModel contract (100 mm = 1 unit, Y up, front = -Z).
import * as THREE from 'three'
import type { ControlKind, DeviceControl, DeviceDef } from '../devices/types'
import type { DeviceInputState, DeviceModel } from './types'

const CELL = 0.34 // grid pitch, 34 mm
const PAD = 0.18

// ---- minimal motion, so the live pipeline can be seen without the real rigs
/** How far a pressed button sinks (units: 100 mm). */
export const PH_SINK = 0.035
/** Tilt at full analogue deflection / for a hat or switch direction (radians). */
export const PH_TILT = 0.35
const PH_DIR_TILT = 0.25
/** Exponential approach rate (1/s) and the distance below which a part snaps to its target. */
const PH_RATE = 18
const PH_EPS = 1e-3

interface PartRig {
  obj: THREE.Object3D
  control: DeviceControl
  restPos: THREE.Vector3
  restQuat: THREE.Quaternion
  /** The control's own +Y (its "out" direction) in its parent's space. */
  up: THREE.Vector3
  /** sink 0..1, tilt about local X, tilt about local Z. */
  cur: [number, number, number]
  tgt: [number, number, number]
}

const tmpEuler = new THREE.Euler()
const tmpQuat = new THREE.Quaternion()

/** Target [sink, tiltX, tiltZ] of one control for a device state (pure). */
export function placeholderTarget(c: DeviceControl, state: DeviceInputState | null): [number, number, number] {
  if (!state) return [0, 0, 0]
  let sink = 0
  let tx = 0
  let tz = 0
  let ai = 0
  const hasAnalog = c.inputs.some((i) => i.type === 'analog')
  for (const input of c.inputs) {
    if (input.type === 'analog') {
      const v = state.axes[input.key]
      if (v !== undefined) {
        if (ai === 0) tx += v * PH_TILT
        else tz -= v * PH_TILT
      }
      ai++
      continue
    }
    if (!state.keys.has(input.key)) continue
    const g = input.glyph ?? ''
    const l = input.label.toLowerCase()
    if (g === '↑' || l.startsWith('up')) tx -= PH_DIR_TILT
    else if (g === '↓' || l.startsWith('down')) tx += PH_DIR_TILT
    else if (g === '→' || g === '↷' || g === '+' || l.startsWith('right')) tz -= PH_DIR_TILT
    else if (g === '←' || g === '↶' || g === '−' || l.startsWith('left')) tz += PH_DIR_TILT
    else if (g === '·') continue // a switch's centre position
    else if (hasAnalog && /^[1-9]$/.test(g)) continue // detent zones of an analogue control
    else sink = 1
  }
  const lim = PH_TILT + PH_DIR_TILT
  return [sink, Math.max(-lim, Math.min(lim, tx)), Math.max(-lim, Math.min(lim, tz))]
}

class PlaceholderRig {
  private parts: PartRig[] = []
  private moving = false

  constructor(def: DeviceDef, controls: Record<string, THREE.Object3D>) {
    for (const c of def.controls) {
      const obj = controls[c.id]
      if (!obj) continue
      this.parts.push({
        obj,
        control: c,
        restPos: obj.position.clone(),
        restQuat: obj.quaternion.clone(),
        up: new THREE.Vector3(0, 1, 0).applyQuaternion(obj.quaternion),
        cur: [0, 0, 0],
        tgt: [0, 0, 0],
      })
    }
  }

  setInput(state: DeviceInputState | null) {
    for (const p of this.parts) {
      const t = placeholderTarget(p.control, state)
      if (t[0] !== p.tgt[0] || t[1] !== p.tgt[1] || t[2] !== p.tgt[2]) {
        p.tgt[0] = t[0]
        p.tgt[1] = t[1]
        p.tgt[2] = t[2]
        this.moving = true
      }
    }
  }

  update(dt: number): boolean {
    if (!this.moving) return false
    const k = 1 - Math.exp(-PH_RATE * Math.max(0, dt))
    let any = false
    for (const p of this.parts) {
      const { cur, tgt } = p
      if (cur[0] === tgt[0] && cur[1] === tgt[1] && cur[2] === tgt[2]) continue
      for (let i = 0; i < 3; i++) {
        const d = tgt[i] - cur[i]
        cur[i] = Math.abs(d) < PH_EPS ? tgt[i] : cur[i] + d * k
      }
      if (cur[0] !== tgt[0] || cur[1] !== tgt[1] || cur[2] !== tgt[2]) any = true
      p.obj.position.copy(p.restPos).addScaledVector(p.up, -cur[0] * PH_SINK)
      tmpQuat.setFromEuler(tmpEuler.set(cur[1], 0, cur[2]))
      p.obj.quaternion.copy(p.restQuat).multiply(tmpQuat)
    }
    this.moving = any
    return any
  }
}

function bodyMat(color = 0x16191e, roughness = 0.62) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.25 })
}

function controlMat(kind: ControlKind, name: string) {
  const red = /red|a2|trigger/i.test(name) && kind !== 'axis'
  const color = red && kind === 'button' ? 0x7a1d1a : kind === 'trigger' ? 0x24272d : 0x1d2026
  return new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.35 })
}

/** Builds the shape for one control along +Y with its tip at the group origin. */
function controlShape(c: DeviceControl): THREE.Group {
  const g = new THREE.Group()
  g.name = `control:${c.id}`
  const add = (geo: THREE.BufferGeometry, y: number, mat = controlMat(c.kind, c.name)) => {
    const m = new THREE.Mesh(geo, mat)
    m.position.y = y
    m.castShadow = true
    m.receiveShadow = true
    g.add(m)
    return m
  }
  switch (c.kind) {
    case 'button':
      add(new THREE.CylinderGeometry(0.075, 0.085, 0.07, 28), -0.035)
      break
    case 'hat': {
      add(new THREE.CylinderGeometry(0.12, 0.13, 0.03, 32), -0.075)
      add(new THREE.BoxGeometry(0.17, 0.05, 0.06), -0.035)
      add(new THREE.BoxGeometry(0.06, 0.05, 0.17), -0.035)
      add(new THREE.CylinderGeometry(0.03, 0.03, 0.03, 16), -0.005)
      break
    }
    case 'ministick':
      add(new THREE.CylinderGeometry(0.11, 0.12, 0.03, 32), -0.14)
      add(new THREE.CylinderGeometry(0.025, 0.03, 0.09, 12), -0.085)
      add(new THREE.CylinderGeometry(0.07, 0.065, 0.04, 24), -0.02)
      break
    case 'trigger': {
      const m = add(new THREE.BoxGeometry(0.12, 0.08, 0.22), -0.04)
      m.rotation.x = -0.25
      break
    }
    case 'axis':
      add(new THREE.SphereGeometry(0.1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), -0.1)
      add(new THREE.CylinderGeometry(0.035, 0.05, 0.12, 16), -0.06)
      break
    case 'encoder':
      add(new THREE.CylinderGeometry(0.1, 0.1, 0.08, 24), -0.04)
      add(new THREE.TorusGeometry(0.1, 0.012, 8, 24), -0.04).rotation.x = Math.PI / 2
      break
    case 'switch':
      add(new THREE.BoxGeometry(0.14, 0.04, 0.1), -0.13)
      add(new THREE.CylinderGeometry(0.018, 0.022, 0.12, 12), -0.055).rotation.x = 0.35
      break
    case 'lever':
      add(new THREE.BoxGeometry(0.1, 0.24, 0.1), -0.12)
      add(new THREE.BoxGeometry(0.16, 0.05, 0.12), -0.02)
      break
  }
  return g
}

/** How far the shape extends below its tip (along -Y, before any rotation). */
function shapeDepth(g: THREE.Group): number {
  return -new THREE.Box3().setFromObject(g).min.y
}

function gridDims(n: number, maxCols: number) {
  const cols = Math.max(1, Math.min(maxCols, Math.ceil(Math.sqrt(n * 1.4))))
  return { cols, rows: Math.max(1, Math.ceil(n / cols)) }
}

export function buildPlaceholderModel(def: DeviceDef): DeviceModel {
  const root = new THREE.Group()
  root.name = `placeholder:${def.id}`
  const controls: Record<string, THREE.Object3D> = {}

  // Group controls by part, preserving first-seen order.
  const parts = new Map<string, DeviceControl[]>()
  for (const c of def.controls) {
    const list = parts.get(c.part) ?? []
    list.push(c)
    parts.set(c.part, list)
  }
  const baseKey = [...parts.keys()].find((p) => /base/i.test(p))
  const blocks = [...parts.entries()].filter(([p]) => p !== baseKey)
  const baseControls = baseKey ? parts.get(baseKey)! : []

  // Size each block from its grid; controls sit on the block's pilot-facing face (+Z).
  const blockSpecs = blocks.map(([part, list]) => {
    const { cols, rows } = gridDims(list.length, def.role === 'stick' ? 3 : 4)
    const w = cols * CELL + PAD
    const h = rows * CELL + PAD + 0.25
    const d = 0.7
    return { part, list, cols, rows, w, h, d }
  })
  const blockGap = 0.25
  const blocksW = blockSpecs.reduce((s, b) => s + b.w, 0) + Math.max(0, blockSpecs.length - 1) * blockGap
  const bg = gridDims(baseControls.length, 8)
  const baseGridW = baseControls.length ? bg.cols * CELL + PAD : 0
  const slabW = Math.max(blocksW, baseGridW, 1) + 0.5
  const slabD = 1.0 + (baseControls.length ? bg.rows * CELL + 0.1 : 0)
  const slabH = 0.3

  const slab = new THREE.Mesh(new THREE.BoxGeometry(slabW, slabH, slabD), bodyMat(0x121418, 0.7))
  slab.position.set(0, slabH / 2, 0)
  slab.castShadow = slab.receiveShadow = true
  slab.name = 'body:base'
  root.add(slab)
  const bevel = new THREE.Mesh(new THREE.BoxGeometry(slabW - 0.08, 0.02, slabD - 0.08), bodyMat(0x1b1f25, 0.5))
  bevel.position.set(0, slabH + 0.01, 0)
  bevel.receiveShadow = true
  root.add(bevel)

  // Blocks sit towards the front (-Z) of the slab; base controls on the rear strip (+Z).
  const blockZ = -slabD / 2 + 0.55
  let x = -blocksW / 2
  for (const b of blockSpecs) {
    const cx = x + b.w / 2
    const body = new THREE.Mesh(new THREE.BoxGeometry(b.w, b.h, b.d), bodyMat())
    body.position.set(cx, slabH + b.h / 2, blockZ)
    body.castShadow = body.receiveShadow = true
    body.name = `body:${b.part}`
    root.add(body)
    b.list.forEach((c, i) => {
      const col = i % b.cols
      const row = Math.floor(i / b.cols)
      const g = controlShape(c)
      const depth = shapeDepth(g)
      // Shape builds along +Y; rotate so it protrudes towards the pilot (+Z).
      g.rotation.x = Math.PI / 2
      g.position.set(
        cx - ((b.cols - 1) * CELL) / 2 + col * CELL,
        slabH + b.h - PAD / 2 - CELL / 2 - row * CELL,
        blockZ + b.d / 2 + depth,
      )
      root.add(g)
      controls[c.id] = g
    })
    x += b.w + blockGap
  }

  baseControls.forEach((c, i) => {
    const col = i % bg.cols
    const row = Math.floor(i / bg.cols)
    const g = controlShape(c)
    g.position.set(
      -((bg.cols - 1) * CELL) / 2 + col * CELL,
      slabH + 0.02 + shapeDepth(g),
      slabD / 2 - 0.2 - (bg.rows - 1 - row) * CELL,
    )
    root.add(g)
    controls[c.id] = g
  })

  const rig = new PlaceholderRig(def, controls)
  return {
    object: root,
    controls,
    setInput: (state) => rig.setInput(state),
    update: (dt) => rig.update(dt),
    dispose() {
      root.traverse((o) => {
        const m = o as THREE.Mesh
        if (!m.isMesh) return
        m.geometry.dispose()
        const mats = Array.isArray(m.material) ? m.material : [m.material]
        for (const mat of mats) mat.dispose()
      })
    },
  }
}
