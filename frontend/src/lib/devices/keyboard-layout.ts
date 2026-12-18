// Every physical key of the the keyboard, full size, UK (ISO) layout. Pure data: positions were
// measured off an orthographic top-view product photo of the UK graphite keyboard (1380 px
// across the 430.2 mm body) and snapped to the 19 mm key pitch it shows.
//
// Frame: millimetres from the keyboard's top-left corner as the user sees it (the rear bar included),
// x to the right, z towards the user. A footprint is the keycap itself; neighbours are one pitch apart.

export interface KeySpec {
  /** Control id, kebab-case, unique: "key-w", "key-left-shift", "key-numpad-7", "key-f5". */
  id: string
  /** Name for lists and callouts: "W", "Left Shift", "Numpad 7", "F5", "# ~". */
  name: string
  /** Main legend as printed on the cap, and the secondary one where the real cap has it. */
  legend: string
  legend2?: string
  /** ED key ("Key_W") — null for keys the game cannot bind (Esc, Fn, host-switch, Windows key, media/extra keys). */
  ed: string | null
  /** DOM KeyboardEvent.code ("KeyW", "IntlBackslash"), null when the browser reports none. */
  code: string | null
  /** Block, for grouping in lists: 'function row' | 'main block' | 'navigation' | 'arrows' | 'numpad'. */
  part: string
  /** Keycap footprint in mm from the keyboard's top-left corner as the user sees it: x → right, z → towards the user. */
  x: number
  z: number
  w: number
  d: number
  /** Optional shape hint for non-rectangular caps (the ISO Enter). */
  shape?: 'iso-enter'
}

/** Real product, mm: width, depth (front to back, rear bar included), height at the rear bar. */
export const KEYBOARD_KEYS_SIZE = { width: 430.2, depth: 131.63, height: 20.5 }

/** Grid the layout is built on (mm). Exported for the 3D model and the tests. */
export const KEYBOARD_KEYS_GRID = {
  /** Centre-to-centre distance of neighbouring keys, both ways. */
  pitch: 19,
  /** Side of a 1-unit keycap. */
  cap: 16.8,
  /** Depth of the shallow function-row caps. */
  fnDepth: 12.8,
  /**
   * Left and right edges of the main block (14.75 units wide: Backspace is 1.75 units, the top of
   * Enter 1.25 and the right Shift 2.5); left edges of the navigation block and the numpad.
   */
  mainLeft: 6.4,
  mainRight: 284.45,
  navLeft: 289.9,
  padLeft: 349.8,
  /** Top edge of each row of caps. */
  rows: { fn: 17, number: 32.2, qwerty: 51.2, home: 70.2, shift: 89.2, bottom: 108.2 },
  /** ISO Enter: its lower half starts this far right of its upper half's left edge. */
  enterStep: 4.75,
} as const

const G = KEYBOARD_KEYS_GRID
const R = G.rows
const r2 = (n: number) => Math.round(n * 100) / 100

type Row = keyof typeof R
type Extra = Partial<Pick<KeySpec, 'legend2' | 'shape'>> & { d?: number }

const keys: KeySpec[] = []

function key(part: string, row: Row, x: number, w: number, id: string, name: string, legend: string, ed: string | null, code: string | null, extra: Extra = {}): void {
  const { d, ...rest } = extra
  keys.push({ id: `key-${id}`, name, legend, ed, code, part, x: r2(x), z: R[row], w: r2(w), d: d ?? (row === 'fn' ? G.fnDepth : G.cap), ...rest })
}

/** A run of 1-unit keys starting at x, one pitch apart. Each entry: [id, name, legend, ed, code, legend2?]. */
type Unit = [id: string, name: string, legend: string, ed: string | null, code: string | null, legend2?: string]
function run(part: string, row: Row, x: number, list: Unit[]): number {
  list.forEach(([id, name, legend, ed, code, legend2], i) => key(part, row, x + i * G.pitch, G.cap, id, name, legend, ed, code, legend2 ? { legend2 } : {}))
  return x + list.length * G.pitch
}

const letter = (c: string): Unit => [c.toLowerCase(), c, c, `Key_${c}`, `Key${c}`]
const digit = (n: string, shifted: string): Unit => [n, n, n, `Key_${n}`, `Digit${n}`, shifted]
const fkey = (n: number, icon: string): Unit => [`f${n}`, `F${n}`, `F${n}`, `Key_F${n}`, `F${n}`, icon]

const MAIN = 'main block'
const FN = 'function row'
const NAV = 'navigation'
const ARROWS = 'arrows'
const PAD = 'numpad'

/** Width of a key that spans `units` pitches. */
const span = (units: number) => units * G.pitch - (G.pitch - G.cap)
const twoRows = G.pitch + G.cap

