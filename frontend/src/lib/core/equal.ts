import type { ActionState, ButtonBinding, KeyRef } from './types'

/** Structural equality over plain data; object keys whose value is undefined count as absent. */
export function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) {
    return typeof a === 'number' && typeof b === 'number' && Number.isNaN(a) && Number.isNaN(b)
  }
  if (Array.isArray(a) !== Array.isArray(b)) return false
  if (Array.isArray(a)) {
    const bb = b as unknown[]
    return a.length === bb.length && a.every((v, i) => deepEqual(v, bb[i]))
  }
  const ao = a as Record<string, unknown>
  const bo = b as Record<string, unknown>
  const keys = new Set([...Object.keys(ao), ...Object.keys(bo)])
  for (const k of keys) if (!deepEqual(ao[k], bo[k])) return false
  return true
}

export function actionEquals(a: ActionState | undefined, b: ActionState | undefined): boolean {
  return deepEqual(a, b)
}

export function bindingEquals(a: ButtonBinding | KeyRef | null, b: ButtonBinding | KeyRef | null): boolean {
  return deepEqual(a, b)
}
