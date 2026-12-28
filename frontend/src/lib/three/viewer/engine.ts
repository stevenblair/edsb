// The viewer engine: owns the stage, camera rig, devices, picking and highlighting, and runs a
// render-on-demand loop. The Svelte component feeds it props and hooks the callout overlay into
// `onFrame`, which runs in the same animation frame right after the WebGL render.
import * as THREE from 'three'
import type { DeviceDef } from '../../devices/types'
import { diag } from '../../input/desktop'
import type { ShipControls } from '../../ship/controls'
import type { ShipModel } from '../ship'
import type { ControlLabel, DeviceInputState, DeviceLights, DeviceModel, LabelTone } from '../types'
import { probeScreenDirs, type ScreenDir } from './probe'
import { CameraRig, PRESETS, type Pose, type ViewPreset } from './camera'
import { Highlighter } from './highlight'
import { MotionDiag, settleToRest, stepDt } from './motion'
import { ControlIndex, selKey, type ControlRef } from './picking'
import { largestScaleWithin } from './shipfit'
import { createStage, type Stage } from './stage'

export interface DeviceEntry {
  def: DeviceDef
  model: DeviceModel
}

/** With 'down': which way the grabbed part goes on screen per input key (ViewerEngine.screenDirs). */
export interface ActuateHow {
  screen?: Record<string, ScreenDir>
}

export interface EngineCallbacks {
  onHover(ref: ControlRef | null): void
  onClick(ref: ControlRef | null): void
  onEscape(): void
  /**
   * The right mouse button on a control operates it (input/manual.ts): 'down' when pressed on it,
   * 'move' as the pointer is dragged (dx, dy: pixels from where it was pressed, y down), 'up' when
   * let go (or the drag is lost). Right presses elsewhere still pan the camera.
   */
  onActuate?(ref: ControlRef, phase: 'down' | 'move' | 'up', dx: number, dy: number, how?: ActuateHow): void
  /** Runs after each render. `moving` is true while the camera is still in motion. */
  onFrame(engine: ViewerEngine, now: number, moving: boolean): void
}

interface Placed {
  deviceId: string
  entry: DeviceEntry
  box: THREE.Box3
  saved: { parent: THREE.Object3D | null; position: THREE.Vector3; shadows: [THREE.Mesh, boolean, boolean][] }
}

export type FrameTarget = 'all' | string | ControlRef

/** The eight corners of a box. */
function corners(b: THREE.Box3): THREE.Vector3[] {
  const out: THREE.Vector3[] = []
  for (let i = 0; i < 8; i++) out.push(new THREE.Vector3(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z))
  return out
}

const CLICK_PX = 5
const CLICK_MS = 600
/** The seated view of a keyboard and mouse (degrees): from the chair, looking down at the desk. */
const DESK_VIEW = { az: -10, el: 50 }

export class ViewerEngine {
  readonly stage: Stage
  readonly rig: CameraRig
  readonly index = new ControlIndex()
  readonly highlighter = new Highlighter()
  width = 1
  height = 1
  /** Fraction of the viewport width the model may use when framing (labels take the rest). */
  frameFracW = 0.9
  /**
   * The devices are laid out for a left-handed player: the hand-held one (mouse, stick) on the
   * left and the seated view from the other side. Takes effect at the next setDevices.
   */
  leftHanded = false
  private devicesRoot = new THREE.Group()
  private placed: Placed[] = []
  private raf = 0
  private disposed = false
  private ro: ResizeObserver
  private pointer = new THREE.Vector2()
  private pointerInside = false
  private pickPending = false
  private down: { x: number; y: number; t: number; moved: boolean } | null = null
  /** A control being operated with the right mouse button. */
  private actuating: { ref: ControlRef; x: number; y: number; pointerId: number; stop: () => void } | null = null
  private hoverRef: ControlRef | null = null
  private selectedRef: ControlRef | null = null
  private externalHover: ControlRef | null = null
  private liveRefs: (ControlRef & { amount: number })[] = []
  private heldRefs: ControlRef[] = []
  private labels: readonly ControlLabel[] = []
  private cleanup: (() => void)[] = []
  /** Last automatic framing target; cleared once the user moves the camera themselves. */
  private autoFrame: FrameTarget | null = null
  // ---- live part motion
  private inputs: Readonly<Record<string, DeviceInputState | null | undefined>> | null = null
  /** The state last handed to each posable model (identity compare). */
  private appliedInput = new Map<DeviceModel, DeviceInputState | null>()
  private posedOnce = new WeakSet<DeviceModel>()
  /** Parts are easing towards their targets: keep the loop running. */
  private animating = false
  private lastTick = 0
  private motionDiag = new MotionDiag(diag)
  /** Rest-pose anchor (world) and bounds per control key, captured when devices are placed. */
  private restAnchors = new Map<string, THREE.Vector3>()
  private restBoxes = new Map<string, THREE.Box3>()
  // ---- the ship flown in front of the devices
  private ship: ShipModel | null = null
  /** Where the ship may be while it manoeuvres (world): the ground and shadows reach under it. */
  private shipBox = new THREE.Box3()
  private shipControls: ShipControls | null = null
  /** Scale the ship is drawn at (0 = not placed yet); see placeShip. */
  private shipScale = 0

