// Keyboard and mouse capture from the page's own events. The same code serves the website and the
// desktop app (its window is a web view, so the same events arrive there).
//
// Nothing is read until `start`. While a capture is on, key and mouse events are taken before the
// rest of the page sees them (no shortcut fires, nothing is typed, no link is followed), and in
// the full mode the pointer is locked to the 3D view so the mouse can travel without leaving it.
// Esc always releases; so does the browser ending the pointer lock, the window losing focus and
// the page being hidden. A release lets go of everything that was held.
//
// Two modes:
//   'full'  keyboard, mouse buttons, wheel and movement, with the pointer locked
//   'keys'  keyboard only, the pointer stays free (used to take one key for "press to assign",
//           and as the fallback when the browser refuses the pointer lock)
//
// The mouse reports as a virtual stick, the way the game flies with it: movement pushes the
// Mouse_XAxis / Mouse_YAxis position, which springs back to the centre when the mouse stops.
// The wheel is an axis that sits at +1 / -1 for a moment per notch (ED binds it as
// Pos_Mouse_ZAxis / Neg_Mouse_ZAxis).
import { Listeners } from './emitter'
import { KEYBOARD_DEVICE, MOUSE_BUTTON_KEYS, MOUSE_DEVICE, MOUSE_WHEEL, MOUSE_X, MOUSE_Y, edKeyForCode } from './kbm-keys'
import type { InputSnapshot } from './types'
import { isTypingTarget } from '../ui/shell-util/misc'

export type KbmMode = 'full' | 'keys'
/** Why a capture ended. */
export type KbmEnd = 'escape' | 'pointer' | 'blur' | 'hidden' | 'stopped'

/** Pointer travel (CSS px) that pushes the virtual stick from the centre to its limit. */
export const MOUSE_TRAVEL_PX = 120
/** The virtual stick springs back with this time constant (seconds). */
export const MOUSE_RETURN_S = 0.25
/** Below this the stick is at the centre. */
export const MOUSE_CENTRE_EPS = 0.004
/** The wheel axis stays deflected this long after a notch (ms). */
export const WHEEL_HOLD_MS = 140

/** What the capture needs from the browser; replaced in tests. */
export interface KbmEnv {
  /** Receives key and mouse events (the window). */
  win: EventTarget
  /** The document: pointer-lock state and its events, visibility. */
  doc: EventTarget & { pointerLockElement?: unknown; exitPointerLock?: () => void; visibilityState?: string }
  now(): number
  /** Run `cb` on the next frame. */
  frame(cb: () => void): void
  /** Character typed by each character key (KeyboardEvent.code), when the browser can tell. */
  layout?(): Promise<{ get(code: string): string | undefined } | null>
  /** True for a target the player is typing into ('keys' mode leaves those keys alone). */
  isTyping?(target: EventTarget | null): boolean
}

interface KeyEv extends Event {
  code?: string
  repeat?: boolean
}
interface MouseEv extends Event {
  button?: number
  movementX?: number
  movementY?: number
  deltaY?: number
}

export function browserEnv(): KbmEnv {
  const nav = navigator as Navigator & { keyboard?: { getLayoutMap?: () => Promise<{ get(code: string): string | undefined }> } }
  return {
    win: window,
    doc: document,
    now: () => performance.now(),
    frame: (cb) => {
      // rAF does not run while the page is not painting; releases must still be processed then.
      let done = false
      const run = () => {
        if (done) return
        done = true
        cb()
      }
      requestAnimationFrame(run)
      setTimeout(run, 50)
    },
    layout: async () => {
      try {
        return (await nav.keyboard?.getLayoutMap?.()) ?? null
      } catch {
        return null
      }
    },
    isTyping: isTypingTarget,
  }
}

export interface KbmStartOptions {
  mode?: KbmMode
  /** Element to lock the pointer to ('full' mode). */
  lockTarget?: (EventTarget & { requestPointerLock?: () => unknown }) | null
}

export class KbmCapture {
  private readonly snapshots = new Listeners<InputSnapshot>()
  private readonly ends = new Listeners<KbmEnd>()
  private env: KbmEnv | null
  private offs: (() => void)[] = []
  private _mode: KbmMode | null = null
  private lockTarget: KbmStartOptions['lockTarget'] = null
  /** The pointer lock has been seen active during this capture (so losing it ends the capture). */
  private locked = false
  private layout: { get(code: string): string | undefined } | null = null
  private layoutAsked = false

  // Held inputs, as ED keys. `codes` remembers which ED key each physical key went down as, so the
  // release matches even if the layout answer arrived in between.
  private codes = new Map<string, string>()
  private buttons = new Set<string>()
  private x = 0
  private y = 0
  private wheel = 0
  private wheelUntil = 0
  private lastFrame = 0
  private ticking = false
  private sentAxes = ''

