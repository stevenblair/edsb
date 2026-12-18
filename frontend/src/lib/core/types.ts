// Shared data contracts for the bindings engine. Plain, immutable-style data so the UI can
// keep undo/redo history and Svelte can diff cheaply. Do not add methods to these shapes.
//
// Elite Dangerous .binds format (see testdata/Bindings/Custom.4.2.binds):
//
//   <Root PresetName="Custom" MajorVersion="4" MinorVersion="2">
//     <KeyboardLayout>en-GB</KeyboardLayout>
//     <MouseXMode Value="Bindings_MouseRoll" />                       <- setting
//     <YawAxisRaw>                                                     <- axis action
//       <Binding Device="231D0200" Key="Joy_RZAxis" />
//       <Inverted Value="1" /> <Deadzone Value="0.00000000" />
//     </YawAxisRaw>
//     <PrimaryFire>                                                    <- button action
//       <Primary Device="Keyboard" Key="Key_F" />
//       <Secondary Device="231D0200" Key="Joy_1" />
//     </PrimaryFire>
//     <SetSpeedMinus25>
//       <Primary Device="4098BD64" Key="Joy_2">
//         <Modifier Device="4098BD64" Key="Joy_1" />                   <- held modifier(s)
//       </Primary>
//       <Secondary Device="{NoDevice}" Key="" />                       <- unbound slot
//     </SetSpeedMinus25>
//     <ToggleFlightAssist> ... <ToggleOn Value="1" /> </ToggleFlightAssist>
//   </Root>

/** ED device id: "231D0200" (VID+PID hex), a mapped name such as "T16000M", "Keyboard", "Mouse". */
export type DeviceId = string

/** The literal ED uses for an empty slot. */
export const NO_DEVICE = '{NoDevice}'

/**
 * One physical input as ED names it.
 * Buttons: "Joy_1".."Joy_128". Hats: "Joy_POV1Up|Down|Left|Right".
 * Axes: "Joy_XAxis", "Joy_YAxis", "Joy_ZAxis", "Joy_RXAxis", "Joy_RYAxis", "Joy_RZAxis", "Joy_UAxis", "Joy_VAxis".
 * An axis used as a button is "Pos_Joy_ZAxis" / "Neg_Joy_ZAxis".
 */
export interface KeyRef {
  device: DeviceId
  key: string
}

/** A bound Primary/Secondary slot of a button action. `null` in ActionState means unbound. */
export interface ButtonBinding extends KeyRef {
  /** Inputs that must be held for this binding to fire (ED <Modifier> children). Usually empty. */
  modifiers: KeyRef[]
  /** ED <Hold Value="1"/> child, when present on the slot. */
  hold?: boolean
}

export type ActionKind = 'button' | 'axis' | 'setting'
export type Slot = 'primary' | 'secondary'

export interface ButtonActionState {
  kind: 'button'
  name: string
  primary: ButtonBinding | null
  secondary: ButtonBinding | null
  /** Present only when the action has a <ToggleOn> child. true = toggle, false = hold. */
  toggleOn?: boolean
}

export interface AxisActionState {
  kind: 'axis'
  name: string
  binding: KeyRef | null
  inverted: boolean
  deadzone: number
}

export interface SettingState {
  kind: 'setting'
  name: string
  /** The Value attribute, or element text for <KeyboardLayout>. */
  value: string
}

export type ActionState = ButtonActionState | AxisActionState | SettingState

/** A parsed .binds file. `order` preserves file order; `actions` is keyed by element name. */
export interface BindingsDoc {
  presetName: string
  majorVersion: string
  minorVersion: string
  order: string[]
  actions: Record<string, ActionState>
}

/** Where a physical input is used. Returned by lookups from the hardware side. */
export interface Usage {
  action: string
  /** 'axis' for an axis action's <Binding>. */
  slot: Slot | 'axis'
  /** true when the input is only a held modifier of that slot, not the trigger itself. */
  asModifier: boolean
}

export interface Conflict {
  /** The trigger input both actions share (same device, key and modifier set). */
  key: KeyRef
  modifiers: KeyRef[]
  /** Two or more actions that can be active in the same context. */
  actions: string[]
  /** Context ids (from the catalogue) in which they collide. */
  contexts: string[]
}

export type ChangeType = 'bound' | 'unbound' | 'rebound' | 'option'

export interface Change {
  action: string
  slot: Slot | 'axis' | 'toggle' | 'inverted' | 'deadzone' | 'value'
  type: ChangeType
  before: string
  after: string
}
