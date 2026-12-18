// "What did I just press and what does it do?" for the live input monitor.
import { app, type InputBinding, type Selection } from '../../app/store.svelte'
import { contextDef, contextsOf } from '../../catalog'
import { describeKey, halfAxisKeys, isAxisKey } from '../../core'
import { deviceById, hardwareName, resolveInput } from '../../devices'

export interface LiveDescription {
  device: string
  deviceShort: string
  key: string
  /** "A4 hat up", or "Button 63" when the model does not know the input. */
  name: string
  mapped: boolean
  sel: Selection | null
  /** Bound and live in the situation being viewed. */
  here: InputBinding[]
  /** Bound only in other situations, with their names. */
  elsewhere: { b: InputBinding; where: string }[]
}

function situationNames(action: string): string {
  return contextsOf(action)
    .map((c) => contextDef(c)?.label ?? c)
    .join(', ')
}

export function describeLive(device: string, key: string): LiveDescription {
  const r = resolveInput({ device, key })
  const keys = [key]
  if (isAxisKey(key)) keys.push(...halfAxisKeys(key))
  const all = keys.flatMap((k) => app.bindingsOfKey({ device, key: k }))
  const name = hardwareName({ device, key }) ?? describeKey({ device, key }).replace(/^Joy (\d+)$/, 'button $1')
  return {
    device,
    deviceShort: deviceById(device)?.short ?? device,
    key,
    name,
    mapped: !!r,
    sel: r ? { deviceId: r.device.id, controlId: r.control.id } : null,
    here: all.filter((b) => b.inContext),
    elsewhere: all.filter((b) => !b.inContext).map((b) => ({ b, where: situationNames(b.usage.action) })),
  }
}

/** Name of the situation being viewed, for "nothing in Ship". */
export function viewedSituation(): string {
  return app.context === 'all' ? 'any situation' : (contextDef(app.context)?.label ?? app.context)
}
