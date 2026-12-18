// Families of actions that belong together on one physical control: the four thrust directions on
// a hat, next / previous target on a rocker, roll and pitch on a stick. Used to offer "fill in
// the rest" after one of them has been assigned (see app/related.ts).
//
// Most families are read off the game's own action names (UpThrustButton, DownThrustButton, ...).
// The few that the names do not reveal (power distribution, panel focus) are listed by hand.
import { ACTIONS, isKnownAction } from './index'

/** What a member does within its family. */
export type Role = 'up' | 'down' | 'left' | 'right' | 'fwd' | 'aft' | 'next' | 'prev' | 'plus' | 'minus' | 'in' | 'out' | 'push' | 'x' | 'y'

export interface ActionFamily {
  /** Stable id (the shared part of the member names, or a given name). */
  id: string
  kind: 'button' | 'axis'
  members: Partial<Record<Role, string>>
}

const TOKEN: Record<string, Role> = {
  Up: 'up',
  Down: 'down',
  Left: 'left',
  Right: 'right',
  Forward: 'fwd',
  Forwards: 'fwd',
  Backward: 'aft',
  Backwards: 'aft',
  Next: 'next',
  Previous: 'prev',
  Increase: 'plus',
  Inc: 'plus',
  Decrease: 'minus',
  Dec: 'minus',
  In: 'in',
  Out: 'out',
}

/** "HeadLookPitchUp" -> ["Head", "Look", "Pitch", "Up"]; "..._XLeft" -> [..., "X", "Left"]. */
function words(name: string): string[] {
  return name
    .split(/_|(?<=[a-z0-9])(?=[A-Z])/)
    .flatMap((w) => {
      const m = /^([XY])(Left|Right|Up|Down)$/.exec(w)
      return m ? [m[1], m[2]] : [w]
    })
    .filter(Boolean)
}

/** The direction word of a name (its last one) and the name with that word blanked. */
function split(name: string): { stem: string[]; role: Role } | null {
  const w = words(name)
  for (let i = w.length - 1; i >= 0; i--) {
    const role = TOKEN[w[i]]
    if (role) return { stem: [...w.slice(0, i), '*', ...w.slice(i + 1)], role }
  }
  return null
}

function add(map: Map<string, ActionFamily>, id: string, kind: ActionFamily['kind'], role: Role, action: string) {
  let f = map.get(id)
  if (!f) map.set(id, (f = { id, kind, members: {} }))
  // The first action to claim a role keeps it.
  f.members[role] ??= action
}

function derive(): ActionFamily[] {
  const strict = new Map<string, ActionFamily>()
  for (const a of ACTIONS) {
    if (a.kind !== 'button') continue
    const s = split(a.name)
    if (s) add(strict, s.stem.join(' '), 'button', s.role, a.name)
  }
  // Pitch up/down and yaw left/right (and the X and Y halves of a wheel) make one four-way family.
  const out = new Map<string, ActionFamily>()
  const merged = new Set<string>()
  const partner: [string, string, boolean][] = [
    ['Pitch', 'Yaw', true],
    ['Y', 'X', false],
  ]
  for (const [id, fam] of strict) {
    const w = id.split(' ')
    for (const [vertical, horizontal] of partner) {
      const i = w.indexOf(vertical)
      if (i < 0) continue
      const otherId = [...w.slice(0, i), horizontal, ...w.slice(i + 1)].join(' ')
      const other = strict.get(otherId)
      if (!other) continue
      const key = [...w.slice(0, i), ...w.slice(i + 1)].join(' ')
      const m: ActionFamily['members'] = {}
      // "Increase / decrease pitch" is up / down; "increase / decrease yaw" is right / left.
      m.up = fam.members.up ?? fam.members.plus
      m.down = fam.members.down ?? fam.members.minus
      m.right = other.members.right ?? other.members.plus
      m.left = other.members.left ?? other.members.minus
      if (m.up && m.down && m.left && m.right) {
        out.set(key, { id: key, kind: 'button', members: m })
        merged.add(id).add(otherId)
      }
    }
  }
  for (const [id, fam] of strict) if (!merged.has(id) && Object.keys(fam.members).length >= 2) out.set(id, fam)
  return [...out.values()]
}

