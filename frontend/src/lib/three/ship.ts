// The ship (the Mandalay, or the Sidewinder) that flies in front of the HOTAS and does what the
// controls ask of it.
// ShipSim (ship/sim.ts) holds the ship's state; this file eases the model towards that state and
// runs the effects. Like the device models it only asks for frames while something moves.
import * as THREE from 'three'
import type { ShipControls } from '../ship/controls'
import { ShipSim, type ShipEvent } from '../ship/sim'
import { CHAFF_COUNT, SHIP_SPAN, STREAK_COUNT, WING_THRUSTER_COLOR, WING_THRUSTER_HALO, buildShipParts, setGlow, type Gun, type ShipParts } from './ship-parts/hull'
import type { GearLeg } from './ship-parts/common'
import { buildSidewinderParts } from './ship-parts/sidewinder'

/** The ships the app can show. Each is built from its own parts and does everything the same way. */
export type ShipKind = 'mandalay' | 'sidewinder'
export const SHIP_KINDS: readonly { id: ShipKind; name: string }[] = [
  { id: 'mandalay', name: 'Mandalay' },
  { id: 'sidewinder', name: 'Sidewinder' },
]
const PARTS: Record<ShipKind, () => ShipParts> = { mandalay: buildShipParts, sidewinder: buildSidewinderParts }

/** Wing span in scene units (the devices are built at 100 mm = 1 unit). */
export const SHIP_SPAN_UNITS = 4.6

const D = THREE.MathUtils.DEG2RAD

/** How far the model leans and drifts for a full command. One place to tune the feel. */
export const SHIP_MOTION = {
  /** Nose up/down, bank and nose left/right at full deflection. */
  pitch: 26 * D,
  roll: 42 * D,
  yaw: 26 * D,
  /** Drift for full lateral / vertical / fore-aft thrust (scene units). */
  slide: 0.42,
  rise: 0.3,
  surge: 0.28,
  /** Extra forward surge at full throttle, and during a boost. */
  speedSurge: 0.18,
  boostSurge: 0.5,
  /** Response rates (1/s): higher is snappier. */
  rateAttitude: 7,
  rateDrift: 4,
  rateSpeed: 3,
  ratePart: 3.2,
} as const

/**
 * Hardpoints run out like machinery, at a steady pace: the bay doors swing open, a short pause,
 * then the guns rise out of their bays. Stowing is the same in reverse, so the doors only close
 * once the guns are back inside.
 */
export const HARDPOINTS = {
  /** The whole run, doors and guns, in seconds. */
  deploy: 1.5,
  /** Parts of the run (0..1) the doors take, and where the guns start to rise. */
  doorsEnd: 0.35,
  riseStart: 0.42,
} as const

/** Doors (0 shut .. 1 open) and gun (0 stowed .. 1 out) at `t` through the hardpoint run. */
export function hardpointPhases(t: number): { doors: number; rise: number } {
  const H = HARDPOINTS
  return { doors: smooth(t / H.doorsEnd), rise: smooth((t - H.riseStart) / (1 - H.riseStart)) }
}

/**
 * The landing gear goes down like the hardpoints come out, at a steady pace: the bay doors swing
 * open, each leg swings down out of its well, and then its lower strut slides out to full length.
 * Raising runs the same way back, so the doors only close once the legs are folded inside.
 */
export const LANDING_GEAR = {
  /** The whole run, in seconds. */
  deploy: 2.4,
  /** Parts of the run (0..1): the doors open, the legs swing down, then extend. */
  doorsEnd: 0.28,
  swingStart: 0.3,
  swingEnd: 0.78,
  extendStart: 0.74,
} as const

/** Doors, swing (0 folded .. 1 down) and extension at `t` through the gear run. */
export function gearPhases(t: number): { doors: number; swing: number; extend: number } {
  const G = LANDING_GEAR
  return {
    doors: smooth(t / G.doorsEnd),
    swing: smooth((t - G.swingStart) / (G.swingEnd - G.swingStart)),
    extend: smooth((t - G.extendStart) / (1 - G.extendStart)),
  }
}

