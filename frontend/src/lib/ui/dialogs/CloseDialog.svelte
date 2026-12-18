<script lang="ts">
  // Desktop: the window was asked to close while edits are not applied to the game yet. Go holds
  // the window open and leaves the choice to this dialog.
  import Modal from '../kit/Modal.svelte'
  import { app } from '../../app/store.svelte'
  import { closeWindowNow } from '../../backend/desktop'
  import { diag } from '../../input/desktop'
  import { plural } from '../panels-util/format'

  const open = $derived(app.dialog === 'close')
  const pending = $derived(app.changes.length)
  const inPlace = $derived(!!app.backendState?.can.applyInPlace)

  function cancel() {
    diag('close dialog: keep open')
    app.dialog = 'none'
  }

  function discard() {
    diag('close dialog: discard and close')
    app.dialog = 'none'
    closeWindowNow()
  }

  function review() {
    diag('close dialog: review and apply')
    app.closeAfterApply = true
    app.dialog = 'apply'
  }
</script>

{#snippet footer()}
  <button class="btn danger" onclick={discard}>Discard and close</button>
  <span class="gap"></span>
  <!-- svelte-ignore a11y_autofocus -->
  <button class="btn" onclick={cancel} autofocus={!inPlace}>Cancel</button>
  {#if inPlace}
    <!-- svelte-ignore a11y_autofocus -->
    <button class="btn primary" onclick={review} autofocus>Review and apply…</button>
  {/if}
{/snippet}

<Modal {open} title="Unsaved changes" width={480} onclose={cancel} {footer}>
  <p>
    {#if pending > 0}
      You have {plural(pending, 'binding change')} in {app.fileName} that {pending === 1 ? 'is' : 'are'} not applied to the game yet.
    {:else}
      You have binding changes that are not applied to the game yet.
    {/if}
    Closing now throws {pending === 1 ? 'it' : 'them'} away.
  </p>
  {#if app.parkedDirtyFile}
    <p class="muted">
      Not applied yet either, in the file for your other controls: {app.parkedDirtyFile}. Switch the view to those
      controls and apply there to keep them.
    </p>
  {/if}
  {#if inPlace}
    <p class="muted">Review and apply them instead, and the window closes once they are written. A backup is taken before anything is changed.</p>
  {/if}
</Modal>

<style>
  p {
    margin: 0;
    line-height: 1.5;
  }
  .gap {
    flex: 1;
  }
</style>
