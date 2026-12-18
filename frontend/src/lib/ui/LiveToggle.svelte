<script lang="ts">
  // Top-bar switch for live hardware input, showing its state at a glance: off, on (with each
  // device's connection), needs permission (browser chooser), or unavailable with the reason.
  import { app } from '../app/store.svelte'
  import { padApiAvailable } from '../input/pad'
  import { steamPadReaderAvailable, webSteamPadAvailable } from '../input/steampad'
  import { toggleKbmCapture } from './shell-util/kbm'

  const live = app.input
  /** The keyboard and mouse are the rig in view: the switch captures and releases them instead. */
  const kbm = $derived(app.rig.isKbm)
  /** The game controller is the rig in view: the switch starts and stops reading it. */
  const pad = $derived(app.rig.isPad)
  const phase = $derived(kbm ? (live.kbmOn ? 'on' : 'off') : pad ? (live.padOn ? 'on' : padApiAvailable() ? 'off' : 'unsupported') : live.phase)

  const devices = $derived(
    app.devices.map((d) => ({
      def: d,
      connected: kbm
        ? live.kbmOn && (d.role !== 'mouse' || live.kbm === 'full')
        : pad
          ? live.padPresent
          : live.connected.has(d.id) || (live.simulated && live.on),
      granted: kbm || pad || live.granted.has(d.id) || live.status.kind !== 'webhid',
    })),
  )
  const missing = $derived(devices.filter((d) => !d.connected))
  /**
   * The Steam Controller in view on the website, not picked in the browser's chooser yet: the page
   * cannot see it until then (outside Steam it is no game controller to the browser).
   */
  const steamToConnect = $derived(pad && app.rig.id === 'steam' && webSteamPadAvailable() && live.steamWeb.open === 0)
  /** The Steam Controller in view in a browser with no way to read it (no WebHID: Firefox, Safari). */
  const steamUnreadable = $derived(pad && app.rig.id === 'steam' && !steamPadReaderAvailable())

  function connectSteam(e: MouseEvent) {
    e.stopPropagation()
    void live.connectSteamPad()
  }

  const label = $derived(
    kbm
      ? phase === 'on'
        ? 'Live'
        : 'Use keyboard & mouse'
      : pad
        ? phase === 'on'
          ? 'Live'
          : phase === 'unsupported'
            ? 'Live input unavailable'
            : 'Live input'
      : phase === 'on'
        ? 'Live'
        : phase === 'starting'
          ? 'Connecting…'
          : phase === 'needs-permission'
            ? 'Connect devices…'
            : phase === 'unsupported'
              ? 'Live input unavailable'
              : 'Live input',
  )

  const title = $derived.by(() => {
    if (pad)
      return phase === 'on'
        ? live.padPresent
          ? 'Showing presses from your controller as you make them. Click to turn off.'
          : 'Looking for your controller: press any of its buttons (the page sees a controller from its first press). Click to turn off.'
        : phase === 'unsupported'
          ? 'This browser cannot read game controllers.'
          : 'Show presses from your controller live on the model and in the lists.'
    if (kbm)
      return phase === 'on'
        ? 'Your keyboard and mouse are being read: keys and buttons show on the models and fly the ship. Press Esc to release them.'
        : 'Show your key presses and mouse on the models and fly the ship with them. Esc gives the keyboard and mouse back.'
    switch (phase) {
      case 'on':
        return `Showing presses from your stick and throttle as you make them${live.simulated ? ' (simulated)' : ''}. Click to turn off.${
          missing.length ? ` ${missing.map((d) => d.def.short).join(' and ')} not connected.` : ''
        }${live.status.note ? `\n${live.status.note}` : ''}`
      case 'needs-permission':
        return 'Show your presses live. Your browser will ask once which devices this page may read: pick your stick and throttle.'
      case 'unsupported':
        return live.status.note || 'This environment cannot read your stick and throttle.'
      case 'starting':
        return 'Connecting to your stick and throttle…'
      default:
        return `Show presses from your stick and throttle live on the model and in the lists.${live.status.note ? `\n${live.status.note}` : ''}`
    }
  })

  function click() {
    if (kbm) {
      toggleKbmCapture()
      return
    }
    if (pad) {
      if (phase === 'unsupported') app.toast('info', 'This browser cannot read game controllers.')
      else if (live.padOn) live.stopPad()
      else live.startPad()
      return
    }
    if (phase === 'unsupported') {
      app.toast('info', live.status.note || 'Live input is not available here.')
      return
    }
    if (phase === 'starting') return
    const wasOn = live.on
    void live.toggle().then(() => {
      // Turning on did not work (browser: no device picked, or it could not be opened): say why,
      // otherwise the click appears to do nothing.
      if (!wasOn && !live.on && live.status.note) app.toast('info', live.status.note)
    })
  }

  /** WebHID: ask for a device that was not granted yet (needs this click). */
  function connectMore(e: MouseEvent) {
    e.stopPropagation()
    void live.start()
  }
