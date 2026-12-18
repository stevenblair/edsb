<script lang="ts">
  // Centre: the rotatable 3D model with its callouts and view controls (device focus and snapshot
  // sit on the viewer's toolbar) and the assign-mode banner. The live input monitor is at the
  // bottom of the right panel (Inspector).
  import { onMount } from 'svelte'
  import { app } from '../app/store.svelte'
  import { contextDef } from '../catalog'
  import HardwareView from '../three/HardwareView.svelte'
  import { getModelsFor } from '../three/models'
  import { getShipModel } from '../three/ship'
  import { readShipControls, shipPlan } from '../ship/controls'
  import { steerWithTilt } from '../ship/tilt-steer'
  import { saveImageDesktop } from '../backend/desktop'
  import AssignBanner from './AssignBanner.svelte'
  import LayoutBanner from './LayoutBanner.svelte'
  import KbmBar from './KbmBar.svelte'
  import TiltBar from './TiltBar.svelte'
  import RigMenu from './RigMenu.svelte'
  import { installLiveInput } from './shell-util/live'
  import { actuate, startOperateDemo } from './shell-util/manual'
  import { chooseControl, shellRefs, showDetailsPanel, showSidePanel } from './shell-util/interact'
  import { snapshotFileName } from './shell-util/misc'
  import { mobile } from '../app/mobile.svelte'

  // The devices of the rig in view (stick and throttle, or keyboard and mouse).
  const models = $derived(getModelsFor(app.devices, app.rig.leftHanded))

  // The Mandalay beyond the HOTAS does what the controls ask, read through the bindings being
  // edited (so a rebind changes what the ship does straight away). It belongs to the Ship
  // situation (the one the app opens in): the other situations are not about flying it.
  const shipOn = $derived(app.showShip && app.context === 'ship')
  const plan = $derived(shipOn && app.doc ? shipPlan(app.doc) : null)
  // Tilting the Steam Controller can stand in for one of its sticks (TiltBar, ship/tilt-steer.ts).
  const shipControls = $derived(plan && app.input.live ? readShipControls(plan, steerWithTilt(app.input.poses, app.tiltStick, app.tiltLevel)) : null)
  let viewer: HardwareView | undefined = $state()

  $effect(() => {
    shellRefs.viewer = viewer ?? null
    return () => {
      if (shellRefs.viewer === viewer) shellRefs.viewer = null
    }
  })

  onMount(() => {
    void startOperateDemo()
    return installLiveInput()
  })

  // Which device the view frames. Only where there is a choice: a controller is one device on its
  // own, so "Both" and its name would frame the same thing.
  const FOCI = $derived(
    app.devices.length > 1 ? [{ id: 'all', label: 'Both' }, ...app.devices.map((d) => ({ id: d.id, label: d.short }))] : [],
  )

  // Snapshot downloads go through a blob URL + <a download>. WebView2 under Wails does not
  // reliably hand blob downloads to the user, so the desktop app saves through a native
  // "Save as" dialog instead.
  let saving = $state(false)

  async function saveImage() {
    if (!viewer || saving) return
    saving = true
    try {
      const blob = await viewer.snapshot()
      const label = app.context === 'all' ? 'all' : (contextDef(app.context)?.label ?? app.context)
      if (app.isDesktop) {
        const path = await saveImageDesktop(snapshotFileName(label), blob)
        if (path) app.toast('success', `Saved ${path}`)
        return
      }
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = snapshotFileName(label)
      document.body.append(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 10_000)
      app.toast('success', `Saved ${a.download}.`)
    } catch (e) {
      app.toast('error', `Could not save the image. ${e instanceof Error ? e.message : String(e)}`)
    } finally {
      saving = false
    }
  }
</script>

<!-- First on the 3D view's toolbar: the way back to the side panel when it is folded away, then the
     set of devices in view (before which of them to frame). -->
{#snippet rigPicker()}
  {#if !app.sideOpen && !mobile.on}
    <button type="button" class="unfold" title="Show the controls and actions panel (Ctrl+F searches actions)" aria-label="Show the side panel" onclick={showSidePanel}>
      <svg viewBox="0 0 16 16" aria-hidden="true"><rect x="2" y="2.5" width="12" height="11" rx="1.6" /><path d="M6 2.5v11M8.5 6l2 2-2 2" /></svg>
    </button>
  {/if}
  <RigMenu focusOptions={mobile.on ? FOCI : []} />
{/snippet}

<!-- Last on the toolbar: the way back to the details panel when it is folded away. -->
{#snippet detailsUnfold()}
  {#if !app.detailsOpen && !mobile.on}
    <button type="button" class="unfold" title="Show the details panel" aria-label="Show the details panel" onclick={showDetailsPanel}>
      <svg viewBox="0 0 16 16" aria-hidden="true"><rect x="2" y="2.5" width="12" height="11" rx="1.6" /><path d="M10 2.5v11M7.5 6l-2 2 2 2" /></svg>
    </button>
  {/if}
{/snippet}

<section class="vp" class:assigning={!!app.assigning} class:compact={mobile.on} aria-label="3D view">
  <div class="stage">
    <HardwareView
      bind:this={viewer}
      devices={models}
      labels={app.labels}
      selected={app.selection}
      bind:hovered={app.hovered}
      bind:focus={app.focus}
      focusOptions={mobile.on ? [] : FOCI}
      compact={mobile.on}
      onsave={saveImage}
      {saving}
      showFps={app.showFps}
      leftHanded={app.rig.leftHanded}
      toolbarStart={rigPicker}
      toolbarEnd={detailsUnfold}
      live={app.input.live ? app.input.controls : []}
      held={app.input.live ? app.input.heldControls : []}
      inputs={app.input.live ? app.input.poses : undefined}
      shipModel={shipOn ? getShipModel(app.shipKind) : null}
      ship={shipControls}
      bind:labelMode={app.labelMode}
      onselect={(sel) => chooseControl(sel)}
      onactuate={actuate}
      onlabelmode={() => app.savePrefs()}
    />
    <div class="banner-slot">
      <AssignBanner />
      <LayoutBanner />
    </div>
    <KbmBar />
    <TiltBar {shipOn} />
  </div>
</section>

<style>
  /* Matches the other controls floating over the 3D view (ui/kit/MenuButton's own look). */
  .unfold {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 32px;
    height: 30px;
    border: 1px solid var(--line);
    border-radius: 7px;
    background: #121821d9;
    box-shadow: 0 2px 10px #0006;
    color: var(--fg-muted);
    cursor: pointer;
  }
  .unfold:hover {
    color: var(--fg);
    background: var(--panel-hover);
  }
  .unfold svg {
    width: 16px;
    height: 16px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.4;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .vp {
    display: grid;
    grid-template-rows: minmax(0, 1fr);
    min-width: 0;
    min-height: 0;
    overflow: hidden;
    background: var(--bg);
  }
  .stage {
    position: relative;
    min-height: 0;
    min-width: 0;
  }
  .vp.assigning :global(.hv) {
    box-shadow: inset 0 0 0 2px var(--accent-soft);
  }
  /* Phones: below the taller toolbar, and clear of its edges. */
  .vp.compact .banner-slot {
    top: 58px;
    left: 8px;
    right: 8px;
  }
  .banner-slot {
    position: absolute;
    top: 48px;
    left: 0;
    right: 0;
    display: flex;
    justify-content: center;
    pointer-events: none;
    z-index: 12;
  }
</style>
