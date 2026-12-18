// Public API of the catalogue: data plus pure lookup helpers.
import type { ActionKind } from '../core/types'
import type { ActionMeta, ContextId, GroupDef } from './types'
import { ACTION_LIST } from './actions'
import { GROUPS, OTHER_GROUP, groupDef } from './groups'
import { CONTEXTS, contextDef } from './contexts'

export type { ActionMeta, ContextDef, ContextId, GroupDef, MenuTab } from './types'
export { GROUPS, OTHER_GROUP, groupDef, CONTEXTS, contextDef }

/** Every action ED 4.2 lets you bind (and its settings), in menu order. */
export const ACTIONS: readonly ActionMeta[] = ACTION_LIST

const byName = new Map<string, ActionMeta>(ACTIONS.map((a) => [a.name, a]))
const synthesised = new Map<string, ActionMeta>()

/** true when the catalogue has an explicit entry (not a synthesised fallback). */
export function isKnownAction(name: string): boolean {
  return byName.has(name)
}

/**
 * Metadata for an element name. Never throws: unknown names (e.g. from a newer game version) get a
 * synthesised entry with a label split from the CamelCase name and contexts guessed from its
 * prefixes/suffixes. Pass `kind` when you know it from the file structure.
 */
export function actionMeta(name: string, kind?: ActionKind): ActionMeta {
  const known = byName.get(name)
  if (known) return known
  const key = `${kind ?? ''}:${name}`
  let meta = synthesised.get(key)
  if (!meta) {
    meta = synthesise(name, kind)
    synthesised.set(key, meta)
  }
  return meta
}

export function contextsOf(name: string): ContextId[] {
  return actionMeta(name).contexts
}

export function actionsForContext(ctx: ContextId): ActionMeta[] {
  return ACTIONS.filter((a) => a.contexts.includes(ctx))
}

export interface GroupWithActions {
  group: GroupDef
  actions: ActionMeta[]
}

/** Non-empty groups in menu order, each with its actions in menu order. */
export function actionsByGroup(): GroupWithActions[] {
  const buckets = new Map<string, ActionMeta[]>()
  for (const a of ACTIONS) {
    let list = buckets.get(a.group)
    if (!list) buckets.set(a.group, (list = []))
    list.push(a)
  }
  return GROUPS.filter((g) => buckets.has(g.id)).map((group) => ({ group, actions: buckets.get(group.id)! }))
}

/** The axis/button counterparts of an action (empty when none). */
export function relatedActions(name: string): ActionMeta[] {
  return (actionMeta(name).related ?? []).map((n) => actionMeta(n))
}

export interface SearchOptions {
  kind?: ActionKind | ActionKind[]
  /** Keep actions live in at least one of these contexts. */
  contexts?: ContextId[]
}

/**
 * Case-insensitive search over label, short label, keywords and element name. Every word of the
 * query must match somewhere. Label-prefix matches rank first, then word-start matches, then
 * keyword/short matches, then substring matches; ties keep menu order.
 */
export function searchActions(query: string, opts: SearchOptions = {}): ActionMeta[] {
  const kinds = opts.kind === undefined ? null : Array.isArray(opts.kind) ? opts.kind : [opts.kind]
  const pool = ACTIONS.filter(
    (a) => (!kinds || kinds.includes(a.kind)) && (!opts.contexts || a.contexts.some((c) => opts.contexts!.includes(c))),
  )
  const q = query.trim().toLowerCase()
  if (!q) return [...pool]
  const words = q.split(/\s+/)
  const scored: { a: ActionMeta; s: number }[] = []
  for (const a of pool) {
    const s = score(a, q, words)
    if (s !== null) scored.push({ a, s })
  }
  scored.sort((x, y) => x.s - y.s || x.a.order - y.a.order)
  return scored.map((x) => x.a)
}

function score(a: ActionMeta, q: string, words: string[]): number | null {
  const label = a.label.toLowerCase()
  const short = a.short.toLowerCase()
  const kws = (a.keywords ?? []).map((k) => k.toLowerCase())
  const name = a.name.toLowerCase()
  if (label.startsWith(q)) return 0
  if (kws.includes(q) || short === q) return 1
  if (wordStarts(label, q)) return 2
  if (short.startsWith(q) || kws.some((k) => k.startsWith(q))) return 3
  // Multi-word or substring: each word must hit some field.
  let worst = 4
  for (const w of words) {
    let best: number | null = null
    if (wordStarts(label, w) || label.startsWith(w)) best = 4
    else if (kws.some((k) => wordStarts(k, w) || k.startsWith(w)) || wordStarts(short, w) || short.startsWith(w)) best = 5
    else if (label.includes(w) || short.includes(w) || kws.some((k) => k.includes(w))) best = 6
    else if (name.includes(w.replace(/[^a-z0-9_]/g, ''))) best = 7
    if (best === null) return null
    worst = Math.max(worst, best)
  }
  return worst
}

