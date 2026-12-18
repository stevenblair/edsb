// Control highlighting: an emissive tint on the control's own materials plus a screen-space
// silhouette outline. The outline works with stencil: the control's meshes write stencil = 1
// wherever they project (pass or depth-fail), then shell meshes expanded by N pixels in clip space
// draw only where the stencil is not 1, with no depth test. Result: a crisp constant-width ring
// around the whole control that also shows through the device when the control is hidden.
//
// Three states: hover (faint white), selected (amber) and live (cyan, the control is being operated
// on the hardware right now; strength follows how far an axis is moved). Live + selected keeps the
// amber ring outside the cyan glow.
import * as THREE from 'three'

export type HighlightKind = 'hover' | 'selected' | 'live' | 'liveSelected' | 'held' | 'liveRig' | 'liveRigSelected'
type ColorKind = 'hover' | 'selected' | 'live'

interface Layer {
  px: number
  opacity: number
  /** Opacity added at full live amount (live kinds only). */
  gain?: number
  color: ColorKind
}
interface Style {
  tint: number
  /** Tint added at full live amount. */
  tintGain?: number
  tintColor: ColorKind
  layers: Layer[]
}

/**
 * Emissive lift of a live control on a model whose parts move. 0 = none: even 0.12 turned the dark
 * hat caps of the real stick into flat cyan discs that hid their tilt, so the part is left exactly
 * as modelled and the callout + anchor ring carry the emphasis. Raise it here to bring a tint back.
 */
export const LIVE_RIG_TINT = 0

const STYLE: Record<HighlightKind, Style> = {
  // Live on a model that moves its parts: the motion is the feedback, so no outline and no glow
  // that would hide a button's travel or a hat's tilt.
  liveRig: { tint: LIVE_RIG_TINT, tintColor: 'live', layers: [] },
  hover: { tint: 0.14, tintColor: 'hover', layers: [{ px: 1.5, opacity: 0.7, color: 'hover' }] },
  selected: {
    tint: 0.4,
    tintColor: 'selected',
    layers: [
      { px: 2.2, opacity: 1, color: 'selected' },
      { px: 6.5, opacity: 0.2, color: 'selected' },
    ],
  },
  // Held but not just changed (a toggle resting in a position): a thin, calm neutral outline (the
  // live colour is kept for changes).
  held: { tint: 0, tintColor: 'hover', layers: [{ px: 1, opacity: 0.3, color: 'hover' }] },
  live: {
    tint: 0.3,
    tintGain: 0.45,
    tintColor: 'live',
    layers: [
      { px: 2, opacity: 0.6, gain: 0.4, color: 'live' },
      { px: 7.5, opacity: 0.12, gain: 0.22, color: 'live' },
    ],
  },
  // Selected and in use, on a model that moves its parts: the selected outline, in the live colour
  // its callout turns while it is in use. No fill: a cyan fill flattened dark hat caps into discs
  // that hid their tilt (see LIVE_RIG_TINT), so the outline carries the colour.
  liveRigSelected: {
    tint: 0,
    tintColor: 'live',
    layers: [
      { px: 2.2, opacity: 1, color: 'live' },
      { px: 6.5, opacity: 0.2, color: 'live' },
    ],
  },
  liveSelected: {
    tint: 0.3,
    tintGain: 0.45,
    tintColor: 'live',
    layers: [
      { px: 2, opacity: 0.65, gain: 0.35, color: 'live' },
      { px: 5, opacity: 0.85, color: 'selected' },
      { px: 9, opacity: 0.12, gain: 0.15, color: 'live' },
    ],
  },
}

/** One object to highlight; `amount` (0..1) only matters for the live kinds. */
export interface HighlightWant {
  obj: THREE.Object3D
  kind: HighlightKind
  amount?: number
}

interface SavedMat {
  mat: THREE.Material
  emissive?: THREE.Color
  emissiveIntensity?: number
  stencil: Pick<
    THREE.Material,
    'stencilWrite' | 'stencilRef' | 'stencilFunc' | 'stencilZPass' | 'stencilZFail' | 'stencilFail'
  >
}

interface Applied {
  obj: THREE.Object3D
  kind: HighlightKind
  amount: number
  mats: SavedMat[]
  shells: { mesh: THREE.Mesh; layer: Layer }[]
}

