// Procedural model of Valve's Steam Controller (2026), the standard black one. Modelled in
// millimetres in steam-parts/ (the same frame as the Xbox pad's) and assembled like it: scaled to
// 100 mm = 1 unit, resting on y = 0, centred, moved by the same rig (the game sees one GamePad).
import type { DeviceModel } from './types'
import { assemblePad } from './gamepad'
import { buildParts, makeMats } from './steam-parts/parts'

export function buildSteamControllerModel(): DeviceModel {
  const mats = makeMats()
  return assemblePad('steam-controller', buildParts(mats), mats)
}
