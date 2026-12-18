// "Fill in the rest": after an action has been put on one input of a control, work out what
// belongs on that control's other inputs. Up thrust on a hat's Up suggests the other thrusts on
// its Down, Left and Right; next target on a rocker's Up suggests previous target on its Down;
// roll on a stick's X suggests pitch on its Y. Pure: the store offers the result to the user.
import { actionMeta, contextsOf } from '../catalog'
import { familiesOf, roleIn, type ActionFamily, type Role } from '../catalog/families'
import { baseAxisOf, bindInput, describeKey, usagesOf } from '../core'
import type { BindingsDoc, KeyRef } from '../core/types'
import { hardwareNameWithDevice, resolveInput } from '../devices'
import type { ControlInput, DeviceControl } from '../devices/types'

/** Which way an input of a control points, and which set of inputs it belongs to. */
interface InputRole {
  dir: 'up' | 'down' | 'left' | 'right' | 'push' | 'plus' | 'minus' | 'x' | 'y'
  /** A control can have its directions twice ("Up (btn mode)", "Up (POV)"): the set's name. */
  set: string
}

const GLYPH: Record<string, InputRole['dir']> = { '↑': 'up', '↓': 'down', '←': 'left', '→': 'right', '●': 'push', '+': 'plus', '−': 'minus', '-': 'minus' }
const ANALOG: Record<string, InputRole['dir']> = { '↔': 'x', '↕': 'y' }

export function inputRole(input: ControlInput): InputRole | null {
  const dir = input.type === 'analog' ? ANALOG[input.glyph ?? ''] : GLYPH[input.glyph ?? '']
  if (!dir) return null
  // "Up (btn mode)" and "Up (POV)" are separate sets; other bracketed text is just description.
  const m = /^(Up|Down|Left|Right)\s*\(([^)]+)\)$/i.exec(input.label.trim())
  return { dir, set: m ? m[2].toLowerCase() : '' }
}

const OPPOSITE: Partial<Record<InputRole['dir'], InputRole['dir']>> = { up: 'down', down: 'up', left: 'right', right: 'left', plus: 'minus', minus: 'plus', x: 'y', y: 'x' }
/** The four directions in turn order: one step is a quarter turn clockwise. */
const TURN = ['up', 'right', 'down', 'left'] as const
type Dir4 = (typeof TURN)[number]

/** The input of `control` pointing `dir` in the same set as `like` (and of the same type). */
function inputAt(control: DeviceControl, dir: InputRole['dir'], like: ControlInput, set: string): ControlInput | null {
  for (const i of control.inputs) {
    if (i === like || i.type !== like.type) continue
    const r = inputRole(i)
    if (r && r.dir === dir && r.set === set) return i
  }
  // A push is shared by every set of directions the control has.
  if (dir === 'push') for (const i of control.inputs) if (i !== like && inputRole(i)?.dir === 'push') return i
  return null
}

/**
 * The family's members laid out on the four directions, as seen from `role`: thrust up/down/
 * left/right as they are; forward/back families with forward on "up". Null when the family
 * has no such layout (a plain pair).
 */
function plane(family: ActionFamily, role: Role): Partial<Record<Dir4, string>> | null {
  const m = family.members
  const flat = { up: m.up, down: m.down, left: m.left, right: m.right }
  const deep = { up: m.fwd, down: m.aft, left: m.left, right: m.right }
  const count = (p: Partial<Record<Dir4, string>>) => Object.values(p).filter(Boolean).length
  if (role === 'up' || role === 'down') return count(flat) >= 3 ? flat : null
  if (role === 'fwd' || role === 'aft') return count(deep) >= 3 ? deep : null
  if (role === 'left' || role === 'right') return count(flat) >= 3 ? flat : count(deep) >= 3 ? deep : null
  return null
}

/** The other member of a two-way family: next for previous, in for out, up for down. */
function partner(family: ActionFamily, role: Role): string | undefined {
  const PAIR: Partial<Record<Role, Role>> = { up: 'down', down: 'up', left: 'right', right: 'left', fwd: 'aft', aft: 'fwd', next: 'prev', prev: 'next', plus: 'minus', minus: 'plus', in: 'out', out: 'in', x: 'y', y: 'x' }
  const other = PAIR[role]
  return other ? family.members[other] : undefined
}