  constructor(
    readonly host: HTMLElement,
    readonly canvas: HTMLCanvasElement,
    private cb: EngineCallbacks,
  ) {
    this.stage = createStage(canvas)
    this.stage.scene.add(this.devicesRoot)
    this.rig = new CameraRig(canvas)
    this.rig.reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches
    const mq = matchMedia('(prefers-reduced-motion: reduce)')
    const onMq = () => {
      this.rig.reducedMotion = mq.matches
      this.rig.controls.enableDamping = !mq.matches
    }
    onMq()
    mq.addEventListener('change', onMq)
    this.cleanup.push(() => mq.removeEventListener('change', onMq))

    const c = this.rig.controls
    const onChange = () => this.requestRender()
    const onStart = () => {
      this.rig.cancelAnimation()
      this.autoFrame = null
    }
    c.addEventListener('change', onChange)
    c.addEventListener('start', onStart)
    this.cleanup.push(() => {
      c.removeEventListener('change', onChange)
      c.removeEventListener('start', onStart)
    })

    // Right press on a control: taken before the camera controls see it (they listen on the
    // canvas; this listens on its parent, in the capture phase), so it operates the control
    // instead of panning.
    const onCaptureDown = (e: Event) => this.onRightDown(e as PointerEvent)
    host.addEventListener('pointerdown', onCaptureDown, { capture: true })
    this.cleanup.push(() => host.removeEventListener('pointerdown', onCaptureDown, { capture: true }))
    this.listen(canvas, 'pointermove', (e) => this.onPointerMove(e as PointerEvent))
    this.listen(canvas, 'pointerdown', (e) => this.onPointerDown(e as PointerEvent))
    this.listen(canvas, 'pointerup', (e) => this.onPointerUp(e as PointerEvent))
    this.listen(canvas, 'pointerleave', () => {
      this.pointerInside = false
      this.setHoverFromPointer(null)
    })
    this.listen(canvas, 'dblclick', (e) => this.onDblClick(e as MouseEvent))
    this.listen(host, 'keydown', (e) => this.onKey(e as KeyboardEvent))

    // Resizing the canvas clears it, and the observer fires after layout but before the browser
    // paints. So a resize draws again in that same callback: waiting for the next animation frame
    // would show one empty frame per step of a drag (the models flicker).
    this.ro = new ResizeObserver(() => this.resize(true))
    this.ro.observe(host)
    this.resize(false)
    this.applyPreset('pilot', false)
  }

  private listen(t: EventTarget, type: string, fn: (e: Event) => void) {
    t.addEventListener(type, fn)
    this.cleanup.push(() => t.removeEventListener(type, fn))
  }

  // ---------------------------------------------------------------- devices