  constructor(env?: KbmEnv) {
    this.env = env ?? null
  }

  /** The capture in progress, or null. */
  get mode(): KbmMode | null {
    return this._mode
  }

  get pointerLocked(): boolean {
    return this.locked
  }

  onSnapshot(cb: (s: InputSnapshot) => void): () => void {
    return this.snapshots.add(cb)
  }

  /** Called once per capture when it ends, after the all-released snapshots. */
  onEnd(cb: (why: KbmEnd) => void): () => void {
    return this.ends.add(cb)
  }

  /**
   * Begin capturing. Call from a click or key press: the browser only locks the pointer on the
   * player's own action. Resolves to the mode actually running ('keys' when the pointer could not
   * be locked), or null when capture is not possible here.
   */
  async start(opts: KbmStartOptions = {}): Promise<KbmMode | null> {
    if (!this.env) {
      if (typeof window === 'undefined' || typeof document === 'undefined') return null
      this.env = browserEnv()
    }
    const env = this.env
    if (this._mode) this.stop('stopped')
    let mode: KbmMode = opts.mode ?? 'full'
    this.lockTarget = mode === 'full' ? (opts.lockTarget ?? null) : null
    if (mode === 'full' && typeof this.lockTarget?.requestPointerLock !== 'function') mode = 'keys'
    this._mode = mode
    this.locked = false
    this.reset()
    this.listen(env)
    // The first snapshot of a device is its resting state: send it before anything is pressed.
    this.emitKeyboard()
    if (mode === 'full') this.emitMouse(true)
    if (!this.layoutAsked && env.layout) {
      this.layoutAsked = true
      void env.layout().then((l) => (this.layout = l))
    }
    if (mode === 'full') {
      const ok = await this.requestLock()
      // Ended (Esc, blur) while the browser was deciding.
      if (this._mode !== 'full') return this._mode
      if (!ok) this.demote()
    }
    return this._mode
  }

  /** Release the capture: everything held is let go and the pointer is freed. */
  stop(why: KbmEnd = 'stopped'): void {
    if (!this._mode) return
    const wasFull = this._mode === 'full'
    this._mode = null
    for (const off of this.offs.splice(0)) off()
    this.reset()
    this.emitKeyboard()
    if (wasFull) this.emitMouse(true)
    const env = this.env
    if (env && this.lockTarget && env.doc.pointerLockElement === this.lockTarget) {
      try {
        env.doc.exitPointerLock?.()
      } catch {
        // Already gone.
      }
    }
    this.locked = false
    this.lockTarget = null
    this.ends.emit(why)
  }

  private reset(): void {
    this.codes.clear()
    this.buttons.clear()
    this.x = this.y = this.wheel = 0
    this.wheelUntil = 0
    this.lastFrame = 0
    this.sentAxes = ''
  }

  private async requestLock(): Promise<boolean> {
    const env = this.env!
    const el = this.lockTarget
    if (!el?.requestPointerLock) return false
    try {
      // Newer browsers return a promise; older ones return nothing and report through events.
      await el.requestPointerLock()
    } catch {
      return false
    }
    if (env.doc.pointerLockElement === el) this.locked = true
    return true
  }

  // ---------------------------------------------------------------- events

  private listen(env: KbmEnv): void {
    const on = (t: EventTarget, type: string, fn: (e: Event) => void, opts: AddEventListenerOptions = {}) => {
      const o = { capture: true, ...opts }
      t.addEventListener(type, fn, o)
      this.offs.push(() => t.removeEventListener(type, fn, o))
    }
    on(env.win, 'keydown', (e) => this.onKey(e as KeyEv, true))
    on(env.win, 'keyup', (e) => this.onKey(e as KeyEv, false))
    on(env.win, 'blur', (e) => {
      // Only the window itself losing focus, not a field inside it.
      if (e.target === env.win) this.stop('blur')
    })
    on(env.doc, 'visibilitychange', () => {
      if (env.doc.visibilityState === 'hidden') this.stop('hidden')
    })
    if (this._mode !== 'full') return
    on(env.win, 'mousedown', (e) => this.onButton(e as MouseEv, true))
    on(env.win, 'mouseup', (e) => this.onButton(e as MouseEv, false))
    on(env.win, 'mousemove', (e) => this.onMove(e as MouseEv))
    on(env.win, 'wheel', (e) => this.onWheel(e as MouseEv), { passive: false })
    // Nothing a click would normally do happens while captured (menus, links, back / forward).
    for (const type of ['click', 'dblclick', 'auxclick', 'contextmenu', 'pointerdown', 'pointerup']) on(env.win, type, (e) => this.swallow(e))
    on(env.doc, 'pointerlockchange', () => {
      if (env.doc.pointerLockElement === this.lockTarget) this.locked = true
      else if (this.locked) this.stop('pointer')
    })
    on(env.doc, 'pointerlockerror', () => {
      // No lock: carry on with the keyboard alone, with the pointer free for the page.
      if (this._mode === 'full' && !this.locked) this.demote()
    })
  }

