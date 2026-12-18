<script lang="ts">
  // "Fill in the rest": shown at the top of the left panel right after an action has been put on
  // one input of a control that has more (a hat direction, one way of a rocker, one axis of a
  // stick). Lists what usually goes on the control's other inputs; one click adds the ticked ones.
  import { app } from '../app/store.svelte'
  import type { RelatedItem, RelatedOffer } from '../app/related'
  import { ICON } from './panels-util/icons'

  const offer = $derived(app.relatedOffer)
  /** The user's ticks, kept only for the offer they were made on. */
  let ticks = $state.raw<{ offer: RelatedOffer; on: Record<string, boolean> } | null>(null)

  // Unticked to start with where the input already does something else in the same situation.
  const isOn = (it: RelatedItem) => (ticks && ticks.offer === offer ? ticks.on[it.action] : undefined) ?? it.clashes.length === 0
  const chosen = $derived(offer ? offer.items.filter(isOn) : [])

  function tick(it: RelatedItem, on: boolean) {
    if (!offer) return
    ticks = { offer, on: { ...(ticks?.offer === offer ? ticks.on : {}), [it.action]: on } }
  }

  function point(on: boolean) {
    app.hovered = on && offer ? { deviceId: offer.deviceId, controlId: offer.controlId } : null
  }

  function fill() {
    point(false)
    app.fillRelated(chosen)
  }

  function dismiss() {
    point(false)
    app.dismissRelated()
  }
</script>

{#if offer}
  <section
    class="offer"
    aria-label="Fill in the rest of {offer.controlName}"
    onmouseenter={() => point(true)}
    onmouseleave={() => point(false)}
  >
    <div class="head">
      <h3>Fill in the rest of {offer.controlName}?</h3>
      <button class="x" aria-label="No thanks" title="No thanks (Esc)" onclick={dismiss}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d={ICON.close} /></svg>
      </button>
    </div>
    <p class="why faint">
      <strong>{offer.from.label}</strong> is now on {offer.from.inputLabel}. {offer.items.length === 1 ? 'This goes' : 'These go'} with it:
    </p>
    <ul>
      {#each offer.items as it (it.action)}
        <li>
          <label class:off={!isOn(it)}>
            <input type="checkbox" checked={isOn(it)} onchange={(e) => tick(it, e.currentTarget.checked)} />
            <span class="in">
              {#if it.glyph}<span class="g" aria-hidden="true">{it.glyph}</span>{/if}
              {it.inputLabel}
            </span>
            <span class="act">{it.label}</span>
          </label>
          {#if it.movesFrom}
            <div class="note faint">moves it here from {it.movesFrom}</div>
          {/if}
          {#if it.clashes.length}
            <div class="clash" title="Both would be live at the same time">
              {it.inputLabel} already has {it.clashes.join(', ')}
            </div>
          {/if}
        </li>
      {/each}
    </ul>
    <div class="go">
      <button class="btn primary small" disabled={chosen.length === 0} onclick={fill}>
        {chosen.length === offer.items.length ? (chosen.length === 1 ? 'Add it' : `Add all ${chosen.length}`) : `Add ${chosen.length}`}
      </button>
      <button class="btn small ghost" onclick={dismiss}>No thanks</button>
    </div>
  </section>
{/if}

<style>
  .offer {
    flex: none;
    margin: 8px 10px 0;
    padding: 9px 10px 10px;
    border: 1px solid var(--accent);
    border-radius: var(--radius-lg);
    background: var(--accent-soft);
    display: flex;
    flex-direction: column;
    gap: 6px;
    animation: drop 0.18s ease-out;
  }
  .head {
    display: flex;
    align-items: flex-start;
    gap: 8px;
  }
  h3 {
    flex: 1;
    min-width: 0;
    margin: 0;
    font-size: var(--fs-sm);
    font-weight: 700;
  }
  .x {
    flex: none;
    width: 20px;
    height: 20px;
    display: grid;
    place-items: center;
    border: 0;
    border-radius: 4px;
    background: transparent;
    color: var(--fg-muted);
    cursor: pointer;
  }
  .x:hover {
    color: var(--fg);
    background: var(--panel-hover);
  }
  .x svg {
    width: 12px;
    height: 12px;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
  }
  .why {
    margin: 0;
    font-size: var(--fs-xs);
  }
  .why strong {
    color: var(--fg);
    font-weight: 600;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  label {
    display: grid;
    grid-template-columns: auto minmax(64px, auto) 1fr;
    align-items: center;
    gap: 8px;
    padding: 3px 4px;
    border-radius: 4px;
    font-size: var(--fs-sm);
    cursor: pointer;
  }
  label:hover {
    background: var(--panel-hover);
  }
  label.off .act,
  label.off .in {
    color: var(--fg-faint);
  }
  input {
    margin: 0;
    accent-color: var(--accent);
  }
  .in {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-size: var(--fs-xs);
    font-weight: 600;
    color: var(--fg-muted);
    white-space: nowrap;
  }
  .g {
    width: 12px;
    text-align: center;
    color: var(--accent);
  }
  .act {
    min-width: 0;
    font-weight: 600;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .clash,
  .note {
    margin: -1px 0 2px 25px;
    font-size: var(--fs-xs);
  }
  .clash {
    color: var(--warn);
  }
  .go {
    display: flex;
    gap: 6px;
    margin-top: 2px;
  }
  @keyframes drop {
    from {
      opacity: 0;
      transform: translateY(-6px);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .offer {
      animation: none;
    }
  }
</style>
