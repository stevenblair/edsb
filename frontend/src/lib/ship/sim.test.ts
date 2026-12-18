import { describe, expect, it } from 'vitest'
import type { ShipControls } from './controls'
import { FSD_CHARGE_S, HYPER_COUNTDOWN_S, ShipSim, THROTTLE_KEY_RATE } from './sim'

function controls(over: Partial<Omit<ShipControls, 'held' | 'holdActions'>> & { held?: string[]; hold?: string[] } = {}): ShipControls {
  const { held = [], hold = [], ...rest } = over
  return {
    pitch: 0,
    roll: 0,
    yaw: 0,
    lateral: 0,
    vertical: 0,
    ahead: 0,
    throttle: null,
    forwardOnly: false,
    devices: 'stick,throttle',
    ...rest,
    held: new Set(held),
    holdActions: new Set(hold),
  }
}

/** A sim that has already seen its first (baseline) state. */
function started(first: ShipControls = controls()): ShipSim {
  const sim = new ShipSim()
  sim.setControls(first)
  return sim
}

const press = (sim: ShipSim, action: string, base: Parameters<typeof controls>[0] = {}) => {
  sim.setControls(controls({ ...base, held: [...(base.held ?? []), action] }))
  sim.setControls(controls(base))
}

describe('toggles', () => {
  it('flip on each press', () => {
    const sim = started()
    press(sim, 'LandingGearToggle')
    expect(sim.state.gear).toBe(true)
    press(sim, 'LandingGearToggle')
    expect(sim.state.gear).toBe(false)
  })

  it('stay put while the button is held, however often the state is sent', () => {
    const sim = started()
    for (let i = 0; i < 3; i++) sim.setControls(controls({ held: ['ShipSpotLightToggle'], pitch: i / 10 }))
    expect(sim.state.lights).toBe(true)
  })

  it('ignore a switch that was already on when capture began', () => {
    const sim = started(controls({ held: ['LandingGearToggle'] }))
    expect(sim.state.gear).toBe(false)
    sim.setControls(controls())
    sim.setControls(controls({ held: ['LandingGearToggle'] }))
    expect(sim.state.gear).toBe(true)
  })

  it('ignore the switches a device rests on when it starts reporting after another', () => {
    // The stick reports first; the throttle, with its gear switch resting on, arrives a moment later.
    const sim = started(controls({ devices: 'stick' }))
    sim.setControls(controls({ devices: 'stick,throttle', held: ['LandingGearToggle'] }))
    expect(sim.state.gear).toBe(false)
    // From there on, a flick of the switch is a press.
    sim.setControls(controls({ devices: 'stick,throttle' }))
    sim.setControls(controls({ devices: 'stick,throttle', held: ['LandingGearToggle'] }))
    expect(sim.state.gear).toBe(true)
  })

  it('follow the input for a hold-type binding', () => {
    const sim = started(controls({ hold: ['ToggleCargoScoop'] }))
    sim.setControls(controls({ held: ['ToggleCargoScoop'], hold: ['ToggleCargoScoop'] }))
    expect(sim.state.scoop).toBe(true)
    sim.setControls(controls({ hold: ['ToggleCargoScoop'] }))
    expect(sim.state.scoop).toBe(false)
  })
})

describe('weapons', () => {
  it('fire only while held, and bring the hardpoints out', () => {
    const sim = started()
    sim.setControls(controls({ held: ['PrimaryFire'] }))
    expect(sim.state).toMatchObject({ firePrimary: true, fireSecondary: false, hardpoints: true })
    sim.setControls(controls())
    expect(sim.state).toMatchObject({ firePrimary: false, hardpoints: true })
    press(sim, 'DeployHardpointToggle')
    expect(sim.state.hardpoints).toBe(false)
  })
})

