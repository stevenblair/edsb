<script lang="ts">
  // Website only: drop a .binds file anywhere on the page to open it.
  import { app } from '../app/store.svelte'

  let dragging = $state(false)

  $effect(() => {
    let depth = 0
    const hasFiles = (e: DragEvent) => !!e.dataTransfer && [...e.dataTransfer.types].includes('Files')
    const enter = (e: DragEvent) => {
      if (!hasFiles(e)) return
      depth++
      dragging = true
    }
    const leave = () => {
      depth = Math.max(0, depth - 1)
      if (!depth) dragging = false
    }
    const over = (e: DragEvent) => {
      if (!hasFiles(e)) return
      e.preventDefault()
      e.dataTransfer!.dropEffect = 'copy'
    }
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return
      e.preventDefault()
      depth = 0
      dragging = false
      const f = e.dataTransfer!.files[0]
      if (!f) return
      const n = app.changes.length
      if (n && !confirm(`Open ${f.name}? Your ${n} unsaved change${n === 1 ? '' : 's'} will be discarded.`)) return
      void app.openLocalFile(f).then((ok) => {
        if (ok && app.dialog === 'open') app.dialog = 'none'
      })
    }
    window.addEventListener('dragenter', enter)
    window.addEventListener('dragleave', leave)
    window.addEventListener('dragover', over)
    window.addEventListener('drop', drop)
    return () => {
      window.removeEventListener('dragenter', enter)
      window.removeEventListener('dragleave', leave)
      window.removeEventListener('dragover', over)
      window.removeEventListener('drop', drop)
    }
  })
</script>

{#if dragging}
  <div class="drop" aria-hidden="true">
    <div class="dropbox">Drop your .binds file to open it</div>
  </div>
{/if}

<style>
  .drop {
    position: fixed;
    inset: 0;
    display: grid;
    place-items: center;
    background: #05080ccc;
    z-index: 50;
    pointer-events: none;
  }
  .dropbox {
    padding: 40px 56px;
    border: 2px dashed var(--accent);
    border-radius: var(--radius-lg);
    color: var(--fg);
    font-family: var(--font-display);
    font-size: var(--fs-lg);
    background: var(--accent-soft);
  }
</style>
