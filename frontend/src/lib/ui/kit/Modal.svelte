<script lang="ts">
  // Accessible modal dialog built on <dialog>. Closes on Esc and, unless told not to, on a click
  // outside it.
  import type { Snippet } from 'svelte'

  interface Props {
    open: boolean
    title: string
    /** Max width in px. */
    width?: number
    onclose: () => void
    children: Snippet
    /** Buttons row, right-aligned. */
    footer?: Snippet
    /** A click outside the dialog closes it (on by default). */
    backdropCloses?: boolean
  }
  let { open, title, width = 640, onclose, children, footer, backdropCloses = true }: Props = $props()

  let el: HTMLDialogElement | undefined = $state()

  // A colour picker opened from inside the dialog is a pop-up of the browser's own: the click that
  // dismisses it lands outside the dialog. That one click is not taken as "close the dialog".
  let pickerOpen = false
  // Only a click that also started outside the dialog closes it (not a drag out of a text field).
  let downOutside = false
  const isColourInput = (t: EventTarget | null) => t instanceof HTMLInputElement && t.type === 'color'

  $effect(() => {
    if (!el) return
    if (open && !el.open) el.showModal()
    else if (!open && el.open) el.close()
  })
</script>

<dialog
  bind:this={el}
  style:max-width="{width}px"
  aria-label={title}
  oncancel={(e) => {
    e.preventDefault()
    onclose()
  }}
  onpointerdown={(e) => {
    downOutside = e.target === el && !pickerOpen
    pickerOpen = false
  }}
  onclick={(e) => {
    if (isColourInput(e.target)) pickerOpen = true
    else if (backdropCloses && e.target === el && downOutside) onclose()
    downOutside = false
  }}
  onkeydown={(e) => {
    // Enter / Esc close the picker without a click
    if (pickerOpen && (e.key === 'Escape' || e.key === 'Enter')) pickerOpen = false
  }}
>
  {#if open}
    <div class="frame">
      <header>
        <h2>{title}</h2>
        <button class="btn ghost icon small" aria-label="Close" onclick={onclose}>✕</button>
      </header>
      <div class="body scroll">{@render children()}</div>
      {#if footer}
        <footer>{@render footer()}</footer>
      {/if}
    </div>
  {/if}
</dialog>

<style>
  dialog {
    width: calc(100vw - 32px);
    max-height: calc(100vh - 48px);
    padding: 0;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-lg);
    background: var(--bg-raised);
    color: var(--fg);
    box-shadow: var(--shadow);
    overflow: hidden;
  }
  dialog::backdrop {
    background: #05080cbf;
    backdrop-filter: blur(2px);
  }
  .frame {
    display: flex;
    flex-direction: column;
    max-height: calc(100vh - 50px);
  }
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 14px 16px 12px 20px;
    border-bottom: 1px solid var(--line);
  }
  .body {
    padding: 18px 20px;
    display: flex;
    flex-direction: column;
    gap: 14px;
    min-height: 0;
  }
  /* Phones (app/mobile MOBILE_QUERY): the dialog takes the screen. */
  @media (max-width: 760px), (pointer: coarse) and (max-height: 500px) {
    dialog {
      width: 100vw;
      max-width: 100vw !important;
      height: 100dvh;
      max-height: 100dvh;
      margin: 0;
      border: 0;
      border-radius: 0;
    }
    .frame {
      height: 100%;
      max-height: 100dvh;
      padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);
    }
    .body {
      flex: 1;
    }
    header button {
      min-width: 44px;
      min-height: 44px;
    }
  }
  footer {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    padding: 12px 16px;
    border-top: 1px solid var(--line);
    background: var(--panel);
  }
</style>
