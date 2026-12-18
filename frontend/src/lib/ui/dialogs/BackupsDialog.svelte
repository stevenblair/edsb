<script lang="ts">
  // Make, find and restore backups. Honest about what each backend can do.
  import { untrack } from 'svelte'
  import Modal from '../kit/Modal.svelte'
  import { app } from '../../app/store.svelte'
  import type { BackupInfo } from '../../backend/types'
  import { formatBytes, formatDateTime, plural, reasonLabel, relativeAge } from '../panels-util/format'
  import { ICON } from '../panels-util/icons'

  const open = $derived(app.dialog === 'backups')
  let label = $state('')
  let confirmId = $state('')
  let working = $state(false)
  let now = $state(Date.now())

  $effect(() => {
    if (!open) return
    untrack(() => {
      confirmId = ''
      now = Date.now()
      void app.refreshState()
      void app.refreshBackups()
    })
  })

  const s = $derived(app.backendState)
  const kind = $derived(s?.kind ?? 'file')
  const backupDir = $derived(s?.backupDir ?? '')
  /** Browser folder mode without a granted backup folder: backups fall back to zip downloads. */
  const zipFallback = $derived(kind === 'folder' && !backupDir)
  const listed = $derived(kind !== 'file' && !zipFallback)
  const list = $derived([...app.backups].sort((a, b) => b.created.localeCompare(a.created)))

  function close() {
    app.dialog = 'none'
  }

  async function backUp() {
    if (working) return
    working = true
    try {
      if (await app.createBackup(label.trim())) label = ''
      now = Date.now()
    } finally {
      working = false
    }
  }

  async function restore(b: BackupInfo) {
    working = true
    try {
      if (await app.restoreBackup(b.id)) confirmId = ''
      now = Date.now()
    } finally {
      working = false
    }
  }
</script>

