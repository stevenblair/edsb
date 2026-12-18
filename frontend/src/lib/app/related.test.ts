import { describe, expect, it } from 'vitest'
import { isKnownAction } from '../catalog'
import { FAMILIES, familiesOf } from '../catalog/families'
import { parseBinds } from '../core'
import { DEVICES } from '../devices'
import sampleBinds from '../../assets/sample.binds?raw'
import { relatedOffer } from './related'

const STICK = '231D0200'
const THROTTLE = '4098BD64'
const empty = parseBinds('<?xml version="1.0" encoding="UTF-8" ?>\n<Root PresetName="Custom" MajorVersion="4" MinorVersion="2">\n</Root>\n')

/** The ED key of a control's input, by control name and input label. */
function key(device: string, controlName: string, label: string) {
  const d = DEVICES.find((x) => x.id === device)!
  const c = d.controls.find((x) => x.name === controlName)
  if (!c) throw new Error(`no control "${controlName}" on ${d.short}: ${d.controls.map((x) => x.name).join(', ')}`)
  const i = c.inputs.find((x) => x.label === label)
  if (!i) throw new Error(`no input "${label}" on ${controlName}: ${c.inputs.map((x) => x.label).join(', ')}`)
  return { device, key: i.key }
}
const hat = DEVICES.find((d) => d.id === STICK)!.controls.find((c) => c.kind === 'hat')!
const hatKey = (label: string) => key(STICK, hat.name, label)
const summary = (o: ReturnType<typeof relatedOffer>) => o?.items.map((i) => `${i.inputLabel}=${i.action}`).sort()

describe('action families', () => {
  it('only name actions the game has', () => {
    for (const f of FAMILIES) for (const a of Object.values(f.members)) expect(isKnownAction(a), `${f.id}: ${a}`).toBe(true)
  })

  it('finds the families the names show', () => {
    const thrust = familiesOf('UpThrustButton')[0]
    expect(thrust.members).toMatchObject({ up: 'UpThrustButton', down: 'DownThrustButton', left: 'LeftThrustButton', right: 'RightThrustButton', fwd: 'ForwardThrustButton', aft: 'BackwardThrustButton' })
    expect(familiesOf('CycleNextTarget')[0].members).toEqual({ next: 'CycleNextTarget', prev: 'CyclePreviousTarget' })
    expect(familiesOf('CycleFireGroupNext')[0].members).toEqual({ next: 'CycleFireGroupNext', prev: 'CycleFireGroupPrevious' })
    expect(familiesOf('RadarIncreaseRange')[0].members).toEqual({ plus: 'RadarIncreaseRange', minus: 'RadarDecreaseRange' })
    expect(familiesOf('CamZoomIn')[0].members).toEqual({ in: 'CamZoomIn', out: 'CamZoomOut' })
  })

  it('joins pitch and yaw buttons into one four-way family, and menu navigation gets its select', () => {
    expect(familiesOf('PitchUpButton')[0].members).toEqual({ up: 'PitchUpButton', down: 'PitchDownButton', left: 'YawLeftButton', right: 'YawRightButton' })
    expect(familiesOf('HeadLookYawLeft')[0].members).toEqual({ up: 'HeadLookPitchUp', down: 'HeadLookPitchDown', left: 'HeadLookYawLeft', right: 'HeadLookYawRight' })
    expect(familiesOf('ExplorationFSSCameraYawIncreaseButton')[0].members).toMatchObject({ up: 'ExplorationFSSCameraPitchIncreaseButton', left: 'ExplorationFSSCameraYawDecreaseButton' })
    expect(familiesOf('UI_Up')[0].members).toMatchObject({ up: 'UI_Up', down: 'UI_Down', left: 'UI_Left', right: 'UI_Right', push: 'UI_Select' })
  })

  it('has the hand-made families the names do not show', () => {
    expect(familiesOf('IncreaseEnginesPower')[0].members).toEqual({ up: 'IncreaseEnginesPower', right: 'IncreaseWeaponsPower', left: 'IncreaseSystemsPower', down: 'ResetPowerDistribution' })
    expect(familiesOf('FocusLeftPanel')[0].members).toMatchObject({ up: 'FocusCommsPanel', down: 'FocusRadarPanel', left: 'FocusLeftPanel', right: 'FocusRightPanel' })
    expect(familiesOf('RollAxisRaw')[0].members).toEqual({ x: 'RollAxisRaw', y: 'PitchAxisRaw' })
  })

  it('leaves loners alone', () => {
    expect(familiesOf('LandingGearToggle')).toEqual([])
    expect(familiesOf('TargetNextRouteSystem')).toEqual([])
    expect(familiesOf('ToggleButtonUpInput')).toEqual([])
  })
})