export interface RelatedItem {
  action: string
  /** What the action is called in the game's menu. */
  label: string
  key: KeyRef
  /** The input's own name on the control ("Down"), and its arrow if it has one. */
  inputLabel: string
  glyph?: string
  /** Other actions already on that input that are live in the same situation: a clash if added. */
  clashes: string[]
  /** Where the action is now, when adding it here takes it away from there ("Throttle · TDC Y"). */
  movesFrom?: string
}

export interface RelatedOffer {
  deviceId: string
  controlId: string
  /** "A4 hat". */
  controlName: string
  /** What was just assigned, for the heading. */
  from: { action: string; label: string; inputLabel: string }
  items: RelatedItem[]
}

function pairs(family: ActionFamily, action: string, control: DeviceControl, input: ControlInput, at: InputRole): [string, ControlInput][] {
  const role = roleIn(family, action)
  if (!role) return []
  const out: [string, ControlInput][] = []
  const want = (member: string | undefined, dir: InputRole['dir']) => {
    if (!member || member === action) return
    const target = inputAt(control, dir, input, at.set)
    if (target) out.push([member, target])
  }
  if (family.kind === 'axis') {
    if (at.dir === 'x' || at.dir === 'y') want(partner(family, role), OPPOSITE[at.dir]!)
    return out
  }
  const p = plane(family, role)
  const here = TURN.indexOf(at.dir as Dir4)
  if (p && here >= 0) {
    // The control may be used turned (up thrust on a hat's Left): keep the same turn for the rest.
    const mine = (Object.keys(p) as Dir4[]).find((d) => p[d] === action)!
    const turn = (here - TURN.indexOf(mine) + 4) % 4
    for (const d of TURN) want(p[d], TURN[(TURN.indexOf(d) + turn) % 4])
    want(family.members.push, 'push')
    return out
  }
  // A plain pair, or a four-way family on a two-way control: the partner goes on the opposite input.
  const opposite = OPPOSITE[at.dir]
  if (opposite) want(partner(family, role), opposite)
  return out
}

/** Two actions that can be live in the same game situation ("general" ones are live everywhere). */
function liveTogether(a: string, b: string): boolean {
  const ca = contextsOf(a)
  const cb = contextsOf(b)
  return ca.includes('general') || cb.includes('general') || ca.some((c) => cb.includes(c))
}

/**
 * What else could go on the control that `key` belongs to, now that `action` is on `key`.
 * Null when there is nothing to offer. Suggestions already in place are left out.
 */
export function relatedOffer(doc: BindingsDoc, action: string, key: KeyRef): RelatedOffer | null {
  // Half of an axis used as a button has no "other inputs" in this sense.
  if (baseAxisOf(key.key)) return null
  const r = resolveInput(key)
  if (!r) return null
  const at = inputRole(r.input)
  if (!at) return null
  let found: [string, ControlInput][] = []
  for (const family of familiesOf(action)) {
    found = pairs(family, action, r.control, r.input, at)
    if (found.length) break
  }
  const items: RelatedItem[] = []
  for (const [member, input] of found) {
    const target: KeyRef = input.bind ?? { device: r.device.id, key: input.key }
    const uses = usagesOf(doc, target).filter((u) => !u.asModifier)
    if (uses.some((u) => u.action === member)) continue
    const clashes = uses.filter((u) => liveTogether(member, u.action)).map((u) => actionMeta(u.action).label)
    const item: RelatedItem = { action: member, label: actionMeta(member).label, key: target, inputLabel: input.label, glyph: input.glyph, clashes: [...new Set(clashes)] }
    // An axis has one binding and a button two: adding here can push an existing one out.
    try {
      const was = bindInput(doc, member, actionMeta(member).kind === 'button' ? { ...target, modifiers: [] } : target).displaced
      if (was) item.movesFrom = hardwareNameWithDevice(was) ?? describeKey(was)
    } catch {
      // Not a binding the file can take (wrong kind for this input): leave it out.
      continue
    }
    items.push(item)
  }
  if (!items.length) return null
  return {
    deviceId: r.device.id,
    controlId: r.control.id,
    controlName: r.control.name,
    from: { action, label: actionMeta(action).label, inputLabel: r.input.label },
    items,
  }
}
