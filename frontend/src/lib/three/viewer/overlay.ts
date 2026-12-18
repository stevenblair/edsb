// Callout overlay driver. The Svelte component renders the callout buttons, leader paths and
// dots once per label set; this class runs once per rendered frame: project anchors, run the pure
// layout, then write transforms / attributes only where they changed. No DOM creation and no
// layout reads per frame (sizes are measured only when the callout set or mode changes).
import * as THREE from 'three'
import type { LabelTone } from '../types'
import type { ViewerEngine } from './engine'
import { layoutCallouts, type LayoutResult, type Side } from './layout'
import { selKey, type ControlRef } from './picking'

export interface CalloutLine {
  glyph?: string
  text: string
  tone: LabelTone
  change?: 'added' | 'removed'
}

export interface CalloutData {
  key: string
  deviceId: string
  controlId: string
  /** What the callout says: the control's short name where it has one (DeviceControl.short). */
  title: string
  /** The control's full name, for the tooltip and screen readers. Absent: the same as the title. */
  name?: string
  lines: CalloutLine[]
  /** Part of a previewed change: always shown, and marked. */
  changed?: boolean
}

/** Exact box heights (the component applies them inline so CSS and layout always agree). */
export const BOX = {
  border: 1,
  padTop: 4,
  padBottom: 5,
  titleH: 16,
  rowH: 20,
  compactH: 26,
}
export function calloutHeight(lines: number, compact: boolean): number {
  if (compact) return BOX.compactH
  return BOX.border * 2 + BOX.padTop + BOX.padBottom + BOX.titleH + lines * BOX.rowH
}

export interface CalloutRefs {
  el: HTMLElement
  path: SVGPathElement
  dot: SVGCircleElement
  /** Ring around the anchor, styled visible only while the control is live (follows the dot). */
  halo?: SVGCircleElement
}

interface Entry {
  data: CalloutData
  refs: CalloutRefs
  ref: ControlRef
  wFull: number
  wCompact: number
  // Last written state, to skip redundant DOM writes.
  tf: string
  d: string
  dot: string
  shown: boolean
  occ: boolean
  maxW: string
  compact: boolean
  h: number
}

export interface OverlayHints {
  left: HTMLElement
  right: HTMLElement
}

export interface OverlayRings {
  selected: SVGCircleElement
  hover: SVGCircleElement
}

const OCCLUSION_MS = 110
const v = new THREE.Vector3()
const rv = new THREE.Vector3()

export class CalloutOverlay {
  private entries: Entry[] = []
  /** Device ids whose bounds drive side split and column hugging. */
  focusDevices: string[] | null = null
  selectedKey: string | null = null
  hoveredKey: string | null = null
  /** Callout keys of controls being operated on the hardware right now (kept on screen). */
  liveKeys: ReadonlySet<string> = new Set()
  /**
   * Callout keys of controls being pressed: buttons, hats, keys and switches (buttons still held
   * down included). Each opens in full like the selected one, so holding several shows what each
   * of them does.
   */
  pressedKeys: ReadonlySet<string> = new Set()
  /** Max widths of compact boxes (must match the CSS). */
  compactMaxW = 264
  compactTitleMaxW = 108
  hints: OverlayHints | null = null
  rings: OverlayRings | null = null
  /** Reserved band at the top (toolbar). */
  insetTop = 54
  /** Reserved band at the bottom (whatever the host lays over the view's bottom edge). */
  insetBottom = 14
  /**
   * Callouts are single lines (title, first action, "+N"); the selected, the hovered and every
   * pressed one open in full. Off: every box is full while there is room (a layout preview, a
   * saved image).
   */
  compactByDefault = true
  private prevSide = new Map<string, Side>()
  private prevCompact = new Set<string>()
  private occluded = new Set<string>()
  private lastOcc = -Infinity
  private hintState = { left: '', right: '' }
  private ringState = { selected: '', hover: '' }
  private last: { layout: LayoutResult; anchors: Map<string, { x: number; y: number }>; items: Entry[] } | null = null
  private forceOcclusion = true

  setEntries(list: { data: CalloutData; refs: CalloutRefs }[]) {
    const old = new Map(this.entries.map((e) => [e.data.key, e]))
    this.entries = list.map(({ data, refs }) => {
      const prev = old.get(data.key)
      const same = prev && prev.refs.el === refs.el
      return {
        data,
        refs,
        ref: { deviceId: data.deviceId, controlId: data.controlId },
        wFull: same ? prev.wFull : 160,
        wCompact: same ? prev.wCompact : 140,
        tf: same ? prev.tf : '',
        d: same ? prev.d : '',
        dot: same ? prev.dot : '',
        shown: same ? prev.shown : false, // elements are created with class 'off'
        occ: same ? prev.occ : false,
        maxW: same ? prev.maxW : '',
        compact: same ? prev.compact : false,
        h: same ? prev.h : -1,
      }
    })
    this.forceOcclusion = true
  }

