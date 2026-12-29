// Hardware description contracts. A DeviceDef is pure data (no three.js); the 3D model for a
// device lives in src/lib/three and exposes one Object3D per DeviceControl.id.
import type { DeviceId, KeyRef } from '../core/types'

export type ControlKind =
  | 'trigger' // staged trigger
  | 'button' // push button
  | 'hat' // 4/5-way hat (digital directions, optional push)
  | 'ministick' // analogue thumb stick (2 axes, optional push)
  | 'axis' // main stick axes, twist, lever, slider, rotary
  | 'encoder' // rotary encoder (turn -/+ as buttons, optional push)
  | 'switch' // 2 or 3 position toggle/rocker (each position a button)
  | 'lever' // throttle lever etc.

/** One ED-visible input belonging to a physical control. */
export interface ControlInput {
  /** ED key name, e.g. "Joy_11", "Joy_POV1Up", "Joy_RZAxis". Unique within the device. */
  key: string
  /** Short role within the control: "Up", "Right", "Push", "1st stage", "X", "Fwd", "+"... */
  label: string
  type: 'digital' | 'analog'
  /** Glyph for compact display: "↑" "→" "↓" "←" "●" "+" "−" etc. Optional. */
  glyph?: string
  /**
   * What the game sees for this input, when it is not `key` on this device. A Steam Controller's
   * grip button reaches the game only as the keyboard key Steam sends for it: live input reports
   * `key` (the button itself), while bindings are read and written on this key.
   */
  bind?: KeyRef
}

/** One physical control element the user can point at. A hat is a single control with 4-5 inputs. */
export interface DeviceControl {
  /** Stable id, unique within the device, kebab-case: "trigger", "hat-a4", "encoder-2". */
  id: string
  /** Human name as printed/known on the hardware: "A4 hat", "Rapid-fire lever", "F3". */
  name: string
  /**
   * Shorter name for the 3D view's callouts, where a long one would be cut short: a squeezed callout
   * fits about 11 capitals. Unique within the device. Absent: the name is short enough.
   */
  short?: string
  kind: ControlKind
  /** Which part of the device it sits on, for grouping: "grip", "base", "left handle"... */
  part: string
  inputs: ControlInput[]
  /** false when the key assignment was inferred rather than confirmed; UI flags it. */
  verified?: boolean
  notes?: string
}

export interface DeviceDef {
  id: DeviceId // "231D0200"; the game's own "Keyboard", "Mouse" and "GamePad" for those three
  name: string // "VKB Gladiator EVO (right)"
  short: string // "Stick"
  role: 'stick' | 'throttle' | 'keyboard' | 'mouse' | 'gamepad'
  /**
   * Which 3D model shows it, when several devices share a role and a game id (the Xbox pad and the
   * Steam Controller are both the game's "GamePad"). Defaults to the role's model.
   */
  model?: string
  vendor: string
  controls: DeviceControl[]
  /**
   * Too many controls to label all at once (a keyboard). The 3D view then gives callouts only to
   * the selected, hovered and live controls, and the model shows what is bound on itself
   * (DeviceModel.setTones).
   */
  dense?: boolean
  /**
   * The device is made for the left hand (a left-hand stick grip). Its model mirrors what differs
   * between the hands; see three/models.ts. Absent = right hand, or the same for both. A throttle
   * made for one hand says which, either way: with no stick to go by, it is held in the other.
   */
  hand?: 'left' | 'right'
  /**
   * Where it stands on the desk when that is not where its role says: an Omni Throttle is a stick
   * by its controls and its model, and stands in the throttle's place. The 3D view goes by this.
   */
  place?: 'throttle'
  /**
   * How to show this device for the other hand: its model is mirrored left to right, and these
   * tables keep the meaning of everything that the mirror moves. `controls`: pairs whose parts
   * trade places (the mirror puts the part built as the left button on the right). `keys`: the
   * inputs that drive those parts, swapped the same way. `axes`: inputs whose positive direction
   * is to the right, negated. A device without this table is never mirrored.
   */
  mirror?: {
    controls?: readonly (readonly [string, string])[]
    keys?: readonly (readonly [string, string])[]
    axes?: readonly string[]
  }
  /** Suggested names for ED's DeviceButtonMaps/<id>.buttonMap, keyed by ED key. */
  buttonMapNames: Record<string, string>
  /**
   * Keys the device reports that the game cannot see or bind (they sit outside its declared
   * inputs). They are used only to draw the model correctly, and are never offered as inputs,
   * logged, or flagged as unknown. Key -> what it means.
   */
  stateKeys?: Record<string, string>
  /**
   * Axes that spring back to the centre when let go, beside those that always do (a stick's own, a
   * ministick's): the STECS Space grip on its post. Operating them on the model lets go the same way.
   */
  sprungAxes?: readonly string[]
  /**
   * Two levers that can be locked together on the hardware (control ids), so they move as one.
   * Operated on the model with the right mouse button, they move together while the app's
   * "levers locked" option is on (app.leversLocked).
   */
  pairedLevers?: readonly [string, string]
  /**
   * Keys a lever sends past the ends of its axis, by lever control id: `reverse` when pulled back
   * over its idle stop (the Orion 2's OFF: many files bind reverse or a negative speed to it),
   * `turbo` when pushed through its front detent. Right-dragging the lever on the model past
   * either end holds the key (input/manual.ts).
   */
  leverZones?: Readonly<Record<string, { reverse?: string; turbo?: string }>>
  notes?: string
}
