<script lang="ts">
  import { mobile } from '../../app/mobile.svelte'
  import Modal from '../kit/Modal.svelte'
  import NumberingCheck from '../NumberingCheck.svelte'
  import { app } from '../../app/store.svelte'
  import { TONES } from '../shell-util/tones'

  const open = $derived(app.dialog === 'help')
  function close() {
    app.dialog = 'none'
  }

  const SHORTCUTS: [keys: string[][], what: string][] = [
    [[['Ctrl', 'Z']], 'Undo'],
    [[['Ctrl', 'Y'], ['Ctrl', 'Shift', 'Z']], 'Redo'],
    [[['Ctrl', 'S']], 'Review and apply to the game'],
    [[['Ctrl', 'B']], 'Backups'],
    [[['Ctrl', 'F'], ['/']], 'Search actions'],
    [[['Esc']], 'Cancel, or clear the selection'],
    [[['?']], 'This help'],
    [[['F']], 'Frame the selected control'],
    [[['D']], 'Default view'],
    [[['1']], 'Front view'],
    [[['2']], 'Top view'],
    [[['3']], 'Left side'],
    [[['4']], 'Right side'],
    [[['0']], 'Zoom to fit'],
    [[['I']], 'Save the view as an image'],
    [[['← → ↑ ↓']], 'Rotate the model'],
  ]


  const ALL_TABS = [
    { id: 'basics', label: 'Basics' },
    { id: 'shortcuts', label: 'Shortcuts' },
    { id: 'check', label: 'Check hardware' },
  ] as const
  // A phone has no keyboard, and reads no hardware to check: Basics only.
  const TABS = $derived(mobile.on ? ALL_TABS.filter((t) => t.id === 'basics') : ALL_TABS)
  $effect(() => {
    if (mobile.on && app.helpTab !== 'basics') app.helpTab = 'basics'
  })
</script>