  /**
   * Reads full and compact box widths in one pass (boxes are briefly switched to full layout).
   * Call after the DOM for the current entries is in place; never per frame.
   */
  measure() {
    for (const e of this.entries) {
      if (e.maxW) e.refs.el.style.maxWidth = ''
      if (e.compact) e.refs.el.classList.remove('cmp')
    }
    for (const e of this.entries) {
      const el = e.refs.el
      e.wFull = Math.ceil(el.offsetWidth) || e.wFull
      const title = el.querySelector<HTMLElement>('.title')
      const row = el.querySelector<HTMLElement>('.row')
      const tw = Math.min(title ? title.offsetWidth : 60, this.compactTitleMaxW)
      const rw = row ? row.offsetWidth : 0
      const more = e.data.lines.length > 1 ? 7 + 9 + 7 * String(e.data.lines.length - 1).length : 0
      // border + padding + title + gap + first row + "+N"
      e.wCompact = Math.ceil(Math.min(this.compactMaxW, 2 + 16 + tw + (rw ? 7 + rw : 0) + more))
    }
    for (const e of this.entries) {
      if (e.maxW) e.refs.el.style.maxWidth = e.maxW
      if (e.compact) e.refs.el.classList.add('cmp')
    }
  }

  invalidateOcclusion() {
    this.forceOcclusion = true
  }

  private priority(e: Entry): number {
    if (e.data.key === this.selectedKey) return 1000
    if (e.data.key === this.hoveredKey) return 500
    if (this.liveKeys.has(e.data.key) || this.pressedKeys.has(e.data.key)) return 800
    return e.data.lines.length ? 10 + Math.min(e.data.lines.length, 5) : 1
  }

  update(engine: ViewerEngine, now: number, moving: boolean) {
    const cam = engine.rig.camera
    const W = engine.width
    const H = engine.height
    cam.updateMatrixWorld()

    // Projected model bounds (focused devices).
    const rect = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity }
    const centre = new THREE.Vector3()
    let n = 0
    for (const d of engine.devices) {
      if (this.focusDevices && !this.focusDevices.includes(d.deviceId)) continue
      const b = d.box
      if (b.isEmpty()) continue
      for (let i = 0; i < 8; i++) {
        v.set(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).project(cam)
        if (v.z > 1) continue
        const sx = ((v.x + 1) / 2) * W
        const sy = ((1 - v.y) / 2) * H
        rect.minX = Math.min(rect.minX, sx)
        rect.maxX = Math.max(rect.maxX, sx)
        rect.minY = Math.min(rect.minY, sy)
        rect.maxY = Math.max(rect.maxY, sy)
      }
      centre.add(b.getCenter(v))
      n++
    }
    let centerX = W / 2
    if (n) {
      centre.divideScalar(n).project(cam)
      centerX = THREE.MathUtils.clamp(((centre.x + 1) / 2) * W, W * 0.2, W * 0.8)
    }
    const model = Number.isFinite(rect.minX)
      ? {
          minX: Math.max(0, rect.minX),
          maxX: Math.min(W, rect.maxX),
          minY: Math.max(0, rect.minY),
          maxY: Math.min(H, rect.maxY),
        }
      : null

    // Occlusion, throttled while moving, exact once the camera rests.
    const doOcc = this.forceOcclusion || !moving || now - this.lastOcc > OCCLUSION_MS
    if (doOcc) {
      this.lastOcc = now
      this.forceOcclusion = false
      this.occluded.clear()
    }

    const anchors = new Map<string, { x: number; y: number }>()
    const project = (ref: ControlRef, key: string) => {
      const o = engine.index.object(ref.deviceId, ref.controlId)
      if (!o) return null
      o.getWorldPosition(v)
      if (doOcc && engine.index.occluded(v, ref, cam)) this.occluded.add(key)
      v.project(cam)
      if (v.z > 1 || v.z < -1) return null
      const p = { x: ((v.x + 1) / 2) * W, y: ((1 - v.y) / 2) * H }
      if (p.x < -20 || p.x > W + 20 || p.y < -20 || p.y > H + 20) return null
      anchors.set(key, p)
      return p
    }

