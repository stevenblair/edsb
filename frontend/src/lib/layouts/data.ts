// The recommended layouts, written out by hand (see author.ts for the notation).
//
// Nothing has been published for this exact pair (the F-15EX grips in particular), so each of
// these carries a published arrangement across: the choice of what goes on which KIND of control
// comes from the sources named in the layout; which F-15EX hat or panel switch stands in for the
// source's control is this app's own reading of the hardware. The source files were read from
// EDRefCard (https://edrefcard.info/configs/<first two letters>/<id>.binds).
//
// Axis directions follow what the author's own file has for the same physical axes (pitch,
// twist, the right lever and the TDC's Y are inverted there).
import { defineLayout, type ActionSpec } from './author'
import type { Layout } from './types'

type Block = Record<string, ActionSpec>

const PAUSE: Block = { Pause: 'T>Red panel button>Press' }

/** Stick for pitch and roll, twist for yaw, the right lever for speed: common to all three. */
const FLIGHT: Block = {
  RollAxisRaw: 'S>Stick X/Y>X (roll)',
  PitchAxisRaw: 'S>Stick X/Y>Y (pitch); inv',
  YawAxisRaw: 'S>Twist>Twist; inv',
  ThrottleAxis: 'T>Right throttle (RX)>Lever; inv',
}

/** Driving: the stick steers, the lever sets speed, the TDC aims the turret. */
const DRIVE: Block = {
  SteeringAxis: 'S>Stick X/Y>X (roll)',
  BuggyRollAxisRaw: 'S>Twist>Twist',
  BuggyPitchAxis: 'S>Stick X/Y>Y (pitch); inv',
  DriveSpeedAxis: 'T>Right throttle (RX)>Lever; inv',
  BuggyTurretYawAxisRaw: 'T>TDC ministick>X',
  BuggyTurretPitchAxisRaw: 'T>TDC ministick>Y; inv',
  RecallDismissShip: 'T>JETT>Press',
}

/** Looking around with the TDC while headlook is on. */
const LOOK: Block = {
  HeadLookPitchAxisRaw: 'T>TDC ministick>Y; inv',
  HeadLookYawAxis: 'T>TDC ministick>X',
}

/** The scanners take over the flight stick, as in every stock preset. */
const SCAN_AXES: Block = {
  ExplorationFSSCameraPitch: 'S>Stick X/Y>Y (pitch)',
  ExplorationFSSCameraYaw: 'S>Stick X/Y>X (roll)',
}
const PROBE_AXES: Block = {
  SAAThirdPersonPitchAxisRaw: 'S>Stick X/Y>Y (pitch)',
  SAAThirdPersonYawAxisRaw: 'S>Stick X/Y>X (roll)',
}

/** A hat's four directions for one family of actions: [up, right, down, left]. */
function hat(control: string, [up, right, down, left]: [string, string, string, string]): Block {
  return { [up]: `${control}>Up`, [right]: `${control}>Right`, [down]: `${control}>Down`, [left]: `${control}>Left` }
}
const PIPS = ['IncreaseEnginesPower', 'IncreaseWeaponsPower', 'ResetPowerDistribution', 'IncreaseSystemsPower'] as [string, string, string, string]
const PIPS_SRV = PIPS.map((a) => `${a}_Buggy`) as [string, string, string, string]
const PANELS = ['FocusCommsPanel', 'FocusRightPanel', 'FocusRadarPanel', 'FocusLeftPanel'] as [string, string, string, string]
const PANELS_SRV = PANELS.map((a) => `${a}_Buggy`) as [string, string, string, string]
const TARGETS = ['CycleNextHostileTarget', 'CycleNextTarget', 'CyclePreviousHostileTarget', 'CyclePreviousTarget'] as [string, string, string, string]
const MENU = ['UI_Up', 'UI_Right', 'UI_Down', 'UI_Left'] as [string, string, string, string]
const THRUST = ['UpThrustButton', 'RightThrustButton', 'DownThrustButton', 'LeftThrustButton'] as [string, string, string, string]

