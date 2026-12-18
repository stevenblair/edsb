// Start-up and open paths of the app store as the website sees them (no desktop bridge, no
// folder access: the test environment looks like Firefox).
import { describe, expect, it, vi } from 'vitest'
import { app } from './store.svelte'
import type { FolderBackend } from '../backend'
import { DEVICES } from '../devices'
import { steamController2 } from '../devices/steam-controller-2'
import sampleBinds from '../../assets/sample.binds?raw'

describe('website start-up', () => {
  it('goes straight into the bundled sample when there is nothing of the user’s to open', async () => {
    await app.start()
    expect(app.status).toBe('ready')
    expect(app.isSample).toBe(true)
    expect(app.fileName).toBe('Custom.4.2.binds')
    expect(app.errorMessage).toBe('')
    expect(app.backendState?.can.applyInPlace).toBe(false)
  })

  it('keeps the open document when a picked file is not a bindings file', async () => {
    const ok = await app.openLocalFile(new File(['not xml at all'], 'notes.txt'))
    expect(ok).toBe(false)
    expect(app.status).toBe('ready')
    expect(app.isSample).toBe(true)
  })

  it('opens a picked bindings file in place of the sample, and can go back', async () => {
    expect(await app.openLocalFile(new File([sampleBinds], 'Custom.4.2.binds'))).toBe(true)
    expect(app.status).toBe('ready')
    expect(app.isSample).toBe(false)
    expect(await app.openSample()).toBe(true)
    expect(app.isSample).toBe(true)
  })

  // A stand-in for the folder backend: `dir` is the folder the picker "returned" ('' = cancelled),
  // and the folder holds no bindings files.
  function fakeFolder(dir: string): FolderBackend {
    const state = async () => ({ ...(await app.backends!.file.state()), kind: 'folder' as const, bindingsDir: dir })
    return {
      state,
      chooseBindingsDir: state,
      list: async () => ({ dir, files: [], startPreset: [], active: '' }),
    } as unknown as FolderBackend
  }

  it('stays on the open document when the folder picker is cancelled', async () => {
    app.backends = { ...app.backends!, folderSupported: true, folder: fakeFolder('') }
    const before = app.toasts.length
    expect(await app.chooseBindingsDir()).toBe(false)
    expect(app.status).toBe('ready')
    expect(app.isSample).toBe(true)
    expect(app.backendState?.kind).toBe('file')
    expect(app.toasts.length).toBe(before)
  })

  it('stays on the open document, and says why, when the chosen folder has no bindings', async () => {
    app.backends = { ...app.backends!, folderSupported: true, folder: fakeFolder('Empty') }
    expect(await app.chooseBindingsDir()).toBe(false)
    expect(app.status).toBe('ready')
    expect(app.isSample).toBe(true)
    expect(app.backendState?.kind).toBe('file')
    expect(app.toasts.at(-1)?.text).toMatch(/No \.binds files/)
  })
})

