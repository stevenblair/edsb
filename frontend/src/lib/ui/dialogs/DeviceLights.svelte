<script lang="ts">
  // Lights and vibration of the stick and throttle, set straight from the app: a section of the
  // Settings dialog, shown where the devices can be reached (desktop app, Chrome or Edge). Each
  // control sends its change at once; nothing is sent before a control is used.
  import { STICK, THROTTLE, deviceControl as dc } from '../../devctl/store.svelte'
  import { LED_LOOKS, type LedLook, type StickLedName } from '../../devctl/plan'
  import { hexColor, vkbColor } from '../../devctl/vkb'

  let { open }: { open: boolean } = $props()

  // Looking at the dialog: find out which devices can be reached, and what the stick holds.
  $effect(() => {
    if (!open) return
    void dc.refresh().then(() => {
      if (dc.reachable[STICK]) void dc.readStick()
    })
  })

  const stickOn = $derived(!!dc.reachable[STICK])
  const throttleOn = $derived(!!dc.reachable[THROTTLE])

  const LEDS: { name: StickLedName; label: string; colors: { label: string; value: string }[] | null }[] = [
    { name: 'rgb', label: 'Grip light', colors: null },
    {
      name: 'base',
      label: 'Base light',
      colors: [
        { label: 'Blue', value: '#0000ff' },
        { label: 'Red', value: '#ff0000' },
        { label: 'Both', value: '#ff00ff' },
      ],
    },
    { name: 'hat', label: 'A1 light', colors: [{ label: 'Red', value: '#ff0000' }] },
  ]

  function setLook(name: StickLedName, look: LedLook) {
    dc.settings.stick[name].look = look
    dc.save()
    void dc.applyStick()
  }
  // Colours are sent while the picker is dragged, but not more than about 15 times a second;
  // the last one always goes out.
  let colorTimer: ReturnType<typeof setTimeout> | null = null
  function setColor(name: StickLedName, color: string) {
    // Kept as the stick will show it: eight levels per channel.
    dc.settings.stick[name].color = hexColor(vkbColor(color))
    // Choosing a colour for a light left to the stick means: show it.
    if (dc.settings.stick[name].look === 'own') dc.settings.stick[name].look = 'on'
    dc.save()
    if (colorTimer) return
    colorTimer = setTimeout(() => {
      colorTimer = null
      void dc.applyStick(false)
    }, 65)
  }

  // The backlight slider sends while it is dragged, but not more than about 20 times a second.
  let backlightTimer: ReturnType<typeof setTimeout> | null = null
  function setBacklight(v: number) {
    dc.settings.throttle.backlight = v
    dc.save()
    if (backlightTimer) return
    backlightTimer = setTimeout(() => {
      backlightTimer = null
      void dc.applyLight('backlight', dc.settings.throttle.backlight ?? 0)
    }, 50)
  }
  /** The backlight's setting in words. Rounded down, so "3%" is never a setting the hardware treats as off (below 3%). */
  function backlightText(v: number | null): string {
    if (v === null) return 'Not changed yet'
    const pct = Math.floor((v / 255) * 100)
    return `${pct}%`
  }
  function setButtonLight(light: 'aa' | 'ag', on: boolean) {
    dc.settings.throttle[light] = on
    dc.save()
    void dc.applyLight(light, on ? 1 : 0)
  }

  let strength = $state(160)
</script>

