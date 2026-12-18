<script lang="ts">
  // Review-before-write. Nothing is written until the pilot presses the primary button.
  import { untrack } from 'svelte'
  import Modal from '../kit/Modal.svelte'
  import { app, keyLabel, type ApplyCheck } from '../../app/store.svelte'
  import { actionMeta, groupDef } from '../../catalog'
  import type { Change, Conflict } from '../../core/types'
  import { SLOT_LABEL, changeVerb, groupChanges, actionCount } from '../panels-util/changes'
  import { plural } from '../panels-util/format'
  import { ICON } from '../panels-util/icons'
  import { closeWindowNow } from '../../backend/desktop'

  const open = $derived(app.dialog === 'apply')
  let check = $state<ApplyCheck | null>(null)
  let checking = $state(false)
  let confirmReload = $state(false)
  let applying = $state(false)

  $effect(() => {
    if (!open) return
    let live = true
    untrack(() => {
      check = null
      confirmReload = false
      checking = true
    })
    untrack(() => app.checkApply())
      .then((c) => {
        if (live) check = c
      })
      .finally(() => {
        if (live) checking = false
      })
    return () => {
      live = false
    }
  })

  const s = $derived(app.backendState)
  const inPlace = $derived(!!s?.can.applyInPlace)
  const changes = $derived(check?.changes ?? [])
  const sections = $derived(
    groupChanges(changes, (a) => {
      const g = groupDef(actionMeta(a).group)
      return g ? { id: g.id, title: g.title, order: g.order } : { id: 'other', title: 'Other', order: 1e9 }
    }),
  )
  const errors = $derived(check?.errors ?? [])
  const conflicts = $derived(app.hotasConflicts)
  const noAutoBackup = $derived(s?.kind === 'folder' && !s.backupDir)
  // A browser cannot see other programs, so when the file is replaced in place the player has to
  // be told what the desktop app would otherwise check for them.
  const cannotSeeGame = $derived(!!s && s.can.applyInPlace && !s.can.detectGame)
  const canApply = $derived(!!check && !checking && !applying && !app.busy && errors.length === 0 && changes.length > 0)

  /** Opened from "Unsaved changes" on closing the window: applying closes it as well. */
  const thenClose = $derived(app.closeAfterApply && app.isDesktop)

  function close() {
    app.dialog = 'none'
    app.closeAfterApply = false
  }

  async function doApply() {
    if (!canApply) return
    applying = true
    const closing = thenClose
    try {
      if (await app.apply()) {
        close()
        if (closing) closeWindowNow()
      }
    } finally {
      applying = false
    }
  }

  async function reload() {
    await app.reload()
    close()
  }

  function conflictText(c: Conflict): string {
    const input = [...c.modifiers, c.key].map((k) => keyLabel(k)).join(' + ')
    return `${input}: ${c.actions.map((a) => actionMeta(a).label).join(', ')}`
  }

  function isEmptyText(t: string) {
    return t === ''
  }

  function slotText(c: Change) {
    return SLOT_LABEL[c.slot]
  }
</script>

