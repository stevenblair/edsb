<script lang="ts">
  // Right panel: the selected control and each of its inputs, or the overview when nothing is
  // selected (the action picker slides over them). Below them, while live input is on, the live
  // input monitor, which folds down to its header.
  import { tick } from 'svelte'
  import { app } from '../app/store.svelte'
  import { actionMeta } from '../catalog'
  import ActionPicker from './ActionPicker.svelte'
  import Icon from './Icon.svelte'
  import InputMonitor from './InputMonitor.svelte'
  import InputRow from './InputRow.svelte'
  import GripKey from './GripKey.svelte'
  import LeverLock from './LeverLock.svelte'
  import { isGripId } from '../devices/steam-controller-2'
  import Overview from './Overview.svelte'
  import { KIND_GLYPH, KIND_NAME, compatibleTargets, findTarget, partTitle } from './shell-util/controls'
  import { frameControl } from './shell-util/interact'
  import { mobile } from '../app/mobile.svelte'

  const sel = $derived(app.selectedControl)

  function fold() {
    app.detailsOpen = false
    app.savePrefs()
  }
  const counts = $derived(sel ? app.controlCounts(sel.device.id, sel.control) : { total: 0, inContext: 0 })
  const pickTarget = $derived(
    sel && app.picking && app.picking.deviceId === sel.device.id ? findTarget(sel.control, app.picking.key) : null,
  )
  const assignFits = $derived(
    sel && app.assigning ? compatibleTargets(sel.control, actionMeta(app.assigning.action).kind).length : 0,
  )

  // A picker for an input that is no longer on screen is closed.
  $effect(() => {
    if (app.picking && !pickTarget) app.picking = null
  })

  // When the picker closes, put focus back on the input's Assign button.
  let lastPick: string | null = null
  $effect(() => {
    const p = app.picking ? `${app.picking.deviceId}:${app.picking.key}` : null
    if (lastPick && !p) {
      const k = lastPick
      void tick().then(() => document.querySelector<HTMLElement>(`[data-assign-key="${CSS.escape(k)}"]`)?.focus())
    }
    lastPick = p
  })
</script>