/**
 * Frame shift drive timings (seconds). Charging raises the glowing vents on the wing roots.
 * Supercruise: a quick stretch and flash, then pale streaks of light flow past for as long as the
 * ship stays in supercruise. Overcharge (boost in supercruise): the vents come back up, the
 * streaks get faster, longer and denser, and the ship shakes unevenly. Hyperspace: a light opens
 * ahead and the ship is pulled into it, then the witchspace tunnel (dense, fast, coloured streaks
 * and a shuddering ship), then a flash out into supercruise at the other end.
 */
export const FSD_FX = {
  /** Entering supercruise. */
  engage: 0.9,
  /** Dropping out of supercruise. */
  drop: 0.8,
  /** Whole hyperspace jump, and its opening and closing parts. */
  hyper: 6,
  hyperIn: 0.9,
  hyperOut: 1,
  /** How long the vents take to rise out of, or sink back into, their sockets. */
  vent: 3.2,
} as const

/**
 * How far the wing engines swivel for a full pitch, roll and yaw command. They push the tail the
 * way the turn needs: for nose up both nozzles tilt up, for a roll they tilt opposite ways (the
 * wing going down has its nozzle up), and for yaw both swing a little sideways. Lateral and
 * vertical thrust leave them pointing aft.
 */
export const WING_ENGINE_SWING = {
  pitch: 22 * D,
  roll: 18 * D,
  yaw: 6 * D,
} as const

/**
 * The wing thrusters' panels glow brighter while the frame shift drive charges (with the charge)
 * and while it is overcharged: this is their colour at the brightest, and the halo's strength.
 */
export const WING_THRUSTER_HOT = { color: 0xffe6a8, halo: 1.05 } as const
/**
 * A boost, and a shield flash, hold for this long and then fade. Pressing again while one is
 * still going keeps it going from where it is: the level never drops back to start over.
 */
const BOOST_S = 2.1
const HEATSINK_S = 1.4
const CHAFF_S = 1.6
const SHIELD_S = 0.45
/** Pulse laser: seconds on, seconds per cycle. */
const PULSE_ON = 0.09
const PULSE_CYCLE = 0.26
const EPS = 0.0015

/** The streaks fly from STREAK_FRONT to STREAK_BACK (metres along the ship's axis). */
const STREAK_FRONT = -50
const STREAK_BACK = 54
/** Supercruise shows this share of the streaks; witchspace shows them all. */
const CRUISE_DENSITY = 0.38
const CRUISE_COLOR: [number, number, number] = [0.6, 0.8, 1]
const TUNNEL_COLORS: [number, number, number][] = [
  [0.55, 0.9, 1],
  [0.72, 0.5, 1],
  [1, 0.62, 0.3],
]

export interface ShipModel {
  /** Root: position it in the scene; everything inside is the ship's own business. */
  object: THREE.Group
  /** Size of the ship at rest (scene units), centred on `object`. */
  size: THREE.Vector3
  /** What the hardware asks for now; null = live input off, the ship returns to rest. */
  setControls(c: ShipControls | null): void
  /** Advance by `dt` seconds. True while anything is still moving or glowing differently. */
  update(dt: number): boolean
  dispose(): void
}

/** Exponential approach of `cur` to `target`; snaps when close. */
function approach(cur: number, target: number, rate: number, dt: number): number {
  const d = target - cur
  if (Math.abs(d) < EPS) return target
  return cur + d * (1 - Math.exp(-rate * dt))
}

const smooth = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t))

/** Moves `cur` towards `target` at a steady `rate` per second (machinery, not a spring). */
function toward(cur: number, target: number, rate: number, dt: number): number {
  const step = rate * dt
  return Math.abs(target - cur) <= step ? target : cur + Math.sign(target - cur) * step
}

/**
 * Smooth noise in -1..1: a different value at each whole `t`, eased between them. Used for the
 * uneven shake of an overcharged drive, which a plain sine wave would make look mechanical.
 */
function noise(t: number, seed: number): number {
  const at = (i: number) => {
    const s = Math.sin(i * 127.1 + seed * 311.7) * 43758.5453
    return (s - Math.floor(s)) * 2 - 1
  }
  const i = Math.floor(t)
  return at(i) + (at(i + 1) - at(i)) * smooth(t - i)
}