{#snippet ico(d: string, cls = '')}
  <svg viewBox="0 0 24 24" class="ico {cls}" aria-hidden="true"><path {d} /></svg>
{/snippet}

{#snippet footer()}
  <!-- svelte-ignore a11y_autofocus -->
  <button class="btn" onclick={close} autofocus>Cancel</button>
  <button class="btn primary" disabled={!canApply} onclick={doApply}>
    {#if applying}
      Applying…
    {:else if inPlace}
      {check?.changedOnDisk ? 'Overwrite and apply' : 'Apply to game'}{thenClose ? ' and close' : ''}
    {:else}
      {@render ico(ICON.download)} Download file
    {/if}
  </button>
{/snippet}

<Modal {open} title="Review changes" width={720} onclose={close} {footer}>
  {#if checking || !check}
    <div class="loading" role="status">
      <span class="spinner" aria-hidden="true"></span> Checking the file and the game…
    </div>
  {:else}
    {#if changes.length === 0}
      <div class="empty">
        {@render ico(ICON.check, 'ok')}
        <div>
          <h3>Nothing to apply</h3>
          <p class="muted">Your bindings match {app.fileName || 'the file'} exactly. Change something first, then come back here.</p>
        </div>
      </div>
    {:else}
      <p class="count">
        <strong>{plural(changes.length, 'change')}</strong> to <span class="file">{app.fileName}</span>
        <span class="faint">· {plural(actionCount(changes), 'action')}</span>
      </p>
    {/if}

    {#if errors.length}
      <div class="box danger" role="alert">
        {@render ico(ICON.error)}
        <div>
          <strong>This can’t be applied yet</strong>
          <ul>
            {#each errors as e (e)}<li>{e}</li>{/each}
          </ul>
        </div>
      </div>
    {/if}

    {#if changes.length}
      {#if check.gameRunning || cannotSeeGame || check.changedOnDisk || conflicts.length || noAutoBackup}
      <div class="warnings" role="group" aria-label="Before you apply">
      {#if cannotSeeGame}
        <div class="w">
          {@render ico(ICON.warn)}
          <div>
            <strong>Close Elite Dangerous before applying</strong>
            <p>
              A browser cannot tell whether the game is running. The game reads bindings only at start-up or when its
              Controls menu opens, and rewrites this file if you change a control in game.
            </p>
          </div>
        </div>
      {/if}

      {#if check.gameRunning}
        <div class="w">
          {@render ico(ICON.warn)}
          <div>
            <strong>Elite Dangerous is running</strong>
            <p>
              It reads bindings only at start-up or when its Controls menu opens, and rewrites this file if you change a
              control in game. Close the game first.
            </p>
          </div>
        </div>
      {/if}

      {#if check.changedOnDisk}
        <div class="w">
          {@render ico(ICON.warn)}
          <div>
            <strong>{app.fileName} changed on disk since it was loaded</strong>
            <p>
              Something else (usually the game) saved it. Applying overwrites those changes; reloading keeps them and
              discards your edits here.
            </p>
            <div class="acts">
              {#if confirmReload}
                <span class="confirm">Discard your {plural(changes.length, 'edit')} and reload?</span>
                <button class="btn small danger" onclick={reload}>Discard and reload</button>
                <button class="btn small ghost" onclick={() => (confirmReload = false)} {@attach (el) => el.focus()}>Keep my edits</button>
              {:else}
                <button class="btn small" onclick={() => (confirmReload = true)}>Reload from disk…</button>
              {/if}
            </div>
          </div>
        </div>
      {/if}

      {#if conflicts.length}
        <div class="w">
          {@render ico(ICON.warn)}
          <div>
            <strong>{plural(conflicts.length, 'conflict')} on your {app.rig.rig.phrase}</strong>
            <p>The game will fire every one of these actions together. You can still apply and fix them later.</p>
            <ul class="clist">
              {#each conflicts.slice(0, 3) as c (`${c.key.device}:${c.key.key}:${c.modifiers.map((m) => m.key).join('+')}|${c.actions.join()}|${c.contexts.join()}`)}
                <li>{conflictText(c)}</li>
              {/each}
              {#if conflicts.length > 3}<li class="faint">and {conflicts.length - 3} more</li>{/if}
            </ul>
          </div>
        </div>
      {/if}

      {#if noAutoBackup}
        <div class="w">
          {@render ico(ICON.warn)}
          <div>
            <strong>No backup folder chosen</strong>
            <p>Without one, no automatic backup is taken before the file is replaced.</p>
            <div class="acts">
              <button class="btn small" onclick={() => app.chooseBackupDir()}>Choose backup folder…</button>
            </div>
          </div>
        </div>
      {/if}
      </div>
      {/if}

      <div class="changes">
        {#each sections as sec (sec.id)}
          <section>
            <h4 class="eyebrow">{sec.title}</h4>
            <ul>
              {#each sec.actions as a (a.action)}
                {@const m = actionMeta(a.action)}
                <li class="action">
                  <div class="label tone-{m.tone}">{m.label}</div>
                  <ul class="lines">
                    {#each a.changes as c (c.slot)}
                      <li class="line">
                        <span class="slot faint">{slotText(c)}</span>
                        <span class="vals">
                          {#if c.type === 'option'}
                            <s class="before">{c.before || '—'}</s>
                            <span class="arrow" aria-label="becomes">→</span>
                            <span class="after">{c.after || '—'}</span>
                          {:else if c.type === 'bound'}
                            <span class="tag add">{changeVerb(c)}</span>
                            <span class="after tone-{m.tone}">{c.after}</span>
                          {:else if c.type === 'unbound'}
                            <span class="tag rm">{changeVerb(c)}</span>
                            <s class="before">{c.before}</s>
                          {:else}
                            <s class="before">{isEmptyText(c.before) ? '—' : c.before}</s>
                            <span class="arrow" aria-label="becomes">→</span>
                            <span class="after tone-{m.tone}">{c.after}</span>
                          {/if}
                        </span>
                      </li>
                    {/each}
                  </ul>
                </li>
              {/each}
            </ul>
          </section>
        {/each}
      </div>

      <p class="what">
        {@render ico(inPlace ? ICON.shield : ICON.download)}
        <span>
          {#if inPlace && !noAutoBackup}
            A backup is saved to <span class="mono">{s?.backupDir}</span> first, then
            <span class="mono">{app.fileName}</span> is replaced.
          {:else if inPlace}
            <span class="mono">{app.fileName}</span> in <span class="mono">{s?.bindingsDir}</span> is replaced.
          {:else}
            The edited <span class="mono">{app.fileName}</span> will download; copy it into your Bindings folder, replacing
            the old one.
          {/if}
          {#if !s?.can.detectGame}
            Then restart the game or reopen its Controls menu.
          {/if}
        </span>
      </p>
    {/if}
  {/if}
</Modal>

<style>
  .loading {
    display: flex;
    align-items: center;
    gap: 10px;
    color: var(--fg-muted);
    padding: 24px 0;
  }
  .spinner {
    width: 16px;
    height: 16px;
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
  .ico {
    width: 16px;
    height: 16px;
    flex: none;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .empty {
    display: flex;
    gap: 12px;
    align-items: flex-start;
    padding: 16px 4px;
  }
  .empty .ico {
    width: 22px;
    height: 22px;
    stroke: var(--ok);
  }
  .empty p {
    margin-top: 4px;
    font-size: var(--fs-sm);
  }
  .count {
    font-size: var(--fs-md);
  }
  .file,
  .mono {
    font-family: var(--font-mono);
    font-size: 0.92em;
  }
  .box {
    display: flex;
    gap: 10px;
    padding: 10px 12px;
    border-radius: var(--radius);
    border: 1px solid;
    font-size: var(--fs-sm);
  }
  .box > .ico {
    margin-top: 2px;
  }
  .box ul {
    margin: 4px 0 0;
    padding-left: 18px;
  }
  .box.danger {
    border-color: #ff5d5d66;
    background: #ff5d5d12;
  }
  .box.danger > .ico {
    stroke: var(--danger);
  }
  .warnings {
    border: 1px solid #ffc24744;
    background: #ffc2470d;
    border-radius: var(--radius);
    font-size: var(--fs-sm);
  }
  .w {
    display: flex;
    gap: 10px;
    padding: 9px 12px;
  }
  .w + .w {
    border-top: 1px solid #ffc24726;
  }
  .w > .ico {
    margin-top: 2px;
    stroke: var(--warn);
  }
  .w p {
    color: var(--fg-muted);
    margin-top: 1px;
  }
  .w ul {
    margin: 3px 0 0;
    padding-left: 18px;
  }
  .clist {
    color: var(--fg-muted);
  }
  .acts {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    margin-top: 6px;
  }
  .confirm {
    font-weight: 600;
    margin-right: 4px;
  }
  .changes {
    display: flex;
    flex-direction: column;
    gap: 14px;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--bg-sunken);
    padding: 12px 14px;
  }
  .changes ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .changes h4 {
    margin: 0 0 6px;
  }
  .action {
    display: grid;
    grid-template-columns: minmax(150px, 34%) 1fr;
    gap: 2px 14px;
    padding: 6px 0;
    border-top: 1px solid var(--line);
  }
  section > ul > .action:first-child {
    border-top: 0;
  }
  .label {
    font-weight: 600;
    font-size: var(--fs-sm);
  }
  .lines {
    display: flex;
    flex-direction: column;
    gap: 3px;
  }
  .line {
    display: flex;
    gap: 10px;
    font-size: var(--fs-sm);
    min-width: 0;
  }
  .slot {
    flex: none;
    width: 74px;
    font-size: var(--fs-xs);
    padding-top: 2px;
  }
  .vals {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 4px 8px;
    min-width: 0;
  }
  .before {
    color: var(--fg-faint);
    text-decoration-color: var(--fg-faint);
  }
  .after {
    font-weight: 600;
  }
  .after:not([class*='tone-']) {
    color: var(--fg);
  }
  .arrow {
    color: var(--fg-faint);
  }
  .tag {
    font-size: var(--fs-xs);
    font-weight: 700;
    padding: 0 6px;
    border-radius: 4px;
  }
  .tag.add {
    color: var(--ok);
    background: #4fd18b1a;
  }
  .tag.rm {
    color: var(--fg-muted);
    background: var(--panel);
  }
  .what {
    display: flex;
    gap: 10px;
    font-size: var(--fs-sm);
    color: var(--fg-muted);
  }
  .what .ico {
    margin-top: 2px;
    stroke: var(--fg-muted);
  }
  @media (max-width: 640px) {
    .action {
      grid-template-columns: 1fr;
    }
  }
</style>
