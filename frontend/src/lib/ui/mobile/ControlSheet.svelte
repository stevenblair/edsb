<script lang="ts">
  // The phone layout's details panel: a sheet at the bottom of the screen holding the same panel
  // as the desktop's right side (Inspector). Peeking, it shows the control's heading (or "Pick a
  // control"); swiped up or tapped, it opens over most of the view; swiped down, it peeks again.
  import { app } from '../../app/store.svelte'
  import { mobile } from '../../app/mobile.svelte'
  import Inspector from '../Inspector.svelte'

  const PEEK = 92
  const SWIPE = 36

  let el: HTMLDivElement | undefined = $state()
  /** While dragged: how far the sheet's top is from where it rests (px, up is negative). */
  let drag = $state<number | null>(null)
  let start: { y: number; id: number; h: number; grab: boolean } | null = null
  let moved = false

  const open = $derived(mobile.sheet === 'open')
  const height = $derived.by(() => {
    if (drag === null || !start) return null
    return Math.max(PEEK, start.h - drag)
  })

  // Choosing an input's action needs the room.
  $effect(() => {
    if (app.picking) mobile.sheet = 'open'
  })

  function down(e: PointerEvent) {
    if (e.button !== 0 || !el) return
    // Buttons and fields in the panel keep their own taps; only the heading and the handle drag.
    const t = e.target as HTMLElement
    const grab = !!t.closest('.grab')
    if (!grab && open && !t.closest('.hd')) return
    if (!grab && t.closest('button, a, input, select, textarea, label')) return
    start = { y: e.clientY, id: e.pointerId, h: el.getBoundingClientRect().height, grab }
    moved = false
    el.setPointerCapture(e.pointerId)
  }

  function move(e: PointerEvent) {
    if (!start || e.pointerId !== start.id) return
    const dy = e.clientY - start.y
    if (!moved && Math.abs(dy) < 6) return
    moved = true
    drag = dy
  }

  function up(e: PointerEvent) {
    if (!start || e.pointerId !== start.id) return
    const dy = e.clientY - start.y
    const grab = start.grab
    start = null
    drag = null
    if (!moved) {
      // A tap on the peeking sheet opens it; a tap on the handle of an open one lowers it.
      if (!open) mobile.sheet = 'open'
      else if (grab) mobile.sheet = 'peek'
      return
    }
    if (dy < -SWIPE) mobile.sheet = 'open'
    else if (dy > SWIPE) mobile.sheet = 'peek'
  }

  function cancel() {
    start = null
    drag = null
  }
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
  class="sheet"
  class:open
  class:dragging={drag !== null}
  bind:this={el}
  style:height={height === null ? undefined : `${height}px`}
  onpointerdown={down}
  onpointermove={move}
  onpointerup={up}
  onpointercancel={cancel}
>
  <button
    type="button"
    class="grab"
    aria-label={open ? 'Make the details smaller' : 'Show the details'}
    aria-expanded={open}
    onclick={(e) => {
      // Taps are handled with the drag (above); this is the keyboard's way.
      if (e.detail === 0) mobile.sheet = open ? 'peek' : 'open'
    }}
  >
    <span class="handle" aria-hidden="true"></span>
  </button>
  <div class="body"><Inspector /></div>
</div>

<style>
  .sheet {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 25;
    display: flex;
    flex-direction: column;
    height: 92px;
    border-top: 1px solid var(--line-strong);
    border-radius: 14px 14px 0 0;
    background: var(--bg-raised);
    box-shadow: 0 -6px 24px #0008;
    overflow: hidden;
    transition: height 0.2s ease;
    touch-action: none;
  }
  .sheet.open {
    height: 70%;
    touch-action: auto;
  }
  .sheet.dragging {
    transition: none;
  }
  .grab {
    display: flex;
    justify-content: center;
    align-items: center;
    flex: none;
    height: 16px;
    padding: 0;
    border: 0;
    background: transparent;
    cursor: grab;
    touch-action: none;
  }
  .handle {
    width: 40px;
    height: 4px;
    border-radius: 2px;
    background: var(--line-strong);
  }
  .body {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
  }
  .body > :global(.insp) {
    flex: 1;
    border-left: 0;
  }
  /* Peeking: only the heading shows, and a tap anywhere but its buttons opens the sheet. */
  .sheet:not(.open) .body {
    pointer-events: none;
  }
  .sheet:not(.open) .body :global(.acts) {
    pointer-events: auto;
  }
  .sheet:not(.open) .body :global(.scroll) {
    overflow: hidden;
  }
  /* The heading drags the sheet open or shut. */
  .body :global(.hd) {
    touch-action: none;
  }
  @media (prefers-reduced-motion: reduce) {
    .sheet {
      transition: none;
    }
  }
</style>