const shellVertex = /* glsl */ `
  uniform vec3 uCenter;
  uniform float uPx;
  uniform vec2 uViewport;
  void main() {
    vec3 d = position - uCenter;
    vec3 n = dot(d, d) > 1e-10 ? normalize(d) : normal;
    vec4 clip = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    vec3 nv = normalMatrix * n;
    float l = length(nv.xy);
    vec2 dir = l > 1e-5 ? nv.xy / l : vec2(0.0);
    clip.xy += dir * uPx * 2.0 / uViewport * clip.w;
    gl_Position = clip;
  }`

const shellFragment = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  void main() {
    gl_FragColor = vec4(uColor, uOpacity);
    #include <colorspace_fragment>
  }`

/**
 * A control that is most of its device (a mouse's body is its "movement" control) asks for a
 * gentler tint with `userData.hvTintScale` (0..1) on its object: the outline still marks it, but
 * the whole device is not flooded with the highlight colour.
 */
export const TINT_SCALE_KEY = 'hvTintScale'

function tintScale(obj?: THREE.Object3D): number {
  const v = obj?.userData[TINT_SCALE_KEY]
  return typeof v === 'number' && v >= 0 && v <= 1 ? v : 1
}

function meshesOf(obj: THREE.Object3D): THREE.Mesh[] {
  const out: THREE.Mesh[] = []
  obj.traverse((o) => {
    const m = o as THREE.Mesh
    if (m.isMesh && !m.userData.__hvShell) out.push(m)
  })
  return out
}

export class Highlighter {
  private applied: Applied[] = []
  /** Materials owned by an applied entry (a material is tinted by at most one entry). */
  private owner = new Map<THREE.Material, Applied>()
  private viewport = new THREE.Vector2(1, 1)
  private colors: Record<ColorKind, THREE.Color> = {
    selected: new THREE.Color(0xff8a1f),
    hover: new THREE.Color(0xdfe8f5),
    live: new THREE.Color(0x5ce1ff),
  }

  setViewport(w: number, h: number) {
    this.viewport.set(w, h)
    for (const a of this.applied)
      for (const s of a.shells) ((s.mesh.material as THREE.ShaderMaterial).uniforms.uViewport.value as THREE.Vector2).set(w, h)
  }

  setColor(kind: ColorKind, c: THREE.ColorRepresentation) {
    this.colors[kind].set(c)
  }

  /**
   * Sets the highlighted objects. Same object as both hovered and selected = selected style.
   * `rig: true` marks a control whose part physically moves with the hardware: live is then only
   * a faint tint (no outline), live + selected is the selected style in the live colour, and held
   * draws nothing.
   */
  set(
    hover: THREE.Object3D | null,
    selected: THREE.Object3D | null,
    live: { obj: THREE.Object3D; amount: number; rig?: boolean }[] = [],
    held: { obj: THREE.Object3D; rig?: boolean }[] = [],
  ) {
    const want: HighlightWant[] = []
    const liveObjs = new Set(live.map((l) => l.obj))
    for (const l of live) {
      if (l.rig) {
        if (l.obj === selected) want.push({ obj: l.obj, kind: 'liveRigSelected' })
        else if (LIVE_RIG_TINT > 0) want.push({ obj: l.obj, kind: 'liveRig' })
      }
      else want.push({ obj: l.obj, kind: l.obj === selected ? 'liveSelected' : 'live', amount: l.amount })
    }
    if (selected && !liveObjs.has(selected)) want.push({ obj: selected, kind: 'selected' })
    if (hover && hover !== selected && !liveObjs.has(hover)) want.push({ obj: hover, kind: 'hover' })
    for (const h of held) if (!h.rig && h.obj !== selected && h.obj !== hover && !liveObjs.has(h.obj)) want.push({ obj: h.obj, kind: 'held' })
    this.setMany(want)
  }

  /**
   * Incremental: entries whose object and kind are unchanged stay applied (a changed live amount is
   * updated in place); only the differences are removed or added. Returns true if anything changed.
   */
  setMany(want: HighlightWant[]): boolean {
    const keep = new Set<Applied>()
    const add: HighlightWant[] = []
    let changed = false
    for (const w of want) {
      const a = this.applied.find((x) => x.obj === w.obj && x.kind === w.kind && !keep.has(x))
      if (a) {
        keep.add(a)
        const amt = w.amount ?? 1
        if (a.amount !== amt) {
          this.updateAmount(a, amt)
          changed = true
        }
      } else add.push(w)
    }
    for (const a of this.applied)
      if (!keep.has(a)) {
        this.remove(a)
        changed = true
      }
    this.applied = this.applied.filter((a) => keep.has(a))
    for (const w of add) this.applied.push(this.apply(w.obj, w.kind, w.amount ?? 1))
    return changed || add.length > 0
  }

  private tintFor(style: Style, amount: number, obj?: THREE.Object3D): number {
    return (style.tint + (style.tintGain ?? 0) * amount) * tintScale(obj)
  }

  private updateAmount(a: Applied, amount: number) {
    a.amount = amount
    const style = STYLE[a.kind]
    for (const s of a.mats) if (s.emissive) (s.mat as THREE.MeshStandardMaterial).emissiveIntensity = this.tintFor(style, amount, a.obj)
    for (const s of a.shells)
      (s.mesh.material as THREE.ShaderMaterial).uniforms.uOpacity.value = s.layer.opacity + (s.layer.gain ?? 0) * amount
  }

  private apply(obj: THREE.Object3D, kind: HighlightKind, amount: number): Applied {
    const style = STYLE[kind]
    const applied: Applied = { obj, kind, amount, mats: [], shells: [] }
    const seen = new Set<THREE.Material>()
    for (const mesh of meshesOf(obj)) {
      const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
      for (const mat of list) {
        if (seen.has(mat) || this.owner.has(mat)) continue
        seen.add(mat)
        this.owner.set(mat, applied)
        const saved: SavedMat = {
          mat,
          stencil: {
            stencilWrite: mat.stencilWrite,
            stencilRef: mat.stencilRef,
            stencilFunc: mat.stencilFunc,
            stencilZPass: mat.stencilZPass,
            stencilZFail: mat.stencilZFail,
            stencilFail: mat.stencilFail,
          },
        }
        const em = mat as THREE.MeshStandardMaterial
        if (em.emissive) {
          saved.emissive = em.emissive.clone()
          saved.emissiveIntensity = em.emissiveIntensity
          em.emissive.copy(this.colors[style.tintColor])
          em.emissiveIntensity = this.tintFor(style, amount, obj)
        }
        mat.stencilWrite = true
        mat.stencilRef = 1
        mat.stencilFunc = THREE.AlwaysStencilFunc
        mat.stencilZPass = THREE.ReplaceStencilOp
        mat.stencilZFail = THREE.ReplaceStencilOp
        mat.stencilFail = THREE.ReplaceStencilOp
        applied.mats.push(saved)
      }
      const geo = mesh.geometry
      if (!geo.boundingSphere) geo.computeBoundingSphere()
      const center = geo.boundingSphere ? geo.boundingSphere.center.clone() : new THREE.Vector3()
      style.layers.forEach((layer, i) => {
        const m = new THREE.ShaderMaterial({
          uniforms: {
            uCenter: { value: center },
            uPx: { value: layer.px },
            uViewport: { value: this.viewport.clone() },
            uColor: { value: this.colors[layer.color].clone() },
            uOpacity: { value: layer.opacity + (layer.gain ?? 0) * amount },
          },
          vertexShader: shellVertex,
          fragmentShader: shellFragment,
          transparent: true,
          depthTest: false,
          depthWrite: false,
          side: THREE.DoubleSide,
          stencilWrite: true,
          stencilRef: 1,
          stencilFunc: THREE.NotEqualStencilFunc,
          stencilZPass: THREE.KeepStencilOp,
          stencilZFail: THREE.KeepStencilOp,
          stencilFail: THREE.KeepStencilOp,
          toneMapped: false,
        })
        const shell = new THREE.Mesh(geo, m)
        shell.userData.__hvShell = true
        shell.raycast = () => {}
        shell.renderOrder = 20 - i
        shell.frustumCulled = false
        mesh.add(shell)
        applied.shells.push({ mesh: shell, layer })
      })
    }
    return applied
  }

  private remove(a: Applied) {
    for (const s of a.mats) {
      Object.assign(s.mat, s.stencil)
      const em = s.mat as THREE.MeshStandardMaterial
      if (s.emissive) em.emissive.copy(s.emissive)
      if (s.emissiveIntensity !== undefined) em.emissiveIntensity = s.emissiveIntensity
      if (this.owner.get(s.mat) === a) this.owner.delete(s.mat)
    }
    for (const sh of a.shells) {
      sh.mesh.removeFromParent()
      ;(sh.mesh.material as THREE.Material).dispose()
    }
  }

  clear() {
    for (const a of this.applied) this.remove(a)
    this.applied = []
    this.owner.clear()
  }

  dispose() {
    this.clear()
  }
}