<aside class="insp" aria-label="Inspector">
  <!-- The picker covers only this part: live input stays in view below it. -->
  <div class="main">
    <!-- Top right, as the left panel's is at its top right: folds this panel away (the button at the
         top right of the 3D view brings it back). The action picker covers it while open. -->
    {#if !mobile.on}<button type="button" class="fold" title="Fold this panel away (the button at the top right of the 3D view brings it back)" aria-label="Fold the details panel away" onclick={fold}>
      <svg viewBox="0 0 16 16" aria-hidden="true"><rect x="2" y="2.5" width="12" height="11" rx="1.6" /><path d="M10 2.5v11M5 6l2 2-2 2" /></svg>
    </button>{/if}
    {#if sel}
      {#key `${sel.device.id}:${sel.control.id}`}
        <div class="content scroll">
          <header class="hd">
            <div class="titles">
              <span class="eyebrow">{sel.device.short} · {partTitle(sel.control.part)}</span>
              <h2><span class="kg" aria-hidden="true">{KIND_GLYPH[sel.control.kind]}</span>{sel.control.name}</h2>
              <span class="faint meta">
                {KIND_NAME[sel.control.kind]} · {sel.control.inputs.length} input{sel.control.inputs.length === 1 ? '' : 's'} ·
                {counts.inContext} binding{counts.inContext === 1 ? '' : 's'} here{#if counts.total > counts.inContext}, {counts.total - counts.inContext} elsewhere{/if}
              </span>
            </div>
            <div class="acts">
              <button
                class="btn ghost icon small"
                title="Frame in 3D"
                aria-label="Frame {sel.control.name} in the 3D view"
                onclick={() => frameControl({ deviceId: sel.device.id, controlId: sel.control.id })}
              >
                <Icon name="frame" size={15} />
              </button>
              <button class="btn ghost icon small" title="Close (Esc)" aria-label="Clear selection" onclick={() => app.select(null)}>
                <Icon name="close" size={15} />
              </button>
            </div>
          </header>

          {#if sel.device.model === 'steam-controller-2' && isGripId(sel.control.id)}
            <GripKey id={sel.control.id} />
          {/if}
          {#if sel.device.pairedLevers?.includes(sel.control.id) && !mobile.on}
            <LeverLock />
          {/if}

          {#if app.assigning}
            <p class="assignhint" class:none={!assignFits}>
              {#if assignFits}
                Choose which input of {sel.control.name} gets <strong>{actionMeta(app.assigning.action).label}</strong>.
              {:else}
                {sel.control.name} cannot take {actionMeta(app.assigning.action).label}. Click another control.
              {/if}
            </p>
          {/if}

          <div class="inputs">
            {#each sel.control.inputs as input (input.key)}
              <InputRow deviceId={sel.device.id} {input} />
            {/each}
          </div>

          {#if counts.total > 0}
            <div class="foot">
              <button
                class="btn danger small"
                title="Remove every binding on every input of {sel.control.name}, in all situations. You can undo this."
                onclick={() => app.clearControl(sel.device.id, sel.control)}
              >
                <Icon name="trash" size={13} /> Clear all on {sel.control.name}
              </button>
            </div>
          {/if}
        </div>
      {/key}
      {#if pickTarget}
        <ActionPicker device={sel.device} control={sel.control} target={pickTarget} />
      {/if}
    {:else}
      <div class="content scroll"><Overview /></div>
    {/if}
  </div>

  {#if app.input.live}
    <InputMonitor />
  {/if}
</aside>

<style>
  .insp {
    /* Bigger text in the side panels than the shared tokens (the controls panel does the same). */
    --fs-xs: 12.5px;
    --fs-sm: 14px;
    --fs-md: 15.5px;
    --fs-lg: 18.5px;
    font-size: var(--fs-md);
    position: relative;
    display: flex;
    flex-direction: column;
    min-height: 0;
    min-width: 0;
    background: var(--bg-raised);
    border-left: 1px solid var(--line);
  }
  .main {
    position: relative;
    flex: 1;
    display: flex;
    flex-direction: column;
    min-height: 0;
  }
  .content {
    flex: 1;
    min-height: 0;
  }
  .fold {
    position: absolute;
    top: 9px;
    right: 8px;
    z-index: 3;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 30px;
    height: 28px;
    padding: 0;
    border: 0;
    border-radius: var(--radius);
    background: transparent;
    color: var(--fg-muted);
    cursor: pointer;
  }
  .fold:hover {
    background: var(--panel-hover);
    color: var(--fg);
  }
  .fold svg {
    width: 16px;
    height: 16px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.4;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .hd {
    position: sticky;
    top: 0;
    z-index: 2;
    display: flex;
    align-items: flex-start;
    gap: 8px;
    /* Room on the right for the fold button. */
    padding: 12px 42px 10px 14px;
    background: var(--bg-raised);
    border-bottom: 1px solid var(--line);
  }
  .titles {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  h2 {
    display: flex;
    align-items: baseline;
    gap: 8px;
  }
  .kg {
    color: var(--accent);
    font-size: 15.5px;
  }
  .meta {
    font-size: var(--fs-xs);
  }
  .acts {
    display: flex;
    gap: 2px;
  }
  .assignhint {
    margin: 10px 14px 0;
    padding: 8px 10px;
    border-radius: var(--radius);
    background: var(--accent-soft);
    font-size: var(--fs-sm);
  }
  .assignhint.none {
    background: color-mix(in srgb, var(--warn) 14%, transparent);
  }
  .inputs {
    padding: 4px 14px;
  }
  .foot {
    padding: 4px 14px 16px;
  }
</style>