    // Boxes are laid out from the rest-pose anchors, so a moving lever or stick never makes its
    // callout jump, re-order or flip sides; the leader line and dot follow the live anchor.
    const items = []
    const live: Entry[] = []
    for (const e of this.entries) {
      const p = project(e.ref, e.data.key)
      if (!p) continue
      live.push(e)
      let ax = p.x
      let ay = p.y
      const rest = engine.restAnchor(e.data.key)
      if (rest) {
        rv.copy(rest).project(cam)
        if (rv.z <= 1 && rv.z >= -1) {
          ax = ((rv.x + 1) / 2) * W
          ay = ((1 - rv.y) / 2) * H
        }
      }
      const k = e.data.key
      const pressed = this.pressedKeys.has(k)
      items.push({
        key: k,
        ax,
        ay,
        wFull: e.wFull,
        wCompact: e.wCompact,
        hFull: calloutHeight(e.data.lines.length, false),
        hCompact: calloutHeight(e.data.lines.length, true),
        priority: this.priority(e),
        pinned: k === this.selectedKey || k === this.hoveredKey || this.liveKeys.has(k) || pressed,
        dim: this.occluded.has(k),
        // The selected and hovered controls open in full, and so does everything being pressed, not
        // only the latest press (the selected one when the selection follows the hardware). Axes
        // being moved stay single lines: several move at once while flying, and boxes opening and
        // closing would make the columns jump.
        expand: k === this.selectedKey || k === this.hoveredKey || pressed,
      })
    }

    const narrow = W < 900
    const layout = layoutCallouts(items, {
      width: W,
      height: H,
      top: this.insetTop,
      bottom: this.insetBottom,
      margin: narrow ? 10 : 16,
      gap: 4,
      hug: narrow ? 22 : 40,
      midGap: 20,
      centerX,
      model,
      hintH: 24,
      prevSide: this.prevSide,
      sideHysteresis: 28,
      prevCompact: this.prevCompact,
      compactSlack: 0.1,
      compactByDefault: this.compactByDefault,
    })
    this.last = { layout, anchors, items: live }
    this.prevCompact.clear()

    // Write DOM.
    const shownKeys = new Set<string>()
    layout.items.forEach((p, i) => {
      const e = live[i]
      this.prevSide.set(p.key, p.side)
      const a = anchors.get(p.key)!
      const occ = this.occluded.has(p.key)
      this.setShown(e, p.shown)
      if (!p.shown) return
      shownKeys.add(p.key)
      if (p.compact) this.prevCompact.add(p.key)
      if (p.compact !== e.compact) {
        e.compact = p.compact
        e.refs.el.classList.toggle('cmp', p.compact)
      }
      if (p.h !== e.h) {
        e.h = p.h
        e.refs.el.style.height = `${p.h}px`
      }
      const tf = `translate(${Math.round(p.x)}px,${Math.round(p.y)}px)`
      if (tf !== e.tf) {
        e.refs.el.style.transform = tf
        e.tf = tf
      }
      const maxW = p.w < (p.compact ? e.wCompact : e.wFull) - 0.5 ? `${Math.floor(p.w)}px` : ''
      if (maxW !== e.maxW) {
        e.refs.el.style.maxWidth = maxW
        e.maxW = maxW
      }
      const d = leaderPath(p.px, p.py, a.x, a.y, p.side)
      if (d !== e.d) {
        e.refs.path.setAttribute('d', d)
        e.d = d
      }
      const dot = `${a.x.toFixed(1)},${a.y.toFixed(1)}`
      if (dot !== e.dot) {
        const cx = a.x.toFixed(1)
        const cy = a.y.toFixed(1)
        e.refs.dot.setAttribute('cx', cx)
        e.refs.dot.setAttribute('cy', cy)
        if (e.refs.halo) {
          e.refs.halo.setAttribute('cx', cx)
          e.refs.halo.setAttribute('cy', cy)
        }
        e.dot = dot
      }
      if (occ !== e.occ) {
        e.occ = occ
        e.refs.el.classList.toggle('occ', occ)
        e.refs.path.classList.toggle('occ', occ)
        e.refs.dot.classList.toggle('occ', occ)
        e.refs.halo?.classList.toggle('occ', occ)
      }
    })
    for (const e of this.entries) if (!shownKeys.has(e.data.key)) this.setShown(e, false)

