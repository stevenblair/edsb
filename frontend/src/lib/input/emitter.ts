// Tiny shared plumbing for capture sources.
import type { InputSnapshot, InputStatus } from './types'

export class Listeners<T> {
  private set = new Set<(v: T) => void>()
  add(cb: (v: T) => void): () => void {
    this.set.add(cb)
    return () => this.set.delete(cb)
  }
  emit(v: T): void {
    for (const cb of this.set) {
      try {
        cb(v)
      } catch (e) {
        console.error('input listener failed', e)
      }
    }
  }
}

/** Base for sources: listener sets for snapshots and status. */
export class SourceEvents {
  readonly snapshots = new Listeners<InputSnapshot>()
  readonly statuses = new Listeners<InputStatus>()
  onSnapshot(cb: (s: InputSnapshot) => void): () => void {
    return this.snapshots.add(cb)
  }
  onStatus(cb: (s: InputStatus) => void): () => void {
    return this.statuses.add(cb)
  }
}

/** "231D0200" -> { vendorId: 0x231d, productId: 0x0200 }, or null when it is not 8 hex digits. */
export function vidPid(edId: string): { vendorId: number; productId: number } | null {
  if (!/^[0-9a-f]{8}$/i.test(edId)) return null
  return { vendorId: parseInt(edId.slice(0, 4), 16), productId: parseInt(edId.slice(4), 16) }
}

/** ED id from numeric vendor/product ids: (0x231d, 0x0200) -> "231D0200". */
export function edIdOf(vendorId: number, productId: number): string {
  const h = (n: number) => n.toString(16).padStart(4, '0')
  return `${h(vendorId)}${h(productId)}`.toUpperCase()
}

export const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now())
