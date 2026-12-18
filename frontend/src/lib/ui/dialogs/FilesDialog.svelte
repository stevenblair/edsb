<script lang="ts">
  // Where the bindings come from and which file is open: the game's Bindings folder (change it,
  // show it), the preset the game uses, and the other .binds files there to switch to. Opened from
  // the file name's menu in the top bar (it used to be the first section of Settings).
  import { untrack } from 'svelte'
  import Modal from '../kit/Modal.svelte'
  import { app } from '../../app/store.svelte'
  import { formatBytes, formatDateTime, plural } from '../panels-util/format'
  import { ICON } from '../panels-util/icons'

  const open = $derived(app.dialog === 'files')
  let confirmFile = $state('')

  $effect(() => {
    if (!open) return
    untrack(() => (confirmFile = ''))
  })

  const s = $derived(app.backendState)
  const kind = $derived(s?.kind ?? 'file')
  const dir = $derived(app.listing?.dir || s?.bindingsDir || '')
  const files = $derived(app.listing?.files ?? [])
  const CATS = ['General', 'Ship', 'SRV', 'On foot']
  const preset = $derived(app.listing?.startPreset ?? [])
  const samePreset = $derived(preset.length > 0 && preset.every((p) => p === preset[0]))

  function close() {
    app.dialog = 'none'
  }

  async function openOther(name: string) {
    if (app.dirty && confirmFile !== name) {
      confirmFile = name
      return
    }
    confirmFile = ''
    await app.openFile(name)
  }
</script>

{#snippet ico(d: string)}
  <svg viewBox="0 0 24 24" class="ico" aria-hidden="true"><path {d} /></svg>
{/snippet}

{#snippet footer()}
  <button class="btn" onclick={close}>Close</button>
{/snippet}

<Modal {open} title="Bindings files" width={720} onclose={close} {footer}>
  <section aria-label="Where the bindings come from">
    <div class="where">
      <span class="eyebrow">{kind === 'file' ? 'Opened from' : 'Bindings folder'}</span>
      <code class="path">{dir || 'Not connected'}</code>
      <div class="acts">
        {#if app.isDesktop || s?.can.chooseDirs || app.backends?.folderSupported}
          <button class="btn small" onclick={() => app.chooseBindingsDir()}>
            {kind === 'file' ? 'Connect folder…' : 'Change…'}
          </button>
        {/if}
        {#if s?.can.openFolder && dir}
          <button class="btn small" onclick={() => app.openFolder(dir)}>{@render ico(ICON.folder)} Open folder</button>
        {/if}
      </div>
    </div>

    {#if preset.length}
      <p class="kv">
        <span class="faint">Preset the game uses:</span>
        {#if samePreset}
          <strong>{preset[0]}</strong> <span class="faint">for all four categories</span>
        {:else}
          {#each preset as p, i (i)}
            <span class="pc"><span class="faint">{CATS[i] ?? `#${i + 1}`}</span> <strong>{p}</strong></span>
          {/each}
        {/if}
      </p>
    {/if}

    {#if files.length}
      <ul class="files" aria-label="Bindings files">
        {#each files as f (f.name)}
          {@const editing = f.name === app.fileName}
          {@const active = f.name === app.listing?.active}
          <li class:editing>
            <div class="fmain">
              <span class="fname">{f.name}</span>
              <span class="faint fmeta">{formatDateTime(f.modified)} · {formatBytes(f.size)}</span>
            </div>
            <div class="tags">
              {#if active && kind !== 'file'}<span class="chip ok">Game loads this</span>{/if}
              {#if editing}<span class="chip sel">Editing</span>{/if}
            </div>
            {#if !editing}
              <button class="btn small" onclick={() => openOther(f.name)}>Open</button>
            {/if}
            {#if confirmFile === f.name}
              <div class="confirm">
                <span>Discard your {plural(app.changes.length, 'unsaved edit')} and open {f.name}?</span>
                <button class="btn small danger" onclick={() => openOther(f.name)}>Discard and open</button>
                <button class="btn small ghost" onclick={() => (confirmFile = '')} {@attach (el) => el.focus()}>Cancel</button>
              </div>
            {/if}
          </li>
        {/each}
      </ul>
    {/if}
  </section>
</Modal>

<style>
  section {
    display: flex;
    flex-direction: column;
    gap: 8px;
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
  .where {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 10px;
  }
  .path {
    flex: 1 1 260px;
    min-width: 0;
    font-family: var(--font-mono);
    font-size: var(--fs-xs);
    padding: 5px 8px;
    border-radius: var(--radius);
    background: var(--bg-sunken);
    border: 1px solid var(--line);
    overflow-wrap: anywhere;
  }
  .acts {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .kv {
    font-size: var(--fs-sm);
    display: flex;
    flex-wrap: wrap;
    gap: 4px 12px;
  }
  .files {
    list-style: none;
    margin: 0;
    padding: 0;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--bg-sunken);
  }
  .files li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 10px;
    padding: 7px 12px;
    border-top: 1px solid var(--line);
    font-size: var(--fs-sm);
  }
  .files li:first-child {
    border-top: 0;
  }
  .files li.editing {
    box-shadow: inset 2px 0 0 var(--accent);
  }
  .fmain {
    flex: 1 1 220px;
    min-width: 0;
    display: flex;
    flex-direction: column;
  }
  .fname {
    font-family: var(--font-mono);
    font-size: var(--fs-sm);
  }
  .fmeta {
    font-size: var(--fs-xs);
  }
  .tags {
    display: flex;
    gap: 6px;
  }
  .chip.ok {
    color: var(--ok);
    border-color: #4fd18b55;
  }
  .chip.sel {
    color: var(--accent);
    border-color: #ff8a1f66;
  }
  .confirm {
    flex-basis: 100%;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 8px;
    padding: 6px 0 2px;
  }
</style>
