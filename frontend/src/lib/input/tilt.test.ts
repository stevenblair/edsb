import { describe, expect, it } from 'vitest'
import { TiltFilter, rotate, type Motion } from './tilt'
import { scriptedMotion } from './pad'

const still = (accel: [number, number, number]): Motion => ({ accel, gyro: [0, 0, 0] })
/** Where the controller's face points, in the viewer's frame. */
const face = (q: readonly [number, number, number, number]) => rotate(q, [0, 1, 0])
/** Where its front points. */
const front = (q: readonly [number, number, number, number]) => rotate(q, [0, 0, -1])

describe('TiltFilter', () => {
  it('reads a controller lying flat as no tilt', () => {
    const f = new TiltFilter()
    expect(f.update(still([0, 0, 1]), 0)).toEqual([0, 0, 0, 1])
  })

  it('takes how it is tipped from gravity at once', () => {
    const f = new TiltFilter()
    // Front raised 30°: gravity's reaction leans towards the front in the sensor's frame.
    const q = f.update(still([0, Math.sin(Math.PI / 6), Math.cos(Math.PI / 6)]), 0)
    const fr = front(q)
    expect(fr[1]).toBeCloseTo(0.5, 2) // the front is up
    expect(face(q)[2]).toBeCloseTo(0.5, 2) // the face leans towards the player
  })

  it('turns with the gyro: rolling about the front puts the right side down', () => {
    const f = new TiltFilter()
    f.update(still([0, 0, 1]), 0)
    // 90°/s about the forward axis for half a second, shaking (so gravity does not pull back).
    let q = f.update({ accel: [0, 0, 3], gyro: [0, 90, 0] }, 0)
    for (let i = 0; i < 50; i++) q = f.update({ accel: [0, 0, 3], gyro: [0, 90, 0] }, 0.01)
    const up = face(q)
    expect(up[0]).toBeGreaterThan(0.6) // the face turned to the right: right side down
    expect(up[0]).toBeCloseTo(Math.sin(Math.PI / 4), 1)
  })

  it('settles on gravity when the gyro and gravity disagree', () => {
    const f = new TiltFilter()
    f.update(still([0, 0, 1]), 0)
    // Gravity says tipped 30° to the right; nothing turning.
    const s = Math.sin(Math.PI / 6)
    let q = f.update(still([-s, 0, Math.cos(Math.PI / 6)]), 0.016)
    for (let i = 0; i < 300; i++) q = f.update(still([-s, 0, Math.cos(Math.PI / 6)]), 0.016)
    expect(face(q)[0]).toBeCloseTo(s, 2)
  })

  it('eases its facing back towards the player', () => {
    const f = new TiltFilter()
    f.update(still([0, 0, 1]), 0)
    // A quarter turn to the left about the vertical (sensor z), then still.
    let q = f.update({ accel: [0, 0, 1], gyro: [0, 0, 90] }, 0)
    for (let i = 0; i < 100; i++) q = f.update({ accel: [0, 0, 1], gyro: [0, 0, 90] }, 0.01)
    expect(front(q)[0]).toBeLessThan(-0.3) // facing left, partly eased back already
    for (let i = 0; i < 600; i++) q = f.update(still([0, 0, 1]), 0.016)
    expect(front(q)[2]).toBeCloseTo(-1, 2)
  })

  it('follows the scripted rocking (?simpad=steam)', () => {
    const f = new TiltFilter()
    let q = f.update(scriptedMotion(0), 0)
    for (let t = 0.016; t < 5; t += 0.016) q = f.update(scriptedMotion(t), 0.016)
    // At 5 s the script is a quarter of its way round: rolled 25° right, tipped 30°.
    const up = face(q)
    expect(up[0]).toBeGreaterThan(0.3)
    expect(front(q)[1]).toBeGreaterThan(0.35)
  })
})

describe('the turn about the vertical', () => {
  it('counts a twist to the right, held, and does not ease it back', () => {
    const f = new TiltFilter()
    f.update({ accel: [0, 0, 1], gyro: [0, 0, 0] }, 0)
    // Lying flat, turned clockwise seen from above (negative about the sensor's z) at 45°/s for 1 s.
    for (let i = 0; i < 100; i++) f.update({ accel: [0, 0, 1], gyro: [0, 0, -45] }, 0.01)
    expect(f.turn).toBeCloseTo(45, 0)
    for (let i = 0; i < 300; i++) f.update({ accel: [0, 0, 1], gyro: [0, 0, 0] }, 0.016)
    expect(f.turn).toBeCloseTo(45, 0) // still turned, though the model eases back
  })

  it('is about the vertical, whichever way the controller is tipped', () => {
    const f = new TiltFilter()
    // Tipped 40° towards the player: turning about the vertical shows on the sensor's y and z.
    const t = (40 * Math.PI) / 180
    const up: [number, number, number] = [0, Math.sin(t), Math.cos(t)]
    f.update({ accel: up, gyro: [0, 0, 0] }, 0)
    for (let i = 0; i < 100; i++) f.update({ accel: up, gyro: [0, 30 * up[1], 30 * up[2]] }, 0.01)
    expect(f.turn).toBeCloseTo(-30, 0) // anticlockwise from above: to the left
    f.reset()
    expect(f.turn).toBe(0)
  })
})
