import { describe, expect, it } from 'vitest'
import {
  baseAxisOf,
  describeKey,
  describeKeyWithDevice,
  halfAxisKeys,
  isAxisKey,
  isHalfAxisKey,
  isJoyButtonKey,
  isPovKey,
  keyId,
  keyRefEquals,
  sameTrigger,
} from './keys'

describe('key classification', () => {
  it('axes', () => {
    for (const k of ['Joy_XAxis', 'Joy_RZAxis', 'Joy_UAxis', 'Mouse_XAxis', 'GamePad_LStickX']) expect(isAxisKey(k)).toBe(true)
    for (const k of ['Pos_Joy_ZAxis', 'Joy_1', 'Key_A', 'Joy_POV1Up']) expect(isAxisKey(k)).toBe(false)
    expect(isHalfAxisKey('Pos_Joy_ZAxis')).toBe(true)
    expect(isHalfAxisKey('Neg_Mouse_ZAxis')).toBe(true)
    expect(isHalfAxisKey('Joy_ZAxis')).toBe(false)
    expect(isHalfAxisKey('Pos_Joy_1')).toBe(false)
    expect(halfAxisKeys('Joy_ZAxis')).toEqual(['Pos_Joy_ZAxis', 'Neg_Joy_ZAxis'])
    expect(() => halfAxisKeys('Joy_1')).toThrow()
    expect(baseAxisOf('Neg_Joy_RXAxis')).toBe('Joy_RXAxis')
    expect(baseAxisOf('Joy_RXAxis')).toBeNull()
  })
  it('buttons and hats', () => {
    expect(isJoyButtonKey('Joy_128')).toBe(true)
    expect(isJoyButtonKey({ device: 'x', key: 'Joy_POV1Up' })).toBe(false)
    expect(isPovKey('Joy_POV2Left')).toBe(true)
    expect(isPovKey('Joy_2')).toBe(false)
  })
})

describe('equality', () => {
  const a = { device: 'D', key: 'Joy_1' }
  it('keyRefEquals / keyId', () => {
    expect(keyRefEquals(a, { device: 'D', key: 'Joy_1' })).toBe(true)
    expect(keyRefEquals(a, { device: 'E', key: 'Joy_1' })).toBe(false)
    expect(keyRefEquals(null, null)).toBe(true)
    expect(keyId(a)).toBe('D:Joy_1')
  })
  it('sameTrigger ignores modifier order', () => {
    const m1 = { device: 'D', key: 'Joy_2' }
    const m2 = { device: 'K', key: 'Key_A' }
    expect(sameTrigger({ ...a, modifiers: [m1, m2] }, { ...a, modifiers: [m2, m1] })).toBe(true)
    expect(sameTrigger({ ...a, modifiers: [m1] }, { ...a, modifiers: [] })).toBe(false)
    expect(sameTrigger({ ...a, modifiers: [] }, a)).toBe(true)
  })
})

describe('describeKey', () => {
  const d = (key: string, device = '231D0200') => describeKey({ device, key })
  it('fallbacks', () => {
    expect(d('Joy_22')).toBe('Joy 22')
    expect(d('Joy_POV1Up')).toBe('POV1 Up')
    expect(d('Joy_ZAxis')).toBe('Z axis')
    expect(d('Pos_Joy_ZAxis')).toBe('Z axis +')
    expect(d('Neg_Joy_RZAxis')).toBe('RZ axis -')
    expect(d('Key_F', 'Keyboard')).toBe('Key F')
    expect(d('Key_LeftControl', 'Keyboard')).toBe('Key Left Control')
    expect(d('Key_Numpad_1', 'Keyboard')).toBe('Key Numpad 1')
    expect(d('Mouse_2', 'Mouse')).toBe('Mouse 2')
    expect(d('Pos_Mouse_ZAxis', 'Mouse')).toBe('Mouse wheel up')
    expect(d('', '{NoDevice}')).toBe('Unbound')
    expect(describeKey(null)).toBe('Unbound')
  })
  it('uses names by keyId, then bare key, or a function', () => {
    const names = { '231D0200:Joy_1': 'Trigger', Joy_2: 'Second stage', Joy_ZAxis: 'Throttle lever' }
    expect(describeKey({ device: '231D0200', key: 'Joy_1' }, names)).toBe('Trigger')
    expect(describeKey({ device: '231D0200', key: 'Joy_2' }, names)).toBe('Second stage')
    expect(describeKey({ device: '231D0200', key: 'Pos_Joy_ZAxis' }, names)).toBe('Throttle lever +')
    expect(describeKey({ device: 'x', key: 'Joy_3' }, (k) => (k.key === 'Joy_3' ? 'Pinky' : undefined))).toBe('Pinky')
  })
  it('describeKeyWithDevice', () => {
    expect(describeKeyWithDevice({ device: '231D0200', key: 'Joy_1' })).toBe('231D0200 Joy 1')
    expect(describeKeyWithDevice({ device: 'Keyboard', key: 'Key_F' })).toBe('Key F')
  })
})