// ---- function row. Esc is as wide as Caps Lock, so F1..F12 and volume up sit over the home-row columns.
// Esc has no ED key: the game keeps it as its own menu key and does not let it be bound.
key(FN, 'fn', G.mainLeft, span(1.75), 'escape', 'Esc', 'esc', null, 'Escape')
run(FN, 'fn', G.mainLeft + 1.75 * G.pitch, [
  fkey(1, 'brightness down'),
  fkey(2, 'brightness up'),
  fkey(3, 'backlight down'),
  fkey(4, 'backlight up'),
  fkey(5, 'dictation'),
  fkey(6, 'emoji'),
  fkey(7, 'mic mute'),
  fkey(8, 'previous track'),
  fkey(9, 'play / pause'),
  fkey(10, 'next track'),
  fkey(11, 'mute'),
  fkey(12, 'volume down'),
  ['volume-up', 'Volume up', 'volume up', null, 'AudioVolumeUp'],
])
run(FN, 'fn', G.navLeft, [
  ['device-1', '1', '1', null, null],
  ['device-2', '2', '2', null, null],
  ['device-3', '3', '3', null, null],
])
// Above the numpad. Only the menu key is an ordinary key (Key_Apps); with Fn it is Scroll Lock, which
// is therefore not a key of its own here. The screenshot key opens the system's snipping tool and
// the lock key locks the PC: neither reaches a program as a key press.
run(FN, 'fn', G.padLeft, [
  ['calculator', 'Calculator', 'calculator', null, 'LaunchApp2'],
  ['screenshot', 'Screenshot', 'screenshot', null, null],
  ['context-menu', 'Menu', 'menu', 'Key_Apps', 'ContextMenu', 'scroll lock'],
  ['lock', 'Lock PC', 'lock', null, null],
])

// ---- number row
{
  const x = run(MAIN, 'number', G.mainLeft, [
    ['grave', '` ¬', '`', 'Key_Grave', 'Backquote', '¬'],
    digit('1', '!'),
    digit('2', '"'),
    digit('3', '£'),
    digit('4', '$'),
    digit('5', '%'),
    digit('6', '^'),
    digit('7', '&'),
    digit('8', '*'),
    digit('9', '('),
    digit('0', ')'),
    ['minus', '- _', '-', 'Key_Minus', 'Minus', '_'],
    ['equals', '= +', '=', 'Key_Equals', 'Equal', '+'],
  ])
  key(MAIN, 'number', x, G.mainRight - x, 'backspace', 'Backspace', 'backspace', 'Key_Backspace', 'Backspace')
}

// ---- QWERTY row, ending in the ISO Enter (two rows tall, wider on top)
{
  key(MAIN, 'qwerty', G.mainLeft, span(1.5), 'tab', 'Tab', 'tab', 'Key_Tab', 'Tab')
  const x = run(MAIN, 'qwerty', G.mainLeft + 1.5 * G.pitch, [
    ...'QWERTYUIOP'.split('').map(letter),
    ['left-bracket', '[ {', '[', 'Key_LeftBracket', 'BracketLeft', '{'],
    ['right-bracket', '] }', ']', 'Key_RightBracket', 'BracketRight', '}'],
  ])
  key(MAIN, 'qwerty', x, G.mainRight - x, 'enter', 'Enter', 'enter', 'Key_Enter', 'Enter', { d: twoRows, shape: 'iso-enter' })
}

// ---- home row
key(MAIN, 'home', G.mainLeft, span(1.75), 'caps-lock', 'Caps Lock', 'caps lock', 'Key_CapsLock', 'CapsLock')
run(MAIN, 'home', G.mainLeft + 1.75 * G.pitch, [
  ...'ASDFGHJKL'.split('').map(letter),
  ['semicolon', '; :', ';', 'Key_SemiColon', 'Semicolon', ':'],
  ['apostrophe', "' @", "'", 'Key_Apostrophe', 'Quote', '@'],
  ['hash', '# ~', '#', 'Key_Hash', 'Backslash', '~'],
])

// ---- shift row: the short ISO left Shift with the extra \ | key beside it
{
  key(MAIN, 'shift', G.mainLeft, span(1.25), 'left-shift', 'Left Shift', 'shift', 'Key_LeftShift', 'ShiftLeft')
  const x = run(MAIN, 'shift', G.mainLeft + 1.25 * G.pitch, [
    ['backslash', '\\ |', '\\', 'Key_BackSlash', 'IntlBackslash', '|'],
    ...'ZXCVBNM'.split('').map(letter),
    ['comma', ', <', ',', 'Key_Comma', 'Comma', '<'],
    ['period', '. >', '.', 'Key_Period', 'Period', '>'],
    ['slash', '/ ?', '/', 'Key_Slash', 'Slash', '?'],
  ])
  key(MAIN, 'shift', x, G.mainRight - x, 'right-shift', 'Right Shift', 'shift', 'Key_RightShift', 'ShiftRight')
}

