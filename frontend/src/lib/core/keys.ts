// Helpers for ED input names (KeyRef). Pure functions; no knowledge of any document.
import { NO_DEVICE, type KeyRef } from './types'

type KeyLike = KeyRef | string
const keyOf = (k: KeyLike): string => (typeof k === 'string' ? k : k.key)

const GAMEPAD_AXES = new Set([
  'GamePad_LStickX',
  'GamePad_LStickY',
  'GamePad_RStickX',
  'GamePad_RStickY',
  'GamePad_LTrigger',
  'GamePad_RTrigger',
])
const HALF_RE = /^(Pos|Neg)_(.+)$/

/** A full analogue axis such as "Joy_ZAxis", "Mouse_XAxis" or "GamePad_LStickX" (not Pos_/Neg_). */
export function isAxisKey(k: KeyLike): boolean {
  const key = keyOf(k)
  if (HALF_RE.test(key)) return false
  return /^[A-Za-z]+_[A-Za-z0-9]*Axis$/.test(key) || GAMEPAD_AXES.has(key)
}

/** One direction of an axis used as a button: "Pos_Joy_ZAxis" / "Neg_Joy_ZAxis". */
export function isHalfAxisKey(k: KeyLike): boolean {
  const m = HALF_RE.exec(keyOf(k))
  return !!m && isAxisKey(m[2])
}

/** ["Pos_<axis>", "Neg_<axis>"] for a full axis key. Throws if `axisKey` is not a full axis. */
export function halfAxisKeys(axisKey: string): [string, string] {
  if (!isAxisKey(axisKey)) throw new Error(`halfAxisKeys: "${axisKey}" is not an axis key`)
  return [`Pos_${axisKey}`, `Neg_${axisKey}`]
}

/** "Pos_Joy_ZAxis" -> "Joy_ZAxis". Returns null when `halfKey` is not a half-axis key. */
export function baseAxisOf(halfKey: string): string | null {
  const m = HALF_RE.exec(halfKey)
  return m && isAxisKey(m[2]) ? m[2] : null
}

/** "Joy_POV1Up" etc. */
export function isPovKey(k: KeyLike): boolean {
  return /^Joy_POV\d+(Up|Down|Left|Right)$/.test(keyOf(k))
}

/** "Joy_1".."Joy_128". */
export function isJoyButtonKey(k: KeyLike): boolean {
  return /^Joy_\d+$/.test(keyOf(k))
}

/** True when the slot/binding names no input ({NoDevice} or empty). */
export function isNoDevice(k: KeyRef | null | undefined): boolean {
  return !k || k.device === NO_DEVICE || k.device === ''
}

/** Same device and key (modifiers ignored). Null-safe. */
export function keyRefEquals(a: KeyRef | null | undefined, b: KeyRef | null | undefined): boolean {
  if (!a || !b) return a === b
  return a.device === b.device && a.key === b.key
}

/** Stable string id for maps: "<device>:<key>". */
export function keyId(k: KeyRef): string {
  return `${k.device}:${k.key}`
}

/** Sorted, de-duplicated ids of a modifier list, joined with "+". "" for none. */
export function modifierSetId(mods: readonly KeyRef[] | undefined): string {
  if (!mods || !mods.length) return ''
  return [...new Set(mods.map(keyId))].sort().join('+')
}

/** Id of a full trigger: key plus modifier set (order-independent). */
export function triggerId(k: KeyRef & { modifiers?: readonly KeyRef[] }): string {
  const m = modifierSetId(k.modifiers)
  return m ? `${keyId(k)}[${m}]` : keyId(k)
}

/** Same device + key + the same set of modifiers regardless of order. */
export function sameTrigger(
  a: (KeyRef & { modifiers?: readonly KeyRef[] }) | null | undefined,
  b: (KeyRef & { modifiers?: readonly KeyRef[] }) | null | undefined,
): boolean {
  if (!a || !b) return a === b
  return keyRefEquals(a, b) && modifierSetId(a.modifiers) === modifierSetId(b.modifiers)
}

/**
 * Optional hardware names: a function, or a record looked up first by keyId(k)
 * ("231D0200:Joy_1") and then by the bare key ("Joy_1").
 */
export type KeyNames = ((k: KeyRef) => string | undefined | null) | Record<string, string>

function lookupName(k: KeyRef, names?: KeyNames): string | undefined {
  if (!names) return undefined
  if (typeof names === 'function') return names(k) ?? undefined
  return names[keyId(k)] ?? names[k.key]
}

const splitCamel = (s: string) => s.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')

function describeAxis(axisKey: string): string {
  // Joy_RZAxis -> "RZ axis", Mouse_XAxis -> "Mouse X axis", GamePad_LStickX -> "GamePad L Stick X"
  const m = /^([A-Za-z]+)_([A-Za-z0-9]*)Axis$/.exec(axisKey)
  if (m) return m[1] === 'Joy' ? `${m[2]} axis` : `${m[1]} ${m[2]} axis`
  return axisKey.replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2')
}

/**
 * Human-readable name for an input. Uses `names` when it has an entry, otherwise a fallback:
 * "Joy 22", "POV1 Up", "Z axis", "Z axis +", "Key F", "Key Left Control", "Mouse 2",
 * "Mouse wheel up". Device ids are not included (see describeKeyWithDevice).
 */
export function describeKey(k: KeyRef | null | undefined, names?: KeyNames): string {
  if (!k || isNoDevice(k) || !k.key) return 'Unbound'
  const named = lookupName(k, names)
  if (named) return named
  const key = k.key
  let m: RegExpExecArray | null
  if ((m = /^Joy_(\d+)$/.exec(key))) return `Joy ${m[1]}`
  if ((m = /^Joy_POV(\d+)(Up|Down|Left|Right)$/.exec(key))) return `POV${m[1]} ${m[2]}`
  if (key === 'Pos_Mouse_ZAxis') return 'Mouse wheel up'
  if (key === 'Neg_Mouse_ZAxis') return 'Mouse wheel down'
  if ((m = HALF_RE.exec(key)) && isAxisKey(m[2])) {
    const base = lookupName({ device: k.device, key: m[2] }, names) ?? describeAxis(m[2])
    return `${base} ${m[1] === 'Pos' ? '+' : '-'}`
  }
  if (isAxisKey(key)) return describeAxis(key)
  if ((m = /^Mouse_(\d+)$/.exec(key))) return `Mouse ${m[1]}`
  if ((m = /^Key_(.+)$/.exec(key))) return `Key ${m[1].split('_').map(splitCamel).join(' ')}`
  if ((m = /^GamePad_(.+)$/.exec(key))) return `GamePad ${splitCamel(m[1])}`
  return key.replace(/_/g, ' ')
}

/** describeKey prefixed with the device id for joysticks ("231D0200 Joy 1"); keyboard/mouse unchanged. */
export function describeKeyWithDevice(k: KeyRef | null | undefined, names?: KeyNames): string {
  const d = describeKey(k, names)
  if (!k || isNoDevice(k) || !k.key) return d
  if (k.device === 'Keyboard' || k.device === 'Mouse' || lookupName(k, names)) return d
  return `${k.device} ${d}`
}