describe('throttle', () => {
  it('maps a forward-only lever to 0..100%', () => {
    const sim = started(controls({ throttle: -1, forwardOnly: true }))
    expect(sim.state.speed).toBe(0)
    sim.setControls(controls({ throttle: 0, forwardOnly: true }))
    expect(sim.state.speed).toBe(0.5)
    sim.setControls(controls({ throttle: 1, forwardOnly: true }))
    expect(sim.state.speed).toBe(1)
  })

  it('maps a full-range lever to -100..100%', () => {
    const sim = started(controls({ throttle: -1 }))
    expect(sim.state.speed).toBe(-1)
    sim.setControls(controls({ throttle: 0.5 }))
    expect(sim.state.speed).toBe(0.5)
  })

  it('drives backwards while reverse is held (hold-type) or toggled on', () => {
    const hold = ['ToggleReverseThrottleInput']
    const sim = started(controls({ throttle: 1, forwardOnly: true, hold }))
    sim.setControls(controls({ throttle: 1, forwardOnly: true, hold, held: hold }))
    expect(sim.state.speed).toBe(-1)
    sim.setControls(controls({ throttle: 1, forwardOnly: true, hold }))
    expect(sim.state.speed).toBe(1)

    const toggled = started(controls({ throttle: 1, forwardOnly: true }))
    press(toggled, 'ToggleReverseThrottleInput', { throttle: 1, forwardOnly: true })
    expect(toggled.state.speed).toBe(-1)
  })

  it('keeps a set speed until the lever moves', () => {
    const base = { throttle: 1, forwardOnly: true }
    const sim = started(controls(base))
    press(sim, 'SetSpeedZero', base)
    expect(sim.state.speed).toBe(0)
    sim.setControls(controls({ ...base, throttle: 0.99 })) // sensor noise
    expect(sim.state.speed).toBe(0)
    sim.setControls(controls({ ...base, throttle: 0.5 }))
    expect(sim.state.speed).toBe(0.75)
  })

  it('ramps with the throttle up / down keys', () => {
    const sim = started()
    sim.setControls(controls({ held: ['ForwardKey'] }))
    expect(sim.step(0.5)).toBe(true)
    expect(sim.state.speed).toBeCloseTo(0.5 * THROTTLE_KEY_RATE)
    for (let i = 0; i < 10; i++) sim.step(0.5)
    expect(sim.state.speed).toBe(1)
    expect(sim.step(0.5)).toBe(false)
    sim.setControls(controls())
    expect(sim.state.speed).toBe(1)
  })
})

describe('one-shot actions', () => {
  it('emit one event per press', () => {
    const sim = started()
    press(sim, 'UseBoostJuice')
    press(sim, 'DeployHeatSink')
    sim.setControls(controls({ held: ['FireChaffLauncher'] }))
    sim.setControls(controls({ held: ['FireChaffLauncher'], roll: 0.2 }))
    expect(sim.takeEvents()).toEqual(['boost', 'heatsink', 'chaff'])
    expect(sim.takeEvents()).toEqual([])
  })
})