// ---- bottom row (measured key by key: these are not on the unit grid). The caps carry a Windows
// and a Mac legend side by side; `legend` is the Windows one.
key(MAIN, 'bottom', 6.4, 25.1, 'left-ctrl', 'Left Ctrl', 'ctrl', 'Key_LeftControl', 'ControlLeft')
key(MAIN, 'bottom', 34, 23.4, 'windows', 'Windows', 'start', null, 'MetaLeft', { legend2: 'opt' })
key(MAIN, 'bottom', 59.9, 24.9, 'left-alt', 'Left Alt', 'alt', 'Key_LeftAlt', 'AltLeft', { legend2: 'cmd' })
key(MAIN, 'bottom', 87.3, 114.7, 'space', 'Space', '', 'Key_Space', 'Space')
key(MAIN, 'bottom', 204.2, 25.2, 'right-alt', 'Right Alt (Alt Gr)', 'alt gr', 'Key_RightAlt', 'AltRight', { legend2: 'cmd' })
key(MAIN, 'bottom', 231.9, 25, 'fn', 'Fn', 'fn', null, null)
key(MAIN, 'bottom', 259.4, G.mainRight - 259.4, 'right-ctrl', 'Right Ctrl', 'ctrl', 'Key_RightControl', 'ControlRight', { legend2: 'opt' })

// ---- navigation block and the inverted-T arrows (full-size caps)
run(NAV, 'number', G.navLeft, [
  ['insert', 'Insert', 'insert', 'Key_Insert', 'Insert'],
  ['home', 'Home', 'home', 'Key_Home', 'Home'],
  ['page-up', 'Page Up', 'page up', 'Key_PageUp', 'PageUp'],
])
run(NAV, 'qwerty', G.navLeft, [
  ['delete', 'Delete', 'delete', 'Key_Delete', 'Delete'],
  ['end', 'End', 'end', 'Key_End', 'End'],
  ['page-down', 'Page Down', 'page down', 'Key_PageDown', 'PageDown'],
])
run(ARROWS, 'shift', G.navLeft + G.pitch, [['up-arrow', 'Up Arrow', '▲', 'Key_UpArrow', 'ArrowUp']])
run(ARROWS, 'bottom', G.navLeft, [
  ['left-arrow', 'Left Arrow', '◀', 'Key_LeftArrow', 'ArrowLeft'],
  ['down-arrow', 'Down Arrow', '▼', 'Key_DownArrow', 'ArrowDown'],
  ['right-arrow', 'Right Arrow', '▶', 'Key_RightArrow', 'ArrowRight'],
])

// ---- numpad
const np = (n: string, legend2?: string): Unit => [`numpad-${n}`, `Numpad ${n}`, n, `Key_Numpad_${n}`, `Numpad${n}`, legend2]
run(PAD, 'number', G.padLeft, [
  ['num-lock', 'Num Lock', 'num lock', 'Key_NumLock', 'NumLock', 'clear'],
  ['numpad-divide', 'Numpad /', '/', 'Key_Numpad_Divide', 'NumpadDivide'],
  ['numpad-multiply', 'Numpad *', '*', 'Key_Numpad_Multiply', 'NumpadMultiply'],
  ['numpad-subtract', 'Numpad -', '-', 'Key_Numpad_Subtract', 'NumpadSubtract'],
])
{
  const x = run(PAD, 'qwerty', G.padLeft, [np('7', 'home'), np('8', '▲'), np('9', 'pg up')])
  key(PAD, 'qwerty', x, G.cap, 'numpad-add', 'Numpad +', '+', 'Key_Numpad_Add', 'NumpadAdd', { d: twoRows })
}
run(PAD, 'home', G.padLeft, [np('4', '◀'), np('5'), np('6', '▶')])
{
  const x = run(PAD, 'shift', G.padLeft, [np('1', 'end'), np('2', '▼'), np('3', 'pg dn')])
  key(PAD, 'shift', x, G.cap, 'numpad-enter', 'Numpad Enter', 'enter', 'Key_Numpad_Enter', 'NumpadEnter', { d: twoRows, legend2: '=' })
}
key(PAD, 'bottom', G.padLeft, span(2), 'numpad-0', 'Numpad 0', '0', 'Key_Numpad_0', 'Numpad0', { legend2: 'ins' })
key(PAD, 'bottom', G.padLeft + 2 * G.pitch, G.cap, 'numpad-decimal', 'Numpad .', '.', 'Key_Numpad_Decimal', 'NumpadDecimal', { legend2: 'del' })

/** All 109 keys, row by row from the function row down, left to right. */
export const KEYBOARD_KEYS: readonly KeySpec[] = Object.freeze(keys.map((k) => Object.freeze(k)))
