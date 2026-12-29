<script lang="ts">
  import { mobile } from '../../app/mobile.svelte'
  import { untrack } from 'svelte'
  import Modal from '../kit/Modal.svelte'
  import DeviceLights from './DeviceLights.svelte'
  import { app, type ButtonMapStatus } from '../../app/store.svelte'
  import { describeKey } from '../../core/keys'
  import { SHIP_KINDS } from '../../three/ship'
  import { devicesForHand } from '../../devices/rigs'
  import type { DeviceDef } from '../../devices/types'
  import { plural } from '../panels-util/format'
  import { ICON } from '../panels-util/icons'

  // Where the bindings come from and which file is open is the "Bindings files" dialog, from the
  // file name's menu in the top bar.

  type MapState = ButtonMapStatus['state']

  const open = $derived(app.dialog === 'settings')
  let mapStatus = $state<ButtonMapStatus[] | null>(null)
  /** Devices whose name list is open. */
  let previewing = $state<Record<string, boolean>>({})
  let writing = $state(false)

  async function loadMapStatus() {
    try {
      mapStatus = await app.buttonMapStatus()
    } catch {
      mapStatus = []
    }
  }

  $effect(() => {
    if (!open) return
    untrack(() => {
      mapStatus = null
      void loadMapStatus()
    })
  })

  const s = $derived(app.backendState)
  const kind = $derived(s?.kind ?? 'file')

  const STATE_TEXT: Record<MapState, string> = {
    missing: 'Not written yet',
    current: 'Up to date',
    different: 'Out of date',
  }
  const STATE_HINT: Record<MapState, string> = {
    missing: 'Elite shows this device’s inputs as numbers (“Joy 22”).',
    current: 'Elite already shows these names.',
    different: 'Elite has a names file for this device with other names (an older version, or from another tool). Writing replaces it.',
  }

  function close() {
    app.dialog = 'none'
  }

  async function writeMaps() {
    writing = true
    try {
      if (await app.writeButtonMaps()) await loadMapStatus()
    } finally {
      writing = false
    }
  }

  const ALL_TABS = [
    { id: 'devices', label: 'Devices' },
    { id: 'lights', label: 'Lights and vibration' },
    { id: 'view', label: '3D view' },
  ] as const
  // A phone cannot reach the devices' lights (no WebHID, and nothing plugged in).
  const TABS = $derived(mobile.on ? ALL_TABS.filter((t) => t.id !== 'lights') : ALL_TABS)
  $effect(() => {
    if (mobile.on && app.settingsTab === 'lights') app.settingsTab = 'devices'
  })

  // Arrow keys move between the tabs, as in the side panel.
  function onTabKey(e: KeyboardEvent) {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
    e.preventDefault()
    const i = TABS.findIndex((t) => t.id === app.settingsTab)
    const next = TABS[(i + (e.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length]
    app.settingsTab = next.id
    queueMicrotask(() => document.getElementById(`set-tab-${next.id}`)?.focus())
  }

  function inputCount(d: DeviceDef) {
    return d.controls.reduce((n, c) => n + c.inputs.length, 0)
  }
</script>

{#snippet ico(d: string)}
  <svg viewBox="0 0 24 24" class="ico" aria-hidden="true"><path {d} /></svg>
{/snippet}

{#snippet footer()}
  <button class="btn" onclick={close}>Close</button>
{/snippet}

<!-- A click outside closes it, as Help does; Modal ignores the click that dismisses a colour picker. -->
<Modal {open} title="Settings" width={760} onclose={close} {footer}>
  <div class="tabs" role="tablist" tabindex="-1" onkeydown={onTabKey}>
    {#each TABS as t (t.id)}
      <button
        type="button"
        role="tab"
        id="set-tab-{t.id}"
        aria-selected={app.settingsTab === t.id}
        aria-controls="set-panel-{t.id}"
        tabindex={app.settingsTab === t.id ? 0 : -1}
        class:on={app.settingsTab === t.id}
        onclick={() => (app.settingsTab = t.id)}>{t.label}</button
      >
    {/each}
  </div>

  {#if app.settingsTab === 'devices'}
    <div class="panel" id="set-panel-devices" role="tabpanel" aria-labelledby="set-tab-devices">
      <section aria-labelledby="set-hands">
        <h3 id="set-hands">In your hands</h3>
        <p class="muted p">Automatic goes by what is plugged in and what your bindings use. Pick a device to show it instead, plugged in or not.</p>
        {#each [['left', 'Left hand'], ['right', 'Right hand']] as const as [side, label] (side)}
          <div class="vrow">
            <label class="side" for="set-{side}-device">{label}</label>
            <select id="set-{side}-device" value={app.rig.picks[side] ?? ''} onchange={(e) => app.rig.setDevice(side, e.currentTarget.value || null)}>
              <option value="">Automatic ({app.rig.detected(side).name})</option>
              {#each [['Sticks', false], ['Throttles', true]] as const as [group, throttle] (group)}
                <optgroup label={group}>
                  {#each devicesForHand(side).filter((d) => (d.role === 'throttle' || d.place === 'throttle') === throttle) as d (d.id)}
                    <option value={d.id}>{d.name}{app.rig.plugged(d.id) ? ' (plugged in)' : ''}</option>
                  {/each}
                </optgroup>
              {/each}
            </select>
          </div>
        {/each}
      </section>

      <section aria-labelledby="set-devices">
        <h3 id="set-devices">In view</h3>
        <ul class="devs">
          {#each app.devices as d (d.id)}
            <li>
              <span>{d.name}</span>
              <span class="faint"><code>{d.id}</code> · {plural(d.controls.length, 'control')} · {plural(inputCount(d), 'input')}</span>
            </li>
          {/each}
        </ul>
        {#if app.unknownDevices.length}
          <p class="faint p">
            Also in this file, not shown in 3D:
            {#each app.unknownDevices as id, i (id)}<code>{id}</code>{i < app.unknownDevices.length - 1 ? ', ' : ''}{/each}
          </p>
        {/if}
      </section>

      <!-- Everything about the names files is here: status, preview and writing. -->
      <section aria-labelledby="set-names">
        <h3 id="set-names">Names in Elite</h3>
        {#if s?.can.buttonMaps}
          <p class="muted p">
            Elite’s Controls menu shows inputs as “Joy 22”. Writing a names file per device makes it show “Rapid-fire pull” and so on.
            {#if kind === 'file'}Put the downloaded files in a <code>DeviceButtonMaps</code> folder inside your Bindings folder.{/if}
          </p>
          <table class="namestat">
            <tbody>
              {#each mapStatus ?? [] as m (m.device.id)}
                <tr>
                  <th scope="row">{m.device.short}</th>
                  <td>
                    <span class="st st-{m.state}" title={STATE_HINT[m.state]}>{STATE_TEXT[m.state]}</span>
                    {#if m.state === 'different'}<span class="faint">· {plural(Object.keys(m.now).length, 'name')} would change</span>{/if}
                  </td>
                  <td class="end">
                    <button
                      type="button"
                      class="link"
                      aria-expanded={!!previewing[m.device.id]}
                      aria-controls="names-{m.device.id}"
                      onclick={() => (previewing[m.device.id] = !previewing[m.device.id])}>{previewing[m.device.id] ? 'Hide names' : 'Preview names'}</button
                    >
                  </td>
                </tr>
                {#if previewing[m.device.id]}
                  <tr>
                    <td colspan="3" class="preview">
                      <div class="names-wrap scroll">
                        <table class="names" id="names-{m.device.id}">
                          <thead>
                            <tr>
                              <th>Input</th>
                              <th>Name to write</th>
                              {#if m.state === 'different'}<th>In Elite now</th>{/if}
                            </tr>
                          </thead>
                          <tbody>
                            {#each m.names as [key, name] (key)}
                              {@const now = m.now[key]}
                              <tr class:changed={now !== undefined}>
                                <td class="faint">{describeKey({ device: m.device.id, key })}</td>
                                <td>{name}</td>
                                {#if m.state === 'different'}<td class="faint">{now === undefined ? '' : now || '(none)'}</td>{/if}
                              </tr>
                            {/each}
                          </tbody>
                        </table>
                      </div>
                    </td>
                  </tr>
                {/if}
              {:else}
                <tr><td class="faint">Checking…</td></tr>
              {/each}
            </tbody>
          </table>
          <div class="acts">
            <button class="btn" disabled={writing || !!app.busy || !mapStatus} onclick={writeMaps}>
              {#if kind === 'file'}{@render ico(ICON.download)} Download names files{:else}Write names to Elite{/if}
            </button>
          </div>
        {:else}
          <p class="faint p">Not available with this way of opening your bindings.</p>
        {/if}
      </section>
    </div>
  {:else if app.settingsTab === 'lights'}
    <div class="panel" id="set-panel-lights" role="tabpanel" aria-labelledby="set-tab-lights">
      <DeviceLights {open} />
    </div>
  {:else}
    <div class="panel" id="set-panel-view" role="tabpanel" aria-labelledby="set-tab-view">
      <section aria-label="3D view">
        <!-- One row per setting, each with its control on the right, as in Lights and vibration. -->
        <div class="vrow" role="radiogroup" aria-labelledby="set-hand">
          <span class="what">
            <span id="set-hand">Hand</span>
            <span class="faint optnote">Automatic follows the stick that is plugged in or used in your bindings. Which device is in each hand is under Devices.</span>
          </span>
          <span class="seg">
            {#each [['auto', 'Automatic'], ['right', 'Right'], ['left', 'Left']] as const as [id, label] (id)}
              <button type="button" role="radio" aria-checked={app.rig.hand === id} class:on={app.rig.hand === id} onclick={() => app.rig.setHand(id)}
                >{label}</button
              >
            {/each}
          </span>
        </div>
        <div class="vrow">
          <label class="what check">
            <input
              type="checkbox"
              checked={app.showShip}
              onchange={(e) => {
                app.showShip = e.currentTarget.checked
                app.savePrefs()
              }}
            />
            <span>
              Show a ship
              <span class="faint optnote">{mobile.on ? 'In the Ship situation.' : 'In the Ship situation, it flies with your controls while live input is on.'}</span>
            </span>
          </label>
          <span class="seg" role="radiogroup" aria-label="Ship">
            {#each SHIP_KINDS as k (k.id)}
              <button
                type="button"
                role="radio"
                aria-checked={app.shipKind === k.id}
                class:on={app.shipKind === k.id}
                disabled={!app.showShip}
                onclick={() => {
                  app.shipKind = k.id
                  app.savePrefs()
                }}>{k.name}</button
              >
            {/each}
          </span>
        </div>
        <!-- The levers move together on the model only when dragged (right button) or read live: neither on a phone. -->
        {#if !mobile.on}
        <div class="vrow">
          <label class="what check">
            <input
              type="checkbox"
              checked={app.leversLocked}
              onchange={(e) => {
                app.leversLocked = e.currentTarget.checked
                app.savePrefs()
              }}
            />
            <span>
              Throttle levers locked together
              <span class="faint optnote">Dragging one lever on the model moves both.</span>
            </span>
          </label>
        </div>
        {/if}
        <div class="vrow">
          <label class="what check">
            <input
              type="checkbox"
              checked={app.showFps}
              onchange={(e) => {
                app.showFps = e.currentTarget.checked
                app.savePrefs()
              }}
            />
            <span>Show FPS counter</span>
          </label>
        </div>
      </section>
    </div>
  {/if}
</Modal>

<style>
  .acts :global(.btn) {
    font-size: var(--fs-md);
  }
  /* The tabs stay at the top while a tab scrolls. */
  .tabs {
    position: sticky;
    top: -18px;
    z-index: 1;
    display: flex;
    gap: 4px;
    margin: -18px -20px 0;
    padding: 0 16px;
    border-bottom: 1px solid var(--line);
    background: var(--bg-raised);
    outline: none;
  }
  .tabs button {
    height: 38px;
    padding: 0 8px;
    border: 0;
    border-bottom: 2px solid transparent;
    background: transparent;
    color: var(--fg-muted);
    font-size: var(--fs-md);
    font-weight: 600;
    cursor: pointer;
  }
  .tabs button:hover {
    color: var(--fg);
  }
  .tabs button.on {
    color: var(--fg);
    border-bottom-color: var(--accent);
  }
  .tabs button:focus-visible {
    outline-offset: -3px;
  }
  /* About the height of the tallest tab, so the dialog keeps its size when switching. */
  .panel {
    display: flex;
    flex-direction: column;
    gap: 14px;
    min-height: 430px;
  }
  section {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding-bottom: 14px;
    border-bottom: 1px solid var(--line);
  }
  section:last-child {
    border-bottom: 0;
    padding-bottom: 0;
  }
  .p {
    font-size: var(--fs-md);
  }
  .ico {
    width: 15px;
    height: 15px;
    flex: none;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.8;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .acts {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  code {
    font-family: var(--font-mono);
    font-size: 0.92em;
  }
  .devs {
    list-style: none;
    margin: 0;
    padding: 0;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--bg-sunken);
  }
  .devs li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 6px 10px;
    padding: 8px 12px;
    border-top: 1px solid var(--line);
    font-size: var(--fs-md);
  }
  .namestat {
    width: 100%;
    border-collapse: collapse;
    font-size: var(--fs-md);
  }
  .namestat > tbody > tr > th,
  .namestat > tbody > tr > td {
    padding: 6px 12px 6px 0;
    border-bottom: 1px solid var(--line);
    text-align: left;
    vertical-align: baseline;
  }
  .namestat > tbody > tr > th {
    width: 1%;
    white-space: nowrap;
    font-weight: 600;
  }
  .namestat .end {
    text-align: right;
    padding-right: 0;
  }
  .namestat .preview {
    padding: 0 0 8px;
  }
  .link {
    margin-left: auto;
    padding: 0;
    border: 0;
    background: none;
    color: var(--accent);
    font: inherit;
    cursor: pointer;
  }
  .link:hover {
    text-decoration: underline;
  }
  .names-wrap {
    max-height: 240px;
    overflow: auto;
    margin-top: 4px;
  }
  .names th {
    position: sticky;
    top: 0;
    background: var(--bg-sunken);
  }
  .names {
    width: 100%;
    margin-top: 4px;
    border-collapse: collapse;
    font-size: var(--fs-sm);
  }
  .names th {
    text-align: left;
    font-weight: 600;
    color: var(--fg-muted);
    padding: 4px 8px 4px 0;
    border-bottom: 1px solid var(--line);
  }
  .names td {
    padding: 3px 8px 3px 0;
    border-bottom: 1px solid var(--line);
  }
  .names tr.changed td:nth-child(2) {
    color: var(--warn);
  }
  .devs li:first-child {
    border-top: 0;
  }
  .vrow {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px 14px;
    min-height: 46px;
    padding: 8px 12px;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--bg-sunken);
    font-size: var(--fs-md);
  }
  .what {
    flex: 1 1 240px;
    min-width: 0;
    display: flex;
    flex-direction: column;
  }
  .what.check {
    flex-direction: row;
    align-items: flex-start;
    gap: 8px;
    cursor: pointer;
  }
  .what.check input {
    margin-top: 3px;
    accent-color: var(--accent);
  }
  .optnote {
    display: block;
    font-size: var(--fs-sm);
  }
  .vrow + .vrow {
    margin-top: 8px;
  }
  .side {
    flex: 1 0 80px;
  }
  .vrow select {
    flex: 0 1 460px;
    min-width: 0;
    height: 30px;
    padding: 0 8px;
    border-radius: var(--radius);
    border: 1px solid var(--line-strong);
    background: var(--bg-raised);
    color: var(--fg);
    font: inherit;
    font-size: var(--fs-md);
  }
  .seg {
    flex: none;
    display: inline-flex;
    padding: 2px;
    border: 1px solid var(--line);
    border-radius: 7px;
    background: var(--bg-raised);
  }
  .seg button {
    height: 24px;
    padding: 0 10px;
    border: 0;
    border-radius: 5px;
    background: transparent;
    color: var(--fg-muted);
    font-size: var(--fs-sm);
    font-weight: 600;
    white-space: nowrap;
    cursor: pointer;
  }
  .seg button:hover:not(:disabled) {
    color: var(--fg);
  }
  .seg button:disabled {
    cursor: default;
    opacity: 0.5;
  }
  .seg button.on {
    color: var(--accent-fg);
    background: var(--accent);
  }
  .st {
    font-size: var(--fs-sm);
    font-weight: 600;
  }
  .st-current {
    color: var(--ok);
  }
  .st-missing {
    color: var(--fg-muted);
  }
  .st-different {
    color: var(--warn);
  }
</style>