// ---------------------------------------------------------------------------------------------
// Frontier classic
// ---------------------------------------------------------------------------------------------
const classic = defineLayout({
  id: 'classic',
  name: 'Frontier classic',
  summary: 'The game’s own HOTAS preset, carried over: thrusters under the left thumb, power under the right.',
  description:
    'Follows the preset Frontier ships for the T.16000M FCS HOTAS, with the stick half taken from a published VKB Gladiator NXT EVO version of it. Analogue thrusters on the throttle’s TDC, power distribution and menus on the A3 hat, targets on the throttle’s ribbed hat, panels on the castle switch, gear, scoop and lights on the C1 hat. A good all-round starting point, and what most guides assume.',
  sources: [
    { label: 'Frontier’s T.16000M FCS HOTAS preset', url: 'https://edrefcard.info/binds/cassye' },
    { label: 'VKB Gladiator NXT EVO with the same throttle half', url: 'https://edrefcard.info/binds/afptqv' },
    { label: 'WinWing Orion 2 base panel in use', url: 'https://edrefcard.info/binds/ymqkol' },
  ],
  situations: {
    general: PAUSE,
    ship: {
      ...FLIGHT,
      LateralThrustRaw: 'T>TDC ministick>X',
      VerticalThrustRaw: 'T>TDC ministick>Y; inv',
      RadarRangeAxis: 'S>Throttle wheel>Throttle',
      PrimaryFire: 'S>Trigger>1st stage',
      SecondaryFire: 'S>A2>Press',
      CycleFireGroupNext: 'S>A1 ministick>Right',
      CycleFireGroupPrevious: 'S>A1 ministick>Left',
      DeployHardpointToggle: 'S>D1>Press',
      ...hat('S>A3 hat', PIPS),
      SelectTarget: 'S>A4 hat>Up',
      CycleNextSubsystem: 'S>A4 hat>Right',
      SelectHighestThreat: 'S>A4 hat>Down',
      CyclePreviousSubsystem: 'S>A4 hat>Left',
      TargetNextRouteSystem: 'S>A4 hat>Push',
      ...hat('T>Ribbed rocker hat', TARGETS),
      TargetWingman1: 'T>Square hat>Up',
      TargetWingman2: 'T>Square hat>Right',
      SelectTargetsTarget: 'T>Square hat>Down',
      TargetWingman0: 'T>Square hat>Left',
      ...hat('T>Castle switch', PANELS),
      UseBoostJuice: 'T>Small thumb button>Press',
      ToggleFlightAssist: { on: 'T>Front button, inboard>Press', toggle: true },
      ToggleReverseThrottleInput: { on: 'T>Front button, outboard>Press', toggle: true },
      Supercruise: 'T>A/G>Press',
      Hyperspace: 'T>A/A>Press',
      ShipSpotLightToggle: 'S>C1 hat>Up',
      NightVisionToggle: 'S>C1 hat>Right',
      LandingGearToggle: 'S>C1 hat>Down',
      ToggleCargoScoop: { on: 'S>C1 hat>Left', toggle: true },
      PlayerHUDModeToggle: 'S>C1 hat>Push',
      DeployHeatSink: 'S>B1>Press',
      FireChaffLauncher: 'S>Rapid-fire trigger>Push',
      UseShieldCell: 'S>Rapid-fire trigger>Pull',
      ToggleButtonUpInput: { on: 'S>F3>Press', toggle: true },
      GalaxyMapOpen: 'S>Sw1>Up',
      SystemMapOpen: 'S>Sw1>Down',
      ExplorationFSSEnter: 'S>F2>Press',
      HeadLookToggle: { on: 'T>TDC ministick>Push', toggle: true },
    },
    srv: {
      ...DRIVE,
      BuggyPrimaryFireButton: 'S>Trigger>1st stage',
      BuggySecondaryFireButton: 'S>A2>Press',
      ToggleBuggyTurretButton: 'S>D1>Press',
      AutoBreakBuggyButton: { on: 'S>B1>Press', toggle: true },
      BuggyCycleFireGroupNext: 'S>A1 ministick>Right',
      BuggyCycleFireGroupPrevious: 'S>A1 ministick>Left',
      ...hat('S>A3 hat', PIPS_SRV),
      SelectTarget_Buggy: 'S>A4 hat>Up',
      ...hat('T>Castle switch', PANELS_SRV),
      HeadlightsBuggyButton: 'S>C1 hat>Up',
      ToggleCargoScoop_Buggy: { on: 'S>C1 hat>Left', toggle: true },
      PlayerHUDModeToggle_Buggy: 'S>C1 hat>Push',
      VerticalThrustersButton: { on: 'T>Small thumb button>Press', toggle: false },
      ToggleDriveAssist: { on: 'T>Front button, inboard>Press', toggle: true },
      BuggyToggleReverseThrottleInput: { on: 'T>Front button, outboard>Press', toggle: true },
      GalaxyMapOpen_Buggy: 'S>Sw1>Up',
      SystemMapOpen_Buggy: 'S>Sw1>Down',
      HeadLookToggle_Buggy: { on: 'T>TDC ministick>Push', toggle: true },
    },
    ui: {
      ...hat('S>A3 hat', MENU),
      UI_Select: 'S>Trigger>1st stage',
      UI_Back: 'S>A2>Press',
      CycleNextPanel: 'S>A1 ministick>Right',
      CyclePreviousPanel: 'S>A1 ministick>Left',
      CycleNextPage: 'S>A1 ministick>Down',
      CyclePreviousPage: 'S>A1 ministick>Up',
    },
    headlook: LOOK,
    galmap: {
      CamPitchAxis: 'T>TDC ministick>Y; inv',
      CamYawAxis: 'T>TDC ministick>X',
      CamTranslateXAxis: 'S>Stick X/Y>X (roll)',
      CamTranslateYAxis: 'S>Stick X/Y>Y (pitch); inv',
      CamZoomAxis: 'S>Twist>Twist',
      CamTranslateZHold: { on: 'T>Small thumb button>Press', toggle: false },
    },
    fss: {
      ...SCAN_AXES,
      ExplorationFSSZoomIn: 'S>Trigger>1st stage',
      ExplorationFSSZoomOut: 'S>A2>Press',
      ExplorationFSSMiniZoomIn: 'S>Sw1>Up',
      ExplorationFSSMiniZoomOut: 'S>Sw1>Down',
      ExplorationFSSRadioTuningX_Raw: 'S>Twist>Twist; inv',
      ExplorationFSSRadioTuningX_Increase: 'T>Ribbed rocker hat>Right',
      ExplorationFSSRadioTuningX_Decrease: 'T>Ribbed rocker hat>Left',
      ExplorationFSSDiscoveryScan: 'T>Front button, inboard>Press',
      ExplorationFSSTarget: 'S>A4 hat>Up',
      ExplorationFSSShowHelp: 'S>A3 hat>Up',
      ExplorationFSSQuit: 'S>F1>Press',
    },
    dss: {
      ...PROBE_AXES,
      ExplorationSAAChangeScannedAreaViewToggle: { on: 'S>A4 hat>Up', toggle: true },
      ExplorationSAAExitThirdPerson: 'S>F1>Press',
    },
  },
})

