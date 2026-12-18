// Small pure helpers for the shell.

/**
 * Vendor/product ids from a browser Gamepad.id, lower-case hex, or null. Chromium reports
 * "VKB-Sim Gladiator (Vendor: 231d Product: 0200)"; Firefox "231d-0200-VKB-Sim Gladiator".
 */
export function parseGamepadId(id: string): { vendor: string; product: string } | null {
  let m = /vendor:\s*([0-9a-f]{4})\b.*?product:\s*([0-9a-f]{4})\b/i.exec(id)
  if (m) return { vendor: m[1].toLowerCase(), product: m[2].toLowerCase() }
  m = /^([0-9a-f]{4})-([0-9a-f]{4})-/i.exec(id)
  if (m) return { vendor: m[1].toLowerCase(), product: m[2].toLowerCase() }
  return null
}

/** ED device id ("231D0200") from vendor/product hex. */
export function edDeviceId(vendor: string, product: string): string {
  return `${vendor}${product}`.toUpperCase()
}

/** "ed-sidebinder-ship-2026-11-11-0145.png" */
export function snapshotFileName(contextLabel: string, when: Date = new Date()): string {
  const slug = contextLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'view'
  const p = (n: number) => String(n).padStart(2, '0')
  const stamp = `${when.getFullYear()}-${p(when.getMonth() + 1)}-${p(when.getDate())}-${p(when.getHours())}${p(when.getMinutes())}`
  return `ed-sidebinder-${slug}-${stamp}.png`
}

/** True when a keyboard event target is a text field (where shortcuts must not fire). */
export function isTypingTarget(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null
  if (!el || typeof el.tagName !== 'string') return false
  if (el.isContentEditable) return true
  const tag = el.tagName
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true
  if (tag !== 'INPUT') return false
  const type = ((el as HTMLInputElement).type || 'text').toLowerCase()
  return !['button', 'checkbox', 'radio', 'range', 'submit', 'reset', 'color', 'file'].includes(type)
}

/** Next index for list keyboard navigation (clamped, Home/End aware). -1 when the key is not a nav key. */
export function navIndex(key: string, current: number, count: number, page = 10): number {
  if (count <= 0) return -1
  const last = count - 1
  switch (key) {
    case 'ArrowDown':
      return current < 0 ? 0 : Math.min(last, current + 1)
    case 'ArrowUp':
      return current < 0 ? last : Math.max(0, current - 1)
    case 'Home':
      return 0
    case 'End':
      return last
    case 'PageDown':
      return Math.min(last, Math.max(0, current) + page)
    case 'PageUp':
      return Math.max(0, current - page)
    default:
      return -1
  }
}
