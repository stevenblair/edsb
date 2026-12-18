import { describe, expect, it } from 'vitest'
import { ALL_DEVICES, DEVICES, KBM_DEVICES, deviceById, gameKey, gripKey, liveKeyOf, setActiveGamepad, setGripKey, hardwareNameWithDevice, isKnownDevice, isSupportedDevice, resolveInput, stillWanted, withoutOtherHand } from './index'
import { RIGS, chooseHand, chooseRig, rigById, rigHasDevice, rigOfDevice, rigSituation } from './rigs'
import { steamController2 } from './steam-controller-2'
import { xbox360 } from './xbox360'
import { ED_KEYBOARD_KEYS, KEYBOARD_DEVICE, MOUSE_DEVICE } from '../input/kbm-keys'

describe('rigs', () => {
  it('shows the stick and throttle when one is plugged in, the keyboard and mouse when none is', () => {
    expect(chooseRig(true)).toBe('hotas')
    expect(chooseRig(false)).toBe('kbm')
  })

  it("keeps the player's own switch for the situation it was made in", () => {
    // Editing stick bindings away from the desk: the stick stays up with nothing plugged in…
    expect(chooseRig(false, { disconnected: 'hotas' })).toBe('hotas')
    // …and that says nothing about what to show once it is plugged in again.
    expect(chooseRig(true, { disconnected: 'kbm' })).toBe('hotas')
    expect(chooseRig(true, { connected: 'kbm' })).toBe('kbm')
    // An unknown saved value is ignored.
    expect(chooseRig(false, { disconnected: 'pedals' as never })).toBe('kbm')
  })

  it('shows a game controller that is there with no stick or throttle, and keeps a switch made then', () => {
    expect(chooseRig(false, {}, true)).toBe('pad')
    // A stick or throttle plugged in wins over a pad.
    expect(chooseRig(true, {}, true)).toBe('hotas')
    expect(chooseRig(false, { pad: 'kbm' }, true)).toBe('kbm')
    // A switch made with the pad there says nothing about when it is not.
    expect(chooseRig(false, { pad: 'kbm' }, false)).toBe('kbm')
    expect(chooseRig(false, { pad: 'hotas' }, false)).toBe('kbm')
    expect(chooseRig(false, { disconnected: 'pad' })).toBe('pad')
    expect([rigSituation(true, true), rigSituation(false, true), rigSituation(false, false)]).toEqual(['connected', 'pad', 'disconnected'])
    // A Steam Controller in use shows as itself; a pick made for the situation still wins.
    expect(chooseRig(false, {}, true, true)).toBe('steam')
    expect(chooseRig(false, { pad: 'pad' }, true, true)).toBe('pad')
    expect(chooseRig(true, {}, true, true)).toBe('hotas')
  })

  it('puts every device in exactly one rig, left to right', () => {
    expect(RIGS.map((r) => r.id)).toEqual(['hotas', 'kbm', 'pad', 'steam'])
    expect(rigById('hotas').devices).toBe(DEVICES)
    expect(rigById('kbm').devices.map((d) => d.role)).toEqual(['keyboard', 'mouse'])
    expect(rigById('pad').devices.map((d) => d.id)).toEqual(['GamePad'])
    // The Steam Controller is the same GamePad to the game, as its own rig with its own model.
    expect(rigById('steam').devices.map((d) => [d.id, d.name])).toEqual([['GamePad', 'Steam Controller']])
    for (const d of ALL_DEVICES) expect(RIGS.filter((r) => r.devices.includes(d) || !!r.leftDevices?.includes(d)).length, d.id).toBe(1)
    expect(rigOfDevice(KEYBOARD_DEVICE)?.id).toBe('kbm')
    expect(rigOfDevice('GamePad')?.id).toBe('pad')
    expect(rigHasDevice('steam', 'GamePad')).toBe(true)
    expect(rigHasDevice('steam', KEYBOARD_DEVICE)).toBe(false)
    expect(rigOfDevice('231D0200')?.id).toBe('hotas')
    expect(rigOfDevice('nope')).toBeUndefined()
    expect(rigById('nope').id).toBe('hotas')
  })
})

