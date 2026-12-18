// Shell-wide interactions shared by the viewport, the control list, the inspector and shortcuts.
import { tick } from 'svelte'
import { app, type Selection } from '../../app/store.svelte'
import { actionMeta } from '../../catalog'
import { deviceById } from '../../devices'
import type HardwareView from '../../three/HardwareView.svelte'
import { compatibleTargets } from './controls'

/** The mounted 3D viewer (set by the viewport), for framing and snapshots. */
export const shellRefs: { viewer: HardwareView | null } = { viewer: null }

/**
 * The user pointed at a control (3D view, list, gamepad). In assign mode a control with exactly one
 * fitting input completes the assignment at once; otherwise the control is selected so the user can
 * pick the input in the inspector.
 */
export function chooseControl(sel: Selection | null): void {
  if (!sel) {
    if (!app.assigning) {
      app.picking = null
      app.select(null)
    }
    return
  }
  const a = app.assigning
  if (a) {
    const control = deviceById(sel.deviceId)?.controls.find((c) => c.id === sel.controlId)
    if (control) {
      const targets = compatibleTargets(control, actionMeta(a.action).kind)
      if (targets.length === 1) {
        app.select(sel)
        app.completeAssign({ device: sel.deviceId, key: targets[0].key })
        return
      }
      if (targets.length === 0) {
        app.toast('info', `${control.name} cannot take ${actionMeta(a.action).label}. Pick another control.`)
        return
      }
    }
  }
  if (app.picking && (app.picking.deviceId !== sel.deviceId || !sameControl(app.selection, sel))) app.picking = null
  app.select(sel)
}

function sameControl(a: Selection | null, b: Selection | null): boolean {
  return !!a && !!b && a.deviceId === b.deviceId && a.controlId === b.controlId
}

/** Switch to the actions tab and put the cursor in its search box. */
export async function focusActionSearch(): Promise<void> {
  showSidePanel()
  app.sideTab = 'actions'
  await tick()
  const box = document.querySelector<HTMLInputElement>(
    '#actions-search, #side-panel-actions input[type="search"], #side-panel-actions input[type="text"], #side-panel-actions input:not([type])',
  )
  box?.focus()
  box?.select()
}

/** Unfold the left side panel if it was folded away (remembered). */
export function showSidePanel(): void {
  if (app.sideOpen) return
  app.sideOpen = true
  app.savePrefs()
}

/** Bring the right (details) panel back after it was folded away. */
export function showDetailsPanel(): void {
  if (app.detailsOpen) return
  app.detailsOpen = true
  app.savePrefs()
}

/**
 * "Start from a layout": whole arrangements of the stick and throttle. Shown in the left side
 * panel, where choosing one previews it; the panel returns to its tabs when done.
 */
export function startFromLayout(): void {
  showSidePanel()
  app.openLayouts()
}

/** Frame a control in the 3D view. */
export function frameControl(sel: Selection): void {
  shellRefs.viewer?.frameControl(sel)
}
