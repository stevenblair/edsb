<script lang="ts">
  // Live input monitor, at the bottom of the right panel (Inspector): it answers "what did I just
  // press and what does it do here?" and keeps a short history. Its header folds it down to one
  // line (saved). Laid out for the panel's width: the last input over the history. Which of the
  // model's inputs have been seen (the numbering check) is in Help, "Check your hardware"
  // (NumberingCheck.svelte).
  import { app } from '../app/store.svelte'
  import type { InputEvent } from '../input/types'
  import { AXIS_NOTE } from '../input/derive'
  import Icon from './Icon.svelte'
  import { describeLive, viewedSituation, type LiveDescription } from './shell-util/live-describe'
  import { chooseControl, frameControl, shellRefs } from './shell-util/interact'
  import { rawInputName } from './shell-util/live'

  const live = app.input
  const open = $derived(live.monitorOpen)

  // Descriptions are cached until the bindings or the viewed situation change.
  const cache = $derived.by(() => {
    void app.usage
    void app.context
    return new Map<string, LiveDescription>()
  })
  function desc(device: string, key: string): LiveDescription {
    const id = `${device}:${key}`
    let d = cache.get(id)
    if (!d) cache.set(id, (d = describeLive(device, key)))
    return d
  }

  const last = $derived(live.lastEvent)
  const lastDesc = $derived(last ? desc(last.device, last.key) : null)
  const lastHeld = $derived(!!last && live.isKeyActive(last.device, last.key))
  const situation = $derived(viewedSituation())

  /**
   * Presses and axis movements, newest first (releases are implied). An axis shows once it has
   * moved past AXIS_NOTE: a wobble that is still going is not an input yet.
   */
  const history = $derived(live.log.filter((e) => e.kind === 'press' || (e.kind === 'axis' && (e.peak ?? 1) >= AXIS_NOTE)).slice(0, 40))

  // Which devices are connected is shown once, on the live input switch in the top bar.

  function clock(t: number): string {
    const d = new Date(t)
    const p = (n: number) => String(n).padStart(2, '0')
    return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
  }

  function fmt(v: number | undefined): string {
    if (v === undefined) return ''
    return `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(2)}`
  }

  function go(d: LiveDescription) {
    if (!d.sel) return
    chooseControl(d.sel)
    if (shellRefs.viewer && !shellRefs.viewer.isOnScreen(d.sel)) frameControl(d.sel)
  }

  function assign(d: LiveDescription) {
    if (!d.sel) return
    chooseControl(d.sel)
    app.picking = { deviceId: d.device, key: d.key }
  }

  // A polite, throttled summary for screen readers: only the latest input, at most every 1.5 s.
  let announce = $state('')
  let announceTimer: ReturnType<typeof setTimeout> | null = null
  let pendingAnnounce = ''
  let lastAnnounceAt = 0
  const lastId = $derived(last?.id ?? null)
  $effect(() => {
    void lastId
    const d = lastDesc
    if (!d) return
    const what = d.here.length ? d.here.map((b) => b.meta.label).join(', ') : d.mapped ? 'not bound here' : 'not on the model'
    pendingAnnounce = `${d.deviceShort} ${d.name}: ${what}`
    const wait = Math.max(0, 1500 - (Date.now() - lastAnnounceAt))
    if (announceTimer) return
    announceTimer = setTimeout(() => {
      announceTimer = null
      lastAnnounceAt = Date.now()
      announce = pendingAnnounce
    }, wait)
  })
  $effect(() => () => {
    if (announceTimer) clearTimeout(announceTimer)
  })

  function onHistoryKey(e: KeyboardEvent) {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    const items = [...(e.currentTarget as HTMLElement).querySelectorAll<HTMLButtonElement>('button.hrow')]
    const i = items.indexOf(document.activeElement as HTMLButtonElement)
    const j = e.key === 'ArrowDown' ? Math.min(items.length - 1, i + 1) : Math.max(0, i - 1)
    if (items[j]) {
      e.preventDefault()
      items[j].focus()
    }
  }
</script>

