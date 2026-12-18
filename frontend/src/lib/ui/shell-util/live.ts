// What a physical press does in the app: completes "pick a control" mode with that exact input,
// or (follow mode) selects the pressed control. Pressing never binds anything outside assign mode.
import { app } from '../../app/store.svelte'
import { actionMeta } from '../../catalog'
import { describeKey } from '../../core'
import { deviceById, hardwareNameWithDevice, resolveInput } from '../../devices'
import { liveInput, type LivePress } from '../../input/live.svelte'
import { pickForAction } from '../../input/assign'
import { chooseControl, frameControl, shellRefs } from './interact'
import { isTypingTarget } from './misc'

let lastToast = 0
function quietToast(text: string): void {
  const t = Date.now()
  if (t - lastToast < 1500) return
  lastToast = t
  app.toast('info', text)
}

/** "Throttle · button 63" for keys that are not on the model, else the hardware name. */
export function liveInputName(device: string, key: string): string {
  return hardwareNameWithDevice({ device, key }) ?? `${deviceById(device)?.short ?? device} · ${rawInputName(device, key)}`
}

/** "button 63", "POV1 Up", "X axis": how to name an input the model does not know. */
export function rawInputName(device: string, key: string): string {
  return describeKey({ device, key }).replace(/^Joy (\d+)$/, 'button $1')
}

function assignByPress(presses: LivePress[]): void {
  const a = app.assigning
  if (!a) return
  const meta = actionMeta(a.action)
  const pick = pickForAction(presses, meta.kind)
  if (pick) {
    const r = resolveInput({ device: pick.press.device, key: pick.key })
    if (!r) {
      quietToast(`${liveInputName(pick.press.device, pick.press.key)} is not on the model, so it cannot be assigned here.`)
      return
    }
    // Only what is in view can be shown as selected (a stick button pressed while the keyboard is up still binds).
    if (app.rig.has(r.device.id)) app.select({ deviceId: r.device.id, controlId: r.control.id })
    app.completeAssign({ device: pick.press.device, key: pick.key })
    return
  }
  const p = presses[presses.length - 1]
  if (meta.kind === 'axis' && p.kind !== 'axis' && !p.released)
    quietToast(`${meta.label} needs an axis. Move a stick, lever, wheel or slider well past half way.`)
}

function follow(presses: LivePress[]): void {
  if (!liveInput.follow || app.picking || app.dialog !== 'none') return
  // Never pull the rug from under someone typing (a deadzone value, a search).
  const el = typeof document !== 'undefined' ? document.activeElement : null
  if (isTypingTarget(el) && !(el as HTMLInputElement).type?.match(/search/)) return
  for (let i = presses.length - 1; i >= 0; i--) {
    const p = presses[i]
    const r = resolveInput({ device: p.device, key: p.key })
    // A device that is not in view has nothing to select.
    if (!r || !app.rig.has(r.device.id)) continue
    const sel = { deviceId: r.device.id, controlId: r.control.id }
    const cur = app.selection
    const same = cur?.deviceId === sel.deviceId && cur.controlId === sel.controlId
    // An axis moving at the same time as the selected control (the two levers pushed together)
    // does not take the selection while the selected one is still moving: it would flick between them.
    if (!same && p.kind === 'axis' && cur && liveInput.isControlActive(cur.deviceId, cur.controlId)) return
    if (!same) chooseControl(sel)
    // Frame only when it is out of sight: no camera whiplash for every press.
    if (shellRefs.viewer && !shellRefs.viewer.isOnScreen(sel)) frameControl(sel)
    return
  }
}

export function handleLivePresses(presses: LivePress[]): void {
  if (app.status !== 'ready' || !presses.length) return
  if (app.assigning) assignByPress(presses)
  else follow(presses)
}

/** Start live input (resuming if it was left on) and wire presses into the app. */
export function installLiveInput(): () => void {
  void liveInput.init()
  return liveInput.onPress(handleLivePresses)
}
