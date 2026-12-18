// The desktop app's window is frameless (main.go): the top bar is its title bar. Wails' runtime
// script then treats the outermost few pixels of the window as resize handles, and it does so even
// while the window is maximised, so a click at the screen edge (the top bar's buttons, Close in the
// top-right corner) started a resize instead of reaching the button. A maximised window cannot be
// resized, so the handles are off while it is maximised. Wails turns them on itself once the page
// has loaded, so its flag is wrapped rather than set once.

import { diag } from '../input/desktop'

/** Whether the window is maximised (WindowControls keeps it up to date); the top bar reads it. */
export const windowState = $state({ maximised: false })

interface WailsFlags {
  enableResize?: boolean
  resizeEdge?: string
  defaultCursor?: string | null
}

function flags(): WailsFlags | null {
  const w = (globalThis as { wails?: { flags?: WailsFlags } }).wails
  return w?.flags ?? null
}

let installed = false

/** Wrap Wails' resize flag so it reads "off" while the window is maximised. Safe to call more than once. */
export function guardResizeEdges(): void {
  const f = flags()
  if (!f || installed) return
  installed = true
  let wanted = !!f.enableResize
  Object.defineProperty(f, 'enableResize', {
    configurable: true,
    enumerable: true,
    get: () => wanted && !windowState.maximised,
    set: (v: boolean) => {
      wanted = !!v
    },
  })
}

/** Record whether the window is maximised; when it is, any resize edge already under the mouse is dropped. */
export function setMaximised(maximised: boolean): void {
  const changed = windowState.maximised !== maximised
  windowState.maximised = maximised
  const f = flags()
  if (changed && f) diag(`window ${maximised ? 'maximised' : 'restored'}: resize edges ${f.enableResize ? 'on' : 'off'}`)
  if (maximised && f?.resizeEdge) {
    // Wails' script stops tracking the edges once they are off, so clear its last one and the cursor.
    f.resizeEdge = undefined
    document.documentElement.style.cursor = f.defaultCursor ?? ''
  }
}
