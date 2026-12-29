// The right mouse button on a control in the 3D view operates it (input/manual.ts says how each
// kind of control responds to a press and a drag). This keeps the drag in progress, its timing (a
// click or a held press, a knob's detents one after another) and hands what it asks for to live
// input, which treats it like the device's own report.
import { app } from '../../app/store.svelte'
import { keyId } from '../../core/keys'
import { deviceById } from '../../devices'
import { STECS_VARIANTS } from '../../devices/vkb-stecs'
import { ManualDrag, type ManualOut, type ScreenDir } from '../../input/manual'
import { canMirror } from '../../three/mirror'
import { devParams, diag } from '../../input/desktop'
import type { Selection } from '../../app/store.svelte'
import { shellRefs } from './interact'

interface Drag {
  device: string
  control: string
  d: ManualDrag
  /** The inputs this drag sets: the control's, and a locked partner lever's axis. */
  inputs: string[]
  /** A lever locked to this one (app.leversLocked): its axis takes this one's value. */
  link: { from: string; to: string; keys: Record<string, string> } | null
  last: ManualOut
  /** When the button went down (performance.now()). */
  t0: number
  dx: number
  dy: number
}

let drag: Drag | null = null

/** A pulse (a knob's detent, a click's push) is pressed this long, then let go for GAP_MS. */
const PULSE_MS = 50
const GAP_MS = 30
/** A plain button let go quicker than this stays down until then, so the press is seen. */
const MIN_PRESS_MS = 80
/**
 * Detents waiting to be pulsed. Kept short, so a long or fast drag does not leave the knob turning
 * on after the pointer has stopped: a detent that would overflow it is dropped, a turn back the
 * other way takes a waiting one off instead, and letting go drops what is still waiting.
 */
const MAX_WAITING = 3
let waiting: { device: string; inputs: readonly string[]; control: string; key: string }[] = []
let pulsing = false
/** The input being pulsed right now (drag updates in between keep it held). */
let pulseKey: string | null = null
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now())

function pulse(device: string, inputs: readonly string[], control: string, key: string): void {
  const last = waiting.at(-1)
  if (last && last.control === control && last.key !== key) waiting.pop()
  else if (waiting.length < MAX_WAITING) waiting.push({ device, inputs, control, key })
  if (!pulsing) void runPulses()
}

async function runPulses(): Promise<void> {
  pulsing = true
  while (waiting.length) {
    const p = waiting.shift()!
    // Only the pulsed input is touched: the rest of the control (a switch's position, say) stays
    // as the drag left it.
    pulseKey = p.key
    diag(`pulse ${p.device} ${p.key}`)
    app.input.operate(p.device, [p.key], [p.key], {})
    await wait(PULSE_MS)
    pulseKey = null
    app.input.operate(p.device, [p.key], [], {})
    await wait(GAP_MS)
  }
  pulsing = false
}

/** Axis values with a locked partner lever following this one. */
function linked(g: Drag, axes: Record<string, number>): Record<string, number> {
  return g.link && g.link.from in axes ? { ...axes, [g.link.to]: axes[g.link.from] } : axes
}

/** Held inputs with a locked partner lever in the same zone (reverse, turbo) as this one. */
function linkedHeld(g: Drag, held: readonly string[]): string[] {
  if (!g.link) return [...held]
  const out = [...held]
  for (const k of held) if (g.link.keys[k]) out.push(g.link.keys[k])
  return out
}

function update(g: Drag): void {
  g.last = g.d.at(g.dx, g.dy)
  const held = pulseKey ? [...g.last.held, pulseKey] : g.last.held
  app.input.operate(g.device, g.inputs, linkedHeld(g, held), linked(g, g.last.axes))
  for (const key of g.last.pulses ?? []) pulse(g.device, g.d.inputs, g.control, key)
}

/**
 * A right-button press, drag or release on a control in the 3D view. With the press, `how` says
 * which way the part grabbed goes on screen for each input (ManualTarget.screen).
 */
