<script lang="ts">
  // Inspector with nothing selected: what to do, how many controls are free, clashes, suggestions.
  // How full each device is shows in the control list's headers, and which controls are free is
  // the list's Free filter, so this only says how many and links there.
  import { app } from '../app/store.svelte'
  import { actionMeta, contextDef, groupTitle } from '../catalog'
  import ConflictsPanel from './ConflictsPanel.svelte'
  import { worthBinding } from './shell-util/suggest'
  import { showSidePanel, startFromLayout } from './shell-util/interact'
  import { FRONTIER_PAD_ID } from '../layouts'
  import { mobile } from '../app/mobile.svelte'
  import { steamPadReaderAvailable, webSteamPadAvailable } from '../input/steampad'

  function startFromAction() {
    showSidePanel()
    app.sideTab = 'actions'
  }

  /**
   * The game controller in view with nothing bound to it: start from the game's own pad preset,
   * shown first so the default mapping is one click away (previewed, nothing changes until used).
   */
  const padDefault = $derived(
    app.rig.isPad && app.layouts.some((l) => l.id === FRONTIER_PAD_ID) && ![...app.usage.keys()].some((k) => k.startsWith('GamePad:')),
  )
  function startFromPadDefault() {
    startFromLayout()
    app.previewLayout(FRONTIER_PAD_ID, 'all')
  }

  /**
   * Live input's state is shown by its switch in the top bar; here it only changes the advice:
   * with live input on (or the keyboard captured) and "Select what I press" on, pressing a control
   * on the hardware selects it.
   */
  const pressOn = $derived(
    !app.input.follow
      ? ''
      : app.rig.isKbm
        ? app.input.kbmOn
          ? app.input.kbm === 'full'
            ? 'keyboard or mouse'
            : 'keyboard'
          : ''
        : app.rig.isPad
          ? app.input.padLive
            ? 'controller'
            : ''
          : app.input.live
            ? 'stick or throttle'
            : '',
  )
  /** The stick and throttle in view with live input off: say that pressing could select. */
  const offerLive = $derived(app.rig.id === 'hotas' && (app.input.phase === 'off' || app.input.phase === 'needs-permission'))
  /** The game controller in view and being looked for, but not pressed yet (browsers show a pad from its first press). */
  const padWaiting = $derived(app.rig.isPad && app.input.padOn && !app.input.padPresent)
  /**
   * The Steam Controller in view on the website: outside Steam the browser shows it as no game
   * controller, so the page reads it through WebHID, which the browser lets it do once the player
   * has picked it in its chooser (from a click).
   */
  const offerSteam = $derived(padWaiting && app.rig.id === 'steam' && webSteamPadAvailable())
  /** The Steam Controller in view in a browser that cannot read it at all (Firefox, Safari: no WebHID). */
  const steamUnreadable = $derived(padWaiting && app.rig.id === 'steam' && !steamPadReaderAvailable())
  /** The Xbox controller in view on the website: a Steam Controller can be connected from here too. */
  const steamAlso = $derived(padWaiting && app.rig.id !== 'steam' && webSteamPadAvailable() && app.input.steamWeb.open === 0)

  const ctxName = $derived(app.context === 'all' ? 'all situations' : (contextDef(app.context)?.label ?? app.context))

  /** Controls of the devices in view with nothing bound in the situation shown. */
  const freeCount = $derived.by(() => {
    const bound = new Set(app.labels.filter((l) => l.lines.length).map((l) => `${l.deviceId}:${l.controlId}`))
    return app.devices.reduce((n, d) => n + d.controls.filter((c) => !bound.has(`${d.id}:${c.id}`)).length, 0)
  })

  function showFree() {
    showSidePanel()
    app.controlFilter = 'free'
    app.sideTab = 'controls'
  }

  const suggestions = $derived(worthBinding(app.doc, 8))
</script>