describe('filling in the rest of a control', () => {
  const STICK = '231D0200'
  const hat = DEVICES.find((d) => d.id === STICK)!.controls.find((c) => c.name === 'A4 hat')!
  const at = (label: string) => ({ device: STICK, key: hat.inputs.find((i) => i.label === label)!.key })
  const boundTo = (action: string) => {
    const st = app.doc!.actions[action]
    return st?.kind === 'button' ? [st.primary?.key, st.secondary?.key].filter(Boolean) : []
  }

  it('offers the rest of the hat after one direction is assigned, and adds them as one undo step', async () => {
    await app.openSample()
    for (const a of ['UpThrustButton', 'DownThrustButton', 'LeftThrustButton', 'RightThrustButton']) {
      app.unbind(a, 'primary')
      app.unbind(a, 'secondary')
    }
    expect(app.relatedOffer).toBeNull()
    app.startAssign('UpThrustButton')
    expect(app.completeAssign(at('Up'))).toBe(true)
    const offer = app.relatedOffer!
    expect(offer.controlName).toBe('A4 hat')
    expect(offer.items.map((i) => i.action).sort()).toEqual(['DownThrustButton', 'LeftThrustButton', 'RightThrustButton'])

    const before = app.doc
    expect(app.fillRelated(offer.items)).toBe(3)
    expect(app.relatedOffer).toBeNull()
    expect(boundTo('DownThrustButton')).toEqual([at('Down').key])
    expect(boundTo('LeftThrustButton')).toEqual([at('Left').key])
    expect(boundTo('RightThrustButton')).toEqual([at('Right').key])
    expect(app.toasts.at(-1)?.text).toMatch(/3 more bindings on A4 hat/)
    app.undo()
    expect(app.doc).toBe(before)
    expect(boundTo('UpThrustButton')).toEqual([at('Up').key])
    expect(boundTo('DownThrustButton')).toEqual([])
  })

  it('adds only what was ticked', () => {
    // The offer was used up (undoing the fill does not bring it back): assign again for a new one.
    expect(app.relatedOffer).toBeNull()
    app.unbind('UpThrustButton', 'primary')
    app.bind('UpThrustButton', at('Up'))
    const offer = app.relatedOffer!
    expect(offer).not.toBeNull()
    expect(app.fillRelated(offer.items.filter((i) => i.action === 'DownThrustButton'))).toBe(1)
    expect(boundTo('DownThrustButton')).toEqual([at('Down').key])
    expect(boundTo('LeftThrustButton')).toEqual([])
  })

  it('withdraws the offer when it is turned down, when something else is edited or when a new capture starts', () => {
    app.unbind('DownThrustButton', 'primary')
    app.unbind('UpThrustButton', 'primary')
    app.bind('UpThrustButton', at('Up'))
    expect(app.relatedOffer).not.toBeNull()
    app.dismissRelated()
    expect(app.relatedOffer).toBeNull()

    app.unbind('UpThrustButton', 'primary')
    app.bind('UpThrustButton', at('Up'))
    expect(app.relatedOffer).not.toBeNull()
    app.setToggle('LandingGearToggle', false)
    expect(app.relatedOffer).toBeNull()
    expect(app.fillRelated([])).toBe(0)

    app.unbind('UpThrustButton', 'primary')
    app.bind('UpThrustButton', at('Up'))
    expect(app.relatedOffer).not.toBeNull()
    app.startAssign('LandingGearToggle')
    expect(app.relatedOffer).toBeNull()
    app.cancelAssign()
    expect(app.assigning).toBeNull()
  })

  it('makes no offer for a binding with a held modifier', () => {
    app.unbind('UpThrustButton', 'primary')
    app.bind('UpThrustButton', at('Up'), { modifiers: [{ device: STICK, key: 'Joy_1' }] })
    expect(app.relatedOffer).toBeNull()
  })
})

describe('recommended layouts', () => {
  it('previews a layout as a diff without editing, then takes it as one undo step', async () => {
    await app.openSample()
    app.setContext('ship')
    const before = app.doc
    expect(app.layouts.map((l) => l.id)).toEqual(['opened', 'original', 'classic', 'switches', 'combat'])
    expect(app.layoutPreview).toBeNull()

    app.previewLayout('classic', 'ship')
    const p = app.layoutPreview!
    expect(p.layout.name).toBe('Frontier classic')
    expect(app.doc).toBe(before)
    expect(p.doc).not.toBe(before)
    expect(p.inputs.length).toBeGreaterThan(20)
    expect(p.skipped).toEqual([])
    // Taking the ship alone leaves the SRV as it was, and one binding the two share now clashes there.
    expect(p.conflicts.map((c) => c.contexts.join())).toEqual(['srv'])
    expect(p.conflicts[0].actions).toContain('NightVisionToggle')
    // The model's callouts become the diff: power distribution arrives on the A3 hat.
    const a3 = app.labels.find((l) => l.controlId === 'hat-a3')!
    expect(a3.changed).toBe(true)
    expect(a3.lines.filter((l) => l.change === 'added').length).toBe(4)
    // And the A1 ministick loses it: the old lines are still listed, marked as going.
    const a1 = app.labels.find((l) => l.controlId === 'hat-a1')!
    expect(a1.lines.some((l) => l.change === 'removed')).toBe(true)
    // A control the layout leaves as it is carries no mark.
    const xy = app.labels.find((l) => l.controlId === 'stick-xy')!
    expect(xy.changed).toBeUndefined()

    expect(app.useLayout()).toBe(true)
    expect(app.layoutChoice).toBeNull()
    expect(app.doc).toEqual(p.doc)
    expect(app.dirty).toBe(true)
    expect(app.undoLabel).toBe('Layout: Frontier classic (Ship)')
    expect(app.toasts.at(-1)?.text).toMatch(/Nothing is written to the game until you apply it/)
    expect(app.labels.every((l) => !l.changed)).toBe(true)
    app.undo()
    expect(app.doc).toBe(before)
  })

  it('switches the view to the situation being changed, and offers nothing to take when nothing would change', () => {
    app.setContext('ship')
    app.previewLayout('switches', 'srv')
    expect(app.context).toBe('srv')
    expect(app.layoutPreview!.inputs.length).toBeGreaterThan(0)
    app.cancelLayoutPreview()
    expect(app.layoutPreview).toBeNull()

    app.previewLayout('original', 'all')
    expect(app.layoutPreview!.doc).toBe(app.doc)
    expect(app.useLayout()).toBe(false)
    app.cancelLayoutPreview()
    app.setContext('ship')
  })

  it('brings one situation, or everything, back from the file as opened or the original', () => {
    const opened = app.doc
    app.previewLayout('combat', 'all')
    expect(app.layoutPreview!.conflicts).toEqual([])
    expect(app.useLayout()).toBe(true)
    const combat = app.doc
    // Only the SRV back to how the file has it: the ship keeps the new layout.
    app.previewLayout('opened', 'srv')
    expect(app.useLayout()).toBe(true)
    expect(app.doc!.actions.SteeringAxis).toEqual(opened!.actions.SteeringAxis)
    expect(app.doc!.actions.SelectTarget).toEqual(combat!.actions.SelectTarget)
    // Everything back with the original layout: no changes left against the file.
    app.previewLayout('original', 'all')
    expect(app.useLayout()).toBe(true)
    expect(app.changes).toEqual([])
  })

  it('goes back to the tab it was opened from once a layout is taken, not when one is only previewed', () => {
    app.sideTab = 'actions'
    app.openLayouts()
    expect(app.sideTab).toBe('layouts')
    app.previewLayout('combat', 'all')
    expect(app.sideTab).toBe('layouts') // the list of what would change is still there
    expect(app.useLayout()).toBe(true)
    expect(app.sideTab).toBe('actions')
    // Back, without taking one.
    app.sideTab = 'controls'
    app.openLayouts()
    app.closeLayouts()
    expect(app.sideTab).toBe('controls')
    app.undo()
  })
})

