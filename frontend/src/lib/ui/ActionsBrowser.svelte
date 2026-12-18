<script lang="ts">
  // Every bindable action, laid out like Elite's Options > Controls, for the situation chosen at the
  // top: the list shows the actions live there (search looks through all of them). Left side panel.
  import { mobile } from '../app/mobile.svelte'
  import { app, keyLabel } from '../app/store.svelte'
  import {
    ACTIONS,
    GROUPS,
    OTHER_GROUP,
    actionMeta,
    actionsByGroup,
    contextDef,
    groupDef,
    isKnownAction,
    searchActions,
  } from '../catalog'
  import type { ActionMeta, GroupDef, MenuTab } from '../catalog/types'
  import type { ButtonBinding, KeyRef, Slot } from '../core/types'
  import { isKnownDevice, resolveInput } from '../devices'
  import { rigOfDevice } from '../devices/rigs'
  import { factsFor, filterCounts, passes, type ActionFacts, type ActionFilter } from './panels-util/actions'
  import { ICON } from './panels-util/icons'

  // The first two filters are about the rig in view: the stick and throttle, the keyboard and mouse,
  // or the game controller.
  const rigWords = $derived(
    app.rig.isKbm
      ? { short: 'keyboard & mouse', the: 'your keyboard or mouse' }
      : app.rig.isPad
        ? { short: 'controller', the: 'your controller' }
        : { short: 'HOTAS', the: 'your stick or throttle' },
  )
  const FILTERS = $derived<{ id: ActionFilter; label: string; hint: string }[]>([
    { id: 'hotas', label: `On ${rigWords.short}`, hint: `Bound to ${rigWords.the}` },
    { id: 'offhotas', label: `Not on ${rigWords.short}`, hint: `Nothing on ${rigWords.the} yet: unbound, or only on another device` },
    { id: 'unbound', label: 'Unbound', hint: 'Not bound to anything' },
    { id: 'axes', label: 'Axes', hint: 'Analogue controls: they take a stick, lever, wheel or slider' },
    { id: 'changed', label: 'Changed', hint: 'Edited since the file was loaded' },
    { id: 'conflicts', label: 'Conflicts', hint: 'Shares an input with another live action' },
  ])
  /** The game menu's tabs, named in each section's heading (the list spans them). */
  const TAB_LABEL: Record<MenuTab, string> = { general: 'General', ship: 'Ship', srv: 'SRV', onfoot: 'On Foot' }
  const SEARCH_LIMIT = 150
  const CATALOGUE = actionsByGroup()

  /** The situation chosen at the top, in words: "Ship", or "every situation". */
  const ctxName = $derived(app.context === 'all' ? 'every situation' : (contextDef(app.context)?.label ?? app.context))

  /**
   * The game menu tab that goes with the situation: its sections come first (flight controls before
   * the general ones in Ship). Null for All, which keeps the game's own order.
   */
  const homeTab = $derived.by<MenuTab | null>(() => {
    const c = app.context
    if (c === 'all') return null
    if (c === 'srv') return 'srv'
    if (c === 'onfoot') return 'onfoot'
    if (c === 'ship' || c === 'landing' || c === 'fighter' || c === 'multicrew' || c === 'fss' || c === 'dss') return 'ship'
    return 'general'
  })

  let query = $state('')
  let active = $state<ActionFilter[]>([])
  let openOptions = $state<Record<string, boolean>>({})

  const filterSet = $derived(new Set(active))
  const searching = $derived(query.trim().length > 0)

  // --- per-document facts, built once per doc change --------------------------------------------
  const conflicted = $derived(new Set(app.hotasConflicts.flatMap((c) => c.actions)))
  /** Actions in the file that the catalogue does not know (newer game version). */
  const unknown = $derived<ActionMeta[]>(
    app.doc
      ? app.doc.order.filter((n) => !isKnownAction(n)).map((n) => actionMeta(n, app.doc!.actions[n]?.kind))
      : [],
  )
  const facts = $derived.by(() => {
    const m = new Map<string, ActionFacts>()
    const inRig = (device: string) => app.rig.has(device)
    for (const a of [...ACTIONS, ...unknown]) m.set(a.name, factsFor(a.name, app.doc, app.baseDoc, inRig, conflicted, a.kind))
    return m
  })
  /** Live in the situation chosen at the top (everything when that is All). */
  const here = (a: ActionMeta) => app.inContext(a.name)

  // The filter counts are for the actions of the situation shown, like the list, and each one is
  // counted within the filters already on: what the list would show with that filter added.
  const counts = $derived(
    filterCounts(
      [...ACTIONS, ...unknown].filter((a) => a.kind !== 'setting' && here(a)).map((a) => a.name),
      facts,
      filterSet,
      app.hotasConflicts,
    ),
  )

  // --- what to render ---------------------------------------------------------------------------
  interface SectionView {
    group: GroupDef
    rows: ActionMeta[]
    settings: ActionMeta[]
  }
  const sections = $derived.by<SectionView[]>(() => {
    if (searching) return []
    const all = [...CATALOGUE]
    if (unknown.length) all.push({ group: groupDef(OTHER_GROUP) ?? GROUPS[GROUPS.length - 1], actions: unknown })
    const out: SectionView[] = []
    for (const { group, actions } of all) {
      const rows = actions.filter((a) => a.kind !== 'setting' && here(a) && passes(facts.get(a.name)!, filterSet))
      // A section's options come with its actions (or when they belong to the situation themselves).
      const settings = active.length ? [] : actions.filter((a) => a.kind === 'setting' && (rows.length > 0 || here(a)))
      if (rows.length || settings.length) out.push({ group, rows, settings })
    }
    // The situation's own menu tab first; otherwise the game's order (the sort is stable).
    const home = homeTab
    return home ? out.sort((a, b) => Number(a.group.tab !== home) - Number(b.group.tab !== home)) : out
  })

  const results = $derived.by(() => {
    if (!searching) return { list: [] as ActionMeta[], more: 0 }
    const hits = searchActions(query).filter((a) => {
      if (a.kind === 'setting') return active.length === 0
      return passes(facts.get(a.name)!, filterSet)
    })
    return { list: hits.slice(0, SEARCH_LIMIT), more: Math.max(0, hits.length - SEARCH_LIMIT) }
  })

  const emptyTab = $derived(!searching && sections.every((s) => s.rows.length === 0 && s.settings.length === 0))

  // --- actions ----------------------------------------------------------------------------------
  function toggleFilter(id: ActionFilter) {
    active = active.includes(id) ? active.filter((x) => x !== id) : [...active, id]
  }

  function selectionOf(k: KeyRef) {
    const r = resolveInput(k)
    return r ? { deviceId: r.device.id, controlId: r.control.id } : null
  }

  function show(k: KeyRef) {
    const sel = selectionOf(k)
    if (!sel) return
    // A binding on the rig that is not in view (a key, while the stick is up): bring that rig up.
    // The game's GamePad is both pads' (the Xbox pad and the Steam Controller): either is home.
    const home = app.rig.isPad && sel.deviceId === 'GamePad' ? app.rig.rig : rigOfDevice(sel.deviceId)
    if (home && !app.rig.has(sel.deviceId)) app.rig.show(home.id)
    app.select(sel)
  }

  function bindText(b: KeyRef | ButtonBinding): string {
    const mods = 'modifiers' in b ? b.modifiers : []
    const text = [...mods, b].map((k) => keyLabel(k)).join(' + ')
    return 'hold' in b && b.hold ? `${text} (hold)` : text
  }

  function sectionLine(a: ActionMeta): string {
    const g = groupDef(a.group)
    return g ? `${TAB_LABEL[g.tab]} · ${g.title}` : 'Other'
  }

  function settingText(a: ActionMeta, f: ActionFacts | undefined): string {
    const v = f?.state?.kind === 'setting' ? f.state.value : undefined
    if (v === undefined) return 'Not in file'
    return a.options?.find((o) => o.value === v)?.label ?? (v === '' ? 'None' : v)
  }

  function onSearchKey(e: KeyboardEvent) {
    if (e.key === 'Escape' && query) {
      e.stopPropagation()
      query = ''
    }
  }

  // --- capture ----------------------------------------------------------------------------------
  const capturing = $derived(app.assigning)
  /** Live input could be used for the capture but is not on (the website before its first grant). */
  const canConnect = $derived(
    !mobile.on &&
    app.rig.id === 'hotas' && !app.input.live && (app.input.phase === 'needs-permission' || app.input.phase === 'off') && app.input.status.supported,
  )
  let listEl = $state<HTMLElement | null>(null)

  // Keep the row that is waiting for an input in view.
  $effect(() => {
    if (!capturing) return
    queueMicrotask(() => listEl?.querySelector('.row.assigning')?.scrollIntoView({ block: 'nearest' }))
  })

  function captureHint(a: ActionMeta): string {
    // A phone reads no hardware: the control is tapped on the model.
    if (mobile.on)
      return app.rig.isKbm && a.kind === 'axis'
        ? 'Tap the mouse or its wheel on the model.'
        : a.kind === 'axis'
          ? 'Tap a stick, lever, wheel or slider on the model.'
          : 'Tap the control on the model.'
    if (app.rig.isPad)
      return !app.input.padLive
        ? a.kind === 'axis'
          ? 'Click a stick or trigger on the model.'
          : 'Click the control on the model.'
        : a.kind === 'axis'
          ? 'Move the stick or pull the trigger you want well past half way, or click it on the model.'
          : 'Press the button you want, or click it on the model.'
    if (app.rig.isKbm)
      return a.kind === 'axis'
        ? 'Click the mouse or its wheel on the model.'
        : app.input.kbm === 'full'
          ? 'Press the key or mouse button you want, or roll the wheel.'
          : 'Press the key you want, or click a key or mouse button on the model.'
    if (!app.input.live) return a.kind === 'axis' ? 'Click a stick, lever, wheel or slider on the model.' : 'Click the control on the model.'
    return a.kind === 'axis'
      ? 'Move the stick, lever, wheel or slider you want well past half way, or click it on the model.'
      : 'Press the button, hat direction or switch you want, or click it on the model.'
  }

  function pct(n: number) {
    return `${+(n * 100).toFixed(1)}%`
  }