<div class="ov">
  {#if padDefault}
    <section class="paddefault">
      <h2>Start from the game's default</h2>
      <p class="muted">
        Nothing is bound to your controller yet. Elite ships its own gamepad layout: see it on the model first, then keep it
        or change it.
      </p>
      <button class="btn primary" onclick={startFromPadDefault}>Show the game's gamepad layout</button>
    </section>
  {/if}

  <section class="intro">
    <h2>Pick a control</h2>
    {#if mobile.on}
      <!-- A phone: tapping is the only way to choose (it reads no hardware, and has no right button). -->
      <p class="muted">
        Tap a control on the model, or pick it from Controls, to see and change what it does in <strong>{ctxName}</strong>. Or
        start from <button class="link" onclick={startFromAction}>an action</button> or
        <button class="link" onclick={startFromLayout}>a whole layout</button>.
      </p>
    {:else}
    <p class="muted">
      Click a control on the model{#if pressOn}, press it on your {pressOn}{/if} or pick it from the list to see and change what it
      does in <strong>{ctxName}</strong>. Or start from <button class="link" onclick={startFromAction}>an action</button> or
      <button class="link" onclick={startFromLayout}>a whole layout</button>.
    </p>
    <p class="muted">
      Right-click a control to try it: hold the button down, and drag to work a hat, stick or lever, or up and down to turn a
      knob.
    </p>
    {#if offerLive}
      <p class="livehint muted">
        Or <button class="link" onclick={() => void app.input.start()}>turn on Live input</button> and press the control on your hardware.
      </p>
    {:else if offerSteam}
      <p class="livehint muted">
        {#if app.input.steamWeb.open === 0}
          <button class="link" onclick={() => void app.input.connectSteamPad()}>Connect the Steam Controller</button>: pick it in
          the browser's list (once). Outside Steam the browser does not see it as a game controller, so pressing its buttons
          alone does nothing here.
        {:else if !app.input.steamWeb.reporting}
          The Steam Controller's receiver is connected to this page, but no controller is reporting: switch it on.
          <button class="link" onclick={() => void app.input.connectSteamPad()}>Pick it again</button>
        {:else}
          The Steam Controller is connected: press any of its buttons.
        {/if}
      </p>
    {:else if steamUnreadable}
      <p class="livehint muted">
        This browser cannot read the Steam Controller. Outside Steam it is no game controller to a browser; only Chrome and Edge
        can read it directly. Open this page in Chrome or Edge, or use the desktop app.
      </p>
    {:else if padWaiting}
      <p class="livehint muted">
        Press any button on your controller to connect it: the page sees a controller from its first press.
        {#if steamAlso}
          A Steam Controller is not seen that way:
          <button class="link" onclick={() => void app.input.connectSteamPad()}>connect it here</button>.
        {/if}
      </p>
    {/if}
    {/if}
    <p class="free muted">
      {#if freeCount}
        {freeCount} control{freeCount === 1 ? ' is' : 's are'} free in {ctxName}.
        <button class="link" onclick={showFree}>Show {freeCount === 1 ? 'it' : 'them'}</button>
      {:else}
        Every control has a binding in {ctxName}.
      {/if}
    </p>
  </section>

  <ConflictsPanel />

  <!-- Suggestions, folded to one line: they are an offer, not a status. -->
  {#if suggestions.length}
    <details class="fold worth">
      <summary>
        <span class="fold-title">Worth binding</span>
        <span class="fold-note">{suggestions.length} combat essential{suggestions.length === 1 ? '' : 's'} with no binding yet</span>
      </summary>
      <ul class="sugg">
        {#each suggestions as name (name)}
          {@const m = actionMeta(name)}
          <li>
            <span class="dot tone-{m.tone}" aria-hidden="true"></span>
            <span class="txt">
              <span class="lbl">{m.label}</span>
              <span class="faint small">{groupTitle(name)}</span>
            </span>
            <button class="btn small" title="Then click the control you want it on" onclick={() => app.startAssign(name)}>Assign…</button>
          </li>
        {/each}
      </ul>
    </details>
  {/if}
</div>

<style>
  .ov {
    display: flex;
    flex-direction: column;
    gap: 14px;
    padding: 14px;
  }
  /* Room for the details panel's fold button, at its top right. */
  .ov > section:first-child :global(h2) {
    padding-right: 30px;
  }
  .intro {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .paddefault {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 8px;
    padding: 12px 14px;
    border: 1px solid color-mix(in srgb, var(--accent) 45%, transparent);
    border-radius: var(--radius);
    background: var(--accent-soft);
  }
  .paddefault p {
    margin: 0;
    font-size: var(--fs-sm);
  }
  .livehint {
    margin-top: 6px;
    font-size: var(--fs-sm);
    color: var(--live);
  }
  .livehint.muted {
    color: var(--fg-muted);
  }
  .intro p {
    font-size: var(--fs-sm);
  }
  .intro strong {
    color: var(--fg);
    font-weight: 600;
  }
  .link {
    border: 0;
    padding: 0;
    background: none;
    color: var(--fg);
    text-decoration: underline;
    text-underline-offset: 2px;
    text-decoration-color: var(--fg-faint);
    cursor: pointer;
    font-size: inherit;
  }
  .free {
    margin-top: 6px;
  }
  .small {
    font-size: var(--fs-xs);
  }
  /* The folded card itself is the shared .fold (style.css), as Conflicts uses. */
  .worth[open] .sugg {
    margin-top: 8px;
  }
  .sugg {
    list-style: none;
    margin: 4px 0 0;
    padding: 0;
    display: flex;
    flex-direction: column;
  }
  .sugg li {
    display: flex;
    align-items: center;
    gap: 9px;
    padding: 5px 0;
    border-top: 1px solid var(--line);
  }
  .sugg li:first-child {
    border-top: 0;
  }
  .dot {
    flex: none;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: currentColor;
  }
  .txt {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
  }
  .lbl {
    font-size: var(--fs-sm);
    font-weight: 600;
  }
</style>
