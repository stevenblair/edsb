<script lang="ts">
  // One binding on one input, with its options (invert, deadzone, hold/toggle) and clashes.
  import { app, keyLabel, type InputBinding } from '../app/store.svelte'
  import { isNoDevice } from '../core'
  import { actionMeta, contextDef, groupTitle } from '../catalog'
  import type { ContextId } from '../catalog/types'
  import { pct } from './shell-util/bindings'
  import Icon from './Icon.svelte'

  interface Props {
    b: InputBinding
    /** Show which situations the action is live in (for bindings outside the current one). */
    showContexts?: boolean
  }
  let { b, showContexts = false }: Props = $props()

  const action = $derived(b.usage.action)
  const st = $derived(app.doc?.actions[action])
  const slotName = $derived(b.usage.slot === 'axis' ? 'Axis' : b.usage.slot === 'primary' ? 'Primary' : 'Secondary')
  /**
   * Which of the action's two slots this is, said only when the action uses both: with one binding
   * there is nothing to tell apart, and an axis binding is plainly the axis.
   */
  const showSlot = $derived(st?.kind === 'button' && b.usage.slot !== 'axis' && !isNoDevice(st.primary) && !isNoDevice(st.secondary))
  const slotBinding = $derived(
    st?.kind === 'button' && b.usage.slot !== 'axis' ? st[b.usage.slot] : null,
  )
  /** Modifiers this slot needs, other than this input itself. */
  const heldWith = $derived(
    slotBinding && !b.usage.asModifier ? slotBinding.modifiers.map((m) => keyLabel(m)) : [],
  )
  /** When this input is only the held modifier: the trigger it modifies. */
  const modifies = $derived(slotBinding && b.usage.asModifier ? keyLabel(slotBinding) : '')

  const clashes = $derived.by(() => {
    if (b.usage.asModifier) return []
    const names = new Set<string>()
    for (const c of app.conflictsFor(b.key)) if (c.actions.includes(action)) for (const a of c.actions) if (a !== action) names.add(a)
    return [...names].map((n) => actionMeta(n).label)
  })

  const contextLabels = $derived(
    b.meta.contexts.map((c) => contextDef(c as ContextId)?.label ?? c).join(', '),
  )

  /**
   * The action is named as on the model's callouts and in the control list (its short name), and
   * Elite's own wording follows when it is more than a change of capitals ("Left panel" is the
   * game's "External Panel"), so it can still be found in the game's menu.
   */
  const gameWords = $derived(b.meta.label.toLowerCase() === b.meta.short.toLowerCase() ? '' : b.meta.label)

  // Deadzone: preview while dragging, commit on release.
  let dz = $state<number | null>(null)
  const dzShown = $derived(dz ?? (st?.kind === 'axis' ? st.deadzone : 0))

  function remove() {
    app.unbind(action, b.usage.slot)
  }
</script>

