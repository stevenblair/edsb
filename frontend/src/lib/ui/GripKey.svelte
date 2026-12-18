<script lang="ts">
  // A Steam Controller grip button (L4, L5, R4, R5). The game cannot see it: Steam sends a keyboard
  // key for it, and actions put on the grip are bound to that key. Shows which key, lets the player
  // pick another (the grip's actions move with it), and says what to set in Steam to match.
  import { app } from '../app/store.svelte'
  import { keyId } from '../core'
  import { keyboard } from '../devices/keyboard'
  import { GRIPS, type GripId } from '../devices/steam-controller-2'
  import { KEYBOARD_DEVICE } from '../input/kbm-keys'

  let { id }: { id: GripId } = $props()

  const name = $derived(GRIPS.find((g) => g.id === id)?.name ?? id.toUpperCase())
  const key = $derived(app.gripKey(id))
  /** The keyboard's keys, by the names printed on them. */
  const keys = keyboard.controls.flatMap((c) => c.inputs.filter((i) => i.type === 'digital').map((i) => ({ key: i.key, name: c.name })))
  const keyName = $derived(keys.find((k) => k.key === key)?.name ?? key)
  /** Keys another grip sends already. */
  const taken = $derived(new Map(GRIPS.filter((g) => g.id !== id).map((g) => [app.gripKey(g.id), g.name])))
  const usedOnKeyboard = (k: string) => (app.usage.get(keyId({ device: KEYBOARD_DEVICE, key: k }))?.length ?? 0) > 0

  function change(e: Event) {
    app.setGripKey(id, (e.currentTarget as HTMLSelectElement).value)
  }
</script>

<div class="grip">
  <label class="row">
    <span>Steam sends</span>
    <select class="input" value={key} onchange={change} aria-label="The keyboard key Steam sends for {name}">
      {#each keys as k (k.key)}
        <option value={k.key} disabled={taken.has(k.key)}>
          {k.name}{taken.has(k.key) ? ` (${taken.get(k.key)})` : k.key !== key && usedOnKeyboard(k.key) ? ' (bound)' : ''}
        </option>
      {/each}
    </select>
  </label>
  <p class="faint">
    The game cannot see {name} itself: actions put on it here are bound to the keyboard key <strong>{keyName}</strong>. In Steam,
    open Elite Dangerous's controller layout and set {name} to the keyboard key {keyName}.
  </p>
</div>

<style>
  .grip {
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin-top: 10px;
    padding: 10px;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--bg-sunken);
    font-size: var(--fs-sm);
  }
  .row {
    display: flex;
    align-items: center;
    gap: 8px;
    font-weight: 600;
  }
  .row select {
    width: auto;
    min-width: 8em;
  }
  p {
    margin: 0;
    font-size: var(--fs-xs);
    line-height: 1.45;
  }
</style>