  setDevices(list: DeviceEntry[]) {
    this.highlighter.clear()
    for (const p of this.placed) this.restore(p)
    this.placed = []
    // Throttle on the pilot's left (-X), stick on the right; keyboard on the left, mouse on the
    // right. Left-handed, the hand-held device goes on the left instead.
    // An Omni Throttle is a stick in the throttle's place (DeviceDef.place).
    const side = (d: DeviceEntry) => (d.def.place === 'throttle' || d.def.role === 'throttle' || d.def.role === 'keyboard' ? 0 : d.def.role === 'stick' || d.def.role === 'mouse' ? 2 : 1)
    const rank = (d: DeviceEntry) => (this.leftHanded ? 2 - side(d) : side(d))
    const ordered = [...list].sort((a, b) => rank(a) - rank(b))
    const boxes: THREE.Box3[] = []
    this.appliedInput.clear()
    for (const entry of ordered) {
      const obj = entry.model.object
      // Measure everything in the rest pose (framing and callout sides must not pump as parts move);
      // the current input is re-applied below and the parts ease back into place.
      settleToRest(entry.model)
      const saved: Placed['saved'] = { parent: obj.parent, position: obj.position.clone(), shadows: [] }
      obj.traverse((o) => {
        const m = o as THREE.Mesh
        if (!m.isMesh) return
        saved.shadows.push([m, m.castShadow, m.receiveShadow])
        m.castShadow = true
        m.receiveShadow = true
      })
      obj.position.set(0, 0, 0)
      this.devicesRoot.add(obj)
      obj.updateMatrixWorld(true)
      const box = new THREE.Box3().setFromObject(obj)
      boxes.push(box)
      this.placed.push({ deviceId: entry.def.id, entry, box, saved })
    }
    // Side by side along X, spaced by bounding boxes, centred on x = 0.
    const widths = boxes.map((b) => (b.isEmpty() ? 1 : b.max.x - b.min.x))
    const gap = Math.max(0.9, 0.2 * (widths.reduce((s, w) => s + w, 0) / Math.max(1, widths.length)))
    const total = widths.reduce((s, w) => s + w, 0) + gap * Math.max(0, widths.length - 1)
    let x = -total / 2
    this.placed.forEach((p, i) => {
      const b = boxes[i]
      const obj = p.entry.model.object
      // Shift so the box's min x lands at `x`, and centre it in depth.
      const minX = b.isEmpty() ? -0.5 : b.min.x
      const cz = b.isEmpty() ? 0 : (b.min.z + b.max.z) / 2
      obj.position.set(x - minX, 0, -cz)
      obj.updateMatrixWorld(true)
      p.box = new THREE.Box3().setFromObject(obj)
      x += widths[i] + gap
    })
    this.index.set(this.placed.map((p) => ({ deviceId: p.deviceId, root: p.entry.model.object, controls: p.entry.model.controls, handles: p.entry.model.handles })))
    this.restAnchors.clear()
    this.restBoxes.clear()
    for (const p of this.placed)
      for (const [controlId, o] of Object.entries(p.entry.model.controls)) {
        const key = selKey(p.deviceId, controlId)
        this.restAnchors.set(key, o.getWorldPosition(new THREE.Vector3()))
        this.restBoxes.set(key, new THREE.Box3().setFromObject(o))
      }
    this.placeShip(true)
    this.applyLabels()
    this.applyLights()
    const all = this.boxOf('all')
    const r = all.isEmpty() ? 3 : all.getSize(new THREE.Vector3()).length()
    this.rig.controls.maxDistance = Math.max(20, r * 6)
    this.rig.controls.minDistance = Math.max(0.6, r * 0.08)
    this.hoverRef = null
    this.applyHighlight()
    this.applyInputs()
    this.requestRender()
  }

  /**
   * Everything shown is looked down on, not across: it lies flat on the desk (a keyboard, a mouse)
   * or is held in the lap (a game controller, seen from the player's eyes).
   */
  private get deskDevices(): boolean {
    return this.placed.length > 0 && this.placed.every((p) => p.entry.def.role === 'keyboard' || p.entry.def.role === 'mouse' || p.entry.def.role === 'gamepad')
  }

  /** The seated view of what is shown: flat devices on a desk are looked down on more steeply. */
  private seatedView(): { az: number; el: number } {
    const v = this.deskDevices ? DESK_VIEW : PRESETS.pilot
    // Left-handed, the seat looks across from the other side.
    return this.leftHanded ? { az: -v.az, el: v.el } : v
  }

  // ---------------------------------------------------------------- bindings shown on the models

  /**
   * What each control does. Models that show it on themselves (a keyboard lights its bound keys:
   * DeviceModel.setTones) get the kind of action on each of their bound controls.
   */
  setLabels(labels: readonly ControlLabel[]) {
    this.labels = labels
    this.applyLabels()
  }

  private applyLabels() {
    let any = false
    for (const p of this.placed) {
      const m = p.entry.model
      if (!m.setTones) continue
      const tones: Record<string, LabelTone> = {}
      for (const l of this.labels) {
        if (l.deviceId !== p.deviceId) continue
        // A line a previewed change would remove is not what the control does.
        const lines = l.lines.filter((x) => x.change !== 'removed')
        if (lines.length) tones[l.controlId] = (lines.find((x) => x.tone !== 'none') ?? lines[0]).tone
      }
      m.setTones(tones)
      any = true
    }
    if (any) this.requestRender()
  }

  // ---------------------------------------------------------------- device lights

  private lights: DeviceLights | null = null

  /** The lights as set in Settings: each model that has them (DeviceModel.setLights) shows them. */
  setLights(lights: DeviceLights | null) {
    this.lights = lights
    this.applyLights()
  }

  private applyLights() {
    const l = this.lights
    if (!l) return
    let any = false
    let started = false
    for (const p of this.placed) {
      const m = p.entry.model
      if (!m.setLights) continue
      m.setLights(l)
      any = true
      if (m.update) started = true
    }
    if (!any) return
    // the models draw the change (and keep a blinking light going) in their `update`
    if (started && !this.animating) {
      this.animating = true
      this.lastTick = 0
    }
    this.requestRender()
  }

