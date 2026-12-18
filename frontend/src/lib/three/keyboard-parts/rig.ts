// What moves and lights on the keyboard model: a held key travels down into the plate and its
// legend goes to the live colour; the app's tones colour the legends of bound keys and dim the rest.
// All amounts live in RIG.
import * as THREE from 'three'
import type { DeviceInputState, LabelTone } from '../types'
import { COLOR, KEY } from './plan'
import type { KeyPart } from './keys'

export const RIG = {
  /** Scissor travel of a held key (mm, along the plate's normal). */
  travel: KEY.travel,
  /** Easing time constant (s): about 95 % of the way after 3 tau = 60 ms. */
  tau: 0.02,
  /** A press this close to its target (0..1) snaps to it. */
  eps: 0.002,
  /** Brightness of the glow round a fully held key (0..1). */
  glow: 0.85,
}

const LIVE = new THREE.Color(COLOR.live)

export interface KeyRig {
  setInput(state: DeviceInputState | null): void
  update(dt: number): boolean
  setTones(tones: Readonly<Record<string, LabelTone>>): void
}

export function createKeyRig(parts: readonly KeyPart[]): KeyRig {
  const n = parts.length
  /** How far down each key is, 0..1. */
  const press = new Float32Array(n)
  const target = new Uint8Array(n)
  /** Legend colour when the key is up. */
  const base = parts.map(() => new THREE.Color(COLOR.legend))
  const bound = new Uint8Array(n)
  /** Indices still easing (each at most once). */
  const moving: number[] = []
  const queued = new Uint8Array(n)

  const apply = (i: number): void => {
    const k = parts[i]
    const p = press[i]
    k.group.position.y = k.restY - p * RIG.travel
    k.legendMat.color.copy(base[i]).lerp(LIVE, p)
    if (k.markOnly) k.legend.visible = bound[i] === 1 || p > 0
    k.glow.visible = p > 0
    k.glowMat.opacity = p * RIG.glow
  }

  return {
    setInput(state) {
      for (let i = 0; i < n; i++) {
        const ed = parts[i].spec.ed
        const t = state && ed !== null && state.keys.has(ed) ? 1 : 0
        if (t === target[i]) continue
        target[i] = t
        if (!queued[i]) {
          queued[i] = 1
          moving.push(i)
        }
      }
    },

    update(dt) {
      if (moving.length === 0) return false
      const k = dt > 0 ? 1 - Math.exp(-dt / RIG.tau) : 0
      for (let m = moving.length - 1; m >= 0; m--) {
        const i = moving[m]
        const t = target[i]
        let p = press[i] + (t - press[i]) * k
        if (Math.abs(t - p) <= RIG.eps) {
          p = t
          queued[i] = 0
          moving[m] = moving[moving.length - 1]
          moving.pop()
        }
        press[i] = p
        apply(i)
        parts[i].group.updateMatrixWorld(true)
      }
      return moving.length > 0
    },

    setTones(tones) {
      for (let i = 0; i < n; i++) {
        const tone = tones[parts[i].spec.id]
        bound[i] = tone ? 1 : 0
        base[i].set(tone ? (COLOR.tone[tone] ?? COLOR.tone.none) : COLOR.unbound)
        apply(i)
      }
    },
  }
}
