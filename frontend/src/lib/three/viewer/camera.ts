// Camera rig: perspective camera + damped OrbitControls + animated moves expressed as
// (target, azimuth, elevation, distance) so transitions orbit around the model instead of cutting
// through it.
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'

export type ViewPreset = 'pilot' | 'front' | 'top' | 'left' | 'right'

/** Azimuth 0 = behind the devices where the pilot sits (+Z), 90 = pilot's right (+X). Degrees. */
export const PRESETS: Record<ViewPreset, { az: number; el: number }> = {
  pilot: { az: -18, el: 32 },
  front: { az: 180, el: 12 },
  top: { az: 0, el: 88 },
  left: { az: -90, el: 14 },
  right: { az: 90, el: 14 },
}

export interface Pose {
  target: THREE.Vector3
  az: number // radians
  el: number // radians
  dist: number
}

export const MIN_EL = THREE.MathUtils.degToRad(-25)
export const MAX_EL = THREE.MathUtils.degToRad(88.5)

export const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2)

/** Shortest signed angle from a to b (radians). */
export function angleDelta(a: number, b: number): number {
  let d = (b - a) % (Math.PI * 2)
  if (d > Math.PI) d -= Math.PI * 2
  if (d < -Math.PI) d += Math.PI * 2
  return d
}

export function lerpPose(a: Pose, b: Pose, t: number, out: Pose): Pose {
  out.target.lerpVectors(a.target, b.target, t)
  out.az = a.az + angleDelta(a.az, b.az) * t
  out.el = a.el + (b.el - a.el) * t
  // Interpolate distance geometrically so zooms feel even.
  out.dist = a.dist * Math.pow(b.dist / a.dist, t)
  return out
}

/**
 * Distance at which a sphere of `radius` fits the viewport, given the vertical fov (degrees),
 * aspect, and the fraction of width/height the model may occupy.
 */
export function fitDistance(radius: number, fovDeg: number, aspect: number, fracW = 1, fracH = 1): number {
  const vf = THREE.MathUtils.degToRad(fovDeg) / 2
  const hf = Math.atan(Math.tan(vf) * aspect)
  const dv = radius / Math.sin(Math.atan(Math.tan(vf) * fracH))
  const dh = radius / Math.sin(Math.atan(Math.tan(hf) * fracW))
  return Math.max(dv, dh)
}

export class CameraRig {
  readonly camera: THREE.PerspectiveCamera
  readonly controls: OrbitControls
  private anim: { from: Pose; to: Pose; t0: number; dur: number } | null = null
  private tmp: Pose = { target: new THREE.Vector3(), az: 0, el: 0, dist: 1 }
  reducedMotion = false

  constructor(dom: HTMLElement) {
    this.camera = new THREE.PerspectiveCamera(32, 1, 0.05, 200)
    this.controls = new OrbitControls(this.camera, dom)
    const c = this.controls
    c.enableDamping = true
    c.dampingFactor = 0.09
    c.rotateSpeed = 0.75
    c.zoomSpeed = 0.9
    c.panSpeed = 0.8
    c.screenSpacePanning = true
    c.minDistance = 1.5
    c.maxDistance = 60
    c.minPolarAngle = Math.PI / 2 - MAX_EL
    c.maxPolarAngle = Math.PI / 2 - MIN_EL
    c.zoomToCursor = true
    c.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN }
    // Left drag turns the view, the wheel zooms, and a middle (wheel) drag pans, as in most 3D
    // tools. The right button pans too, except on a control, which it operates (engine.ts).
    c.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.PAN }
  }

  get animating() {
    return this.anim !== null
  }

  getPose(out: Pose = { target: new THREE.Vector3(), az: 0, el: 0, dist: 1 }): Pose {
    const off = new THREE.Vector3().subVectors(this.camera.position, this.controls.target)
    const s = new THREE.Spherical().setFromVector3(off)
    out.target.copy(this.controls.target)
    out.az = s.theta
    out.el = Math.PI / 2 - s.phi
    out.dist = s.radius
    return out
  }

  applyPose(p: Pose) {
    const el = THREE.MathUtils.clamp(p.el, MIN_EL, MAX_EL)
    const s = new THREE.Spherical(p.dist, Math.PI / 2 - el, p.az)
    this.controls.target.copy(p.target)
    this.camera.position.setFromSpherical(s).add(p.target)
    this.camera.lookAt(p.target)
  }

  /** Moves to a pose, animated unless reduced motion is on. */
  moveTo(to: Pose, dur = 650) {
    to.dist = THREE.MathUtils.clamp(to.dist, this.controls.minDistance, this.controls.maxDistance)
    if (this.reducedMotion || dur <= 0) {
      this.anim = null
      this.applyPose(to)
      this.controls.update()
      return
    }
    this.anim = { from: this.getPose(), to: { ...to, target: to.target.clone() }, t0: performance.now(), dur }
  }

  cancelAnimation() {
    this.anim = null
  }

  /** Advances animation/damping. Returns true while something is still moving. */
  update(now: number): boolean {
    if (this.anim) {
      const { from, to, t0, dur } = this.anim
      const t = Math.min(1, (now - t0) / dur)
      this.applyPose(lerpPose(from, to, easeInOutCubic(t), this.tmp))
      if (t >= 1) this.anim = null
      // Keep OrbitControls' internal state in sync without damping drift.
      const damp = this.controls.enableDamping
      this.controls.enableDamping = false
      this.controls.update()
      this.controls.enableDamping = damp
      return true
    }
    return this.controls.update()
  }

  setAspect(aspect: number) {
    this.camera.aspect = aspect
    this.camera.updateProjectionMatrix()
  }

  /** Rotates by deltas (radians) around the current target, e.g. from the keyboard. */
  nudge(dAz: number, dEl: number, zoom = 1) {
    const p = this.anim ? this.anim.to : this.getPose()
    this.moveTo({ target: p.target.clone(), az: p.az + dAz, el: p.el + dEl, dist: p.dist * zoom }, 220)
  }

  dispose() {
    this.controls.dispose()
  }
}
