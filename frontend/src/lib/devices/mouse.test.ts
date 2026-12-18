import { describe, expect, it } from 'vitest'
import { MOUSE_BUTTON_KEYS, MOUSE_DEVICE, MOUSE_WHEEL, MOUSE_X, MOUSE_Y } from '../input/kbm-keys'
import { mouse as dev } from './mouse'

const allKeys = dev.controls.flatMap((c) => c.inputs.map((i) => i.key))
const control = (id: string) => dev.controls.find((c) => c.id === id)!

describe('Mouse device definition', () => {
  it('is the game\'s "Mouse" device', () => {
    expect(dev.id).toBe(MOUSE_DEVICE)
    expect(dev.id).toBe('Mouse')
    expect(dev.role).toBe('mouse')
    expect(dev.short).toBe('Mouse')
    expect(dev.name).toBe('Mouse')
    expect(dev.vendor).toBe('')
    expect(dev.dense).toBeFalsy()
  })

  it('has exactly the agreed controls, in kebab-case, with no duplicate ids or keys', () => {
    const ids = dev.controls.map((c) => c.id)
    expect(ids).toEqual(['left-button', 'right-button', 'wheel', 'forward-button', 'back-button', 'movement'])
    for (const id of ids) expect(id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/)
    expect(new Set(allKeys).size).toBe(allKeys.length)
  })

  it('covers every mouse input the capture source can produce, and nothing else', () => {
    const expected = [...MOUSE_BUTTON_KEYS, MOUSE_X, MOUSE_Y, MOUSE_WHEEL]
    expect([...allKeys].sort()).toEqual([...expected].sort())
  })

  it('gives each control its kind, part and inputs', () => {
    const row = (id: string) => {
      const c = control(id)
      return [c.name, c.kind, c.part, c.inputs.map((i) => [i.key, i.label, i.type, i.glyph])]
    }
    expect(row('left-button')).toEqual(['Left button', 'button', 'top', [['Mouse_1', 'Click', 'digital', undefined]]])
    expect(row('right-button')).toEqual(['Right button', 'button', 'top', [['Mouse_2', 'Click', 'digital', undefined]]])
    expect(row('wheel')).toEqual([
      'Scroll wheel',
      'encoder',
      'top',
      [
        ['Mouse_ZAxis', 'Roll', 'analog', '↕'],
        ['Mouse_3', 'Click', 'digital', '●'],
      ],
    ])
    expect(row('forward-button')).toEqual(['Forward button', 'button', 'thumb side', [['Mouse_5', 'Click', 'digital', undefined]]])
    expect(row('back-button')).toEqual(['Back button', 'button', 'thumb side', [['Mouse_4', 'Click', 'digital', undefined]]])
    expect(row('movement')).toEqual([
      'Movement',
      'axis',
      'body',
      [
        ['Mouse_XAxis', 'Left / right', 'analog', '↔'],
        ['Mouse_YAxis', 'Forward / back', 'analog', '↕'],
      ],
    ])
  })

  it('names every key for the hardware name and the buttonMap', () => {
    expect(dev.buttonMapNames).toEqual({
      Mouse_1: 'Left button',
      Mouse_2: 'Right button',
      Mouse_3: 'Wheel click',
      Mouse_4: 'Back button',
      Mouse_5: 'Forward button',
      Mouse_XAxis: 'Move left / right',
      Mouse_YAxis: 'Move forward / back',
      Mouse_ZAxis: 'Wheel',
    })
    expect(Object.keys(dev.buttonMapNames).sort()).toEqual([...allKeys].sort())
    for (const n of Object.values(dev.buttonMapNames)) expect(n.length).toBeLessThanOrEqual(24)
  })

  it('says which parts of the mouse the game cannot bind', () => {
    expect(dev.notes).toMatch(/thumb wheel/i)
    expect(dev.notes).toMatch(/gesture button/i)
    expect(dev.notes).not.toMatch(/logi/i)
  })
})
