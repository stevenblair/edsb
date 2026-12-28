// A layout: a complete arrangement of one rig (the stick and throttle, or the keyboard and mouse),
// to be offered as a starting point. It says, for each action it cares about, which inputs of that
// rig trigger it. Applying one replaces that rig's side of the situations it covers and leaves
// every other device alone.
import type { ContextId } from '../catalog/types'
import type { KeyRef, Slot } from '../core/types'
import type { RigId } from '../devices/rigs'

export interface LayoutBinding extends KeyRef {
  /** Inputs that must be held as well. */
  modifiers?: KeyRef[]
  /** The slot's own "hold" flag. */
  hold?: boolean
  /** Button actions: the slot it came from, used again when that slot is free. */
  slot?: Slot
}

export interface LayoutAction {
  /** The rig's triggers for the action: up to two for a button action, one for an axis. */
  binds: LayoutBinding[]
  /** Axis actions: leave unset to keep what the file has. */
  inverted?: boolean
  deadzone?: number
  /** Button actions with a toggle / hold choice: true = toggle. Unset keeps what the file has. */
  toggleOn?: boolean
}

export interface LayoutSource {
  label: string
  url: string
}

export interface Layout {
  id: string
  /** The devices it arranges: the stick and throttle, or the keyboard and mouse. */
  rig: RigId
  name: string
  /** One line for the list. */
  summary: string
  /** A few sentences: the idea behind it and who it suits. */
  description: string
  /** Where the idea comes from. Empty for the user's own. */
  sources: LayoutSource[]
  /** The situations this layout arranges. Others are never touched by it. */
  covers: ContextId[]
  /** Keyed by the action's element name. A covered action that is absent here ends up off the rig. */
  actions: Record<string, LayoutAction>
  /**
   * Options the arrangement relies on (the game's "EnableMenuGroups" for a preset whose face
   * buttons double as modifiers), set where they belong to a situation being arranged.
   */
  settings?: Readonly<Record<string, string>>
  /**
   * Devices of the rig this layout knows nothing about (an Omni Throttle, for one written for
   * another throttle): their bindings are left alone, as those of a device outside the rig.
   */
  leaves?: readonly string[]
}

/** One situation, or every situation the layout covers. */
export type LayoutScope = ContextId | 'all'

/**
 * One action of a game preset's table (layouts/frontier-*.ts): its bindings as the game's file
 * writes them, one string each (any keys held with it first, joined by "+"; " (hold)" at the end
 * for the binding's hold flag). The device comes from the key's prefix: GamePad_, Mouse_, or else
 * the keyboard.
 */
export interface PresetAction {
  /** Button actions: the primary and the secondary binding. */
  p?: string
  s?: string
  /** The action's toggle / hold choice. */
  toggle?: boolean
  /** Axis actions: the axis bound, and its options. */
  axis?: string
  inverted?: boolean
  deadzone?: number
}