</script>

{#snippet ico(d: string, cls = '')}
  <svg viewBox="0 0 24 24" class="ico {cls}" aria-hidden="true"><path {d} /></svg>
{/snippet}

{#snippet slotView(a: ActionMeta, slot: Slot | 'axis', b: KeyRef | ButtonBinding | null, slotName: string)}
  <div class="slot">
    <span class="sl" aria-hidden="true">{slot === 'axis' ? 'AX' : slot === 'primary' ? '1' : '2'}</span>
    {#if !b}
      <button
        class="assign"
        onclick={() => app.startAssign(a.name, slot === 'axis' ? undefined : slot)}
        aria-label="Assign {slotName} for {a.label}"
      >
        + Assign
      </button>
    {:else if isKnownDevice(b.device) && selectionOf(b)}
      {@const sel = selectionOf(b)}
      <span class="bind tone-{a.tone}">
        <button
          class="key"
          title="{bindText(b)}: show on the model"
          onclick={() => show(b)}
          onmouseenter={() => sel && (app.hovered = sel)}
          onmouseleave={() => (app.hovered = null)}
          onfocus={() => sel && (app.hovered = sel)}
          onblur={() => (app.hovered = null)}
        >
          {bindText(b)}
        </button>
        <button
          class="x re"
          aria-label="Change {slotName} of {a.label}: press another control"
          title="Change: then press another control"
          onclick={() => app.startAssign(a.name, slot === 'axis' ? undefined : slot)}
        >
          {@render ico(ICON.crosshair)}
        </button>
        <button class="x" aria-label="Clear {slotName} of {a.label}" title="Clear" onclick={() => app.unbind(a.name, slot)}>
          {@render ico(ICON.close)}
        </button>
      </span>
    {:else}
      <span class="bind ro" title="{bindText(b)}: not on a device this app has a model of, change it in game">{bindText(b)}</span>
    {/if}
  </div>
{/snippet}

{#snippet row(a: ActionMeta, withSection: boolean)}
  {@const f = facts.get(a.name)}
  {@const st = f?.state}
  <li class="row" class:changed={f?.changed} class:conflict={f?.conflict} class:assigning={app.assigning?.action === a.name}>
    <div class="head">
      <span class="lbl" title={a.description ?? ''}>{a.label}</span>
      {#if f?.conflict}<span class="flag warn" title="Conflicts with another action">{@render ico(ICON.warn)}</span>{/if}
      {#if f?.changed}<span class="flag chg" title="Changed since loading">●</span>{/if}
      {#if st?.kind === 'button' && st.toggleOn !== undefined}
        <span class="seg" role="group" aria-label="{a.label}: toggle or hold">
          <button aria-pressed={st.toggleOn} onclick={() => !st.toggleOn && app.setToggle(a.name, true)}>Toggle</button>
          <button aria-pressed={!st.toggleOn} onclick={() => st.toggleOn && app.setToggle(a.name, false)}>Hold</button>
        </span>
      {/if}
    </div>
    {#if withSection}<div class="sec faint">{sectionLine(a)}</div>{/if}
    {#if a.description && !withSection}<div class="desc faint">{a.description}</div>{/if}
    {#if a.kind === 'setting'}
      <div class="setting"><span class="faint">Option</span> <span class="ro">{settingText(a, f)}</span></div>
    {:else if app.assigning?.action === a.name}
      <div class="pick" role="status">
        <span class="dot" aria-hidden="true"></span>
        <span class="say">
          {captureHint(a)}
          {#if app.assigning.slot}<span class="faint">Goes into the {app.assigning.slot} slot.</span>{/if}
        </span>
        {#if canConnect}
          <button class="btn small" title="Then you can press the control instead of clicking it" onclick={() => void app.input.start()}>
            Use my hardware
          </button>
        {/if}
        <button class="btn small ghost" title="Stop (Esc)" onclick={() => app.cancelAssign()}>Cancel</button>
      </div>
    {:else if a.kind === 'axis'}
      {@const ax = st?.kind === 'axis' ? st : null}
      <div class="binds">
        {@render slotView(a, 'axis', ax?.binding ?? null, 'axis')}
        {#if ax}
          <span class="axopts">
            <label class="inv">
              <input type="checkbox" checked={ax.inverted} onchange={(e) => app.setInverted(a.name, e.currentTarget.checked)} />
              Invert
            </label>
            <span class="faint dz" title="Deadzone">DZ {pct(ax.deadzone)}</span>
          </span>
        {/if}
      </div>
    {:else}
      {@const bt = st?.kind === 'button' ? st : null}
      <div class="binds">
        {@render slotView(a, 'primary', bt?.primary ?? null, 'primary')}
        {@render slotView(a, 'secondary', bt?.secondary ?? null, 'secondary')}
      </div>
    {/if}
  </li>
{/snippet}

<div class="browser">
  <div class="top">
    <div class="search">
      {@render ico(ICON.search, 'sico')}
      <input
        id="actions-search"
        class="input"
        type="search"
        placeholder="Search all actions"
        aria-label="Search actions"
        autocomplete="off"
        spellcheck="false"
        bind:value={query}
        onkeydown={onSearchKey}
      />
    </div>

    <div class="filters" role="group" aria-label="Filters">
      {#each FILTERS as fl (fl.id)}
        <!-- Conflicts are counted as clashes (one input, several live actions), as everywhere else in
             the app; the filter lists every action involved in them. -->
        {@const n = fl.id === 'conflicts' ? counts.clashes : counts[fl.id]}
        <button
          class="fchip"
          aria-pressed={active.includes(fl.id)}
          title={fl.id === 'conflicts' && n
            ? `${n} clash${n === 1 ? '' : 'es'}: shows the ${counts.conflicts} action${counts.conflicts === 1 ? '' : 's'} involved`
            : fl.hint}
          onclick={() => toggleFilter(fl.id)}
        >
          {fl.label} <span class="n">{n}</span>
        </button>
      {/each}
    </div>
  </div>

  <div class="list scroll" bind:this={listEl}>
    {#if !app.doc}
      <p class="empty faint">Open your bindings to see every action.</p>
    {:else if searching}
      {#if results.list.length === 0}
        <p class="empty faint">No actions match “{query.trim()}”{active.length ? ' with these filters' : ''}.</p>
      {:else}
        <p class="rcount faint">
          {results.list.length + results.more} result{results.list.length + results.more === 1 ? '' : 's'}
        </p>
        <ul class="rows">
          {#each results.list as a (a.name)}{@render row(a, true)}{/each}
        </ul>
        {#if results.more}<p class="empty faint">{results.more} more. Add a word to narrow the search.</p>{/if}
      {/if}
    {:else if emptyTab}
      <p class="empty faint">Nothing in {ctxName} matches these filters.</p>
    {:else}
      {#each sections as sec (sec.group.id)}
        <section class="sect" style:contain-intrinsic-size="auto {Math.max(1, sec.rows.length) * 64 + 40}px">
          <h3 class="eyebrow sh"><span class="tabname">{TAB_LABEL[sec.group.tab]} ·</span> {sec.group.title}</h3>
          {#if sec.rows.length}
            <ul class="rows">
              {#each sec.rows as a (a.name)}{@render row(a, false)}{/each}
            </ul>
          {/if}
          {#if sec.settings.length}
            <details
              class="opts"
              open={openOptions[sec.group.id] ?? false}
              ontoggle={(e) => (openOptions[sec.group.id] = (e.currentTarget as HTMLDetailsElement).open)}
            >
              <summary>Options <span class="faint">({sec.settings.length})</span></summary>
              {#if openOptions[sec.group.id]}
                <ul class="rows">
                  {#each sec.settings as a (a.name)}{@render row(a, false)}{/each}
                </ul>
              {/if}
            </details>
          {/if}
        </section>
      {/each}
    {/if}
  </div>
</div>

<style>
  .browser {
    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 0;
    min-width: 0;
    background: var(--bg-raised);
  }
  .top {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 10px 10px 8px;
    border-bottom: 1px solid var(--line);
  }
  .ico {
    width: 14px;
    height: 14px;
    flex: none;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .search {
    position: relative;
  }
  .search :global(.sico) {
    position: absolute;
    left: 10px;
    top: 9px;
    color: var(--fg-faint);
    pointer-events: none;
  }
  .search .input {
    padding-left: 30px;
  }
  .n {
    font-size: 12px;
    font-weight: 600;
    color: var(--fg-faint);
    font-variant-numeric: tabular-nums;
  }
  .filters {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
  }
  .fchip {
    height: 24px;
    padding: 0 9px;
    border-radius: 999px;
    border: 1px solid var(--line-strong);
    background: transparent;
    color: var(--fg-muted);
    font-size: var(--fs-xs);
    font-weight: 600;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    gap: 5px;
  }
  .fchip:hover {
    color: var(--fg);
    border-color: var(--fg-faint);
  }
  .fchip[aria-pressed='true'] {
    background: var(--accent-soft);
    border-color: var(--accent);
    color: var(--fg);
  }
  .fchip[aria-pressed='true'] .n {
    color: var(--accent);
  }
  .list {
    flex: 1;
    min-height: 0;
    padding: 4px 0 12px;
  }
  .sect {
    content-visibility: auto;
    padding: 0 10px;
  }
  .sh {
    position: sticky;
    /* Up into the list's top padding: stuck at 0 it would leave that strip for rows to show through. */
    top: -4px;
    z-index: 1;
    margin: 0;
    padding: 10px 2px 6px;
    background: var(--bg-raised);
  }
  .tabname {
    color: var(--fg-faint);
  }
  .rows {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .list > .rows {
    padding: 0 10px;
  }
  .row {
    padding: 6px 8px 7px;
    border-radius: var(--radius);
    border: 1px solid transparent;
    background: var(--panel);
    display: flex;
    flex-direction: column;
    gap: 3px;
    min-width: 0;
  }
  .row.changed {
    box-shadow: inset 2px 0 0 var(--accent);
  }
  .row.conflict {
    border-color: #ffc24733;
  }
  .row.assigning {
    border-color: var(--accent);
    background: var(--accent-soft);
  }
  .head {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
  }
  .lbl {
    flex: 1;
    min-width: 0;
    font-size: var(--fs-sm);
    font-weight: 600;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .flag {
    flex: none;
    display: inline-flex;
    font-size: 10px;
    line-height: 1;
  }
  .flag.warn {
    color: var(--warn);
  }
  .flag.chg {
    color: var(--accent);
  }
  .seg {
    flex: none;
    display: inline-flex;
    border: 1px solid var(--line-strong);
    border-radius: 4px;
    overflow: hidden;
  }
  .seg button {
    height: 20px;
    padding: 0 7px;
    border: 0;
    background: transparent;
    color: var(--fg-faint);
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
  }
  .seg button + button {
    border-left: 1px solid var(--line-strong);
  }
  .seg button[aria-pressed='true'] {
    background: var(--panel-hover);
    color: var(--fg);
  }
  .sec,
  .desc {
    font-size: var(--fs-xs);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .binds {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 10px;
    align-items: center;
  }
  .slot {
    flex: 1 1 auto;
    min-width: 140px;
    max-width: 100%;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .sl {
    flex: none;
    width: 16px;
    font-size: 10.5px;
    font-weight: 700;
    color: var(--fg-faint);
    text-align: center;
    letter-spacing: 0.04em;
  }
  .bind {
    min-width: 0;
    display: inline-flex;
    align-items: center;
    max-width: 100%;
    border-radius: 4px;
    font-size: var(--fs-xs);
  }
  .bind:not(.ro) {
    background: var(--bg-sunken);
    border: 1px solid var(--line-strong);
  }
  .bind .key {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    border: 0;
    background: transparent;
    color: inherit;
    font-size: var(--fs-xs);
    font-weight: 600;
    padding: 2px 4px 2px 7px;
    cursor: pointer;
    border-radius: 4px 0 0 4px;
  }
  .bind .key:hover {
    text-decoration: underline;
  }
  .bind .x {
    flex: none;
    width: 20px;
    height: 20px;
    display: grid;
    place-items: center;
    border: 0;
    border-left: 1px solid var(--line);
    background: transparent;
    color: var(--fg-faint);
    cursor: pointer;
    border-radius: 0 4px 4px 0;
  }
  .bind .x .ico {
    width: 11px;
    height: 11px;
  }
  .bind .x:hover {
    color: var(--danger);
  }
  .bind .x.re {
    border-radius: 0;
  }
  .bind .x.re:hover {
    color: var(--accent);
  }
  .bind.ro,
  .ro {
    color: var(--fg-faint);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    padding: 2px 0;
  }
  .assign {
    border: 1px dashed transparent;
    background: transparent;
    color: var(--fg-faint);
    font-size: var(--fs-xs);
    padding: 1px 6px;
    border-radius: 4px;
    cursor: pointer;
  }
  .assign {
    border-color: var(--line);
  }
  .row:hover .assign,
  .assign:focus-visible {
    border-color: var(--line-strong);
    color: var(--fg-muted);
  }
  .assign:hover {
    color: var(--accent) !important;
    border-color: var(--accent) !important;
  }
  .axopts {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    font-size: var(--fs-xs);
  }
  .inv {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    color: var(--fg-muted);
    cursor: pointer;
  }
  .inv input {
    margin: 0;
    accent-color: var(--accent);
  }
  .dz {
    font-variant-numeric: tabular-nums;
  }
  .setting {
    font-size: var(--fs-xs);
    display: flex;
    gap: 8px;
  }
  .pick {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: var(--fs-xs);
    color: var(--fg);
  }
  .pick .say {
    flex: 1;
    min-width: 0;
  }
  .pick .dot {
    flex: none;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--accent);
    animation: wait 1.2s ease-in-out infinite;
  }
  @keyframes wait {
    50% {
      opacity: 0.25;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .pick .dot {
      animation: none;
    }
  }
  .opts {
    margin: 4px 0 2px;
  }
  .opts summary {
    cursor: pointer;
    font-size: var(--fs-xs);
    color: var(--fg-muted);
    padding: 4px 2px;
    border-radius: 4px;
  }
  .opts summary:hover {
    color: var(--fg);
  }
  .opts .rows {
    margin-top: 2px;
  }
  .empty {
    padding: 16px 12px;
    font-size: var(--fs-sm);
  }
  .rcount {
    padding: 6px 12px 6px;
    font-size: var(--fs-xs);
  }
</style>
