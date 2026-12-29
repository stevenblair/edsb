// The device models, built once for the app's lifetime (the viewer never disposes them).
// Each builder is guarded: a bug in a model falls back to a generated stand-in so the app never
// shows an empty viewport.
import { DEVICES } from '../devices'
import type { DeviceDef } from '../devices/types'
import { buildGamepadModel } from './gamepad'
import { buildSteamControllerModel } from './steam-controller'
import { buildKeyboardModel } from './keyboard'
import { canMirror, mirrorModel } from './mirror'
import { buildMouseModel } from './mouse'
import { buildPlaceholderModel } from './placeholder'
import { STECS_VARIANTS } from '../devices/vkb-stecs'
import { buildStecsModel } from './stecs'
import { buildStickModel } from './stick'
import { buildThrottleModel } from './throttle'
import type { DeviceModel } from './types'

export interface DeviceWithModel {
  def: DeviceDef
  model: DeviceModel
}

/** The model for each kind of device. A role without one gets the generated stand-in. */
const BUILDERS: Partial<Record<DeviceDef['role'], (def: DeviceDef) => DeviceModel>> = {
  // A stick that stands in the throttle's place is an Omni Throttle: the same stick on VKB's adapter.
  stick: (def) => buildStickModel({ leftHand: def.hand === 'left', omni: def.place === 'throttle' }),
  throttle: (def) => (STECS_VARIANTS[def.id] ? buildStecsModel(def) : buildThrottleModel()),
  keyboard: buildKeyboardModel,
  mouse: buildMouseModel,
  gamepad: buildGamepadModel,
}

/** Models picked by DeviceDef.model, where devices share a role (and the game's id). */
const MODELS: Record<string, (def: DeviceDef) => DeviceModel> = {
  'steam-controller-2': buildSteamControllerModel,
}

/** What a device's model is kept under: its own model's name, else its id. */
const modelKey = (def: DeviceDef) => def.model ?? def.id

function build(def: DeviceDef): DeviceModel {
  try {
    const make = (def.model && MODELS[def.model]) || BUILDERS[def.role]
    if (!make) return buildPlaceholderModel(def)
    const model = make(def)
    const missing = def.controls.filter((c) => !model.controls[c.id]).map((c) => c.id)
    if (missing.length) console.warn(`[models] ${def.short} model has no object for: ${missing.join(', ')}`)
    return model
  } catch (e) {
    console.warn(`[models] ${def.short} model failed to build; using a stand-in.`, e)
    return buildPlaceholderModel(def)
  }
}

const built = new Map<string, DeviceWithModel>()
const lists = new Map<string, DeviceWithModel[]>()

/**
 * The models of a set of devices, in the order given. Each device is built the first time it is
 * asked for, and the same list object comes back for the same devices, so a view that is handed
 * the list only changes when the devices do.
 *
 * `leftHanded` shows each device that has a mirror table (DeviceDef.mirror) as its mirror image.
 * That is a second instance of the model, built when first asked for: a model's object can only
 * be in one place, and the viewer may still hold the other one.
 */
export function getModelsFor(devices: readonly DeviceDef[], leftHanded = false): DeviceWithModel[] {
  const key = `${devices.map(modelKey).join('|')}${leftHanded ? '|left' : ''}`
  let list = lists.get(key)
  if (!list) {
    list = devices.map((def) => {
      const mirrored = leftHanded && canMirror(def)
      const id = mirrored ? `${modelKey(def)}|mirrored` : modelKey(def)
      let m = built.get(id)
      if (!m) built.set(id, (m = { def, model: mirrored ? mirrorModel(def, build(def)) : build(def) }))
      return m
    })
    lists.set(key, list)
  }
  return list
}

/** The stick and throttle models (throttle, then stick). */
export function getModels(): DeviceWithModel[] {
  return getModelsFor(DEVICES)
}
