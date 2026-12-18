<script lang="ts">
  // Which game situation's bindings are shown. The same button does different things when flying,
  // driving, in menus..., so this is always one click away. Everywhere, Ship, SRV and On foot are
  // tabs (with All); the other situations are in More (shell-util/situations.ts).
  import { app, type ViewContext } from '../app/store.svelte'
  import type { Snippet } from 'svelte'
  import MenuButton from './kit/MenuButton.svelte'
  import type { MenuItem } from './kit/menu'
  import { situationTabs } from './shell-util/situations'

  const split = $derived(situationTabs(app.contextCounts, app.context))
  const items = $derived(split.tabs.map((t) => ({ ...t, id: t.id as ViewContext })))
  const moreItems = $derived<MenuItem[]>(
    split.more.map((m) => ({ id: m.id, label: m.label, note: String(m.count ?? ''), checked: m.id === app.context, title: m.hint })),
  )

  /**
   * 'bar' = inline in the top bar (wide windows); 'row' = its own row (narrower windows); 'chips' =
   * the phone layout's row of chips (app/mobile). `after` follows More, in whichever placement is
   * showing (the top bar's Apply button).
   */
  let { placement = 'row', after }: { placement?: 'bar' | 'row' | 'chips'; after?: Snippet } = $props()
  const labelId = $derived(`ctx-label-${placement}`)
  let group: HTMLDivElement | undefined = $state()

  function onkey(e: KeyboardEvent) {
    const i = items.findIndex((x) => x.id === app.context)
    let j = -1
    if (e.key === 'ArrowRight') j = (i + 1) % items.length
    else if (e.key === 'ArrowLeft') j = (i - 1 + items.length) % items.length
    else if (e.key === 'Home') j = 0
    else if (e.key === 'End') j = items.length - 1
    if (j < 0) return
    e.preventDefault()
    app.setContext(items[j].id)
    queueMicrotask(() => group?.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus())
  }

  $effect(() => {
    // Keep the active segment visible when the bar scrolls.
    void app.context
    queueMicrotask(() =>
      group?.querySelector<HTMLElement>('[aria-checked="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }),
    )
  })
</script>

<div class="ctxbar {placement}">
  <span class="eyebrow lead" id={labelId}>Situation</span>
  <div class="seg scroll" role="radiogroup" aria-labelledby={labelId} bind:this={group} tabindex="-1" onkeydown={onkey}>
    {#each items as it (it.id)}
      {@const on = it.id === app.context}
      <button
        type="button"
        role="radio"
        aria-checked={on}
        tabindex={on ? 0 : -1}
        class:on
        title="{it.hint}{it.count !== null ? ` ${it.count} HOTAS binding${it.count === 1 ? '' : 's'}.` : ''}"
        onclick={() => app.setContext(it.id)}
      >
        <span>{it.label}</span>
        {#if it.count !== null}<span class="n">{it.count}</span>{/if}
      </button>
    {/each}
  </div>
  {#if moreItems.length}
    <!-- Outside the strip above: it scrolls sideways, and would cut the menu off. -->
    <MenuButton
      variant="bar"
      ariaLabel="More situations"
      title="Other situations: {split.more.map((m) => m.label).join(', ')}"
      items={moreItems}
      onselect={(id) => app.setContext(id as ViewContext)}
    >
      {#snippet label()}More{/snippet}
    </MenuButton>
  {/if}
  {@render after?.()}
</div>

<style>
  /* Two placements, only one visible at a time: inline in the top bar on wide windows,
     its own row under it on narrower ones. */
  .ctxbar {
    --wails-draggable: no-drag;
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
  }
  .ctxbar.bar {
    height: 48px;
    flex: 0 1 auto;
    padding-left: 14px;
    border-left: 1px solid var(--line);
  }
  .ctxbar.row {
    display: none;
    height: 40px;
    padding: 0 12px 0 14px;
    border-top: 1px solid var(--line);
  }
  @media (max-width: 1799px) {
    .ctxbar.bar {
      display: none;
    }
    .ctxbar.row {
      display: flex;
    }
  }
  /* Phones: chips that scroll sideways, More at the end, big enough to tap. */
  .ctxbar.chips {
    height: 48px;
    gap: 6px;
    padding: 0 8px 0 10px;
    border-bottom: 1px solid var(--line);
    background: var(--bg-raised);
  }
  .chips .lead {
    display: none;
  }
  .chips .seg {
    flex: 1 1 auto;
    gap: 6px;
    padding: 0;
    border: 0;
    background: transparent;
  }
  .chips .seg button {
    height: 36px;
    padding: 0 12px;
    border: 1px solid var(--line);
    border-radius: 18px;
    background: var(--bg-sunken);
    font-size: 15px;
  }
  .chips .seg button.on {
    border-color: var(--accent);
    box-shadow: none;
  }
  .chips .n {
    font-size: 12px;
  }
  .lead {
    flex: none;
  }
  .seg {
    display: flex;
    gap: 2px;
    padding: 3px;
    border: 1px solid var(--line);
    border-radius: 8px;
    background: var(--bg-sunken);
    min-width: 0;
    flex: 0 1 auto;
    overflow-x: auto;
    overflow-y: hidden;
    scrollbar-width: none;
    outline: none;
  }
  .seg::-webkit-scrollbar {
    display: none;
  }
  .seg button {
    flex: none;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 26px;
    padding: 0 10px;
    border: 0;
    border-radius: 5px;
    background: transparent;
    color: var(--fg-muted);
    font-size: var(--fs-sm);
    font-weight: 600;
    cursor: pointer;
    transition:
      background 0.12s,
      color 0.12s;
  }
  .seg button:hover {
    background: var(--panel-hover);
    color: var(--fg);
  }
  .seg button.on {
    background: var(--panel);
    color: var(--fg);
    box-shadow:
      inset 0 -2px 0 var(--accent),
      0 0 0 1px var(--line-strong);
  }
  .seg button:focus-visible {
    outline-offset: -2px;
  }
  .n {
    font-family: var(--font-mono);
    font-size: 10.5px;
    font-weight: 500;
    color: var(--fg-faint);
  }
  .on .n {
    color: var(--accent);
  }
  @media (prefers-reduced-motion: reduce) {
    .seg button {
      transition: none;
    }
  }
</style>
