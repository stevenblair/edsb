<script lang="ts">
  // Shown over the viewport while a layout is being previewed: the callouts on the model are a
  // diff, not the current bindings, and this says so.
  import { app } from '../app/store.svelte'
  import { CONTEXTS } from '../catalog'

  const p = $derived(app.layoutPreview)
  const where = $derived(!p || p.scope === 'all' ? 'every situation it arranges' : (CONTEXTS.find((c) => c.id === p.scope)?.label ?? p.scope))
  /** How many controls show a change in the situation on screen. */
  const shown = $derived(app.labels.filter((l) => l.changed).length)
</script>

{#if p}
  <div class="banner" role="status" aria-live="polite">
    <div class="txt">
      <span class="main">Previewing <strong>{p.layout.name}</strong> for {where}</span>
      <span class="sub faint">
        {#if p.doc === app.doc}
          Nothing would change.
        {:else}
          <span class="add">Green</span> would be added, <span class="del">struck through</span> would go.
          {shown} control{shown === 1 ? '' : 's'} change in the situation shown{p.scope === 'all' ? '; switch situation to see the others' : ''}.
        {/if}
      </span>
    </div>
    <button class="btn small primary" disabled={p.doc === app.doc} onclick={() => app.useLayout()}>Use it</button>
    <button class="btn small" onclick={() => app.cancelLayoutPreview()} title="Stop previewing (Esc)">Cancel <span class="kbd">Esc</span></button>
  </div>
{/if}

<style>
  .banner {
    display: flex;
    align-items: center;
    gap: 10px;
    max-width: min(640px, calc(100% - 24px));
    padding: 9px 10px 9px 14px;
    border: 1px solid var(--ok);
    border-radius: var(--radius-lg);
    background: #161d28f2;
    box-shadow:
      0 0 0 4px #4fd18b22,
      var(--shadow);
    pointer-events: auto;
    animation: drop 0.18s ease-out;
  }
  .txt {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
  .main {
    font-size: var(--fs-md);
  }
  .sub {
    font-size: var(--fs-xs);
  }
  .add {
    color: var(--ok);
    font-weight: 600;
  }
  .del {
    text-decoration: line-through;
    text-decoration-color: var(--danger);
  }
  .kbd {
    margin-left: 2px;
  }
  @keyframes drop {
    from {
      opacity: 0;
      transform: translateY(-6px);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .banner {
      animation: none;
    }
  }
</style>
