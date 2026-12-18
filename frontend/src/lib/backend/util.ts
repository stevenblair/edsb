import type { BindsFileInfo, BindsListing } from './types'

const BINDS_RE = /^(.+)\.(\d+)\.(\d+)\.binds$/i
const START_RE = /^StartPreset(?:\.(\d+))?\.start$/i

/** Parse "Custom.4.2.binds" -> preset/major/minor. Null for anything else (incl. *.backup). */
export function parseBindsName(name: string): { preset: string; major: number; minor: number } | null {
  const m = BINDS_RE.exec(name)
  if (!m) return null
  return { preset: m[1], major: Number(m[2]), minor: Number(m[3]) }
}

/** Pick the StartPreset file the game uses: the highest numbered one. */
export function pickStartPresetFile(names: string[]): string | null {
  let best: string | null = null
  let bestN = -1
  for (const n of names) {
    const m = START_RE.exec(n)
    if (!m) continue
    const v = m[1] ? Number(m[1]) : 0
    if (v > bestN) {
      bestN = v
      best = n
    }
  }
  return best
}

export function parseStartPreset(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0)
}

/** The file the game will load: highest version of the Ship category's preset. */
export function pickActive(files: BindsFileInfo[], startPreset: string[]): string {
  const preset = startPreset.length >= 4 ? startPreset[1] : startPreset[0]
  const candidates = preset ? files.filter((f) => f.preset === preset) : files
  const pool = candidates.length > 0 || preset ? candidates : files
  let best: BindsFileInfo | null = null
  for (const f of pool) {
    if (!best || f.major > best.major || (f.major === best.major && f.minor > best.minor)) best = f
  }
  return best?.name ?? ''
}

export function makeListing(dir: string, files: BindsFileInfo[], startPreset: string[]): BindsListing {
  const sorted = [...files].sort((a, b) => a.preset.localeCompare(b.preset) || b.major - a.major || b.minor - a.minor)
  return { dir, files: sorted, startPreset, active: pickActive(sorted, startPreset) }
}

export function slugify(label: string): string {
  return label
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
}

/** "2026-11-11_014500" in local time, optionally with "_label-slug". */
export function backupId(now: Date, label: string): string {
  const p = (n: number) => String(n).padStart(2, '0')
  const stamp = `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}_${p(now.getHours())}${p(now.getMinutes())}${p(now.getSeconds())}`
  const slug = slugify(label)
  return slug ? `${stamp}_${slug}` : stamp
}

/** Never reuse an existing name: append _2, _3... */
export function uniqueName(wanted: string, taken: Set<string>): string {
  if (!taken.has(wanted)) return wanted
  for (let i = 2; ; i++) {
    const candidate = `${wanted}_${i}`
    if (!taken.has(candidate)) return candidate
  }
}

export function isSafeBindsName(name: string): boolean {
  return /^[\w .()\-]+\.binds$/.test(name) && !name.includes('..')
}

export function isSafeDeviceId(id: string): boolean {
  return /^[A-Za-z0-9_\-]+$/.test(id)
}

/** Trigger a browser download of text or bytes. */
export function downloadBlob(name: string, data: BlobPart, type = 'application/octet-stream'): void {
  const url = URL.createObjectURL(new Blob([data], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