  // ---------------------------------------------------------------- ship

  /**
   * Show a ship beyond the devices (the side away from the pilot), or remove it with null. The
   * engine places and sizes it (see placeShip); the model is not disposed here.
   */
  setShip(model: ShipModel | null) {
    if (this.ship === model) return
    this.ship?.object.removeFromParent()
    this.ship = model
    if (model) {
      this.stage.scene.add(model.object)
      model.setControls(this.shipControls)
    }
    this.placeShip(true)
    this.startMotion()
  }

  /** What the hardware asks of the ship right now (null = at rest). */
  setShipControls(c: ShipControls | null) {
    if (this.shipControls === c) return
    if (c && !this.shipControls) diag(`ship controls applied held=${c.held.size} throttle=${c.throttle === null ? 'none' : c.throttle.toFixed(2)}`)
    this.shipControls = c
    if (!this.ship) return
    this.ship.setControls(c)
    this.startMotion()
  }

  /**
   * Puts the ship beyond the devices, hovering, and refits the ground and shadows around both.
   *
   * The ship is centred on the gap between the two controllers and never changes how they are
   * framed. It is drawn at the largest size that, in the pilot's view, stays below the top edge
   * and between the outer edges of the controllers (the callouts start just outside those). From
   * that view part of it is behind the stick, which stands in front of it. The ship is sized again
   * when the window changes.
   */
  private placeShip(force = false) {
    const ship = this.ship
    if (!ship) {
      if (!force && this.shipBox.isEmpty()) return
      this.shipBox.makeEmpty()
      this.shipScale = 0
      this.stage.fitGround(this.placed.map((p) => p.box))
      return
    }
    const devices = this.boxOf('all')
    // Room for the drift and lean while manoeuvring.
    const margin = new THREE.Vector3(0.3, 0.4, 0.3)
    const far = devices.isEmpty() ? 0 : devices.min.z
    const first = this.placed[0]?.box
    const last = this.placed.length > 1 ? this.placed[this.placed.length - 1].box : null
    // Two controllers: the middle of the gap between them. Otherwise (and for a keyboard and
    // mouse, where that gap is far to one side) the middle of what there is.
    const x =
      !this.deskDevices && first && last && !first.isEmpty() && !last.isEmpty()
        ? (first.max.x + last.min.x) / 2
        : devices.isEmpty()
          ? 0
          : (devices.min.x + devices.max.x) / 2
    // The lift and the gap were set for devices about half a metre across (a stick and throttle,
    // a keyboard and mouse); a game controller, a third of that, gets them in proportion, or the
    // ship would hover out of its much closer frame. Anything 40 cm or wider keeps them as they are.
    const across = devices.isEmpty() ? 4 : devices.max.x - devices.min.x
    const near = THREE.MathUtils.clamp(across / 4, 0.3, 1)
    const at = (s: number) => new THREE.Vector3(x, 0.6 * near + 1.15 * s, far - 0.75 * near - (ship.size.z / 2) * s)
    const boxAt = (s: number) => new THREE.Box3().setFromCenterAndSize(at(s), ship.size.clone().add(margin).multiplyScalar(s))
    let scale = 1
    if (!devices.isEmpty()) {
      const seat = this.seatedView()
      const pose = this.fitPose(devices, THREE.MathUtils.degToRad(seat.az), THREE.MathUtils.degToRad(seat.el))
      const ndc = this.projector(pose)
      const edge = this.frameFracW * 0.98
      // The controllers' outer edges on screen.
      let left = Infinity
      let right = -Infinity
      for (const c of corners(devices)) {
        const px = ndc(c).x
        left = Math.min(left, px)
        right = Math.max(right, px)
      }
      left = Math.max(-edge, left - 0.01)
      right = Math.min(edge, right + 0.01)
      // How far the ship's box sticks out of its area at a given size (0 or less: it fits).
      scale = largestScaleWithin((s) => {
        let worst = -Infinity
        for (const c of corners(boxAt(s))) {
          const p = ndc(c)
          worst = Math.max(worst, p.y - 0.93, p.x - right, left - p.x)
        }
        return worst
      }, 0)
    }
    if (!force && Math.abs(scale - this.shipScale) < 0.01) return
    this.shipScale = scale
    ship.object.scale.setScalar(scale)
    ship.object.position.copy(at(scale))
    ship.object.updateMatrixWorld(true)
    this.shipBox.copy(boxAt(scale))
    this.stage.fitGround(
      this.placed.map((p) => p.box),
      [this.shipBox],
    )
  }

