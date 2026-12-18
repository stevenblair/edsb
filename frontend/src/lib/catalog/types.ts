// Contract for the catalogue of everything Elite Dangerous lets you bind.
import type { ActionKind } from '../core/types'

/**
 * A game situation in which a set of bindings is live. Two actions only conflict on the same
 * input if they share a context. Keep this list small and meaningful to a player.
 */
export type ContextId =
  | 'ship' // flying the ship (normal space and supercruise)
  | 'landing' // landing-gear-down overrides
  | 'srv' // driving the SRV
  | 'fighter' // fighter / crew orders
  | 'multicrew' // multicrew gunner / helm
  | 'onfoot' // Odyssey on-foot
  | 'ui' // panels and menus (interface mode)
  | 'headlook' // headlook mode
  | 'galmap' // galaxy / system map
  | 'fss' // full spectrum scanner
  | 'dss' // detailed surface scanner
  | 'camera' // camera suite / free camera
  | 'holome' // commander creator
  | 'store' // in-game store / livery camera
  | 'colonisation' // settlement placement etc.
  | 'general' // always available (mic mute, pause...)

export interface ContextDef {
  id: ContextId
  label: string
  /** One-line player-facing explanation. */
  hint: string
}

/** A tab of ED's Options > Controls screen. */
export type MenuTab = 'general' | 'ship' | 'srv' | 'onfoot'

/** A titled section within a tab, in menu order, e.g. "Flight Rotation", "Targeting", "Weapons". */
export interface GroupDef {
  id: string
  tab: MenuTab
  title: string
  order: number
}

export interface ActionMeta {
  /** XML element name in the .binds file, e.g. "PrimaryFire". */
  name: string
  /** The wording ED shows in its controls menu, e.g. "Primary Fire". */
  label: string
  kind: ActionKind
  group: string // GroupDef.id
  /** Order within the whole menu (ascending). */
  order: number
  contexts: ContextId[]
  /** Colour/tone bucket used across the UI. */
  tone: 'combat' | 'flight' | 'ui' | 'other'
  /** Short label for cramped 3D callouts, <= 18 chars, e.g. "Next hostile". */
  short: string
  /** Optional one-line explanation of what it does, for the picker. */
  description?: string
  /** For an axis action: the button actions that do the same job digitally (and vice versa). */
  related?: string[]
  /** Extra search words: "pips", "SCB", "FSD", "chaff"... */
  keywords?: string[]
  /** Settings only: the allowed Value strings with labels, when known. */
  options?: { value: string; label: string }[]
}