export function actuate(sel: Selection, phase: 'down' | 'move' | 'up', dx: number, dy: number, how?: { screen?: Readonly<Record<string, ScreenDir>> }): void {
  // A part that only shows a state key (a pad's Guide or Steam button): held while held.
  if (sel.controlId.startsWith('state:')) return actuateState(sel.deviceId, sel.controlId.slice(6), phase)
  if (phase === 'down') {
    if (drag) finish()
    const def = deviceById(sel.deviceId)
    const control = def?.controls.find((c) => c.id === sel.controlId)
    if (!def || !control) return
    const input = app.input
    const d = new ManualDrag(
      {
        def,
        control,
        mirrored: app.rig.leftHanded && canMirror(def),
        bound: (key) => (app.usage.get(keyId({ device: def.id, key }))?.length ?? 0) > 0,
        screen: how?.screen,
      },
      input.poses[def.id]?.axes ?? {},
      input.reports(def.id),
      input.poses[def.id]?.keys,
    )
    // A lever locked to its partner: the partner's axis follows.
    const partnerId = app.leversLocked && def.pairedLevers?.includes(control.id) ? def.pairedLevers.find((id) => id !== control.id) : undefined
    const partner = def.controls.find((c) => c.id === partnerId)
    const fromKey = control.inputs.find((i) => i.type === 'analog')?.key
    const toKey = partner?.inputs.find((i) => i.type === 'analog')?.key
    // Its reverse and turbo zones (DeviceDef.leverZones) are entered together too.
    const ownZ = def.leverZones?.[control.id] ?? {}
    const partnerZ = (partnerId && def.leverZones?.[partnerId]) || {}
    const keys: Record<string, string> = {}
    if (ownZ.reverse && partnerZ.reverse) keys[ownZ.reverse] = partnerZ.reverse
    if (ownZ.turbo && partnerZ.turbo) keys[ownZ.turbo] = partnerZ.turbo
    const link = fromKey && toKey ? { from: fromKey, to: toKey, keys } : null
    const g: Drag = {
      device: def.id,
      control: control.id,
      d,
      inputs: link ? [...d.inputs, link.to, ...Object.values(link.keys)] : d.inputs,
      link,
      last: { held: [], axes: {} },
      t0: now(),
      dx: 0,
      dy: 0,
    }
    drag = g
    const dirs = Object.entries(how?.screen ?? {}).map(([k, v]) => `${k}(${v.x.toFixed(2)},${v.y.toFixed(2)})`)
    diag(`operate ${def.id} ${control.id} (right button)${dirs.length ? ` on screen ${dirs.join(' ')}` : ''}`)
  }
  const g = drag
  if (!g || g.device !== sel.deviceId || g.control !== sel.controlId) return
  if (phase === 'up') return finish()
  g.dx = dx
  g.dy = dy
  update(g)
}

let statePress: { device: string; key: string; t0: number } | null = null

function actuateState(device: string, key: string, phase: 'down' | 'move' | 'up'): void {
  if (!deviceById(device)?.stateKeys || !(key in deviceById(device)!.stateKeys!)) return
  if (phase === 'down') {
    statePress = { device, key, t0: now() }
    diag(`operate ${device} ${key} (right button)`)
    app.input.operate(device, [key], [key], {})
  } else if (phase === 'up' && statePress?.key === key) {
    const ms = now() - statePress.t0
    statePress = null
    const done = () => app.input.operate(device, [key], [], {})
    if (ms < MIN_PRESS_MS) setTimeout(done, MIN_PRESS_MS - ms)
    else done()
  }
}

function finish(): void {
  const g = drag
  drag = null
  if (!g) return
  // Letting go stops the knob: detents still waiting are dropped.
  waiting = waiting.filter((p) => p.control !== g.control || p.device !== g.device)
  const ms = now() - g.t0
  const out = g.d.release(g.last, ms)
  const done = () => app.input.operate(g.device, g.inputs, pulseKey ? [pulseKey] : linkedHeld(g, out.held), linked(g, out.axes))
  // A plain button clicked quickly stays down long enough for the press to be seen.
  if (!g.d.clickable && g.last.held.length && ms < MIN_PRESS_MS) setTimeout(done, MIN_PRESS_MS - ms)
  else done()
  if (out.click) {
    diag(`click ${g.device} ${out.click}`)
    pulse(g.device, g.d.inputs, g.control, out.click)
  }
}

/**
 * Development switch (also EDHOTAS_DEV_PARAMS in the desktop app), through the same path as the
 * pointer: `simoperate=1` holds the stick over to the right (for a window capture);
 * `simoperate=knob` turns the throttle's HDG knob three detents up, lets go, then clicks it;
 * `simoperate=lever` pushes the right throttle lever half way forward, then back into reverse (the
 * left follows while locked); `simoperate=switch` clicks LDG GEAR (it flips), clicks it again (it
 * flips back), drags FLAP two steps the way its lever goes to AUTO on screen, and drags the Slider
 * the way its fin goes towards + on screen; `simoperate=stecs` pushes the lever of the STECS in view
 * forward and presses its START. Each takes the view's directions as a real press does.
 */
