<script lang="ts">
  // On a throttle lever that can be locked to its partner (DeviceDef.pairedLevers): whether the two
  // move together when one is worked on the model with the right mouse button. The same switch is
  // in Settings, under 3D view.
  import { app } from '../app/store.svelte'
</script>

<label class="lock">
  <input
    type="checkbox"
    checked={app.leversLocked}
    onchange={(e) => {
      app.leversLocked = e.currentTarget.checked
      app.savePrefs()
    }}
  />
  <span>
    Levers locked together
    <span class="faint">Right-dragging either lever on the model moves both, as with the lever lock engaged.</span>
  </span>
</label>

<style>
  .lock {
    display: flex;
    align-items: flex-start;
    gap: 8px;
    margin-top: 10px;
    padding: 10px;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--bg-sunken);
    font-size: var(--fs-sm);
    font-weight: 600;
    cursor: pointer;
  }
  .lock input {
    margin-top: 2px;
  }
  .lock span {
    display: flex;
    flex-direction: column;
    gap: 3px;
  }
  .faint {
    font-size: var(--fs-xs);
    font-weight: 400;
    line-height: 1.45;
  }
</style>