// ---------------------------------------------------------------------------------------------
// Cockpit switches
// ---------------------------------------------------------------------------------------------
const switches = defineLayout({
  id: 'switches',
  name: 'Cockpit switches',
  summary: 'One job per hat, and the ship’s systems on the throttle panel’s real switches.',
  description:
    'Follows the preset Frontier ships for the Thrustmaster Warthog: each stick hat does one thing (targets on C1, panels on A4, power on A3, menus on A1), digital thrusters on the throttle’s ribbed hat, reverse and back-thrust on the speed brake switch. The landing gear lever, hook (cargo scoop), park brake (lights) and launch bar (silent running) do what their labels suggest, as a published Orion 2 file does with its panel. The switches that hold a position act as switches: the scoop is open while the hook is down.',
  sources: [
    { label: 'Frontier’s Thrustmaster Warthog preset', url: 'https://edrefcard.info/binds/vpvlim' },
    { label: 'WinWing Orion 2 base panel in use', url: 'https://edrefcard.info/binds/ymqkol' },
  ],
  situations: {
    general: PAUSE,
    ship: {
      ...FLIGHT,
      ...hat('T>Ribbed rocker hat', THRUST),
      BackwardThrustButton: 'T>Speed brake switch>Aft',
      ToggleReverseThrottleInput: { on: 'T>Speed brake switch>Fwd', toggle: false },
      RadarRangeAxis: 'T>Slider>Slider',
      PrimaryFire: 'S>Trigger>1st stage',
      SecondaryFire: 'S>Rapid-fire trigger>Pull',
      CycleFireGroupNext: 'T>Mic switch hat>Up',
      CycleFireGroupPrevious: 'T>Mic switch hat>Down',
      CycleNextSubsystem: 'T>Castle switch>Right',
      CyclePreviousSubsystem: 'T>Castle switch>Left',
      SelectTarget: 'S>A2>Press',
      ...hat('S>C1 hat', TARGETS),
      SelectHighestThreat: 'S>C1 hat>Push',
      ...hat('S>A3 hat', PIPS),
      ...hat('S>A4 hat', PANELS),
      UIFocus: 'S>B1>Press',
      ToggleFlightAssist: { on: 'S>D1>Press', toggle: true },
      UseBoostJuice: 'T>Front button, outboard>Press',
      NightVisionToggle: 'T>Front button, inboard>Press',
      HeadLookToggle: { on: 'T>TDC ministick>Push', toggle: true },
      LandingGearToggle: ['T>LDG GEAR>UP', 'T>LDG GEAR>DN'],
      ShipSpotLightToggle: ['T>PARK BRK>PARK', 'T>PARK BRK>OFF'],
      ToggleCargoScoop: { on: 'T>HOOK>DN', toggle: false },
      DeployHardpointToggle: 'S>Rapid-fire trigger>Push',
      ToggleButtonUpInput: { on: 'T>LAUNCH BAR>EXTEND', toggle: false },
      HyperSuperCombination: 'T>ADV MODE>Press',
      GalaxyMapOpen: 'T>A/G>Press',
      SystemMapOpen: 'T>A/A>Press',
      DeployHeatSink: 'T>Thumb wheel>Up',
      FireChaffLauncher: 'T>Thumb wheel>Right',
      ChargeECM: 'T>Thumb wheel>Down',
      UseShieldCell: 'T>Thumb wheel>Left',
      PlayerHUDModeToggle: 'T>HMD>Push',
      TargetNextRouteSystem: 'T>Square hat>Push',
      ExplorationFSSEnter: 'S>F2>Press',
    },
    srv: {
      ...DRIVE,
      BuggyPrimaryFireButton: 'S>Trigger>1st stage',
      BuggySecondaryFireButton: 'S>Rapid-fire trigger>Pull',
      ToggleBuggyTurretButton: 'S>Rapid-fire trigger>Push',
      AutoBreakBuggyButton: { on: 'T>Front button, outboard>Press', toggle: false },
      BuggyCycleFireGroupNext: 'T>Mic switch hat>Up',
      BuggyCycleFireGroupPrevious: 'T>Mic switch hat>Down',
      SelectTarget_Buggy: 'S>A2>Press',
      ...hat('S>A3 hat', PIPS_SRV),
      ...hat('S>A4 hat', PANELS_SRV),
      UIFocus_Buggy: 'S>B1>Press',
      ToggleDriveAssist: { on: 'S>D1>Press', toggle: true },
      HeadlightsBuggyButton: ['T>PARK BRK>PARK', 'T>PARK BRK>OFF'],
      ToggleCargoScoop_Buggy: { on: 'T>HOOK>DN', toggle: false },
      VerticalThrustersButton: { on: 'T>Small thumb button>Press', toggle: false },
      BuggyToggleReverseThrottleInput: { on: 'T>Speed brake switch>Fwd', toggle: false },
      GalaxyMapOpen_Buggy: 'T>A/G>Press',
      SystemMapOpen_Buggy: 'T>A/A>Press',
      PlayerHUDModeToggle_Buggy: 'T>HMD>Push',
      HeadLookToggle_Buggy: { on: 'T>TDC ministick>Push', toggle: true },
    },
    ui: {
      ...hat('S>A1 ministick', MENU),
      UI_Select: 'S>Trigger>1st stage',
      UI_Back: 'S>A2>Press',
      CycleNextPanel: 'T>Mic switch hat>Right',
      CyclePreviousPanel: 'T>Mic switch hat>Left',
    },
    headlook: LOOK,
    galmap: {
      CamTranslateXAxis: 'S>Stick X/Y>X (roll)',
      CamTranslateYAxis: 'S>Stick X/Y>Y (pitch); inv',
      CamZoomIn: 'S>C1 hat>Up',
      CamZoomOut: 'S>C1 hat>Down',
      CamPitchUp: 'S>A3 hat>Up',
      CamYawRight: 'S>A3 hat>Right',
      CamPitchDown: 'S>A3 hat>Down',
      CamYawLeft: 'S>A3 hat>Left',
      CamTranslateZHold: { on: 'S>D1>Press', toggle: false },
    },
    fss: {
      ...SCAN_AXES,
      ExplorationFSSZoomIn: 'S>Trigger>1st stage',
      ExplorationFSSZoomOut: 'S>Rapid-fire trigger>Pull',
      ExplorationFSSMiniZoomIn: 'S>A4 hat>Up',
      ExplorationFSSMiniZoomOut: 'S>A4 hat>Down',
      ExplorationFSSRadioTuningAbsoluteX: 'T>Slider>Slider',
      ExplorationFSSDiscoveryScan: 'S>D1>Press',
      ExplorationFSSTarget: 'S>A2>Press',
      ExplorationFSSShowHelp: 'S>A4 hat>Push',
      ExplorationFSSQuit: 'S>B1>Press',
    },
    dss: {
      ...PROBE_AXES,
      ExplorationSAAChangeScannedAreaViewToggle: { on: 'S>D1>Press', toggle: true },
      ExplorationSAAExitThirdPerson: 'S>B1>Press',
    },
  },
})

