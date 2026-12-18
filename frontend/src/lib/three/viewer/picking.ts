// Hit-testing: resolve a raycast hit to a registered control by walking up parents, and test
// whether a control's anchor is visible from the camera.
import * as THREE from 'three'

export interface ControlRef {
  deviceId: string
  controlId: string
}

export const selKey = (deviceId: string, controlId: string) => `${deviceId}/${controlId}`

export class ControlIndex {
  private byObject = new Map<THREE.Object3D, ControlRef>()
  private byKey = new Map<string, THREE.Object3D>()
  /** Parts that operate a control with the right mouse button (DeviceModel.handles). */
  private byHandle = new Map<THREE.Object3D, ControlRef>()
  private roots: THREE.Object3D[] = []
  private ray = new THREE.Raycaster()
  private hits: THREE.Intersection[] = []

  set(devices: { deviceId: string; root: THREE.Object3D; controls: Record<string, THREE.Object3D>; handles?: Record<string, THREE.Object3D[]> }[]) {
    this.byObject.clear()
    this.byKey.clear()
    this.byHandle.clear()
    for (const d of devices)
      for (const [controlId, objs] of Object.entries(d.handles ?? {})) for (const o of objs) this.byHandle.set(o, { deviceId: d.deviceId, controlId })
    this.roots = devices.map((d) => d.root)
    for (const d of devices)
      for (const [controlId, obj] of Object.entries(d.controls)) {
        this.byObject.set(obj, { deviceId: d.deviceId, controlId })
        this.byKey.set(selKey(d.deviceId, controlId), obj)
      }
  }

  object(deviceId: string, controlId: string): THREE.Object3D | undefined {
    return this.byKey.get(selKey(deviceId, controlId))
  }

  /** Nearest registered ancestor (or self) of a hit object. */
  resolve(o: THREE.Object3D | null): ControlRef | null {
    for (let n = o; n; n = n.parent) {
      const r = this.byObject.get(n)
      if (r) return r
    }
    return null
  }

  private firstHit(): THREE.Intersection | null {
    this.hits.length = 0
    this.ray.intersectObjects(this.roots, true, this.hits)
    for (const h of this.hits) if (h.object.visible && (h.object as THREE.Mesh).isMesh) return h
    return null
  }

  /**
   * What the right mouse button operates at a viewport point (NDC): the control there, or the
   * control whose handle it is (the stick's grip, a throttle handle). The nearest wins, so a
   * button on the grip is that button.
   */
  pickToOperate(ndc: THREE.Vector2, camera: THREE.Camera): ControlRef | null {
    return this.pickToOperateAt(ndc, camera)?.ref ?? null
  }

  /** As pickToOperate, with the mesh hit and the point on it (world). */
  pickToOperateAt(ndc: THREE.Vector2, camera: THREE.Camera): { ref: ControlRef; object: THREE.Object3D; point: THREE.Vector3 } | null {
    this.ray.setFromCamera(ndc, camera)
    const h = this.firstHit()
    for (let n: THREE.Object3D | null = h?.object ?? null; n; n = n.parent) {
      const r = this.byObject.get(n) ?? this.byHandle.get(n)
      if (r) return { ref: r, object: h!.object, point: h!.point.clone() }
    }
    return null
  }

  /** Control under a viewport point given in NDC. Body parts in front of a control block it. */
  pick(ndc: THREE.Vector2, camera: THREE.Camera): ControlRef | null {
    this.ray.setFromCamera(ndc, camera)
    const h = this.firstHit()
    return h ? this.resolve(h.object) : null
  }

  /**
   * True when something other than the control itself sits between the camera and the anchor
   * (anchor behind the device or on a face turned away).
   */
  occluded(anchor: THREE.Vector3, ref: ControlRef, camera: THREE.Camera, tolerance = 0.05): boolean {
    const origin = camera.position
    const dir = new THREE.Vector3().subVectors(anchor, origin)
    const dist = dir.length()
    if (dist < 1e-6) return false
    this.ray.set(origin, dir.divideScalar(dist))
    this.ray.far = dist - tolerance
    this.hits.length = 0
    this.ray.intersectObjects(this.roots, true, this.hits)
    this.ray.far = Infinity
    for (const h of this.hits) {
      if (!h.object.visible || !(h.object as THREE.Mesh).isMesh) continue
      const r = this.resolve(h.object)
      if (r && r.deviceId === ref.deviceId && r.controlId === ref.controlId) continue
      return true
    }
    return false
  }
}
