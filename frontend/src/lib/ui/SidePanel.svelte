<script lang="ts">
  // Left panel: the controls of the devices in view, or every action ED lets you bind (for the
  // situation shown). "Start from a layout" (the file menu, the overview) shows whole layouts here
  // in place of the tabs, with a way back. The panel folds away to give the 3D view the room; the
  // view's toolbar and Ctrl+F bring it back.
  import { app } from '../app/store.svelte'
  import ControlList from './ControlList.svelte'
  import ActionsBrowser from './ActionsBrowser.svelte'
  import ToneLegend from './ToneLegend.svelte'
  import RelatedOffer from './RelatedOffer.svelte'
  import LayoutsPanel from './LayoutsPanel.svelte'
  import { mobile } from '../app/mobile.svelte'

  const TABS = [
    { id: 'controls', label: 'Controls', title: 'Every control on the devices in view' },
    { id: 'actions', label: 'Actions', title: 'Everything Elite lets you bind, for the situation shown (Ctrl+F)' },
  ] as const
  const ORDER: string[] = TABS.map((t) => t.id)

  function onkey(e: KeyboardEvent) {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    e.preventDefault()
    const step = e.key === 'ArrowRight' ? 1 : ORDER.length - 1
    const i = Math.max(0, ORDER.indexOf(app.sideTab))
    app.sideTab = ORDER[(i + step) % ORDER.length] as typeof app.sideTab
    queueMicrotask(() => document.getElementById(`side-tab-${app.sideTab}`)?.focus())
  }

  function fold() {
    app.sideOpen = false
    app.savePrefs()
  }
</script>

{#snippet foldButton()}
  {#if !mobile.on}<button type="button" class="fold" title="Fold this panel away (the button at the top left of the 3D view brings it back)" aria-label="Fold the side panel away" onclick={fold}>
    <svg viewBox="0 0 16 16" aria-hidden="true"><rect x="2" y="2.5" width="12" height="11" rx="1.6" /><path d="M6 2.5v11M11 6l-2 2 2 2" /></svg>
  </button>{/if}
{/snippet}

<aside class="side" aria-label="Controls and actions">
  {#if app.sideTab === 'layouts'}
    <div class="bar">
      <button type="button" class="back" title="Back" onclick={() => app.closeLayouts()}>
        <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3.5L5.5 8l4.5 4.5" /></svg>
        Back
      </button>
      <h2 class="lt">Start from a layout</h2>
      {@render foldButton()}
    </div>
  {:else if !mobile.on}
    <div class="bar">
      <div class="tabs" role="tablist" tabindex="-1" onkeydown={onkey}>
        {#each TABS as t (t.id)}
          <button
            type="button"
            role="tab"
            id="side-tab-{t.id}"
            aria-selected={app.sideTab === t.id}
            aria-controls="side-panel-{t.id}"
            tabindex={app.sideTab === t.id ? 0 : -1}
            class:on={app.sideTab === t.id}
            title={t.title}
            onclick={() => (app.sideTab = t.id)}>{t.label}</button
          >
        {/each}
      </div>
      {@render foldButton()}
    </div>
  {/if}
  <RelatedOffer />
  <div class="panel" id="side-panel-controls" role="tabpanel" aria-labelledby="side-tab-controls" hidden={app.sideTab !== 'controls'}>
    <ControlList />
  </div>
  <div class="panel" id="side-panel-actions" role="tabpanel" aria-labelledby="side-tab-actions" hidden={app.sideTab !== 'actions'}>
    {#if app.sideTab === 'actions'}<ActionsBrowser />{/if}
  </div>
  <div class="panel" id="side-panel-layouts" role="region" aria-label="Start from a layout" hidden={app.sideTab !== 'layouts'}>
    {#if app.sideTab === 'layouts'}<LayoutsPanel />{/if}
  </div>
  {#if app.sideTab !== 'layouts'}<ToneLegend />{/if}
</aside>

<style>
  .side {
    /* Bigger text in the side panels than the shared tokens (the details panel does the same). */
    --fs-xs: 12.5px;
    --fs-sm: 14px;
    --fs-md: 15.5px;
    --fs-lg: 18.5px;
    font-size: var(--fs-md);
    display: flex;
    flex-direction: column;
    min-height: 0;
    min-width: 0;
    background: var(--bg-raised);
    border-right: 1px solid var(--line);
  }
  .bar {
    display: flex;
    align-items: center;
    gap: 4px;
    flex: none;
    min-height: 40px;
    padding-right: 6px;
    border-bottom: 1px solid var(--line);
  }
  .tabs {
    display: flex;
    gap: 4px;
    flex: 1;
    padding: 0 10px;
    outline: none;
  }
  .lt {
    flex: 1;
    min-width: 0;
    margin: 0;
    font-size: var(--fs-md);
    font-weight: 600;
  }
  .back,
  .fold {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    flex: none;
    height: 28px;
    padding: 0 6px;
    border: 0;
    border-radius: var(--radius);
    background: transparent;
    color: var(--fg-muted);
    font-size: var(--fs-sm);
    font-weight: 600;
    cursor: pointer;
  }
  .back {
    margin-left: 6px;
  }
  .back:hover,
  .fold:hover {
    background: var(--panel-hover);
    color: var(--fg);
  }
  .back svg,
  .fold svg {
    width: 16px;
    height: 16px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.4;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .tabs button {
    height: 38px;
    padding: 0 8px;
    border: 0;
    border-bottom: 2px solid transparent;
    background: transparent;
    color: var(--fg-muted);
    font-size: var(--fs-sm);
    font-weight: 600;
    cursor: pointer;
  }
  .tabs button:hover {
    color: var(--fg);
  }
  .tabs button.on {
    color: var(--fg);
    border-bottom-color: var(--accent);
  }
  .tabs button:focus-visible {
    outline-offset: -3px;
  }
  .panel {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
  }
  .panel[hidden] {
    display: none;
  }
</style>
