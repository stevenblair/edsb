<script lang="ts">
  // Application shell: a start screen until bindings are open, then the workspace.
  import { onMount, tick, untrack } from 'svelte'
  import { app, isViewContext } from './lib/app/store.svelte'
  import { installShortcuts } from './lib/app/shortcuts'
  import { installFramelessResize } from './lib/app/frameless'
  import { isKnownAction } from './lib/catalog'
  import { onCloseRequested, setDirtyDesktop } from './lib/backend/desktop'
  import { devParams, diag } from './lib/input/desktop'
  import StartScreen from './lib/ui/StartScreen.svelte'
  import FileDrop from './lib/ui/FileDrop.svelte'
  import OpenDialog from './lib/ui/dialogs/OpenDialog.svelte'
  import { deviceControl } from './lib/devctl/store.svelte'
  import Toasts from './lib/ui/Toasts.svelte'
  import ApplyDialog from './lib/ui/dialogs/ApplyDialog.svelte'
  import BackupsDialog from './lib/ui/dialogs/BackupsDialog.svelte'
  import SettingsDialog from './lib/ui/dialogs/SettingsDialog.svelte'
  import FilesDialog from './lib/ui/dialogs/FilesDialog.svelte'
  import HelpDialog from './lib/ui/dialogs/HelpDialog.svelte'
  import CloseDialog from './lib/ui/dialogs/CloseDialog.svelte'
  import TopBar from './lib/ui/TopBar.svelte'
  import WindowControls from './lib/ui/WindowControls.svelte'
  import { desktopAvailable } from './lib/backend/desktop'
  import SidePanel from './lib/ui/SidePanel.svelte'
  import Viewport from './lib/ui/Viewport.svelte'
  import Inspector from './lib/ui/Inspector.svelte'
  import MobileShell from './lib/ui/mobile/MobileShell.svelte'
  import { mobile } from './lib/app/mobile.svelte'
  import { clampPanel, loadPanelWidths, panelColumn, savePanelWidths, type PanelSide } from './lib/app/panels'

  // Side panels: each divider beside the 3D view drags its panel wider or narrower.
  let work: HTMLElement | undefined = $state()
  const widths = $state(loadPanelWidths())
  let dragging: PanelSide | null = $state(null)

  /** Widths as laid out right now (the panels are the first and last children of the row; the left one may be folded away). */
  function measure() {
    const el = work!
    const w = (c: Element | null) => (c ? c.getBoundingClientRect().width : 0)
    return { total: el.clientWidth, left: app.sideOpen ? w(el.firstElementChild) : 0, right: app.detailsOpen ? w(el.lastElementChild) : 0 }
  }

  /** The workspace columns: side panel, divider, 3D view, divider, details panel (either panel may be folded away). */
  const columns = $derived(
    [
      ...(app.sideOpen ? [panelColumn('left', widths.left), '0'] : []),
      'minmax(0, 1fr)',
      ...(app.detailsOpen ? ['0', panelColumn('right', widths.right)] : []),
    ].join(' '),
  )

  function setWidth(side: PanelSide, px: number) {
    const m = measure()
    widths[side] = clampPanel(side, px, m.total, side === 'left' ? m.right : m.left)
  }

  function startDrag(side: PanelSide, e: PointerEvent) {
    if (e.button !== 0 || !work) return
    e.preventDefault()
    const handle = e.currentTarget as HTMLElement
    const start = measure()[side]
    const x0 = e.clientX
    handle.setPointerCapture(e.pointerId)
    dragging = side
    const move = (ev: PointerEvent) => setWidth(side, start + (side === 'left' ? ev.clientX - x0 : x0 - ev.clientX))
    const end = () => {
      dragging = null
      handle.removeEventListener('pointermove', move)
      handle.removeEventListener('pointerup', end)
      handle.removeEventListener('pointercancel', end)
      savePanelWidths(widths)
    }
    handle.addEventListener('pointermove', move)
    handle.addEventListener('pointerup', end)
    handle.addEventListener('pointercancel', end)
  }

  function resetWidth(side: PanelSide) {
    widths[side] = null
    savePanelWidths(widths)
  }

  function dividerKey(side: PanelSide, e: KeyboardEvent) {
    if (!work) return
    const step = e.shiftKey ? 64 : 16
    // Arrow keys move the divider itself, so the same key grows one panel and shrinks the other.
    const dir = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    if (dir) {
      e.preventDefault()
      setWidth(side, measure()[side] + (side === 'left' ? dir : -dir) * step)
      savePanelWidths(widths)
    } else if (e.key === 'Home' || e.key === 'Enter') {
      e.preventDefault()
      resetWidth(side)
    }
  }

  // URL switches, read once. `sample` is a real feature (demo links); the rest only help reach
  // states for tests and screenshots, and devParams() returns them only where a developer is (the
  // dev server, a page served from this machine, or EDHOTAS_DEV_PARAMS in the desktop app).
  /** Desktop: the window has no native title bar; the app draws its own. */
  const desktop = desktopAvailable()
  const params = new URLSearchParams(location.search)
  const wantSample = params.has('sample') || location.hash === '#sample'
  let devApplied = false

  async function applyDevParams() {
    if (devApplied) return
    devApplied = true
    // The page's address, and in the packaged app EDHOTAS_DEV_PARAMS (it has no address bar).
    const params = await devParams()
    const ctx = params.get('ctx')
    if (ctx && isViewContext(ctx)) app.setContext(ctx)
    if (params.get('edit') === '1') {
      app.bind('UseShieldCell', { device: '231D0200', key: 'Joy_29' })
      app.setInverted('ThrottleAxis', true)
      app.bind('DeployHeatSink', { device: '231D0200', key: 'Joy_28' })
    }
    const sel = params.get('sel')
    if (sel && sel.includes(':')) {
      const [deviceId, controlId] = sel.split(':')
      app.select({ deviceId, controlId })
      const pick = params.get('picker')
      if (pick) app.picking = { deviceId, key: pick }
    }
    if (params.get('tab') === 'actions') app.sideTab = 'actions'
    if (params.get('tab') === 'layouts') app.sideTab = 'layouts'
    const layout = params.get('layout')
    if (layout) app.previewLayout(layout, (params.get('scope') ?? 'all') as Parameters<typeof app.previewLayout>[1])
    const assign = params.get('assign')
    if (assign && isKnownAction(assign)) app.startAssign(assign)
    // ship=sidewinder / ship=mandalay: show that ship (not saved).
    const shipParam = params.get('ship')
    if (shipParam === 'sidewinder' || shipParam === 'mandalay') app.shipKind = shipParam
    const dialog = params.get('dialog')
    if (dialog === 'apply' || dialog === 'backups' || dialog === 'settings' || dialog === 'help' || dialog === 'open' || dialog === 'files')
      app.dialog = dialog
    // The lights are a tab of Settings now.
    if (dialog === 'devices' || dialog === 'lights') {
      app.settingsTab = 'lights'
      app.dialog = 'settings'
    }
    // unknown=1: show the hardware check's warning for an input matching no control (Joy_120 on
    // the throttle, which declares no such button).
    if (params.get('unknown') === '1') app.input.simulateUnmapped('4098BD64', 'Joy_120')
    if (dialog === 'check') {
      app.helpTab = 'check'
      app.dialog = 'help'
    }
    if (dialog === 'view') {
      app.settingsTab = 'view'
      app.dialog = 'settings'
    }
    const q = params.get('q')
    if (q) {
      await tick()
      const box = document.querySelector<HTMLInputElement>('.ap input[type="search"]')
      if (box) {
        box.value = q
        box.dispatchEvent(new Event('input', { bubbles: true }))
      }
    }
  }

  onMount(() => {
    const off = installShortcuts()
    // Desktop: the window has no native frame, so the app handles edge resizing itself.
    const offResize = desktop ? installFramelessResize() : () => {}
    void (async () => {
      await app.start()
      if (wantSample && !app.isSample) await app.openSample()
    })()
    return () => {
      off()
      offResize()
    }
  })

  $effect(() => {
    if (app.status === 'ready') void tick().then(applyDevParams)
  })

  // Device lights chosen in an earlier session are sent again once the devices can be reached:
  // at start in the desktop app, and on the website when live input has been given them.
  let lightsSent = false
  $effect(() => {
    const reachable = app.isDesktop ? app.status === 'ready' : app.input.hotasLive
    if (!reachable || lightsSent) return
    lightsSent = true
    void deviceControl.applySaved()
  })

  // The phone layout keeps its own Labels and ship choices: read them again when it comes or goes.
  let viewPrefsFor = mobile.on
  $effect(() => {
    const on = mobile.on
    if (on === viewPrefsFor) return
    viewPrefsFor = on
    untrack(() => app.loadViewPrefs(on))
  })

  // Desktop: the window's close button asks before discarding unsaved edits.
  $effect(() => {
    if (app.isDesktop) setDirtyDesktop(app.dirty || !!app.parkedDirtyFile)
  })

  // The game controller has a bindings file of its own: the rig in view decides which file is open.
  $effect(() => {
    const id = app.rig.id
    untrack(() => void app.followRig(id))
  })

  // Desktop: closing with unsaved edits is held by Go and asked here, in the app's own dialog.
  onMount(() =>
    onCloseRequested(() => {
      diag(`close requested with unsaved changes (${app.changes.length})`)
      app.closeAfterApply = false
      app.dialog = 'close'
    }),
  )

  // Unsaved edits: ask before the tab closes (browser only; the desktop window has its own close).
  $effect(() => {
    if (!app.dirty || app.isDesktop) return
    const guard = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', guard)
    return () => window.removeEventListener('beforeunload', guard)
  })
