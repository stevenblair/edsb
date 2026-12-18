<script lang="ts">
  // Shown over the viewport while "pick a control" mode is on.
  import { app } from '../app/store.svelte'
  import { actionMeta, groupTitle } from '../catalog'
  import Icon from './Icon.svelte'
  import { mobile } from '../app/mobile.svelte'

  const a = $derived(app.assigning)
  const meta = $derived(a ? actionMeta(a.action) : null)
</script>

{#if a && meta}
  <div class="banner" role="status" aria-live="polite">
    <span class="pulse" aria-hidden="true"><Icon name="target" size={18} /></span>
    <div class="txt">
      <span class="main"
        >{mobile.on ? 'Tap the control for' : app.input.live || app.input.kbm === 'assign' ? 'Click or press the control for' : 'Click the control for'}
        <strong class="tone-{meta.tone}">{meta.label}</strong></span
      >
      <span class="sub faint">
        {groupTitle(a.action)} ·
        {app.rig.isPad
          ? meta.kind === 'axis'
            ? app.input.padLive
              ? 'needs an axis: move a stick or pull a trigger well past half way'
              : 'needs an axis: a stick or a trigger'
            : app.input.padLive
              ? 'press a button, the D-pad or a stick, or push a stick past half way'
              : 'any button, D-pad direction or half of a stick'
          : app.rig.isKbm
          ? meta.kind === 'axis'
            ? 'needs an axis: click the mouse or its wheel on the model'
            : mobile.on
              ? 'a key or mouse button'
              : app.input.kbm === 'full'
                ? 'press a key or mouse button, or roll the wheel'
                : 'press a key, or click a key or mouse button on the model'
          : meta.kind === 'axis'
          ? app.input.live
            ? 'needs an axis: move a stick, twist, lever, slider or wheel well past half way'
            : 'needs an axis: stick, twist, lever, slider or wheel'
          : app.input.live
            ? 'press a button or hat, flip a switch, or push an axis past half way'
            : 'any button, hat direction or half of an axis'}
        {#if a.slot}· into the {a.slot} slot{/if}
      </span>
    </div>
    <button class="btn small" onclick={() => app.cancelAssign()} title="Stop picking (Esc)">Cancel{#if !mobile.on}&nbsp;<span class="kbd">Esc</span>{/if}</button>
  </div>
{/if}

<style>
  .banner {
    display: flex;
    align-items: center;
    gap: 12px;
    max-width: min(560px, calc(100% - 24px));
    padding: 9px 10px 9px 14px;
    border: 1px solid var(--accent);
    border-radius: var(--radius-lg);
    background: #161d28f2;
    box-shadow:
      0 0 0 4px var(--accent-soft),
      var(--shadow);
    pointer-events: auto;
    animation: drop 0.18s ease-out;
  }
  .pulse {
    display: inline-flex;
    color: var(--accent);
    animation: pulse 1.6s ease-in-out infinite;
  }
  .txt {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
  .main {
    font-size: var(--fs-md);
  }
  .sub {
    font-size: var(--fs-xs);
  }
  .kbd {
    margin-left: 2px;
  }
  @keyframes pulse {
    50% {
      opacity: 0.45;
    }
  }
  @keyframes drop {
    from {
      opacity: 0;
      transform: translateY(-6px);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .banner,
    .pulse {
      animation: none;
    }
  }
</style>
