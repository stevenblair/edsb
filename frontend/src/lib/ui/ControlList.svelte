<script lang="ts">
  // Every control of both devices, grouped by device and part, with what it does in the current
  // situation. Hover syncs with the 3D view; click or arrow keys select.
  import { app, type Selection } from '../app/store.svelte'
  import type { ControlLabel } from '../three/types'
  import type { DeviceControl, DeviceDef } from '../devices/types'
  import { resolveInput } from '../devices'
  import { KIND_GLYPH, KIND_NAME, groupByPart, matchesControl, partTitle } from './shell-util/controls'
  import { navIndex } from './shell-util/misc'
  import { chooseControl } from './shell-util/interact'

  type Quick = typeof app.controlFilter
  let query = $state('')
  // In the store, so that the overview's "Show them" can switch the list to the free controls.
  const quick = $derived(app.controlFilter)
  let listEl: HTMLDivElement | undefined = $state()

  const key = (d: string, c: string) => `${d}:${c}`

  const labelsByKey = $derived(new Map<string, ControlLabel>(app.labels.map((l) => [key(l.deviceId, l.controlId), l])))

  const conflicted = $derived.by(() => {
    const s = new Set<string>()
    for (const c of app.hotasConflicts) {
      const r = resolveInput(c.key)
      if (r) s.add(key(r.device.id, r.control.id))
    }
    return s
  })

  interface Row {
    device: DeviceDef
    control: DeviceControl
    k: string
    label: ControlLabel | undefined
  }
  interface Section {
    device: DeviceDef
    bound: number
    total: number
    parts: { part: string; rows: Row[] }[]
  }

  const sections = $derived.by<Section[]>(() =>
    app.devices.map((device) => {
      let bound = 0
      const parts = groupByPart(device).map(({ part, controls }) => {
        const rows: Row[] = []
        for (const control of controls) {
          const k = key(device.id, control.id)
          const label = labelsByKey.get(k)
          const isBound = !!label && label.lines.length > 0
          if (isBound) bound++
          if (quick === 'bound' && !isBound) continue
          if (quick === 'free' && isBound) continue
          const extra = label ? label.lines.map((l) => l.text).join(' ') : ''
          if (!matchesControl(control, query, extra)) continue
          rows.push({ device, control, k, label })
        }
        return { part, rows }
      })
      return { device, bound, total: device.controls.length, parts: parts.filter((p) => p.rows.length) }
    }),
  )

  const flat = $derived(sections.flatMap((s) => s.parts.flatMap((p) => p.rows)))
  const selKey = $derived(app.selection ? key(app.selection.deviceId, app.selection.controlId) : '')
  const hovKey = $derived(app.hovered ? key(app.hovered.deviceId, app.hovered.controlId) : '')
  const focusable = $derived(flat.some((r) => r.k === selKey) ? selKey : (flat[0]?.k ?? ''))

  const sel = (r: Row): Selection => ({ deviceId: r.device.id, controlId: r.control.id })

  function rowEl(k: string) {
    return listEl?.querySelector<HTMLButtonElement>(`[data-k="${CSS.escape(k)}"]`) ?? null
  }

  function onListKey(e: KeyboardEvent) {
    const i = flat.findIndex((r) => r.k === (document.activeElement as HTMLElement | null)?.dataset?.k)
    const j = navIndex(e.key, i, flat.length)
    if (j < 0) return
    e.preventDefault()
    const r = flat[j]
    rowEl(r.k)?.focus()
    if (app.assigning) app.hovered = sel(r)
    else chooseControl(sel(r))
  }

  // Keep the selected row in view when the selection comes from the 3D view.
  $effect(() => {
    const k = selKey
    if (!k) return
    queueMicrotask(() => rowEl(k)?.scrollIntoView({ block: 'nearest' }))
  })

  function clearFilter(e: KeyboardEvent) {
    if (e.key === 'Escape' && query) {
      e.preventDefault()
      e.stopPropagation()
      query = ''
    } else if (e.key === 'ArrowDown' && flat.length) {
      e.preventDefault()
      rowEl(flat[0].k)?.focus()
    }
  }
</script>

