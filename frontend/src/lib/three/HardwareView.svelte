<!--
  Rotatable, labelled 3D view of the user's devices.
  Models come in as props (the component never disposes them); everything it adds to them
  (position, shadow flags, highlight state, outline shells) is undone on destroy or device change.
-->
<script lang="ts">
  import { onMount, untrack, type Snippet } from 'svelte'
  import type { DeviceDef } from '../devices/types'
  import MenuButton from '../ui/kit/MenuButton.svelte'
  import type { MenuItem } from '../ui/kit/menu'
  import type { ControlLabel, DeviceInputState, DeviceModel } from './types'
  import type { ShipControls } from '../ship/controls'
  import type { ShipModel } from './ship'
  import type { ViewPreset } from './viewer/camera'
  import { ViewerEngine, type ActuateHow } from './viewer/engine'
  import { FpsMeter, fpsText } from './viewer/fps'
  import { CalloutOverlay, type CalloutData, type CalloutRefs } from './viewer/overlay'
  import { VIEW_KEYS, type ViewCommand } from './viewer/view-keys'
  import { selKey, type ControlRef } from './viewer/picking'
  import { deviceControl } from '../devctl/store.svelte'
  import { inDesktopApp } from '../input/desktop'
  import { BACKLIGHT_CUTOFF } from './throttle'

  export type LabelMode = 'bound' | 'all' | 'selected' | 'none'
  export type Selection = ControlRef
  /** A control being operated on the hardware right now; amount 0..1 (axes: how far moved). */
  export interface LiveRef extends ControlRef {
    amount: number
    /** Pressed (a button, hat, key or switch), not an axis being moved: its callout opens in full. */
    pressed?: boolean
  }
  /** A control with an input held but not just changed (e.g. a toggle resting in a position). */
  export interface HeldRef extends ControlRef {
    /** Held down on a control that springs back (a button, hat...): its callout stays open. */
    down?: boolean
  }

  interface Props {
    devices: { def: DeviceDef; model: DeviceModel }[]
    labels?: ControlLabel[]
    selected?: Selection | null
    hovered?: Selection | null
    focus?: 'all' | string
    /** Choices for the toolbar's device selector ('all' or a device id). Omit to hide it. */
    focusOptions?: { id: string; label: string }[]
    /** The host's own controls at the start of the toolbar, before the device selector (the app's choice of rig). */
    toolbarStart?: Snippet
    /** The host's own controls at the end of the toolbar, after the View and Labels menus. */
    toolbarEnd?: Snippet
    /** A phone: the toolbar shows icons without their words, and its buttons are bigger to tap. */
    compact?: boolean
    /** Puts "Save as image" in the View menu and is called when it is chosen. */
    onsave?: () => void
    /** The save is in progress: the button is disabled. */
    saving?: boolean
    /** Show a small frames-per-second counter in the corner of the view. */
    showFps?: boolean
    /** Lay the devices out for a left-handed player (hand-held device on the left, seat on the other side). */
    leftHanded?: boolean
    /** Height (px) kept clear of callouts along the bottom edge, for controls the host lays over it. */
    insetBottom?: number
    /** Controls operated on the hardware right now (live input). */
    live?: LiveRef[]
    /** Controls with an input held but not just changed (e.g. a toggle resting in a position). */
    held?: HeldRef[]
    /**
     * Live hardware state by device id, for models that move their parts (setInput / update).
     * Missing or null = rest pose. Pass a new object only when something changed.
     */
    inputs?: Record<string, DeviceInputState | null>
    /** A ship shown beyond the devices (the viewer places it; it is not disposed here). Null hides it. */
    shipModel?: ShipModel | null
    /** What the hardware asks of the ship right now, read through the bindings. Null = at rest. */
    ship?: ShipControls | null
    labelMode?: LabelMode
    onselect?: (sel: Selection | null) => void
    onhover?: (sel: Selection | null) => void
    /**
     * The right mouse button on a control operates it: 'down', then 'move' while dragged (dx, dy in
     * pixels from the press, y down), then 'up'. Omit to leave the right button to the camera.
     */
    onactuate?: (sel: Selection, phase: 'down' | 'move' | 'up', dx: number, dy: number, how?: ActuateHow) => void
    /** Called when the toolbar changes the label mode (labelMode is also bindable). */
    onlabelmode?: (mode: LabelMode) => void
  }

  let {
    devices,
    labels = [],
    selected = null,
    hovered = $bindable(null),
    focus = $bindable('all'),
    focusOptions,
    toolbarStart,
    toolbarEnd,
    compact = false,
    onsave,
    saving = false,
    showFps = false,
    leftHanded = false,
    insetBottom = 14,
    live = [],
    held = [],
    inputs,
    shipModel = null,
    ship = null,
    labelMode = $bindable('bound'),
    onselect,
    onhover,
    onactuate,
    onlabelmode,
  }: Props = $props()

  let host: HTMLDivElement
  let canvas: HTMLCanvasElement
  let hintL: HTMLDivElement
  let hintR: HTMLDivElement
  let ringSel: SVGCircleElement
  let ringHov: SVGCircleElement
  // Element refs per callout key (plain objects: not reactive on purpose).
  const els: Record<string, HTMLButtonElement | null> = $state({})
  const paths: Record<string, SVGPathElement | null> = $state({})
  const dots: Record<string, SVGCircleElement | null> = $state({})
  const halos: Record<string, SVGCircleElement | null> = $state({})

  let engine: ViewerEngine | null = null
  // FPS counter: frames are noted as they are drawn; the text refreshes a few times a second so it
  // stays readable and also notices when drawing has stopped.
  const fpsMeter = new FpsMeter()
  let fpsLabel = $state(fpsText(null))
  $effect(() => {
    if (!showFps) return
    fpsMeter.reset()
    fpsLabel = fpsText(null)
    const id = setInterval(() => (fpsLabel = fpsText(fpsMeter.read(performance.now()))), 250)
    return () => clearInterval(id)
  })
  const overlay = new CalloutOverlay()
  // The overlay lays the callouts out on every frame it draws, so this takes effect on the next one.
  $effect(() => {
    overlay.insetBottom = insetBottom
  })
  let width = $state(1200)
  const narrow = $derived(width < 900)
  let ready = $state(false)

  const MODE_NAMES: Record<LabelMode, string> = { bound: 'Bound', all: 'All', selected: 'Selected', none: 'Off' }
  const LABEL_CHOICES: [LabelMode, string, string][] = [
    ['bound', 'Bound controls', 'A callout for each control with something bound in the situation shown'],
    ['all', 'Every control', 'A callout for every control, bound or not'],
    ['selected', 'Selected only', 'A callout only for the selected control and controls in use'],
    ['none', 'Off', 'No callouts'],
  ]
  // The default view (from the pilot's seat) has its own button beside the View menu.
  const PRESET_NAMES: [ViewPreset, string, string][] = [
    ['front', 'Front', 'Front view'],
    ['top', 'Top', 'Top view'],
    ['left', 'Left', 'Left side'],
    ['right', 'Right', 'Right side'],
  ]

  /**
   * The View menu: camera positions, zoom to fit and, where the host saves images, Save as image.
   * Each shows its key (view-keys.ts), which works from anywhere and while the menu is open.
   */
  const viewMenu = $derived<MenuItem[]>([
    ...PRESET_NAMES.map(([id, label, title]) => ({ id, label, title: `${title} (${VIEW_KEYS[id]})`, note: VIEW_KEYS[id], key: VIEW_KEYS[id] })),
    { id: 'fit', label: 'Zoom to fit', title: `Fit the devices shown into the view (${VIEW_KEYS.fit})`, note: VIEW_KEYS.fit, key: VIEW_KEYS.fit, separator: true },
    ...(onsave
      ? [
          {
            id: 'save',
            label: saving ? 'Saving…' : 'Save as image',
            title: `Save this view, with every callout in full, as a PNG image (${VIEW_KEYS.save})`,
            note: VIEW_KEYS.save,
            key: VIEW_KEYS.save,
            separator: true,
            disabled: saving,
          },
        ]
      : []),
  ])
  // A phone has no keys to press: the menu's shortcut notes go.
  const viewItems = $derived(compact ? viewMenu.map((it) => ({ ...it, note: undefined })) : viewMenu)
  const labelItems = $derived<MenuItem[]>(LABEL_CHOICES.map(([id, label, title]) => ({ id, label, title, checked: labelMode === id })))

  function onViewMenu(id: string) {
    if (id === 'fit') frame(focus)
    else if (id === 'save') {
      if (!saving) onsave?.()
    } else viewPreset(id as ViewPreset)
  }

  /** A View menu command by its key (app/shortcuts.ts); Save as image only where the host saves images. */
  export function viewCommand(cmd: ViewCommand) {
    if (cmd === 'save' && !onsave) return
    onViewMenu(cmd)
  }

  const same = (a: Selection | null | undefined, b: Selection | null | undefined) =>
    a === b || (!!a && !!b && a.deviceId === b.deviceId && a.controlId === b.controlId)

  const selectedKey = $derived(selected ? selKey(selected.deviceId, selected.controlId) : null)
  const hoveredKey = $derived(hovered ? selKey(hovered.deviceId, hovered.controlId) : null)
  // The set of live controls as a string, so the callout list only re-derives when membership
  // changes (not on every axis sample); amounts are applied separately.
  const liveSig = $derived(
    live
      .map((l) => selKey(l.deviceId, l.controlId))
      .sort()
      .join('|'),
  )
  const liveKeys = $derived(new Set(liveSig ? liveSig.split('|') : []))
  const heldKeys = $derived(new Set(held.map((h) => selKey(h.deviceId, h.controlId))))
  const liveAmt = $derived(new Map(live.map((l) => [selKey(l.deviceId, l.controlId), l.amount])))
  // Controls being pressed: buttons, hats, keys and switches just operated, and buttons still held
  // down. The callout of every one of them opens in full, not only the latest (selected) one; axes
  // being moved keep single lines. A string too, so it only changes with membership.
  const pressedSig = $derived(
    [...live.filter((l) => l.pressed), ...held.filter((h) => h.down)]
      .map((r) => selKey(r.deviceId, r.controlId))
      .sort()
      .join('|'),
  )
  const pressedKeys = $derived(new Set(pressedSig ? pressedSig.split('|') : []))

  /** A proposed change is being previewed: its controls stand out and the rest step back. */
  const diffing = $derived(labels.some((l) => l.changed))

  // Callouts are single lines (the selected or hovered one opens in full), except while a change
  // is previewed: the callouts are then the diff, and every line of it matters.
  $effect(() => {
    overlay.compactByDefault = !diffing
    if (ready && engine) untrack(() => engine!.requestRender())
  })

  /** The callouts to show, in stable device/control order. */
  const callouts: CalloutData[] = $derived.by(() => {
    // A previewed change is shown whatever the label setting.
    if (labelMode === 'none' && !diffing) return []
    const byKey = new Map<string, ControlLabel>()
    for (const l of labels) byKey.set(selKey(l.deviceId, l.controlId), l)
    const out: CalloutData[] = []
    for (const { def, model } of devices) {
      if (focus !== 'all' && def.id !== focus) continue
      for (const c of def.controls) {
        if (!model.controls[c.id]) continue
        const key = selKey(def.id, c.id)
        const l = byKey.get(key)
        const isSel = key === selectedKey
        const bound = !!l && l.lines.length > 0
        // A dense device (a keyboard) shows what is bound on its own keys: callouts only where the attention is.
        const every = !def.dense && (labelMode === 'all' || (labelMode === 'bound' && bound))
        const show =
          l?.changed || (labelMode !== 'none' && (every || isSel || liveKeys.has(key) || pressedKeys.has(key) || (!!def.dense && key === hoveredKey)))
        if (!show) continue
        // A long name would be cut short in a squeezed callout (and two could end up alike), so
        // callouts use the control's short name where it has one; the full name is the tooltip.
        const name = l?.title ?? c.name
        out.push({
          key,
          deviceId: def.id,
          controlId: c.id,
          title: c.short ?? name,
          name: c.short ? name : undefined,
          lines: l?.lines ?? [],
          changed: l?.changed,
        })
      }
    }
    return out
  })

  const labelsShown = $derived(callouts.length > 0)

  function ariaFor(c: CalloutData): string {
    const name = c.name ?? c.title
    if (!c.lines.length) return `${name}: unbound`
    const say = (l: CalloutData['lines'][number]) => `${l.glyph ? `${l.glyph} ` : ''}${l.text}${l.change === 'added' ? ' (would be added)' : l.change === 'removed' ? ' (would be removed)' : ''}`
    return `${name}: ${c.lines.map(say).join('; ')}`
  }

  function updateFrac() {
    if (!engine) return
    const w = engine.width
    const narrow = w < 900
    // Room kept beside the model for the two callout columns. Single-line callouts need about the
    // width of a squeezed box, so the model is framed larger; full boxes need more. A keyboard gets
    // a callout only where the attention is, so less room is kept beside it for them.
    const few = devices.some((d) => d.def.dense)
    const col = overlay.compactByDefault ? (narrow ? 180 : 216) : narrow ? 204 : 264
    const cols = labelsShown ? 2 * (col + (narrow ? 22 : 40)) * (few ? 0.7 : 1) : 0
    engine.frameFracW = Math.min(0.92, Math.max(0.36, 1 - cols / w))
  }

  function setHover(ref: Selection | null) {
    if (same(ref, hovered)) return
    hovered = ref
    onhover?.(ref)
  }

  function select(ref: Selection | null) {
    onselect?.(ref)
  }

  onMount(() => {
    const e = new ViewerEngine(host, canvas, {
      onHover: (ref) => setHover(ref),
      onClick: (ref) => select(ref),
      onEscape: () => select(null),
      onActuate: (ref, phase, dx, dy, how) => onactuate?.(ref, phase, dx, dy, how),
      onFrame: (eng, now, moving) => {
        if (showFps) fpsMeter.frame(now)
        width = eng.width
        overlay.update(eng, now, moving)
      },
    })
    engine = e
    e.onResize = () => updateFrac()
    const accent = getComputedStyle(host).getPropertyValue('--accent').trim()
    if (accent) e.highlighter.setColor('selected', accent)
    const liveColor = getComputedStyle(host).getPropertyValue('--live').trim()
    if (liveColor) e.highlighter.setColor('live', liveColor)
    overlay.hints = { left: hintL, right: hintR }
    overlay.rings = { selected: ringSel, hover: ringHov }
    ready = true
    return () => {
      engine = null
      e.dispose()
    }
  })

  // Devices: place and frame from the pilot's seat.
  $effect(() => {
    const list = devices
    const left = leftHanded
    if (!ready || !engine) return
    untrack(() => {
      engine!.leftHanded = left
      engine!.setDevices(list)
      updateFrac()
      engine!.applyPreset('pilot', false, focus)
    })
  })

  // Focus: frame the chosen device (or both).
  let lastFocus: string | null = null
  $effect(() => {
    const f = focus
    if (!ready || !engine) return
    overlay.focusDevices = f === 'all' ? null : [f]
    if (lastFocus !== null && lastFocus !== f) untrack(() => {
      updateFrac()
      engine!.frame(f)
    })
    lastFocus = f
  })

  $effect(() => {
    const s = selected
    overlay.selectedKey = selectedKey
    if (ready && engine) engine.setSelected(s ?? null)
  })

  $effect(() => {
    const l = live
    overlay.liveKeys = liveKeys
    if (ready && engine) engine.setLive(l)
  })

  $effect(() => {
    overlay.pressedKeys = pressedKeys
    if (ready && engine) untrack(() => engine!.requestRender())
  })

  $effect(() => {
    const h = held
    if (ready && engine) engine.setHeld(h)
  })

  // Models that show bindings on themselves (a keyboard lights its bound keys) get the labels too.
  $effect(() => {
    const l = labels
    const list = devices
    if (ready && engine && list) engine.setLabels(l)
  })

  // The device lights as set in Settings (Lights and vibration) show on the models too. The
  // snapshot reads every setting, so a change to any of them comes through.
  // On the website, where the backlight is usually never set from here, the model shows the
  // lowest lit level (3%) instead of unlit legends; a level set from here still wins.
  $effect(() => {
    const l = $state.snapshot(deviceControl.settings)
    if (!inDesktopApp() && l.throttle.backlight === null) l.throttle.backlight = Math.ceil(BACKLIGHT_CUTOFF * 255)
    if (ready && engine) engine.setLights(l)
  })

  // Live part motion: the engine hands changed device states to the models and keeps rendering
  // only while their parts are still easing.
  $effect(() => {
    const i = inputs ?? null
    if (ready && engine) engine.setInputs(i)
  })

  // The ship: declared after the devices effect, so the first framing already includes it.
  $effect(() => {
    const m = shipModel
    if (!ready || !engine) return
    untrack(() => engine!.setShip(m))
  })

  $effect(() => {
    const c = ship
    if (ready && engine) engine.setShipControls(c)
  })

  $effect(() => {
    const h = hovered
    overlay.hoveredKey = hoveredKey
    if (ready && engine) engine.setExternalHover(h ?? null)
  })

  // Hand the rendered callout elements to the overlay and measure them (only when the set of
  // callouts or the narrow/wide styling changes).
  $effect(() => {
    const list = callouts
    overlay.compactMaxW = narrow ? 228 : 264
    overlay.compactTitleMaxW = narrow ? 86 : 108
    if (!ready || !engine) return
    queueMicrotask(() => {
      if (!engine) return
      const entries: { data: CalloutData; refs: CalloutRefs }[] = []
      for (const data of list) {
        const el = els[data.key]
        const path = paths[data.key]
        const dot = dots[data.key]
        const halo = halos[data.key] ?? undefined
        if (el && path && dot) entries.push({ data, refs: { el, path, dot, halo } })
      }
      overlay.setEntries(entries)
      overlay.measure()
      engine.requestRender()
    })
  })

  // ------------------------------------------------------------ imperative API

  /** Back to the pilot's view of the focused device(s). */
  export function resetView() {
    if (!engine) return
    updateFrac()
    engine.applyPreset('pilot', true, focus)
  }

  /** Frame both devices or one device. */
  export function frame(target: 'all' | string = focus) {
    if (!engine) return
    updateFrac()
    engine.frame(target)
  }

  /** Frame one control. */
  export function frameControl(sel: Selection) {
    engine?.frame(sel)
  }

  /** Whether a control's anchor is currently inside the view (used to avoid needless re-framing). */
  export function isOnScreen(sel: Selection): boolean {
    return engine?.isOnScreen(sel) ?? false
  }

  /** Which way a control's part goes on screen per input (ViewerEngine.screenDirs); for the operate demo. */
  export function screenDirs(sel: Selection): ActuateHow['screen'] {
    return engine?.screenDirs(sel)
  }

  export function viewPreset(preset: ViewPreset) {
    if (!engine) return
    updateFrac()
    engine.applyPreset(preset, true, focus)
  }

  /** Camera direction in degrees (azimuth 0 = from the pilot's seat, 90 = from the right). */
  export function setView(azDeg: number, elDeg: number, animate = true) {
    if (!engine) return
    updateFrac()
    engine.setView(azDeg, elDeg, focus, animate)
  }

  /** PNG of the current view including callouts and leader lines. */
  export async function snapshot(): Promise<Blob> {
    if (!engine) throw new Error('HardwareView is not mounted')
    const eng = engine
    const dpr = eng.stage.renderer.getPixelRatio()
    const out = document.createElement('canvas')
    out.width = Math.round(eng.width * dpr)
    out.height = Math.round(eng.height * dpr)
    const ctx = out.getContext('2d')!
    // Render and copy in the same task so the drawing buffer is still valid.
    eng.renderNow()
    ctx.drawImage(eng.canvas, 0, 0, out.width, out.height)
    ctx.scale(dpr, dpr)
    const vg = ctx.createRadialGradient(
      eng.width / 2,
      eng.height * 0.45,
      Math.min(eng.width, eng.height) * 0.35,
      eng.width / 2,
      eng.height * 0.45,
      Math.max(eng.width, eng.height) * 0.75,
    )
    vg.addColorStop(0, 'rgba(0,0,0,0)')
    vg.addColorStop(1, 'rgba(0,0,0,0.45)')
    ctx.fillStyle = vg
    ctx.fillRect(0, 0, eng.width, eng.height)
    const cs = getComputedStyle(host)
    // A saved image is a reference card: every callout in full where there is room. The layout is
    // put back in the same task, so the boxes on screen never change.
    const compact = overlay.compactByDefault
    overlay.compactByDefault = false
    overlay.update(eng, performance.now(), false)
    overlay.drawSnapshot(ctx, (n) => cs.getPropertyValue(n).trim())
    overlay.compactByDefault = compact
    overlay.update(eng, performance.now(), false)
    return new Promise((resolve, reject) =>
      out.toBlob((b) => (b ? resolve(b) : reject(new Error('snapshot failed'))), 'image/png'),
    )
  }

  function setLabels(mode: LabelMode) {
    if (mode === labelMode) return
    labelMode = mode
    onlabelmode?.(mode)
    queueMicrotask(() => engine?.requestRender())
  }

  function calloutKey(e: KeyboardEvent, c: CalloutData) {
    if (e.key === 'f' || e.key === 'F') {
      e.preventDefault()
      engine?.frame({ deviceId: c.deviceId, controlId: c.controlId })
    }
  }
