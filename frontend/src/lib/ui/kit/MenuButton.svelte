<script lang="ts">
  // A button that opens a small menu (the ARIA menu button pattern). Items are commands or, with
  // `checked`, the choices of a radio group. Arrow keys, Home and End move between items; Enter or
  // Space picks one, as does an item's shortcut key (`key`); Esc, Tab or a click elsewhere
  // closes the menu. Two looks for the button: the
  // dark controls that float over the 3D view ('floating'), or a plain ghost button for a bar.
  import { tick, type Snippet } from 'svelte'
  import { menuStep, type MenuItem } from './menu'

  interface Props {
    /** What the button shows. */
    label: Snippet
    /** The button's accessible name. */
    ariaLabel: string
    title?: string
    items: MenuItem[]
    onselect: (id: string) => void
    /** Which edge of the button the menu lines up with. */
    align?: 'start' | 'end'
    /** 'floating': over the 3D view. 'bar': a plain ghost button, as in the top bar. */
    variant?: 'floating' | 'bar'
    /** Show the small down arrow after the label (off for an icon-only "more" button). */
    chevron?: boolean
  }
  let { label, ariaLabel, title, items, onselect, align = 'start', variant = 'floating', chevron = true }: Props = $props()

  let open = $state(false)
  let root: HTMLDivElement | undefined = $state()
  let button: HTMLButtonElement | undefined = $state()
  const menuId = `menu-${Math.random().toString(36).slice(2, 9)}`

  const itemEls = () => [...(root?.querySelectorAll<HTMLButtonElement>('[data-mi]') ?? [])]

  async function show(focus: 'first' | 'last' | 'checked') {
    open = true
    await tick()
    const els = itemEls()
    const enabled = (j: number) => !items[j]?.disabled
    let j = -1
    if (focus === 'checked') j = items.findIndex((it, k) => it.checked && enabled(k))
    if (j < 0) j = menuStep(focus === 'last' ? 'End' : 'Home', -1, items.length, (k) => !enabled(k))
    els[j]?.focus()
  }

  function hide(refocus: boolean) {
    open = false
    if (refocus) button?.focus()
  }

  function pick(it: MenuItem) {
    if (it.disabled) return
    hide(true)
    onselect(it.id)
  }

  function onButtonKey(e: KeyboardEvent) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      void show(e.key === 'ArrowUp' ? 'last' : 'checked')
    }
  }

  function onMenuKey(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      hide(true)
      return
    }
    if (e.key === 'Tab') {
      hide(false)
      return
    }
    // An item's shortcut key picks it, as the same key does with the menu shut.
    if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const hit = items.find((it) => it.key && it.key.toUpperCase() === e.key.toUpperCase())
      if (hit) {
        e.preventDefault()
        e.stopPropagation()
        pick(hit)
        return
      }
    }
    const els = itemEls()
    const i = els.indexOf(document.activeElement as HTMLButtonElement)
    const j = menuStep(e.key, i, items.length, (k) => !!items[k]?.disabled)
    if (j >= 0) {
      e.preventDefault()
      els[j]?.focus()
    }
  }

  // A click or tap anywhere else closes the menu.
  $effect(() => {
    if (!open) return
    const away = (e: PointerEvent) => {
      if (root && !root.contains(e.target as Node)) hide(false)
    }
    window.addEventListener('pointerdown', away, true)
    return () => window.removeEventListener('pointerdown', away, true)
  })
</script>

