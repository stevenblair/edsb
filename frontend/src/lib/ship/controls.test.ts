import { describe, expect, it } from 'vitest'
import { isKnownAction } from '../catalog'
import { parseBinds } from '../core'
import type { DeviceInputState } from '../three/types'
import sampleBinds from '../../assets/sample.binds?raw'
import { applyLayout, frontierPadContextLayout } from '../layouts'
import { SHIP_AXIS_ACTIONS, SHIP_BUTTON_ACTIONS, readShipControls, shipPlan } from './controls'

const STICK = '231D0200'
const THROTTLE = '4098BD64'

const pose = (keys: string[] = [], axes: Record<string, number> = {}): DeviceInputState => ({ keys: new Set(keys), axes })

/** A small bindings file: `body` is the XML of the actions. */
const doc = (body: string) => parseBinds(`<?xml version="1.0" encoding="UTF-8" ?>\n<Root PresetName="Custom" MajorVersion="4" MinorVersion="2">\n${body}\n</Root>\n`)
const button = (name: string, slot: string, extra = '') =>
  `<${name}>${slot}<Secondary Device="{NoDevice}" Key="" />${extra}</${name}>`

describe('ship actions', () => {
  it('are all actions the game has', () => {
    for (const a of [...SHIP_AXIS_ACTIONS, ...SHIP_BUTTON_ACTIONS]) expect(isKnownAction(a), a).toBe(true)
  })
})

describe('a game controller next to the stick and throttle', () => {
  // The console preset on the author's file: the stick and throttle keep the main flight axes (an
  // axis has one binding), so the controller's sticks land on the game's alternate axes.
  const applied = applyLayout(parseBinds(sampleBinds), frontierPadContextLayout(), 'all').doc
  const plan = shipPlan(applied)
  const pad = (axes: Record<string, number>) => readShipControls(plan, { GamePad: pose([], axes) })

  it('flies the ship with its sticks, whatever the game would need switched on for them', () => {
    expect(pad({ GamePad_LStickX: 1 }).roll).toBe(1)
    expect(pad({ GamePad_LStickY: 1 }).pitch).toBe(-1) // pushed away: nose down, as in the game
    expect(pad({ GamePad_RStickX: 1 }).lateral).toBe(1)
    expect(pad({ GamePad_RStickY: 1 }).vertical).toBe(1)
  })

  it('leaves the stick and throttle flying as before', () => {
    const c = readShipControls(plan, { [STICK]: pose([], { Joy_XAxis: 1 }) })
    expect(c.roll).toBe(1)
  })
})