</script>

{#snippet divider(side: PanelSide, label: string)}
  <!-- A focusable separator is a widget (ARIA window splitter): drag it, or use the arrow keys. -->
  <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
  <div
    class="divider"
    class:active={dragging === side}
    role="separator"
    aria-orientation="vertical"
    aria-label={label}
    aria-valuenow={widths[side] ?? undefined}
    tabindex="0"
    title="Drag to resize · double-click to reset"
    onpointerdown={(e) => startDrag(side, e)}
    ondblclick={() => resetWidth(side)}
    onkeydown={(e) => dividerKey(side, e)}
  ></div>
{/snippet}

{#if app.busy}
  <div class="busy" role="progressbar" aria-label={app.busy} title={app.busy}><span></span></div>
{/if}

{#if app.status === 'ready' && mobile.on}
  <MobileShell />
{:else if app.status === 'ready'}
  <div class="shell">
    <TopBar />
    <main class="work" bind:this={work} style:grid-template-columns={columns}>
      {#if app.sideOpen}
        <SidePanel />
        {@render divider('left', 'Resize the controls panel')}
      {/if}
      <Viewport />
      {#if app.detailsOpen}
        {@render divider('right', 'Resize the details panel')}
        <Inspector />
      {/if}
    </main>
  </div>
{:else}
  <div class="pre">
    {#if desktop}
      <div class="strip">
        <span class="strip-name">ED Sidebinder</span>
        <WindowControls />
      </div>
    {/if}
    <div class="pre-body"><StartScreen /></div>
  </div>
{/if}

<Toasts />
<ApplyDialog />
<BackupsDialog />
<SettingsDialog />
<FilesDialog />
<HelpDialog />
<CloseDialog />
{#if !desktop}
  <OpenDialog />
  <FileDrop />
{/if}

<style>
  .shell {
    display: grid;
    grid-template-rows: auto minmax(0, 1fr);
    height: 100%;
    min-width: 0;
    overflow: hidden;
  }
  .pre {
    display: grid;
    grid-template-rows: auto minmax(0, 1fr);
    height: 100%;
  }
  .pre-body {
    min-height: 0;
    grid-row: 2;
  }
  .strip {
    --wails-draggable: drag;
    display: flex;
    align-items: center;
    justify-content: space-between;
    height: 48px;
    padding-left: 14px;
    background: var(--bg-raised);
    border-bottom: 1px solid var(--line);
    user-select: none;
  }
  .strip-name {
    font-family: var(--font-display);
    font-weight: 600;
    font-size: 15px;
  }
  .work {
    display: grid;
    /* columns are set inline: panel, divider, 3D view, divider, panel */
    min-height: 0;
    min-width: 0;
  }
  /* Zero-width column on the panel's border; the grab area reaches a few pixels either side. */
  .divider {
    position: relative;
    z-index: 30;
    width: 0;
    min-height: 0;
    outline: none;
    touch-action: none;
  }
  .divider::before {
    content: '';
    position: absolute;
    top: 0;
    bottom: 0;
    left: -4px;
    width: 8px;
    cursor: col-resize;
  }
  .divider::after {
    content: '';
    position: absolute;
    top: 0;
    bottom: 0;
    left: -1px;
    width: 2px;
    background: var(--accent);
    opacity: 0;
    transition: opacity 0.12s;
    pointer-events: none;
  }
  .divider:hover::after,
  .divider:focus-visible::after,
  .divider.active::after {
    opacity: 1;
  }
  .busy {
    position: fixed;
    top: 0;
    left: 0;
    right: 0;
    height: 2px;
    z-index: 1000;
    overflow: hidden;
    background: var(--accent-soft);
  }
  .busy span {
    position: absolute;
    top: 0;
    bottom: 0;
    width: 30%;
    background: var(--accent);
    animation: slide 1.1s ease-in-out infinite;
  }
  @keyframes slide {
    from {
      left: -30%;
    }
    to {
      left: 100%;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .busy span {
      animation: none;
      width: 100%;
      left: 0;
      opacity: 0.6;
    }
  }
</style>
