<script lang="ts">
  // "Check your hardware", in Help: which of the model's inputs have been seen live this session,
  // and which inputs the hardware sent that the model does not have, so a wrong button number is
  // easy to spot and report. It used to be the live strip's "Numbering check".
  import { app } from '../app/store.svelte'
  import { describeLive } from './shell-util/live-describe'
  import { chooseControl, frameControl, shellRefs } from './shell-util/interact'
  import { rawInputName } from './shell-util/live'

  const live = app.input
  const seenTotal = $derived(live.seenSummary.reduce((n, s) => n + s.seen, 0))
  const allTotal = $derived(live.seenSummary.reduce((n, s) => n + s.total - s.notReported.length, 0))

  function report(): string {
    const lines = ['ED Sidebinder numbering check']
    for (const s of live.seenSummary) {
      lines.push(`${s.device.name} (${s.device.id}): ${s.seen} of ${s.total} inputs seen`)
      if (s.missing.length) lines.push(`  not seen: ${s.missing.map((m) => `${m.controlName} ${m.input.label} (${m.input.key})`).join('; ')}`)
      if (s.notReported.length) lines.push(`  ${s.notReportedWhy}: ${s.notReported.map((m) => m.input.key).join(', ')}`)
    }
    if (live.unmapped.length) {
      lines.push('Unrecognised inputs (sent by the hardware, matching no control):')
      for (const u of live.unmapped) lines.push(`  ${app.devices.find((d) => d.id === u.device)?.short ?? u.device} ${u.key} (seen ${u.count}×)`)
    }
    return lines.join('\n')
  }

  async function copyReport() {
    try {
      await navigator.clipboard.writeText(report())
      app.toast('success', 'Numbering report copied.')
    } catch {
      app.toast('error', 'Could not copy to the clipboard.')
    }
  }

  /** Show an input that has not been seen yet on the model (Help closes so it can be found). */
  function go(device: string, key: string) {
    const d = describeLive(device, key)
    if (!d.sel) return
    app.dialog = 'none'
    chooseControl(d.sel)
    if (shellRefs.viewer && !shellRefs.viewer.isOnScreen(d.sel)) frameControl(d.sel)
  }
</script>

{#if !live.hotasLive}
  <p class="muted p">
    It needs live input from your stick and throttle.
    {#if live.status.supported}
      <button class="btn small" onclick={() => void live.start()}>Turn on live input</button>
    {/if}
  </p>
{:else}
  <!-- The whole check's count and its actions (they reset or report every device). -->
  <div class="top">
    <p class="muted p">
      Press every button, hat and switch and move every axis: <strong>{seenTotal} of {allTotal}</strong> inputs seen so far
      this session.
    </p>
    <div class="cacts">
      <button type="button" class="btn small" onclick={copyReport} title="Copy a plain-text summary to paste into a bug report">Copy report</button>
      <button type="button" class="btn small ghost" onclick={() => live.resetNumberingCheck()} title="Forget what has been seen, for every device">Start over</button>
    </div>
  </div>
  <div class="check" role="region" aria-label="Check your hardware">
    {#each live.seenSummary as s (s.device.id)}
      <div class="cdev">
        <div class="crow">
          <span class="dshort">{s.device.short}</span>
          <span class="mono">{s.seen} of {s.total - s.notReported.length} inputs seen</span>
          <span class="cbar" aria-hidden="true"><span style:width="{(100 * s.seen) / Math.max(1, s.total)}%"></span></span>
        </div>
        {#if s.missing.length}
          <details>
            <summary class="faint">Not seen yet ({s.missing.length})</summary>
            <div class="chips">
              {#each s.missing as m (m.input.key)}
                <button type="button" class="mchip" title="{m.input.key}: show it on the model" onclick={() => go(s.device.id, m.input.key)}
                  >{m.controlName} <span class="faint">{m.input.label}</span></button
                >
              {/each}
            </div>
          </details>
        {:else}
          <span class="ok">All inputs seen.</span>
        {/if}
        {#if s.notReported.length}
          <p class="notrep faint" title={s.notReported.map((m) => m.input.key).join(', ')}>
            {s.notReported.map((m) => `${m.controlName} ${m.input.label}`).join(', ')}: {s.notReportedWhy}.
          </p>
        {/if}
      </div>
    {/each}
  </div>
  <!-- Rare: only shown when it happens. -->
  {#if live.unmapped.length}
    <div class="unknown" role="status">
      <strong>Unrecognised inputs:</strong>
      {#each live.unmapped as u (`${u.device}:${u.key}`)}
        <span class="warnchip" title="Seen {u.count}× this session">{app.devices.find((d) => d.id === u.device)?.short ?? u.device} · {rawInputName(u.device, u.key)}</span>
      {/each}
      <span class="faint">These match no control in this app, so its button numbering is wrong there. Copy report to send them.</span>
    </div>
  {/if}
{/if}

<style>
  .top {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px 14px;
  }
  .top .p {
    margin: 0;
  }
  .unknown {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 8px;
    padding: 8px 12px;
    border: 1px solid color-mix(in srgb, var(--warn) 40%, transparent);
    border-radius: var(--radius);
    background: color-mix(in srgb, var(--warn) 8%, transparent);
    font-size: var(--fs-sm);
  }
  .p {
    font-size: var(--fs-md);
  }
  .check {
    display: flex;
    flex-wrap: wrap;
    gap: 14px 18px;
    padding: 10px 12px;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--bg-sunken);
    font-size: var(--fs-sm);
  }
  .cdev {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 200px;
    flex: 1;
  }
  .crow {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 10px;
  }
  .dshort {
    font-size: var(--fs-sm);
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--fg-muted);
    flex: none;
  }
  .mono {
    font-family: var(--font-mono);
  }
  .cbar {
    flex: 1;
    min-width: 60px;
    height: 4px;
    border-radius: 2px;
    background: var(--panel);
    overflow: hidden;
  }
  .cbar span {
    display: block;
    height: 100%;
    background: var(--live);
  }
  details summary {
    cursor: pointer;
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    margin-top: 4px;
  }
  .mchip,
  .warnchip {
    padding: 1px 7px;
    border: 1px solid var(--line);
    border-radius: 999px;
    background: transparent;
    color: var(--fg-muted);
    font-size: var(--fs-xs);
    cursor: pointer;
  }
  .mchip:hover {
    border-color: var(--line-strong);
    color: var(--fg);
  }
  .warnchip {
    cursor: default;
    color: var(--warn);
    border-color: color-mix(in srgb, var(--warn) 40%, transparent);
  }
  .ok {
    color: var(--ok);
  }
  .notrep {
    font-size: var(--fs-xs);
    line-height: 14px;
  }
  .cacts {
    display: flex;
    gap: 6px;
  }
</style>
