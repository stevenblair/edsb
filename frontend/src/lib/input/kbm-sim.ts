// A scripted keyboard and mouse, for development, demos and verifying a packaged build:
// `?simkbm=1` plays a loop, `?simkbm=hold` holds one moment still (for a screenshot). In the
// desktop app the same switches come from EDHOTAS_DEV_PARAMS (see devParams in ./desktop.ts).
//
// The script is played as key, button, wheel and movement events into a real KbmCapture through a
// stand-in window and document, so everything after it (trackers, models, the ship, the monitor,
// the trace) runs exactly as it does for a real capture. The player's own keyboard and mouse are
// not read, except that Esc ends the demonstration like it ends a capture.
import { KbmCapture, type KbmEnv } from './kbm'

type Step = [atMs: number, type: string, props: Record<string, unknown>]

const key = (at: number, ms: number, code: string): Step[] => [
  [at, 'keydown', { code }],
  [at + ms, 'keyup', { code }],
]
const click = (at: number, ms: number, button: number): Step[] => [
  [at, 'mousedown', { button }],
  [at + ms, 'mouseup', { button }],
]
/** A sweep of the mouse: `px` per event, every 30 ms. */
const sweep = (at: number, ms: number, dx: number, dy: number): Step[] => {
  const out: Step[] = []
  for (let t = 0; t < ms; t += 30) out.push([at + t, 'mousemove', { movementX: dx, movementY: dy }])
  return out
}

export const KBM_LOOP_MS = 12000

/** One pass of the demonstration: fly on the keys, fire, roll the wheel, sweep the mouse. */
export const KBM_SCRIPT: readonly Step[] = [
  ...key(400, 1200, 'KeyW'),
  ...key(1900, 800, 'KeyA'),
  ...key(3000, 1100, 'ShiftLeft'),
  ...key(3200, 700, 'KeyD'),
  ...click(4400, 600, 0),
  [5300, 'wheel', { deltaY: -100 }] as Step,
  [5600, 'wheel', { deltaY: -100 }] as Step,
  ...sweep(6200, 700, 9, 0),
  ...sweep(7300, 700, -6, -8),
  ...click(8400, 500, 2),
  ...key(9200, 600, 'Space'),
  ...key(10000, 300, 'KeyL'),
  ...key(10600, 500, 'Numpad8'),
].sort((a, b) => a[0] - b[0])

/** The still moment: these stay held (and the mouse stays pushed to the right). */
export const KBM_HOLD: readonly Step[] = [
  [0, 'keydown', { code: 'KeyW' }],
  [0, 'keydown', { code: 'ShiftLeft' }],
  [0, 'keydown', { code: 'Space' }],
  [0, 'keydown', { code: 'Numpad8' }],
  [0, 'mousedown', { button: 0 }],
]

export interface KbmSim {
  /** The capture the script plays into; hand it to LiveInput.startKbm with `view` as the lock target. */
  capture: KbmCapture
  view: EventTarget & { requestPointerLock(): Promise<void> }
  /** Start playing (after the capture has started). Stops by itself when the capture ends. */
  play(): void
}

export function createKbmSim(hold = false): KbmSim {
  const win = new EventTarget()
  const doc = Object.assign(new EventTarget(), {
    pointerLockElement: null as unknown,
    visibilityState: 'visible',
    exitPointerLock() {
      doc.pointerLockElement = null
    },
  })
  const view = Object.assign(new EventTarget(), {
    requestPointerLock() {
      doc.pointerLockElement = view
      doc.dispatchEvent(new Event('pointerlockchange'))
      return Promise.resolve()
    },
  })
  const env: KbmEnv = {
    win,
    doc,
    now: () => performance.now(),
    frame: (cb) => void setTimeout(cb, 16),
  }
  const capture = new KbmCapture(env)
  const fire = ([, type, props]: Step) => win.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), props))

  let timer: ReturnType<typeof setTimeout> | null = null
  let offEsc: (() => void) | null = null
  const stop = () => {
    if (timer) clearTimeout(timer)
    timer = null
    offEsc?.()
    offEsc = null
  }
  capture.onEnd(stop)

  function play() {
    stop()
    // The player's Esc ends the demonstration, as it ends a capture.
    if (typeof window !== 'undefined') {
      const onKey = (e: KeyboardEvent) => {
        if (e.code === 'Escape') capture.stop('escape')
      }
      window.addEventListener('keydown', onKey, true)
      offEsc = () => window.removeEventListener('keydown', onKey, true)
    }
    if (hold) {
      for (const s of KBM_HOLD) fire(s)
      // Keep the virtual stick pushed over: it would spring back otherwise.
      const push = () => {
        fire([0, 'mousemove', { movementX: 40, movementY: 0 }])
        timer = setTimeout(push, 60)
      }
      push()
      return
    }
    let i = 0
    let t0 = performance.now()
    const next = () => {
      const t = performance.now() - t0
      while (i < KBM_SCRIPT.length && KBM_SCRIPT[i][0] <= t) fire(KBM_SCRIPT[i++])
      if (i >= KBM_SCRIPT.length && t >= KBM_LOOP_MS) {
        i = 0
        t0 = performance.now()
      }
      const due = i < KBM_SCRIPT.length ? KBM_SCRIPT[i][0] - (performance.now() - t0) : KBM_LOOP_MS - t
      timer = setTimeout(next, Math.max(8, due))
    }
    next()
  }

  return { capture, view, play }
}
