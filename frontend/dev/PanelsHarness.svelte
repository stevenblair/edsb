<script lang="ts">
  // Harness for the dialogs and side panels. See panels.html for URL parameters.
  import { app } from '../src/lib/app/store.svelte'
  import StartScreen from '../src/lib/ui/StartScreen.svelte'
  import Toasts from '../src/lib/ui/Toasts.svelte'
  import ActionsBrowser from '../src/lib/ui/ActionsBrowser.svelte'
  import ConflictsPanel from '../src/lib/ui/ConflictsPanel.svelte'
  import ApplyDialog from '../src/lib/ui/dialogs/ApplyDialog.svelte'
  import BackupsDialog from '../src/lib/ui/dialogs/BackupsDialog.svelte'
  import SettingsDialog from '../src/lib/ui/dialogs/SettingsDialog.svelte'
  import HelpDialog from '../src/lib/ui/dialogs/HelpDialog.svelte'
  import OpenDialog from '../src/lib/ui/dialogs/OpenDialog.svelte'

  interface Props {
    view: string
    width: number
  }
  let { view, width }: Props = $props()
  const DIALOGS = ['apply', 'backups', 'settings', 'help', 'open'] as const
  type DialogName = (typeof DIALOGS)[number]
  const isDialog = (v: string): v is DialogName => (DIALOGS as readonly string[]).includes(v)
</script>

{#if view === 'start'}
  <StartScreen />
{:else}
  <div class="page">
    {#if view === 'actions'}
      <aside class="side" style:width="{width}px"><ActionsBrowser /></aside>
      <main class="fake3d">
        <div class="note">
          3D view (shell)<br />selection: {app.selection ? `${app.selection.deviceId} / ${app.selection.controlId}` : 'none'}<br />
          assigning: {app.assigning ? app.assigning.action : 'no'}
        </div>
      </main>
    {:else if view === 'conflicts'}
      <aside class="side pad" style:width="{width}px">
        <ConflictsPanel />
        {#if !app.hotasConflicts.length}<p class="faint">(no conflicts: panel renders nothing)</p>{/if}
      </aside>
      <main class="fake3d"></main>
    {:else}
      <main class="fake3d">
        <div class="note">
          {#if isDialog(view)}
            <button class="btn" onclick={() => (app.dialog = view as DialogName)}>Open {view}</button>
          {/if}
        </div>
      </main>
    {/if}
  </div>
{/if}

<ApplyDialog />
<BackupsDialog />
<SettingsDialog />
<HelpDialog />
<OpenDialog />
<Toasts />

<style>
  .page {
    display: flex;
    height: 100%;
  }
  .side {
    flex: none;
    height: 100%;
    border-right: 1px solid var(--line);
  }
  .side.pad {
    padding: 12px;
    background: var(--bg-raised);
  }
  .fake3d {
    flex: 1;
    display: grid;
    place-items: center;
    background: radial-gradient(circle at 50% 40%, #1a2230, var(--bg-sunken));
  }
  .note {
    color: var(--fg-faint);
    font-size: var(--fs-sm);
    text-align: center;
  }
</style>
