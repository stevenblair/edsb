// Starting and stopping the keyboard and mouse capture from the shell (the button over the 3D
// view and the switch in the top bar share this).
import { app } from '../../app/store.svelte'
import { liveInput } from '../../input/live.svelte'
import { createKbmSim } from '../../input/kbm-sim'

/** The 3D view's element: the pointer is locked to it while the keyboard and mouse are captured. */
function viewHost(): HTMLElement | null {
  return typeof document === 'undefined' ? null : document.querySelector<HTMLElement>('.vp .hv')
}

/**
 * Capture the keyboard and mouse as live input. Must run inside a click or key handler: the
 * browser only locks the pointer on the player's own action. Esc releases.
 */
export function beginKbmCapture(): void {
  if (liveInput.kbmOn) return
  const host = viewHost()
  // Nothing in the page keeps the focus: no button to re-trigger, no field to type into.
  ;(document.activeElement as HTMLElement | null)?.blur?.()
  host?.focus({ preventScroll: true })
  void liveInput.startKbm({ lockTarget: host }).then(() => {
    if (liveInput.kbm === 'keys') app.toast('info', 'The browser kept hold of the mouse, so only the keyboard is being read. Press Esc to release it.')
  })
}

/**
 * The scripted keyboard and mouse (`?simkbm=1`, `?simkbm=hold`): plays into the live pipeline as a
 * capture would, without reading the player's own keyboard and mouse.
 */
export async function startKbmDemo(hold: boolean): Promise<void> {
  const sim = createKbmSim(hold)
  await liveInput.startKbm({ source: sim.capture, lockTarget: sim.view })
  if (liveInput.kbmOn) sim.play()
}

export function toggleKbmCapture(): void {
  if (liveInput.kbmOn) liveInput.stopKbm()
  else beginKbmCapture()
}
