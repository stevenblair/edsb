// Lights on the device models, shown as the Lights and vibration settings set them on the real
// devices (devctl/plan.ts): a lens that is its plain moulded self when off and pure emitted colour,
// with a soft halo, when lit.
import * as THREE from 'three'
import type { LightLook } from './types'

/** Blink periods in seconds (half on, half off), roughly as the VKB stick shows them. */
export const BLINK: Record<'slow' | 'fast' | 'flash', number> = { slow: 1.0, fast: 0.5, flash: 0.2 }

/** Whether a light set to `look` is lit at time `t` (seconds). 'own' is for the caller to decide. */
export function lookLit(look: LightLook, t: number): boolean {
  if (look === 'on') return true
  if (look === 'off' || look === 'own') return false
  const p = BLINK[look]
  return t % p < p / 2
}

export const blinks = (look: LightLook) => look === 'slow' || look === 'fast' || look === 'flash'

/**
 * The colour a lit lens is drawn in. A real LED at a low level still reads as plainly lit, while
 * the same colour drawn flat on screen would look nearly black: so the brightest channel is
 * lifted to at least 35%, keeping the hue and the order of brightness between settings.
 */
export function ledDisplayColor(hex: string): THREE.Color {
  const c = new THREE.Color(hex)
  const s = { r: 0, g: 0, b: 0 }
  c.getRGB(s, THREE.SRGBColorSpace)
  const max = Math.max(s.r, s.g, s.b)
  if (max <= 0) return c.setRGB(0, 0, 0)
  const k = (0.35 + 0.65 * max) / max
  return new THREE.Color().setRGB(Math.min(1, s.r * k), Math.min(1, s.g * k), Math.min(1, s.b * k), THREE.SRGBColorSpace)
}

/**
 * One LED lens on a model. It takes its own copy of the mesh's material; `set(null)` puts back the
 * lens as modelled, `set(colour)` lights it. The halo is a flat glow in front of the lens.
 */
export class Lamp {
  readonly mat: THREE.MeshStandardMaterial
  readonly halo: THREE.Mesh
  private readonly off: { color: THREE.Color; emissive: THREE.Color; intensity: number; toneMapped: boolean }
  private lit: string | null = null

  constructor(mesh: THREE.Mesh, halo: { geo: THREE.BufferGeometry; at: THREE.Vector3; rotation?: THREE.Euler; name?: string; opacity?: number }) {
    this.mat = (mesh.material as THREE.MeshStandardMaterial).clone()
    mesh.material = this.mat
    this.off = { color: this.mat.color.clone(), emissive: this.mat.emissive.clone(), intensity: this.mat.emissiveIntensity, toneMapped: this.mat.toneMapped }
    this.halo = new THREE.Mesh(
      halo.geo,
      new THREE.MeshBasicMaterial({ transparent: true, opacity: halo.opacity ?? 0.45, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
    )
    this.halo.name = halo.name ?? `${mesh.name}-halo`
    this.halo.position.copy(halo.at)
    if (halo.rotation) this.halo.rotation.copy(halo.rotation)
    this.halo.visible = false
    this.halo.raycast = () => {}
    mesh.add(this.halo)
  }

  /** Lens look when unlit, replacing the modelled one (e.g. a dark red lens for a red LED). */
  setOffLook(color: number, emissive = 0x000000, intensity = 0) {
    this.off.color.setHex(color)
    this.off.emissive.setHex(emissive)
    this.off.intensity = intensity
    if (this.lit === null) this.apply(null)
  }

  /** Light the lens in `color` ("#rrggbb", or a THREE colour), or put it out with null. True if that changed anything. */
  set(color: string | null): boolean {
    if (color === this.lit) return false
    this.lit = color
    this.apply(color)
    return true
  }

  get isLit(): boolean {
    return this.lit !== null
  }

  private apply(color: string | null) {
    const m = this.mat
    if (color === null) {
      m.color.copy(this.off.color)
      m.emissive.copy(this.off.emissive)
      m.emissiveIntensity = this.off.intensity
      m.toneMapped = this.off.toneMapped
      this.halo.visible = false
    } else {
      // Lit: no reflected light at all, only the emitted colour, and no tone mapping, so it stays
      // saturated instead of washing out.
      const c = ledDisplayColor(color)
      m.color.setHex(0x000000)
      m.emissive.copy(c)
      m.emissiveIntensity = 1
      m.toneMapped = false
      ;(this.halo.material as THREE.MeshBasicMaterial).color.copy(c)
      this.halo.visible = true
    }
    m.needsUpdate = true
  }
}