describe('reading the sample bindings', () => {
  const plan = shipPlan(parseBinds(sampleBinds))
  const read = (stick: DeviceInputState, throttle: DeviceInputState = pose()) => readShipControls(plan, { [STICK]: stick, [THROTTLE]: throttle })

  it('pulls the nose up when the stick comes back, rolls right when it leans right', () => {
    const c = read(pose([], { Joy_XAxis: 1, Joy_YAxis: 1, Joy_RZAxis: 0 }))
    expect(c.pitch).toBe(1)
    expect(c.roll).toBe(1)
    expect(c.yaw).toBeCloseTo(0)
  })

  it('pushes the nose down when the stick goes forward, rolls left when it leans left', () => {
    const c = read(pose([], { Joy_XAxis: -1, Joy_YAxis: -1 }))
    expect(c.pitch).toBe(-1)
    expect(c.roll).toBe(-1)
  })

  it('yaws right for a clockwise twist (this stick reports that as RZ -1, and the binding is inverted)', () => {
    expect(read(pose([], { Joy_RZAxis: -1 })).yaw).toBe(1)
    expect(read(pose([], { Joy_RZAxis: 1 })).yaw).toBe(-1)
  })

  it('reads the right throttle lever: forward is full, aft is idle, forward only', () => {
    expect(read(pose(), pose([], { Joy_RXAxis: -1 })).throttle).toBe(1)
    expect(read(pose(), pose([], { Joy_RXAxis: 1 })).throttle).toBe(-1)
    expect(plan.forwardOnly).toBe(true)
  })

  it('has no throttle value while the throttle is not reporting', () => {
    expect(readShipControls(plan, { [STICK]: pose() }).throttle).toBeNull()
  })

  it('slides and rises with the TDC ministick, and ignores it inside the deadzone', () => {
    const c = read(pose(), pose([], { Joy_XAxis: 1, Joy_YAxis: -1 }))
    expect(c.lateral).toBe(1)
    expect(c.vertical).toBe(1) // ministick up reports -1; the binding is inverted
    const rest = read(pose(), pose([], { Joy_XAxis: 0.05, Joy_YAxis: -0.05 }))
    expect(rest.lateral).toBe(0)
    expect(rest.vertical).toBe(0)
  })

  it('reports held ship buttons by action', () => {
    const c = read(pose(), pose(['Joy_74', 'Joy_56']))
    expect([...c.held].sort()).toEqual(['LandingGearToggle', 'ShipSpotLightToggle'])
  })

  it('needs the modifier held for a modified binding', () => {
    expect(read(pose(), pose(['Joy_2'])).held.has('SetSpeedMinus25')).toBe(false)
    expect(read(pose(), pose(['Joy_1', 'Joy_2'])).held.has('SetSpeedMinus25')).toBe(true)
  })

  it('marks hold-type bindings', () => {
    expect(plan.holdActions.has('ToggleReverseThrottleInput')).toBe(true)
    expect(plan.holdActions.has('ToggleCargoScoop')).toBe(true)
    expect(plan.holdActions.has('LandingGearToggle')).toBe(false)
  })
})

describe('reading other bindings', () => {
  it('lets a more specific binding on the same button take the press', () => {
    const plan = shipPlan(
      doc(
        button('LandingGearToggle', '<Primary Device="X" Key="Joy_5" />') +
          button('CycleNextTarget', '<Primary Device="X" Key="Joy_5"><Modifier Device="X" Key="Joy_6" /></Primary>'),
      ),
    )
    expect(readShipControls(plan, { X: pose(['Joy_5']) }).held.has('LandingGearToggle')).toBe(true)
    expect(readShipControls(plan, { X: pose(['Joy_5', 'Joy_6']) }).held.has('LandingGearToggle')).toBe(false)
  })

  it('treats half an axis as a button past half travel', () => {
    const plan = shipPlan(doc(button('UseBoostJuice', '<Primary Device="X" Key="Pos_Joy_ZAxis" />')))
    expect(readShipControls(plan, { X: pose([], { Joy_ZAxis: 0.4 }) }).held.has('UseBoostJuice')).toBe(false)
    expect(readShipControls(plan, { X: pose([], { Joy_ZAxis: 0.8 }) }).held.has('UseBoostJuice')).toBe(true)
    expect(readShipControls(plan, { X: pose([], { Joy_ZAxis: -0.8 }) }).held.has('UseBoostJuice')).toBe(false)
  })

  it('turns and thrusts with buttons, and adds them to the axes', () => {
    const plan = shipPlan(
      doc(
        button('PitchUpButton', '<Primary Device="X" Key="Joy_1" />') +
          button('YawLeftButton', '<Primary Device="X" Key="Joy_2" />') +
          button('UpThrustButton', '<Primary Device="X" Key="Joy_3" />') +
          button('BackwardThrustButton', '<Primary Device="X" Key="Joy_4" />') +
          '<RollAxisRaw><Binding Device="X" Key="Joy_XAxis" /><Inverted Value="0" /><Deadzone Value="0.00000000" /></RollAxisRaw>',
      ),
    )
    const c = readShipControls(plan, { X: pose(['Joy_1', 'Joy_2', 'Joy_3', 'Joy_4'], { Joy_XAxis: 0.5 }) })
    expect(c).toMatchObject({ pitch: 1, yaw: -1, vertical: 1, ahead: -1, roll: 0.5 })
    expect(c.held.size).toBe(0)
    expect(plan.forwardOnly).toBe(false)
  })

  it('uses either slot of an action', () => {
    const plan = shipPlan(
      doc('<PrimaryFire><Primary Device="Keyboard" Key="Key_F" /><Secondary Device="X" Key="Joy_1" /></PrimaryFire>'),
    )
    expect(readShipControls(plan, { X: pose(['Joy_1']) }).held.has('PrimaryFire')).toBe(true)
  })

  it('says which devices are reporting', () => {
    const plan = shipPlan(parseBinds(sampleBinds))
    expect(readShipControls(plan, {}).devices).toBe('')
    expect(readShipControls(plan, { [THROTTLE]: pose(), [STICK]: null }).devices).toBe(THROTTLE)
    expect(readShipControls(plan, { [THROTTLE]: pose(), [STICK]: pose() }).devices).toBe(`${STICK},${THROTTLE}`)
  })

  it('is at rest with no devices reporting', () => {
    const c = readShipControls(shipPlan(parseBinds(sampleBinds)), {})
    expect(c).toMatchObject({ pitch: 0, roll: 0, yaw: 0, lateral: 0, vertical: 0, ahead: 0, throttle: null })
    expect(c.held.size).toBe(0)
  })
})

