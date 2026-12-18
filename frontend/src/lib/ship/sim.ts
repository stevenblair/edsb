// The ship's state as the game would keep it: toggles (gear, hardpoints, scoop, lights), the
// speed the throttle asks for, and one-shot events (boost, heat sink, chaff, ...). The game owns
// the real state and this app cannot read it, so this starts from a clean ship (everything
// stowed) and follows the presses it sees. Pure: no three.js, no DOM.
import { SET_SPEED, type ShipControls } from './controls'

/**
 * One-shot events. 'supercruise': the drive engaged and the ship entered supercruise. 'drop': it
 * dropped back to normal space. 'hyperspace': the countdown ended and the ship jumped (it arrives
 * in supercruise, as in the game).
 */
export type ShipEvent = 'boost' | 'heatsink' | 'chaff' | 'shieldcell' | 'ecm' | 'supercruise' | 'drop' | 'hyperspace'

export type FsdMode = 'none' | 'supercruise' | 'hyperspace'

export interface ShipState {
  /** Rotation and thrust commands, -1..1 (see ShipControls for directions). */
  pitch: number
  roll: number
  yaw: number
  /** Lateral and vertical thrust: 0 in supercruise, whatever the input. */
  lateral: number
  vertical: number
  ahead: number
  /** Speed the throttle asks for: -1 (full reverse) .. 1 (full ahead). */
  speed: number
  gear: boolean
  hardpoints: boolean
  scoop: boolean
  lights: boolean
  firePrimary: boolean
  fireSecondary: boolean
  /** What the frame shift drive is charging for ('none': idle). */
  fsdMode: FsdMode
  /** Frame shift drive charge: 0 (off) .. 1 (charged). */
  fsd: number
  /** Hyperspace only: seconds left on the countdown that follows the charge (0 = not counting). */
  countdown: number
  /** In supercruise. */
  cruise: boolean
  /** Supercruise overcharge: boost pressed while in supercruise, until it is pressed again. */
  sco: boolean
}

/** Seconds the frame shift drive takes to charge. */
export const FSD_CHARGE_S = 5
/** Seconds of countdown between a full charge and a hyperspace jump. */
export const HYPER_COUNTDOWN_S = 4
/** Speed change per second while a throttle up / down key is held. */
export const THROTTLE_KEY_RATE = 0.6
/** How far the throttle lever must move to take the speed back from a "set speed" button. */
export const THROTTLE_TAKEOVER = 0.03

const TOGGLES: Record<string, 'gear' | 'hardpoints' | 'scoop' | 'lights'> = {
  LandingGearToggle: 'gear',
  DeployHardpointToggle: 'hardpoints',
  ToggleCargoScoop: 'scoop',
  ShipSpotLightToggle: 'lights',
}

const ONE_SHOT: Record<string, ShipEvent> = {
  UseBoostJuice: 'boost',
  DeployHeatSink: 'heatsink',
  FireChaffLauncher: 'chaff',
  UseShieldCell: 'shieldcell',
  ChargeECM: 'ecm',
}

/**
 * Frame shift drive buttons. "Toggle frame shift drive" (HyperSuperCombination) jumps only when
 * a system is targeted, which this app cannot see, so it is treated as supercruise.
 */
const FSD_ACTIONS: Record<string, Exclude<FsdMode, 'none'>> = {
  Supercruise: 'supercruise',
  HyperSuperCombination: 'supercruise',
  Hyperspace: 'hyperspace',
}

function rest(): ShipState {
  return {
    pitch: 0,
    roll: 0,
    yaw: 0,
    lateral: 0,
    vertical: 0,
    ahead: 0,
    speed: 0,
    gear: false,
    hardpoints: false,
    scoop: false,
    lights: false,
    firePrimary: false,
    fireSecondary: false,
    fsdMode: 'none',
    fsd: 0,
    countdown: 0,
    cruise: false,
    sco: false,
  }
}