  /** Screen position (x, y in -1..1) of a world point as a camera at `pose` would see it. */
  private projector(pose: Pose): (p: THREE.Vector3) => { x: number; y: number } {
    const f = new THREE.Vector3().setFromSphericalCoords(1, Math.PI / 2 - pose.el, pose.az)
    const r = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), f)
    if (r.lengthSq() < 1e-8) r.set(1, 0, 0)
    r.normalize()
    const u = new THREE.Vector3().crossVectors(f, r).normalize()
    const cam = this.rig.camera
    const t = Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2)
    const rel = new THREE.Vector3()
    return (p) => {
      rel.copy(p).sub(pose.target)
      const depth = Math.max(1e-3, pose.dist - rel.dot(f))
      return { x: rel.dot(r) / (depth * t * cam.aspect), y: rel.dot(u) / (depth * t) }
    }
  }

  private startMotion() {
    if (!this.animating) {
      this.animating = true
      this.lastTick = 0
    }
    this.requestRender()
  }

  /** The device's model moves its parts with the hardware (implements setInput and update). */
  isRigged(deviceId: string): boolean {
    for (const p of this.placed)
      if (p.deviceId === deviceId) return typeof p.entry.model.setInput === 'function' && typeof p.entry.model.update === 'function'
    return false
  }

  /** World position of a control's anchor in the rest pose (stable while parts move). */
  restAnchor(key: string): THREE.Vector3 | undefined {
    return this.restAnchors.get(key)
  }

  // ---------------------------------------------------------------- live part motion

  /**
   * Live hardware state per device id (null / missing = rest). Each posable model gets `setInput`
   * when its entry changes identity; the loop then runs until every model's `update` settles.
   */
  setInputs(map: Readonly<Record<string, DeviceInputState | null | undefined>> | null) {
    this.inputs = map
    this.applyInputs()
  }

  /** Parts are still easing towards their targets. */
  get partsMoving(): boolean {
    return this.animating
  }

  private applyInputs() {
    let started = false
    for (const p of this.placed) {
      const m = p.entry.model
      const st = this.inputs?.[p.deviceId] ?? null
      if (st && !this.posedOnce.has(m)) {
        this.posedOnce.add(m)
        diag(`pose applied ${p.deviceId} keys=${st.keys.size} axes=${Object.keys(st.axes).length} rig=${typeof m.setInput === 'function'}`)
      }
      if (!m.setInput) continue
      if (this.appliedInput.has(m) && this.appliedInput.get(m) === st) continue
      this.appliedInput.set(m, st)
      m.setInput(st)
      if (m.update) started = true
    }
    if (!started) return
    if (!this.animating) {
      this.animating = true
      this.lastTick = 0
    }
    this.requestRender()
  }

  /** Advances every model's part motion; true while anything still moves. */
  private stepParts(now: number): boolean {
    if (!this.animating) return false
    const dt = stepDt(this.lastTick, now)
    this.lastTick = now
    let any = false
    for (let i = 0; i < this.placed.length; i++) {
      const p = this.placed[i]
      const m = p.entry.model
      if (!m.update) continue
      const moving = m.update(dt)
      this.motionDiag.note(p.deviceId, moving, now)
      if (moving) any = true
    }
    if (this.ship) {
      const moving = this.ship.update(dt)
      this.motionDiag.note('ship', moving, now)
      if (moving) any = true
    }
    if (!any) {
      this.animating = false
      this.lastTick = 0
    }
    return any
  }

  private restore(p: Placed) {
    const obj = p.entry.model.object
    this.highlighter.clear()
    settleToRest(p.entry.model)
    obj.removeFromParent()
    if (p.saved.parent) p.saved.parent.add(obj)
    obj.position.copy(p.saved.position)
    for (const [m, c, r] of p.saved.shadows) {
      m.castShadow = c
      m.receiveShadow = r
    }
  }

  get devices(): readonly { deviceId: string; box: THREE.Box3; def: DeviceDef }[] {
    return this.placed.map((p) => ({ deviceId: p.deviceId, box: p.box, def: p.entry.def }))
  }

  boxOf(target: FrameTarget): THREE.Box3 {
    const box = new THREE.Box3()
    if (typeof target === 'object') {
      const rest = this.restBoxes.get(selKey(target.deviceId, target.controlId))
      const o = this.index.object(target.deviceId, target.controlId)
      if (rest || o) {
        // Rest-pose bounds: framing a lever must not depend on where it happens to be right now.
        if (rest) box.copy(rest)
        else box.setFromObject(o!)
        // Small controls: frame a sensible neighbourhood, not a 5 mm button filling the screen.
        const c = box.getCenter(new THREE.Vector3())
        box.expandByPoint(c.clone().addScalar(0.9)).expandByPoint(c.clone().addScalar(-0.9))
      }
      return box
    }
    for (const p of this.placed) if (target === 'all' || p.deviceId === target) box.union(p.box)
    if (box.isEmpty()) for (const p of this.placed) box.union(p.box)
    return box
  }

  // ---------------------------------------------------------------- camera

  /** Pose that fits `box` for a view direction (az/el radians), exact for the box corners. */
  fitPose(box: THREE.Box3, az: number, el: number): Pose {
    const target = box.isEmpty() ? new THREE.Vector3(0, 0.5, 0) : box.getCenter(new THREE.Vector3())
    if (box.isEmpty()) return { target, az, el, dist: 8 }
    const f = new THREE.Vector3().setFromSphericalCoords(1, Math.PI / 2 - el, az)
    const r = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), f)
    if (r.lengthSq() < 1e-8) r.set(1, 0, 0)
    r.normalize()
    const u = new THREE.Vector3().crossVectors(f, r).normalize()
    const cam = this.rig.camera
    const tanV = Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2) * 0.86
    const tanH = Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2) * cam.aspect * this.frameFracW
    let dist = 0
    const c = new THREE.Vector3()
    for (let i = 0; i < 8; i++) {
      c.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).sub(target)
      const cz = c.dot(f)
      dist = Math.max(dist, cz + Math.abs(c.dot(r)) / tanH, cz + Math.abs(c.dot(u)) / tanV)
    }
    return { target, az, el, dist: dist * 1.04 }
  }

  /**
   * What a view frames. With one device (a game controller) the ship hovers above it rather than
   * between two, so the two are framed together: framing the device alone left the picture high,
   * the ship at the top edge and empty space below.
   */
  private frameBox(target: FrameTarget): THREE.Box3 {
    const box = this.boxOf(target)
    if (target === 'all' && this.placed.length === 1 && !this.shipBox.isEmpty()) return box.clone().union(this.shipBox)
    return box
  }

  frame(target: FrameTarget, animate = true) {
    this.autoFrame = target
    this.placeShip()
    const p = this.rig.getPose()
    this.rig.moveTo(this.fitPose(this.frameBox(target), p.az, p.el), animate ? 700 : 0)
    this.requestRender()
  }

  applyPreset(preset: ViewPreset, animate = true, target: FrameTarget = 'all') {
    const { az, el } = preset === 'pilot' ? this.seatedView() : PRESETS[preset]
    this.setView(az, el, target, animate)
  }

  /** az/el in degrees. */
  setView(azDeg: number, elDeg: number, target: FrameTarget = 'all', animate = true) {
    this.autoFrame = target
    this.placeShip()
    const pose = this.fitPose(this.frameBox(target), THREE.MathUtils.degToRad(azDeg), THREE.MathUtils.degToRad(elDeg))
    this.rig.moveTo(pose, animate ? 750 : 0)
    this.requestRender()
  }

  // ---------------------------------------------------------------- highlight / picking

  setSelected(ref: ControlRef | null) {
    this.selectedRef = ref
    this.applyHighlight()
  }

  /** Hover coming from outside (prop or callout). Pointer hover over the canvas wins. */
  setExternalHover(ref: ControlRef | null) {
    this.externalHover = ref
    this.applyHighlight()
  }

  /** Controls operated on the hardware right now (live input), with amount 0..1. */
  setLive(list: (ControlRef & { amount: number })[]) {
    this.liveRefs = list
    this.applyHighlight()
  }

  /** Controls with an input held but not just changed (calm outline). */
  setHeld(list: ControlRef[]) {
    this.heldRefs = list
    this.applyHighlight()
  }

  /** True when the control's anchor projects inside the viewport (with a margin) and in front of the camera. */
  isOnScreen(ref: ControlRef, marginPx = 40): boolean {
    const o = this.index.object(ref.deviceId, ref.controlId)
    if (!o) return false
    const cam = this.rig.camera
    cam.updateMatrixWorld()
    const v = o.getWorldPosition(new THREE.Vector3()).project(cam)
    if (v.z > 1 || v.z < -1) return false
    const x = ((v.x + 1) / 2) * this.width
    const y = ((1 - v.y) / 2) * this.height
    return x >= marginPx && x <= this.width - marginPx && y >= marginPx && y <= this.height - marginPx
  }

  get hovered(): ControlRef | null {
    return this.hoverRef ?? this.externalHover
  }

  private applyHighlight() {
    const h = this.hovered
    const ho = h ? (this.index.object(h.deviceId, h.controlId) ?? null) : null
    const s = this.selectedRef
    const so = s ? (this.index.object(s.deviceId, s.controlId) ?? null) : null
    // Controls on a model that moves its parts get a motion-first treatment (see Highlighter.set).
    const live: { obj: THREE.Object3D; amount: number; rig: boolean }[] = []
    for (const l of this.liveRefs) {
      const o = this.index.object(l.deviceId, l.controlId)
      if (o) live.push({ obj: o, amount: l.amount, rig: this.isRigged(l.deviceId) })
    }
    const held: { obj: THREE.Object3D; rig: boolean }[] = []
    for (const h of this.heldRefs) {
      const o = this.index.object(h.deviceId, h.controlId)
      if (o) held.push({ obj: o, rig: this.isRigged(h.deviceId) })
    }
    this.highlighter.set(ho, so, live, held)
    this.requestRender()
  }

  private toNdc(e: { clientX: number; clientY: number }) {
    const r = this.canvas.getBoundingClientRect()
    this.pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
  }

  private onRightDown(e: PointerEvent) {
    if (e.button !== 2 || e.target !== this.canvas || !this.cb.onActuate || this.actuating) return
    this.toNdc(e)
    const hit = this.index.pickToOperateAt(this.pointer, this.rig.camera)
    if (!hit) return
    const ref = hit.ref
    e.stopPropagation()
    e.preventDefault()
    this.canvas.style.cursor = 'grabbing'
    // The drag is followed on the window, so it carries on outside the canvas and always ends
    // with the right button coming up (or the window losing focus).
    const move = (ev: PointerEvent) => {
      const a = this.actuating
      if (!a || ev.pointerId !== a.pointerId) return
      this.cb.onActuate?.(a.ref, 'move', ev.clientX - a.x, ev.clientY - a.y)
    }
    const end = (ev: Event) => {
      const a = this.actuating
      if (!a) return
      if (ev.type === 'pointerup' && ((ev as PointerEvent).button !== 2 || (ev as PointerEvent).pointerId !== a.pointerId)) return
      this.actuating = null
      window.removeEventListener('pointermove', move, true)
      window.removeEventListener('pointerup', end, true)
      window.removeEventListener('pointercancel', end, true)
      window.removeEventListener('blur', end)
      this.canvas.style.cursor = this.hoverRef ? 'pointer' : ''
      // The browser's menu comes with the button's release (wherever it is let go): not this time.
      const noMenu = (m: Event) => m.preventDefault()
      window.addEventListener('contextmenu', noMenu, true)
      setTimeout(() => window.removeEventListener('contextmenu', noMenu, true), 400)
      this.cb.onActuate?.(a.ref, 'up', 0, 0)
    }
    const stop = () => end(new Event('cancel'))
    this.actuating = { ref, x: e.clientX, y: e.clientY, pointerId: e.pointerId, stop }
    window.addEventListener('pointermove', move, true)
    window.addEventListener('pointerup', end, true)
    window.addEventListener('pointercancel', end, true)
    window.addEventListener('blur', end)
    this.cb.onActuate(ref, 'down', 0, 0, { screen: this.screenDirs(ref, { object: hit.object, point: hit.point }) })
  }

  /**
   * Which way the grabbed part of a control moves on screen for each of its inputs (probe.ts),
   * posing the model and putting it back before the next frame. With no grab given (the operate
   * demo), the control's moving parts.
   */
  screenDirs(ref: ControlRef, grab?: { object: THREE.Object3D; point: THREE.Vector3 }): Record<string, ScreenDir> | undefined {
    const placed = this.placed.find((p) => p.deviceId === ref.deviceId)
    const control = placed?.entry.def.controls.find((c) => c.id === ref.controlId)
    const part = this.index.object(ref.deviceId, ref.controlId)
    if (!placed || !control || !part) return undefined
    const model = placed.entry.model
    const state = this.appliedInput.get(model) ?? null
    const out = probeScreenDirs({ model, def: placed.entry.def, control, state, grab, part, camera: this.rig.camera, width: this.width, height: this.height })
    this.requestRender()
    return out
  }

  private onPointerMove(e: PointerEvent) {
    this.pointerInside = true
    // Operating a control: hover stays where it is.
    if (this.actuating) return
    this.toNdc(e)
    if (this.down && Math.hypot(e.clientX - this.down.x, e.clientY - this.down.y) > CLICK_PX) this.down.moved = true
    // While dragging (orbit), do not change hover; pick at most once per frame otherwise.
    if (this.down?.moved) return
    if (!this.pickPending) {
      this.pickPending = true
      requestAnimationFrame(() => {
        this.pickPending = false
        if (this.disposed || !this.pointerInside || this.down?.moved) return
        this.setHoverFromPointer(this.index.pick(this.pointer, this.rig.camera))
      })
    }
  }

  private setHoverFromPointer(ref: ControlRef | null) {
    const same =
      ref === this.hoverRef ||
      (ref && this.hoverRef && ref.deviceId === this.hoverRef.deviceId && ref.controlId === this.hoverRef.controlId)
    if (same) return
    this.hoverRef = ref
    this.canvas.style.cursor = ref ? 'pointer' : ''
    this.applyHighlight()
    this.cb.onHover(ref)
  }

  private onPointerDown(e: PointerEvent) {
    if (e.button !== 0) return
    this.down = { x: e.clientX, y: e.clientY, t: performance.now(), moved: false }
    this.host.focus({ preventScroll: true })
  }

  private onPointerUp(e: PointerEvent) {
    const d = this.down
    this.down = null
    if (!d || e.button !== 0) return
    if (d.moved || performance.now() - d.t > CLICK_MS) return
    this.toNdc(e)
    const ref = this.index.pick(this.pointer, this.rig.camera)
    this.cb.onClick(ref)
  }

  private onDblClick(e: MouseEvent) {
    this.toNdc(e)
    const ref = this.index.pick(this.pointer, this.rig.camera)
    if (ref) this.frame(ref)
  }

  private onKey(e: KeyboardEvent) {
    if (e.key !== 'Escape' && e.target !== this.host && e.target !== this.canvas) return
    const step = THREE.MathUtils.degToRad(e.shiftKey ? 30 : 12)
    switch (e.key) {
      case 'ArrowLeft':
        this.nudge(-step, 0)
        break
      case 'ArrowRight':
        this.nudge(step, 0)
        break
      case 'ArrowUp':
        this.nudge(0, step)
        break
      case 'ArrowDown':
        this.nudge(0, -step)
        break
      case '+':
      case '=':
        this.nudge(0, 0, 0.82)
        break
      case '-':
      case '_':
        this.nudge(0, 0, 1 / 0.82)
        break
      case 'f':
      case 'F':
        this.frame(this.selectedRef ?? 'all')
        break
      case 'Escape':
        this.cb.onEscape()
        break
      default:
        return
    }
    e.preventDefault()
    this.requestRender()
  }

  private nudge(dAz: number, dEl: number, zoom = 1) {
    this.autoFrame = null
    this.rig.nudge(dAz, dEl, zoom)
  }

  // ---------------------------------------------------------------- loop

  /** `drawNow`: redraw before returning, so the cleared canvas is never painted empty. */
  private resize(drawNow: boolean) {
    const w = Math.max(1, this.host.clientWidth)
    const h = Math.max(1, this.host.clientHeight)
    if (w === this.width && h === this.height) return
    this.width = w
    this.height = h
    this.stage.renderer.setSize(w, h, false)
    this.rig.setAspect(w / h)
    this.highlighter.setViewport(w, h)
    this.onResize?.(w, h)
    // The room to spare changes with the window, and with it the size the ship can be.
    this.placeShip()
    // Keep an automatically framed view framed (until the user takes over the camera).
    if (this.autoFrame !== null && this.placed.length) {
      const p = this.rig.getPose()
      this.rig.moveTo(this.fitPose(this.frameBox(this.autoFrame), p.az, p.el), 0)
    }
    if (drawNow && !this.disposed) {
      if (this.raf) cancelAnimationFrame(this.raf)
      this.tick(performance.now())
    } else {
      this.requestRender()
    }
  }

  /** Called on container resize before re-framing (the component updates frameFracW here). */
  onResize: ((w: number, h: number) => void) | null = null

  requestRender() {
    if (this.raf || this.disposed) return
    this.raf = requestAnimationFrame((t) => this.tick(t))
  }

  /** Renders now (synchronously), e.g. right before reading pixels. */
  renderNow() {
    this.stage.renderer.render(this.stage.scene, this.rig.camera)
  }

  private tick(now: number) {
    this.raf = 0
    if (this.disposed) return
    const moving = this.rig.update(performance.now())
    // Pose parts first; the render then updates world matrices, so the overlay's projections,
    // occlusion raycasts and later picks all see the parts where they are drawn.
    const parts = this.stepParts(now)
    this.renderNow()
    this.cb.onFrame(this, now, moving || parts)
    if (moving || parts) this.requestRender()
  }

  dispose() {
    this.actuating?.stop()
    this.disposed = true
    if (this.raf) cancelAnimationFrame(this.raf)
    this.ro.disconnect()
    for (const c of this.cleanup) c()
    this.highlighter.dispose()
    for (const p of this.placed) this.restore(p)
    this.placed = []
    this.ship?.object.removeFromParent()
    this.ship = null
    this.rig.dispose()
    this.stage.dispose()
  }
}
