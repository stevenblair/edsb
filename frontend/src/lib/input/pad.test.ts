import { describe, expect, it } from 'vitest'
import { resolveInput } from '../devices'
import { xbox360 } from '../devices/xbox360'
import { LiveInput } from './live.svelte'
import { PAD_BUTTONS, PAD_HOLD, PadReader, STEAM_GRIP_BUTTONS, choosePad, padSnapshot, scriptedPadReader, type PadLike } from './pad'
import { isSteamControllerName, steamPads, steamStateToPad, takeSteamPad } from './steampad'
import type { InputSnapshot } from './types'

function pad(pressed: number[] = [], axes: number[] = [0, 0, 0, 0], lt = 0, rt = 0, mapping = 'standard'): PadLike {
  const buttons = Array.from({ length: 17 }, (_, i) => {
    const value = i === 6 ? lt : i === 7 ? rt : pressed.includes(i) ? 1 : 0
    return { pressed: pressed.includes(i) || value > 0.5, value }
  })
  return { connected: true, mapping, id: 'Xbox 360 Controller (XInput STANDARD GAMEPAD)', buttons, axes }
}

describe('reading the game controller', () => {
  it('names every button as the game does, A as FaceDown', () => {
    const s = padSnapshot(pad([0, 1, 2, 3, 4, 5, 8, 9, 10, 11, 12, 13, 14, 15]))
    expect(s.device).toBe('GamePad')
    expect(s.keys).toEqual(PAD_BUTTONS.filter((k, i) => k && i !== 16))
    expect(padSnapshot(pad([0])).keys).toEqual(['GamePad_FaceDown'])
    expect(padSnapshot(pad([3])).keys).toEqual(['GamePad_FaceUp'])
    // Every name it sends is an input of the model, except the Guide button the game cannot see.
    for (const k of PAD_BUTTONS) if (k && k !== 'GamePad_Guide') expect(resolveInput({ device: 'GamePad', key: k }), k).not.toBeNull()
    expect(xbox360.stateKeys).toHaveProperty('GamePad_Guide')
  })

  it('turns the sticks to the game\'s signs (up and right are +1) and the triggers to 0..1', () => {
    const s = padSnapshot(pad([], [0.5, -0.8, -0.25, 0.4], 0.3, 1))
    expect(s.axes).toEqual({
      GamePad_LStickX: 0.5,
      GamePad_LStickY: 0.8,
      GamePad_RStickX: -0.25,
      GamePad_RStickY: -0.4,
      GamePad_LTrigger: 0.3,
      GamePad_RTrigger: 1,
    })
    for (const k of Object.keys(s.axes)) expect(resolveInput({ device: 'GamePad', key: k })?.input.type, k).toBe('analog')
  })

  it('reads the first pad laid out the standard way', () => {
    const odd = { ...pad(), mapping: '' }
    expect(choosePad([null, odd, pad([0])])?.buttons[0].pressed).toBe(true)
    expect(choosePad([odd])).toBeNull()
    expect(choosePad([{ ...pad(), connected: false }])).toBeNull()
  })

  it('sends a snapshot when something changes, and says when the pad comes and goes', () => {
    let pads: PadLike[] = []
    const r = new PadReader(() => pads)
    const got: InputSnapshot[] = []
    const presence: boolean[] = []
    r.onSnapshot((s) => got.push(s))
    r.onPresence((p) => presence.push(p))
    r.poll()
    expect(got).toEqual([])
    // At rest (a wireless receiver with no controller switched on looks like this): not there yet.
    pads = [pad()]
    r.poll()
    r.poll()
    expect(presence).toEqual([])
    expect(got).toEqual([])
    // Its first input: there, and it says so.
    pads = [pad([0])]
    r.poll()
    expect(presence).toEqual([true])
    expect(got.at(-1)?.keys).toEqual(['GamePad_FaceDown'])
    pads = [pad()]
    r.poll()
    expect(got.at(-1)?.keys).toEqual([])
    pads = []
    r.poll()
    expect(presence).toEqual([true, false])
    expect(r.present).toBe(false)
  })

  it('plays a scripted pad through the same reader', () => {
    const r = scriptedPadReader(true)
    const got: InputSnapshot[] = []
    r.onSnapshot((s) => got.push(s))
    r.poll()
    expect(got[0].keys).toEqual(['GamePad_FaceDown', 'GamePad_RBumper'])
    expect(got[0].axes.GamePad_LStickX).toBe(PAD_HOLD.axes![0])
    expect(got[0].axes.GamePad_LStickY).toBe(-PAD_HOLD.axes![1])
    expect(got[0].axes.GamePad_RTrigger).toBe(0.5)
  })

  it('lights the pad on the model through the live pipeline', () => {
    const live = new LiveInput()
    live.ingest(padSnapshot(pad()))
    live.flush(0)
    live.ingest(padSnapshot(pad([0], [0, 0.9, 0, 0])))
    live.flush(100)
    const byId = Object.fromEntries(live.controls.map((c) => [c.controlId, !!c.pressed]))
    // A pressed, the left stick pulled back (moved, not pressed).
    expect(byId).toEqual({ a: true, 'left-stick': false })
    expect(live.poses.GamePad.keys.has('GamePad_FaceDown')).toBe(true)
    expect(live.poses.GamePad.axes.GamePad_LStickY).toBe(-0.9)
    // A stick movement is logged as an input of its own.
    expect(live.log.some((e) => e.key === 'GamePad_LStickY' && e.kind === 'axis')).toBe(true)
  })

  it('reads a Steam Controller the desktop app reads itself, as one more standard pad', () => {
    // The Go side sends the controller as a standard-layout pad; the pad reader's own list has it
    // beside the browser's pads, and the rig knows it by its name.
    const steam = { ...pad([1]), id: 'Steam Controller (Valve 28DE:1304)' }
    takeSteamPad(steam)
    expect(steamPads()).toEqual([steam])
    const reader = new PadReader()
    const got: InputSnapshot[] = []
    reader.onSnapshot((s) => got.push(s))
    reader.poll(1)
    expect(reader.present).toBe(true)
    expect(reader.name).toBe('Steam Controller (Valve 28DE:1304)')
    expect(isSteamControllerName(reader.name)).toBe(true)
    expect(got.at(-1)?.keys).toEqual(['GamePad_FaceRight'])
    // It goes: the reader lets it go.
    takeSteamPad({ ...steam, connected: false })
    expect(steamPads()).toEqual([])
    reader.poll(2)
    expect(reader.present).toBe(false)
    expect(isSteamControllerName('Xbox 360 Controller (XInput STANDARD GAMEPAD)')).toBe(false)
  })

  it('tilts with a Steam Controller’s motion sensor, and counts a turn as using it', () => {
    const still = { ...pad(), id: 'Steam Controller (Valve 28DE:1302)', motion: { accel: [0, 0, 1] as [number, number, number], gyro: [0, 0, 0] as [number, number, number] } }
    const reader = new PadReader(() => [current])
    let current: PadLike = still
    const got: InputSnapshot[] = []
    reader.onSnapshot((s) => got.push(s))
    reader.poll(1000)
    expect(reader.present).toBe(false) // lying still: not in use yet
    current = { ...still, motion: { accel: [0, 0, 1], gyro: [0, 120, 0] } }
    reader.poll(1016)
    expect(reader.present).toBe(true)
    for (let t = 1032; t < 1300; t += 16) reader.poll(t)
    const tilt = got.at(-1)?.tilt
    expect(tilt).toBeDefined()
    expect(tilt![3]).toBeLessThan(0.999) // turned
    // The tilt is no input: no keys, the sticks at rest.
    expect(got.at(-1)?.keys).toEqual([])
    expect(Object.values(got.at(-1)!.axes).every((v) => v === 0)).toBe(true)
    // A pad without a sensor has no tilt.
    current = { ...pad([0]), id: still.id }
    reader.poll(1400)
    expect(got.at(-1)?.tilt).toBeUndefined()
  })

  it('reads the pad in use, not an idle one listed before it (a receiver with no controller on)', () => {
    const idle = { ...pad(), id: 'Xbox 360 Wireless Receiver' }
    const used = { ...pad([2]), id: 'Steam Controller (Valve 28DE:1304)' }
    expect(choosePad([idle, used])?.id).toBe(used.id)
    expect(choosePad([idle, { ...used, buttons: pad().buttons }])?.id).toBe(idle.id)
    // Once one is being read it stays the one, at rest or not.
    expect(choosePad([idle, { ...used, buttons: pad().buttons }], used.id)?.id).toBe(used.id)
  })
})