export class ShipSim {
  state: ShipState = rest()
  private controls: ShipControls | null = null
  private held: ReadonlySet<string> = new Set()
  private events: ShipEvent[] = []
  /** Toggle values latched by presses (hold-type bindings follow the input instead). */
  private latched = { gear: false, hardpoints: false, scoop: false, lights: false, reverse: false }
  /**
   * Hold-type gear, scoop or hardpoint bindings the frame shift drive overrode while they were
   * held (a scoop on a latching switch, say). They stay overridden until the input is let go:
   * leaving supercruise must not put any of them back out by itself.
   */
  private overridden = { gear: false, scoop: false, hardpoints: false }
  /** Speed set by a button, until the throttle lever moves again. */
  private override: number | null = null
  private leverAtOverride = 0

  /** New hardware state (null = live input off: the ship returns to rest). */
  setControls(c: ShipControls | null): void {
    if (!c) {
      this.controls = null
      this.held = new Set()
      this.latched = { gear: false, hardpoints: false, scoop: false, lights: false, reverse: false }
      this.overridden = { gear: false, scoop: false, hardpoints: false }
      this.override = null
      this.state = rest()
      this.events = []
      return
    }
    // A switch that is already on when its device starts reporting is not a press: the game saw
    // no edge either. So the first state, and the first state after a device appears, only set
    // the baseline.
    const baseline = this.controls === null || this.controls.devices !== c.devices
    const prev = this.held
    this.controls = c
    this.held = c.held
    if (!baseline) for (const action of c.held) if (!prev.has(action)) this.press(action, c)
    this.apply(c)
  }

  private press(action: string, c: ShipControls): void {
    const toggle = TOGGLES[action]
    if (toggle) {
      // The gear, the cargo scoop and the hardpoints cannot come out while the frame shift drive
      // is charging or in supercruise. (Ship lights can.)
      if (toggle !== 'lights' && this.fsdActive()) return
      if (!c.holdActions.has(action)) this.latched[toggle] = !this.latched[toggle]
      return
    }
    if (action === 'ToggleReverseThrottleInput') {
      if (!c.holdActions.has(action)) this.latched.reverse = !this.latched.reverse
      return
    }
    // In supercruise the boost button switches the overcharge on and off instead of boosting.
    if (action === 'UseBoostJuice' && this.state.cruise) {
      this.state.sco = !this.state.sco
      return
    }
    const shot = ONE_SHOT[action]
    if (shot) {
      this.events.push(shot)
      return
    }
    if (action in SET_SPEED) {
      this.override = SET_SPEED[action]
      this.leverAtOverride = c.throttle ?? 0
      return
    }
    const fsd = FSD_ACTIONS[action]
    if (fsd) {
      const s = this.state
      if (s.fsdMode !== 'none') {
        // Pressing again while charging or counting down cancels, as in the game.
        s.fsdMode = 'none'
        s.fsd = 0
        s.countdown = 0
      } else if (fsd === 'supercruise' && s.cruise) {
        s.cruise = false
        s.sco = false
        this.events.push('drop')
      } else {
        s.fsdMode = fsd
        // Using the drive stows the hardpoints, brings the landing gear up and closes the cargo
        // scoop, and they stay that way afterwards.
        this.latched.hardpoints = false
        this.latched.gear = false
        this.latched.scoop = false
      }
      return
    }
    // Firing brings the hardpoints out, except while the frame shift drive has them stowed.
    if ((action === 'PrimaryFire' || action === 'SecondaryFire') && !this.fsdActive()) this.latched.hardpoints = true
  }

  /** The frame shift drive is charging, counting down, or holding the ship in supercruise. */
  private fsdActive(): boolean {
    return this.state.fsdMode !== 'none' || this.state.cruise
  }

  /**
   * Lateral and vertical thrust. The thrusters do nothing in supercruise (a hyperspace jump
   * included). They do work while the drive charges or counts down in normal space, and they
   * answer again at once when the ship drops out: an axis still held over is a command, not a press.
   */
  private applyThrusters(c: ShipControls): void {
    const s = this.state
    s.lateral = s.cruise ? 0 : c.lateral
    s.vertical = s.cruise ? 0 : c.vertical
  }

