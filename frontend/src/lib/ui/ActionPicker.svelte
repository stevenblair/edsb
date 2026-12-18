<script lang="ts">
  // Choose an action for one input. Slides over the inspector. Fully keyboard-driven: type to
  // search, ↑/↓ to move, Enter to pick, Esc to close.
  import { onMount, tick } from 'svelte'
  import { app, keyLabel } from '../app/store.svelte'
  import { actionsByGroup, contextDef, groupTitle, searchActions } from '../catalog'
  import type { ActionMeta, ContextId } from '../catalog/types'
  import type { KeyRef } from '../core/types'
  import type { DeviceControl, DeviceDef } from '../devices/types'
  import { gameKey } from '../devices'
  import { boundWhere, previewBind } from './shell-util/bindings'
  import { targetKind, targetLabel, type InputTarget } from './shell-util/controls'
  import { navIndex } from './shell-util/misc'
  import Icon from './Icon.svelte'

  interface Props {
    device: DeviceDef
    control: DeviceControl
    target: InputTarget
  }
  let { device, control, target }: Props = $props()

  const kind = $derived(targetKind(target.input, target.half))
  // What the game sees: a Steam Controller grip button is the keyboard key Steam sends for it.
  const keyRef = $derived<KeyRef>(target.half ? { device: device.id, key: target.key } : (target.input.bind ?? { device: device.id, key: target.key }))
  let query = $state('')
  let showAll = $state(app.context === 'all')
  let active = $state(0)
  let search: HTMLInputElement | undefined = $state()
  let listEl: HTMLDivElement | undefined = $state()

  // Optional held modifier (button actions only).
  let modOpen = $state(false)
  let modDevice = $state('')
  let modControl = $state('')
  let modKey = $state('')
  const modDev = $derived(app.devices.find((d) => d.id === modDevice))
  const modCtl = $derived(modDev?.controls.find((c) => c.id === modControl))
  const modifier = $derived<KeyRef | null>(modOpen && modDevice && modKey ? gameKey({ device: modDevice, key: modKey }) : null)

  const ctxIds = $derived<ContextId[] | undefined>(
    showAll || app.context === 'all' ? undefined : [app.context as ContextId, 'general'],
  )
  const ctxName = $derived(app.context === 'all' ? 'any situation' : (contextDef(app.context)?.label ?? app.context))

  interface Item {
    meta: ActionMeta
    header?: string
  }

  /** Results, plus whether we had to widen the search beyond the current situation. */
  const results = $derived.by<{ items: Item[]; widened: boolean }>(() => {
    const q = query.trim()
    if (!q) {
      const items: Item[] = []
      for (const g of actionsByGroup()) {
        const acts = g.actions.filter((a) => a.kind === kind && (!ctxIds || a.contexts.some((c) => ctxIds.includes(c))))
        acts.forEach((meta, i) => items.push({ meta, header: i === 0 ? g.group.title : undefined }))
      }
      return { items, widened: false }
    }
    let found = searchActions(q, { kind, contexts: ctxIds })
    let widened = false
    if (!found.length && ctxIds) {
      found = searchActions(q, { kind })
      widened = found.length > 0
    }
    return { items: found.slice(0, 120).map((meta) => ({ meta })), widened }
  })

  $effect(() => {
    void results
    active = 0
  })

  const fmt = (k: KeyRef) => keyLabel(k)

  function pick(meta: ActionMeta) {
    const opts = modifier && kind === 'button' ? { modifiers: [modifier] } : {}
    if (app.bind(meta.name, keyRef, opts)) {
      app.picking = null
      app.select({ deviceId: device.id, controlId: control.id })
    }
  }

  function close() {
    app.picking = null
  }

  async function scrollActive() {
    await tick()
    listEl?.querySelector<HTMLElement>(`[data-i="${active}"]`)?.scrollIntoView({ block: 'nearest' })
  }

  function onSearchKey(e: KeyboardEvent) {
    const n = results.items.length
    const j = navIndex(e.key === 'Home' || e.key === 'End' ? '' : e.key, active, n)
    if (j >= 0) {
      e.preventDefault()
      active = j
      void scrollActive()
    } else if (e.key === 'Enter') {
      e.preventDefault()
      const it = results.items[active]
      if (it) pick(it.meta)
    }
  }

  /** Type-ahead always lands in the search box. */
  function onRootKey(e: KeyboardEvent) {
    if (e.target === search) return
    if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && !(e.target instanceof HTMLSelectElement)) search?.focus()
    else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !(e.target instanceof HTMLSelectElement)) {
      search?.focus()
      onSearchKey(e)
    }
  }

  onMount(() => {
    search?.focus()
  })

  const inputName = $derived(`${device.short} · ${control.name} ${targetLabel(target)}`)
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<div class="ap" role="dialog" aria-label="Choose an action for {inputName}" tabindex="-1" onkeydown={onRootKey}>
  <header>
    <button class="btn ghost icon small" aria-label="Back to the control (Esc)" title="Back (Esc)" onclick={close}>
      <span class="back" aria-hidden="true"><Icon name="chevron" size={14} /></span>
    </button>
    <div class="ttl">
      <span class="eyebrow">Assign to</span>
      <span class="what">{inputName}</span>
    </div>
  </header>

  <div class="tools">
    <div class="sbox">
      <Icon name="search" size={14} />
      <input
        bind:this={search}
        class="input"
        type="search"
        placeholder={kind === 'axis' ? 'Search axis actions…' : 'Search actions…'}
        aria-label="Search actions"
        aria-controls="picker-list"
        aria-activedescendant={results.items.length ? `pick-${active}` : undefined}
        bind:value={query}
        onkeydown={onSearchKey}
      />
    </div>
    <div class="row2">
      <span class="faint kindnote">
        {kind === 'axis' ? 'Analogue axis: showing axis actions' : target.half ? 'Half an axis: works like a button' : 'Button actions'}
      </span>
      {#if app.context !== 'all'}
        <label class="chk" title="Include actions from every situation, not just {ctxName}">
          <input type="checkbox" bind:checked={showAll} /> Show all situations
        </label>
      {/if}
    </div>
    {#if kind === 'button'}
      <details class="adv" bind:open={modOpen}>
        <summary>Only while holding…</summary>
        <div class="mods">
          <select class="input" aria-label="Modifier device" bind:value={modDevice} onchange={() => ((modControl = ''), (modKey = ''))}>
            <option value="">Device…</option>
            {#each app.devices as d (d.id)}<option value={d.id}>{d.short}</option>{/each}
          </select>
          <select class="input" aria-label="Modifier control" bind:value={modControl} disabled={!modDev} onchange={() => (modKey = modCtl?.inputs.find((i) => i.type === 'digital')?.key ?? '')}>
            <option value="">Control…</option>
            {#each modDev?.controls.filter((c) => c.inputs.some((i) => i.type === 'digital')) ?? [] as c (c.id)}
              <option value={c.id}>{c.name}</option>
            {/each}
          </select>
          <select class="input" aria-label="Modifier input" bind:value={modKey} disabled={!modCtl}>
            {#each modCtl?.inputs.filter((i) => i.type === 'digital') ?? [] as i (i.key)}<option value={i.key}>{i.label}</option>{/each}
          </select>
        </div>
        <p class="faint small">
          {#if modifier}The action fires only while {keyLabel(modifier)} is held.{:else}Pick a button to hold as a shift key.{/if}
        </p>
      </details>
    {/if}
  </div>

  {#if results.widened}
    <p class="widened">Nothing matches in {ctxName}; showing every situation.</p>
  {/if}

  <div class="list scroll" id="picker-list" role="listbox" aria-label="Actions" bind:this={listEl}>
    {#each results.items as it, i (it.meta.name)}
      {@const where = boundWhere(app.doc?.actions[it.meta.name], fmt)}
      {@const pv = app.doc ? previewBind(app.doc, it.meta.name, { ...keyRef, modifiers: modifier ? [modifier] : [] }) : null}
      {#if it.header}<div class="gh eyebrow" role="presentation">{it.header}</div>{/if}
      <div
        id="pick-{i}"
        data-i={i}
        role="option"
        tabindex="-1"
        aria-selected={i === active}
        class="opt"
        class:active={i === active}
        onpointermove={() => (active = i)}
        onclick={() => pick(it.meta)}
        onkeydown={(e) => e.key === 'Enter' && pick(it.meta)}
      >
        <span class="dot tone-{it.meta.tone}" aria-hidden="true"></span>
        <div class="txt">
          <div class="l1">
            <span class="lbl">{it.meta.label}</span>
            {#if !it.header || query}<span class="sec faint">{groupTitle(it.meta.name)}</span>{/if}
          </div>
          {#if it.meta.description}<div class="desc faint">{it.meta.description}</div>{/if}
          {#if pv?.already}
            <div class="now ok">Already on this input</div>
          {:else if where.length}
            <div class="now">Now on {where.join(', ')}</div>
          {/if}
          {#if pv?.replaces}
            <div class="repl">Replaces {keyLabel(pv.replaces)}</div>
          {/if}
        </div>
      </div>
    {:else}
      <p class="empty faint">No {kind === 'axis' ? 'axis ' : ''}actions match “{query}”.</p>
    {/each}
  </div>
  <footer class="faint">
    <span><span class="kbd">↑</span><span class="kbd">↓</span> move</span>
    <span><span class="kbd">Enter</span> assign</span>
    <span><span class="kbd">Esc</span> back</span>
  </footer>
</div>

<style>
  .ap {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    background: var(--bg-raised);
    z-index: 5;
    outline: none;
    animation: slide 0.16s ease-out;
  }
  @keyframes slide {
    from {
      opacity: 0;
      transform: translateX(12px);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .ap {
      animation: none;
    }
  }
  header {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 10px 12px 8px 8px;
  }
  .back {
    display: inline-flex;
    transform: rotate(180deg);
  }
  .ttl {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
  .what {
    font-family: var(--font-display);
    font-weight: 600;
    font-size: var(--fs-md);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .tools {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 0 12px 8px;
    border-bottom: 1px solid var(--line);
  }
  .sbox {
    position: relative;
    display: flex;
    align-items: center;
    color: var(--fg-faint);
  }
  .sbox :global(.ico) {
    position: absolute;
    left: 10px;
    pointer-events: none;
  }
  .sbox .input {
    padding-left: 30px;
    height: 34px;
    font-size: var(--fs-md);
  }
  .row2 {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    font-size: var(--fs-xs);
  }
  .chk {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    color: var(--fg-muted);
    cursor: pointer;
    white-space: nowrap;
  }
  .chk input {
    accent-color: var(--accent);
    margin: 0;
  }
  .adv summary {
    cursor: pointer;
    font-size: var(--fs-xs);
    color: var(--fg-muted);
  }
  .mods {
    display: grid;
    grid-template-columns: 1fr 1.4fr 1fr;
    gap: 4px;
    margin-top: 6px;
  }
  .mods .input {
    height: 28px;
    padding: 0 4px;
    font-size: var(--fs-xs);
  }
  .small {
    font-size: var(--fs-xs);
    margin-top: 4px;
  }
  .widened {
    padding: 6px 12px;
    font-size: var(--fs-xs);
    color: var(--warn);
    border-bottom: 1px solid var(--line);
  }
  .list {
    flex: 1;
    min-height: 0;
    padding: 4px 0 8px;
  }
  .gh {
    padding: 10px 14px 3px;
    font-size: 11px;
  }
  .opt {
    display: flex;
    gap: 9px;
    padding: 6px 12px 6px 14px;
    cursor: pointer;
    border-left: 2px solid transparent;
  }
  .opt.active {
    background: var(--panel-hover);
    border-left-color: var(--accent);
  }
  .dot {
    flex: none;
    width: 8px;
    height: 8px;
    margin-top: 5px;
    border-radius: 50%;
    background: currentColor;
  }
  .txt {
    min-width: 0;
    display: flex;
    flex-direction: column;
  }
  .l1 {
    display: flex;
    align-items: baseline;
    gap: 8px;
    flex-wrap: wrap;
  }
  .lbl {
    font-size: var(--fs-sm);
    font-weight: 600;
  }
  .sec,
  .desc,
  .now,
  .repl {
    font-size: var(--fs-xs);
    line-height: 17px;
  }
  .now {
    color: var(--fg-muted);
  }
  .now.ok {
    color: var(--ok);
  }
  .repl {
    color: var(--warn);
  }
  .empty {
    padding: 14px;
    font-size: var(--fs-sm);
  }
  footer {
    display: flex;
    gap: 12px;
    padding: 7px 12px;
    border-top: 1px solid var(--line);
    font-size: var(--fs-xs);
  }
  footer .kbd {
    margin-right: 2px;
  }
</style>