export async function startOperateDemo(): Promise<void> {
  const mode = (await devParams()).get('simoperate')
  if (mode !== '1' && mode !== 'knob' && mode !== 'lever' && mode !== 'switch' && mode !== 'omni' && mode !== 'stecs') return
  await wait(2500)
  if (mode === 'switch') {
    const keys = (re: RegExp) => [...(app.input.poses['4098BD64']?.keys ?? [])].filter((k) => re.test(k)).join(',') || 'none'
    const gear = { deviceId: '4098BD64', controlId: 'ldg-gear' }
    for (let n = 1; n <= 2; n++) {
      actuate(gear, 'down', 0, 0, { screen: shellRefs.viewer?.screenDirs(gear) })
      await wait(90)
      actuate(gear, 'up', 0, 0)
      await wait(400)
      diag(`simoperate: LDG GEAR clicked (${n}): keys ${keys(/^Joy_7[34]$/)}`)
    }
    // Dragged 54 px the way `key` moves the part on screen (up the screen where the view gives none).
    const along = async (controlId: string, key: string) => {
      const sel = { deviceId: '4098BD64', controlId }
      const screen = shellRefs.viewer?.screenDirs(sel)
      const t = screen?.[key] ?? { x: 0, y: -1 }
      actuate(sel, 'down', 0, 0, { screen })
      for (let k = 1; k <= 6; k++) {
        await wait(60)
        actuate(sel, 'move', t.x * k * 9, t.y * k * 9)
      }
      actuate(sel, 'up', 0, 0)
      await wait(400)
      return `(${t.x.toFixed(2)}, ${t.y.toFixed(2)})${screen?.[key] ? '' : ' [no direction from the view]'}`
    }
    // Seen as it opens, then from the side.
    for (const [view, target] of [
      ['default view', 'Joy_77'],
      ['side view', 'Joy_79'],
    ] as const) {
      if (view === 'side view') {
        shellRefs.viewer?.setView(90, 25, false)
        await wait(500)
      }
      const f = await along('flap', target)
      diag(`simoperate (${view}): FLAP dragged ${f} towards ${target === 'Joy_77' ? 'AUTO' : 'FULL'}: keys ${keys(/^Joy_7[789]$/)}`)
      const u0 = app.input.poses['4098BD64']?.axes.Joy_UAxis ?? 'none'
      const s = await along('slider', 'Joy_UAxis')
      diag(`simoperate (${view}): Slider dragged ${s} towards +: Joy_UAxis ${u0} -> ${app.input.poses['4098BD64']?.axes.Joy_UAxis}`)
    }
    return
  }
  if (mode === 'lever') {
    const sel = { deviceId: '4098BD64', controlId: 'rh-lever' }
    actuate(sel, 'down', 0, 0)
    for (let k = 1; k <= 5; k++) {
      await wait(60)
      actuate(sel, 'move', 0, -k * 9)
    }
    actuate(sel, 'up', 0, 0)
    await wait(300)
    const a = app.input.poses['4098BD64']?.axes ?? {}
    diag(`simoperate: right lever pushed forward, locked=${app.leversLocked}: RX=${a.Joy_RXAxis} RY=${a.Joy_RYAxis}`)
    // Then back past IDLE into OFF (reverse).
    actuate(sel, 'down', 0, 0)
    actuate(sel, 'move', 0, 200)
    actuate(sel, 'up', 0, 0)
    await wait(300)
    const keys = [...(app.input.poses['4098BD64']?.keys ?? [])].filter((k) => /^Joy_(1|2|112|113)$/.test(k))
    diag(`simoperate: right lever pulled back into reverse: keys ${keys.join(',')}`)
    return
  }
  if (mode === 'stecs') {
    // The STECS in view (`device=231D0138`): its lever pushed forward and left there, then START clicked.
    const def = app.devices.find((d) => STECS_VARIANTS[d.id])
    if (!def) return diag('simoperate: no STECS in view')
    const lever = def.controls.find((c) => c.kind === 'lever')!
    const sel = { deviceId: def.id, controlId: lever.id }
    actuate(sel, 'down', 0, 0)
    for (let k = 1; k <= 5; k++) {
      await wait(60)
      actuate(sel, 'move', 0, -k * 9)
    }
    actuate(sel, 'up', 0, 0)
    await wait(300)
    const axes = app.input.poses[def.id]?.axes ?? {}
    diag(`simoperate: ${def.name}: ${lever.name} pushed forward: ${JSON.stringify(axes)}`)
    const start = { deviceId: def.id, controlId: 'start' }
    actuate(start, 'down', 0, 0)
    await wait(200)
    diag(`simoperate: START held: keys ${[...(app.input.poses[def.id]?.keys ?? [])].join(',')}`)
    actuate(start, 'up', 0, 0)
    return
  }
  if (mode === 'knob') {
    const sel = { deviceId: '4098BD64', controlId: 'hdg' }
    actuate(sel, 'down', 0, 0)
    for (let k = 1; k <= 6; k++) {
      await wait(60)
      actuate(sel, 'move', 0, -k * 9)
    }
    await wait(600)
    actuate(sel, 'up', 0, 0)
    diag('simoperate: HDG knob turned up and let go')
    await wait(500)
    actuate(sel, 'down', 0, 0)
    await wait(90)
    actuate(sel, 'up', 0, 0)
    diag('simoperate: HDG knob clicked')
    return
  }
  // The Omni Throttle in view (`omni=left`) is worked instead of the stick with `simoperate=omni`.
  const omni = mode === 'omni' ? app.devices.find((d) => d.place === 'throttle') : undefined
  const sel = { deviceId: omni?.id ?? '231D0200', controlId: 'stick-xy' }
  actuate(sel, 'down', 0, 0)
  for (let k = 1; k <= 8; k++) {
    await wait(60)
    actuate(sel, 'move', k * 8, -k * 3)
  }
  diag(`simoperate: ${omni ? 'omni throttle' : 'stick'} held over to the right`)
}
