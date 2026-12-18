<script lang="ts">
  // Compact list of clashes on the supported HOTAS, folded to one line until opened. Renders
  // nothing when there are none.
  import { app, keyLabel } from '../app/store.svelte'
  import { actionMeta, contextDef } from '../catalog'
  import type { ContextId } from '../catalog/types'
  import type { Conflict } from '../core/types'
  import { resolveInput } from '../devices'

  function inputText(c: Conflict): string {
    return [...c.modifiers.map((m) => keyLabel(m)), keyLabel(c.key)].join(' + ')
  }

  function contextText(c: Conflict): string {
    // "general" overlaps everything, so a clash usually lists every context: summarise it.
    if (c.contexts.length > 4) return `${c.contexts.length} situations`
    return c.contexts.map((id) => contextDef(id as ContextId)?.label ?? id).join(', ')
  }

  function show(c: Conflict) {
    const r = resolveInput(c.key)
    if (r) app.select({ deviceId: r.device.id, controlId: r.control.id })
  }
</script>

{#if app.hotasConflicts.length}
  {@const n = app.hotasConflicts.length}
  <!-- Folded to one line, like Worth binding below it (the shared .fold card). -->
  <details class="fold conflicts">
    <summary>
      <span class="fold-title">Conflicts</span>
      <span class="fold-note" title="These inputs trigger more than one action at the same time">{n} input{n === 1 ? '' : 's'} with clashing actions</span>
    </summary>
    <ul>
      {#each app.hotasConflicts as c (`${c.key.device}:${c.key.key}:${c.modifiers.map((m) => m.key).join('+')}|${c.actions.join()}|${c.contexts.join()}`)}
        <li>
          <div class="top">
            <span class="inp">{inputText(c)}</span>
            <button class="btn small" onclick={() => show(c)} aria-label="Show {keyLabel(c.key)} on the model">Show</button>
          </div>
          <div class="acts">
            {#each c.actions as a (a)}
              {@const m = actionMeta(a)}
              <span class="chip tone-{m.tone}">{m.label}</span>
            {/each}
          </div>
          <div class="ctx faint">In: {contextText(c)}</div>
        </li>
      {/each}
    </ul>
  </details>
{/if}

<style>
  ul {
    list-style: none;
    margin: 8px 0 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  li {
    padding: 8px 10px;
    border-radius: var(--radius);
    background: var(--bg-sunken);
    border: 1px solid var(--line);
    display: flex;
    flex-direction: column;
    gap: 5px;
  }
  .top {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .inp {
    flex: 1;
    min-width: 0;
    font-size: var(--fs-sm);
    font-weight: 600;
    overflow-wrap: anywhere;
  }
  .acts {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }
  .ctx {
    font-size: var(--fs-xs);
  }
</style>
