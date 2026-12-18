import { describe, expect, it } from 'vitest'
import type { ActionKind } from '../core/types'
import {
  ACTIONS,
  CONTEXTS,
  GROUPS,
  actionMeta,
  actionsByGroup,
  actionsForContext,
  compatibleActions,
  contextsOf,
  isKnownAction,
  searchActions,
} from './index'

// Read fixtures with node:fs without needing @types/node. Read-only.
const fs = (globalThis as unknown as { process: { getBuiltinModule(id: string): unknown } }).process.getBuiltinModule(
  'node:fs',
) as { readFileSync(p: URL, enc: 'utf8'): string }
const repo = new URL('../../../../', import.meta.url)
const read = (rel: string) => fs.readFileSync(new URL(rel, repo), 'utf8')

/** Direct children of <Root> with their kind derived from structure, in file order. */
function rootChildren(xml: string): { name: string; kind: ActionKind }[] {
  const out: { name: string; kind: ActionKind }[] = []
  const re = /<(\/?)([A-Za-z_][\w.-]*)[^>]*?(\/?)>/g
  let depth = 0
  let cur: { name: string; kind: ActionKind } | null = null
  for (const m of xml.replace(/<\?[\s\S]*?\?>|<!--[\s\S]*?-->/g, '').matchAll(re)) {
    const [, close, tag, selfClose] = m
    if (close) {
      depth--
      if (depth === 1 && cur) {
        out.push(cur)
        cur = null
      }
      continue
    }
    if (depth === 1) {
      cur = { name: tag, kind: 'setting' }
      if (selfClose) {
        out.push(cur)
        cur = null
      } else depth++
      continue
    }
    if (depth === 2 && cur) {
      if (tag === 'Binding') cur.kind = 'axis'
      else if ((tag === 'Primary' || tag === 'Secondary') && cur.kind !== 'axis') cur.kind = 'button'
    }
    if (!selfClose) depth++
  }
  return out
}

describe('fixture coverage', () => {
  for (const file of ['testdata/Bindings/Custom.4.2.binds', 'testdata/Bindings/Custom.4.1.binds']) {
    it(`has an explicit entry with matching kind for every element of ${file}`, () => {
      const els = rootChildren(read(file))
      expect(els.length).toBeGreaterThan(400)
      const missing = els.filter((e) => !isKnownAction(e.name)).map((e) => e.name)
      expect(missing).toEqual([])
      const wrongKind = els.filter((e) => actionMeta(e.name).kind !== e.kind).map((e) => `${e.name}: ${e.kind}`)
      expect(wrongKind).toEqual([])
    })
  }

  it('catalogue has nothing beyond what 4.2 defines', () => {
    const names = new Set(rootChildren(read('testdata/Bindings/Custom.4.2.binds')).map((e) => e.name))
    expect(ACTIONS.filter((a) => !names.has(a.name)).map((a) => a.name)).toEqual([])
  })
})

