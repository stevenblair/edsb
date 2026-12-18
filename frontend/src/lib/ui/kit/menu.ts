// One entry of a MenuButton's menu.
export interface MenuItem {
  id: string
  label: string
  /** Shown faint on the right: a shortcut key or a short hint. */
  note?: string
  /** A single key that picks the item while the menu is open (letters either case). */
  key?: string
  /** Makes it one choice of a radio group: true for the current one. Omit for a plain command. */
  checked?: boolean
  /** Draw a dividing line above this item. */
  separator?: boolean
  disabled?: boolean
  /** Tooltip. */
  title?: string
}

/**
 * Where keyboard focus goes from item `i` of `n` on `key` (ArrowDown/Up wrap, Home, End), skipping
 * the indices `skip` rejects. Returns -1 when the key does not move focus or nothing can take it.
 */
export function menuStep(key: string, i: number, n: number, skip: (j: number) => boolean = () => false): number {
  if (n <= 0) return -1
  const first = () => {
    for (let j = 0; j < n; j++) if (!skip(j)) return j
    return -1
  }
  const last = () => {
    for (let j = n - 1; j >= 0; j--) if (!skip(j)) return j
    return -1
  }
  if (key === 'Home') return first()
  if (key === 'End') return last()
  if (key !== 'ArrowDown' && key !== 'ArrowUp') return -1
  const d = key === 'ArrowDown' ? 1 : -1
  if (i < 0) return d > 0 ? first() : last()
  for (let k = 1; k <= n; k++) {
    const j = (((i + d * k) % n) + n) % n
    if (!skip(j)) return j
  }
  return -1
}
