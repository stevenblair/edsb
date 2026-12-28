<script lang="ts">
  // Left panel, "Start from a layout" (from the file name's menu or the overview; SidePanel shows it
  // in place of the tabs): whole arrangements of the rig in view to start from, the stick and
  // throttle or the keyboard and mouse. Choosing one previews it (the model shows what would arrive
  // and what would go; the list here says the same per control); "Use this layout" puts it into
  // the working copy as one undo step. The game's file is only written by Apply, which backs the
  // current file up first.
  import { app, keyLabel } from '../app/store.svelte'
  import { CONTEXTS, actionMeta, contextsOf } from '../catalog'
  import type { ContextId } from '../catalog/types'
  import { deviceById, resolveInput } from '../devices'
  import { allRigDevices, rigById } from '../devices/rigs'
  import { OPENED_ID, applyLayout, inputChanges, type InputChange, type Layout, type LayoutScope } from '../layouts'
  import { BrowserOpenURL } from '../../../wailsjs/runtime/runtime'
  import { chooseControl, frameControl } from './shell-util/interact'

  const preview = $derived(app.layoutPreview)
  const chosen = $derived(preview?.layout ?? null)
  const inPlace = $derived(app.backendState?.can.applyInPlace ?? false)
  const ctxLabel = (id: ContextId) => CONTEXTS.find((c) => c.id === id)?.label ?? id
  /** The layouts are for the rig in view ("your stick and throttle"); a layout leaves every other device alone. */
  const these = $derived(app.rig.rig.phrase)

  function pick(l: Layout) {
    if (chosen?.id === l.id) app.cancelLayoutPreview()
    else app.previewLayout(l.id, 'all')
  }

  /**
   * Devices the chosen layout puts bindings on that are not the ones in view: it was written for
   * other hardware (an Omni Throttle in the throttle's place, a left-hand stick), which the player
   * should know before taking it. Their own file, put back, is never "other hardware".
   */
  const elsewhere = $derived.by<string[]>(() => {
    if (!chosen || chosen.id === OPENED_ID) return []
    const ids = new Set(Object.values(chosen.actions).flatMap((a) => a.binds.map((b) => b.device)))
    return [...ids].filter((id) => !app.rig.has(id)).map((id) => deviceById(id)?.name ?? id)
  })
  const leftAlone = $derived(app.devices.filter((d) => chosen?.leaves?.includes(d.id)).map((d) => d.short.toLowerCase()))

  /** How many inputs each scope of the chosen layout would change, to choose between them. */
  const scopes = $derived.by<{ id: LayoutScope; label: string; hint: string; count: number }[]>(() => {
    const doc = app.doc
    if (!chosen || !doc) return []
    const count = (scope: LayoutScope) => inputChanges(doc, applyLayout(doc, chosen, scope).doc, chosen.rig).length
    const out = [{ id: 'all' as LayoutScope, label: 'Everything', hint: 'Every situation this layout arranges', count: count('all') }]
    for (const c of CONTEXTS) if (chosen.covers.includes(c.id)) out.push({ id: c.id, label: c.label, hint: c.hint, count: count(c.id) })
    // A situation where it would change nothing is left out: a whole-file layout covers them all.
    return out.filter((s) => s.id === 'all' || s.count > 0 || s.id === preview?.scope)
  })

  interface Row {
    key: string
    glyph: string
    label: string
    removed: string[]
    added: string[]
  }
  interface Group {
    id: string
    deviceId: string
    controlId: string
    title: string
    rows: Row[]
  }

  /** In which situation an action lives, said only when more than one is being changed. */
  function named(action: string): string {
    const label = actionMeta(action).label
    if (preview?.scope !== 'all') return label
    const ctx = contextsOf(action)[0]
    return ctx && ctx !== 'ship' ? `${label} (${ctxLabel(ctx)})` : label
  }

  /** The per-input changes, grouped by control in the hardware's own order. */
  const groups = $derived.by<Group[]>(() => {
    if (!preview) return []
    const byControl = new Map<string, Group>()
    const order = new Map<string, number>()
    let n = 0
    const r = rigById(preview.layout.rig)
    for (const d of allRigDevices(r)) for (const c of d.controls) order.set(`${d.id}:${c.id}`, n++)
    const inputOrder = (c: InputChange) => {
      const r = resolveInput(c.key)
      return r ? r.control.inputs.indexOf(r.input) * 2 + (c.key.key.startsWith('Neg_') ? 1 : 0) : 0
    }
    for (const c of [...preview.inputs].sort((a, b) => inputOrder(a) - inputOrder(b))) {
      const r = resolveInput(c.key)
      if (!r) continue
      const id = `${r.device.id}:${r.control.id}`
      let g = byControl.get(id)
      if (!g) byControl.set(id, (g = { id, deviceId: r.device.id, controlId: r.control.id, title: `${r.device.short} · ${r.control.name}`, rows: [] }))
      const half = c.key.key.startsWith('Pos_') ? ' +' : c.key.key.startsWith('Neg_') ? ' −' : ''
      g.rows.push({ key: c.key.key, glyph: r.input.glyph ?? '', label: `${r.input.label}${half}`, removed: c.removed.map(named), added: c.added.map(named) })
    }
    return [...byControl.values()].sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0))
  })

  /** Toggle / hold, invert and deadzone changes: not tied to one input. */
  const options = $derived(preview ? preview.changes.filter((c) => c.type === 'option') : [])
  const optionName: Record<string, string> = { toggle: 'Mode', inverted: 'Inverted', deadzone: 'Deadzone', value: 'Set to' }
  /** A setting's value as its menu says it ("On", not "1"). */
  const optionValue = (action: string, slot: string, v: string) =>
    (slot === 'value' && actionMeta(action).options?.find((o) => o.value === v)?.label) || v || 'unset'
  /** New clashes, with bindings in situations the chosen scope leaves alone. */
  const clashes = $derived(
    (preview?.conflicts ?? []).map((c) => ({
      id: `${c.key.device}:${c.key.key}:${c.actions.join()}`,
      input: keyLabel(c.key),
      actions: c.actions.map((a) => actionMeta(a).label).join(' and '),
      where: c.contexts.map((x) => ctxLabel(x as ContextId)).join(', '),
    })),
  )

  function point(g: Group | null) {
    app.hovered = g ? { deviceId: g.deviceId, controlId: g.controlId } : null
  }

  function show(g: Group) {
    const sel = { deviceId: g.deviceId, controlId: g.controlId }
    chooseControl(sel)
    frameControl(sel)
  }

  function open(e: MouseEvent, url: string) {
    // The desktop window has no browser around it: hand the link to the system's browser.
    if (!app.isDesktop) return
    e.preventDefault()
    BrowserOpenURL(url)
  }
