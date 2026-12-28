// Layouts to start from, for the rig in view. The stick and throttle: the arrangement this app was
// built around and the recommended ones (data.ts). The keyboard and mouse: the game's own preset
// (frontier-kbm.ts). The game controller: the game's two presets for it (frontier-pad.ts). For
// each, the file as it was opened. See types.ts for what a layout is and engine.ts for how one is
// applied.
import { CONTEXTS } from '../catalog'
import { parseBinds } from '../core'
import type { BindingsDoc } from '../core/types'
import { ALTERNATES } from '../devices'
import { rigById, type RigId } from '../devices/rigs'
import sampleBinds from '../../assets/sample.binds?raw'
import { RECOMMENDED } from './data'
import { layoutFromDoc } from './engine'
import { FRONTIER_KBM } from './frontier-kbm'
import { FRONTIER_PAD, FRONTIER_PAD_CONTEXT } from './frontier-pad'
import type { Layout, LayoutAction, LayoutBinding, PresetAction } from './types'

export type { Layout, LayoutAction, LayoutBinding, LayoutScope, LayoutSource } from './types'
export { applyLayout, inputChanges, layoutFromDoc, onRig, scopeContexts, type ApplyResult, type InputChange, type Skipped } from './engine'

/** Id of the layout captured from the file as it was opened (one for each rig). */
export const OPENED_ID = 'opened'
/** Id of the layout this app was built around. */
export const ORIGINAL_ID = 'original'
/** Id of the game's own keyboard and mouse preset. */
export const FRONTIER_KBM_ID = 'frontier-kbm'
/** Id of the game's own preset for a game controller on a PC ("Control Pad Default"). */
export const FRONTIER_PAD_ID = 'frontier-pad'
/** Id of the game's console layout for a game controller ("Default Context"). */
export const FRONTIER_PAD_CONTEXT_ID = 'frontier-pad-context'

let original: Layout | null = null

/** The author's own arrangement, as in the bundled sample bindings: always one of the choices. */
export function originalLayout(): Layout {
  return (original ??= {
    ...layoutFromDoc(
      parseBinds(sampleBinds),
      {
        id: ORIGINAL_ID,
        name: 'Original layout',
        summary: 'The arrangement this app was built around.',
        description:
          'The author’s own bindings for this stick and throttle, exactly as in the sample this app ships with: flight on the stick, thrusters on the throttle’s front hat and TDC, power on the three encoders, the gear lever for the landing gear. Choose it to go back to the default at any time.',
      },
      'hotas',
    ),
    leaves: ALTERNATES.map((d) => d.id),
  })
}

/** What is in the file now, before any unsaved edits: lets any situation be put back as it was. */
export function openedLayout(base: BindingsDoc, rig: RigId = 'hotas'): Layout {
  const layout = layoutFromDoc(
    base,
    {
      id: OPENED_ID,
      name: 'Your file as opened',
      summary: `Your ${rigById(rig).phrase} bindings as they are on disk.`,
      description: 'Exactly what your bindings file had when it was opened (or last applied). Choose it to put one situation, or everything, back the way it was.',
    },
    rig,
  )
  // The options this rig's presets change come back too.
  const settings: Record<string, string> = {}
  for (const l of builtinLayouts(rig))
    for (const name of Object.keys(l.settings ?? {})) {
      const st = base.actions[name]
      if (st?.kind === 'setting') settings[name] = st.value
    }
  return Object.keys(settings).length ? { ...layout, settings } : layout
}

/** The device a preset table's key belongs to, by its prefix: GamePad_, Mouse_ or (else) the keyboard. */
function presetDevice(key: string): string {
  if (/^(Pos_|Neg_)?GamePad_/.test(key)) return 'GamePad'
  if (/^(Pos_|Neg_)?Mouse_/.test(key)) return 'Mouse'
  return 'Keyboard'
}

/** One binding of a preset table: "Key_LeftControl+Key_LeftAlt+Key_Space", " (hold)" at the end for the hold flag. */
export function presetBinding(spec: string): LayoutBinding {
  const hold = spec.endsWith(' (hold)')
  const keys = (hold ? spec.slice(0, -' (hold)'.length) : spec).split('+')
  const ref = (key: string) => ({ device: presetDevice(key), key })
  const b: LayoutBinding = ref(keys[keys.length - 1])
  if (keys.length > 1) b.modifiers = keys.slice(0, -1).map(ref)
  if (hold) b.hold = true
  return b
}

