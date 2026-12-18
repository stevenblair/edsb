import { describe, expect, it } from 'vitest'
import { ED_KEYBOARD_KEYS, edKeyForCode } from '../input/kbm-keys'
import { keyboard as dev } from './keyboard'
import { KEYBOARD_KEYS, KEYBOARD_KEYS_GRID as G, KEYBOARD_KEYS_SIZE } from './keyboard-layout'

/** ED keys of a full PC keyboard that the keyboard has no key for (Scroll Lock is Fn + Menu). */
const NOT_ON_THIS_KEYBOARD = ['Key_ScrollLock', 'Key_Pause', 'Key_SYSRQ']
const ON_THIS_KEYBOARD = ED_KEYBOARD_KEYS.filter((k) => !NOT_ON_THIS_KEYBOARD.includes(k)).sort()

const byId = new Map(KEYBOARD_KEYS.map((k) => [k.id, k]))
const spec = (id: string) => {
  const k = byId.get(id)
  if (!k) throw new Error(`no key ${id}`)
  return k
}

describe('keyboard layout', () => {
  it('has 109 keys: 99 the game can bind and the 10 it cannot', () => {
    expect(KEYBOARD_KEYS.length).toBe(109)
    const unbindable = KEYBOARD_KEYS.filter((k) => k.ed === null).map((k) => k.id)
    expect(unbindable.sort()).toEqual(
      ['key-escape', 'key-volume-up', 'key-device-1', 'key-device-2', 'key-device-3', 'key-calculator', 'key-screenshot', 'key-lock', 'key-windows', 'key-fn'].sort(),
    )
    expect(KEYBOARD_KEYS.length - unbindable.length).toBe(99)
  })

  it('has unique kebab-case ids, unique ED keys and unique browser codes', () => {
    const ids = KEYBOARD_KEYS.map((k) => k.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const id of ids) expect(id).toMatch(/^key-[a-z0-9]+(-[a-z0-9]+)*$/)
    const eds = KEYBOARD_KEYS.flatMap((k) => (k.ed ? [k.ed] : []))
    expect(new Set(eds).size).toBe(eds.length)
    const codes = KEYBOARD_KEYS.flatMap((k) => (k.code ? [k.code] : []))
    expect(new Set(codes).size).toBe(codes.length)
    for (const k of KEYBOARD_KEYS) {
      expect(k.name.length, k.id).toBeGreaterThan(0)
      expect(['function row', 'main block', 'navigation', 'arrows', 'numpad'], k.id).toContain(k.part)
    }
  })

  it('names every key as the capture source does: edKeyForCode(code) === ed', () => {
    for (const k of KEYBOARD_KEYS) if (k.code !== null) expect(edKeyForCode(k.code), `${k.id} (${k.code})`).toBe(k.ed)
    // a bindable key always has a code the browser reports
    for (const k of KEYBOARD_KEYS) if (k.ed !== null) expect(k.code, k.id).not.toBeNull()
  })

  it('carries every ED keyboard key this keyboard physically has, exactly once', () => {
    const eds = KEYBOARD_KEYS.flatMap((k) => (k.ed ? [k.ed] : []))
    expect([...eds].sort()).toEqual(ON_THIS_KEYBOARD)
    expect(new Set(ED_KEYBOARD_KEYS).size).toBe(ED_KEYBOARD_KEYS.length)
    // the menu key is a real key; Esc is drawn but the game cannot bind it
    expect(spec('key-context-menu').ed).toBe('Key_Apps')
    expect(spec('key-escape').ed).toBeNull()
    expect(spec('key-escape').code).toBe('Escape')
  })

  it('is the UK ISO arrangement', () => {
    // # ~ between ' and Enter on the home row; \ | between the short left Shift and Z
    expect(spec('key-hash').ed).toBe('Key_Hash')
    expect(spec('key-hash').code).toBe('Backslash')
    expect(spec('key-hash').z).toBe(G.rows.home)
    expect(spec('key-hash').x).toBeGreaterThan(spec('key-apostrophe').x)
    expect(spec('key-hash').x + spec('key-hash').w).toBeLessThan(spec('key-enter').x + G.enterStep + 0.01)
    expect(spec('key-backslash').code).toBe('IntlBackslash')
    expect(spec('key-backslash').ed).toBe('Key_BackSlash')
    expect(spec('key-backslash').x).toBeGreaterThan(spec('key-left-shift').x + spec('key-left-shift').w)
    expect(spec('key-backslash').x).toBeLessThan(spec('key-z').x)
    expect(spec('key-left-shift').w).toBeLessThan(spec('key-caps-lock').w)
    // Enter spans the QWERTY and home rows and is flagged for its shape
    const enter = spec('key-enter')
    expect(enter.shape).toBe('iso-enter')
    expect(enter.z).toBe(G.rows.qwerty)
    expect(enter.z + enter.d).toBeCloseTo(G.rows.home + G.cap, 6)
    // UK shifted legends
    expect(spec('key-2').legend2).toBe('"')
    expect(spec('key-3').legend2).toBe('£')
    expect(spec('key-apostrophe').legend2).toBe('@')
    expect(spec('key-grave').legend2).toBe('¬')
  })

  it('lays the keys out inside the body without overlaps', () => {
    for (const k of KEYBOARD_KEYS) {
      expect(k.w, k.id).toBeGreaterThan(10)
      expect(k.d, k.id).toBeGreaterThan(10)
      expect(k.x, k.id).toBeGreaterThanOrEqual(6)
      expect(k.x + k.w, k.id).toBeLessThanOrEqual(KEYBOARD_KEYS_SIZE.width - 6)
      expect(k.z, k.id).toBeGreaterThanOrEqual(16)
      expect(k.z + k.d, k.id).toBeLessThanOrEqual(KEYBOARD_KEYS_SIZE.depth - 6)
    }
    /** Rectangles a key covers (the ISO Enter is two). */
    const rects = (id: string) => {
      const k = spec(id)
      if (k.shape !== 'iso-enter') return [[k.x, k.z, k.x + k.w, k.z + k.d]]
      return [
        [k.x, k.z, k.x + k.w, k.z + G.cap],
        [k.x + G.enterStep, k.z, k.x + k.w, k.z + k.d],
      ]
    }
    const gap = 1.5 // at least this much plate between any two caps
    for (let i = 0; i < KEYBOARD_KEYS.length; i++)
      for (let j = i + 1; j < KEYBOARD_KEYS.length; j++)
        for (const a of rects(KEYBOARD_KEYS[i].id))
          for (const b of rects(KEYBOARD_KEYS[j].id)) {
            const apart = a[2] + gap <= b[0] || b[2] + gap <= a[0] || a[3] + gap <= b[1] || b[3] + gap <= a[1]
            expect(apart, `${KEYBOARD_KEYS[i].id} / ${KEYBOARD_KEYS[j].id}`).toBe(true)
          }
  })

  it('puts the blocks where they are on the real keyboard', () => {
    // left to right: main block, navigation, numpad; both margins equal
    const right = (id: string) => spec(id).x + spec(id).w
    expect(right('key-backspace')).toBeLessThan(spec('key-insert').x)
    expect(right('key-page-up')).toBeLessThan(spec('key-num-lock').x)
    expect(KEYBOARD_KEYS_SIZE.width - right('key-numpad-subtract')).toBeCloseTo(spec('key-escape').x, 0)
    // every row of the main block ends on the same right edge
    for (const id of ['key-volume-up', 'key-backspace', 'key-enter', 'key-right-shift', 'key-right-ctrl']) expect(right(id), id).toBeCloseTo(G.mainRight, 1)
    // inverted T under the navigation block, host-switch above it
    expect(spec('key-up-arrow').x).toBe(spec('key-down-arrow').x)
    expect(spec('key-up-arrow').x).toBe(spec('key-home').x)
    expect(spec('key-up-arrow').z).toBeLessThan(spec('key-down-arrow').z)
    expect(spec('key-left-arrow').x).toBeLessThan(spec('key-down-arrow').x)
    expect(spec('key-device-2').x).toBe(spec('key-home').x)
    // numpad: 7 8 9 over 4 5 6 over 1 2 3, tall + and Enter on the right, wide 0
    expect(spec('key-numpad-7').z).toBeLessThan(spec('key-numpad-4').z)
    expect(spec('key-numpad-4').z).toBeLessThan(spec('key-numpad-1').z)
    expect(spec('key-numpad-add').d).toBeGreaterThan(30)
    expect(spec('key-numpad-enter').d).toBeGreaterThan(30)
    expect(spec('key-numpad-0').w).toBeGreaterThan(30)
    expect(right('key-numpad-0')).toBeCloseTo(right('key-numpad-2'), 1)
    // the function row is shallower than the rest
    expect(spec('key-f5').d).toBeLessThan(spec('key-5').d)
    // letters run in pitch steps
    expect(spec('key-w').x - spec('key-q').x).toBeCloseTo(G.pitch, 6)
    expect(spec('key-a').z - spec('key-q').z).toBeCloseTo(G.pitch, 6)
  })
})

