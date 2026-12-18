// Small display formatters shared by the dialogs and panels. Pure; no Svelte.

/** Where the game keeps its bindings, as typed into a folder picker's address bar. */
export const BINDINGS_PATH = '%LOCALAPPDATA%\\Frontier Developments\\Elite Dangerous\\Options\\Bindings'

/** "1 change", "3 changes". `many` defaults to one + "s". */
export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`
}

/** 0 B, 812 B, 4.2 KB, 1.3 MB. Binary units, labelled the way Windows Explorer does. */
export function formatBytes(n: number): string {
  if (!Number.isFinite(n) || n < 0) return '—'
  if (n < 1024) return `${Math.round(n)} B`
  const units = ['KB', 'MB', 'GB', 'TB']
  let v = n / 1024
  let i = 0
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024
    i++
  }
  return `${v >= 100 ? Math.round(v) : +v.toFixed(1)} ${units[i]}`
}

function toTime(d: string | Date | number): number {
  return d instanceof Date ? d.getTime() : typeof d === 'number' ? d : Date.parse(d)
}

/** "just now", "5 min ago", "3 h ago", "yesterday", "4 days ago", "2 weeks ago", "5 months ago". */
export function relativeAge(when: string | Date | number, now: number = Date.now()): string {
  const t = toTime(when)
  if (!Number.isFinite(t)) return ''
  const s = Math.round((now - t) / 1000)
  if (s < 45) return 'just now'
  const min = Math.round(s / 60)
  if (min < 60) return `${min} min ago`
  const h = Math.round(min / 60)
  if (h < 24) return `${h} h ago`
  const days = Math.round(h / 24)
  if (days === 1) return 'yesterday'
  if (days < 14) return `${days} days ago`
  if (days < 60) return `${Math.round(days / 7)} weeks ago`
  if (days < 365) return `${Math.round(days / 30)} months ago`
  const y = Math.round(days / 365)
  return y === 1 ? '1 year ago' : `${y} years ago`
}

/** Local date and time, e.g. "11 Nov 2026, 01:45". Empty for an unparseable date. */
export function formatDateTime(when: string | Date | number, locale?: string): string {
  const t = toTime(when)
  if (!Number.isFinite(t)) return ''
  return new Date(t).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' })
}

/** Player-facing wording for a BackupInfo.reason. */
export function reasonLabel(reason: string): string {
  switch (reason) {
    case 'manual':
      return 'Manual'
    case 'auto-apply':
      return 'Before apply'
    case 'auto-restore':
      return 'Before restore'
    default:
      return reason ? reason.replace(/[-_]/g, ' ') : 'Manual'
  }
}

/** Copy text to the clipboard; resolves false when the browser refuses (caller then selects it). */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (typeof navigator === 'undefined' || !navigator.clipboard) return false
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}