<section class="lights" aria-label="Lights and vibration">
  {#if !dc.supported}
    <p class="muted p">This browser cannot reach the devices. Use Chrome, Edge or the desktop app.</p>
  {:else}
    {#if dc.error}
      <p class="err" role="alert">{dc.error}</p>
    {/if}
    {#if dc.viaBrowser}
      <p class="faint p">On the website, turn on Live input and pick the devices first.</p>
    {/if}

    <div class="group" role="group" aria-labelledby="dev-stick">
      <div class="head">
        <h4 id="dev-stick">Stick <span class="faint sub">VKB Gladiator EVO</span></h4>
        <span class="state" class:on={stickOn}>{stickOn ? 'Connected' : dc.viaBrowser ? 'Not given to this page yet' : 'Not connected'}</span>
      </div>
      {#each LEDS as led (led.name)}
        {@const s = dc.settings.stick[led.name]}
        <div class="row">
          <div class="what">
            <span class="name">{led.label}</span>
          </div>
          <select
            aria-label="{led.label}: how it should look"
            disabled={!stickOn}
            value={s.look}
            onchange={(e) => setLook(led.name, e.currentTarget.value as LedLook)}
          >
            {#each LED_LOOKS as l (l.id)}<option value={l.id}>{l.label}</option>{/each}
          </select>
          {#if led.colors === null}
            <input
              type="color"
              aria-label="{led.label} colour"
              title="Rounded to the eight levels per colour the stick can show"
              disabled={!stickOn}
              value={s.color}
              oninput={(e) => setColor(led.name, e.currentTarget.value)}
            />
          {:else if led.colors.length > 1}
            <select aria-label="{led.label} colour" disabled={!stickOn} value={s.color} onchange={(e) => setColor(led.name, e.currentTarget.value)}>
              {#each led.colors as c (c.value)}<option value={c.value}>{c.label}</option>{/each}
            </select>
          {:else}
            <span class="faint fixed">{led.colors[0].label}</span>
          {/if}
        </div>
      {/each}
      <p class="faint note">“Stick’s own setting” leaves a light to the stick’s own profile.</p>
    </div>

    <div class="group" role="group" aria-labelledby="dev-throttle">
      <div class="head">
        <h4 id="dev-throttle">Throttle <span class="faint sub">WinWing Orion 2</span></h4>
        <span class="state" class:on={throttleOn}>{throttleOn ? 'Connected' : dc.viaBrowser ? 'Not given to this page yet' : 'Not connected'}</span>
      </div>
      <div class="row">
        <div class="what">
          <span class="name">Panel backlight</span>
          <span class="faint note">{backlightText(dc.settings.throttle.backlight)}</span>
        </div>
        <input
          class="slider"
          type="range"
          min="0"
          max="255"
          aria-label="Panel backlight brightness"
          disabled={!throttleOn}
          value={dc.settings.throttle.backlight ?? 0}
          oninput={(e) => setBacklight(Number(e.currentTarget.value))}
        />
      </div>
      {#each [['aa', 'A/A button light'], ['ag', 'A/G button light']] as const as [light, label] (light)}
        <div class="row">
          <div class="what">
            <span class="name">{label}</span>
          </div>
          <div class="seg" role="group" aria-label={label}>
            <button class="btn small" class:active={dc.settings.throttle[light] === true} disabled={!throttleOn} onclick={() => setButtonLight(light, true)}>On</button>
            <button class="btn small" class:active={dc.settings.throttle[light] === false} disabled={!throttleOn} onclick={() => setButtonLight(light, false)}>Off</button>
          </div>
        </div>
      {/each}
      <div class="row">
        <div class="what">
          <span class="name">Test vibration</span>
        </div>
        <input class="slider short" type="range" min="40" max="255" aria-label="Vibration strength" disabled={!throttleOn} bind:value={strength} />
        <div class="seg">
          <button class="btn small" disabled={!throttleOn} onclick={() => dc.buzz('left', strength)}>Buzz left</button>
          <button class="btn small" disabled={!throttleOn} onclick={() => dc.buzz('right', strength)}>Buzz right</button>
        </div>
      </div>
    </div>

    <!-- A row like every other setting here (and in the 3D view tab). -->
    <div class="row">
      <label class="opt">
        <input
          type="checkbox"
          checked={dc.settings.applyOnStart}
          onchange={(e) => {
            dc.settings.applyOnStart = e.currentTarget.checked
            dc.save()
          }}
        />
        <span>
          Set these again when the app starts
          <span class="faint optnote">The devices forget them when unplugged.</span>
        </span>
      </label>
    </div>
  {/if}
</section>

<style>
  /* Larger than the app's small buttons elsewhere: this is a settings page to read. */
  .lights :global(.btn.small) {
    height: 28px;
    font-size: var(--fs-sm);
  }
  .lights {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .group {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding-top: 4px;
  }
  h4 {
    margin: 0;
    font-size: var(--fs-md);
    font-weight: 600;
  }
  .p {
    font-size: var(--fs-md);
  }
  .head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 12px;
  }
  .sub {
    font-family: var(--font-body, inherit);
    font-weight: 400;
    font-size: var(--fs-sm);
    margin-left: 6px;
  }
  .state {
    font-size: var(--fs-sm);
    color: var(--fg-faint);
    white-space: nowrap;
  }
  .state.on {
    color: var(--live, var(--accent));
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 12px;
    padding: 8px 12px;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--bg-sunken);
  }
  .what {
    flex: 1 1 200px;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .name {
    font-size: var(--fs-md);
  }
  .note {
    font-size: var(--fs-sm);
  }
  select {
    height: 30px;
    padding: 0 8px;
    border-radius: var(--radius);
    border: 1px solid var(--line-strong);
    background: var(--bg-raised);
    color: var(--fg);
    font: inherit;
    font-size: var(--fs-md);
  }
  input[type='color'] {
    width: 42px;
    height: 30px;
    padding: 2px;
    border-radius: var(--radius);
    border: 1px solid var(--line-strong);
    background: var(--bg-raised);
  }
  .fixed {
    font-size: var(--fs-md);
    min-width: 42px;
    text-align: center;
  }
  .slider {
    flex: 1 1 220px;
    accent-color: var(--accent);
  }
  .slider.short {
    flex: 0 1 140px;
  }
  .seg {
    display: flex;
    gap: 6px;
  }
  .seg .active {
    border-color: var(--accent);
    color: var(--accent);
  }
  .err {
    padding: 10px 12px;
    border-radius: var(--radius);
    border: 1px solid #ff5d5d66;
    background: #ff5d5d14;
    font-size: var(--fs-md);
  }
  .opt {
    flex: 1;
    display: flex;
    gap: 8px;
    align-items: flex-start;
    font-size: var(--fs-md);
    cursor: pointer;
  }
  .opt input {
    margin-top: 3px;
    accent-color: var(--accent);
  }
  .optnote {
    display: block;
    font-size: var(--fs-sm);
  }
  :disabled {
    opacity: 0.5;
  }
</style>