describe('frame shift drive', () => {
  /** What each drive button charges for. */
  const FSD_MODE: Record<string, string> = { Supercruise: 'supercruise', Hyperspace: 'hyperspace', HyperSuperCombination: 'supercruise' }

  it('charges for supercruise, stows the hardpoints, and stays in supercruise until dropped', () => {
    const sim = started()
    press(sim, 'DeployHardpointToggle')
    press(sim, 'Supercruise')
    expect(sim.state).toMatchObject({ hardpoints: false, fsdMode: 'supercruise', cruise: false })
    expect(sim.step(FSD_CHARGE_S / 2)).toBe(true)
    expect(sim.state.fsd).toBeCloseTo(0.5)
    sim.step(FSD_CHARGE_S)
    expect(sim.takeEvents()).toEqual(['supercruise'])
    expect(sim.state).toMatchObject({ fsdMode: 'none', fsd: 0, cruise: true })
    expect(sim.step(1)).toBe(false)

    press(sim, 'Supercruise')
    expect(sim.takeEvents()).toEqual(['drop'])
    expect(sim.state.cruise).toBe(false)
  })

  it('counts down after charging for hyperspace, then jumps and arrives in supercruise', () => {
    const sim = started()
    press(sim, 'Hyperspace')
    sim.step(FSD_CHARGE_S)
    expect(sim.state).toMatchObject({ fsdMode: 'hyperspace', fsd: 1, countdown: HYPER_COUNTDOWN_S })
    expect(sim.takeEvents()).toEqual([])
    expect(sim.step(HYPER_COUNTDOWN_S / 2)).toBe(true)
    expect(sim.state.countdown).toBeCloseTo(HYPER_COUNTDOWN_S / 2)
    sim.step(HYPER_COUNTDOWN_S)
    expect(sim.takeEvents()).toEqual(['hyperspace'])
    expect(sim.state).toMatchObject({ fsdMode: 'none', fsd: 0, countdown: 0, cruise: true })
  })

  it('jumps from supercruise too, and stays in supercruise', () => {
    const sim = started()
    press(sim, 'Supercruise')
    sim.step(FSD_CHARGE_S)
    press(sim, 'Hyperspace')
    expect(sim.state).toMatchObject({ fsdMode: 'hyperspace', cruise: true })
    sim.step(FSD_CHARGE_S)
    sim.step(HYPER_COUNTDOWN_S)
    expect(sim.takeEvents()).toEqual(['supercruise', 'hyperspace'])
    expect(sim.state.cruise).toBe(true)
  })

  it('brings the landing gear up, and keeps it up, whenever the drive is used', () => {
    for (const drive of ['Supercruise', 'Hyperspace', 'HyperSuperCombination']) {
      const sim = started()
      press(sim, 'LandingGearToggle')
      expect(sim.state.gear).toBe(true)
      press(sim, drive)
      expect(sim.state.gear, `${drive}: gear up as the charge starts`).toBe(false)
      // Trying to lower it while charging does nothing.
      press(sim, 'LandingGearToggle')
      expect(sim.state.gear).toBe(false)
      sim.step(FSD_CHARGE_S)
      sim.step(HYPER_COUNTDOWN_S)
      expect(sim.state).toMatchObject({ cruise: true, gear: false })
      // Nor in supercruise.
      press(sim, 'LandingGearToggle')
      expect(sim.state.gear).toBe(false)
      // Back in normal space it stays up until asked for again.
      press(sim, 'Supercruise')
      expect(sim.state).toMatchObject({ cruise: false, gear: false })
      press(sim, 'LandingGearToggle')
      expect(sim.state.gear).toBe(true)
    }
  })

  it('keeps the hardpoints stowed while the drive is charging, counting down or in supercruise', () => {
    for (const drive of ['Supercruise', 'Hyperspace']) {
      const sim = started()
      press(sim, 'DeployHardpointToggle')
      expect(sim.state.hardpoints).toBe(true)
      press(sim, drive)
      expect(sim.state.hardpoints, `${drive}: stowed as the charge starts`).toBe(false)
      // Neither the hardpoint button nor the trigger brings them out, and nothing fires.
      press(sim, 'DeployHardpointToggle')
      expect(sim.state.hardpoints).toBe(false)
      sim.setControls(controls({ held: ['PrimaryFire', 'SecondaryFire'] }))
      expect(sim.state).toMatchObject({ hardpoints: false, firePrimary: false, fireSecondary: false })
      sim.setControls(controls())
      sim.step(FSD_CHARGE_S)
      sim.step(HYPER_COUNTDOWN_S)
      expect(sim.state.cruise).toBe(true)
      press(sim, 'DeployHardpointToggle')
      sim.setControls(controls({ held: ['PrimaryFire'] }))
      expect(sim.state).toMatchObject({ hardpoints: false, firePrimary: false })
      sim.setControls(controls())
      // Back in normal space they stay stowed until asked for, and then work again.
      press(sim, 'Supercruise')
      expect(sim.state).toMatchObject({ cruise: false, hardpoints: false })
      sim.setControls(controls({ held: ['PrimaryFire'] }))
      expect(sim.state).toMatchObject({ hardpoints: true, firePrimary: true })
    }
  })

  it('does not bring the hardpoints back out when a trigger held through a cancelled charge is still held', () => {
    const sim = started()
    press(sim, 'Supercruise')
    sim.setControls(controls({ held: ['PrimaryFire'] }))
    sim.setControls(controls({ held: ['PrimaryFire', 'Supercruise'] }))
    sim.setControls(controls({ held: ['PrimaryFire'] }))
    // The charge is cancelled; the trigger was pressed while they could not deploy.
    expect(sim.state).toMatchObject({ fsdMode: 'none', hardpoints: false, firePrimary: true })
  })

  it('closes the cargo scoop, and keeps it closed, whenever the drive is used', () => {
    for (const drive of ['Supercruise', 'Hyperspace', 'HyperSuperCombination']) {
      const sim = started()
      press(sim, 'ToggleCargoScoop')
      expect(sim.state.scoop).toBe(true)
      press(sim, drive)
      expect(sim.state.scoop, `${drive}: scoop closed as the charge starts`).toBe(false)
      press(sim, 'ToggleCargoScoop')
      expect(sim.state.scoop).toBe(false)
      sim.step(FSD_CHARGE_S)
      sim.step(HYPER_COUNTDOWN_S)
      press(sim, 'ToggleCargoScoop')
      expect(sim.state).toMatchObject({ cruise: true, scoop: false })
      // Back in normal space it stays closed until asked for again.
      press(sim, 'Supercruise')
      expect(sim.state).toMatchObject({ cruise: false, scoop: false })
      press(sim, 'ToggleCargoScoop')
      expect(sim.state.scoop).toBe(true)
    }
  })

  it('does not reopen a scoop held open on a switch when the ship leaves supercruise', () => {
    // As in the author's bindings: the scoop is a hold-type binding on a latching switch.
    const hold = ['ToggleCargoScoop']
    const sim = started(controls({ hold }))
    sim.setControls(controls({ hold, held: hold }))
    expect(sim.state.scoop).toBe(true)
    sim.setControls(controls({ hold, held: [...hold, 'Supercruise'] }))
    sim.setControls(controls({ hold, held: hold }))
    expect(sim.state.scoop).toBe(false)
    sim.step(FSD_CHARGE_S)
    expect(sim.state).toMatchObject({ cruise: true, scoop: false })
    // Dropping out with the supercruise button: the switch is still on, the scoop stays closed.
    sim.setControls(controls({ hold, held: [...hold, 'Supercruise'] }))
    sim.setControls(controls({ hold, held: hold }))
    expect(sim.state).toMatchObject({ cruise: false, scoop: false })
    sim.setControls(controls({ hold, held: hold, roll: 0.3 }))
    expect(sim.state.scoop).toBe(false)
    // Switch off and on again: now it opens.
    sim.setControls(controls({ hold }))
    sim.setControls(controls({ hold, held: hold }))
    expect(sim.state.scoop).toBe(true)
  })

  it('does not reopen a held scoop when the switch was turned on during supercruise', () => {
    const hold = ['ToggleCargoScoop']
    const sim = started(controls({ hold }))
    press(sim, 'Supercruise', { hold })
    sim.step(FSD_CHARGE_S)
    sim.setControls(controls({ hold, held: hold }))
    expect(sim.state.scoop).toBe(false)
    sim.setControls(controls({ hold, held: [...hold, 'Supercruise'] }))
    sim.setControls(controls({ hold, held: hold }))
    expect(sim.state).toMatchObject({ cruise: false, scoop: false })
  })

  it('keeps a held gear binding up after the drive is used, until it is let go and held again', () => {
    const hold = ['LandingGearToggle']
    const sim = started(controls({ hold }))
    sim.setControls(controls({ hold, held: hold }))
    expect(sim.state.gear).toBe(true)
    sim.setControls(controls({ hold, held: [...hold, 'Supercruise'] }))
    expect(sim.state.gear).toBe(false)
    // A cancelled charge does not put it back down either.
    sim.setControls(controls({ hold, held: hold }))
    sim.setControls(controls({ hold, held: [...hold, 'Supercruise'] }))
    sim.setControls(controls({ hold, held: hold }))
    expect(sim.state).toMatchObject({ fsdMode: 'none', gear: false })
    sim.setControls(controls({ hold }))
    sim.setControls(controls({ hold, held: hold }))
    expect(sim.state.gear).toBe(true)
  })

  it('keeps lateral and vertical thrust while the drive charges or counts down in normal space, and ignores them in supercruise', () => {
    for (const drive of ['Supercruise', 'Hyperspace', 'HyperSuperCombination']) {
      const thrust = { lateral: 1, vertical: -0.5, ahead: 0.4, pitch: 0.3 }
      const sim = started(controls(thrust))
      expect(sim.state).toMatchObject(thrust)
      // Charging from normal space: the thrusters still work.
      press(sim, drive, thrust)
      expect(sim.state, `${drive}: thrust as the charge starts`).toMatchObject({ fsdMode: FSD_MODE[drive], ...thrust })
      sim.step(FSD_CHARGE_S / 2)
      sim.setControls(controls({ lateral: -1, vertical: 1 }))
      expect(sim.state, `${drive}: thrust half way through the charge`).toMatchObject({ lateral: -1, vertical: 1 })
      sim.setControls(controls(thrust))
      sim.step(FSD_CHARGE_S)
      if (drive === 'Hyperspace') {
        // And through the countdown.
        expect(sim.state.countdown).toBeGreaterThan(0)
        expect(sim.state, 'thrust during the countdown').toMatchObject({ cruise: false, lateral: 1, vertical: -0.5 })
        sim.step(HYPER_COUNTDOWN_S)
      }
      // The drive engages with the thrust still held over: it stops there and then, though the
      // input has not changed. The rest of the controls carry on.
      expect(sim.state, `${drive}: no thrust once in supercruise`).toMatchObject({ cruise: true, lateral: 0, vertical: 0, ahead: 0.4, pitch: 0.3 })
      // Moving them in supercruise does nothing.
      sim.setControls(controls({ lateral: -1, vertical: 1 }))
      expect(sim.state).toMatchObject({ lateral: 0, vertical: 0 })
      sim.setControls(controls(thrust))
      // Back in normal space they answer at once, without the input having to be let go first.
      press(sim, 'Supercruise', thrust)
      expect(sim.state).toMatchObject({ cruise: false, lateral: 1, vertical: -0.5 })
    }
  })

  it('ignores lateral and vertical thrust through a jump started in supercruise, cancelled or not', () => {
    const thrust = { lateral: -0.6, vertical: 1 }
    const sim = started(controls(thrust))
    press(sim, 'Supercruise', thrust)
    sim.step(FSD_CHARGE_S)
    expect(sim.state).toMatchObject({ cruise: true, lateral: 0, vertical: 0 })
    // Charging for a jump from supercruise: the ship is still in supercruise.
    press(sim, 'Hyperspace', thrust)
    expect(sim.state).toMatchObject({ fsdMode: 'hyperspace', lateral: 0, vertical: 0 })
    sim.step(FSD_CHARGE_S)
    sim.step(1)
    expect(sim.state.countdown).toBeGreaterThan(0)
    expect(sim.state).toMatchObject({ lateral: 0, vertical: 0 })
    // Cancelling leaves it in supercruise.
    press(sim, 'Hyperspace', thrust)
    expect(sim.state).toMatchObject({ fsdMode: 'none', cruise: true, lateral: 0, vertical: 0 })
    // And a jump that goes through arrives in supercruise.
    press(sim, 'Hyperspace', thrust)
    sim.step(FSD_CHARGE_S)
    sim.step(HYPER_COUNTDOWN_S)
    expect(sim.takeEvents()).toContain('hyperspace')
    expect(sim.state).toMatchObject({ cruise: true, lateral: 0, vertical: 0 })
  })

  it('switches the overcharge on and off with boost while in supercruise', () => {
    const sim = started()
    press(sim, 'UseBoostJuice')
    expect(sim.takeEvents()).toEqual(['boost'])
    expect(sim.state.sco).toBe(false)

    press(sim, 'Supercruise')
    sim.step(FSD_CHARGE_S)
    sim.takeEvents()
    press(sim, 'UseBoostJuice')
    expect(sim.state.sco).toBe(true)
    expect(sim.takeEvents()).toEqual([])
    press(sim, 'UseBoostJuice')
    expect(sim.state.sco).toBe(false)
  })

  it('ends the overcharge when the ship drops out or jumps', () => {
    const sim = started()
    press(sim, 'Supercruise')
    sim.step(FSD_CHARGE_S)
    press(sim, 'UseBoostJuice')
    press(sim, 'Supercruise')
    expect(sim.state).toMatchObject({ cruise: false, sco: false })

    press(sim, 'Supercruise')
    sim.step(FSD_CHARGE_S)
    press(sim, 'UseBoostJuice')
    press(sim, 'Hyperspace')
    sim.step(FSD_CHARGE_S)
    expect(sim.state.sco).toBe(true)
    sim.step(HYPER_COUNTDOWN_S)
    expect(sim.state).toMatchObject({ cruise: true, sco: false })
  })

  it('treats the combined frame shift button as supercruise', () => {
    const sim = started()
    press(sim, 'HyperSuperCombination')
    expect(sim.state.fsdMode).toBe('supercruise')
  })

  it('cancels on a second press, while charging or counting down', () => {
    const sim = started()
    press(sim, 'HyperSuperCombination')
    sim.step(1)
    press(sim, 'HyperSuperCombination')
    expect(sim.state).toMatchObject({ fsdMode: 'none', fsd: 0 })
    sim.step(FSD_CHARGE_S * 2)

    press(sim, 'Hyperspace')
    sim.step(FSD_CHARGE_S)
    sim.step(1)
    press(sim, 'Supercruise')
    expect(sim.state).toMatchObject({ fsdMode: 'none', fsd: 0, countdown: 0, cruise: false })
    sim.step(HYPER_COUNTDOWN_S * 2)
    expect(sim.takeEvents()).toEqual([])
  })
})

describe('live input off', () => {
  it('returns the ship to rest', () => {
    const sim = started(controls({ throttle: 1 }))
    press(sim, 'LandingGearToggle', { throttle: 1 })
    sim.setControls(controls({ throttle: 1, pitch: 1, held: ['PrimaryFire'] }))
    sim.setControls(null)
    expect(sim.state).toMatchObject({ pitch: 0, speed: 0, gear: false, hardpoints: false, firePrimary: false })
    expect(sim.step(1)).toBe(false)
  })
})