function wordStarts(text: string, w: string): boolean {
  let i = text.indexOf(w)
  while (i !== -1) {
    if (i === 0 || /[\s/(\-]/.test(text[i - 1])) return true
    i = text.indexOf(w, i + 1)
  }
  return false
}

/**
 * Actions an input of this type can drive, in menu order. Digital inputs (buttons, hats) drive
 * button actions; analogue axes drive axis actions and also button actions, because ED lets one
 * half of an axis act as a button.
 */
export function compatibleActions(inputType: 'digital' | 'analog'): ActionMeta[] {
  return ACTIONS.filter((a) => a.kind === 'button' || (inputType === 'analog' && a.kind === 'axis'))
}

// ───────────────────────────── Fallback synthesis ─────────────────────────────

interface Guess {
  re: RegExp
  ctx: ContextId[]
  strip?: RegExp
}

const GUESSES: Guess[] = [
  { re: /_Buggy$/, ctx: ['srv'], strip: /_Buggy$/ },
  { re: /^Buggy/, ctx: ['srv'], strip: /^Buggy/ },
  { re: /_Humanoid$/, ctx: ['onfoot'], strip: /_Humanoid$/ },
  { re: /^Humanoid/, ctx: ['onfoot'], strip: /^Humanoid/ },
  { re: /_Landing$/, ctx: ['landing'], strip: /_Landing$/ },
  { re: /^ExplorationFSS|^FSS/, ctx: ['fss'], strip: /^Exploration/ },
  { re: /^ExplorationSAA|^SAA/, ctx: ['dss'], strip: /^Exploration/ },
  { re: /^(FreeCam|MoveFreeCam|VanityCamera|PhotoCamera)/, ctx: ['camera'] },
  { re: /^Cam[A-Z]|^GalaxyMap(?!Open)/, ctx: ['galmap'] },
  { re: /^MultiCrew/, ctx: ['multicrew'] },
  { re: /^UI_|^Cycle\w*(Panel|Page)$/, ctx: ['ui'] },
  { re: /^CommanderCreator_/, ctx: ['holome'], strip: /^CommanderCreator_/ },
  { re: /^Store/, ctx: ['store'] },
  { re: /^HeadLook(?!Toggle)/, ctx: ['headlook'] },
  { re: /Settlement|Placement|Colonisation|Construction/, ctx: ['colonisation'] },
  { re: /^Order[A-Z]/, ctx: ['ship', 'fighter'] },
]

function guessKind(name: string): ActionKind {
  if (/(Axis|Raw|Axis_?\w*Alternate|AxisAlternate)$|_Raw$|Axis_/.test(name)) return 'axis'
  if (/^(Enable|Mouse)|(Mode|Sensitivity|Decay|Deadzone|Linearity|Increment|Range|Layout|Default|Options)$|_FAOff$/.test(name)) return 'setting'
  return 'button'
}

export function splitName(name: string): string {
  return name
    .replace(/_/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .replace(/([A-Za-z])(\d)/g, '$1 $2')
    .replace(/\bButton\b/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function clip(s: string, n: number): string {
  if (s.length <= n) return s
  const cut = s.slice(0, n)
  const sp = cut.lastIndexOf(' ')
  return (sp > 6 ? cut.slice(0, sp) : cut).trim()
}

function synthesise(name: string, kind?: ActionKind): ActionMeta {
  const contexts: ContextId[] = []
  let base = name
  for (const g of GUESSES) {
    if (!g.re.test(name)) continue
    for (const c of g.ctx) if (!contexts.includes(c)) contexts.push(c)
    if (g.strip) base = base.replace(g.strip, '')
  }
  if (contexts.length === 0) contexts.push('ship')
  const k = kind ?? guessKind(name)
  const label = splitName(base) || name
  let tone: ActionMeta['tone'] = 'other'
  if (k !== 'setting') {
    if (/Fire|Weapon|Target|Grenade|Hostile|Power/.test(name)) tone = 'combat'
    else if (contexts.some((c) => c === 'ui' || c === 'galmap' || c === 'camera' || c === 'headlook')) tone = 'ui'
    else if (/Thrust|Yaw|Pitch|Roll|Speed|Throttle|Steer|Boost|Strafe|Forward|Backward/.test(name)) tone = 'flight'
  }
  return {
    name,
    label,
    kind: k,
    group: OTHER_GROUP,
    order: 1_000_000,
    contexts,
    tone,
    short: clip(label, 18),
    keywords: [],
  }
}

/** Title of an action's menu section, e.g. "Flight Rotation". */
export function groupTitle(name: string): string {
  return groupDef(actionMeta(name).group)?.title ?? 'Other'
}
