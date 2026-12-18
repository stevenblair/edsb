<script lang="ts">
  // Website only: open the player's own bindings. The site starts on the bundled sample, so this
  // is where "my own setup" begins: connect the game's Bindings folder, or pick a .binds file.
  import { mobile } from '../../app/mobile.svelte'
  import Modal from '../kit/Modal.svelte'
  import { app } from '../../app/store.svelte'
  import { BINDINGS_PATH, copyText } from '../panels-util/format'
  import { ICON } from '../panels-util/icons'

  const open = $derived(app.dialog === 'open')
  function close() {
    app.dialog = 'none'
  }

  let fileInput: HTMLInputElement | undefined = $state()
  let pathEl: HTMLElement | undefined = $state()
  let copied = $state<'' | 'copied' | 'selected'>('')
  let working = $state(false)

  const b = $derived(app.backends)
  // Not on a phone: it has no folder of the game's to edit (docs/MOBILE-PLAN.md).
  const folderOk = $derived(!!b?.folderSupported && !mobile.on)
  // Read afresh each time the dialog opens: the backend set is not reactive.
  const remembered = $derived(open && !!b?.folderRemembered)
  const pending = $derived(app.changes.length)

  /** Run one of the store's open actions; close the dialog once a file is open. */
  async function run(fn: () => Promise<boolean>) {
    if (working) return
    working = true
    try {
      if (await fn()) close()
    } finally {
      working = false
    }
  }

  async function copyPath() {
    if (await copyText(BINDINGS_PATH)) {
      copied = 'copied'
    } else if (pathEl) {
      // Clipboard refused: select the text so Ctrl+C works.
      const range = document.createRange()
      range.selectNodeContents(pathEl)
      const sel = getSelection()
      sel?.removeAllRanges()
      sel?.addRange(range)
      copied = 'selected'
    }
    setTimeout(() => (copied = ''), 2500)
  }

  function pickFile(e: Event) {
    const input = e.currentTarget as HTMLInputElement
    const f = input.files?.[0]
    input.value = ''
    if (f) void run(() => app.openLocalFile(f))
  }
</script>

{#snippet ico(d: string)}
  <svg viewBox="0 0 24 24" class="ico" aria-hidden="true"><path {d} /></svg>
{/snippet}

<Modal {open} title="Open your bindings" width={780} onclose={close}>
  {#if pending > 0}
    <p class="warn" role="alert">
      You have {pending} unsaved change{pending === 1 ? '' : 's'}. Opening something else discards
      {pending === 1 ? 'it' : 'them'}.
    </p>
  {/if}

  <div class="options">
    {#if folderOk}
      <section class="card lead">
        <div class="head">
          {@render ico(ICON.folder)}
          <h3>{remembered ? 'Reconnect your Bindings folder' : 'Connect your game folder'}</h3>
        </div>
        <p class="muted">
          {remembered
            ? 'You connected this folder on an earlier visit. Your browser asks once more before the app may use it.'
            : 'Edit your bindings in place. Choose the Bindings folder when your browser asks; the app backs it up before every change.'}
        </p>
        {#if !remembered}
          <div class="pathbox">
            <span class="small muted" id="open-path-hint">Paste this into the folder picker’s address bar:</span>
            <div class="pathrow">
              <code class="path" bind:this={pathEl} aria-describedby="open-path-hint">{BINDINGS_PATH}</code>
              <button class="btn small" onclick={copyPath} aria-label="Copy folder path">
                {@render ico(ICON.copy)}
                {copied === 'copied' ? 'Copied' : copied === 'selected' ? 'Press Ctrl+C' : 'Copy'}
              </button>
            </div>
          </div>
        {/if}
        <div class="row">
          {#if remembered}
            <button class="btn primary" disabled={working} onclick={() => run(() => app.reconnectFolder())}>Reconnect</button>
            <button class="btn ghost" disabled={working} onclick={() => run(() => app.chooseBindingsDir())}>
              Choose a different folder
            </button>
          {:else}
            <button class="btn primary" disabled={working} onclick={() => run(() => app.chooseBindingsDir())}>
              Choose Bindings folder
            </button>
          {/if}
        </div>
      </section>
    {/if}

    <section class="card">
      <div class="head">
        {@render ico(ICON.file)}
        <h3>Open a .binds file</h3>
      </div>
      <p class="muted">
        {#if mobile.on}
          Pick your bindings file. When you are done, the edited file downloads for you to copy back into the Bindings
          folder on your computer.
        {:else}
          Pick your bindings file, or drop it anywhere on the page. When you apply, the edited file downloads for you to
          copy back into the Bindings folder.
        {/if}
      </p>
      {#if !folderOk}
        <div class="pathbox">
          <span class="small muted">Elite keeps it here:</span>
          <code class="path">{BINDINGS_PATH}</code>
        </div>
      {/if}
      <div class="row">
        <input bind:this={fileInput} type="file" accept=".binds,.xml" class="sr-only" tabindex="-1" onchange={pickFile} />
        <button class={folderOk ? 'btn' : 'btn primary'} disabled={working} onclick={() => fileInput?.click()}>
          Open file…
        </button>
      </div>
    </section>
  </div>

  {#if !folderOk && !mobile.on}
    <p class="note muted">
      This browser cannot edit folders in place. Use Chrome or Edge, or the desktop app, to apply changes straight to the
      game.
    </p>
  {/if}

  <div class="foot">
    <p class="privacy faint">
      {@render ico(ICON.lock)}
      Everything stays on this {mobile.on ? 'device' : 'computer'}. Nothing is uploaded.
    </p>
    {#if !app.isSample}
      <button class="btn ghost small" disabled={working} onclick={() => run(() => app.openSample())}>
        Back to the sample bindings
      </button>
    {/if}
  </div>
</Modal>

<style>
  .options {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
    gap: 14px;
  }
  .card {
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    background: var(--panel);
    padding: 16px 16px 14px;
    display: flex;
    flex-direction: column;
    gap: 10px;
    min-width: 0;
  }
  .card.lead {
    border-color: #ff8a1f55;
  }
  .head {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .head .ico {
    width: 20px;
    height: 20px;
    stroke: var(--fg-muted);
  }
  .lead .head .ico {
    stroke: var(--accent);
  }
  .card p {
    font-size: var(--fs-sm);
  }
  .row {
    margin-top: auto;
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
  .pathbox {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .pathrow {
    display: flex;
    gap: 6px;
    align-items: stretch;
  }
  .path {
    flex: 1;
    min-width: 0;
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
  .warn {
    padding: 10px 12px;
    border-radius: var(--radius);
    border: 1px solid color-mix(in srgb, var(--warn) 45%, transparent);
    background: color-mix(in srgb, var(--warn) 10%, transparent);
    font-size: var(--fs-sm);
  }
  .note {
    font-size: var(--fs-sm);
  }
  .foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
  }
  .privacy {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: var(--fs-sm);
  }
  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip: rect(0 0 0 0);
    white-space: nowrap;
  }
</style>