describe('the device registry with the keyboard and mouse', () => {
  it('knows them by the ids the game writes', () => {
    expect(KBM_DEVICES.map((d) => d.id)).toEqual([KEYBOARD_DEVICE, MOUSE_DEVICE])
    expect(deviceById('Keyboard')?.role).toBe('keyboard')
    expect(deviceById('Mouse')?.role).toBe('mouse')
    expect(isKnownDevice('Keyboard')).toBe(true)
    expect(isKnownDevice('T16000M')).toBe(false)
  })

  it('still means the stick and throttle by "supported controller"', () => {
    // Layouts and the game's button-name files are about controllers only.
    expect(isSupportedDevice('231D0200')).toBe(true)
    expect(isSupportedDevice('Keyboard')).toBe(false)
    expect(isSupportedDevice('Mouse')).toBe(false)
    expect(DEVICES.map((d) => d.role)).toEqual(['throttle', 'stick'])
  })

  it('resolves keys, mouse buttons, the wheel and its two directions to controls', () => {
    expect(resolveInput({ device: 'Keyboard', key: 'Key_W' })?.control.name).toBe('W')
    expect(resolveInput({ device: 'Mouse', key: 'Mouse_2' })?.control.id).toBe('right-button')
    expect(resolveInput({ device: 'Mouse', key: 'Mouse_3' })?.control.id).toBe('wheel')
    expect(resolveInput({ device: 'Mouse', key: 'Pos_Mouse_ZAxis' })).toMatchObject({ control: { id: 'wheel' }, half: '+' })
    expect(resolveInput({ device: 'Mouse', key: 'Mouse_XAxis' })?.control.id).toBe('movement')
    expect(hardwareNameWithDevice({ device: 'Keyboard', key: 'Key_LeftShift' })).toBe('Keyboard · Left Shift')
    expect(hardwareNameWithDevice({ device: 'Mouse', key: 'Neg_Mouse_ZAxis' })).toBe('Mouse · Wheel −')
  })

  it('has a key on the keyboard for every key the capture can name', () => {
    const missing = ED_KEYBOARD_KEYS.filter((k) => !resolveInput({ device: 'Keyboard', key: k }))
    // Keys this UK keyboard does not have may be named by the capture and simply have no control.
    for (const k of missing) expect(['Key_ScrollLock', 'Key_Pause', 'Key_SYSRQ', 'Key_Apps'], k).toContain(k)
  })

  it('keeps the game\'s button-name files to the controllers', () => {
    // The app writes DeviceButtonMaps/<id>.buttonMap for DEVICES only; "Keyboard" must never be one.
    expect(DEVICES.some((d) => d.id === 'Keyboard' || d.id === 'Mouse')).toBe(false)
  })
})

describe('the hand', () => {
  const ev = (connected: string[] = [], inFile: string[] = []) => ({ connected: new Set(connected), inFile: new Set(inFile) })
  const L = '231D0201'
  const R = '231D0200'

  it('follows the choice in Settings', () => {
    expect(chooseHand('left', ev([R], [R]))).toBe('left')
    expect(chooseHand('right', ev([L], [L]))).toBe('right')
  })

  it('automatic: the stick plugged in, then the stick the file uses, else right', () => {
    expect(chooseHand('auto', ev())).toBe('right')
    expect(chooseHand('auto', ev([L, '4098BD64']))).toBe('left')
    expect(chooseHand('auto', ev([R], [L]))).toBe('right')
    expect(chooseHand('auto', ev([], [L, 'Keyboard']))).toBe('left')
    expect(chooseHand('auto', ev([], [L, R]))).toBe('right')
    expect(chooseHand('auto', ev([L, R], [L]))).toBe('left')
  })

  it('left-handed HOTAS: the left-hand stick on the left, the same throttle on the right', () => {
    const hotas = rigById('hotas')
    expect(hotas.leftDevices!.map((d) => d.id)).toEqual([L, '4098BD64'])
    expect(rigOfDevice(L)?.id).toBe('hotas')
    const left = deviceById(L)!
    expect(left.hand).toBe('left')
    expect(left.role).toBe('stick')
    expect(isSupportedDevice(L)).toBe(true)
    // Same inputs as the right-hand stick, grip marked as not confirmed, notes for the other side.
    const right = deviceById(R)!
    expect(left.controls.map((c) => c.inputs.map((i) => i.key))).toEqual(right.controls.map((c) => c.inputs.map((i) => i.key)))
    expect(left.controls.filter((c) => c.part === 'grip').every((c) => c.verified === false)).toBe(true)
    expect(left.controls.find((c) => c.id === 'hat-c1')!.notes).toMatch(/right \(thumb\) side/)
    expect(hardwareNameWithDevice({ device: L, key: 'Joy_3' })).toBe('Stick · A2 red button')
  })
})

