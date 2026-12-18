<script lang="ts">
  // One physical input of the selected control (a hat direction, a trigger stage, an axis...): one
  // line naming it, with "Assign…" when nothing is bound to it here (or "+" to add another action),
  // then what it does in the situation shown and, on one quiet line, where else it is bound.
  // Analogue inputs also expose their + / − halves, which ED treats as buttons; they stay folded
  // unless one is bound in the situation shown.
  import { app, type InputBinding } from '../app/store.svelte'
  import { describeKey } from '../core'
  import { actionMeta, contextDef } from '../catalog'
  import type { ContextId } from '../catalog/types'
  import type { ControlInput } from '../devices/types'
  import { keyboard } from '../devices/keyboard'
  import { KEYBOARD_DEVICE } from '../input/kbm-keys'
  import BindingItem from './BindingItem.svelte'
  import LiveAxisBar from './LiveAxisBar.svelte'
  import Icon from './Icon.svelte'
  import { halvesOf, namesLine, targetKind, targetLabel, type InputTarget } from './shell-util/controls'

  interface Props {
    deviceId: string
    input: ControlInput
  }
  let { deviceId, input }: Props = $props()

  const all = $derived(app.bindingsOfInput(deviceId, input))
  const main: InputTarget = $derived({ key: input.key, input, half: null })
  /** A Steam Controller grip button: the keyboard key Steam sends for it (follows a change of key, through `all`). */
  const sent = $derived.by(() => {
    void all
    const b = input.bind
    if (!b) return ''
    return b.device === KEYBOARD_DEVICE ? `${keyboard.controls.find((c) => c.inputs.some((i) => i.key === b.key))?.name ?? describeKey(b)} key` : describeKey(b)
  })
  const halves = $derived(halvesOf(input))
  const halfHere = $derived(all.some((b) => b.half && b.inContext))
  const halfElsewhere = $derived(all.some((b) => b.half && !b.inContext))
  const assignKind = $derived(app.assigning ? actionMeta(app.assigning.action).kind : null)
  let halvesOpen = $state(false)
  const showHalves = $derived(halvesOpen || halfHere || assignKind === 'button')

  /** The situations of bindings outside the one shown: "Panels, Galaxy map and SRV". */
  function situationsOf(bs: InputBinding[]): string {
    return namesLine(bs.flatMap((b) => b.meta.contexts).map((c) => contextDef(c as ContextId)?.label ?? c))
  }

  // Live hardware input: is this exact input (or half) being operated, or held?
  const liveOn = $derived(app.input.live)
  const axisValue = $derived(
    liveOn && input.type === 'analog' && app.input.heard.has(deviceId) ? app.input.axisValue(deviceId, input.key) : undefined,
  )
  /** The bound axis action in view, for its deadzone and inversion. */
  const axisAction = $derived.by(() => {
    const b = all.find((x) => x.usage.slot === 'axis' && x.inContext) ?? all.find((x) => x.usage.slot === 'axis')
    const st = b ? app.doc?.actions[b.usage.action] : undefined
    return st && st.kind === 'axis' ? st : null
  })

  function list(t: InputTarget): InputBinding[] {
    return all.filter((b) => b.half === t.half)
  }
</script>