describe('the keyboard device definition', () => {
  it('is the game\'s keyboard, marked dense', () => {
    expect(dev.id).toBe('Keyboard')
    expect(dev.role).toBe('keyboard')
    expect(dev.short).toBe('Keyboard')
    expect(dev.name).toBe('Keyboard (UK layout)')
    expect(dev.vendor).toBe('')
    expect(dev.dense).toBe(true)
    expect(dev.notes).toMatch(/UK/)
  })

  it('has one button control per bindable key, in layout order', () => {
    const bindable = KEYBOARD_KEYS.filter((k) => k.ed !== null)
    expect(dev.controls.map((c) => c.id)).toEqual(bindable.map((k) => k.id))
    for (const c of dev.controls) {
      const k = spec(c.id)
      expect(c.kind).toBe('button')
      expect(c.name).toBe(k.name)
      expect(c.part).toBe(k.part)
      expect(c.inputs).toEqual([{ key: k.ed, label: 'Press', type: 'digital' }])
    }
    expect(dev.controls.some((c) => c.id === 'key-fn' || c.id === 'key-windows' || c.id === 'key-escape')).toBe(false)
    expect(dev.controls.some((c) => c.id === 'key-context-menu')).toBe(true)
  })

  it('names every key for the button map', () => {
    expect(Object.keys(dev.buttonMapNames).sort()).toEqual(ON_THIS_KEYBOARD)
    expect(dev.buttonMapNames.Key_Apps).toBe('Menu')
    expect(dev.buttonMapNames.Key_LeftShift).toBe('Left Shift')
    expect(dev.buttonMapNames.Key_Hash).toBe('# ~')
    expect(dev.buttonMapNames.Key_Numpad_7).toBe('Numpad 7')
    expect(dev.buttonMapNames.Key_F5).toBe('F5')
    expect(dev.buttonMapNames.Key_W).toBe('W')
  })
})