  private toggleValue(action: string, key: 'gear' | 'hardpoints' | 'scoop' | 'lights', c: ShipControls): boolean {
    return c.holdActions.has(action) ? c.held.has(action) : this.latched[key]
  }

  private apply(c: ShipControls): void {
    const s = this.state
    s.pitch = c.pitch
    s.roll = c.roll
    s.yaw = c.yaw
    s.ahead = c.ahead
    this.applyThrusters(c)
    // Gear up, scoop closed and hardpoints stowed for as long as the drive is in use, even on a
    // hold-type binding held down, and after that until that input has been let go and used again.
    const stowed = this.fsdActive()
    for (const [action, key] of [
      ['LandingGearToggle', 'gear'],
      ['ToggleCargoScoop', 'scoop'],
      ['DeployHardpointToggle', 'hardpoints'],
    ] as const) {
      if (!c.held.has(action)) this.overridden[key] = false
      else if (stowed && c.holdActions.has(action)) this.overridden[key] = true
    }
    s.gear = !stowed && !this.overridden.gear && this.toggleValue('LandingGearToggle', 'gear', c)
    s.hardpoints = !stowed && !this.overridden.hardpoints && this.toggleValue('DeployHardpointToggle', 'hardpoints', c)
    s.scoop = !stowed && !this.overridden.scoop && this.toggleValue('ToggleCargoScoop', 'scoop', c)
    s.lights = this.toggleValue('ShipSpotLightToggle', 'lights', c)
    // No hardpoints, no firing.
    s.firePrimary = !stowed && c.held.has('PrimaryFire')
    s.fireSecondary = !stowed && c.held.has('SecondaryFire')

    if (this.override !== null && c.throttle !== null && Math.abs(c.throttle - this.leverAtOverride) > THROTTLE_TAKEOVER) {
      this.override = null
    }
    if (this.override !== null) {
      s.speed = this.override
    } else if (c.throttle !== null) {
      const reverse = c.holdActions.has('ToggleReverseThrottleInput') ? c.held.has('ToggleReverseThrottleInput') : this.latched.reverse
      const ahead = c.forwardOnly ? (c.throttle + 1) / 2 : c.throttle
      s.speed = reverse ? -ahead : ahead
    }
  }

  /** Advance time-dependent state. True while something is still changing on its own. */
  step(dt: number): boolean {
    const c = this.controls
    if (!c) return false
    let busy = false
    const up = c.held.has('ForwardKey')
    const down = c.held.has('BackwardKey')
    if (up !== down) {
      const from = this.override ?? this.state.speed
      const next = Math.max(-1, Math.min(1, from + (up ? 1 : -1) * THROTTLE_KEY_RATE * dt))
      this.override = next
      this.leverAtOverride = c.throttle ?? 0
      this.state.speed = next
      busy = next > -1 && next < 1
    }
    const s = this.state
    if (s.fsdMode !== 'none') {
      busy = true
      let engage = false
      if (s.fsd < 1) {
        s.fsd = Math.min(1, s.fsd + dt / FSD_CHARGE_S)
        if (s.fsd >= 1) {
          if (s.fsdMode === 'hyperspace') s.countdown = HYPER_COUNTDOWN_S
          else engage = true
        }
      } else {
        s.countdown = Math.max(0, s.countdown - dt)
        engage = s.countdown <= 0
      }
      if (engage) {
        this.events.push(s.fsdMode)
        s.fsdMode = 'none'
        s.fsd = 0
        s.countdown = 0
        s.cruise = true
        // Thrust held through the charge stops here, without waiting for the input to change.
        this.applyThrusters(c)
        // A jump ends an overcharge: the ship arrives in ordinary supercruise.
        if (this.events[this.events.length - 1] === 'hyperspace') s.sco = false
      }
    }
    return busy
  }

  /** One-shot events since the last call, oldest first. */
  takeEvents(): ShipEvent[] {
    if (!this.events.length) return this.events
    const e = this.events
    this.events = []
    return e
  }
}