{#snippet target(t: InputTarget, sub: boolean)}
  {@const bs = list(t)}
  {@const live = bs.filter((b) => b.inContext)}
  {@const other = bs.filter((b) => !b.inContext)}
  {@const fits = assignKind !== null && assignKind === targetKind(t.input, t.half)}
  {@const isLive = liveOn && app.input.isKeyActive(deviceId, t.key)}
  {@const isHeld = liveOn && !isLive && app.input.isKeyHeld(deviceId, t.key)}
  {@const label = sub ? (t.half === '+' ? '+ direction as a button' : '− direction as a button') : targetLabel(t)}
  <div class="target" class:sub class:fits class:live={isLive} class:held={isHeld}>
    <div class="head">
      {#if isLive || isHeld}<span
          class="ldot"
          class:calm={isHeld}
          title={isLive ? 'Being operated on the hardware now' : 'Held on the hardware now (for a switch: its current position)'}
          aria-hidden="true"
        ></span>{/if}
      {#if t.input.glyph && !sub}<span class="g" aria-hidden="true">{t.input.glyph}</span>{/if}
      <span class="name">{label}</span>
      {#if sent && !t.half}
        <span class="key faint" title="The game sees this button as the keyboard key Steam sends for it">{sent}</span>
      {:else}
        <span class="key faint" title="How Elite names this input when it has no button names">{describeKey({ device: deviceId, key: t.key })}</span>
      {/if}
      {#if isHeld}<span class="heldtag">held</span>{/if}
      {#if !fits}
        {#if live.length}
          <button
            class="btn ghost icon small act"
            data-assign-key="{deviceId}:{t.key}"
            title="Add another action to {label}"
            aria-label="Add another action to {label}"
            onclick={() => (app.picking = { deviceId, key: t.key })}
          >
            <Icon name="plus" size={13} />
          </button>
        {:else}
          <button
            class="btn ghost small act assign"
            data-assign-key="{deviceId}:{t.key}"
            title="Choose an action for {label}"
            onclick={() => (app.picking = { deviceId, key: t.key })}>Assign…</button
          >
        {/if}
      {/if}
    </div>
    {#if !sub && axisValue !== undefined}
      <LiveAxisBar
        value={axisValue}
        deadzone={axisAction?.deadzone ?? null}
        inverted={axisAction?.inverted ?? false}
        active={isLive}
        label={targetLabel(t)}
      />
    {/if}
    {#if live.length}
      <ul class="list">
        {#each live as b (`${b.usage.action}:${b.usage.slot}:${b.usage.asModifier}`)}<BindingItem {b} />{/each}
      </ul>
    {/if}
    {#if other.length}
      <details class="other">
        <summary title="Bound to this input in other situations ({other.length})">Also in {situationsOf(other)}</summary>
        <ul class="list">
          {#each other as b (`${b.usage.action}:${b.usage.slot}:${b.usage.asModifier}`)}<BindingItem {b} showContexts />{/each}
        </ul>
      </details>
    {/if}
    {#if fits}
      <button class="btn primary small assign-here" onclick={() => app.completeAssign({ device: deviceId, key: t.key })}>
        Assign {actionMeta(app.assigning!.action).label} here
      </button>
    {/if}
  </div>
{/snippet}

<div class="ir">
  {@render target(main, false)}
  {#if halves.length}
    {#if showHalves}
      <div class="halves">
        {#each halves as h (h.key)}{@render target(h, true)}{/each}
      </div>
    {:else}
      <button class="btn ghost small more" onclick={() => (halvesOpen = true)} title="Use one direction of this axis as a button, e.g. for a detent or a zoom">
        <Icon name="chevronDown" size={13} /> Use as buttons (+ / −){#if halfElsewhere}<span class="faint">&nbsp;· bound in other situations</span>{/if}
      </button>
    {/if}
  {/if}
</div>

<style>
  .ir {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 10px 0;
    border-bottom: 1px solid var(--line);
  }
  .ir:last-child {
    border-bottom: 0;
  }
  .target {
    display: flex;
    flex-direction: column;
    gap: 6px;
    align-items: stretch;
  }
  .target.live,
  .target.held {
    position: relative;
  }
  .ldot {
    flex: none;
    align-self: center;
    width: 7px;
    height: 7px;
    margin-left: -12px;
    margin-right: -2px;
    border-radius: 50%;
    background: var(--live);
    box-shadow: 0 0 0 3px var(--live-soft);
  }
  .ldot.calm {
    background: var(--fg-muted);
    width: 5px;
    height: 5px;
    margin-left: -11px;
    box-shadow: none;
    opacity: 0.7;
  }
  .target.live > .head .name {
    color: var(--live);
  }
  .heldtag {
    flex: none;
    font-size: 12px;
    color: var(--fg-muted);
    opacity: 0.8;
  }
  .target.fits {
    padding: 8px;
    margin: 0 -8px;
    border-radius: var(--radius);
    background: var(--accent-soft);
    outline: 1px dashed var(--accent);
  }
  .head {
    display: flex;
    align-items: center;
    gap: 7px;
    min-width: 0;
    min-height: 26px;
  }
  .g {
    width: 14px;
    text-align: center;
    color: var(--fg-muted);
  }
  .name {
    font-weight: 600;
    font-size: var(--fs-sm);
  }
  .sub .name {
    font-weight: 500;
    color: var(--fg-muted);
  }
  .key {
    font-size: var(--fs-xs);
    font-family: var(--font-mono);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    min-width: 0;
  }
  /* "Assign…" (nothing bound here) or "+" (add another), at the end of the input's line. */
  .act {
    flex: none;
    margin-left: auto;
    color: var(--fg-muted);
  }
  .act:hover {
    color: var(--fg);
  }
  .list {
    display: flex;
    flex-direction: column;
    gap: 4px;
    margin: 0;
    padding: 0;
  }
  .other summary {
    cursor: pointer;
    font-size: var(--fs-xs);
    color: var(--fg-muted);
    padding: 2px 0;
    list-style-position: inside;
  }
  .other summary:hover {
    color: var(--fg);
  }
  .other[open] summary {
    margin-bottom: 4px;
  }
  .more {
    align-self: flex-start;
    color: var(--fg-muted);
  }
  .assign-here {
    align-self: flex-start;
  }
  .halves {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 8px 0 0 12px;
    margin-left: 6px;
    border-left: 1px solid var(--line);
  }
</style>