describe('filling in the rest of a control', () => {
  it('offers the other thrust directions for the other directions of a hat', () => {
    const o = relatedOffer(empty, 'UpThrustButton', hatKey('Up'))!
    expect(o.controlName).toBe(hat.name)
    expect(o.from).toMatchObject({ action: 'UpThrustButton', inputLabel: 'Up' })
    expect(summary(o)).toEqual(['Down=DownThrustButton', 'Left=LeftThrustButton', 'Right=RightThrustButton'])
    expect(o.items.every((i) => i.clashes.length === 0)).toBe(true)
  })

  it('keeps the turn when the hat is used turned', () => {
    // Up thrust on the hat's Right: everything else is a quarter turn round as well.
    expect(summary(relatedOffer(empty, 'UpThrustButton', hatKey('Right')))).toEqual(['Down=RightThrustButton', 'Left=DownThrustButton', 'Up=LeftThrustButton'])
  })

  it('puts power distribution on a hat the way the game lays it out', () => {
    expect(summary(relatedOffer(empty, 'IncreaseEnginesPower', hatKey('Up')))).toEqual(['Down=ResetPowerDistribution', 'Left=IncreaseSystemsPower', 'Right=IncreaseWeaponsPower'])
  })

  it('offers the select for the push of a hat used for menu navigation', () => {
    expect(summary(relatedOffer(empty, 'UI_Up', hatKey('Up')))).toEqual(['Down=UI_Down', 'Left=UI_Left', 'Push=UI_Select', 'Right=UI_Right'])
  })

  it('offers the partner of a pair for the opposite input, whichever way round it was put', () => {
    expect(summary(relatedOffer(empty, 'CycleNextTarget', hatKey('Up')))).toEqual(['Down=CyclePreviousTarget'])
    expect(summary(relatedOffer(empty, 'CycleNextTarget', hatKey('Left')))).toEqual(['Right=CyclePreviousTarget'])
    // On an encoder: turn one way for next, the other for previous.
    const enc = DEVICES.find((d) => d.id === THROTTLE)!.controls.find((c) => c.kind === 'encoder' && c.inputs.some((i) => i.label === 'Turn +'))!
    expect(summary(relatedOffer(empty, 'CycleFireGroupNext', key(THROTTLE, enc.name, 'Turn +')))).toEqual(['Turn −=CycleFireGroupPrevious'])
  })

  it('offers only the opposite for a four-way family on a two-way switch', () => {
    const sw = DEVICES.find((d) => d.id === THROTTLE)!.controls.find((c) => c.kind === 'switch' && c.inputs.some((i) => i.label === 'Fwd'))!
    expect(summary(relatedOffer(empty, 'UpThrustButton', key(THROTTLE, sw.name, 'Fwd')))).toEqual(['Aft=DownThrustButton'])
  })

  it('offers pitch for the other axis of a stick that got roll', () => {
    const xy = DEVICES.find((d) => d.id === STICK)!.controls.find((c) => c.inputs.some((i) => i.label.startsWith('X')) && c.inputs.some((i) => i.label.startsWith('Y')) && c.inputs.length === 2)!
    const x = xy.inputs.find((i) => i.label.startsWith('X'))!
    const y = xy.inputs.find((i) => i.label.startsWith('Y'))!
    const o = relatedOffer(empty, 'RollAxisRaw', { device: STICK, key: x.key })!
    expect(o.items.map((i) => [i.action, i.key.key])).toEqual([['PitchAxisRaw', y.key]])
    // And lateral thrust on a ministick's X offers vertical thrust for its Y, not a button direction.
    const mini = DEVICES.find((d) => d.id === THROTTLE)!.controls.find((c) => c.kind === 'ministick')!
    const mo = relatedOffer(empty, 'LateralThrustRaw', { device: THROTTLE, key: mini.inputs.find((i) => i.label === 'X')!.key })!
    expect(mo.items.map((i) => [i.action, i.inputLabel])).toEqual([['VerticalThrustRaw', 'Y']])
  })

  it('stays within one set of directions on a control that has two', () => {
    const mini = DEVICES.find((d) => d.id === THROTTLE)!.controls.find((c) => c.kind === 'ministick')!
    const o = relatedOffer(empty, 'UpThrustButton', key(THROTTLE, mini.name, 'Up (btn mode)'))!
    expect(o.items.map((i) => i.inputLabel).sort()).toEqual(['Down (btn mode)', 'Left (btn mode)', 'Right (btn mode)'])
  })

  it('leaves out what is already in place and flags what would clash', () => {
    const doc = parseBinds(sampleBinds)
    // The sample has A4 hat: Up next hostile, Down previous hostile. Nothing left to offer.
    const a4 = (label: string) => key(STICK, 'A4 hat', label)
    expect(relatedOffer(doc, 'CycleNextHostileTarget', a4('Up'))).toBeNull()
    // Thrust on that hat: Down is taken by previous hostile, which is live in the same situation.
    const o = relatedOffer(doc, 'UpThrustButton', a4('Up'))!
    const down = o.items.find((i) => i.inputLabel === 'Down')!
    expect(down.action).toBe('DownThrustButton')
    expect(down.clashes.length).toBeGreaterThan(0)
    expect(o.items.find((i) => i.inputLabel === 'Left')!.clashes).toEqual([])
  })

  it('says where an action would be taken from', () => {
    const doc = parseBinds(sampleBinds)
    // The sample has vertical thrust on the throttle's TDC: an axis action has only the one binding.
    const xy = DEVICES.find((d) => d.id === STICK)!.controls.find((c) => c.name === 'Stick X/Y')!
    const o = relatedOffer(doc, 'LateralThrustRaw', { device: STICK, key: xy.inputs[0].key })!
    expect(o.items[0]).toMatchObject({ action: 'VerticalThrustRaw', movesFrom: 'Throttle · TDC Y' })
    // A button action with a free slot is not taken from anywhere.
    expect(relatedOffer(doc, 'UpThrustButton', key(STICK, 'A4 hat', 'Up'))!.items.every((i) => i.movesFrom === undefined)).toBe(true)
  })

  it('has nothing to offer for a loner, a single button, half an axis or an input off the model', () => {
    expect(relatedOffer(empty, 'LandingGearToggle', hatKey('Up'))).toBeNull()
    const btn = DEVICES.find((d) => d.id === STICK)!.controls.find((c) => c.kind === 'button')!
    expect(relatedOffer(empty, 'UpThrustButton', { device: STICK, key: btn.inputs[0].key })).toBeNull()
    expect(relatedOffer(empty, 'UpThrustButton', { device: STICK, key: 'Pos_Joy_XAxis' })).toBeNull()
    expect(relatedOffer(empty, 'UpThrustButton', { device: STICK, key: 'Joy_999' })).toBeNull()
  })
})