describe('the game controller has a bindings file of its own', () => {
  it('starts it clean from the game console preset, and keeps each file and its edits apart', async () => {
    await app.openSample()
    const custom = app.doc!
    expect(app.fileName).toBe('Custom.4.2.binds')
    expect(app.fileKind).toBe('main')

    await app.followRig('pad')
    expect(app.fileName).toBe('XboxController.4.2.binds')
    expect(app.fileKind).toBe('pad')
    expect(app.newFile).toBe(true)
    const doc = app.doc!
    expect(doc.presetName).toBe('XboxController')
    // Every binding is on the controller, the flight axes included: nothing to share with.
    const devices = new Set<string>()
    for (const name of doc.order) {
      const st = doc.actions[name]
      if (st.kind === 'axis' && st.binding) devices.add(st.binding.device)
      if (st.kind === 'button') for (const b of [st.primary, st.secondary]) if (b) devices.add(b.device)
    }
    expect([...devices]).toEqual(['GamePad'])
    for (const axis of ['RollAxisRaw', 'PitchAxisRaw', 'YawAxisRaw', 'VerticalThrustRaw']) {
      const st = doc.actions[axis]
      expect(st.kind === 'axis' && st.binding?.device, axis).toBe('GamePad')
    }
    expect(app.dirty).toBe(true)

    // Back to the stick and throttle: their file as it was; the controller's waits with its edits.
    await app.followRig('hotas')
    expect(app.fileName).toBe('Custom.4.2.binds')
    expect(app.doc).toBe(custom)
    expect(app.parkedDirtyFile).toBe('XboxController.4.2.binds')
    await app.followRig('kbm')
    expect(app.fileName).toBe('Custom.4.2.binds')
    await app.followRig('pad')
    expect(app.doc).toBe(doc)
  })
})

describe('the Steam Controller has a bindings file of its own too', () => {
  it('starts it clean, apart from the Xbox pad and from the stick and throttle', async () => {
    await app.openSample()
    await app.followRig('steam')
    expect(app.fileName).toBe('SteamController.4.2.binds')
    expect(app.fileKind).toBe('steam')
    expect(app.doc!.presetName).toBe('SteamController')
    const steam = app.doc
    await app.followRig('pad')
    expect(app.fileName).toBe('XboxController.4.2.binds')
    const xbox = app.doc
    await app.followRig('hotas')
    expect(app.fileName).toBe('Custom.4.2.binds')
    expect(app.parkedDirtyFile).toContain('SteamController.4.2.binds')
    expect(app.parkedDirtyFile).toContain('XboxController.4.2.binds')
    await app.followRig('steam')
    expect(app.doc).toBe(steam)
    await app.followRig('pad')
    expect(app.doc).toBe(xbox)
  })

  it('puts actions on a grip button as the keyboard key Steam sends, and moves them when that key changes', async () => {
    await app.openSample()
    app.rig.show('steam')
    await app.followRig('steam')
    expect(app.rig.id).toBe('steam')
    const grip = steamController2.controls.find((c) => c.id === 'l4')!
    try {
      // As the inspector and live input name it: the grip itself.
      expect(app.bind('BoostButton', { device: 'GamePad', key: 'SteamGrip_L4' })).toBe(true)
      expect(app.doc!.actions.BoostButton).toMatchObject({ primary: { device: 'Keyboard', key: 'Key_Numpad_Divide' } })
      expect(app.bindingsOfInput('GamePad', grip.inputs[0]).map((b) => b.usage.action)).toEqual(['BoostButton'])
      // Another key: the action goes with the grip, as one change that can be undone.
      expect(app.setGripKey('l4', 'Key_F9')).toBe(true)
      expect(app.doc!.actions.BoostButton).toMatchObject({ primary: { device: 'Keyboard', key: 'Key_F9' } })
      expect(app.bindingsOfInput('GamePad', grip.inputs[0]).map((b) => b.usage.action)).toEqual(['BoostButton'])
      app.clearControl('GamePad', grip)
      expect(app.bindingsOfInput('GamePad', grip.inputs[0])).toEqual([])
    } finally {
      app.setGripKey('l4', 'Key_Numpad_Divide')
      app.rig.show('hotas')
      expect(app.rig.id).toBe('hotas')
    }
  })
})

