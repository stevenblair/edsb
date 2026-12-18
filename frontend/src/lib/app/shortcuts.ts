// Global keyboard shortcuts: one window listener. Ignored while typing in a field (except Esc),
// and never steals the 3D viewer's own keys (arrows, +/-, F) while it has focus. The View menu's
// keys (P, 1-4, 0, I) work everywhere.
import { app } from './store.svelte'
import { isTypingTarget } from '../ui/shell-util/misc'
import { focusActionSearch, shellRefs } from '../ui/shell-util/interact'
import { viewCommandFor } from '../three/viewer/view-keys'

function inViewer(t: EventTarget | null): boolean {
  return t instanceof Element && !!t.closest('.hv')
}

/** Esc: cancel assign mode, then close the picker, then turn down a fill-in offer, then stop a layout preview, then clear the selection. Returns true if it did something. */
export function escapeStep(): boolean {
  if (app.assigning) {
    app.cancelAssign()
    return true
  }
  if (app.picking) {
    app.picking = null
    return true
  }
  if (app.relatedOffer) {
    app.dismissRelated()
    return true
  }
  if (app.layoutChoice) {
    app.cancelLayoutPreview()
    return true
  }
  if (app.selection) {
    app.select(null)
    return true
  }
  return false
}

function onKey(e: KeyboardEvent): void {
  // The viewer handles Esc itself (clears the selection) but cannot know about assign mode.
  if (e.key === 'Escape' && e.defaultPrevented && inViewer(e.target) && app.assigning) {
    app.cancelAssign()
    return
  }
  if (e.defaultPrevented || e.isComposing) return
  // A modal dialog handles its own keys.
  if (app.dialog !== 'none' || document.querySelector('dialog[open]')) return
  if (app.status !== 'ready') return
  const typing = isTypingTarget(e.target)
  const ctrl = e.ctrlKey || e.metaKey
  const k = e.key.toLowerCase()

  if (e.key === 'Escape') {
    // In a text field, the first Esc only leaves the field (unless a picker owns it).
    if (typing && !app.picking && !app.assigning) {
      ;(e.target as HTMLElement).blur()
      return
    }
    if (escapeStep()) e.preventDefault()
    return
  }
  if (ctrl && !e.altKey) {
    if (k === 'z' && !e.shiftKey) {
      if (typing) return
      e.preventDefault()
      app.undo()
    } else if ((k === 'y' && !e.shiftKey) || (k === 'z' && e.shiftKey)) {
      if (typing) return
      e.preventDefault()
      app.redo()
    } else if (k === 's') {
      e.preventDefault()
      if (app.dirty) app.dialog = 'apply'
      else app.toast('info', 'No changes to apply yet.')
    } else if (k === 'b') {
      e.preventDefault()
      app.dialog = 'backups'
    } else if (k === 'f') {
      e.preventDefault()
      void focusActionSearch()
    }
    return
  }
  if (typing || e.altKey) return
  // Keys typed into an open menu are the menu's (the View menu picks its own items by key).
  if (e.target instanceof Element && e.target.closest('[role="menu"]')) return
  if (e.key === '/' && !inViewer(e.target)) {
    e.preventDefault()
    void focusActionSearch()
  } else if (e.key === '?') {
    e.preventDefault()
    app.dialog = 'help'
  } else if (viewCommandFor(e)) {
    // The View menu's commands by their keys (P, 1-4, 0, I: view-keys.ts), wherever the focus is.
    e.preventDefault()
    shellRefs.viewer?.viewCommand(viewCommandFor(e)!)
  } else if (k === 'f' && !e.shiftKey) {
    // Frame the selected control, or the devices in view; the 3D view handles F itself when it
    // has the focus.
    e.preventDefault()
    if (app.selection) shellRefs.viewer?.frameControl(app.selection)
    else shellRefs.viewer?.frame()
  }
}

/** Install the listener; returns the remover. */
export function installShortcuts(): () => void {
  window.addEventListener('keydown', onKey)
  return () => window.removeEventListener('keydown', onKey)
}