describe('a Steam Controller’s grip buttons', () => {
  const withGrips = (id: string, pressed: number[]): PadLike => {
    const buttons = Array.from({ length: 21 }, (_, i) => ({ pressed: pressed.includes(i), value: pressed.includes(i) ? 1 : 0 }))
    return { connected: true, mapping: 'standard', id, buttons, axes: [0, 0, 0, 0] }
  }

  it('reads them after the standard buttons, from a Steam Controller only', () => {
    expect(padSnapshot(withGrips('Steam Controller (Valve 28DE:1304)', [17, 20])).keys).toEqual(['SteamGrip_L4', 'SteamGrip_R5'])
    expect(padSnapshot(withGrips('Steam Controller (Valve 28DE:1302)', [18, 19, 0])).keys).toEqual(['GamePad_FaceDown', 'SteamGrip_L5', 'SteamGrip_R4'])
    // Another pad's extra buttons (an Xbox Series pad's Share button) are not grips.
    expect(padSnapshot(withGrips('Xbox Wireless Controller (STANDARD GAMEPAD)', [17])).keys).toEqual([])
  })

  it('gets them from both readers: the bits of the controller’s report become buttons 17 to 20', () => {
    const p = steamStateToPad({ buttons: 0x20000 | 0x40000 | 0x80 | 0x100, lt: 0, rt: 0, lx: 0, ly: 0, rx: 0, ry: 0 }, 'Steam Controller (Valve 28DE:1304)')
    expect(p.buttons.flatMap((b, i) => (b.pressed ? [i] : []))).toEqual([17, 18, 19, 20])
    expect(padSnapshot(p).keys).toEqual(STEAM_GRIP_BUTTONS)
    // The Quick Access button (0x10) comes after them, as a key only the model shows.
    const q = steamStateToPad({ buttons: 0x10, lt: 0, rt: 0, lx: 0, ly: 0, rx: 0, ry: 0 }, 'Steam Controller (Valve 28DE:1304)')
    expect(q.buttons.flatMap((b, i) => (b.pressed ? [i] : []))).toEqual([21])
    expect(padSnapshot(q).keys).toEqual(['SteamQAM'])
  })
})