export function buildShipModel(kind: ShipKind = 'mandalay'): ShipModel {
  const parts: ShipParts = PARTS[kind]()
  const S = (SHIP_SPAN_UNITS * (parts.displayScale ?? 1)) / parts.span
  // The effects below are laid out in metres for the Mandalay: this scales them to the ship shown.
  const k = parts.span / SHIP_SPAN
  const object = new THREE.Group()
  object.name = 'ship'
  // drift: thrust and speed offsets. attitude: yaw, then pitch, then roll, like an aircraft.
  const drift = new THREE.Group()
  const attitude = new THREE.Group()
  attitude.rotation.order = 'YXZ'
  parts.root.scale.setScalar(S)
  attitude.add(parts.root)
  drift.add(attitude)
  object.add(drift)
  for (const m of parts.solids) {
    m.castShadow = true
    m.receiveShadow = true
  }
  object.updateMatrixWorld(true)
  // The fixed hull only: beams, light cones and the shield bubble reach far beyond the ship.
  const size = parts.bounds.getSize(new THREE.Vector3()).multiplyScalar(S)

  const sim = new ShipSim()
  const cur = { pitch: 0, roll: 0, yaw: 0, x: 0, y: 0, z: 0, speed: 0, gear: 0, guns: 0, scoop: 0, lights: 0, fsd: 0, vent: 0, cruise: 0, sco: 0, boost: 0, shield: 0 }
  // Effect clocks: seconds left (0 = idle).
  const fx = { boost: 0, heatsink: 0, chaff: 0, shield: 0, engage: 0, drop: 0, hyper: 0 }
  let pulse = 0
  let clock = 0
  let dirty = true

  const chaffVel = new Float32Array(CHAFF_COUNT * 3)
  const chaffPos = parts.chaff.geometry.getAttribute('position') as THREE.BufferAttribute

  // ---- streaks: each has a place around the ship's axis, a position along it, a speed and a length.
  const streakPos = parts.streaks.geometry.getAttribute('position') as THREE.BufferAttribute
  const streakCol = parts.streaks.geometry.getAttribute('color') as THREE.BufferAttribute
  const streak = { x: new Float32Array(STREAK_COUNT), y: new Float32Array(STREAK_COUNT), z: new Float32Array(STREAK_COUNT), v: new Float32Array(STREAK_COUNT), len: new Float32Array(STREAK_COUNT) }
  let seed = 7919
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0
    return seed / 4294967296
  }
  const respawn = (i: number, z: number) => {
    // A flattened ring around the ship, so the streaks stay near its own height.
    const a = rnd() * Math.PI * 2
    const r = (11 + rnd() * 33) * k
    streak.x[i] = Math.cos(a) * r
    streak.y[i] = k + Math.sin(a) * r * 0.45
    streak.z[i] = z
    streak.v[i] = (110 + rnd() * 80) * k
    streak.len[i] = (9 + rnd() * 9) * k
  }
  const front = STREAK_FRONT * k
  const back = STREAK_BACK * k
  for (let i = 0; i < STREAK_COUNT; i++) respawn(i, front + rnd() * (back - front))

  /** How deep into the witchspace tunnel the ship is: 0 outside, 1 in the middle of the jump. */
  const tunnel = () => {
    if (fx.hyper <= 0) return 0
    const t = FSD_FX.hyper - fx.hyper
    return Math.min(smooth(t / FSD_FX.hyperIn), smooth(fx.hyper / FSD_FX.hyperOut))
  }

  function stepStreaks(dt: number, level: number, deep: number, over: number) {
    const shown = Math.round(STREAK_COUNT * (CRUISE_DENSITY + (1 - CRUISE_DENSITY) * Math.max(deep, 0.7 * over)))
    const speed = 1 + 1.5 * deep + 1.6 * over
    const stretch = 1 + 1.8 * deep + 1.2 * over
    for (let i = 0; i < STREAK_COUNT; i++) {
      streak.z[i] += streak.v[i] * speed * dt
      if (streak.z[i] > back) respawn(i, front - rnd() * 8 * k)
      const z = streak.z[i]
      const on = i < shown
      const tail = on ? streak.len[i] * stretch : 0
      streakPos.setXYZ(i * 2, streak.x[i], streak.y[i], z)
      streakPos.setXYZ(i * 2 + 1, streak.x[i], streak.y[i], z - tail)
      // Fades in ahead of the ship and out behind it; the tail end is dark, so each reads as a streak.
      const b = on ? level * Math.sin(Math.PI * Math.min(1, Math.max(0, (z - front) / (back - front)))) : 0
      const c = TUNNEL_COLORS[i % TUNNEL_COLORS.length]
      streakCol.setXYZ(i * 2, b * (CRUISE_COLOR[0] + (c[0] - CRUISE_COLOR[0]) * deep), b * (CRUISE_COLOR[1] + (c[1] - CRUISE_COLOR[1]) * deep), b * (CRUISE_COLOR[2] + (c[2] - CRUISE_COLOR[2]) * deep))
      streakCol.setXYZ(i * 2 + 1, 0, 0, 0)
    }
    streakPos.needsUpdate = true
    streakCol.needsUpdate = true
  }

  function start(e: ShipEvent) {
    if (e === 'boost') fx.boost = BOOST_S
    else if (e === 'heatsink') fx.heatsink = HEATSINK_S
    else if (e === 'shieldcell' || e === 'ecm') fx.shield = SHIELD_S
    else if (e === 'supercruise') fx.engage = FSD_FX.engage
    else if (e === 'drop') fx.drop = FSD_FX.drop
    else if (e === 'hyperspace') fx.hyper = FSD_FX.hyper
    else if (e === 'chaff') {
      fx.chaff = CHAFF_S
      // A fixed pattern (no randomness needed): a spray out of the tail, fanning as it falls.
      for (let i = 0; i < CHAFF_COUNT; i++) {
        const a = i * 2.399963 // golden angle
        const r = 0.35 + 0.65 * ((i * 7) % 11) / 10
        chaffPos.setXYZ(i, Math.cos(a) * 2 * k, -2.5 * k, 16 * k)
        chaffVel[i * 3] = Math.cos(a) * 9 * r * k
        chaffVel[i * 3 + 1] = (-3 + Math.sin(a) * 6 * r) * k
        chaffVel[i * 3 + 2] = (14 + 10 * r) * k
      }
      chaffPos.needsUpdate = true
    }
  }

  /** A gun and its bay at `t` through the deploy (0 stowed, 1 out): see HARDPOINTS. */
  const setGun = (g: Gun, t: number) => {
    const { doors, rise } = hardpointPhases(t)
    for (const d of g.doors) d.hinge.rotation.z = d.open * doors
    g.obj.visible = rise > 0
    g.obj.position.y = g.stowed + (g.out - g.stowed) * rise
  }
  /** A landing leg and its bay at `t` through the gear run (0 up, 1 down): see LANDING_GEAR. */
  const legQuat = new THREE.Quaternion()
  const setLeg = (g: GearLeg, t: number) => {
    const { doors, swing, extend } = gearPhases(t)
    for (const d of g.doors) d.hinge.rotation.z = d.open * doors
    g.pivot.visible = swing > 0
    g.pivot.rotation.x = g.stowed * (1 - swing)
    g.pivot.rotation.z = g.splay * swing
    g.slide.position.y = g.inY + (g.outY - g.inY) * extend
    // The foot stays level, however the leg is turned.
    g.foot.quaternion.copy(legQuat.setFromEuler(g.pivot.rotation).invert())
  }
  const opacityOf = (m: THREE.Mesh | THREE.Points) => m.material as THREE.Material & { opacity: number }
  const thrusterCold = new THREE.Color(parts.wingThrusterColor)
  const thrusterHot = new THREE.Color(WING_THRUSTER_HOT.color)

  function apply() {
    const M = SHIP_MOTION
    const st = sim.state
    const boost = cur.boost

    // ---- frame shift drive: where each effect is in its run (0..1)
    const engage = fx.engage > 0 ? 1 - fx.engage / FSD_FX.engage : -1
    const drop = fx.drop > 0 ? 1 - fx.drop / FSD_FX.drop : -1
    const hyperT = fx.hyper > 0 ? FSD_FX.hyper - fx.hyper : -1
    const deep = tunnel()
    // Opening of the jump: the pull towards the light ahead.
    const pull = hyperT >= 0 ? smooth(hyperT / FSD_FX.hyperIn) * (1 - smooth((hyperT - FSD_FX.hyperIn) / 0.35)) : 0
    const arrive = hyperT >= 0 ? smooth(1 - fx.hyper / FSD_FX.hyperOut) : 0
    const engagePulse = engage >= 0 ? Math.sin(engage * Math.PI) : 0
    const dropPulse = drop >= 0 ? Math.sin(drop * Math.PI) : 0

    // In the tunnel the ship shudders evenly; an overcharged drive throws it about unevenly.
    const shake = deep * (1 - arrive)
    const over = cur.sco
    const rough = over * (0.55 + 0.45 * noise(clock * 1.7, 9))
    attitude.rotation.set(
      cur.pitch * M.pitch + shake * 0.012 * Math.sin(clock * 29 + 1) + rough * 0.03 * noise(clock * 11, 1),
      -cur.yaw * M.yaw + shake * 0.008 * Math.sin(clock * 23) + rough * 0.02 * noise(clock * 9, 2),
      -cur.roll * M.roll + shake * 0.022 * Math.sin(clock * 37) + rough * 0.06 * noise(clock * 13, 3),
    )
    // Entering supercruise and being pulled into the jump stretch the ship along its nose.
    attitude.scale.set(1, 1, 1 + 0.45 * engagePulse + 0.7 * pull)
    const fsdSurge = 0.45 * engagePulse + 0.12 * cur.cruise + 0.22 * over + 0.5 * pull + 0.2 * deep - 0.3 * dropPulse
    drift.position.set(
      cur.x * M.slide + rough * 0.035 * noise(clock * 7, 4),
      cur.y * M.rise + rough * 0.03 * noise(clock * 8, 5),
      -(cur.z * M.surge + cur.speed * M.speedSurge + boost * M.boostSurge + fsdSurge),
    )

    // Wing engines swivel to help the ship turn (see WING_ENGINE_SWING).
    const W = WING_ENGINE_SWING
    for (const e of parts.wingEngines) {
      const side = Math.sign(e.position.x)
      e.rotation.x = -cur.pitch * W.pitch - side * cur.roll * W.roll
      e.rotation.y = cur.yaw * W.yaw
    }
    const ahead = Math.max(0, cur.speed)
    // The four round engines go dark in supercruise (the frame shift drive moves the ship), and
    // light again on dropping out. Charging the drive warms them a little; engaging it is a last flare.
    const lit = 1 - cur.cruise
    const warp = 0.2 * cur.fsd + 0.6 * engagePulse
    for (const p of parts.plumes) {
      const drive = ahead + warp
      const len = (p.idle + p.gain * drive + p.boost * boost) * lit
      const r = p.radius * (1 + 0.25 * boost)
      p.mesh.visible = lit > 0.01
      p.mesh.scale.set(r, r, Math.max(len, 1e-3))
      opacityOf(p.mesh).opacity = (0.55 + 0.45 * Math.min(1, drive + boost)) * lit
      ;(p.throat.material as THREE.MeshBasicMaterial).color.copy(p.color).multiplyScalar(lit)
    }
    // The wing thrusters stay lit throughout, brighter as the drive charges and while it is overcharged.
    const hot = Math.max(cur.fsd, cur.sco)
    parts.wingThrusterGlow.color.copy(thrusterCold).lerp(thrusterHot, hot)
    for (const h of parts.wingThrusterHalos) {
      setGlow(h, WING_THRUSTER_HALO + (WING_THRUSTER_HOT.halo - WING_THRUSTER_HALO) * hot)
      h.scale.set(3.0 * (1 + 0.35 * hot), 1.7 * (1 + 0.35 * hot), 1.8 * (1 + 0.6 * hot))
    }
    const cmd = { lateral: cur.x, vertical: cur.y, ahead: cur.z - Math.max(0, -cur.speed) }
    for (const p of parts.puffs) {
      const a = Math.max(0, cmd[p.on] * p.sign)
      p.mesh.visible = a > 0.03
      if (!p.mesh.visible) continue
      p.mesh.scale.set(0.8, 0.8, p.length * (0.35 + 0.65 * a))
      opacityOf(p.mesh).opacity = 0.45 + 0.55 * Math.min(1, a)
    }

    for (const leg of parts.gear) setLeg(leg, cur.gear)
    for (const g of parts.smallGuns) setGun(g, cur.guns)
    for (const g of parts.mediumGuns) setGun(g, cur.guns)
    // Each ship says which way its scoop swings (the Mandalay's drops its forward edge).
    parts.scoopHinge.rotation.x = cur.scoop * (parts.scoopOpen ?? 52 * D)
    parts.scoopGlow.visible = cur.scoop > 0.02
    opacityOf(parts.scoopGlow).opacity = 0.85 * cur.scoop

    for (const h of parts.headlights) {
      h.visible = cur.lights > 0.02
      opacityOf(h).opacity = 0.26 * cur.lights
    }

    const armed = hardpointPhases(cur.guns).rise > 0.98
    const pulseOn = pulse % PULSE_CYCLE < PULSE_ON
    for (const b of parts.primaryBeams) b.visible = st.firePrimary && armed && pulseOn
    for (const b of parts.secondaryBeams) b.visible = st.fireSecondary && armed

    parts.shield.visible = cur.shield > 0.01
    if (parts.shield.visible) opacityOf(parts.shield).opacity = 0.1 * cur.shield

    // ---- frame shift drive vents: up while the drive charges, brighter as it fills, and a beat
    // on every second of the hyperspace countdown. An overcharge brings them back up, flickering.
    const beat = st.countdown > 0 ? 1 + 0.7 * (st.countdown % 1) ** 2 : 1
    const heat = cur.vent * (0.35 + 1.25 * Math.max(cur.fsd, over * (0.85 + 0.15 * noise(clock * 10, 7)))) * beat
    parts.ventGlow.emissiveIntensity = heat
    for (const v of parts.fsdVents) {
      v.obj.position.y = v.stowed + (v.out - v.stowed) * cur.vent
      v.halo.visible = cur.vent > 0.05
      setGlow(v.halo, Math.min(0.45, 0.22 * heat))
    }

    // ---- light: a burst around the ship going into and out of supercruise; for the jump, a
    // light that opens ahead of the nose, and a burst around the ship on arrival.
    let flash = 0
    let radius = 1
    let ahead0 = 0
    if (engage >= 0) {
      flash = 0.8 * Math.sin(Math.min(1, engage * 1.6) * Math.PI)
      radius = 16 + 34 * engage
    }
    if (drop >= 0) {
      flash = Math.max(flash, 0.9 * (1 - drop) ** 2)
      radius = 48 - 28 * drop
    }
    if (hyperT >= 0) {
      const opening = smooth(hyperT / FSD_FX.hyperIn) * (1 - smooth((hyperT - FSD_FX.hyperIn) / 0.5))
      const closing = fx.hyper < FSD_FX.hyperOut ? Math.sin((fx.hyper / FSD_FX.hyperOut) * Math.PI) ** 0.6 : 0
      if (opening > closing) {
        flash = 1.6 * opening
        radius = 4 + 30 * opening
        ahead0 = -34
      } else if (closing > 0) {
        flash = 1.0 * closing
        radius = 20 + 22 * (1 - fx.hyper / FSD_FX.hyperOut)
      }
    }
    parts.flash.visible = flash > 0.01
    if (parts.flash.visible) {
      parts.flash.position.set(0, k, ahead0 * k)
      parts.flash.scale.setScalar(radius * k)
      setGlow(parts.flash, flash)
    }

    parts.streaks.visible = cur.cruise > 0.01 || deep > 0.01

    parts.heatsink.visible = fx.heatsink > 0
    if (fx.heatsink > 0) {
      const t = 1 - fx.heatsink / HEATSINK_S
      parts.heatsink.position.set(0, (4.2 + 22 * t) * k, (-2 + 6 * t) * k)
      parts.heatsink.rotation.x = t * 5
      opacityOf(parts.heatsink).opacity = 1 - t * t
    }
    parts.chaff.visible = fx.chaff > 0
    if (fx.chaff > 0) opacityOf(parts.chaff).opacity = Math.min(1, (fx.chaff / CHAFF_S) * 1.6)
  }

  function update(dt: number): boolean {
    const M = SHIP_MOTION
    clock += dt
    let moving = sim.step(dt)
    for (const e of sim.takeEvents()) start(e)
    const s = sim.state
    const before = { ...cur }
    cur.pitch = approach(cur.pitch, s.pitch, M.rateAttitude, dt)
    cur.roll = approach(cur.roll, s.roll, M.rateAttitude, dt)
    cur.yaw = approach(cur.yaw, s.yaw, M.rateAttitude, dt)
    cur.x = approach(cur.x, s.lateral, M.rateDrift, dt)
    cur.y = approach(cur.y, s.vertical, M.rateDrift, dt)
    cur.z = approach(cur.z, s.ahead, M.rateDrift, dt)
    cur.speed = approach(cur.speed, s.speed, M.rateSpeed, dt)
    cur.gear = toward(cur.gear, s.gear ? 1 : 0, 1 / LANDING_GEAR.deploy, dt)
    cur.guns = toward(cur.guns, s.hardpoints ? 1 : 0, 1 / HARDPOINTS.deploy, dt)
    cur.scoop = approach(cur.scoop, s.scoop ? 1 : 0, M.ratePart, dt)
    cur.lights = approach(cur.lights, s.lights ? 1 : 0, 10, dt)
    cur.fsd = approach(cur.fsd, s.fsd, 12, dt)
    cur.vent = toward(cur.vent, s.fsdMode !== 'none' || s.sco ? 1 : 0, 1 / FSD_FX.vent, dt)
    cur.cruise = approach(cur.cruise, s.cruise ? 1 : 0, 3, dt)
    cur.sco = approach(cur.sco, s.sco ? 1 : 0, 2.5, dt)
    // Quick to come on, slower to fade; a clock that was topped up just keeps the level where it is.
    cur.boost = approach(cur.boost, fx.boost > 0 ? 1 : 0, fx.boost > 0 ? 7 : 2.4, dt)
    cur.shield = approach(cur.shield, fx.shield > 0 ? 1 : 0, fx.shield > 0 ? 12 : 3.5, dt)
    let key: keyof typeof cur
    for (key in cur) if (cur[key] !== before[key]) moving = true

    let e: keyof typeof fx
    for (e in fx)
      if (fx[e] > 0) {
        fx[e] = Math.max(0, fx[e] - dt)
        moving = true
      }
    if (fx.chaff > 0) {
      for (let i = 0; i < CHAFF_COUNT; i++) {
        chaffVel[i * 3 + 1] -= 9 * k * dt
        chaffPos.setXYZ(
          i,
          chaffPos.getX(i) + chaffVel[i * 3] * dt,
          chaffPos.getY(i) + chaffVel[i * 3 + 1] * dt,
          chaffPos.getZ(i) + chaffVel[i * 3 + 2] * dt,
        )
      }
      chaffPos.needsUpdate = true
    }
    // Supercruise and the tunnel keep the streaks flowing for as long as they last.
    const deep = tunnel()
    if (cur.cruise > 0 || deep > 0) {
      stepStreaks(dt, Math.max(0.6 * cur.cruise + 0.4 * cur.sco, deep), deep, cur.sco)
      moving = true
    }
    // A held trigger keeps the pulse laser cycling.
    if (s.firePrimary || s.fireSecondary) {
      pulse += dt
      moving = true
    } else {
      pulse = 0
    }
    // The frame in which a value reaches its target still counts as moving, so the final values
    // are always the ones drawn.
    if (moving || dirty) apply()
    dirty = false
    return moving
  }

  apply()
  dirty = false

  return {
    object,
    size,
    setControls(c) {
      sim.setControls(c)
      // Live input off: whatever the drive was doing stops with it.
      if (!c) fx.engage = fx.drop = fx.hyper = 0
      dirty = true
    },
    update,
    dispose() {
      const geos = new Set<THREE.BufferGeometry>()
      const mats = new Set<THREE.Material>()
      object.traverse((o) => {
        const m = o as THREE.Mesh
        if (!m.geometry) return
        geos.add(m.geometry)
        for (const mm of Array.isArray(m.material) ? m.material : [m.material]) mats.add(mm)
      })
      geos.forEach((g) => g.dispose())
      mats.forEach((m) => m.dispose())
      object.removeFromParent()
    },
  }
}

const cache = new Map<ShipKind, ShipModel>()

/** The ship, each kind built once for the app's lifetime (like the device models). */
export function getShipModel(kind: ShipKind = 'mandalay'): ShipModel {
  let m = cache.get(kind)
  if (!m) cache.set(kind, (m = buildShipModel(kind)))
  return m
}
