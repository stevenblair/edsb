// Keyboard and mouse inputs as Elite Dangerous names them in a .binds file, and how the browser's
// names map onto them. Pure data and functions, shared by the capture source (./kbm.ts) and the
// keyboard and mouse device definitions (../devices).
//
// ED names a character key after the character it types in the player's keyboard layout
// ("Key_Hash" is the # key of a UK keyboard; a US keyboard has no such key), and every other key
// after what it does. The browser reports the physical key (KeyboardEvent.code), so character keys
// go through a layout: the one the browser reports when it can, otherwise UK (ISO).

/** The device ids ED writes for the keyboard and the mouse. */
export const KEYBOARD_DEVICE = 'Keyboard'
export const MOUSE_DEVICE = 'Mouse'

/**
 * KeyboardEvent.code -> ED key, for keys named the same in every keyboard layout.
 *
 * Esc is deliberately absent: the game does not let it be bound (it is its own menu key), and
 * here it is the key that releases a capture. The Windows keys are absent too: the game has names
 * for them (Key_LeftWin / Key_RightWin) but a page cannot take them from the system.
 * Names were checked against Frontier's key list and game-written files (see docs/ARCHITECTURE.md).
 */
export const FIXED_KEYS: Readonly<Record<string, string>> = {
  F1: 'Key_F1',
  F2: 'Key_F2',
  F3: 'Key_F3',
  F4: 'Key_F4',
  F5: 'Key_F5',
  F6: 'Key_F6',
  F7: 'Key_F7',
  F8: 'Key_F8',
  F9: 'Key_F9',
  F10: 'Key_F10',
  F11: 'Key_F11',
  F12: 'Key_F12',
  Tab: 'Key_Tab',
  CapsLock: 'Key_CapsLock',
  ShiftLeft: 'Key_LeftShift',
  ShiftRight: 'Key_RightShift',
  ControlLeft: 'Key_LeftControl',
  ControlRight: 'Key_RightControl',
  AltLeft: 'Key_LeftAlt',
  AltRight: 'Key_RightAlt',
  Space: 'Key_Space',
  Enter: 'Key_Enter',
  Backspace: 'Key_Backspace',
  Insert: 'Key_Insert',
  Delete: 'Key_Delete',
  Home: 'Key_Home',
  End: 'Key_End',
  PageUp: 'Key_PageUp',
  PageDown: 'Key_PageDown',
  ArrowUp: 'Key_UpArrow',
  ArrowDown: 'Key_DownArrow',
  ArrowLeft: 'Key_LeftArrow',
  ArrowRight: 'Key_RightArrow',
  NumLock: 'Key_NumLock',
  Numpad0: 'Key_Numpad_0',
  Numpad1: 'Key_Numpad_1',
  Numpad2: 'Key_Numpad_2',
  Numpad3: 'Key_Numpad_3',
  Numpad4: 'Key_Numpad_4',
  Numpad5: 'Key_Numpad_5',
  Numpad6: 'Key_Numpad_6',
  Numpad7: 'Key_Numpad_7',
  Numpad8: 'Key_Numpad_8',
  Numpad9: 'Key_Numpad_9',
  NumpadAdd: 'Key_Numpad_Add',
  NumpadSubtract: 'Key_Numpad_Subtract',
  NumpadMultiply: 'Key_Numpad_Multiply',
  NumpadDivide: 'Key_Numpad_Divide',
  NumpadDecimal: 'Key_Numpad_Decimal',
  NumpadEnter: 'Key_Numpad_Enter',
  ScrollLock: 'Key_ScrollLock',
  Pause: 'Key_Pause',
  PrintScreen: 'Key_SYSRQ',
  ContextMenu: 'Key_Apps',
}

/** Punctuation a key types -> the name ED gives that key. */
export const CHAR_NAMES: Readonly<Record<string, string>> = {
  '`': 'Key_Grave',
  '-': 'Key_Minus',
  '=': 'Key_Equals',
  '[': 'Key_LeftBracket',
  ']': 'Key_RightBracket',
  ';': 'Key_SemiColon',
  "'": 'Key_Apostrophe',
  '#': 'Key_Hash',
  ',': 'Key_Comma',
  '.': 'Key_Period',
  '/': 'Key_Slash',
  '\\': 'Key_BackSlash',
}

/** KeyboardEvent.code -> the character typed, for a UK (ISO) keyboard. Letters and digits follow. */
const UK_PUNCTUATION: Readonly<Record<string, string>> = {
  Backquote: '`',
  Minus: '-',
  Equal: '=',
  BracketLeft: '[',
  BracketRight: ']',
  Semicolon: ';',
  Quote: "'",
  Backslash: '#',
  IntlBackslash: '\\',
  Comma: ',',
  Period: '.',
  Slash: '/',
}

/** What each character key types on a UK (ISO) keyboard: the layout used when the browser gives none. */
export const UK_LAYOUT: ReadonlyMap<string, string> = (() => {
  const m = new Map<string, string>(Object.entries(UK_PUNCTUATION))
  for (let i = 0; i < 26; i++) {
    const c = String.fromCharCode(65 + i)
    m.set(`Key${c}`, c.toLowerCase())
  }
  for (let d = 0; d <= 9; d++) m.set(`Digit${d}`, String(d))
  return m
})()

/** The ED key for a character a key types, or null when ED has no name this app knows for it. */
export function edKeyForChar(ch: string): string | null {
  if (ch.length !== 1) return null
  if (/^[a-z]$/i.test(ch)) return `Key_${ch.toUpperCase()}`
  if (/^[0-9]$/.test(ch)) return `Key_${ch}`
  return CHAR_NAMES[ch] ?? null
}

/**
 * The ED key for a physical key the browser reports (KeyboardEvent.code). `layout` maps the codes
 * of character keys to the character they type (navigator.keyboard.getLayoutMap()); without it, or
 * for a code it lacks, the UK layout is used. Null for keys the game cannot bind, a page cannot
 * take, or this app does not know (Esc, the Windows keys, media keys).
 */
export function edKeyForCode(code: string, layout?: { get(code: string): string | undefined } | null): string | null {
  const fixed = FIXED_KEYS[code]
  if (fixed) return fixed
  const ch = layout?.get(code) ?? UK_LAYOUT.get(code)
  if (ch === undefined) return null
  return edKeyForChar(ch) ?? (UK_LAYOUT.has(code) ? edKeyForChar(UK_LAYOUT.get(code)!) : null)
}

/** Every ED keyboard key this app can produce from a UK keyboard. */
export const ED_KEYBOARD_KEYS: readonly string[] = [
  ...Object.values(FIXED_KEYS),
  ...[...UK_LAYOUT.values()].map((ch) => edKeyForChar(ch)!),
]

/** MouseEvent.button -> ED key: left, middle, right, back, forward. */
export const MOUSE_BUTTON_KEYS: readonly string[] = ['Mouse_1', 'Mouse_3', 'Mouse_2', 'Mouse_4', 'Mouse_5']

/**
 * Mouse axes. X and Y are the pointer's travel as a virtual stick: +X = moved right, +Y = moved
 * towards the player. Z is the wheel: +1 while it is rolled away from the player ("wheel up",
 * which ED binds as Pos_Mouse_ZAxis), -1 while rolled towards.
 */
export const MOUSE_X = 'Mouse_XAxis'
export const MOUSE_Y = 'Mouse_YAxis'
export const MOUSE_WHEEL = 'Mouse_ZAxis'