<div class="mb" bind:this={root}>
  <button
    bind:this={button}
    type="button"
    class="trigger"
    class:open
    class:bar={variant === 'bar'}
    aria-haspopup="menu"
    aria-expanded={open}
    aria-controls={open ? menuId : undefined}
    aria-label={ariaLabel}
    {title}
    onclick={() => (open ? hide(false) : void show('checked'))}
    onkeydown={onButtonKey}
  >
    {@render label()}
    {#if chevron}<svg class="chev" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6.5l4 4 4-4" /></svg>{/if}
  </button>
  {#if open}
    <!-- Phones only (CSS): dims what is behind the menu sheet. A tap on it closes the menu. -->
    <div class="scrim" aria-hidden="true"></div>
    <!-- svelte-ignore a11y_interactive_supports_focus -->
    <div class="menu" class:end={align === 'end'} id={menuId} role="menu" aria-label={ariaLabel} tabindex="-1" onkeydown={onMenuKey}>
      {#each items as it, i (it.id)}
        {#if it.separator && i > 0}<div class="sep" role="separator"></div>{/if}
        <button
          type="button"
          data-mi
          role={it.checked === undefined ? 'menuitem' : 'menuitemradio'}
          aria-checked={it.checked === undefined ? undefined : it.checked}
          aria-disabled={it.disabled || undefined}
          class:checked={it.checked}
          tabindex="-1"
          title={it.title}
          onclick={() => pick(it)}
        >
          {#if it.checked !== undefined}
            <svg class="tick" class:on={it.checked} viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" /></svg>
          {/if}
          <span class="lbl">{it.label}</span>
          {#if it.note}<span class="note">{it.note}</span>{/if}
        </button>
      {/each}
    </div>
  {/if}
</div>

<style>
  .mb {
    position: relative;
    display: inline-flex;
  }
  .trigger {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 30px;
    padding: 0 8px 0 10px;
    border: 1px solid var(--line);
    border-radius: 7px;
    background: #121821d9;
    box-shadow: 0 2px 10px #0006;
    color: var(--fg-muted);
    font-size: var(--fs-xs);
    letter-spacing: 0.02em;
    white-space: nowrap;
    cursor: pointer;
  }
  .trigger:hover,
  .trigger.open {
    color: var(--fg);
    background: var(--panel-hover);
  }
  /* In a bar: like the app's ghost buttons (.btn.ghost). */
  .trigger.bar {
    height: 32px;
    padding: 0 8px;
    border-color: transparent;
    border-radius: var(--radius);
    background: transparent;
    box-shadow: none;
    font-size: var(--fs-sm);
    font-weight: 600;
    letter-spacing: 0;
  }
  .trigger.bar:hover,
  .trigger.bar.open {
    background: var(--panel-hover);
  }
  .trigger :global(svg) {
    width: 14px;
    height: 14px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.4;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .chev {
    margin-left: -1px;
    opacity: 0.8;
  }
  .menu {
    position: absolute;
    top: calc(100% + 4px);
    left: 0;
    z-index: 40;
    display: flex;
    flex-direction: column;
    min-width: 168px;
    padding: 4px;
    border: 1px solid var(--line-strong);
    border-radius: 8px;
    background: #151c26f5;
    box-shadow: var(--shadow);
  }
  .menu.end {
    left: auto;
    right: 0;
  }
  .menu button {
    display: flex;
    align-items: center;
    gap: 8px;
    height: 28px;
    padding: 0 10px;
    border: 0;
    border-radius: 5px;
    background: transparent;
    color: var(--fg);
    font-size: var(--fs-sm);
    text-align: left;
    white-space: nowrap;
    cursor: pointer;
  }
  .menu button:hover,
  .menu button:focus-visible {
    background: var(--panel-hover);
    outline: none;
  }
  .menu button[aria-disabled='true'] {
    color: var(--fg-faint);
    cursor: default;
  }
  .lbl {
    flex: 1;
  }
  .note {
    color: var(--fg-faint);
    font-family: var(--font-mono);
    font-size: var(--fs-xs);
  }
  .tick {
    flex: none;
    width: 14px;
    height: 14px;
    fill: none;
    stroke: var(--accent);
    stroke-width: 1.8;
    stroke-linecap: round;
    stroke-linejoin: round;
    visibility: hidden;
  }
  .tick.on {
    visibility: visible;
  }
  .sep {
    height: 1px;
    margin: 4px 6px;
    background: var(--line);
  }
  .scrim {
    display: none;
  }
  /* Phones (app/mobile MOBILE_QUERY): the menu rises from the bottom of the screen. */
  @media (max-width: 760px), (pointer: coarse) and (max-height: 500px) {
    .scrim {
      display: block;
      position: fixed;
      inset: 0;
      z-index: 90;
      background: #05080c99;
    }
    .menu,
    .menu.end {
      position: fixed;
      top: auto;
      left: 0;
      right: 0;
      bottom: 0;
      z-index: 91;
      max-height: 70vh;
      overflow-y: auto;
      padding: 8px 8px calc(8px + env(safe-area-inset-bottom));
      border-radius: 14px 14px 0 0;
      background: var(--bg-raised);
    }
    .menu button {
      height: 48px;
      padding: 0 14px;
      font-size: 16px;
      white-space: normal;
    }
    .note {
      font-size: 14px;
    }
  }
</style>