</script>

<!-- The viewport takes keyboard focus for its own shortcuts (role=application). -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div
  class="hv"
  class:narrow
  bind:this={host}
  tabindex="0"
  role="application"
  aria-label="3D view of your controllers. Drag to rotate, scroll to zoom, arrow keys rotate, F frames the selection, D returns to the default view, 1 to 4 show the front, top, left and right views, 0 zooms to fit, Escape clears the selection."
>
  <canvas bind:this={canvas} class="gl" aria-hidden="true"></canvas>
  <div class="vignette" aria-hidden="true"></div>

  <svg class="leaders" aria-hidden="true">
    {#each callouts as c (c.key)}
      <path
        bind:this={paths[c.key]}
        class="leader off"
        class:live={liveKeys.has(c.key)}
        class:sel={c.key === selectedKey}
        class:hov={c.key === hoveredKey}
      />
    {/each}
    <!-- Live: a small ring around the anchor. The part itself is left readable (its motion is the
         feedback); this marks which one without covering it. -->
    {#each callouts as c (c.key)}
      <circle bind:this={halos[c.key]} class="halo off" class:live={liveKeys.has(c.key)} r="7" />
    {/each}
    {#each callouts as c (c.key)}
      <circle
        bind:this={dots[c.key]}
        class="dot off"
        class:live={liveKeys.has(c.key)}
        class:held={heldKeys.has(c.key)}
        class:sel={c.key === selectedKey}
        class:hov={c.key === hoveredKey}
        r={c.key === selectedKey ? 3.2 : 2.6}
      />
    {/each}
    <circle bind:this={ringHov} class="ring hov" r="9" style="display:none" />
    <circle bind:this={ringSel} class="ring sel" r="11.5" style="display:none" />
  </svg>

  <div class="callouts" class:diffing>
    {#each callouts as c (c.key)}
      <button
        type="button"
        bind:this={els[c.key]}
        class="callout off"
        class:live={liveKeys.has(c.key)}
        class:held={heldKeys.has(c.key)}
        style:--live-amt={liveKeys.has(c.key) ? (liveAmt.get(c.key) ?? 1) : null}
        class:unbound={!c.lines.length}
        class:changed={c.changed}
        class:sel={c.key === selectedKey}
        class:hov={c.key === hoveredKey}
        aria-label={ariaFor(c)}
        aria-pressed={c.key === selectedKey}
        onclick={() => select({ deviceId: c.deviceId, controlId: c.controlId })}
        ondblclick={() => engine?.frame({ deviceId: c.deviceId, controlId: c.controlId })}
        onkeydown={(e) => calloutKey(e, c)}
        onpointerenter={() => setHover({ deviceId: c.deviceId, controlId: c.controlId })}
        onpointerleave={() => setHover(null)}
        onfocus={() => setHover({ deviceId: c.deviceId, controlId: c.controlId })}
        onblur={() => setHover(null)}
      >
        <span class="title" title={c.name}>{c.title}</span>
        {#each c.lines as l, i (i)}
          <span class="row tone-{l.tone}" class:added={l.change === 'added'} class:removed={l.change === 'removed'}>
            <span class="glyph">{l.glyph ?? '•'}</span><span class="text">{l.text}</span>
          </span>
        {/each}
        {#if c.lines.length > 1}<span class="more">+{c.lines.length - 1}</span>{/if}
      </button>
    {/each}
  </div>
  <div class="hint" bind:this={hintL} hidden></div>
  <div class="hint" bind:this={hintR} hidden></div>

  {#if showFps}
    <div class="fps" title="Frames drawn per second. The view only redraws when something changes, so it reads idle when nothing moves.">
      {fpsLabel}
    </div>
  {/if}

  <div class="toolbar" class:compact role="toolbar" aria-label="View">
    <!-- Start: what is shown (the host's own choice first, e.g. which set of devices), then which of
         them is framed. End: how it is looked at, and what is labelled. -->
    <div class="tb-start">
      {@render toolbarStart?.()}
      {#if focusOptions?.length}
        <div class="seg" role="radiogroup" aria-label="Devices to show">
          {#each focusOptions as f (f.id)}
            <button
              type="button"
              role="radio"
              aria-checked={focus === f.id}
              class:on={focus === f.id}
              title={f.id === 'all' ? 'Frame every device' : `Frame the ${f.label.toLowerCase()} only`}
              onclick={() => (focus = f.id)}>{f.label}</button
            >
          {/each}
        </div>
      {/if}
    </div>
    <div class="tb-end">
      <button type="button" class="tb-btn" title="Back to the default view ({VIEW_KEYS.pilot})" aria-label="Default view" onclick={() => viewPreset('pilot')}>
        <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 7.2 8 2.8l5.5 4.4M4 6.2v7h3v-3.6h2v3.6h3v-7" /></svg>
        <span class="tb-text">Default</span>
      </button>
      <MenuButton ariaLabel="View" title="Camera positions, zoom to fit, save as image" items={viewItems} onselect={onViewMenu} align="end">
        {#snippet label()}
          <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M1.8 8s2.3-4.2 6.2-4.2S14.2 8 14.2 8 11.9 12.2 8 12.2 1.8 8 1.8 8z" /><circle cx="8" cy="8" r="1.9" /></svg>
          <span class="tb-text">View</span>
        {/snippet}
      </MenuButton>
      <MenuButton
        ariaLabel="Labels: {MODE_NAMES[labelMode]}"
        title="Which controls get callouts"
        items={labelItems}
        onselect={(id) => setLabels(id as LabelMode)}
        align="end"
      >
        {#snippet label()}
          <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 4.5h7M2.5 8h11M2.5 11.5h5" /></svg>
          <span class="tb-text">Labels:</span>
          {MODE_NAMES[labelMode]}
        {/snippet}
      </MenuButton>
      {@render toolbarEnd?.()}
    </div>
  </div>
</div>

<style>
  /* A plain button in the toolbar, looking like the menu buttons beside it (MenuButton .trigger). */
  .tb-btn {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 30px;
    padding: 0 10px;
    border: 1px solid var(--line);
    border-radius: 7px;
    background: #121821d9;
    box-shadow: 0 2px 10px #0006;
    color: var(--fg-muted);
    font: inherit;
    font-size: var(--fs-xs);
    letter-spacing: 0.02em;
    white-space: nowrap;
    cursor: pointer;
  }
  .tb-btn:hover {
    color: var(--fg);
    background: var(--panel-hover);
  }
  .tb-btn svg {
    width: 14px;
    height: 14px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.5;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .hv {
    position: relative;
    width: 100%;
    height: 100%;
    min-height: 320px;
    overflow: hidden;
    background: var(--bg);
    outline: none;
    user-select: none;
    -webkit-user-select: none;
    touch-action: none;
    contain: strict;
    --leader: #5f6d80;
  }
  .hv:focus-visible {
    box-shadow: inset 0 0 0 2px var(--accent-soft);
  }
  .gl {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    display: block;
    outline: none;
  }
  .vignette {
    position: absolute;
    inset: 0;
    pointer-events: none;
    background: radial-gradient(ellipse 75% 70% at 50% 45%, transparent 55%, #0006 100%);
  }

  /* Leader lines */
  .leaders {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
    overflow: visible;
  }
  .leader {
    fill: none;
    stroke: var(--leader);
    stroke-width: 1;
    stroke-opacity: 0.9;
    stroke-linecap: round;
  }
  .leader.hov {
    stroke: var(--fg-muted);
    stroke-width: 1.25;
  }
  .leader.sel {
    stroke: var(--accent);
    stroke-width: 1.5;
  }
  .leader.live {
    stroke: var(--live);
    stroke-width: 1.5;
  }
  .leader:global(.occ) {
    stroke-dasharray: 3 3;
    stroke-opacity: 0.55;
  }
  .dot {
    fill: var(--fg-muted);
    stroke: var(--bg);
    stroke-width: 1;
  }
  .dot.hov {
    fill: var(--fg);
  }
  .dot.sel {
    fill: var(--accent);
  }
  .dot.live {
    fill: var(--live);
  }
  /* Held is state (a switch resting in a position), not a change: neutral, never the live colour. */
  .dot.held:not(.live) {
    fill: var(--fg);
  }
  .halo {
    display: none;
    fill: none;
    stroke: var(--live);
    stroke-width: 1.5;
    stroke-opacity: 0.9;
  }
  .halo.live {
    display: inline;
  }
  .halo:global(.occ) {
    stroke-dasharray: 2.5 2.5;
    stroke-opacity: 0.6;
  }
  .dot:global(.occ) {
    fill: transparent;
    stroke: var(--fg-faint);
  }
  .dot.sel:global(.occ) {
    stroke: var(--accent);
  }
  .ring {
    fill: none;
  }
  .ring.sel {
    stroke: var(--accent);
    stroke-width: 1.75;
  }
  .ring.sel:global(.live) {
    stroke: var(--live);
  }
  .ring.hov {
    stroke: var(--fg);
    stroke-opacity: 0.55;
    stroke-width: 1.25;
  }
  .ring:global(.occ) {
    stroke-dasharray: 3 3;
  }
  .hv :global(.off) {
    visibility: hidden;
  }

  /* Callouts */
  .callouts {
    position: absolute;
    inset: 0;
    pointer-events: none;
  }
  .callout {
    position: absolute;
    left: 0;
    top: 0;
    display: flex;
    flex-direction: column;
    align-items: stretch;
    max-width: 288px;
    padding: 4px 9px 5px 8px;
    margin: 0;
    border: 1px solid var(--line);
    border-radius: 5px;
    background: #0e131bea;
    box-shadow: 0 2px 10px #0007;
    color: var(--fg);
    font-size: 14.5px;
    line-height: 20px;
    text-align: left;
    white-space: nowrap;
    overflow: hidden;
    cursor: pointer;
    pointer-events: auto;
    will-change: transform;
    transition:
      border-color 0.12s,
      background-color 0.12s,
      opacity 0.15s;
  }
  .narrow .callout {
    max-width: 216px;
    font-size: 13.5px;
  }
  .callout:hover,
  .callout.hov {
    border-color: var(--line-strong);
    background: #161d28f2;
    z-index: 2;
  }
  .callout.sel {
    border-color: var(--accent);
    box-shadow:
      0 0 0 3px var(--accent-soft),
      0 2px 12px #0008;
    z-index: 3;
  }
  /* Being operated on the hardware: cyan edge and glow, stronger the further an axis moves. */
  .callout.live,
  .callout.live.unbound {
    --a: var(--live-amt, 1);
    border-color: var(--live);
    background: color-mix(in srgb, var(--live) calc(6% + 10% * var(--a)), #0e131bf2);
    box-shadow:
      0 0 0 calc(1px + 2px * var(--a)) var(--live-soft),
      0 2px 12px #0008;
    z-index: 4;
    opacity: 1;
  }
  .callout.live .title,
  .callout.live.unbound .title {
    color: var(--live);
  }
  /* Something on it is held (state, not activity): a calm neutral tick before the title. */
  .callout.held .title::before {
    content: '';
    display: inline-block;
    width: 5px;
    height: 5px;
    margin: 0 5px 1px 0;
    border-radius: 50%;
    background: var(--fg-muted);
    opacity: 0.8;
  }
  .callout.live.sel {
    box-shadow:
      0 0 0 2px var(--live-soft),
      0 0 0 4px var(--accent-soft),
      0 2px 12px #0008;
  }
  .callout:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }
  .callout:global(.occ) {
    opacity: 0.5;
  }
  .callout.sel:global(.occ),
  .callout.hov:global(.occ) {
    opacity: 0.85;
  }
  .title {
    display: block;
    width: max-content;
    max-width: 100%;
    height: 16px;
    line-height: 16px;
    font-size: 11.5px;
    font-weight: 600;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--fg-muted);
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .sel .title {
    color: var(--accent);
  }
  .row {
    display: flex;
    width: max-content;
    max-width: 100%;
    gap: 5px;
    height: 20px;
    min-width: 0;
    --tone: var(--fg-muted);
  }
  .glyph {
    flex: none;
    /* At least one symbol wide; two-character ones ("↕+") take what they need. */
    min-width: 13px;
    text-align: center;
    color: var(--tone);
    font-weight: 600;
  }
  .text {
    overflow: hidden;
    text-overflow: ellipsis;
    color: color-mix(in srgb, var(--tone) 28%, var(--fg));
  }
  .tone-combat {
    --tone: var(--combat);
  }
  .tone-flight {
    --tone: var(--flight);
  }
  .tone-ui {
    --tone: var(--uitone);
  }
  .tone-other {
    --tone: var(--other);
  }
  .tone-none {
    --tone: var(--fg-muted);
  }
  /* A previewed change: what it touches stands out, the rest steps back. */
  .callouts.diffing .callout:not(.changed):not(.sel):not(.hov) {
    opacity: 0.38;
  }
  .callout.changed {
    border-color: var(--ok);
    box-shadow: 0 0 0 1px #4fd18b40;
  }
  .callout .row.added .text {
    color: var(--ok);
  }
  .callout .row.removed .text {
    color: var(--fg-faint);
    text-decoration: line-through;
    text-decoration-color: var(--danger);
  }
  .callout .row.removed .glyph {
    opacity: 0.5;
  }
  .callout.unbound {
    background: #0e131b99;
    border-color: #26314299;
    box-shadow: none;
  }
  .callout.unbound .title {
    color: var(--fg-faint);
  }
  .callout.unbound.hov,
  .callout.unbound:hover {
    border-color: var(--line-strong);
  }
  .callout.unbound.hov .title,
  .callout.unbound:hover .title {
    color: var(--fg-muted);
  }

  /* Compact single-line boxes (class toggled per box by the overlay) */
  .callout:global(.cmp) {
    flex-direction: row;
    align-items: center;
    gap: 7px;
    padding: 0 8px;
    max-width: 264px;
  }
  .narrow .callout:global(.cmp) {
    max-width: 228px;
  }
  .narrow .callout:global(.cmp) .title {
    max-width: 86px;
  }
  .callout:global(.cmp) .title {
    flex: none;
    max-width: 108px;
  }
  .callout:global(.cmp) .row {
    flex: 0 1 auto;
    height: auto;
    line-height: 24px;
  }
  .callout:global(.cmp) .row ~ .row {
    display: none;
  }
  .more {
    display: none;
    flex: none;
    font-size: 12.5px;
    color: var(--fg-faint);
  }
  .callout:global(.cmp) .more {
    display: block;
  }

  .hint {
    position: absolute;
    left: 0;
    top: 0;
    font-size: var(--fs-xs);
    color: var(--fg-faint);
    pointer-events: none;
    padding: 3px 2px;
  }
  .hint[hidden] {
    display: none;
  }

  /* Bottom left: the top left belongs to the toolbar's device choice. */
  .fps {
    position: absolute;
    bottom: 10px;
    left: 10px;
    z-index: 10;
    min-width: 52px;
    padding: 3px 8px;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: #121821d9;
    color: var(--fg-muted);
    font-family: var(--font-mono);
    font-size: var(--fs-xs);
    font-variant-numeric: tabular-nums;
    text-align: right;
    user-select: none;
  }

  /* Toolbar: what is shown on the left, how it is looked at on the right. The bar itself lets
     clicks through to the view; only its groups take them. */
  .toolbar {
    position: absolute;
    top: 10px;
    left: 10px;
    right: 10px;
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 6px;
    z-index: 10;
    pointer-events: none;
  }
  .tb-start,
  .tb-end {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    min-width: 0;
    pointer-events: auto;
  }
  .tb-end {
    justify-content: flex-end;
  }
  .seg {
    display: flex;
    padding: 2px;
    border: 1px solid var(--line);
    border-radius: 7px;
    background: #121821d9;
    box-shadow: 0 2px 10px #0006;
  }
  .seg button {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    height: 24px;
    padding: 0 8px;
    border: 0;
    border-radius: 5px;
    background: transparent;
    color: var(--fg-muted);
    font-size: var(--fs-xs);
    letter-spacing: 0.02em;
    cursor: pointer;
  }
  .seg button:hover {
    background: var(--panel-hover);
    color: var(--fg);
  }
  .seg button {
    white-space: nowrap;
  }
  .seg button.on {
    background: var(--panel);
    color: var(--fg);
    box-shadow:
      inset 0 -2px 0 var(--accent),
      0 0 0 1px var(--line-strong);
  }
  .narrow .seg button {
    padding: 0 6px;
  }
  /* A phone: icons only (the Labels menu keeps its choice's name), tall enough to tap. */
  .toolbar.compact .tb-text {
    display: none;
  }
  .toolbar.compact .tb-btn,
  .toolbar.compact :global(.trigger) {
    height: 40px;
    min-width: 40px;
    justify-content: center;
    font-size: 14px;
  }
  .toolbar.compact .tb-btn {
    padding: 0;
  }
  /* One row: the host's choice (the rig's name) shortens before anything wraps. */
  .toolbar.compact .tb-start,
  .toolbar.compact .tb-end {
    flex-wrap: nowrap;
  }
  .toolbar.compact .tb-start {
    flex: 0 1 auto;
  }
  .toolbar.compact .tb-end {
    flex: none;
  }
  .toolbar.compact .tb-start :global(.mb),
  .toolbar.compact .tb-start :global(.trigger) {
    min-width: 0;
    max-width: 100%;
  }
  .toolbar.compact .tb-start :global(.trigger > span) {
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .toolbar.compact :global(.trigger svg) {
    width: 16px;
    height: 16px;
  }
</style>
