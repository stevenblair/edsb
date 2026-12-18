<script lang="ts">
  // The phone layout's top bar: the site's mark (home), the file's menu, Download while there are
  // changes, and one menu for history, Settings and Help (docs/MOBILE-PLAN.md).
  import { app } from '../../app/store.svelte'
  import Icon from '../Icon.svelte'
  import FileMenu from '../FileMenu.svelte'
  import MenuButton from '../kit/MenuButton.svelte'
  import type { MenuItem } from '../kit/menu'
  import type { Snippet } from 'svelte'

  /** Held sideways, the situation chips sit in this bar (MobileShell). */
  let { middle }: { middle?: Snippet } = $props()

  const pending = $derived(app.changes.length)
  const inPlace = $derived(app.backendState?.can.applyInPlace ?? false)

  const items = $derived<MenuItem[]>([
    { id: 'undo', label: app.canUndo ? `Undo: ${app.undoLabel}` : 'Undo', disabled: !app.canUndo },
    { id: 'redo', label: app.canRedo ? `Redo: ${app.redoLabel}` : 'Redo', disabled: !app.canRedo },
    ...(app.dirty ? [{ id: 'discard', label: 'Discard all changes', title: 'Go back to the file as it was opened. You can undo this.' }] : []),
    { id: 'settings', label: 'Settings', separator: true },
    { id: 'help', label: 'Help' },
  ])

  function onselect(id: string) {
    if (id === 'undo') app.undo()
    else if (id === 'redo') app.redo()
    else if (id === 'discard') app.discardChanges()
    else if (id === 'settings') app.dialog = 'settings'
    else if (id === 'help') app.dialog = 'help'
  }
</script>

<header class="mtop">
  <a class="home" href="./" title="ED Sidebinder home page" aria-label="ED Sidebinder home page">
    <svg class="mark" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 2.5l8.5 5v9L12 21.5l-8.5-5v-9z" />
      <path d="M12 7.2v9.8M7.5 10.2l4.5-3 4.5 3" />
    </svg>
  </a>
  <div class="doc">
    <FileMenu />
    {#if app.dirty}<span class="dirty" title="Unsaved changes">●</span>{/if}
  </div>
  {#if middle}<div class="middle">{@render middle()}</div>{/if}
  {#if pending > 0}
    <button class="btn primary apply" onclick={() => (app.dialog = 'apply')} aria-label="{inPlace ? 'Apply to game' : 'Download file'}, {pending} pending">
      <Icon name={inPlace ? 'apply' : 'download'} />
      <span class="count">{pending}</span>
    </button>
  {/if}
  <MenuButton variant="bar" chevron={false} align="end" ariaLabel="More: undo, redo, settings and help" {items} {onselect}>
    {#snippet label()}<Icon name="more" size={20} />{/snippet}
  </MenuButton>
</header>

<style>
  .mtop {
    display: flex;
    align-items: center;
    gap: 6px;
    height: 52px;
    padding: 0 6px 0 4px;
    background: var(--bg-raised);
    border-bottom: 1px solid var(--line);
    min-width: 0;
  }
  .home {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: none;
    width: 44px;
    height: 44px;
    border-radius: var(--radius);
  }
  .mark {
    width: 24px;
    height: 24px;
    fill: none;
    stroke: var(--accent);
    stroke-width: 2.2;
    stroke-linejoin: round;
    stroke-linecap: round;
  }
  .doc {
    display: flex;
    align-items: center;
    gap: 6px;
    flex: 1 1 auto;
    min-width: 0;
    overflow: hidden;
  }
  .doc :global(.trigger) {
    height: 44px;
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  /* Sideways: the file name gives way to the situations. */
  .mtop:has(.middle) .doc {
    flex: 0 1 auto;
    max-width: 34%;
  }
  .middle {
    flex: 1 1 0;
    min-width: 0;
    display: flex;
  }
  .middle :global(.ctxbar.chips) {
    flex: 1;
    height: 52px;
    border-bottom: 0;
    background: transparent;
  }
  .dirty {
    flex: none;
    color: var(--accent);
    font-size: 10px;
  }
  .apply {
    flex: none;
    height: 40px;
    padding: 0 12px;
    gap: 8px;
  }
  .count {
    min-width: 20px;
    height: 18px;
    padding: 0 6px;
    border-radius: 999px;
    background: var(--accent-fg);
    color: var(--accent);
    font-size: 12px;
    line-height: 18px;
    text-align: center;
  }
  .mtop > :global(.mb .trigger) {
    width: 44px;
    height: 44px;
    justify-content: center;
    padding: 0;
  }
</style>