describe('the two sticks as alternatives', () => {
  const NOTE = (ids: string) => `Not connected: ${ids}. Plug it in and it will be picked up automatically.`
  it('does not report or ask for the stick of the other hand', () => {
    expect(stillWanted('231D0201', new Set(['231D0200']))).toBe(false)
    expect(stillWanted('231D0200', new Set(['231D0201']))).toBe(false)
    expect(stillWanted('4098BD64', new Set(['231D0200']))).toBe(true)
    // Neither stick there: only the usual one is missing.
    expect(stillWanted('231D0200', new Set())).toBe(true)
    expect(stillWanted('231D0201', new Set())).toBe(false)
    expect(withoutOtherHand(NOTE('231D0201'), new Set(['231D0200', '4098BD64']))).toBe('')
    expect(withoutOtherHand(NOTE('4098BD64, 231D0201'), new Set(['231D0200']))).toBe(NOTE('4098BD64'))
    expect(withoutOtherHand(`Oops. ${NOTE('231D0200, 231D0201')}`, new Set())).toBe(`Oops. ${NOTE('231D0200')}`)
  })
})

describe('the one GamePad of the game, shown as the pad in view', () => {
  it('names the GamePad after the Xbox pad or the Steam Controller, whichever is chosen', () => {
    setActiveGamepad(steamController2)
    expect(deviceById('GamePad')?.name).toBe('Steam Controller')
    expect(hardwareNameWithDevice({ device: 'GamePad', key: 'GamePad_Back' })).toBe('Controller · View button press')
    expect(resolveInput({ device: 'GamePad', key: 'GamePad_FaceDown' })?.control.id).toBe('a')
    setActiveGamepad(xbox360)
    expect(deviceById('GamePad')?.name).toBe('Xbox 360 controller')
    expect(hardwareNameWithDevice({ device: 'GamePad', key: 'GamePad_Back' })).toBe('Controller · Back press')
  })

  it('has the same game keys on both pads, and the Steam Controller its four grip buttons besides', () => {
    const keys = (d: typeof xbox360) => d.controls.filter((c) => !c.inputs[0].bind).flatMap((c) => c.inputs.map((i) => `${c.id}:${i.key}`))
    expect(keys(steamController2)).toEqual(keys(xbox360))
    expect(steamController2.controls.filter((c) => c.inputs[0].bind).map((c) => c.id)).toEqual(['l4', 'l5', 'r4', 'r5'])
  })

  it('binds a grip button as the keyboard key Steam sends for it, while the Steam Controller is in view', () => {
    setActiveGamepad(steamController2)
    try {
      // The numpad's / * - + unless picked otherwise; the key leads back to the grip, and the grip to the key.
      expect(gripKey('l4')).toBe('Key_Numpad_Divide')
      expect(gameKey({ device: 'GamePad', key: 'SteamGrip_L4' })).toEqual({ device: 'Keyboard', key: 'Key_Numpad_Divide' })
      expect(gameKey({ device: 'GamePad', key: 'GamePad_FaceDown' })).toEqual({ device: 'GamePad', key: 'GamePad_FaceDown' })
      expect(resolveInput({ device: 'Keyboard', key: 'Key_Numpad_Divide' })?.control.id).toBe('l4')
      expect(hardwareNameWithDevice({ device: 'Keyboard', key: 'Key_Numpad_Divide' })).toBe('Controller · L4 grip button press')
      expect(liveKeyOf({ device: 'Keyboard', key: 'Key_Numpad_Divide' })).toEqual({ device: 'GamePad', key: 'SteamGrip_L4' })
      // Another key: the old one is the keyboard's again.
      expect(setGripKey('l4', 'Key_F9')).toBe(true)
      expect(resolveInput({ device: 'Keyboard', key: 'Key_Numpad_Divide' })?.device.id).toBe('Keyboard')
      expect(resolveInput({ device: 'Keyboard', key: 'Key_F9' })?.control.id).toBe('l4')
      expect(setGripKey('l4', 'Key_NoSuchKey')).toBe(false)
    } finally {
      setGripKey('l4', 'Key_Numpad_Divide')
      setActiveGamepad(xbox360)
    }
    // With another rig in view, Numpad / is the keyboard's own.
    expect(resolveInput({ device: 'Keyboard', key: 'Key_Numpad_Divide' })?.device.id).toBe('Keyboard')
    expect(liveKeyOf({ device: 'Keyboard', key: 'Key_Numpad_Divide' })).toBeNull()
  })
})
