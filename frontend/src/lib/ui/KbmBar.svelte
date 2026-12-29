<script lang="ts">
  // Over the bottom of the 3D view, while the keyboard and mouse are captured: how to give them
  // back. Also the rig's housekeeping (following the hardware, a change of rig, assign by pressing,
  // the development switches). The choice of rig is on the view's toolbar (RigMenu); capturing
  // starts from the live input switch in the top bar, the one switch for live input on either rig.
  // The capture reads the page's own key and pointer events (input/kbm.ts), so it is the same on
  // the website and in the desktop app, and Esc always gives the keyboard and mouse back.
  import { mobile } from '../app/mobile.svelte'
  import { onMount, untrack } from 'svelte'
  import { app } from '../app/store.svelte'
  import { devParams, diag } from '../input/desktop'
  import { isSupportedDevice } from '../devices'
  import { vkbOmniThrottleLeft, vkbOmniThrottleRight } from '../devices/vkb-gladiator-evo'
  import { startKbmDemo } from './shell-util/kbm'

  const input = app.input
  const rig = app.rig

  // Follow the hardware: with no controller plugged in the keyboard and mouse come into view.
  $effect(() => {
    void input.ready
    void input.busy
    void rig.controllerConnected
    rig.noteHardware()
  })

  // The automatic hand looks at which stick the open bindings file uses.
  $effect(() => {
    const ids = new Set<string>()
    for (const id of app.usage.keys()) ids.add(id.slice(0, id.indexOf(':')))
    untrack(() => rig.noteFile(ids))
  })

  // A change of rig, or of a device in it (another stick or throttle plugged in): what was selected
  // or framed belongs to devices that are no longer in view.
  const inView = () => `${rig.id}:${rig.devices.map((d) => d.id).join()}`
  let shown = inView()
  $effect(() => {
    const id = rig.id
    const now = inView()
    if (now === shown) return
    shown = now
    untrack(() => {
      if (app.selection && !rig.has(app.selection.deviceId)) {
        app.picking = null
        app.select(null)
      }
      app.hovered = null
      if (app.focus !== 'all') app.focus = 'all'
      diag(`devices in view: ${now}`)
      if (id !== 'kbm' && input.kbm !== 'off') input.stopKbm()
    })
  })

  // "Pick a control" with the keyboard in view: the next key pressed is the one. Only the keyboard
  // is taken; the pointer stays free to click a key or a mouse button on the model instead.
  $effect(() => {
    // Not on a phone: it has no keyboard to read.
    const want = !!app.assigning && rig.isKbm && !mobile.on
    const state = input.kbm
    untrack(() => {
      if (want && state === 'off') void input.startKbm({ assign: true })
      else if (!want && state === 'assign') input.stopKbm()
    })
  })

  onMount(() => {
    // Development switches (also EDHOTAS_DEV_PARAMS in the desktop app): `rig=kbm|hotas|pad|steam` puts that
    // rig in view for the session, `simkbm=1|hold` plays the scripted keyboard and mouse.
    void devParams().then((p) => {
      const want = p.get('rig')
      if (want === 'kbm' || want === 'hotas' || want === 'pad' || want === 'steam') rig.show(want)
      // `ship=mandalay|sidewinder` flies that ship for the session (not saved).
      const ship = p.get('ship')
      if (ship === 'mandalay' || ship === 'sidewinder') app.shipKind = ship
      const hand = p.get('hand')
      if (hand === 'left' || hand === 'right' || hand === 'auto') rig.showHand(hand)
      // `omni=left|right` shows the rig as if that Omni Throttle were plugged in.
      const omni = p.get('omni')
      if (omni === 'left' || omni === 'right') rig.showDevice(omni === 'left' ? vkbOmniThrottleLeft.id : vkbOmniThrottleRight.id)
      // `device=231D0138` does the same for any stick or throttle, by its id.
      const device = p.get('device')?.toUpperCase()
      if (device && isSupportedDevice(device)) rig.showDevice(device)
      const sim = p.get('simkbm')
      if (sim && sim !== '0') void startKbmDemo(sim === 'hold')
    })
    return input.onKbmEnd((why, was) => {
      // Esc while waiting for a key is Esc for the assignment.
      if (was === 'assign' && why === 'escape') app.cancelAssign()
    })
  })
</script>

{#if rig.isKbm && input.kbmOn}
  <div class="kb">
    <div class="cap on" role="status" aria-live="polite">
      <span class="lamp" aria-hidden="true"></span>
      <span class="txt">
        <strong>{input.kbm === 'full' ? 'Keyboard and mouse captured' : 'Keyboard captured'}</strong>
        <span class="sub">Press <span class="kbd">Esc</span> to release</span>
      </span>
    </div>
  </div>
{/if}

<style>
  /* Centred along the bottom of the view (the top belongs to the view's own toolbar). */
  .kb {
    position: absolute;
    left: 10px;
    right: 10px;
    bottom: 12px;
    display: flex;
    justify-content: center;
    pointer-events: none;
    z-index: 11;
  }
  .cap {
    display: flex;
    align-items: center;
    gap: 11px;
    min-width: 0;
    max-width: 440px;
    padding: 9px 16px 9px 13px;
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    background: #161d28f2;
    box-shadow: var(--shadow);
    color: var(--fg);
    text-align: left;
    pointer-events: auto;
  }
  .cap.on {
    border-color: var(--live);
    box-shadow:
      0 0 0 4px var(--live-soft),
      var(--shadow);
    pointer-events: none;
  }
  .lamp {
    flex: none;
    width: 9px;
    height: 9px;
    border-radius: 50%;
    border: 1.5px solid var(--live);
  }
  .cap.on .lamp {
    background: var(--live);
    box-shadow: 0 0 0 3px var(--live-soft);
  }
  .txt {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
  .txt strong {
    font-size: var(--fs-md);
    font-weight: 600;
  }
  .sub {
    color: var(--fg-muted);
    font-size: var(--fs-xs);
  }
</style>
