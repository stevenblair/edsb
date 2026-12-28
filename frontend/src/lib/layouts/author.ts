// Writing a layout by hand, in terms of the hardware's own names:
//
//   PrimaryFire: 'S>Trigger>1st stage'
//   UseBoostJuice: ['S>B1>Press', 'T>Small thumb button>Press']
//   VerticalThrustRaw: 'T>TDC ministick>Y; inv'        (an axis without "inv" is set to not inverted)
//   CycleNextPanel: 'S>Stick X/Y>X (roll)>+'            (half of an axis used as a button)
//   ToggleFlightAssist: { on: 'T>End toggle switch>Up', toggle: true }
//
// "S" is the stick, "T" the throttle; then the control's name and the input's label as the device
// definitions have them. Names are checked when the layout is built, so a typo fails loudly (and
// in the tests) rather than producing a binding to nothing.
import { actionMeta } from '../catalog'
import type { ContextId } from '../catalog/types'
import { halfAxisKeys } from '../core'
import { ALTERNATES, DEVICES } from '../devices'
import type { Layout, LayoutAction, LayoutBinding, LayoutSource } from './types'

const DEVICE: Record<string, string> = { S: '231D0200', T: '4098BD64' }

export type BindSpec = string
export type ActionSpec = BindSpec | BindSpec[] | { on: BindSpec | BindSpec[]; toggle?: boolean; inverted?: boolean }

interface Parsed {
  bind: LayoutBinding
  inverted?: boolean
}

function parse(spec: BindSpec): Parsed {
  const [where, ...flags] = spec.split(';').map((s) => s.trim())
  const [dev, controlName, inputLabel, half] = where.split('>').map((s) => s.trim())
  const device = DEVICES.find((d) => d.id === DEVICE[dev])
  if (!device) throw new Error(`Layout: unknown device "${dev}" in "${spec}"`)
  const control = device.controls.find((c) => c.name === controlName)
  if (!control) throw new Error(`Layout: no control "${controlName}" on the ${device.short} in "${spec}"`)
  const input = control.inputs.find((i) => i.label === inputLabel)
  if (!input) throw new Error(`Layout: no input "${inputLabel}" on ${controlName} in "${spec}" (it has ${control.inputs.map((i) => i.label).join(', ')})`)
  let key = input.key
  if (half) {
    if (input.type !== 'analog' || (half !== '+' && half !== '-')) throw new Error(`Layout: "${spec}" asks for half of something that is not an axis`)
    key = halfAxisKeys(input.key)[half === '+' ? 0 : 1]
  }
  const bind: LayoutBinding = { device: device.id, key }
  const out: Parsed = { bind }
  for (const f of flags) {
    if (f === 'hold') bind.hold = true
    else if (f === 'inv') out.inverted = true
    else if (f.startsWith('with ')) (bind.modifiers ??= []).push(parse(f.slice(5)).bind)
    else throw new Error(`Layout: unknown flag "${f}" in "${spec}"`)
  }
  return out
}

function action(name: string, spec: ActionSpec): LayoutAction {
  const obj = typeof spec === 'object' && !Array.isArray(spec) ? spec : { on: spec }
  const list = (Array.isArray(obj.on) ? obj.on : [obj.on]).map(parse)
  const a: LayoutAction = { binds: list.map((p) => p.bind) }
  // An axis always says which way round it is: a layout moves it to a different physical axis,
  // and whatever the file had for the old one means nothing there.
  if (actionMeta(name).kind === 'axis') a.inverted = obj.inverted ?? list.some((p) => p.inverted)
  else if (obj.inverted !== undefined || list.some((p) => p.inverted)) throw new Error(`Layout: ${name} is not an axis, it cannot be inverted`)
  if (obj.toggle !== undefined) a.toggleOn = obj.toggle
  return a
}

export interface LayoutSpec {
  id: string
  name: string
  summary: string
  description: string
  sources: LayoutSource[]
  /** One block of actions per situation it arranges; the keys are what the layout covers. */
  situations: Partial<Record<ContextId, Record<string, ActionSpec>>>
}

/** Build a layout from its hand-written form. Throws on a name the hardware does not have. */
export function defineLayout(spec: LayoutSpec): Layout {
  const actions: Record<string, LayoutAction> = {}
  for (const block of Object.values(spec.situations))
    for (const [name, s] of Object.entries(block ?? {})) {
      if (name in actions) throw new Error(`Layout ${spec.id}: ${name} is listed twice`)
      actions[name] = action(name, s)
    }
  return {
    id: spec.id,
    // Written in terms of the stick ("S") and throttle ("T").
    rig: 'hotas',
    name: spec.name,
    summary: spec.summary,
    description: spec.description,
    sources: spec.sources,
    covers: Object.keys(spec.situations) as ContextId[],
    actions,
    leaves: ALTERNATES.map((d) => d.id),
  }
}