    if (this.hints) {
      for (const side of ['left', 'right'] as const) {
        const h = layout.hints[side]
        const el = this.hints[side]
        const s = h ? `${layout.hidden[side]}|${Math.round(h.x)}|${Math.round(h.y)}|${Math.round(h.w)}` : ''
        if (s === this.hintState[side]) continue
        this.hintState[side] = s
        if (!h) {
          el.hidden = true
          continue
        }
        el.hidden = false
        el.textContent = `+${layout.hidden[side]} more`
        el.style.transform = `translate(${Math.round(h.x)}px,${Math.round(h.y)}px)`
        el.style.width = `${Math.round(h.w)}px`
        el.style.textAlign = side === 'left' ? 'right' : 'left'
      }
    }

    if (this.rings) {
      this.placeRing('selected', this.selectedKey, engine, project, anchors)
      this.placeRing('hover', this.hoveredKey !== this.selectedKey ? this.hoveredKey : null, engine, project, anchors)
    }

  }

  private placeRing(
    which: 'selected' | 'hover',
    key: string | null,
    _engine: ViewerEngine,
    project: (ref: ControlRef, key: string) => { x: number; y: number } | null,
    anchors: Map<string, { x: number; y: number }>,
  ) {
    const el = this.rings![which]
    let p: { x: number; y: number } | null = null
    if (key) {
      p = anchors.get(key) ?? null
      if (!p) {
        const [deviceId, ...rest] = key.split('/')
        p = project({ deviceId, controlId: rest.join('/') }, key)
      }
    }
    const occ = key ? this.occluded.has(key) : false
    // In use: the ring turns the live colour, as its callout and the part's outline do.
    const live = key ? this.liveKeys.has(key) : false
    const s = p ? `${p.x.toFixed(1)},${p.y.toFixed(1)},${occ},${live}` : ''
    if (s === this.ringState[which]) return
    this.ringState[which] = s
    if (!p) {
      el.style.display = 'none'
      return
    }
    el.style.display = ''
    el.setAttribute('cx', p.x.toFixed(1))
    el.setAttribute('cy', p.y.toFixed(1))
    el.classList.toggle('occ', occ)
    el.classList.toggle('live', live)
  }

  private setShown(e: Entry, shown: boolean) {
    if (shown === e.shown) return
    e.shown = shown
    e.refs.el.classList.toggle('off', !shown)
    e.refs.path.classList.toggle('off', !shown)
    e.refs.dot.classList.toggle('off', !shown)
    e.refs.halo?.classList.toggle('off', !shown)
  }

  /** Draws leader lines, dots, rings, callouts and hints of the last frame onto a 2D context. */
  drawSnapshot(ctx: CanvasRenderingContext2D, tokens: (name: string) => string) {
    const last = this.last
    if (!last) return
    const { layout, anchors, items } = last
    const toneColor = (t: LabelTone) =>
      tokens(t === 'combat' ? '--combat' : t === 'flight' ? '--flight' : t === 'ui' ? '--uitone' : t === 'other' ? '--other' : '--fg-muted')
    const font = tokens('--font') || 'Segoe UI, sans-serif'
    const accent = tokens('--accent') || '#ff8a1f'

    layout.items.forEach((p, i) => {
      if (!p.shown) return
      const a = anchors.get(p.key)!
      const occ = this.occluded.has(p.key)
      const sel = p.key === this.selectedKey
      ctx.save()
      ctx.globalAlpha = occ ? 0.45 : 1
      ctx.strokeStyle = sel ? accent : tokens('--fg-faint') || '#5f6d80'
      ctx.lineWidth = sel ? 1.5 : 1
      ctx.setLineDash(occ ? [3, 3] : [])
      ctx.stroke(new Path2D(leaderPath(p.px, p.py, a.x, a.y, p.side)))
      ctx.setLineDash([])
      ctx.fillStyle = sel ? accent : tokens('--fg-muted') || '#94a2b5'
      ctx.beginPath()
      ctx.arc(a.x, a.y, sel ? 3 : 2.5, 0, Math.PI * 2)
      ctx.fill()
      if (this.liveKeys.has(p.key)) {
        ctx.strokeStyle = tokens('--live') || '#5ce1ff'
        ctx.lineWidth = 1.5
        ctx.beginPath()
        ctx.arc(a.x, a.y, 7, 0, Math.PI * 2)
        ctx.stroke()
      }
      ctx.restore()
    })

    layout.items.forEach((p, i) => {
      if (!p.shown) return
      const e = items[i]
      const occ = this.occluded.has(p.key)
      const sel = p.key === this.selectedKey
      const x = Math.round(p.x) + 0.5
      const y = Math.round(p.y) + 0.5
      ctx.save()
      ctx.globalAlpha = occ ? 0.55 : 1
      ctx.beginPath()
      ctx.roundRect(x, y, p.w, p.h, 5)
      ctx.fillStyle = 'rgba(14, 19, 27, 0.9)'
      ctx.fill()
      ctx.strokeStyle = sel ? accent : tokens('--line') || '#263142'
      ctx.lineWidth = 1
      ctx.stroke()
      ctx.beginPath()
      ctx.rect(x + 1, y + 1, p.w - 2, p.h - 2)
      ctx.clip()
      const padX = 8
      ctx.textBaseline = 'middle'
      const unbound = !e.data.lines.length
      const title = e.data.title.toUpperCase()
      if (p.compact) {
        let cx = x + padX
        const cy = y + p.h / 2
        ctx.font = `600 11.5px ${font}`
        ctx.fillStyle = tokens(unbound ? '--fg-faint' : '--fg-muted')
        ctx.fillText(title, cx, cy)
        cx += ctx.measureText(title).width + 7
        ctx.font = `14.5px ${font}`
        const l = e.data.lines[0]
        if (l) {
          ctx.fillStyle = toneColor(l.tone)
          ctx.fillText(l.glyph ?? '•', cx, cy)
          ctx.fillStyle = tokens('--fg') || '#e8edf4'
          const gw = Math.max(17, ctx.measureText(l.glyph ?? '•').width + 5)
          ctx.fillText(l.text, cx + gw, cy)
          cx += gw + ctx.measureText(l.text).width + 7
        }
        if (e.data.lines.length > 1) {
          ctx.font = `12.5px ${font}`
          ctx.fillStyle = tokens('--fg-faint')
          ctx.fillText(`+${e.data.lines.length - 1}`, cx, cy)
        }
      } else {
        ctx.font = `600 11.5px ${font}`
        ctx.fillStyle = tokens(unbound ? '--fg-faint' : '--fg-muted')
        ctx.fillText(title, x + padX, y + BOX.border + BOX.padTop + BOX.titleH / 2)
        e.data.lines.forEach((l, j) => {
          const ly = y + BOX.border + BOX.padTop + BOX.titleH + j * BOX.rowH + BOX.rowH / 2
          let lx = x + padX
          ctx.font = `14.5px ${font}`
          ctx.fillStyle = toneColor(l.tone)
          ctx.fillText(l.glyph ?? '•', lx, ly)
          lx += Math.max(19, ctx.measureText(l.glyph ?? '•').width + 6)
          ctx.fillStyle = l.change === 'added' ? tokens('--ok') || '#4fd18b' : l.change === 'removed' ? tokens('--fg-faint') || '#5f6d80' : tokens('--fg') || '#e8edf4'
          ctx.fillText(l.text, lx, ly)
          if (l.change === 'removed') {
            // Struck through, as on screen.
            ctx.strokeStyle = tokens('--danger') || '#ff5d5d'
            ctx.lineWidth = 1
            ctx.beginPath()
            ctx.moveTo(lx, ly + 0.5)
            ctx.lineTo(lx + ctx.measureText(l.text).width, ly + 0.5)
            ctx.stroke()
          }
        })
      }
      ctx.restore()
    })

    ctx.save()
    ctx.font = `13px ${font}`
    ctx.fillStyle = tokens('--fg-muted')
    ctx.textBaseline = 'top'
    for (const side of ['left', 'right'] as const) {
      const h = layout.hints[side]
      if (!h) continue
      const s = `+${layout.hidden[side]} more`
      ctx.textAlign = side === 'left' ? 'right' : 'left'
      ctx.fillText(s, side === 'left' ? h.x + h.w : h.x, h.y + 4)
    }
    ctx.restore()

    if (this.selectedKey) {
      const a = anchors.get(this.selectedKey)
      if (a) {
        ctx.save()
        ctx.strokeStyle = accent
        ctx.lineWidth = 2
        ctx.beginPath()
        ctx.arc(a.x, a.y, 11, 0, Math.PI * 2)
        ctx.stroke()
        ctx.restore()
      }
    }
  }
}

/** Leader from the box edge (px, py) to the anchor: short horizontal stub, then a gentle curve. */
export function leaderPath(px: number, py: number, ax: number, ay: number, side: Side): string {
  const s = side === 'left' ? 1 : -1
  const x1 = px + s * 8
  const dx = Math.abs(ax - x1)
  const k = Math.min(dx * 0.55, 110)
  const f = (n: number) => n.toFixed(1)
  return `M${f(px)} ${f(py)}H${f(x1)}C${f(x1 + s * k)} ${f(py)} ${f(ax - s * k * 0.2)} ${f(ay)} ${f(ax)} ${f(ay)}`
}

export { selKey }