describe('catalogue integrity', () => {
  it('has no duplicate names', () => {
    const seen = new Set<string>()
    const dups = ACTIONS.filter((a) => (seen.has(a.name) ? true : (seen.add(a.name), false)))
    expect(dups.map((a) => a.name)).toEqual([])
  })

  it('every group and context exists', () => {
    const groups = new Set(GROUPS.map((g) => g.id))
    const ctxs = new Set(CONTEXTS.map((c) => c.id))
    for (const a of ACTIONS) {
      expect(groups.has(a.group), `${a.name} group ${a.group}`).toBe(true)
      expect(a.contexts.length, a.name).toBeGreaterThan(0)
      for (const c of a.contexts) expect(ctxs.has(c), `${a.name} ctx ${c}`).toBe(true)
    }
  })

  it('every related name exists, and links are symmetric', () => {
    for (const a of ACTIONS)
      for (const r of a.related ?? []) {
        expect(isKnownAction(r), `${a.name} -> ${r}`).toBe(true)
        expect(actionMeta(r).related ?? [], `${r} -> ${a.name}`).toContain(a.name)
      }
  })

  it('every non-setting axis has related buttons or a description', () => {
    for (const a of ACTIONS.filter((x) => x.kind === 'axis' && x.name !== 'CommanderCreator_Rotation' && !x.name.startsWith('Store')))
      expect((a.related?.length ?? 0) > 0 || !!a.description, a.name).toBe(true)
  })

  it('short labels are 1..18 characters', () => {
    for (const a of ACTIONS) {
      expect(a.short.length, a.name).toBeGreaterThan(0)
      expect(a.short.length, `${a.name} "${a.short}"`).toBeLessThanOrEqual(18)
      expect(a.label.length, a.name).toBeGreaterThan(0)
    }
  })

  it('short labels of bindable actions are unique within each context', () => {
    for (const c of CONTEXTS) {
      const seen = new Map<string, string>()
      for (const a of actionsForContext(c.id).filter((x) => x.kind !== 'setting')) {
        const k = a.short.toLowerCase()
        expect(seen.get(k), `${c.id}: "${a.short}" used by ${seen.get(k)} and ${a.name}`).toBeUndefined()
        seen.set(k, a.name)
      }
    }
  })

  it('orders are unique and menu-ordered (groups contiguous, in group order)', () => {
    const orders = ACTIONS.map((a) => a.order)
    expect(new Set(orders).size).toBe(orders.length)
    for (let i = 1; i < orders.length; i++) expect(orders[i]).toBeGreaterThan(orders[i - 1])
    const gOrder = new Map(GROUPS.map((g) => [g.id, g.order]))
    for (let i = 1; i < ACTIONS.length; i++)
      expect(gOrder.get(ACTIONS[i].group)!).toBeGreaterThanOrEqual(gOrder.get(ACTIONS[i - 1].group)!)
    const gOrders = GROUPS.map((g) => g.order)
    expect(new Set(gOrders).size).toBe(gOrders.length)
  })

  it('settings with options use string values and labels', () => {
    for (const a of ACTIONS.filter((x) => x.options)) {
      expect(a.kind, a.name).toBe('setting')
      for (const o of a.options!) expect(typeof o.value === 'string' && o.label.length > 0, a.name).toBe(true)
    }
  })

  it('setting values found in the fixture are among the known options', () => {
    const files = ['testdata/Bindings/Custom.4.2.binds', 'testdata/Bindings/Custom.4.1.binds']
    for (const m of files.map(read).join('\n').matchAll(/^\t<(\w+) Value="([^"]*)"\s*\/>/gm)) {
      const meta = actionMeta(m[1])
      if (meta.options) expect(meta.options.map((o) => o.value), m[1]).toContain(m[2])
    }
  })
})

describe('spot checks', () => {
  it('PrimaryFire', () => {
    const a = actionMeta('PrimaryFire')
    expect(a.label).toBe('Primary Fire')
    expect(a.tone).toBe('combat')
    expect(a.contexts).toEqual(['ship'])
    expect(a.kind).toBe('button')
  })
  it('IncreaseEnginesPower short is a pips label', () => {
    expect(actionMeta('IncreaseEnginesPower').short).toMatch(/pip/i)
    expect(actionMeta('IncreaseEnginesPower').short).toMatch(/ENG/)
  })
  it('contexts from suffixes/prefixes', () => {
    expect(contextsOf('BuggyPrimaryFireButton')).toContain('srv')
    expect(contextsOf('HumanoidPrimaryFireButton')).toContain('onfoot')
    expect(contextsOf('ExplorationFSSEnter')).toEqual(['ship'])
    expect(contextsOf('ExplorationFSSQuit')).toEqual(['fss'])
    expect(contextsOf('UI_Select')).toEqual(['ui'])
    expect(contextsOf('YawLeftButton_Landing')).toEqual(['landing'])
    expect(contextsOf('CamPitchUp')).toEqual(['galmap'])
    expect(contextsOf('MoveFreeCamForward')).toEqual(['camera'])
    expect(contextsOf('SAAThirdPersonYawLeftButton')).toEqual(['dss'])
    expect(contextsOf('CommanderCreator_Undo')).toEqual(['holome'])
    expect(contextsOf('PlaceSettlement')).toEqual(['colonisation'])
  })
  it('axis <-> button links', () => {
    expect(actionMeta('YawAxisRaw').related).toEqual(expect.arrayContaining(['YawLeftButton', 'YawRightButton']))
    expect(actionMeta('YawLeftButton').related).toContain('YawAxisRaw')
    expect(actionMeta('ThrottleAxis').related).toEqual(expect.arrayContaining(['ForwardKey', 'BackwardKey', 'SetSpeedZero', 'SetSpeed100']))
    expect(actionMeta('SetSpeed50').related).toContain('ThrottleAxis')
    expect(actionMeta('LateralThrustRaw').related).toEqual(expect.arrayContaining(['LeftThrustButton', 'RightThrustButton']))
    expect(actionMeta('RightThrustButton_Landing').related).toContain('LateralThrust_Landing')
    expect(actionMeta('SteerLeftButton').related).toContain('SteeringAxis')
    expect(actionMeta('HumanoidStrafeLeftButton').related).toContain('HumanoidStrafeAxis')
  })
  it('HyperSuperCombination has a description', () => {
    expect(actionMeta('HyperSuperCombination').description).toMatch(/supercruise/i)
  })
})