/** Families the names do not show. Members that are not in this game version are dropped. */
function byHand(): ActionFamily[] {
  const list: ActionFamily[] = []
  const fam = (id: string, kind: ActionFamily['kind'], members: ActionFamily['members']) => {
    const known = Object.fromEntries(Object.entries(members).filter(([, a]) => isKnownAction(a))) as ActionFamily['members']
    if (Object.keys(known).length >= 2) list.push({ id, kind, members: known })
  }
  // Power distribution, laid out as on the game's default d-pad.
  for (const sfx of ['', '_Buggy'])
    fam(`pips${sfx}`, 'button', {
      up: `IncreaseEnginesPower${sfx}`,
      right: `IncreaseWeaponsPower${sfx}`,
      left: `IncreaseSystemsPower${sfx}`,
      down: `ResetPowerDistribution${sfx}`,
    })
  // The four panels, each in the direction it sits.
  for (const sfx of ['', '_Buggy', '_Humanoid'])
    fam(`panels${sfx}`, 'button', {
      up: `FocusCommsPanel${sfx}`,
      right: `FocusRightPanel${sfx}`,
      left: `FocusLeftPanel${sfx}`,
      down: `FocusRadarPanel${sfx}`,
    })
  // Walking: forward and back with the strafes.
  fam('humanoid-move', 'button', {
    fwd: 'HumanoidForwardButton',
    aft: 'HumanoidBackwardButton',
    left: 'HumanoidStrafeLeftButton',
    right: 'HumanoidStrafeRightButton',
  })
  // Two-axis pairs: [across, up-and-down].
  const AXES: [string, string][] = [
    ['RollAxisRaw', 'PitchAxisRaw'],
    ['YawAxisRaw', 'PitchAxisRaw'],
    ['LateralThrustRaw', 'VerticalThrustRaw'],
    ['RollAxisAlternate', 'PitchAxisAlternate'],
    ['YawAxisAlternate', 'PitchAxisAlternate'],
    ['LateralThrustAlternate', 'VerticalThrustAlternate'],
    ['RollAxis_Landing', 'PitchAxis_Landing'],
    ['YawAxis_Landing', 'PitchAxis_Landing'],
    ['LateralThrust_Landing', 'VerticalThrust_Landing'],
    ['HeadLookYawAxis', 'HeadLookPitchAxisRaw'],
    ['CamYawAxis', 'CamPitchAxis'],
    ['CamTranslateXAxis', 'CamTranslateYAxis'],
    ['MoveFreeCamX', 'MoveFreeCamY'],
    ['YawCamera', 'PitchCamera'],
    ['StoreYawCamera', 'StorePitchCamera'],
    ['MovePlacementCamX', 'MovePlacementCamY'],
    ['YawPlacementCamera', 'PitchPlacementCamera'],
    ['MultiCrewThirdPersonYawAxisRaw', 'MultiCrewThirdPersonPitchAxisRaw'],
    ['ExplorationFSSCameraYaw', 'ExplorationFSSCameraPitch'],
    ['SAAThirdPersonYawAxisRaw', 'SAAThirdPersonPitchAxisRaw'],
    ['SteeringAxis', 'DriveSpeedAxis'],
    ['BuggyRollAxisRaw', 'BuggyPitchAxis'],
    ['BuggyTurretYawAxisRaw', 'BuggyTurretPitchAxisRaw'],
    ['HumanoidStrafeAxis', 'HumanoidForwardAxis'],
    ['HumanoidRotateAxis', 'HumanoidPitchAxis'],
    ['HumanoidItemWheelButton_XAxis', 'HumanoidItemWheelButton_YAxis'],
  ]
  for (const [x, y] of AXES) fam(`${x}+${y}`, 'axis', { x, y })
  return list
}

function build(): ActionFamily[] {
  const derived = derive()
  // Menu navigation also has a "select", which belongs on the push of the same hat.
  const ui = derived.find((f) => f.members.up === 'UI_Up')
  if (ui && isKnownAction('UI_Select')) ui.members.push = 'UI_Select'
  // Hand-made families first: where an action is in both, the hand-made one is the better guess.
  return [...byHand(), ...derived]
}

/** Every family, hand-made ones first. */
export const FAMILIES: readonly ActionFamily[] = build()

const index = new Map<string, ActionFamily[]>()
for (const f of FAMILIES)
  for (const a of Object.values(f.members)) {
    const l = index.get(a)
    if (l) l.push(f)
    else index.set(a, [f])
  }

/** The families an action belongs to (usually one), best guess first. */
export function familiesOf(action: string): readonly ActionFamily[] {
  return index.get(action) ?? []
}

/** The role an action plays in a family. */
export function roleIn(family: ActionFamily, action: string): Role | null {
  for (const [role, a] of Object.entries(family.members)) if (a === action) return role as Role
  return null
}
