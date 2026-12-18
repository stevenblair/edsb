<script lang="ts">
  import { onMount } from 'svelte'
  import HardwareView from '../src/lib/three/HardwareView.svelte'
  import { buildPlaceholderModel } from '../src/lib/three/placeholder'
  import type { DeviceDef } from '../src/lib/devices/types'
  import type { ControlLabel, DeviceModel } from '../src/lib/three/types'
  import { fakeStick, fakeThrottle, sampleLabels } from './viewer-fixtures'
  import { LiveInput } from '../src/lib/input/live.svelte'
  import { SimSource } from '../src/lib/input/sim'
  import { simFreeze } from '../src/lib/input/index'
  import { getShipModel } from '../src/lib/three/ship'
  import { readShipControls, shipPlan } from '../src/lib/ship/controls'
  import { parseBinds } from '../src/lib/core'
  import sampleBinds from '../src/assets/sample.binds?raw'

  type Mode = 'bound' | 'all' | 'selected' | 'none'
  type Sel = { deviceId: string; controlId: string }

  const q = new URLSearchParams(location.search)
  const many = q.get('many') === '1'
  // auto | real | placeholder (fake defs) | placeholder-real (real defs, placeholder models)
  const want = q.get('model') ?? 'auto'
  // `siminput=1` (+ `simfreeze=<n>`): the app's simulator drives the models through the same
  // LiveInput pipeline as the app; window.__simInput controls it.
  const sim = q.get('siminput') === '1' ? new LiveInput() : null
  // The ship beyond the devices (`ship=0` hides it), flown by the simulator through the sample bindings.
  const shipOn = q.get('ship') !== '0'
  const plan = shipOn ? shipPlan(parseBinds(sampleBinds)) : null
  const shipControls = $derived(plan && sim?.live ? readShipControls(plan, sim.poses) : null)

  let devices: { def: DeviceDef; model: DeviceModel }[] = $state([])
  let labels: ControlLabel[] = $state([])
  let labelMode: Mode = $state((q.get('labels') as Mode) || 'bound')
  let selected: Sel | null = $state(null)
  let hovered: Sel | null = $state(null)
  let focus = $state('all')
  let source = $state('')
  let snapUrl = $state('')
  let view: ReturnType<typeof HardwareView> | undefined = $state()
  const log: string[] = $state([])

  // Optional real files, written by other agents; globbed so the harness builds without them.
  const realModels = import.meta.glob<Record<string, () => DeviceModel>>(['../src/lib/three/stick.ts', '../src/lib/three/throttle.ts'])
  const realDefs = import.meta.glob<Record<string, DeviceDef>>([
    '../src/lib/devices/vkb-gladiator-evo.ts',
    '../src/lib/devices/winwing-orion2-f15ex.ts',
  ])

  async function tryReal(defPath: string, modelPath: string, fn: string): Promise<{ def: DeviceDef; model: DeviceModel } | null> {
    if (want === 'placeholder') return null
    try {
      const dl = realDefs[defPath]
      if (!dl) return null
      const dm = await dl()
      const def = Object.values(dm).find((v) => v && typeof v === 'object' && 'controls' in v) as DeviceDef | undefined
      if (!def) return null
      const ml = want === 'placeholder-real' ? undefined : realModels[modelPath]
      if (ml) {
        const mm = await ml()
        const build = mm[fn]
        if (typeof build === 'function') {
          try {
            return { def, model: build() }
          } catch (err) {
            log.push(`real ${fn} failed: ${(err as Error).message}; using a placeholder for the real def`)
          }
        }
      }
      return { def, model: buildPlaceholderModel(def) }
    } catch (err) {
      log.push(`real ${fn} failed: ${(err as Error).message}`)
      console.error(err)
      return null
    }
  }

  onMount(() => {
    let disposed = false
    ;(async () => {
      let throttle = many ? null : await tryReal('../src/lib/devices/winwing-orion2-f15ex.ts', '../src/lib/three/throttle.ts', 'buildThrottleModel')
      let stick = await tryReal('../src/lib/devices/vkb-gladiator-evo.ts', '../src/lib/three/stick.ts', 'buildStickModel')
      const src: string[] = []
      if (!throttle) {
        const def = fakeThrottle(many)
        throttle = { def, model: buildPlaceholderModel(def) }
        src.push('throttle: placeholder')
      } else src.push(`throttle: ${throttle.model.object.name || 'real'}`)
      if (!stick) {
        const def = fakeStick()
        stick = { def, model: buildPlaceholderModel(def) }
        src.push('stick: placeholder')
      } else src.push(`stick: ${stick.model.object.name || 'real'}`)
      if (disposed) return
      if (sim) {
        await sim.init(new SimSource(simFreeze(location.search)))
        src.push(`siminput: ${typeof stick.model.setInput === 'function' ? 'stick rig' : 'stick static'}, ${typeof throttle.model.setInput === 'function' ? 'throttle rig' : 'throttle static'}`)
      }
      source = src.join(' · ')
      devices = [stick, throttle]
      labels = [
        ...sampleLabels(stick.def, 13, many),
        ...sampleLabels(throttle.def, 12, many),
      ]
      const sel = q.get('sel')
      if (sel) {
        const d = devices.find((d) => d.def.controls.some((c) => c.id === sel))
        if (d) selected = { deviceId: d.def.id, controlId: sel }
      }
      const f = q.get('focus')
      if (f) focus = f === 'stick' ? stick.def.id : f === 'throttle' ? throttle.def.id : f
      const az = q.get('az')
      const el = q.get('el')
      if (az !== null || el !== null)
        requestAnimationFrame(() => view?.setView(Number(az ?? -18), Number(el ?? 30), false))
      // `frame=<controlId>`: a close camera on one control (after the view preset above).
      const fr = q.get('frame')
      const frDev = fr ? devices.find((d) => d.def.controls.some((c) => c.id === fr)) : undefined
      if (fr && frDev) setTimeout(() => view?.frameControl({ deviceId: frDev.def.id, controlId: fr }), 50)
      if (q.get('snap') === '1')
        setTimeout(async () => {
          const blob = await view!.snapshot()
          snapUrl = URL.createObjectURL(blob)
        }, 1500)
    })()
    return () => {
      disposed = true
      sim?.dispose()
      for (const d of devices) d.model.dispose()
    }
  })
</script>

<div class="wrap">
  {#if devices.length}
    <HardwareView
      bind:this={view}
      {devices}
      {labels}
      {selected}
      bind:hovered
      bind:labelMode
      {focus}
      live={sim?.live ? sim.controls : []}
      held={sim?.live ? sim.heldControls : []}
      inputs={sim?.live ? sim.poses : undefined}
      shipModel={shipOn ? getShipModel() : null}
      ship={shipControls}
      onselect={(s) => (selected = s)}
    />
  {/if}
  <div class="info">
    {source}{selected ? ` · selected ${selected.controlId}` : ''}{hovered ? ` · hover ${hovered.controlId}` : ''}
    {#each log as l, i (i)}<div class="err">{l}</div>{/each}
  </div>
  {#if snapUrl}
    <img class="snap" src={snapUrl} alt="snapshot" />
  {/if}
</div>

<style>
  .wrap {
    position: fixed;
    inset: 0;
  }
  .info {
    position: absolute;
    left: 50%;
    transform: translateX(-50%);
    bottom: 6px;
    white-space: nowrap;
    font: 11px var(--font-mono);
    color: var(--fg-faint);
    pointer-events: none;
  }
  .err {
    color: var(--danger);
  }
  .snap {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    z-index: 100;
    background: #f0f;
  }
</style>