{#snippet ico(d: string)}
  <svg viewBox="0 0 24 24" class="ico" aria-hidden="true"><path {d} /></svg>
{/snippet}

{#snippet footer()}
  <button class="btn" onclick={close}>Close</button>
{/snippet}

<Modal {open} title="Backups" width={720} onclose={close} {footer}>
  <p class="intro muted">
    {#if kind === 'desktop'}
      Each backup is a full copy of the game’s Options folder: your bindings plus the game’s other control and display
      settings.
    {:else if kind === 'folder'}
      Each backup is a copy of your Bindings folder{zipFallback ? '' : ', saved into a folder you allowed this page to use'}.
    {:else}
      A backup downloads a zip of {app.fileName || 'your bindings file'} as you first opened it, before any edits. Your
      browser keeps downloads, so they are not listed here.
    {/if}
  </p>

  <form
    class="make"
    onsubmit={(e) => {
      e.preventDefault()
      void backUp()
    }}
  >
    <label for="backup-label" class="lbl">Label <span class="faint">(optional)</span></label>
    <div class="makerow">
      <input
        id="backup-label"
        class="input"
        maxlength="60"
        placeholder="e.g. before trying new throttle layout"
        bind:value={label}
        autocomplete="off"
      />
      <button class="btn primary" type="submit" disabled={working || !!app.busy || !app.doc}>
        {#if kind === 'file' || zipFallback}{@render ico(ICON.download)} Download backup{:else}Back up now{/if}
      </button>
    </div>
  </form>

  {#if kind === 'folder' && zipFallback}
    <div class="box">
      {@render ico(ICON.folder)}
      <div>
        <strong>Choose where backups go</strong>
        <p class="muted">
          Pick a folder outside the game’s Bindings folder (Documents is a good place). Until you do, backups download as a
          zip and no automatic backup is taken before applying.
        </p>
        <div class="acts">
          <button class="btn small" onclick={() => app.chooseBackupDir()}>Choose backup folder…</button>
        </div>
      </div>
    </div>
  {:else if kind !== 'file'}
    <div class="where">
      <span class="eyebrow">Saved in</span>
      <code class="path">{backupDir}</code>
      <div class="whereacts">
        {#if s?.can.chooseDirs}
          <button class="btn small" onclick={() => app.chooseBackupDir()}>Change…</button>
        {/if}
        {#if s?.can.openFolder}
          <button class="btn small" onclick={() => app.openFolder(backupDir)}>{@render ico(ICON.folder)} Open folder</button>
        {/if}
      </div>
    </div>
  {/if}

  <p class="guarantee">
    {@render ico(ICON.shield)}
    <span>Every backup is a new dated {listed ? 'folder' : 'file'}. Existing backups are never changed or removed.</span>
  </p>

  {#if listed}
    {#if list.length === 0}
      <div class="empty muted">
        <strong>No backups yet.</strong> One is made automatically before every apply and restore, or make one now.
      </div>
    {:else}
      <ul class="list" aria-label="Backups, newest first">
        {#each list as b (b.id)}
          <li class:confirming={confirmId === b.id}>
            <div class="main">
              <div class="when">
                <span class="date">{formatDateTime(b.created)}</span>
                <span class="faint">{relativeAge(b.created, now)}</span>
              </div>
              <div class="meta">
                <span class="chip" class:auto={b.reason !== 'manual'}>{reasonLabel(b.reason)}</span>
                {#if b.label && b.label !== 'before apply' && b.label !== 'before restore'}
                  <span class="label">{b.label}</span>
                {/if}
                <span class="faint">{plural(b.fileCount, 'file')} · {formatBytes(b.bytes)}</span>
              </div>
            </div>
            <div class="rowacts">
              {#if s?.can.openFolder}
                <button class="btn small ghost" onclick={() => app.openFolder(b.path)}>Show in folder</button>
              {/if}
              {#if s?.can.restore && confirmId !== b.id}
                <button class="btn small" disabled={working} onclick={() => (confirmId = b.id)}>
                  {@render ico(ICON.restore)} Restore…
                </button>
              {/if}
            </div>
            {#if confirmId === b.id}
              <div class="confirm" role="group" aria-label="Confirm restore">
                <p>
                  Restore the bindings from {formatDateTime(b.created)}? Your current bindings are backed up first, so you can
                  come back to them.
                  {#if app.dirty}
                    <strong>Your {plural(app.changes.length, 'unsaved edit')} in this app will be discarded.</strong>
                  {/if}
                </p>
                <div class="acts">
                  <button class="btn small primary" disabled={working} onclick={() => restore(b)}>
                    {working ? 'Restoring…' : 'Restore this backup'}
                  </button>
                  <button class="btn small ghost" disabled={working} onclick={() => (confirmId = '')} {@attach (el) => el.focus()}>Cancel</button>
                </div>
              </div>
            {/if}
          </li>
        {/each}
      </ul>
    {/if}
  {:else if kind === 'file'}
    <p class="faint small">To restore, open the backed-up .binds file from the zip with “Open a .binds file”.</p>
  {/if}
</Modal>

<style>
  .intro {
    font-size: var(--fs-sm);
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
  .make {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .lbl {
    font-size: var(--fs-xs);
    font-weight: 600;
    color: var(--fg-muted);
  }
  .makerow {
    display: flex;
    gap: 8px;
  }
  .makerow .input {
    flex: 1;
  }
  .where {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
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
  .whereacts {
    display: flex;
    gap: 6px;
  }
  .box {
    display: flex;
    gap: 10px;
    padding: 10px 12px;
    border-radius: var(--radius);
    border: 1px solid #ffc24744;
    background: #ffc2470d;
    font-size: var(--fs-sm);
  }
  .box > .ico {
    margin-top: 2px;
    stroke: var(--warn);
  }
  .box p {
    margin-top: 2px;
  }
  .acts {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 8px;
  }
  .guarantee {
    display: flex;
    gap: 8px;
    align-items: flex-start;
    font-size: var(--fs-sm);
    color: var(--fg-muted);
  }
  .guarantee .ico {
    stroke: var(--ok);
    margin-top: 2px;
  }
  .empty {
    padding: 18px;
    border: 1px dashed var(--line-strong);
    border-radius: var(--radius);
    font-size: var(--fs-sm);
    text-align: center;
  }
  .list {
    list-style: none;
    margin: 0;
    padding: 0;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--bg-sunken);
  }
  .list li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 12px;
    padding: 9px 12px;
    border-top: 1px solid var(--line);
  }
  .list li:first-child {
    border-top: 0;
  }
  .list li.confirming {
    background: var(--panel);
  }
  .main {
    flex: 1 1 300px;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 3px;
  }
  .when {
    display: flex;
    gap: 10px;
    align-items: baseline;
    font-size: var(--fs-sm);
  }
  .date {
    font-weight: 600;
  }
  .when .faint {
    font-size: var(--fs-xs);
  }
  .meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 10px;
    font-size: var(--fs-xs);
  }
  .chip.auto {
    border-style: dashed;
  }
  .label {
    color: var(--fg);
    font-size: var(--fs-sm);
  }
  .rowacts {
    display: flex;
    gap: 6px;
  }
  .confirm {
    flex-basis: 100%;
    padding: 8px 10px;
    border-left: 2px solid var(--accent);
    font-size: var(--fs-sm);
    color: var(--fg-muted);
  }
  .confirm strong {
    color: var(--fg);
  }
  .small {
    font-size: var(--fs-xs);
  }
</style>