describe('phone layout preferences', () => {
  it('keeps Labels and the ship apart for phones, starting as "Selected only" and off', () => {
    // The test environment has no storage: a stand-in for the browser's.
    const kept = new Map<string, string>()
    vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) })
    app.loadViewPrefs(false)
    app.labelMode = 'all'
    app.showShip = true
    app.savePrefs()

    app.loadViewPrefs(true)
    expect(app.labelMode).toBe('selected')
    expect(app.showShip).toBe(false)
    app.labelMode = 'none'
    app.savePrefs()

    // The desktop's own choices are untouched by the phone's.
    app.loadViewPrefs(false)
    expect(app.labelMode).toBe('all')
    expect(app.showShip).toBe(true)
    app.loadViewPrefs(true)
    expect(app.labelMode).toBe('none')
    app.loadViewPrefs(false)
    vi.unstubAllGlobals()
  })
})

describe('a toast’s Undo', () => {
  it('undoes its own edit, and nothing once another edit has been made', async () => {
    await app.openSample()
    app.setContext('ship')
    app.previewLayout('classic', 'ship')
    expect(app.useLayout()).toBe(true)
    const undo = app.toasts.at(-1)!.action!
    const afterLayout = app.doc
    // Another edit within the toast's few seconds…
    const throttle = app.doc!.actions['ThrottleAxis'] as { inverted: boolean }
    expect(app.setInverted('ThrottleAxis', !throttle.inverted)).toBe(true)
    const afterInvert = app.doc
    expect(afterInvert).not.toBe(afterLayout)
    undo.run()
    // …is not what the layout's Undo takes back.
    expect(app.doc).toBe(afterInvert)
    expect(app.toasts.at(-1)?.text).toMatch(/Something else has changed since/)
    app.undo()
    expect(app.doc).toBe(afterLayout)
    undo.run()
    expect(app.doc).not.toBe(afterLayout)
    expect(app.dirty).toBe(false)
  })
})

describe('situations from links and stored settings', () => {
  it('only takes a situation the app knows', async () => {
    const { isViewContext } = await import('./store.svelte')
    expect(isViewContext('srv')).toBe(true)
    expect(isViewContext('all')).toBe(true)
    expect(isViewContext('nonsense')).toBe(false)
    expect(isViewContext(undefined)).toBe(false)
    app.setContext('ship')
    app.setContext('nonsense' as never)
    expect(app.context).toBe('ship')
  })
})

describe('applying', () => {
  it('stops when the file changed on disk after the review', async () => {
    await app.openSample()
    let disk = sampleBinds
    const writes: string[] = []
    const backend = {
      ...app.backends!.file,
      state: async () => ({ ...(await app.backends!.file.state()), kind: 'folder' as const }),
      read: async () => disk,
      write: async (_: string, xml: string) => void writes.push(xml),
      list: async () => ({ dir: 'Bindings', files: [], startPreset: [], active: '' }),
    }
    app.backends = { ...app.backends!, current: backend as never }
    expect(app.setInverted('ThrottleAxis', true)).toBe(true)
    const check = await app.checkApply()
    expect(check.changedOnDisk).toBe(false)
    // The game saves the file while the review is open.
    disk = sampleBinds.replace('Custom', 'Custom ')
    expect(await app.apply()).toBe(false)
    expect(writes).toEqual([])
    expect(app.toasts.at(-1)?.text).toMatch(/changed on disk after the review/)
    // Reviewed again (and so seen), it goes through.
    await app.checkApply()
    expect(await app.apply()).toBe(true)
    expect(writes.length).toBe(1)
    app.backends = { ...app.backends!, current: app.backends!.file }
  })
})