</script>

<div class="lay">
  <div class="list scroll">
    <p class="intro muted">
      Whole arrangements of your {these}. Choose one to see what it would change, on the model and listed here. Bindings
      on your other devices are never touched.
    </p>

    <ul class="choices">
      {#each app.layouts as l (l.id)}
        {@const on = chosen?.id === l.id}
        <li class="choice" class:on>
          <button class="pick" aria-pressed={on} onclick={() => pick(l)}>
            <span class="radio" aria-hidden="true"></span>
            <span class="txt">
              <span class="name">{l.name}</span>
              <span class="sum faint">{l.summary}</span>
            </span>
          </button>
          {#if on}
            <div class="about">
              <p>{l.description}</p>
              {#if l.sources.length}
                <p class="src faint">Based on:</p>
                <ul class="srcs">
                  {#each l.sources as s (s.url)}
                    <li><a href={s.url} target="_blank" rel="noreferrer noopener" onclick={(e) => open(e, s.url)}>{s.label}</a></li>
                  {/each}
                </ul>
              {/if}
            </div>
          {/if}
        </li>
      {/each}
    </ul>

    {#if preview && chosen}
      {#if elsewhere.length}
        <p class="warnline">
          Written for other hardware than yours: it puts bindings on the {elsewhere.join(' and the ')}.
          {#if leftAlone.length}Bindings on your {leftAlone.join(' and ')} stay as they are.{/if}
        </p>
      {/if}
      <h3 class="eyebrow sh">Change</h3>
      <div class="scopes" role="group" aria-label="How much to change">
        {#each scopes as s (s.id)}
          <button class="fchip" aria-pressed={preview.scope === s.id} title={s.hint} onclick={() => app.previewLayout(chosen.id, s.id)}>
            {s.label} <span class="n">{s.count}</span>
          </button>
        {/each}
      </div>

      <h3 class="eyebrow sh">
        What would change
        {#if preview.inputs.length}<span class="n">{preview.inputs.length} input{preview.inputs.length === 1 ? '' : 's'}</span>{/if}
      </h3>
      {#if preview.doc === app.doc}
        <p class="none faint">
          Nothing: your working copy already matches {chosen.id === OPENED_ID ? 'the file' : 'this layout'}
          {preview.scope === 'all' ? '' : `in ${ctxLabel(preview.scope)}`}.
        </p>
      {:else}
        <ul class="groups">
          {#each groups as g (g.id)}
            <li class="grp">
              <button
                class="gh"
                title="Show {g.title} on the model"
                onclick={() => show(g)}
                onmouseenter={() => point(g)}
                onmouseleave={() => point(null)}
                onfocus={() => point(g)}
                onblur={() => point(null)}>{g.title}</button
              >
              {#each g.rows as r (r.key)}
                <div class="chg">
                  <span class="in"><span class="g" aria-hidden="true">{r.glyph}</span>{r.label}</span>
                  <span class="acts">
                    {#each r.removed as a (a)}<span class="was">{a}</span>{/each}
                    {#each r.added as a (a)}<span class="now">{a}</span>{/each}
                  </span>
                </div>
              {/each}
            </li>
          {/each}
        </ul>
        {#if options.length}
          <h4 class="sub">Options</h4>
          <ul class="opts">
            {#each options as o (o.action + o.slot)}
              <li>
                <!-- A setting's menu wording repeats across situations ("Enable Menu Groups"); its short name does not. -->
                <span class="oname">{actionMeta(o.action).kind === 'setting' ? actionMeta(o.action).short : actionMeta(o.action).label}</span>
                <span class="faint">{optionName[o.slot] ?? o.slot}:</span>
                <span class="was">{optionValue(o.action, o.slot, o.before)}</span>
                <span class="now">{optionValue(o.action, o.slot, o.after)}</span>
              </li>
            {/each}
          </ul>
        {/if}
        {#if preview.skipped.length}
          <p class="warnline">
            Left out, because {preview.skipped.length === 1 ? 'its' : 'their'} slots are full with bindings on other devices:
            {preview.skipped.map((s) => actionMeta(s.action).label).join(', ')}.
          </p>
        {/if}
        {#if clashes.length}
          <p class="warnline">
            {clashes.length === 1 ? 'One input' : `${clashes.length} inputs`} would then do two things at once, because
            {preview.scope === 'all' ? 'a situation this layout does not arrange' : 'another situation'} still uses
            {clashes.length === 1 ? 'it' : 'them'}:
          </p>
          <ul class="clashes">
            {#each clashes as c (c.id)}
              <li>{c.input}: {c.actions} <span class="faint">({c.where})</span></li>
            {/each}
          </ul>
        {/if}
      {/if}
    {:else}
      <p class="none faint">Each layout says which situations it arranges; you can take all of them or one at a time.</p>
    {/if}
  </div>

  <div class="foot">
    {#if preview && chosen}
      <div class="go">
        <button class="btn primary" disabled={preview.doc === app.doc} onclick={() => app.useLayout()}>Use this layout</button>
        <button class="btn ghost" onclick={() => app.cancelLayoutPreview()}>Cancel</button>
      </div>
      <p class="safe faint">
        It goes into your working copy as one step you can undo.
        {#if inPlace}Nothing is written to the game until you press Apply to game, and that backs up your current file first.{:else}Nothing
          on your computer changes until you download the file.{/if}
      </p>
    {:else if app.dirty}
      <div class="go">
        <button class="btn primary" onclick={() => (app.dialog = 'apply')}>{inPlace ? 'Review and apply to game…' : 'Review and download…'}</button>
      </div>
      <p class="safe faint">
        Your working copy has {app.changes.length} change{app.changes.length === 1 ? '' : 's'} that the game does not have yet.
        {#if inPlace}Applying backs up your current file first.{/if}
      </p>
    {/if}
  </div>
</div>

<style>
  .lay {
    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 0;
    background: var(--bg-raised);
  }
  .list {
    flex: 1;
    min-height: 0;
    padding: 12px 12px 14px;
  }
  .intro,
  .none {
    margin: 0 2px 12px;
    font-size: var(--fs-sm);
    line-height: 1.45;
  }
  .choices {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .choice {
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--panel);
  }
  .choice.on {
    border-color: var(--accent);
    background: var(--accent-soft);
  }
  .pick {
    width: 100%;
    display: flex;
    align-items: flex-start;
    gap: 10px;
    padding: 10px 12px;
    border: 0;
    background: transparent;
    color: inherit;
    text-align: left;
    cursor: pointer;
    border-radius: var(--radius);
  }
  .choice:not(.on) .pick:hover {
    background: var(--panel-hover);
  }
  .radio {
    flex: none;
    width: 15px;
    height: 15px;
    margin-top: 2px;
    border-radius: 50%;
    border: 1.5px solid var(--line-strong);
  }
  .choice.on .radio {
    border-color: var(--accent);
    background: radial-gradient(circle, var(--accent) 0 45%, transparent 50%);
  }
  .txt {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }
  .name {
    font-size: var(--fs-md);
    font-weight: 700;
  }
  .sum {
    font-size: var(--fs-sm);
    line-height: 1.4;
  }
  /* Lined up with the name: the button's padding, the radio and the gap. */
  .about {
    padding: 0 12px 11px 37px;
    font-size: var(--fs-sm);
    line-height: 1.45;
    color: var(--fg-muted);
  }
  .about p {
    margin: 0 0 5px;
  }
  .about a {
    color: var(--fg);
  }
  .about .src {
    margin-bottom: 2px;
  }
  .srcs {
    margin: 0;
    padding-left: 15px;
  }
  .sh {
    display: flex;
    align-items: baseline;
    gap: 8px;
    margin: 14px 2px 6px;
  }
  .n {
    font-size: var(--fs-xs);
    font-weight: 600;
    color: var(--fg-faint);
    font-variant-numeric: tabular-nums;
    text-transform: none;
    letter-spacing: 0;
  }
  .scopes {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
  }
  .fchip {
    height: 28px;
    padding: 0 11px;
    border-radius: 999px;
    border: 1px solid var(--line-strong);
    background: transparent;
    color: var(--fg-muted);
    font-size: var(--fs-sm);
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
  .groups,
  .opts {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .grp {
    padding: 7px 10px 9px;
    border-radius: var(--radius);
    background: var(--panel);
  }
  .gh {
    display: block;
    width: 100%;
    padding: 1px 0 4px;
    border: 0;
    background: transparent;
    color: var(--fg-muted);
    font-size: var(--fs-xs);
    font-weight: 700;
    letter-spacing: 0.05em;
    text-transform: uppercase;
    text-align: left;
    cursor: pointer;
  }
  .gh:hover {
    color: var(--accent);
  }
  .chg {
    display: grid;
    grid-template-columns: minmax(86px, 32%) 1fr;
    gap: 8px;
    padding: 3px 0;
    font-size: var(--fs-sm);
    align-items: baseline;
  }
  .in {
    display: inline-flex;
    gap: 5px;
    color: var(--fg-muted);
    font-weight: 600;
    min-width: 0;
  }
  .g {
    flex: none;
    width: 14px;
    text-align: center;
    color: var(--fg-faint);
  }
  .acts {
    display: flex;
    flex-direction: column;
    gap: 1px;
    min-width: 0;
  }
  .was {
    color: var(--fg-faint);
    text-decoration: line-through;
    text-decoration-color: var(--danger);
  }
  .now {
    color: var(--ok);
    font-weight: 600;
  }
  .now::before {
    content: '+ ';
    font-weight: 700;
  }
  .sub {
    margin: 12px 2px 5px;
    font-size: var(--fs-sm);
    font-weight: 700;
    color: var(--fg-muted);
  }
  .opts li {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
    padding: 4px 10px;
    font-size: var(--fs-sm);
    border-radius: var(--radius);
    background: var(--panel);
  }
  .opts .now::before {
    content: '→ ';
  }
  .oname {
    font-weight: 600;
  }
  .warnline {
    margin: 10px 2px 0;
    font-size: var(--fs-sm);
    color: var(--warn);
  }
  .clashes {
    margin: 4px 2px 0;
    padding-left: 16px;
    font-size: var(--fs-sm);
    color: var(--fg-muted);
  }
  .foot {
    flex: none;
    padding: 10px 12px 12px;
    border-top: 1px solid var(--line);
  }
  .foot:empty {
    display: none;
  }
  .go {
    display: flex;
    gap: 6px;
  }
  .safe {
    margin: 7px 2px 0;
    font-size: var(--fs-sm);
    line-height: 1.45;
  }
</style>