  /** 'full' could not lock the pointer: keep the keyboard, give the mouse back to the page. */
  private demote(): void {
    const env = this.env!
    this._mode = 'keys'
    for (const off of this.offs.splice(0)) off()
    this.buttons.clear()
    this.x = this.y = this.wheel = 0
    this.emitMouse(true)
    this.listen(env)
  }

  private swallow(e: Event): void {
    e.preventDefault()
    e.stopImmediatePropagation()
  }

  private onKey(e: KeyEv, down: boolean): void {
    const code = e.code ?? ''
    if (code === 'Escape') {
      this.swallow(e)
      if (down) this.stop('escape')
      return
    }
    // 'keys' mode leaves typing alone (a search box, a number field).
    if (this._mode === 'keys' && this.env?.isTyping?.(e.target)) return
    this.swallow(e)
    if (down) {
      if (e.repeat || this.codes.has(code)) return
      const key = edKeyForCode(code, this.layout)
      if (!key) return
      this.codes.set(code, key)
    } else if (!this.codes.delete(code)) return
    this.emitKeyboard()
  }

  private onButton(e: MouseEv, down: boolean): void {
    this.swallow(e)
    const key = MOUSE_BUTTON_KEYS[e.button ?? -1]
    if (!key) return
    if (down === this.buttons.has(key)) return
    if (down) this.buttons.add(key)
    else this.buttons.delete(key)
    this.emitMouse(true)
  }

  private onMove(e: MouseEv): void {
    // Without the lock the pointer is just crossing the page.
    if (!this.locked) return
    const clamp = (v: number) => (v > 1 ? 1 : v < -1 ? -1 : v)
    this.x = clamp(this.x + (e.movementX ?? 0) / MOUSE_TRAVEL_PX)
    this.y = clamp(this.y + (e.movementY ?? 0) / MOUSE_TRAVEL_PX)
    this.tick()
  }

  private onWheel(e: MouseEv): void {
    this.swallow(e)
    const dy = e.deltaY ?? 0
    if (!dy) return
    // Rolled away from the player (scrolling up) is ED's positive direction.
    this.wheel = dy < 0 ? 1 : -1
    this.wheelUntil = this.env!.now() + WHEEL_HOLD_MS
    this.emitMouse(true)
    this.tick()
  }

  // ---------------------------------------------------------------- mouse axes

  /** Keep stepping while the virtual stick is off centre or the wheel is deflected. */
  private tick(): void {
    if (this.ticking || !this._mode) return
    this.ticking = true
    this.env!.frame(() => {
      this.ticking = false
      if (this._mode !== 'full') return
      this.step(this.env!.now())
      if (this.x || this.y || this.wheel) this.tick()
      else this.lastFrame = 0
    })
  }

  /** Advance the spring-back and the wheel hold to `now`, and report. Public for tests. */
  step(now: number): void {
    const dt = this.lastFrame ? Math.min(0.1, Math.max(0, (now - this.lastFrame) / 1000)) : 0
    this.lastFrame = now
    const k = Math.exp(-dt / MOUSE_RETURN_S)
    const settle = (v: number) => {
      const n = v * k
      return Math.abs(n) < MOUSE_CENTRE_EPS ? 0 : n
    }
    this.x = settle(this.x)
    this.y = settle(this.y)
    if (this.wheel && now >= this.wheelUntil) this.wheel = 0
    this.emitMouse(false)
  }

  // ---------------------------------------------------------------- snapshots

  private emitKeyboard(): void {
    this.snapshots.emit({
      device: KEYBOARD_DEVICE,
      buttons: [],
      axes: {},
      pov: [],
      keys: [...new Set(this.codes.values())].sort(),
      t: this.env?.now() ?? 0,
    })
  }

  private emitMouse(force: boolean): void {
    const r = (v: number) => Math.round(v * 1000) / 1000
    const axes = { [MOUSE_X]: r(this.x), [MOUSE_Y]: r(this.y), [MOUSE_WHEEL]: this.wheel }
    const sig = `${axes[MOUSE_X]},${axes[MOUSE_Y]},${axes[MOUSE_WHEEL]}`
    if (!force && sig === this.sentAxes) return
    this.sentAxes = sig
    this.snapshots.emit({
      device: MOUSE_DEVICE,
      buttons: [],
      axes,
      pov: [],
      keys: [...this.buttons].sort(),
      t: this.env?.now() ?? 0,
    })
  }
}