describe('fallback synthesis', () => {
  it('synthesises an srv entry for an unknown _Buggy name', () => {
    const a = actionMeta('SomethingNew_Buggy')
    expect(isKnownAction('SomethingNew_Buggy')).toBe(false)
    expect(a.name).toBe('SomethingNew_Buggy')
    expect(a.label).toBe('Something New')
    expect(a.contexts).toEqual(['srv'])
    expect(a.kind).toBe('button')
    expect(GROUPS.some((g) => g.id === a.group)).toBe(true)
    expect(a.short.length).toBeLessThanOrEqual(18)
  })
  it('guesses kind and context from the name', () => {
    expect(actionMeta('HumanoidLeanAxis').contexts).toEqual(['onfoot'])
    expect(actionMeta('HumanoidLeanAxis').kind).toBe('axis')
    expect(actionMeta('HumanoidLeanAxis').label).toBe('Lean Axis')
    expect(actionMeta('NewThingSensitivity').kind).toBe('setting')
    expect(actionMeta('NewThing', 'axis').kind).toBe('axis')
    expect(actionMeta('ExplorationFSSWhatever').contexts).toEqual(['fss'])
    expect(actionMeta('AVeryLongUnknownActionNameIndeed').short.length).toBeLessThanOrEqual(18)
  })
})

describe('helpers', () => {
  it("search('pips') finds the four ship power distribution actions", () => {
    const names = searchActions('pips', { contexts: ['ship'] }).map((a) => a.name)
    expect(names.sort()).toEqual(['IncreaseEnginesPower', 'IncreaseSystemsPower', 'IncreaseWeaponsPower', 'ResetPowerDistribution'])
    expect(searchActions('pips').map((a) => a.name)).toEqual(expect.arrayContaining(names))
  })
  it("search('scb') finds the shield cell", () => {
    expect(searchActions('scb')[0].name).toBe('UseShieldCell')
  })
  it('search ranks label-prefix first and is case-insensitive', () => {
    expect(searchActions('PRIMARY fire')[0].label).toBe('Primary Fire')
    expect(searchActions('landing gear')[0].name).toBe('LandingGearToggle')
    expect(searchActions('honk')[0].name).toBe('ExplorationFSSDiscoveryScan')
    expect(searchActions('fsd').map((a) => a.name)).toContain('HyperSuperCombination')
    expect(searchActions('galmap').map((a) => a.name)).toContain('GalaxyMapOpen')
    expect(searchActions('YawAxisRaw')[0].name).toBe('YawAxisRaw')
    expect(searchActions('zzqqxx')).toEqual([])
  })
  it('search filters by kind and context', () => {
    const r = searchActions('yaw', { kind: 'axis', contexts: ['srv'] })
    expect(r.length).toBeGreaterThan(0)
    for (const a of r) {
      expect(a.kind).toBe('axis')
      expect(a.contexts).toContain('srv')
    }
  })
  it('compatibleActions', () => {
    const d = compatibleActions('digital')
    const an = compatibleActions('analog')
    expect(d.every((a) => a.kind === 'button')).toBe(true)
    expect(an.some((a) => a.kind === 'axis')).toBe(true)
    expect(an.some((a) => a.kind === 'button')).toBe(true)
    expect(an.some((a) => a.kind === 'setting')).toBe(false)
  })
  it('actionsByGroup covers every action once, in menu order', () => {
    const groups = actionsByGroup()
    expect(groups.flatMap((g) => g.actions)).toEqual([...ACTIONS])
    expect(groups.every((g) => g.actions.length > 0)).toBe(true)
  })
})
