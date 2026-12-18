<script lang="ts">
  // The phone layout (docs/MOBILE-PLAN.md): the top bar, the situation as chips, one panel at a
  // time (the 3D view, or the side panel's Controls or Actions list) switched by tabs at the
  // bottom, and the selected control as a sheet. The 3D view stays mounted under the lists, so
  // going back to it keeps the camera where it was.
  import { untrack } from 'svelte'
  import { app } from '../../app/store.svelte'
  import { mobile } from '../../app/mobile.svelte'
  import ContextBar from '../ContextBar.svelte'
  import SidePanel from '../SidePanel.svelte'
  import Viewport from '../Viewport.svelte'
  import MobileTopBar from './MobileTopBar.svelte'
  import ControlSheet from './ControlSheet.svelte'

  type Tab = 'model' | 'controls' | 'actions'
  const TABS: { id: Tab; label: string; d: string }[] = [
    { id: 'model', label: 'Model', d: 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM12 12l8-4.5M12 12v9M12 12L4 7.5' },
    { id: 'controls', label: 'Controls', d: 'M5 6h14M5 12h14M5 18h14M2.5 6h.01M2.5 12h.01M2.5 18h.01' },
    { id: 'actions', label: 'Actions', d: 'M10.5 17a6.5 6.5 0 1 1 0-13 6.5 6.5 0 0 1 0 13zM15.5 15.5L21 21' },
  ]
  const tab = $derived<Tab | null>(mobile.view === 'model' ? 'model' : app.sideTab === 'layouts' ? null : app.sideTab)

  function go(t: Tab) {
    // A list is read with the details lowered.
    mobile.sheet = 'peek'
    if (t === 'model') mobile.view = 'model'
    else {
      if (app.sideTab === 'layouts') app.closeLayouts()
      app.sideTab = t
      mobile.view = 'list'
    }
  }

  // Whatever asks for the side panel's lists elsewhere (Ctrl+F, "start from an action", layouts)
  // brings the list up.
  let lastSideTab = app.sideTab
  $effect(() => {
    const t = app.sideTab
    if (t === lastSideTab) return
    lastSideTab = t
    untrack(() => (mobile.view = 'list'))
  })

  // A control chosen from a list: show it on the model, its details peeking so it can be seen
  // where it is (a tap opens them).
  let lastSel = app.selection
  $effect(() => {
    const s = app.selection
    if (s === lastSel) return
    lastSel = s
    untrack(() => {
      if (!s) {
        mobile.sheet = 'peek'
        return
      }
      if (mobile.view === 'list' && !app.assigning) {
        mobile.view = 'model'
        mobile.sheet = 'peek'
      }
    })
  })

  // Assigning: the control is picked on the model; back to the list it was started from after.
  let assignFrom: 'model' | 'list' | null = null
  $effect(() => {
    const a = !!app.assigning
    untrack(() => {
      if (a && assignFrom === null) {
        assignFrom = mobile.view
        mobile.view = 'model'
        mobile.sheet = 'peek'
      } else if (!a && assignFrom !== null) {
        if (assignFrom === 'list') mobile.view = 'list'
        assignFrom = null
      }
    })
  })

  // Nothing selected over a list: the "Pick a control" sheet would only cover it.
  const sheetShown = $derived(mobile.view === 'model' || !!app.selection)
</script>

{#snippet chips()}<ContextBar placement="chips" />{/snippet}

<div class="mshell" class:land={mobile.land}>
  {#if mobile.land}
    <MobileTopBar middle={chips} />
  {:else}
    <MobileTopBar />
    {@render chips()}
  {/if}
  <main class="mmain" class:withsheet={sheetShown}>
    <div class="pane model" aria-hidden={mobile.view !== 'model' || undefined}><Viewport /></div>
    <div class="pane list" hidden={mobile.view !== 'list'}><SidePanel /></div>
    {#if sheetShown}<ControlSheet />{/if}
  </main>
  <nav class="mtabs" aria-label="Show">
    {#each TABS as t (t.id)}
      <button type="button" class:on={tab === t.id} aria-current={tab === t.id ? 'page' : undefined} onclick={() => go(t.id)}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d={t.d} /></svg>
        <span>{t.label}</span>
      </button>
    {/each}
  </nav>
</div>

<style>
  .mshell {
    display: grid;
    grid-template-rows: auto auto minmax(0, 1fr) auto;
    height: 100%;
    min-width: 0;
    overflow: hidden;
    padding-top: env(safe-area-inset-top);
    padding-left: env(safe-area-inset-left);
    padding-right: env(safe-area-inset-right);
    background: var(--bg-raised);
  }
  /* Sideways: one bar at the top, the tabs a rail down the left, the details on the right. */
  .mshell.land {
    grid-template-rows: auto minmax(0, 1fr);
    grid-template-columns: auto minmax(0, 1fr);
    padding-bottom: env(safe-area-inset-bottom);
  }
  .land > :global(.mtop) {
    grid-column: 1 / -1;
  }
  .land .mmain {
    grid-column: 2;
    grid-row: 2;
  }
  .land .mtabs {
    grid-column: 1;
    grid-row: 2;
    flex-direction: column;
    border-top: 0;
    border-right: 1px solid var(--line);
    padding-bottom: 0;
  }
  .land .mtabs button {
    flex: 0 0 auto;
    width: 76px;
    height: 64px;
  }
  .land .mmain.withsheet .pane.list {
    bottom: 0;
    right: min(380px, 50%);
  }
  .land :global(.sheet) {
    left: auto;
    width: min(380px, 50%);
    border-left: 1px solid var(--line-strong);
    border-radius: 14px 0 0 0;
  }
  /* Open, it stops below the view's toolbar so View and Labels stay in reach. */
  .land :global(.sheet.open) {
    height: calc(100% - 58px);
  }
  .mmain {
    position: relative;
    min-height: 0;
    min-width: 0;
    overflow: hidden;
  }
  .pane {
    position: absolute;
    inset: 0;
    display: grid;
    min-height: 0;
  }
  /* A menu of the 3D view's toolbar rises over the details sheet (it is drawn inside the view). */
  .pane.model:has(:global(.menu)) {
    z-index: 30;
  }
  .pane.list {
    z-index: 20;
    background: var(--bg-raised);
  }
  .mmain.withsheet .pane.list {
    bottom: 92px;
  }
  .pane[hidden] {
    display: none;
  }
  .pane.list :global(.side) {
    border-right: 0;
  }
  /* Phone text: nothing under 14 px in the panels. */
  .mshell :global(.side),
  .mshell :global(.insp) {
    --fs-xs: 14px;
    --fs-sm: 15px;
    --fs-md: 16px;
    --fs-lg: 19px;
  }
  /* Tap-sized buttons in the panels. */
  .mshell :global(.insp .btn.small),
  .mshell :global(.insp .btn.icon) {
    min-height: 40px;
    min-width: 40px;
  }
  .mshell :global(.side .slot button) {
    min-height: 36px;
    min-width: 36px;
  }
  .mtabs {
    display: flex;
    border-top: 1px solid var(--line);
    background: var(--bg-raised);
    padding-bottom: env(safe-area-inset-bottom);
  }
  .mtabs button {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 2px;
    height: 56px;
    border: 0;
    background: transparent;
    color: var(--fg-muted);
    font-size: 14px;
    font-weight: 600;
    cursor: pointer;
  }
  .mtabs button.on {
    color: var(--accent);
  }
  .mtabs svg {
    width: 22px;
    height: 22px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.7;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
</style>