// ---------------------------------------------------------------------------------------------
// Hands-on combat
// ---------------------------------------------------------------------------------------------
const combat = defineLayout({
  id: 'combat',
  name: 'Hands-on combat',
  summary: 'Everything a fight needs without letting go: all targeting on one hat, thrust in every direction.',
  description:
    'Follows VKB’s own profile for this stick with a throttle: every way of picking a target on the C1 hat, target ahead on the pinky button, subsystems on A4, secondary fire on the rapid-fire pull, analogue thrusters on the A1 ministick (press A1 to put it in its analogue mode; in hat mode it does power distribution instead). The left hand gets boost, flight assist, countermeasures, speed presets and a second set of power and thruster hats, with forward and back thrust on the speed brake switch. Gear and scoop stay on the panel switches, out of the way.',
  sources: [
    { label: 'VKB Gladiator with VKB throttle combo profile', url: 'https://edrefcard.info/binds/nilzwv' },
    { label: 'Two VKB Gladiator NXT EVO sticks (HOSAS)', url: 'https://edrefcard.info/binds/soimjw' },
    { label: 'Flight-assist-off advice on binding every thrust direction', url: 'https://steamcommunity.com/app/359320/discussions/0/133259956010074046/' },
  ],
  situations: {
    general: PAUSE,
    ship: {
      ...FLIGHT,
      LateralThrustRaw: 'S>A1 ministick>X',
      VerticalThrustRaw: 'S>A1 ministick>Y',
      ...hat('T>Front hat', THRUST),
      ForwardThrustButton: 'T>Speed brake switch>Fwd',
      BackwardThrustButton: 'T>Speed brake switch>Aft',
      IncreaseEnginesPower: ['S>A1 ministick>Up', 'T>Castle switch>Up'],
      IncreaseWeaponsPower: ['S>A1 ministick>Right', 'T>Castle switch>Right'],
      ResetPowerDistribution: ['S>A1 ministick>Down', 'T>Castle switch>Down'],
      IncreaseSystemsPower: ['S>A1 ministick>Left', 'T>Castle switch>Left'],
      PrimaryFire: 'S>Trigger>1st stage',
      SecondaryFire: 'S>Rapid-fire trigger>Pull',
      DeployHardpointToggle: 'S>Rapid-fire trigger>Push',
      CycleFireGroupNext: 'S>B1>Press',
      CycleFireGroupPrevious: 'S>A2>Press',
      SelectTarget: 'S>D1>Press',
      ...hat('S>C1 hat', TARGETS),
      SelectHighestThreat: 'S>C1 hat>Push',
      TargetNextRouteSystem: 'S>A4 hat>Up',
      CycleNextSubsystem: 'S>A4 hat>Right',
      SelectTargetsTarget: 'S>A4 hat>Down',
      CyclePreviousSubsystem: 'S>A4 hat>Left',
      UseBoostJuice: 'T>Small thumb button>Press',
      ToggleFlightAssist: { on: 'T>Front button, inboard>Press', toggle: true },
      ToggleButtonUpInput: { on: 'T>Front button, outboard>Press', toggle: false },
      DeployHeatSink: 'T>Thumb wheel>Up',
      FireChaffLauncher: 'T>Thumb wheel>Right',
      ChargeECM: 'T>Thumb wheel>Down',
      UseShieldCell: 'T>Thumb wheel>Left',
      SetSpeed100: 'T>Square hat>Up',
      SetSpeed75: 'T>Square hat>Right',
      SetSpeedZero: 'T>Square hat>Down',
      SetSpeed50: 'T>Square hat>Left',
      ...hat('T>Ribbed rocker hat', PANELS),
      ShipSpotLightToggle: 'T>Mic switch hat>Up',
      NightVisionToggle: 'T>Mic switch hat>Down',
      HeadLookToggle: { on: 'T>TDC ministick>Push', toggle: false },
      ToggleReverseThrottleInput: { on: ['T>Boat switch>Fwd', 'T>Boat switch>Aft'], toggle: false },
      LandingGearToggle: ['T>LDG GEAR>UP', 'T>LDG GEAR>DN'],
      ToggleCargoScoop: { on: 'T>PARK BRK>OFF; hold', toggle: false },
      Supercruise: 'T>ADV MODE>Press',
      Hyperspace: 'T>JETT>Press',
      RadarIncreaseRange: 'S>En1>Turn up',
      RadarDecreaseRange: 'S>En1>Turn down',
      GalaxyMapOpen: 'S>Sw1>Up',
      SystemMapOpen: 'S>Sw1>Down',
      PlayerHUDModeToggle: 'S>F1>Press',
      ExplorationFSSEnter: 'S>F2>Press',
    },
    srv: {
      ...DRIVE,
      BuggyPrimaryFireButton: 'S>Trigger>1st stage',
      BuggySecondaryFireButton: 'S>Rapid-fire trigger>Pull',
      ToggleBuggyTurretButton: 'S>Rapid-fire trigger>Push',
      BuggyCycleFireGroupNext: 'S>B1>Press',
      BuggyCycleFireGroupPrevious: 'S>A2>Press',
      SelectTarget_Buggy: 'S>D1>Press',
      IncreaseEnginesPower_Buggy: ['S>A1 ministick>Up', 'T>Castle switch>Up'],
      IncreaseWeaponsPower_Buggy: ['S>A1 ministick>Right', 'T>Castle switch>Right'],
      ResetPowerDistribution_Buggy: ['S>A1 ministick>Down', 'T>Castle switch>Down'],
      IncreaseSystemsPower_Buggy: ['S>A1 ministick>Left', 'T>Castle switch>Left'],
      ...hat('T>Ribbed rocker hat', PANELS_SRV),
      VerticalThrustersButton: { on: 'T>Small thumb button>Press', toggle: false },
      ToggleDriveAssist: { on: 'T>Front button, inboard>Press', toggle: true },
      AutoBreakBuggyButton: { on: 'T>Front button, outboard>Press', toggle: false },
      HeadlightsBuggyButton: 'T>Mic switch hat>Up',
      HeadLookToggle_Buggy: { on: 'T>TDC ministick>Push', toggle: false },
      BuggyToggleReverseThrottleInput: { on: 'T>Boat switch>Fwd', toggle: false },
      ToggleCargoScoop_Buggy: { on: 'T>PARK BRK>OFF', toggle: false },
      GalaxyMapOpen_Buggy: 'S>Sw1>Up',
      SystemMapOpen_Buggy: 'S>Sw1>Down',
      PlayerHUDModeToggle_Buggy: 'S>F1>Press',
    },
    ui: {
      ...hat('S>A3 hat', MENU),
      UI_Select: 'S>Trigger>1st stage',
      UI_Back: 'S>A2>Press',
      CycleNextPanel: 'S>A4 hat>Right',
      CyclePreviousPanel: 'S>A4 hat>Left',
      CycleNextPage: 'S>A4 hat>Down',
      CyclePreviousPage: 'S>A4 hat>Up',
    },
    headlook: LOOK,
    galmap: {
      CamPitchAxis: 'T>TDC ministick>Y; inv',
      CamYawAxis: 'T>TDC ministick>X',
      CamTranslateXAxis: 'S>Stick X/Y>X (roll)',
      CamTranslateYAxis: 'S>Stick X/Y>Y (pitch); inv',
      CamZoomAxis: 'S>Twist>Twist',
      CamTranslateZHold: { on: 'T>Small thumb button>Press', toggle: false },
    },
    fss: {
      ...SCAN_AXES,
      ExplorationFSSZoomIn: 'S>Trigger>1st stage',
      ExplorationFSSZoomOut: 'S>Rapid-fire trigger>Pull',
      ExplorationFSSMiniZoomIn: 'S>C1 hat>Up',
      ExplorationFSSMiniZoomOut: 'S>C1 hat>Down',
      ExplorationFSSRadioTuningX_Raw: 'S>Twist>Twist; inv',
      ExplorationFSSRadioTuningX_Increase: 'S>A4 hat>Right',
      ExplorationFSSRadioTuningX_Decrease: 'S>A4 hat>Left',
      ExplorationFSSDiscoveryScan: 'T>Front button, inboard>Press',
      ExplorationFSSTarget: 'S>D1>Press',
      ExplorationFSSShowHelp: 'S>A3 hat>Up',
      ExplorationFSSQuit: 'S>F2>Press',
    },
    dss: {
      ...PROBE_AXES,
      ExplorationSAAChangeScannedAreaViewToggle: { on: 'S>D1>Press', toggle: true },
      ExplorationSAAExitThirdPerson: 'S>F2>Press',
    },
  },
})

export const RECOMMENDED: Layout[] = [classic, switches, combat]
