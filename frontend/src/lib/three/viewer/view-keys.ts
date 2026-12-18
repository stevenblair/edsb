// Keyboard shortcuts of the 3D view's View menu: shown beside each item, they work from anywhere
// in the app (app/shortcuts.ts) and while the menu is open (it picks the item). Plain keys, so
// they give way to typing in a field and to the keyboard as live input.

/** The View menu's commands: the camera positions, zoom to fit and save as image. */
export type ViewCommand = 'pilot' | 'front' | 'top' | 'left' | 'right' | 'fit' | 'save'

/** The key for each command, as shown in the menu (upper case for a letter). */
export const VIEW_KEYS: Record<ViewCommand, string> = {
  // The default (pilot's seat) view: also its own button beside the View menu.
  pilot: 'D',
  front: '1',
  top: '2',
  left: '3',
  right: '4',
  // Not F: F frames the selected control when there is one, "Zoom to fit" always every device.
  fit: '0',
  save: 'I',
}

/** The command a key press asks for, if any (no modifiers; letters either case). */
export function viewCommandFor(e: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey'>): ViewCommand | null {
  if (e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1) return null
  const k = e.key.toUpperCase()
  for (const [cmd, key] of Object.entries(VIEW_KEYS) as [ViewCommand, string][]) if (key === k) return cmd
  return null
}
