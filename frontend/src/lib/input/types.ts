// Live hardware input: contract between capture backends and the UI.
//
// Three capture backends produce the same snapshots:
//   desktop  - Go reads the joystick's HID reports natively (all buttons, hats and axes)
//   webhid   - browser WebHID API (Chromium; the user grants each device once)
//   gamepad  - browser Gamepad API fallback (about 32 buttons per device, no setup)
//
// Only the supported HOTAS devices are ever opened by these backends.
//
// The keyboard and the mouse are a separate, fourth source (./kbm.ts) that feeds the same
// snapshots from the page's own key and pointer events. It reads them only between the player
// starting a capture and releasing it (Esc), never in the background.

/** Hat directions as ED names them in Joy_POV<n>Up etc. A diagonal reports two directions. */
export type PovDir = 'Up' | 'Right' | 'Down' | 'Left'

/**
 * Complete current state of one device. Backends send a new snapshot whenever anything changes
 * (coalesced to at most ~60 per second).
 */
export interface InputSnapshot {
  /** ED device id: upper-case VID+PID hex, e.g. "231D0200". */
  device: string
  /** Pressed buttons as 1-based DirectInput numbers (button 1 = ED key "Joy_1"), ascending. */
  buttons: number[]
  /**
   * Axis positions keyed by ED axis key ("Joy_XAxis", "Joy_YAxis", "Joy_ZAxis", "Joy_RXAxis",
   * "Joy_RYAxis", "Joy_RZAxis", "Joy_UAxis", "Joy_VAxis"), each normalised to -1..1 across the
   * axis's logical range. Only axes the device has are present.
   */
  axes: Record<string, number>
  /** Pressed directions of POV hat 1 (empty when centred or when the device has no hat). */
  pov: PovDir[]
  /**
   * Inputs held right now that have names rather than joystick button numbers, as ED keys:
   * "Key_W", "Key_LeftShift", "Mouse_1". Only the keyboard and the mouse send these.
   */
  keys?: string[]
  /**
   * How the device is held, for a device with a motion sensor (the Steam Controller): a rotation
   * [x, y, z, w] from lying flat, face up, front away from the player, in the viewer's frame
   * (input/tilt.ts). It only tilts the 3D model: it is not an input and the game never sees it.
   */
  tilt?: readonly [number, number, number, number]
  /** With `tilt`: degrees the device has been turned to the right about the vertical (not eased back). */
  turn?: number
  /** Milliseconds, monotonic within a backend. */
  t: number
}

export interface InputDeviceInfo {
  /** ED device id, e.g. "231D0200". */
  device: string
  /** Product name as the OS reports it. */
  name: string
  connected: boolean
  /** Number of buttons the device declares (0 when unknown). */
  buttons: number
  /** ED axis keys the device declares. */
  axes: string[]
  hasPov: boolean
}

export type InputBackendKind = 'desktop' | 'webhid' | 'gamepad' | 'none'

export interface InputStatus {
  kind: InputBackendKind
  /** False when this environment cannot capture at all. */
  supported: boolean
  running: boolean
  devices: InputDeviceInfo[]
  /** Player-facing note about limits or what to do next ("" when none). */
  note: string
}

/** One capture backend. */
export interface InputSource {
  readonly kind: InputBackendKind
  status(): Promise<InputStatus>
  /**
   * Begin capturing the given ED device ids. WebHID must be called from a click because the
   * browser shows its device chooser. Resolves to the status after starting.
   */
  start(devices: string[]): Promise<InputStatus>
  stop(): Promise<void>
  /** Subscribe to snapshots; returns an unsubscribe function. */
  onSnapshot(cb: (s: InputSnapshot) => void): () => void
  /** Subscribe to connect/disconnect/status changes. */
  onStatus(cb: (s: InputStatus) => void): () => void
}

// ---- Desktop wire format (Go <-> frontend) --------------------------------------------------
// Bound Go methods on App:
//   InputStatus() (InputStatus, error)
//   StartInput(devices []string) (InputStatus, error)   // ED ids; only joystick-class HID
//   StopInput() error
// Wails events emitted by Go (runtime.EventsEmit):
//   "input:state"   payload: InputSnapshot   (JSON field names exactly as above)
//   "input:status"  payload: InputStatus
export const INPUT_EVENT_STATE = 'input:state'
export const INPUT_EVENT_STATUS = 'input:status'

// ---- Derived view the UI consumes -----------------------------------------------------------

/** An ED key that is currently "on" for a device, with how strongly. */
export interface ActiveKey {
  /** ED key: "Joy_7", "Joy_POV1Up", "Joy_XAxis", "Pos_Joy_ZAxis", "Neg_Joy_ZAxis". */
  key: string
  /** 1 for buttons/hats; |deflection from rest| 0..1 for axes. */
  amount: number
}

/** One entry in the input log shown to the user. */
export interface InputEvent {
  id: number
  /** Wall-clock ms (Date.now()). */
  time: number
  device: string
  key: string
  kind: 'press' | 'release' | 'axis'
  /** For 'axis': the value -1..1 at the time of logging. */
  value?: number
  /** For 'axis': the furthest it has gone from rest in this activation, 0..1 of the travel. */
  peak?: number
}