</script>

<div class="lt" class:on={phase === 'on'} class:perm={phase === 'needs-permission'} class:na={phase === 'unsupported'}>
  <button
    type="button"
    class="sw"
    aria-pressed={phase === 'on'}
    aria-disabled={phase === 'unsupported' || phase === 'starting'}
    aria-label={phase === 'on' ? 'Live input on. Turn off' : label}
    {title}
    onclick={click}
  >
    <span class="lamp" aria-hidden="true"></span>
    <span class="lbl">{label}</span>
  </button>
  {#if phase === 'on'}
    <span class="devs" role="group" aria-label="Devices">
      {#each devices as d (d.def.id)}
        {#if d.connected}
          <span class="dev" title="{d.def.name}: connected"><span class="dot ok" aria-hidden="true"></span>{d.def.short}</span>
        {:else if !d.granted}
          <button type="button" class="dev add" title="Let this page read your {d.def.short.toLowerCase()} (the browser asks once)" onclick={connectMore}>
            <span class="dot" aria-hidden="true"></span>{d.def.short} <span class="plus">connect</span>
          </button>
        {:else if kbm}
          <span class="dev off" title="The browser kept hold of the {d.def.short.toLowerCase()}, so it is not being read."><span class="dot" aria-hidden="true"></span>{d.def.short}</span>
        {:else if steamToConnect}
          <button type="button" class="dev add" title="Let this page read your Steam Controller: pick it in the browser's list (once)" onclick={connectSteam}>
            <span class="dot" aria-hidden="true"></span>{d.def.short} <span class="plus">connect</span>
          </button>
        {:else if steamUnreadable}
          <span class="dev off" title="This browser cannot read a Steam Controller (outside Steam it is no game controller to a browser). Chrome and Edge can, and so can the desktop app."><span class="dot" aria-hidden="true"></span>{d.def.short}: needs Chrome or Edge</span>
        {:else if pad}
          <span class="dev off" title="Press any button on your controller: the page sees a controller from its first press."><span class="dot" aria-hidden="true"></span>{d.def.short}: press a button</span>
        {:else}
          <span class="dev off" title="{d.def.name}: not connected. Plug it in and it will be picked up."><span class="dot" aria-hidden="true"></span>{d.def.short}</span>
        {/if}
      {/each}
    </span>
  {/if}
</div>

<style>
  .lt {
    display: inline-flex;
    align-items: center;
    flex: none;
    height: 28px;
    border: 1px solid var(--line);
    border-radius: 999px;
    background: var(--bg-sunken);
    /* Not overflow: hidden: maximised, the top bar's buttons reach up past the pill to the screen
       edge (TopBar), so the switch rounds its own ends instead of the pill clipping it. */
  }
  .sw {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    height: 100%;
    padding: 0 11px 0 10px;
    border: 0;
    border-radius: 999px 0 0 999px;
    background: transparent;
    color: var(--fg-muted);
    font-size: var(--fs-xs);
    font-weight: 600;
    cursor: pointer;
    white-space: nowrap;
  }
  .sw:hover {
    color: var(--fg);
    background: var(--panel-hover);
  }
  .sw:only-child {
    border-radius: 999px;
  }
  .sw:focus-visible {
    outline-offset: -2px;
  }
  .lamp {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    border: 1.5px solid var(--fg-faint);
    background: transparent;
  }
  /* The app's orange, like other switched-on controls (the model keeps cyan for live presses). */
  .on {
    border-color: color-mix(in srgb, var(--accent) 50%, var(--line));
  }
  .on .sw {
    color: var(--accent);
  }
  .on .lamp {
    border-color: var(--accent);
    background: var(--accent);
    box-shadow: 0 0 0 3px var(--accent-soft);
  }
  .perm .sw {
    color: var(--fg);
  }
  .perm .lamp {
    border-color: var(--accent);
  }
  .na .sw {
    color: var(--fg-faint);
    cursor: help;
  }
  .na .lamp {
    border-style: dashed;
  }
  .devs {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    height: 100%;
    padding: 0 6px 0 4px;
    border-left: 1px solid var(--line);
  }
  .dev {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    height: 22px;
    padding: 0 6px;
    border: 0;
    border-radius: 999px;
    background: transparent;
    color: var(--fg-muted);
    font-size: var(--fs-xs);
    white-space: nowrap;
  }
  .dev.off {
    color: var(--fg-faint);
  }
  .dev.add {
    cursor: pointer;
  }
  .dev.add:hover {
    background: var(--panel-hover);
    color: var(--fg);
  }
  .plus {
    color: var(--accent);
  }
  .dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    border: 1px solid var(--fg-faint);
  }
  .dot.ok {
    border-color: var(--accent);
    background: var(--accent);
  }
</style>
