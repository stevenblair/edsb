<script lang="ts">
  // Product name, what is being edited (the file's menu), history, the situation, live input,
  // Settings and Help, and the one primary action.
  import { app } from '../app/store.svelte'
  import Icon from './Icon.svelte'
  import LiveToggle from './LiveToggle.svelte'
  import ContextBar from './ContextBar.svelte'
  import FileMenu from './FileMenu.svelte'
  import WindowControls from './WindowControls.svelte'
  import { desktopAvailable } from '../backend/desktop'
  import { windowState } from '../backend/frameless.svelte'
  import { WindowToggleMaximise } from '../../../wailsjs/runtime/runtime'

  const s = $derived(app.backendState)
  /** In the desktop app this bar is also the window's title bar. */
  const desktop = desktopAvailable()

  function titleDblClick(e: MouseEvent) {
    if (!desktop) return
    const el = e.target as HTMLElement | null
    if (el?.closest('button, a, input, select, [role="radiogroup"]')) return
    WindowToggleMaximise()
  }
  const pending = $derived(app.changes.length)
  const inPlace = $derived(s?.can.applyInPlace ?? false)

  const applyTitle = $derived(
    pending === 0
      ? 'No changes yet. Edit a binding first.'
      : inPlace
        ? `Review ${pending} change${pending === 1 ? '' : 's'} and write them to the game (Ctrl+S). A backup is taken first.`
        : `Review ${pending} change${pending === 1 ? '' : 's'} and download the edited file (Ctrl+S).`,
  )

  // Game detection: refresh every 10 s and when the window regains focus.
  $effect(() => {
    if (!app.backendState?.can.detectGame) return
    const refresh = () => void app.refreshState().catch(() => {})
    const id = setInterval(refresh, 10_000)
    window.addEventListener('focus', refresh)
    return () => {
      clearInterval(id)
      window.removeEventListener('focus', refresh)
    }
  })
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<header class="top" class:desktop class:maxed={desktop && windowState.maximised} ondblclick={titleDblClick}>
  <!-- Apply: right after the situations and More, on whichever row shows them. -->
  {#snippet applyButton()}
    <!-- Only while there is something to apply. -->
    {#if pending > 0}
      <span class="apply-wrap" title={applyTitle}>
        <button class="btn primary apply" onclick={() => (app.dialog = 'apply')} aria-label="{inPlace ? 'Apply to game' : 'Download file'}, {pending} pending">
          <Icon name={inPlace ? 'apply' : 'download'} />
          {inPlace ? 'Apply to game' : 'Download file'}
          <span class="count">{pending}</span>
        </button>
      </span>
    {/if}
  {/snippet}
  <div class="row1">
  {#snippet brandMark()}
    <svg class="mark" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 2.5l8.5 5v9L12 21.5l-8.5-5v-9z" />
      <path d="M12 7.2v9.8M7.5 10.2l4.5-3 4.5 3" />
    </svg>
    <span class="name">ED Sidebinder</span>
  {/snippet}
  {#if desktop}
    <!-- The desktop app's title bar: the name is part of what drags the window. -->
    <div class="brand">{@render brandMark()}</div>
  {:else}
    <!-- On the web the name goes to the site's front page (the app with nothing open); leaving
         unsaved changes asks first (App.svelte). Relative, so it also works from a sub-path. -->
    <a class="brand home" href="./" title="ED Sidebinder home page">{@render brandMark()}</a>
  {/if}

  <!-- The file's name is its menu: where it comes from, other files, layouts, backups. -->
  <div class="doc">
    <FileMenu />
    {#if app.dirty}<span class="dirty" title="Unsaved changes">●</span>{/if}
  </div>

  <div class="history" role="group" aria-label="History">
    <button
      class="btn ghost icon"
      disabled={!app.canUndo}
      title={app.canUndo ? `Undo: ${app.undoLabel} (Ctrl+Z)` : 'Nothing to undo'}
      aria-label={app.canUndo ? `Undo ${app.undoLabel}` : 'Undo'}
      onclick={() => app.undo()}
    >
      <Icon name="undo" />
    </button>
    <button
      class="btn ghost icon"
      disabled={!app.canRedo}
      title={app.canRedo ? `Redo: ${app.redoLabel} (Ctrl+Y)` : 'Nothing to redo'}
      aria-label={app.canRedo ? `Redo ${app.redoLabel}` : 'Redo'}
      onclick={() => app.redo()}
    >
      <Icon name="redo" />
    </button>
    {#if app.dirty}
      <button
        class="btn ghost small discard"
        title="Throw away all unsaved changes and go back to what the game has now. You can undo this."
        onclick={() => app.discardChanges()}
      >
        Discard
      </button>
    {/if}
  </div>

  <ContextBar placement="bar" after={applyButton} />

  <div class="spacer"></div>

  <LiveToggle />

  <!-- Only while the game runs: that is when it matters (it may overwrite the file). -->
  {#if s?.can.detectGame && s.gameRunning}
    <span
      class="game running"
      title="Elite Dangerous is running. It only reads bindings when it starts or when you open its Controls menu, and it may overwrite the file when you leave that menu."
    >
      <span class="dot" aria-hidden="true"></span>
      Elite is running
    </span>
  {/if}

  <div class="tools" role="group" aria-label="Settings and help">
    <button
      class="btn ghost icon"
      title="Settings: Elite's button names, the 3D view, the stick and throttle lights and vibration"
      aria-label="Settings"
      onclick={() => (app.dialog = 'settings')}
    >
      <Icon name="settings" />
    </button>
    <button class="btn ghost icon" title="Help: how it works and keyboard shortcuts (?)" aria-label="Help" onclick={() => (app.dialog = 'help')}>
      <Icon name="help" />
    </button>
  </div>


  {#if desktop}<WindowControls />{/if}
  </div>

  <!-- Narrower windows: the situation selector gets its own row under the main one. -->
  <ContextBar placement="row" after={applyButton} />
</header>

<style>
  .top {
    /* Desktop: dragging the bar moves the window; controls opt out below. */
    --wails-draggable: drag;
    display: flex;
    flex-direction: column;
    background: var(--bg-raised);
    border-bottom: 1px solid var(--line);
    min-width: 0;
    user-select: none;
  }
  .row1 {
    display: flex;
    align-items: center;
    column-gap: 14px;
    height: 48px;
    min-width: 0;
  }
  /* Maximised, the bar is at the top of the screen: each button's clickable area reaches up to the
     edge, so the mouse can be thrown at the top and still land on it (not on the drag area). */
  .top.maxed .row1 :global(button) {
    position: relative;
  }
  .top.maxed .row1 :global(button)::after {
    content: '';
    position: absolute;
    left: 0;
    right: 0;
    top: -16px;
    height: 16px;
  }
  .top :global(button),
  .top :global(a),
  .top :global(input) {
    --wails-draggable: no-drag;
  }
  .brand {
    display: flex;
    align-items: center;
    gap: 8px;
    flex: none;
    margin-left: 14px;
    height: 48px;
  }
  .home {
    padding: 0 6px;
    margin-left: 8px;
    border-radius: var(--radius);
    color: inherit;
    text-decoration: none;
  }
  .home:hover {
    background: var(--panel-hover);
  }
  .home:focus-visible {
    outline-offset: -2px;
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
  .name {
    font-family: var(--font-display);
    font-weight: 600;
    font-size: 15px;
    letter-spacing: 0.01em;
  }
  .doc {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    padding-left: 8px;
    border-left: 1px solid var(--line);
    height: 32px;
  }
  .dirty {
    color: var(--accent);
    font-size: 10px;
  }
  .history {
    display: flex;
    align-items: center;
    gap: 2px;
    flex: none;
  }
  .discard {
    margin-left: 4px;
    color: var(--fg-muted);
  }
  .tools {
    display: flex;
    align-items: center;
    gap: 2px;
    flex: none;
  }
  /* The last thing in the bar on the web (the desktop app has its window buttons after it). */
  .top:not(.desktop) .tools {
    margin-right: 10px;
  }
  .spacer {
    flex: 1 1 0;
    min-width: 0;
  }
  .game {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: var(--fs-xs);
    color: var(--fg-faint);
    white-space: nowrap;
    flex: none;
  }
  .game .dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--fg-faint);
  }
  .game.running {
    color: var(--warn);
  }
  .game.running .dot {
    background: var(--warn);
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--warn) 20%, transparent);
  }
  .apply-wrap {
    display: inline-flex;
    flex: none;
    margin-left: 4px;
  }
  .apply {
    height: 34px;
    padding: 0 14px;
  }
  .count {
    min-width: 20px;
    height: 18px;
    padding: 0 6px;
    border-radius: 999px;
    background: var(--accent-fg);
    color: var(--accent);
    font-size: var(--fs-xs);
    line-height: 18px;
    text-align: center;
  }
  /* The main row gets busy: drop secondary text before anything can clip. */
  @media (max-width: 1240px) {
    .name {
      display: none;
    }
    .row1 {
      column-gap: 10px;
    }
  }
</style>
