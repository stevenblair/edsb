// Edge resizing for the desktop window, which has no native frame (the app's top bar is the
// title bar). The Wails runtime has its own edge detection, but it uses a 6 px band and sets the
// cursor on <html> only, so any element with its own cursor (buttons, the 3D view, scroll areas)
// hides the resize cursor and the band is easy to miss. This replaces it:
//   - a wider band, with larger corner zones;
//   - the resize cursor is forced over whatever is underneath;
//   - the press is taken before anything else sees it, so the 3D view does not start orbiting;
//   - nothing happens while the window is maximised.
import { WindowIsMaximised } from '../../../wailsjs/runtime/runtime'
import { diag } from '../input/desktop'

/** Width of the resize band along each edge, in CSS pixels. */
export const EDGE = 8
/** How far along an edge the diagonal (corner) zone extends. */
export const CORNER = 18

export type ResizeEdge =
  | ''
  | 'n-resize'
  | 's-resize'
  | 'e-resize'
  | 'w-resize'
  | 'ne-resize'
  | 'nw-resize'
  | 'se-resize'
  | 'sw-resize'

/** Pure: which edge (if any) the point is on, for a window of the given client size. */
export function edgeAt(x: number, y: number, width: number, height: number, edge = EDGE, corner = CORNER): ResizeEdge {
  const left = x < edge
  const right = x >= width - edge
  const top = y < edge
  const bottom = y >= height - edge
  if (!left && !right && !top && !bottom) return ''
  const nearLeft = x < corner
  const nearRight = x >= width - corner
  const nearTop = y < corner
  const nearBottom = y >= height - corner
  if ((top && nearLeft) || (left && nearTop)) return 'nw-resize'
  if ((top && nearRight) || (right && nearTop)) return 'ne-resize'
  if ((bottom && nearLeft) || (left && nearBottom)) return 'sw-resize'
  if ((bottom && nearRight) || (right && nearBottom)) return 'se-resize'
  if (top) return 'n-resize'
  if (bottom) return 's-resize'
  if (left) return 'w-resize'
  return 'e-resize'
}

interface WailsWindow {
  WailsInvoke?: (msg: string) => void
  wails?: { flags?: { enableResize?: boolean; resizeEdge?: string | undefined } }
}

/** Install on the desktop app. Returns a function that removes it. No-op outside Wails. */
export function installFramelessResize(): () => void {
  const w = window as unknown as WailsWindow
  if (typeof w.WailsInvoke !== 'function') return () => {}
  const root = document.documentElement
  let current: ResizeEdge = ''
  let maximised = false

  const set = (e: ResizeEdge) => {
    if (e === current) return
    current = e
    if (e) {
      root.style.setProperty('--resize-cursor', e)
      root.setAttribute('data-resize', e)
    } else {
      root.removeAttribute('data-resize')
      root.style.removeProperty('--resize-cursor')
    }
  }

  /** Keep the runtime's own (thinner, cursor-less) handling switched off. */
  const quietRuntime = () => {
    const flags = w.wails?.flags
    if (!flags) return
    if (flags.enableResize) flags.enableResize = false
    if (flags.resizeEdge !== undefined) flags.resizeEdge = undefined
    if (root.style.cursor) root.style.cursor = ''
  }

  const syncMaximised = () => {
    WindowIsMaximised()
      .then((v) => {
        maximised = v
        if (v) set('')
      })
      .catch(() => {})
  }

  const onMove = (e: PointerEvent) => {
    quietRuntime()
    if (maximised || e.buttons !== 0) {
      if (e.buttons === 0) set('')
      return
    }
    set(edgeAt(e.clientX, e.clientY, window.innerWidth, window.innerHeight))
  }

  const onDown = (e: PointerEvent) => {
    if (!current || e.button !== 0 || maximised) return
    // Take the press: nothing underneath should react, and the OS takes over the drag.
    e.preventDefault()
    e.stopImmediatePropagation()
    diag(`window resize started from the ${current} edge`)
    w.WailsInvoke!(`resize:${current}`)
  }

  const onLeave = () => set('')

  window.addEventListener('pointermove', onMove, { capture: true, passive: true })
  window.addEventListener('pointerdown', onDown, { capture: true })
  document.addEventListener('pointerleave', onLeave)
  window.addEventListener('blur', onLeave)
  window.addEventListener('resize', syncMaximised)
  quietRuntime()
  syncMaximised()
  diag(`edge resize installed: ${EDGE}px band, ${CORNER}px corners, runtime handler off`)

  return () => {
    window.removeEventListener('pointermove', onMove, { capture: true })
    window.removeEventListener('pointerdown', onDown, { capture: true })
    document.removeEventListener('pointerleave', onLeave)
    window.removeEventListener('blur', onLeave)
    window.removeEventListener('resize', syncMaximised)
    set('')
  }
}