<div class="cl">
  <div class="tools">
    <input
      class="input"
      type="search"
      placeholder="filter controls…"
      aria-label="Filter controls by name or bound action"
      bind:value={query}
      onkeydown={clearFilter}
    />
    <div class="quick" role="radiogroup" aria-label="Show">
      {#each [['all', 'All'], ['bound', 'Bound'], ['free', 'Free']] as [id, name] (id)}
        <button
          type="button"
          role="radio"
          aria-checked={quick === id}
          class:on={quick === id}
          title={id === 'bound' ? 'Controls with a binding in this situation' : id === 'free' ? 'Controls with nothing bound in this situation' : 'Every control'}
          onclick={() => (app.controlFilter = id as Quick)}>{name}</button
        >
      {/each}
    </div>
  </div>

  <div class="list scroll" bind:this={listEl} onkeydown={onListKey} role="listbox" aria-label="Controls" tabindex="-1">
    {#each sections as s (s.device.id)}
      <div class="devsec" role="presentation">
        <div class="dev" role="presentation">
          <span class="dname">{s.device.short}</span>
          {#if s.device.vendor}<span class="dfull faint">{s.device.vendor}</span>{/if}
          <span class="dcount faint" title="Controls with a binding in this situation">{s.bound}/{s.total} bound</span>
        </div>
        {#each s.parts as p (p.part)}
          <div class="part eyebrow" role="presentation">{partTitle(p.part)}</div>
          {#each p.rows as r (r.k)}
            {@const lines = r.label?.lines ?? []}
            <button
              type="button"
              role="option"
              aria-selected={r.k === selKey}
              data-k={r.k}
              tabindex={r.k === focusable ? 0 : -1}
              class="row"
              class:sel={r.k === selKey}
              class:hov={r.k === hovKey}
              class:free={!lines.length}
              class:live={app.input.live && app.input.controlSet.has(r.k)}
              class:held={app.input.live && app.input.heldControlSet.has(r.k)}
              onclick={() => chooseControl(sel(r))}
              onpointerenter={() => (app.hovered = sel(r))}
              onpointerleave={() => {
                if (hovKey === r.k) app.hovered = null
              }}
            >
              <span class="glyph" title={KIND_NAME[r.control.kind]} aria-hidden="true">{KIND_GLYPH[r.control.kind]}</span>
              <span class="body">
                <span class="cname">{r.control.name}</span>
                <span class="binds">
                  {#if lines.length}
                    {#each lines as l, i (i)}<span class="b tone-{l.tone}"
                        >{#if l.glyph}<span class="lg">{l.glyph}</span>{/if}{l.text}</span
                      >{/each}
                  {:else}
                    <span class="none">free</span>
                  {/if}
                </span>
              </span>
              <span class="marks">
                {#if app.input.live && app.input.controlSet.has(r.k)}<span class="m livemark" title="Being operated on the hardware now">●</span
                  >{:else if app.input.live && app.input.heldControlSet.has(r.k)}<span class="m heldmark" title="Held on the hardware (for a switch: its current position)"
                    >●</span
                  >{/if}
                {#if conflicted.has(r.k)}<span class="m conflict" title="Two actions clash on this control">!</span>{/if}
              </span>
            </button>
          {/each}
        {/each}
      </div>
    {/each}
    {#if !flat.length}
      <p class="empty faint">
        No controls match{query ? ` “${query}”` : ''}{quick !== 'all' ? ` among ${quick} ones` : ''}.
        <button class="btn small ghost" onclick={() => ((query = ''), (app.controlFilter = 'all'))}>Show all</button>
      </p>
    {/if}
  </div>
</div>

<style>
  .cl {
    display: flex;
    flex-direction: column;
    min-height: 0;
    height: 100%;
  }
  .tools {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 10px 10px 8px;
    border-bottom: 1px solid var(--line);
  }
  .quick {
    display: flex;
    gap: 2px;
    padding: 2px;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: var(--bg-sunken);
  }
  .quick button {
    flex: 1;
    height: 22px;
    border: 0;
    border-radius: 4px;
    background: transparent;
    color: var(--fg-muted);
    font-size: var(--fs-xs);
    font-weight: 600;
    cursor: pointer;
  }
  .quick button:hover {
    color: var(--fg);
  }
  .quick button.on {
    background: var(--panel-hover);
    color: var(--fg);
  }
  .list {
    flex: 1;
    min-height: 0;
    padding: 0 0 12px;
    outline: none;
  }
  .dev {
    position: sticky;
    top: 0;
    z-index: 1;
    display: flex;
    align-items: baseline;
    gap: 8px;
    padding: 9px 12px 6px;
    background: var(--bg-raised);
    border-bottom: 1px solid var(--line);
  }
  .dname {
    font-family: var(--font-display);
    font-weight: 600;
    font-size: var(--fs-md);
  }
  .dfull {
    font-size: var(--fs-xs);
  }
  .dcount {
    margin-left: auto;
    font-size: var(--fs-xs);
    font-family: var(--font-mono);
  }
  .part {
    padding: 10px 12px 3px;
    font-size: 11px;
  }
  .row {
    display: flex;
    align-items: flex-start;
    gap: 8px;
    width: 100%;
    padding: 5px 10px 5px 10px;
    border: 0;
    border-left: 2px solid transparent;
    background: transparent;
    text-align: left;
    cursor: pointer;
    color: var(--fg);
  }
  .row:hover,
  .row.hov {
    background: var(--panel);
  }
  .row.sel {
    background: var(--accent-soft);
    border-left-color: var(--accent);
  }
  /* Live input: operated now (bright) or held (calm). Selection keeps its amber edge. */
  .row.live {
    background: color-mix(in srgb, var(--live) 12%, transparent);
  }
  .row.live:not(.sel) {
    border-left-color: var(--live);
  }
  .row.live .glyph {
    color: var(--live);
  }
  .livemark {
    color: var(--live);
    font-size: 10px;
  }
  .heldmark {
    color: var(--fg-muted);
    opacity: 0.55;
    font-size: 8px;
  }
  .row:focus-visible {
    outline-offset: -2px;
  }
  .glyph {
    flex: none;
    width: 16px;
    padding-top: 1px;
    text-align: center;
    color: var(--fg-faint);
    font-size: 13.5px;
  }
  .sel .glyph {
    color: var(--accent);
  }
  .body {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
  }
  .cname {
    font-size: var(--fs-sm);
    font-weight: 600;
    line-height: 20px;
  }
  .free .cname {
    color: var(--fg-muted);
    font-weight: 500;
  }
  .binds {
    display: flex;
    flex-wrap: wrap;
    column-gap: 9px;
    font-size: var(--fs-xs);
    line-height: 18px;
  }
  .b {
    white-space: nowrap;
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .lg {
    opacity: 0.75;
    margin-right: 3px;
  }
  .none {
    color: var(--fg-faint);
  }
  .marks {
    flex: none;
    display: flex;
    gap: 3px;
    padding-top: 2px;
  }
  .m {
    display: inline-grid;
    place-items: center;
    width: 15px;
    height: 15px;
    border-radius: 3px;
    font-size: 11px;
    font-weight: 700;
  }
  .conflict {
    background: color-mix(in srgb, var(--warn) 20%, transparent);
    color: var(--warn);
  }
  .empty {
    padding: 16px 12px;
    font-size: var(--fs-sm);
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 6px;
  }
</style>
