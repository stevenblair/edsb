<script lang="ts">
  // Shown by the shell until bindings are open: a brief "looking" state at start, and the desktop
  // app's "Bindings folder not found" screen. The website never rests here: with nothing of the
  // user's to open it goes straight to the bundled sample (see AppStore.startEmpty).
  import { app } from '../app/store.svelte'
  import { BINDINGS_PATH } from './panels-util/format'
  import { ICON } from './panels-util/icons'

  let working = $state(false)

  async function run(fn: () => Promise<unknown>) {
    if (working) return
    working = true
    try {
      await fn()
    } finally {
      working = false
    }
  }
</script>

<div class="start scroll" aria-busy={app.status === 'starting' || working}>
  <div class="inner">
    <header class="brand">
      <p class="eyebrow">Elite Dangerous</p>
      <h1>Sidebinder</h1>
      <p class="muted tag">See and change what every button on your stick and throttle does.</p>
    </header>

    {#if app.status === 'starting'}
      <div class="loading" role="status">
        <span class="spinner" aria-hidden="true"></span>
        <span>Looking for your bindings…</span>
      </div>
    {:else if app.isDesktop}
      <section class="card">
        <h2>Bindings folder not found</h2>
        {#if app.errorMessage}
          <p class="err" role="alert">{app.errorMessage}</p>
        {:else}
          <p class="muted">
            Elite Dangerous keeps your controls in a Bindings folder, but it was not in the usual place. Point the app at
            it and it will open the file the game uses.
          </p>
        {/if}
        <p class="muted small">It is usually here:</p>
        <code class="path">{BINDINGS_PATH}</code>
        <div class="row">
          <button class="btn primary" disabled={working} onclick={() => run(() => app.chooseBindingsDir())}>
            <svg viewBox="0 0 24 24" class="ico" aria-hidden="true"><path d={ICON.folder} /></svg>
            Choose Bindings folder
          </button>
        </div>
      </section>
    {:else}
      <!-- Website: only reachable if even the bundled sample could not be opened. -->
      <section class="card">
        <h2>The app could not start</h2>
        {#if app.errorMessage}<p class="err" role="alert">{app.errorMessage}</p>{/if}
        <div class="row">
          <button class="btn primary" onclick={() => location.reload()}>Reload the page</button>
        </div>
      </section>
    {/if}
  </div>
</div>

<style>
  .start {
    position: relative;
    height: 100%;
    width: 100%;
    background:
      radial-gradient(1200px 500px at 50% -10%, #ff8a1f0d, transparent 60%),
      var(--bg);
  }
  .inner {
    max-width: 980px;
    margin: 0 auto;
    padding: 56px 24px 40px;
    display: flex;
    flex-direction: column;
    gap: 22px;
  }
  .brand h1 {
    font-size: 30px;
    letter-spacing: 0.01em;
  }
  .brand .eyebrow {
    color: var(--accent);
  }
  .tag {
    margin-top: 4px;
  }
  .loading {
    display: flex;
    align-items: center;
    gap: 12px;
    color: var(--fg-muted);
    padding: 24px 0;
  }
  .spinner {
    width: 18px;
    height: 18px;
    border-radius: 50%;
    border: 2px solid var(--line-strong);
    border-top-color: var(--accent);
    animation: spin 0.9s linear infinite;
  }
  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .spinner {
      animation-duration: 3s;
    }
  }
  .card {
    max-width: 640px;
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    background: var(--bg-raised);
    padding: 18px 18px 16px;
    display: flex;
    flex-direction: column;
    gap: 10px;
    min-width: 0;
  }
  .card p {
    font-size: var(--fs-sm);
  }
  .row {
    padding-top: 4px;
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
  }
  .ico {
    width: 15px;
    height: 15px;
    flex: none;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.8;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .path {
    display: block;
    font-family: var(--font-mono);
    font-size: var(--fs-xs);
    padding: 5px 8px;
    border-radius: var(--radius);
    background: var(--bg-sunken);
    border: 1px solid var(--line);
    color: var(--fg);
    overflow-wrap: anywhere;
    user-select: all;
  }
  .small {
    font-size: var(--fs-xs);
  }
  .err {
    padding: 10px 12px;
    border-radius: var(--radius);
    border: 1px solid #ff5d5d66;
    background: #ff5d5d14;
    color: var(--fg);
    font-size: var(--fs-sm);
  }
</style>
