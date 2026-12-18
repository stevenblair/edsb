import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { TiltFilter } from '../input/tilt'
import { readShipControls, shipPlan } from './controls'
import { TILT_FULL_DEG, steerWithTilt, tiltAngles, tiltPush as pushOf, type TiltAngles } from './tilt-steer'
import { parseBinds } from '../core'
import sample from '../../assets/sample.binds?raw'
import { applyLayout, frontierPadContextLayout } from '../layouts'

/** A tilt: front up by `pitch` degrees, then rolled right side down by `roll` degrees about the front. */
function held(pitch: number, roll: number): [number, number, number, number] {
  const p = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), (pitch * Math.PI) / 180)
  const r = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, -1), (roll * Math.PI) / 180)
  const q = p.multiply(r)
  return [q.x, q.y, q.z, q.w]
}

const pad = (tilt?: [number, number, number, number], axes: Record<string, number> = {}, turn?: number) => ({
  GamePad: { keys: new Set<string>(), axes: { GamePad_LStickX: 0, GamePad_LStickY: 0, GamePad_RStickX: 0, GamePad_RStickY: 0, ...axes }, tilt, turn },
})
const tiltPush = (q: [number, number, number, number], level: TiltAngles) => {
  const p = pushOf(tiltAngles(q), level)
  return { x: p.x, y: p.y }
}

describe('steering by tilting the Steam Controller', () => {
  it('reads how it is held: front up and right side down', () => {
    const a = tiltAngles(held(40, 10))
    expect(a.pitch).toBeCloseTo(40, 3)
    expect(a.roll).toBeCloseTo(10, 3)
  })

  it('pushes the stick from level: tip forward is up, roll right is right, all the way at 30°', () => {
    const level = tiltAngles(held(40, 0))
    expect(tiltPush(held(40, 0), level)).toEqual({ x: 0, y: 0 })
    expect(tiltPush(held(41, 1), level)).toEqual({ x: 0, y: 0 }) // a steady hand
    const fwd = tiltPush(held(40 - TILT_FULL_DEG, 0), level)
    expect(fwd.y).toBeCloseTo(1, 3)
    expect(fwd.x).toBeCloseTo(0, 3)
    expect(tiltPush(held(55, 0), level).y).toBeLessThan(-0.4)
    expect(tiltPush(held(40, 16), level).x).toBeCloseTo(0.5, 2)
    expect(tiltPush(held(40, -60), level).x).toBe(-1)
  })

  it('adds the push to the chosen stick only, and leaves the poses alone when off or without a tilt', () => {
    const poses = pad(held(25, 16), { GamePad_LStickX: 0.8 })
    const level = tiltAngles(held(40, 0))
    expect(steerWithTilt(poses, 'off', level)).toBe(poses)
    expect(steerWithTilt(pad(), 'left', level)).toEqual(pad())
    // Twisting pushes the other stick sideways: to the right, right.
    const twisted = steerWithTilt(pad(held(40, 0), {}, 16), 'left', level).GamePad!.axes
    expect(twisted.GamePad_RStickX).toBeCloseTo(0.5, 2)
    expect(twisted.GamePad_LStickX).toBe(0)
    expect(steerWithTilt(pad(held(40, 0), {}, -60), 'right', level).GamePad!.axes.GamePad_LStickX).toBe(-1)
    const left = steerWithTilt(poses, 'left', level).GamePad!.axes
    expect(left.GamePad_LStickX).toBe(1) // 0.8 + 0.5, held at the end
    expect(left.GamePad_LStickY).toBeGreaterThan(0.4)
    expect(left.GamePad_RStickX).toBe(0)
    const right = steerWithTilt(poses, 'right', level).GamePad!.axes
    expect(right.GamePad_RStickX).toBeCloseTo(0.5, 2)
    expect(right.GamePad_LStickX).toBe(0.8)
    expect(poses.GamePad.axes.GamePad_LStickX).toBe(0.8) // not changed in place
  })

  it('flies the ship through the bindings: tipping the controller forward with the left stick puts the nose down', () => {
    // The console preset beside the author's file (as in controls.test.ts): the left stick pitches and rolls.
    const plan = shipPlan(applyLayout(parseBinds(sample), frontierPadContextLayout(), 'all').doc)
    const level = tiltAngles(held(40, 0))
    const steered = steerWithTilt(pad(held(20, 0)), 'left', level)
    const viaTilt = readShipControls(plan, steered)
    const viaStick = readShipControls(plan, pad(undefined, { GamePad_LStickY: steered.GamePad!.axes.GamePad_LStickY }))
    expect(viaTilt.pitch).toBeLessThan(-0.6) // nose down
    expect(viaTilt.pitch).toBeCloseTo(viaStick.pitch, 6)
    expect(viaTilt.roll).toBeCloseTo(viaStick.roll, 6)
    // Twisted 16° to the right: the right stick pushed half way right, whatever that does (yaw in
    // the Steam Controller's own layout; lateral thrust here, beside the author's stick and throttle).
    const twisted = readShipControls(plan, steerWithTilt(pad(held(40, 0), {}, 16), 'left', level))
    const viaRight = readShipControls(plan, pad(undefined, { GamePad_RStickX: 0.5 }))
    expect(Math.abs(viaRight.yaw) + Math.abs(viaRight.lateral)).toBeGreaterThan(0.4)
    expect(twisted.yaw).toBeCloseTo(viaRight.yaw, 2)
    expect(twisted.lateral).toBeCloseTo(viaRight.lateral, 2)
    expect(twisted.pitch).toBe(0)
  })

  it('works on what the motion filter gives', () => {
    const f = new TiltFilter()
    const s = Math.sin(Math.PI / 6)
    // Lying flat, then rolled 30° right side down (gravity only).
    const level = tiltAngles(f.update({ accel: [0, 0, 1], gyro: [0, 0, 0] }, 0))
    let q = f.update({ accel: [-s, 0, Math.cos(Math.PI / 6)], gyro: [0, 0, 0] }, 0.016)
    for (let i = 0; i < 400; i++) q = f.update({ accel: [-s, 0, Math.cos(Math.PI / 6)], gyro: [0, 0, 0] }, 0.016)
    expect(pushOf(tiltAngles(q), level).x).toBeCloseTo(1, 1)
  })
})
