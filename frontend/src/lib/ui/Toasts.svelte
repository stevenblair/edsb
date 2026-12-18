<script lang="ts">
  // Transient notifications from app.toasts, bottom-right. Errors announce assertively.
  import { fly } from 'svelte/transition'
  import { app, type Toast } from '../app/store.svelte'
  import { ICON } from './panels-util/icons'

  const reduced =
    typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)').matches : false
  const motion = { y: reduced ? 0 : 10, duration: reduced ? 0 : 180 }

  const ICON_FOR: Record<Toast['kind'], string> = {
    info: ICON.info,
    success: ICON.check,
    warn: ICON.warn,
    error: ICON.error,
  }

  const polite = $derived(app.toasts.filter((t) => t.kind !== 'error'))
  const urgent = $derived(app.toasts.filter((t) => t.kind === 'error'))

  function run(t: Toast) {
    t.action?.run()
    app.dismissToast(t.id)
  }
</script>

{#snippet item(t: Toast)}
  <div class="toast k-{t.kind}" transition:fly={motion}>
    <svg viewBox="0 0 24 24" class="ico" aria-hidden="true"><path d={ICON_FOR[t.kind]} /></svg>
    <p class="text">{t.text}</p>
    {#if t.action}
      <button class="btn small act" onclick={() => run(t)}>{t.action.label}</button>
    {/if}
    <button class="btn ghost icon small" aria-label="Dismiss" onclick={() => app.dismissToast(t.id)}>
      <svg viewBox="0 0 24 24" class="ico x" aria-hidden="true"><path d={ICON.close} /></svg>
    </button>
  </div>
{/snippet}

<div class="toasts">
  <div role="alert" aria-live="assertive" class="region">
    {#each urgent as t (t.id)}{@render item(t)}{/each}
  </div>
  <div role="status" aria-live="polite" class="region">
    {#each polite as t (t.id)}{@render item(t)}{/each}
  </div>
</div>

<style>
  .toasts {
    position: fixed;
    right: 16px;
    bottom: 16px;
    z-index: 50;
    display: flex;
    flex-direction: column;
    gap: 8px;
    width: min(420px, calc(100vw - 32px));
    pointer-events: none;
  }
  /* Phones (app/mobile MOBILE_QUERY): under the top bar and situations, clear of the details
     sheet and the tabs at the bottom. */
  @media (max-width: 760px), (pointer: coarse) and (max-height: 500px) {
    .toasts {
      top: calc(108px + env(safe-area-inset-top));
      bottom: auto;
      left: 12px;
      right: 12px;
      width: auto;
    }
  }
  @media (max-width: 760px) and (max-height: 500px) and (orientation: landscape), (pointer: coarse) and (max-height: 500px) and (orientation: landscape) {
    .toasts {
      top: calc(60px + env(safe-area-inset-top));
      left: auto;
      width: min(420px, calc(100vw - 24px));
    }
  }
  .region {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .toast {
    pointer-events: auto;
    display: flex;
    align-items: flex-start;
    gap: 10px;
    padding: 10px 8px 10px 12px;
    border: 1px solid var(--line-strong);
    border-left: 3px solid var(--k);
    border-radius: var(--radius);
    background: var(--panel);
    box-shadow: var(--shadow);
    font-size: var(--fs-sm);
  }
  .k-info { --k: var(--fg-muted); }
  .k-success { --k: var(--ok); }
  .k-warn { --k: var(--warn); }
  .k-error { --k: var(--danger); }
  .ico {
    width: 16px;
    height: 16px;
    flex: none;
    margin-top: 1px;
    fill: none;
    stroke: var(--k);
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .ico.x {
    stroke: currentColor;
    margin: 0;
    width: 14px;
    height: 14px;
  }
  .text {
    flex: 1;
    min-width: 0;
    padding-top: 1px;
    overflow-wrap: anywhere;
  }
  .act {
    flex: none;
  }
</style>