describe('flying with the keyboard and mouse', () => {
  const setting = (name: string, value: string) => `<${name} Value="${value}" />`
  const kbm = (keyboard: DeviceInputState, mouse: DeviceInputState = pose()) => ({ Keyboard: keyboard, Mouse: mouse })

  it('follows the mouse options: X rolls or yaws, Y pitches, forward is nose up unless inverted', () => {
    const roll = shipPlan(doc(setting('MouseXMode', 'Bindings_MouseRoll') + setting('MouseYMode', 'Bindings_MousePitch')))
    // Mouse moved right and pushed away (Y is positive towards the player).
    let c = readShipControls(roll, kbm(pose(), pose([], { Mouse_XAxis: 1, Mouse_YAxis: -1 })))
    expect(c).toMatchObject({ roll: 1, yaw: 0, pitch: 1 })

    const yaw = shipPlan(doc(setting('MouseXMode', 'Bindings_MouseYaw') + setting('MouseYMode', 'Bindings_MousePitchInverted')))
    c = readShipControls(yaw, kbm(pose(), pose([], { Mouse_XAxis: -1, Mouse_YAxis: -1 })))
    expect(c).toMatchObject({ roll: 0, yaw: -1, pitch: -1 })
  })

  it('leaves the ship alone when the mouse options are off, and applies the mouse deadzone', () => {
    const off = shipPlan(doc(setting('MouseXMode', '') + setting('MouseYMode', '')))
    expect(readShipControls(off, kbm(pose(), pose([], { Mouse_XAxis: 1, Mouse_YAxis: 1 })))).toMatchObject({ roll: 0, yaw: 0, pitch: 0 })
    const dz = shipPlan(doc(setting('MouseXMode', 'Bindings_MouseRoll') + setting('MouseDeadzone', '0.50000000')))
    expect(readShipControls(dz, kbm(pose(), pose([], { Mouse_XAxis: 0.4 }))).roll).toBe(0)
    expect(readShipControls(dz, kbm(pose(), pose([], { Mouse_XAxis: 1 }))).roll).toBe(1)
  })

  it('reads keys, mouse buttons and the wheel like any other button', () => {
    const plan = shipPlan(
      doc(
        button('YawLeftButton', '<Primary Device="Keyboard" Key="Key_A" />') +
          button('PrimaryFire', '<Primary Device="Mouse" Key="Mouse_1" />') +
          button('ForwardKey', '<Primary Device="Mouse" Key="Pos_Mouse_ZAxis" />') +
          button('UseBoostJuice', '<Primary Device="Keyboard" Key="Key_Tab" />'),
      ),
    )
    const c = readShipControls(plan, kbm(pose(['Key_A', 'Key_Tab']), pose(['Mouse_1'], { Mouse_ZAxis: 1 })))
    expect(c.yaw).toBe(-1)
    expect([...c.held].sort()).toEqual(['ForwardKey', 'PrimaryFire', 'UseBoostJuice'])
  })
})
