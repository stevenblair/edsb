import { describe, expect, it } from 'vitest'
import { CONTROLLERS, DEVICES, LEFT_DEVICES } from './index'
import { devicesForHand, handOfPicks, hotasDevices, type DevicePicks, type HandEvidence } from './rigs'

const STICK = '231D0200'
const LEFT_STICK = '231D0201'
const WINWING = '4098BD64'
const STECS = '231D0138' // Space Standard, left hand
const STECS_RIGHT = '231D013A'

const none: HandEvidence = { connected: new Set(), inFile: new Set() }
const ids = (picks: DevicePicks, e = none) => hotasDevices(handOfPicks(picks) ?? 'right', e, picks).map((d) => d.id)

describe('the device the player says is in each hand', () => {
  it('offers each hand what it can hold, and every controller to one of them', () => {
    const [l, r] = [devicesForHand('left'), devicesForHand('right')].map((x) => x.map((d) => d.id))
    expect(l).toContain(LEFT_STICK)
    expect(l).toContain(STECS)
    expect(l).not.toContain(STICK)
    expect(l).not.toContain(STECS_RIGHT)
    expect(r).toContain(STICK)
    expect(r).toContain(STECS_RIGHT)
    // The WinWing throttle has no hand of its own.
    for (const x of [l, r]) expect(x).toContain(WINWING)
    for (const d of CONTROLLERS) expect(l.includes(d.id) || r.includes(d.id), d.name).toBe(true)
  })

  it('wins over what is plugged in and what the file uses', () => {
    const e: HandEvidence = { connected: new Set([WINWING, STICK]), inFile: new Set([WINWING, STICK]) }
    expect(ids({}, e)).toEqual([WINWING, STICK])
    expect(ids({ left: STECS }, e)).toEqual([STECS, STICK])
  })

  it('works out the other hand from it', () => {
    expect(handOfPicks({})).toBeNull()
    expect(ids({ left: LEFT_STICK })).toEqual([LEFT_STICK, WINWING])
    expect(ids({ right: STECS_RIGHT })).toEqual([LEFT_STICK, STECS_RIGHT])
    expect(ids({ right: WINWING })).toEqual([LEFT_STICK, WINWING])
    expect(ids({ left: STECS })).toEqual([STECS, STICK])
  })

  it('allows a stick in each hand', () => {
    expect(handOfPicks({ left: LEFT_STICK, right: STICK })).toBe('right')
    expect(ids({ left: LEFT_STICK, right: STICK })).toEqual([LEFT_STICK, STICK])
  })

  it('ignores a device the hand cannot hold, and keeps the usual pairs as they are', () => {
    expect(ids({ left: STICK, right: 'nope' })).toEqual([WINWING, STICK])
    expect(hotasDevices('right', none, { right: STICK })).toBe(DEVICES)
    expect(hotasDevices('left', none, { left: LEFT_STICK })).toBe(LEFT_DEVICES)
  })
})
