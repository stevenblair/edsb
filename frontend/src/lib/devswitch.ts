// URL switches. Two are features anyone may use in a link: `sample` (open the bundled example)
// and `liveforce` (try another live input backend, e.g. `liveforce=gamepad`). Every other switch
// (simulated input, preset selections, scripted edits, opening a dialog, …) exists to reach a state
// for tests and screenshots. Those are honoured only where a developer is: the Vite dev server, or a
// page served from this machine (vite preview, a headless browser on a local build). On the hosted
// website they are ignored, so a crafted link cannot put edits into a visitor's bindings or leave a
// stored setting behind. The desktop app takes the same switches from EDHOTAS_DEV_PARAMS instead
// (see devParams in input/desktop.ts), which only someone at the machine can set.

const PUBLIC = new Set(['sample', 'liveforce'])

function isLocalHost(host: string): boolean {
  return host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host === '::1' || host.endsWith('.localhost')
}

/** Whether development switches in the page's address are honoured here. */
export function devSwitchesAllowed(
  loc: { hostname: string; protocol: string } | null = typeof location !== 'undefined' ? location : null,
  devServer: boolean = import.meta.env.DEV,
): boolean {
  if (devServer) return true
  if (!loc) return false
  // The packaged desktop app serves its page from wails://wails or http://wails.localhost: it has
  // no address bar, so nothing can arrive this way there, and EDHOTAS_DEV_PARAMS is its channel.
  if (loc.protocol !== 'http:' && loc.protocol !== 'https:') return false
  if (loc.hostname === 'wails.localhost') return false
  return isLocalHost(loc.hostname)
}

/** The page's query string as the app may read it: everything locally, only the public switches online. */
export function pageSwitches(search: string = typeof location !== 'undefined' ? location.search : '', allowed = devSwitchesAllowed()): URLSearchParams {
  const all = new URLSearchParams(search)
  if (allowed) return all
  const out = new URLSearchParams()
  for (const [k, v] of all) if (PUBLIC.has(k)) out.set(k, v)
  return out
}

/** The page's hash, for the few switches that can also be written there (`#siminput`); empty online. */
export function pageHash(hash: string = typeof location !== 'undefined' ? location.hash : '', allowed = devSwitchesAllowed()): string {
  return allowed || hash === '#sample' ? hash : ''
}