{#snippet footer()}
  <button class="btn primary" onclick={close}>Got it</button>
{/snippet}

<Modal {open} title="Help" width={800} onclose={close} {footer}>
  {#if TABS.length > 1}<div class="tabs" role="tablist">
    {#each TABS as t (t.id)}
      <button
        type="button"
        role="tab"
        id="help-tab-{t.id}"
        aria-selected={app.helpTab === t.id}
        aria-controls="help-panel"
        class:on={app.helpTab === t.id}
        onclick={() => (app.helpTab = t.id)}>{t.label}</button
      >
    {/each}
  </div>{/if}

  <div class="panel" id="help-panel" role="tabpanel" aria-labelledby="help-tab-{app.helpTab}">
    {#if app.helpTab === 'basics'}
      {#if mobile.on}
      <!-- A phone: tapping instead of clicking and pressing; what needs hardware is on a computer. -->
      <section>
        <ol class="steps">
          <li><strong>Pick a control:</strong> tap it on the model, or find it under <strong>Controls</strong>.</li>
          <li><strong>Give it an action:</strong> tap <strong>+</strong> on one of its inputs, or open <strong>Actions</strong>, tap <strong>Assign</strong> and then the control on the model.</li>
          <li><strong>Download</strong> the edited file (top bar) and put it in the game’s Bindings folder.</li>
        </ol>
      </section>

      <section>
        <h3>Good to know</h3>
        <ul class="notes">
          <li><strong>Situations</strong> (Ship, SRV, On foot… at the top) show only what works there. Two actions on one input clash only within the same situation.</li>
          <li><strong>Start from a layout</strong> (file name menu) previews a whole set of bindings. Nothing changes until you choose <strong>Use this layout</strong>.</li>
          <li><strong>Keyboard and mouse, or a controller:</strong> switch with the menu at the top left of the 3D view.</li>
          <li><strong>On a computer</strong> you can also try controls on the model, see what you press live, and set the devices’ lights.</li>
        </ul>
      </section>
      {:else}
      <section>
        <ol class="steps">
          <li><strong>Pick a control</strong> on the model or in the list on the left.</li>
          <li><strong>Give it an action:</strong> search for one, or open <strong>Actions</strong>, choose <strong>Assign</strong> and press the real button.</li>
          <li><strong>Apply</strong> to write the changes to the game. A backup is made first.</li>
        </ol>
      </section>

      <section>
        <h3>Good to know</h3>
        <ul class="notes">
          <li><strong>Situations</strong> (Ship, SRV, On foot… at the top) show only what works there. Two actions on one input clash only within the same situation.</li>
          <li><strong>Try a control</strong> by right-clicking it on the model. Drag to move a hat, stick, lever or knob.</li>
          <li><strong>Live input</strong> (top bar) shows what you press on the model and in the list. In Ship, the ship flies with your controls.</li>
          <li><strong>Start from a layout</strong> (file name menu) previews a whole set of bindings. Nothing changes until you choose <strong>Use this layout</strong>.</li>
          <li><strong>Keyboard and mouse, or a controller:</strong> switch with the menu at the top left of the 3D view.</li>
          <li><strong>Controllers</strong> have their own bindings file (XboxController, SteamController): choose it in the game’s Controls menu.</li>
          <li><strong>In a browser,</strong> live input needs Chrome or Edge. The desktop app reads every input.</li>
        </ul>
      </section>
      {/if}

      <section>
        <h3>Before you apply</h3>
        <ul class="notes">
          <li>Close the game, or reopen its Controls menu afterwards so it reads the new file.</li>
          <li>Plug in all devices before starting the game, or it may drop their bindings.</li>
        </ul>
      </section>

      <section>
        <h3>Colours</h3>
        <ul class="tones">
          {#each TONES as [tone, name, what] (tone)}
            <li><span class="chip tone-{tone}">{name}</span> <span class="muted">{what}</span></li>
          {/each}
        </ul>
      </section>
    {:else if app.helpTab === 'shortcuts'}
      <table>
        <tbody>
          {#each SHORTCUTS as [combos, what] (what)}
            <tr>
              <td class="keys">
                {#each combos as combo, i (i)}
                  {#if i > 0}<span class="faint or">or</span>{/if}
                  {#each combo as k, j (j)}{#if j > 0}<span class="faint">+</span>{/if}<kbd class="kbd">{k}</kbd>{/each}
                {/each}
              </td>
              <td>{what}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    {:else}
      <section>
        <NumberingCheck />
      </section>
    {/if}
  </div>
</Modal>

<style>
  .keys :global(.kbd),
  .tones :global(.chip) {
    font-size: var(--fs-sm);
  }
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
  .panel {
    display: flex;
    flex-direction: column;
    gap: 16px;
    min-height: 420px;
  }
  h3 {
    margin: 0;
    font-size: var(--fs-md);
  }
  section {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .p {
    font-size: var(--fs-md);
  }
  .steps {
    margin: 0;
    padding-left: 20px;
    display: flex;
    flex-direction: column;
    gap: 4px;
    font-size: var(--fs-md);
  }
  .tones {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(330px, 1fr));
    gap: 6px 16px;
    font-size: var(--fs-md);
  }
  .tones .chip {
    min-width: 72px;
    justify-content: center;
  }
  table {
    align-self: flex-start;
    border-collapse: collapse;
    font-size: var(--fs-md);
  }
  td {
    padding: 4px 16px 4px 0;
    vertical-align: middle;
  }
  .keys {
    white-space: nowrap;
  }
  .keys :global(.kbd) {
    margin-right: 2px;
  }
  .keys span {
    margin: 0 3px;
  }
  .or {
    font-size: var(--fs-sm);
    margin: 0 6px !important;
  }
  .notes {
    margin: 0;
    padding-left: 18px;
    display: flex;
    flex-direction: column;
    gap: 4px;
    font-size: var(--fs-md);
  }
</style>
