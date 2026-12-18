// "Worth binding": combat and flight actions most pilots want on the HOTAS.
import { isKnownAction } from '../../catalog'
import type { BindingsDoc } from '../../core/types'
import { isUnbound } from './bindings'

/** Curated, in rough priority order. Names not in the catalogue are skipped. */
export const WORTH_BINDING = [
  'UseShieldCell',
  'DeployHeatSink',
  'FireChaffLauncher',
  'ChargeECM',
  'SelectHighestThreat',
  'CycleNextHostileTarget',
  'CyclePreviousHostileTarget',
  'CycleNextSubsystem',
  'CyclePreviousSubsystem',
  'ToggleButtonUpInput',
  'SetSpeedZero',
  'UseBoostJuice',
  'DeployHardpointToggle',
  'CycleFireGroupNext',
  'IncreaseEnginesPower',
  'IncreaseWeaponsPower',
  'IncreaseSystemsPower',
  'ResetPowerDistribution',
  'SelectTarget',
  'TargetWingman0',
  'OrderFocusTarget',
  'OrderHoldFire',
] as const

/** Curated actions that have no binding at all in `doc`, at most `limit`. */
export function worthBinding(doc: BindingsDoc | null, limit = 8, names: readonly string[] = WORTH_BINDING): string[] {
  if (!doc) return []
  return names.filter((n) => isKnownAction(n) && isUnbound(doc.actions[n])).slice(0, limit)
}