{#snippet actions(d: LiveDescription, big: boolean)}
  {#if !d.mapped}
    <span class="warn">not on the model</span>
  {:else if d.here.length}
    {#each d.here as b, i (i)}
      <span class="act tone-{b.meta.tone}" class:big>
        {#if b.half}<span class="half">{b.half === '+' ? '+' : '−'}</span>{/if}{big ? b.meta.label : b.meta.short}{#if b.usage.asModifier}<span class="faint"> (held)</span>{/if}
      </span>
    {/each}
  {:else if d.elsewhere.length}
    <span class="none">nothing in {situation}</span>
  {:else}
    <span class="none">not bound</span>
  {/if}
{/snippet}

<section class="mon" class:open aria-label="Live input monitor">
  <div class="hd">
    <button
      type="button"
      class="fold"
      aria-expanded={open}
      aria-controls="live-monitor-body"
      title={open ? 'Hide the live input monitor' : 'Show the live input monitor'}
      onclick={() => live.setMonitorOpen(!open)}
    >
      <span class="chev" class:down={open} aria-hidden="true"><Icon name="chevron" size={12} /></span>
      <span class="eyebrow ttl">Live input</span>
    </button>
    {#if !open && lastDesc}
      <span class="peek">
        <span class="dshort">{lastDesc.deviceShort}</span>
        {lastDesc.name}
        <span class="sep">→</span>
        {@render actions(lastDesc, false)}
      </span>
    {/if}
    {#if live.simulated}<span class="quiet">simulated</span>{/if}
    <span class="sp"></span>
    {#if open}
      <label class="chk" title="Pressing a button or hat (or moving an axis well past half way) selects that control">
        <input type="checkbox" checked={live.follow} onchange={(e) => live.setFollow(e.currentTarget.checked)} />
        Select what I press
      </label>
    {/if}
  </div>

  {#if open}
    <div class="body" id="live-monitor-body">
      <div class="last">
        {#if last && lastDesc}
          <div class="l1">
            <span class="dshort">{lastDesc.deviceShort}</span>
            <span class="kbd mono" title="Elite's name for this input">{last.key}</span>
            {#if last.kind === 'axis'}
              <span class="val mono">{fmt(live.axisValue(last.device, last.key) ?? last.value)}</span>
            {/if}
            {#if last.kind === 'release'}<span class="relchip">released</span>
            {:else if lastHeld}<span class="heldchip">{last.kind === 'axis' ? 'moving' : 'held'}</span>{/if}
          </div>
          <div class="lname" class:held={lastHeld} title={lastDesc.name}>{lastDesc.name}</div>
          <div class="l2">
            {#if !lastDesc.mapped}
              <span class="warn">not on the model</span>
              <span class="muted">Not in the {lastDesc.deviceShort.toLowerCase()} definition yet: worth reporting (Help, Check your hardware).</span>
            {:else if lastDesc.here.length}
              <span class="faint lead">In {situation}:</span>
              {@render actions(lastDesc, true)}
            {:else if lastDesc.elsewhere.length}
              <span class="none">Nothing in {situation}.</span>
              <span class="faint elsewhere"
                >Bound in {lastDesc.elsewhere.map((e) => `${e.where}: ${e.b.meta.label}`).join(' · ')}</span
              >
            {:else}
              <span class="none">Not bound.</span>
              <button type="button" class="btn small" onclick={() => assign(lastDesc!)}>Assign…</button>
            {/if}
          </div>
        {:else}
          <p class="empty muted">
            Press any {app.rig.isPad ? 'button or move a stick on your controller' : app.rig.isKbm ? 'key or mouse button' : 'button, hat or axis on your stick or throttle'} to see what it does {situation === 'any situation' ? '' : `in ${situation}`}.
          </p>
        {/if}
      </div>
      <!-- Arrow keys move between the row buttons inside (events bubble from them). -->
      <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
      <div class="hist scroll" role="list" aria-label="Recent inputs" onkeydown={onHistoryKey}>
        {#each history as e (e.id)}
          {@const d = desc(e.device, e.key)}
          <div role="listitem">
            <button type="button" class="hrow" class:unm={!d.mapped} onclick={() => go(d)} title={d.mapped ? `Select ${d.name}` : `${d.deviceShort} ${rawInputName(e.device, e.key)} is not on the model`}>
              <span class="t mono faint">{clock(e.time)}</span>
              <!-- The device first, unless the input's name already says it ("Stick Y (pitch)"). -->
              <span class="hn">{#if !d.name.startsWith(d.deviceShort)}<span class="hd2">{d.deviceShort}</span>{' '}{/if}{d.name}{#if e.kind === 'axis'}{' '}<span class="faint mono">{fmt(e.value)}</span>{/if}</span>
              <span class="ha">{@render actions(d, false)}</span>
            </button>
          </div>
        {:else}
          <p class="empty faint">History appears here.</p>
        {/each}
      </div>
    </div>
  {/if}
  <div class="sr" role="status" aria-live="polite">{announce}</div>
</section>

<style>
  .mon {
    flex: none;
    display: flex;
    flex-direction: column;
    min-width: 0;
    border-top: 1px solid var(--line);
    background: var(--bg-raised);
    /* As wide as the right panel, which can be narrow: extras give way below (@container). */
    container-type: inline-size;
  }
  .hd {
    display: flex;
    align-items: center;
    gap: 8px;
    height: 36px;
    padding: 0 10px 0 6px;
    min-width: 0;
  }
  .fold {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    height: 24px;
    padding: 0 6px;
    border: 0;
    border-radius: 5px;
    background: transparent;
    color: var(--fg-muted);
    cursor: pointer;
    flex: none;
  }
  .fold:hover {
    background: var(--panel-hover);
    color: var(--fg);
  }
  /* It opens upwards from the bottom of the panel: up while folded, down while open. */
  .chev {
    display: inline-flex;
    transform: rotate(-90deg);
  }
  .chev.down {
    transform: rotate(90deg);
  }
  .ttl {
    color: var(--live);
  }
  .peek {
    min-width: 0;
    display: inline-flex;
    align-items: baseline;
    gap: 6px;
    font-size: var(--fs-xs);
    white-space: nowrap;
    overflow: hidden;
  }
  .sep {
    color: var(--fg-faint);
  }
  .quiet {
    font-size: var(--fs-xs);
    color: var(--fg-faint);
    white-space: nowrap;
  }
  .sp {
    flex: 1;
  }
  .chk {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: var(--fs-xs);
    color: var(--fg-muted);
    white-space: nowrap;
    cursor: pointer;
  }
  .chk input {
    accent-color: var(--live);
    margin: 0;
  }

  /* The last input over a short history; the rest of the panel keeps the selected control. */
  .body {
    display: flex;
    flex-direction: column;
    height: clamp(190px, 34vh, 340px);
    border-top: 1px solid var(--line);
  }
  .last {
    flex: none;
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 8px 14px 10px;
    min-width: 0;
    border-bottom: 1px solid var(--line);
  }
  .l1 {
    display: flex;
    align-items: baseline;
    gap: 8px;
    min-width: 0;
    white-space: nowrap;
    overflow: hidden;
  }
  .dshort {
    font-size: var(--fs-xs);
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--fg-muted);
    flex: none;
  }
  .lname {
    font-family: var(--font-display);
    font-size: var(--fs-lg);
    font-weight: 600;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    min-width: 0;
  }
  .lname.held {
    color: var(--live);
  }
  .mono {
    font-family: var(--font-mono);
  }
  .kbd {
    flex: none;
  }
  .val {
    font-size: var(--fs-sm);
    color: var(--live);
    flex: none;
  }
  .heldchip {
    flex: none;
    padding: 0 7px;
    border-radius: 999px;
    background: var(--live-soft);
    color: var(--live);
    font-size: 12px;
    font-weight: 600;
    line-height: 19px;
  }
  .l2 {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 2px 10px;
    min-width: 0;
    max-height: 62px;
    margin-top: 2px;
    overflow: hidden;
    font-size: var(--fs-sm);
  }
  .lead {
    font-size: var(--fs-xs);
  }
  .act {
    white-space: nowrap;
    font-weight: 600;
  }
  .act.big {
    font-size: var(--fs-md);
  }
  .half {
    opacity: 0.7;
    margin-right: 3px;
  }
  .none {
    color: var(--fg-muted);
  }
  .elsewhere {
    font-size: var(--fs-xs);
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .warn {
    color: var(--warn);
    font-weight: 600;
    white-space: nowrap;
  }
  .l2 .muted {
    font-size: var(--fs-xs);
  }
  .empty {
    font-size: var(--fs-sm);
    padding: 6px 0;
  }
  .hist {
    flex: 1;
    min-height: 0;
    min-width: 0;
    padding: 4px 0;
    outline: none;
  }
  .hist .empty {
    padding: 8px 14px;
    font-size: var(--fs-xs);
  }
  /* Time, then device and input, then what it does: as wide as it needs, at most about half the row. */
  .hrow {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) fit-content(55%);
    align-items: baseline;
    gap: 8px;
    width: 100%;
    height: 22px;
    padding: 0 14px;
    border: 0;
    background: transparent;
    color: var(--fg);
    font-size: var(--fs-xs);
    text-align: left;
    cursor: pointer;
  }
  .hrow:hover {
    background: var(--panel);
  }
  .hrow:focus-visible {
    outline-offset: -2px;
  }
  .hrow > span {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .t {
    font-size: 12px;
  }
  .hd2 {
    color: var(--fg-muted);
  }
  .ha {
    text-align: right;
  }
  .ha .act {
    font-weight: 500;
    margin-left: 6px;
  }
  .unm .hn {
    color: var(--warn);
  }

  .relchip {
    flex: none;
    padding: 0 7px;
    border-radius: 999px;
    border: 1px solid var(--live-soft);
    color: var(--fg-muted);
    font-size: 12px;
    line-height: 17px;
  }
  .sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
  /* A narrow panel: the header keeps the title and "Select what I press". */
  @container (max-width: 340px) {
    .quiet {
      display: none;
    }
  }
</style>