/** A game preset's table (frontier-kbm.ts, frontier-pad.ts) as a layout of one rig, covering every situation. */
function presetLayout(meta: Pick<Layout, 'id' | 'rig' | 'name' | 'summary' | 'description'>, table: Record<string, PresetAction>): Layout {
  const actions: Record<string, LayoutAction> = {}
  for (const [name, a] of Object.entries(table)) {
    const binds: LayoutBinding[] = []
    if (a.axis) binds.push(presetBinding(a.axis))
    if (a.p) binds.push({ ...presetBinding(a.p), slot: 'primary' })
    if (a.s) binds.push({ ...presetBinding(a.s), slot: 'secondary' })
    const act: LayoutAction = { binds }
    if (a.toggle !== undefined) act.toggleOn = a.toggle
    if (a.inverted !== undefined) act.inverted = a.inverted
    if (a.deadzone !== undefined) act.deadzone = a.deadzone
    actions[name] = act
  }
  return { ...meta, sources: [], covers: CONTEXTS.map((c) => c.id), actions }
}

let frontierKbm: Layout | null = null

/** The game's own keyboard and mouse preset, in every situation. */
export function frontierKbmLayout(): Layout {
  return (frontierKbm ??= presetLayout(
    {
      id: FRONTIER_KBM_ID,
      rig: 'kbm',
      name: 'Frontier default',
      summary: 'The game’s own keyboard and mouse preset.',
      description:
        'Elite’s own keyboard and mouse bindings, as the game ships them (its KeyboardMouseOnly preset), in every situation: throttle up and down on W and S, yaw on A and D, thrusters on Q, E, R and F, all stop on X, boost on Tab and fire on the mouse buttons. How the mouse itself flies the ship is set by the game’s Mouse X-axis and Y-axis options, which are not bindings and stay as they are.',
    },
    FRONTIER_KBM,
  ))
}

let frontierPad: Layout | null = null
let frontierPadContext: Layout | null = null

/**
 * The game's menu groups option, which lets a face button do its own action when tapped and act as
 * a modifier when held: on in the console layout, off in the PC preset (as the game ships them).
 */
const MENU_GROUPS = (on: boolean) => ({ EnableMenuGroups: on ? '1' : '0', EnableMenuGroupsSRV: on ? '1' : '0' })

/** The game's own preset for a game controller on a PC: the pad with a keyboard beside it. */
export function frontierPadLayout(): Layout {
  return (frontierPad ??= {
    ...presetLayout(
      {
        id: FRONTIER_PAD_ID,
        rig: 'pad',
        name: 'Control pad default',
        summary: 'The game’s own controller preset for a PC, with a keyboard beside it.',
        description:
          'Elite’s “Control Pad Default” preset, as the game ships it: roll and pitch on the left stick, sideways and up-down thrust on the right, fire on the triggers, throttle up and down on the bumpers, boost on B, target ahead on Y, the next fire group on A and power on the D-pad. Like the game’s preset it leaves some ship functions off the pad, for the keyboard: landing gear, cargo scoop, flight assist, the maps, supercruise and the jump.',
      },
      FRONTIER_PAD,
    ),
    settings: MENU_GROUPS(false),
  })
}

/** The game's console layout for a game controller: everything on the pad. */
export function frontierPadContextLayout(): Layout {
  return (frontierPadContext ??= {
    ...presetLayout(
      {
        id: FRONTIER_PAD_CONTEXT_ID,
        rig: 'pad',
        name: 'Default context',
        summary: 'The game’s console layout: everything on the pad.',
        description:
          'Elite’s “Default Context” preset, its layout on the consoles: roll and pitch on the left stick, yaw and up-down thrust on the right, fire on the triggers, throttle on the bumpers. Each face button does one thing when tapped and more when held with the D-pad or a bumper: A for targets, X for hardpoints, panels and fire groups, Y for the jump, supercruise and the maps, B for boost and the ship (landing gear, cargo scoop, lights, flight assist). It turns on the game’s menu groups option, which makes that tap-or-hold work.',
      },
      FRONTIER_PAD_CONTEXT,
    ),
    settings: MENU_GROUPS(true),
  })
}

/** The built-in choices for a rig: for the stick and throttle the original first, then the recommended ones. */
export function builtinLayouts(rig: RigId = 'hotas'): Layout[] {
  if (rig === 'kbm') return [frontierKbmLayout()]
  if (rig === 'pad') return [frontierPadLayout(), frontierPadContextLayout()]
  // The Steam Controller is the same GamePad to the game (Steam Input): the same presets.
  if (rig === 'steam') return [frontierPadLayout(), frontierPadContextLayout()].map((l) => ({ ...l, rig }))
  return [originalLayout(), ...RECOMMENDED]
}
