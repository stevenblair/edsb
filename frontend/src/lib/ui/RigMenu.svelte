<script lang="ts">
  // Which set of controls is in view (the stick and throttle, the keyboard and mouse, or the game
  // controller): the first control on the 3D view's toolbar, before the choice of which device to
  // frame. The choice is remembered (app/rig.svelte.ts).
  import { app } from '../app/store.svelte'
  import { RIGS, type RigId } from '../devices/rigs'
  import MenuButton from './kit/MenuButton.svelte'
  import type { MenuItem } from './kit/menu'

  const rig = app.rig

  /**
   * The phone layout: which of the devices to frame is chosen here too (the toolbar has no room
   * for its own switch). Ids are 'all' or a device id.
   */
  let { focusOptions = [] }: { focusOptions?: { id: string; label: string }[] } = $props()

  const rigItems = $derived<MenuItem[]>(
    RIGS.map((r) => ({
      id: r.id,
      label: r.name,
      checked: rig.id === r.id,
      title:
        r.id === 'hotas' && !rig.controllerConnected
          ? 'None connected: you can still view and edit their bindings'
          : r.input === 'gamepad' && !rig.padConnected
            ? 'Not seen yet (press a button on it to connect it): you can still view and edit its bindings'
            : `Show the ${r.name.toLowerCase()}`,
    })),
  )
  const items = $derived<MenuItem[]>([
    ...rigItems,
    ...(rig.id === 'hotas'
      ? [{ id: 'devices', label: 'Choose your devices…', separator: true, title: 'Say which stick or throttle is in each hand' }]
      : []),
    ...focusOptions.map((f, i) => ({
      id: `focus:${f.id}`,
      label: f.id === 'all' ? 'Frame both' : `Frame the ${f.label.toLowerCase()}`,
      checked: app.focus === f.id,
      separator: i === 0,
    })),
  ])

  function onselect(id: string) {
    if (id.startsWith('focus:')) app.focus = id.slice(6)
    else if (id === 'devices') {
      app.settingsTab = 'devices'
      app.dialog = 'settings'
    }
    else rig.choose(id as RigId)
  }
</script>

<MenuButton
  ariaLabel="Controls shown: {rig.rig.name}"
  title="Which controls to show: the stick and throttle, the keyboard and mouse, or a game controller"
  {items}
  {onselect}
>
  {#snippet label()}
    <svg viewBox="0 0 16 16" aria-hidden="true">
      {#if rig.isKbm}
        <rect x="1.8" y="4.2" width="12.4" height="7.6" rx="1.4" /><path d="M4.2 9.6h7.6M4.4 6.6h.1M6.8 6.6h.1M9.2 6.6h.1M11.6 6.6h.1" />
      {:else if rig.isPad}
        <path
          d="M4.6 4.6h6.8c1.3 0 2.4.9 2.7 2.2l.8 3.7c.3 1.3-1.2 2.2-2.2 1.3l-1.5-1.5H4.8l-1.5 1.5c-1 .9-2.5 0-2.2-1.3l.8-3.7c.3-1.3 1.4-2.2 2.7-2.2z"
        /><path d="M5 6.5v2M4 7.5h2M10.6 7h.1M11.8 8.2h.1" />
      {:else}
        <path d="M8 2.2v7.2M5.4 13.8h5.2M8 9.4c-1.7 0-2.6 1.4-2.6 2.6v1.8M8 9.4c1.7 0 2.6 1.4 2.6 2.6v1.8" /><circle cx="8" cy="3" r="1.4" />
      {/if}
    </svg>
    <span class="name">{rig.rig.short}</span>
  {/snippet}
</MenuButton>

<style>
  .name {
    color: var(--fg);
    font-weight: 600;
  }
</style>
