<script lang="ts">
  // Slim live position bar for an analogue input (-1..1, centre mark), with the bound axis
  // action's deadzone shaded. Handy when tuning deadzones and inversion.
  interface Props {
    value: number
    /** Deadzone 0..1 of the bound axis action, if any. */
    deadzone?: number | null
    /** The bound action is inverted in game. */
    inverted?: boolean
    /** Being moved right now (brighter). */
    active?: boolean
    label: string
  }
  let { value, deadzone = null, inverted = false, active = false, label }: Props = $props()

  const v = $derived(Math.max(-1, Math.min(1, value)))
  // Fill from the centre to the value, as percentages of the track.
  const left = $derived(50 + Math.min(0, v) * 50)
  const width = $derived(Math.abs(v) * 50)
  const dz = $derived(deadzone && deadzone > 0 ? Math.min(1, deadzone) * 50 : 0)
  const inDead = $derived(dz > 0 && Math.abs(v) * 50 <= dz)
  const fmt = (n: number) => `${n >= 0 ? '+' : '−'}${Math.abs(n).toFixed(2)}`
</script>

<div class="lab" class:active title="{label}: live position{deadzone ? `, deadzone ${Math.round(deadzone * 100)} %` : ''}">
  <div class="track" aria-hidden="true">
    {#if dz}<span class="dz" style:left="{50 - dz}%" style:width="{2 * dz}%"></span>{/if}
    <span class="fill" class:dead={inDead} style:left="{left}%" style:width="{width}%"></span>
    <span class="mid"></span>
    <span class="knob" style:left="{50 + v * 50}%"></span>
  </div>
  <span class="num">{fmt(v)}</span>
  {#if inverted}<span class="inv" title="The bound action is inverted, so the game sees {fmt(-v)}">game {fmt(-v)}</span>{/if}
  {#if inDead}<span class="inv">in deadzone</span>{/if}
</div>

<style>
  .lab {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    font-size: var(--fs-xs);
  }
  .track {
    position: relative;
    flex: 1;
    min-width: 80px;
    height: 6px;
    border-radius: 3px;
    background: var(--bg-sunken);
    box-shadow: inset 0 0 0 1px var(--line);
  }
  .dz {
    position: absolute;
    top: 0;
    bottom: 0;
    background: repeating-linear-gradient(135deg, var(--line-strong) 0 2px, transparent 2px 4px);
    opacity: 0.8;
  }
  .fill {
    position: absolute;
    top: 1px;
    bottom: 1px;
    border-radius: 2px;
    background: color-mix(in srgb, var(--live) 55%, transparent);
  }
  .active .fill {
    background: var(--live);
  }
  .fill.dead {
    background: var(--fg-faint);
  }
  .mid {
    position: absolute;
    left: 50%;
    top: -2px;
    bottom: -2px;
    width: 1px;
    background: var(--fg-faint);
  }
  .knob {
    position: absolute;
    top: -2px;
    width: 2px;
    height: 10px;
    margin-left: -1px;
    border-radius: 1px;
    background: var(--fg);
  }
  .num {
    flex: none;
    width: 42px;
    font-family: var(--font-mono);
    text-align: right;
    color: var(--fg-muted);
  }
  .active .num {
    color: var(--live);
  }
  .inv {
    flex: none;
    font-family: var(--font-mono);
    color: var(--fg-faint);
    white-space: nowrap;
  }
</style>
