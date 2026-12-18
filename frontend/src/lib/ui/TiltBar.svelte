<script lang="ts">
  // Over the bottom of the 3D view, while the Steam Controller is in view and reporting its tilt
  // with the ship shown: tilting it can steer the ship as one of its sticks, and twisting it as the
  // other stick's sideways axis (ship/tilt-steer.ts), which is what Steam's gyro does for the game
  // when set to a stick. Off unless chosen.
  import { onMount, untrack } from 'svelte'
  import { app } from '../app/store.svelte'
  import { devParams } from '../input/desktop'
  import { GAMEPAD_DEVICE } from '../devices/xbox360'
  import { padAngles, tiltPush, type TiltStick } from '../ship/tilt-steer'

  let { shipOn }: { shipOn: boolean } = $props()

  const tilt = $derived(app.input.live ? app.input.poses[GAMEPAD_DEVICE]?.tilt : undefined)
  const shown = $derived(shipOn && app.rig.id === 'steam' && !!tilt)
  const on = $derived(app.tiltStick !== 'off')
  const angles = $derived(app.input.live ? padAngles(app.input.poses[GAMEPAD_DEVICE]) : null)
  const push = $derived(on && angles && app.tiltLevel ? tiltPush(angles, app.tiltLevel) : { x: 0, y: 0, twist: 0 })

  // Turned on (or the controller came back): how it is held at its first reading is level.
  $effect(() => {
    if (on && tilt && !app.tiltLevel) untrack(() => app.levelTilt())
  })

  const CHOICES: { id: TiltStick; label: string; title: string }[] = [
    { id: 'off', label: 'Off', title: 'Tilting the controller does not steer' },
    { id: 'left', label: 'Left stick', title: 'Tilting the controller works the left stick' },
    { id: 'right', label: 'Right stick', title: 'Tilting the controller works the right stick' },
  ]
  // Development switch (also EDHOTAS_DEV_PARAMS): `tiltsteer=left|right` for the session, not saved.
  onMount(() => {
    void devParams().then((p) => {
      const want = p.get('tiltsteer')
      if (want === 'left' || want === 'right') app.tiltStick = want
    })
  })

  const stickName = $derived(app.tiltStick === 'right' ? 'right' : 'left')
  const otherName = $derived(app.tiltStick === 'right' ? 'left' : 'right')
</script>

{#if shown}
  <div class="tb">
    <div class="bar" role="group" aria-label="Tilt steering">
      <span class="lbl">Tilt steers</span>
      <div class="seg" role="radiogroup" aria-label="Tilt steers">
        {#each CHOICES as c (c.id)}
          <button type="button" role="radio" aria-checked={app.tiltStick === c.id} class:on={app.tiltStick === c.id} title={c.title} onclick={() => app.setTiltStick(c.id)}
            >{c.label}</button
          >
        {/each}
      </div>
      {#if on}
        <span class="pad" title="How far the tilt pushes the {stickName} stick" aria-hidden="true">
          <span class="dot" style:left="{50 + push.x * 42}%" style:top="{50 - push.y * 42}%"></span>
        </span>
        <span class="twist" title="How far the twist pushes the {otherName} stick sideways" aria-hidden="true">
          <span class="dot" style:left="{50 + push.twist * 44}%" style:top="50%"></span>
        </span>
        <button type="button" class="level" title="Take how you hold the controller now as level" onclick={() => app.levelTilt()}>Level</button>
      {/if}
    </div>
    {#if on}
      <p class="sub">
        Tip forward to push the {stickName} stick up, roll to push it sideways, and twist (turn it flat, like a wheel) to push the
        {otherName} stick sideways; the ship does what those are bound to. For the game, set the gyro in Steam's controller layout for
        Elite to the {stickName} stick (joystick deflection): Steam sends the gyro to one stick, so the game gets two of these three.
      </p>
    {/if}
  </div>
{/if}

<style>
  /* Centred along the bottom of the view, like the keyboard capture bar (never shown together). */
  .tb {
    position: absolute;
    left: 10px;
    right: 10px;
    bottom: 12px;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    pointer-events: none;
    z-index: 11;
  }
  .bar {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 6px 8px 6px 12px;
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    background: #161d28f2;
    box-shadow: var(--shadow);
    pointer-events: auto;
  }
  .lbl {
    color: var(--fg-muted);
    font-size: var(--fs-xs);
    font-weight: 600;
    white-space: nowrap;
  }
  .seg {
    display: flex;
    padding: 2px;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: var(--bg-sunken);
  }
  .seg button {
    height: 22px;
    padding: 0 9px;
    border: 0;
    border-radius: 4px;
    background: transparent;
    color: var(--fg-muted);
    font-size: var(--fs-xs);
    font-weight: 600;
    white-space: nowrap;
    cursor: pointer;
  }
  .seg button.on {
    background: var(--panel-hover);
    color: var(--fg);
  }
  .pad {
    position: relative;
    flex: none;
    width: 26px;
    height: 26px;
    border: 1px solid var(--line);
    border-radius: 50%;
    background: var(--bg-sunken);
  }
  .twist {
    position: relative;
    flex: none;
    width: 34px;
    height: 10px;
    border: 1px solid var(--line);
    border-radius: 5px;
    background: var(--bg-sunken);
  }
  .dot {
    position: absolute;
    width: 7px;
    height: 7px;
    margin: -3.5px 0 0 -3.5px;
    border-radius: 50%;
    background: var(--live);
  }
  .level {
    height: 24px;
    padding: 0 10px;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: transparent;
    color: var(--fg);
    font-size: var(--fs-xs);
    font-weight: 600;
    cursor: pointer;
  }
  .level:hover {
    background: var(--panel-hover);
  }
  .sub {
    max-width: 560px;
    margin: 0;
    padding: 6px 12px;
    border-radius: var(--radius-lg);
    background: #161d28e0;
    color: var(--fg-muted);
    font-size: var(--fs-xs);
    line-height: 1.4;
    text-align: center;
  }
</style>
