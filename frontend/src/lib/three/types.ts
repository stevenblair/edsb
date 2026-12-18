// Contract between device models and the viewer.
import type * as THREE from 'three'

/**
 * A built 3D device. Units are metres-ish: build at real scale / 100 mm = 1 unit, Y up,
 * the device standing on y = 0, its front (the side facing away from the pilot) towards -Z,
 * centred on x = 0, z = 0. The viewer positions devices side by side.
 */
export interface DeviceModel {
  /** Root of the whole device. */
  object: THREE.Group
  /**
   * One entry per DeviceControl.id of the matching DeviceDef. The object's world position is the
   * callout anchor, and it (with its descendants) is what gets highlighted and hit-tested.
   * Every mesh under it must use its own material instance so highlight tinting is per control.
   */
  controls: Record<string, THREE.Object3D>
  /**
   * Parts that are no control themselves but move one: the right mouse button on them operates
   * that control (the stick's grip works its X/Y, a throttle handle its lever), as on the control
   * itself (input/manual.ts). By control id, or `state:<key>` for a part that only shows a state
   * key (DeviceDef.stateKeys: a pad's Guide or Steam button), which the right button presses. They
   * are not hovered, selected or highlighted, and a control inside them still answers for itself.
   */
  handles?: Record<string, THREE.Object3D[]>
  /**
   * Move the physical parts to match the real hardware (see DeviceInputState). Sets targets only;
   * `update` eases the parts towards them. `null` returns everything to the rest pose.
   * Optional so a static model still satisfies the contract.
   */
  setInput?(state: DeviceInputState | null): void
  /**
   * Advance part motion by `dt` seconds. Returns true while anything is still moving, so the
   * viewer knows to keep rendering; false once every part has reached its target.
   */
  update?(dt: number): boolean
  /**
   * Show on the model itself which controls are bound and to what kind of action: a keyboard
   * lights each bound key's legend in its action's colour, because a callout per key would bury
   * it. One entry per bound control id; a control that is absent is unbound. Takes effect at once
   * (no easing); the viewer redraws after calling it.
   */
  setTones?(tones: Readonly<Record<string, LabelTone>>): void
  /**
   * Show the lights as the Lights and vibration settings set them on the real devices (each model
   * takes the part that is its own). Takes effect at once; a blinking light keeps `update`
   * returning true, so the viewer keeps drawing it.
   */
  setLights?(lights: DeviceLights): void
  /** Free GPU resources. */
  dispose(): void
}

/**
 * The live state of one real device, as the model needs it to pose its parts. This is STATE, not
 * activity: a toggle resting in its UP position has its key in `keys` for as long as it stays there.
 *
 * Axis sign conventions (raw device values, before any in-game inversion). Each model keeps its
 * own direction table in one place so a reversed axis is a one-line fix:
 *   stick  Joy_XAxis  +1 = grip tilted to the pilot's right
 *          Joy_YAxis  +1 = grip pulled back towards the pilot
 *          Joy_RZAxis +1 = grip twisted clockwise seen from above
 *   throttle Joy_RXAxis / Joy_RYAxis  +1 = lever fully aft (towards the pilot, IDLE/OFF end)
 * Other axes (wheels, sliders, ministicks) follow the same idea: +1 is right / towards the pilot /
 * clockwise, unless the hardware shows otherwise.
 */
export interface DeviceInputState {
  /** ED keys pressed right now: "Joy_7", "Joy_POV1Up". */
  keys: ReadonlySet<string>
  /** Axis positions -1..1 by ED axis key ("Joy_XAxis"…). A missing axis stays at its rest pose. */
  axes: Readonly<Record<string, number>>
  /**
   * How the whole device is held, for one with a motion sensor (the Steam Controller): a rotation
   * [x, y, z, w] in this frame (y up, z towards the pilot) from lying flat, front away from the
   * pilot (input/tilt.ts). Missing: at rest.
   */
  tilt?: readonly [number, number, number, number]
  /** With `tilt`: degrees turned to the right about the vertical since it was first read (InputSnapshot.turn). */
  turn?: number
}

/** How one of the stick's LEDs looks; 'own' leaves it to the stick's own profile (devctl/plan.ts LedLook). */
export type LightLook = 'own' | 'off' | 'on' | 'slow' | 'fast' | 'flash'

/** The device lights as set in Settings (the same shape as devctl/plan.ts DeviceSettings). */
export interface DeviceLights {
  stick: Record<'base' | 'rgb' | 'hat', { look: LightLook; color: string }>
  /** Panel backlight 0..255 and the A/A, A/G button lights; null: not set from here. */
  throttle: { backlight: number | null; aa: boolean | null; ag: boolean | null }
}

export type LabelTone = 'combat' | 'flight' | 'ui' | 'other' | 'none'

/** What the viewer draws next to one control. */
export interface ControlLabel {
  deviceId: string
  controlId: string
  /** Control name shown small above the lines, e.g. "A4 hat". */
  title: string
  /**
   * One line per bound input, e.g. { glyph: "↑", text: "Next hostile", tone: "combat" }. Empty = unbound.
   * While a proposed change is being previewed, a line that would arrive is marked `added` and one
   * that would go is still listed, marked `removed`.
   */
  lines: { glyph?: string; text: string; tone: LabelTone; change?: 'added' | 'removed' }[]
  /** Previewing a proposed change that touches this control. */
  changed?: boolean
}