<li class="bi" class:out={!b.inContext}>
  <div class="top">
    <span class="dot tone-{b.meta.tone}" aria-hidden="true"></span>
    <div class="what">
      <span class="label">{b.meta.short}</span>
      <span class="sec faint">
        {#if gameWords}<span title="What Elite calls it in its controls menu">{gameWords}</span>{' · '}{/if}{groupTitle(action)}{#if showContexts}{' · '}{contextLabels}{/if}
      </span>
    </div>
    {#if showSlot}<span class="slot" title="The {b.usage.slot} slot of this action (it uses both)">{slotName}</span>{/if}
    <button class="btn ghost icon small rm" title="Remove this binding of {b.meta.short}" aria-label="Remove {b.meta.short}" onclick={remove}>
      <Icon name="close" size={14} />
    </button>
  </div>

  {#if b.usage.asModifier}
    <p class="note faint">Held modifier for {modifies}</p>
  {:else if heldWith.length}
    <p class="note faint">Only while holding {heldWith.join(' + ')}</p>
  {/if}

  {#if st?.kind === 'axis' && b.usage.slot === 'axis'}
    <div class="opts">
      <label class="switch" title="Reverse the direction of this axis">
        <input type="checkbox" checked={st.inverted} onchange={(e) => app.setInverted(action, e.currentTarget.checked)} />
        <span class="track" aria-hidden="true"></span>
        Invert
      </label>
      <label class="dz" title="Ignore small movements around the centre">
        <span class="faint">Deadzone</span>
        <input
          type="range"
          min="0"
          max="0.5"
          step="0.01"
          value={dzShown}
          aria-valuetext={pct(dzShown)}
          oninput={(e) => (dz = +e.currentTarget.value)}
          onchange={(e) => {
            const v = +e.currentTarget.value
            dz = null
            app.setDeadzone(action, v)
          }}
        />
        <span class="val">{pct(dzShown)}</span>
      </label>
    </div>
  {:else if st?.kind === 'button' && st.toggleOn !== undefined && !b.usage.asModifier}
    <div class="opts">
      <div class="seg" role="radiogroup" aria-label="{b.meta.label}: hold or toggle">
        <button
          type="button"
          role="radio"
          aria-checked={!st.toggleOn}
          class:on={!st.toggleOn}
          title="Active only while the button is held"
          onclick={() => st.toggleOn && app.setToggle(action, false)}>Hold</button
        >
        <button
          type="button"
          role="radio"
          aria-checked={st.toggleOn}
          class:on={st.toggleOn}
          title="Press once to switch on, again to switch off"
          onclick={() => !st.toggleOn && app.setToggle(action, true)}>Toggle</button
        >
      </div>
    </div>
  {/if}

  {#if clashes.length}
    <p class="clash"><Icon name="warn" size={13} /> Clashes with {clashes.join(', ')}</p>
  {/if}
</li>

<style>
  .bi {
    list-style: none;
    padding: 7px 8px 7px 10px;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--panel);
    display: flex;
    flex-direction: column;
    gap: 5px;
  }
  .bi.out {
    background: transparent;
    border-style: dashed;
  }
  .top {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }
  .dot {
    flex: none;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: currentColor;
  }
  .what {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
  }
  .label {
    font-size: var(--fs-sm);
    font-weight: 600;
    line-height: 19px;
  }
  .out .label {
    color: var(--fg-muted);
  }
  .sec {
    font-size: var(--fs-xs);
    line-height: 17px;
  }
  .slot {
    flex: none;
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--fg-faint);
    border: 1px solid var(--line);
    border-radius: 4px;
    padding: 0 5px;
    line-height: 18px;
  }
  .rm {
    flex: none;
    color: var(--fg-faint);
  }
  .rm:hover {
    color: var(--danger) !important;
  }
  .note {
    font-size: var(--fs-xs);
    padding-left: 16px;
  }
  .opts {
    display: flex;
    align-items: center;
    gap: 14px;
    padding-left: 16px;
    flex-wrap: wrap;
  }
  .switch {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    font-size: var(--fs-xs);
    cursor: pointer;
    position: relative;
  }
  .switch input {
    position: absolute;
    opacity: 0;
    width: 28px;
    height: 16px;
    margin: 0;
    cursor: pointer;
  }
  .track {
    width: 28px;
    height: 16px;
    border-radius: 999px;
    background: var(--bg-sunken);
    border: 1px solid var(--line-strong);
    position: relative;
    transition: background 0.12s;
  }
  .track::after {
    content: '';
    position: absolute;
    top: 2px;
    left: 2px;
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: var(--fg-muted);
    transition: transform 0.12s;
  }
  .switch input:checked + .track {
    background: var(--panel-hover);
    border-color: var(--fg-muted);
  }
  .switch input:checked + .track::after {
    transform: translateX(12px);
    background: var(--fg);
  }
  .switch input:focus-visible + .track {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .dz {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    font-size: var(--fs-xs);
    flex: 1;
    min-width: 150px;
  }
  .dz input {
    flex: 1;
    min-width: 60px;
    accent-color: var(--fg-muted);
  }
  .val {
    font-family: var(--font-mono);
    width: 32px;
    text-align: right;
    color: var(--fg-muted);
  }
  .seg {
    display: flex;
    padding: 2px;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: var(--bg-sunken);
  }
  .seg button {
    height: 20px;
    padding: 0 9px;
    border: 0;
    border-radius: 4px;
    background: transparent;
    color: var(--fg-muted);
    font-size: var(--fs-xs);
    font-weight: 600;
    cursor: pointer;
  }
  .seg button.on {
    background: var(--panel-hover);
    color: var(--fg);
  }
  .clash {
    display: flex;
    align-items: center;
    gap: 5px;
    padding-left: 16px;
    font-size: var(--fs-xs);
    color: var(--warn);
  }
  @media (prefers-reduced-motion: reduce) {
    .track,
    .track::after {
      transition: none;
    }
  }
</style>
