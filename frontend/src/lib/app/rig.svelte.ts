// Which rig is in view: the stick and throttle, the keyboard and mouse, or the game controller
// (devices/rigs.ts). It follows the hardware (a stick or throttle plugged in: those; else a game
// controller: that; else the keyboard and mouse) unless the player has switched, and it is the one
// place the rest of the app asks "which devices are we showing?".
import type { DeviceDef } from '../devices/types'
import { deviceById, setActiveGamepad } from '../devices'
import { steamController2 } from '../devices/steam-controller-2'
import { xbox360 } from '../devices/xbox360'
import { chooseHand, chooseRig, devicesForHand, handOfPicks, hotasDevices, rigById, rigSituation, type DevicePicks, type Hand, type HandChoice, type HandEvidence, type Rig, type RigId, type RigPrefs } from '../devices/rigs'
import { liveInput } from '../input/live.svelte'
import { diag, inDesktopApp } from '../input/desktop'
import { isSteamControllerName } from '../input/steampad'
import { readPrefs, writePrefs } from '../input/prefs'

class RigState {
  /** The player's own switches, one per situation (see chooseRig). Persisted. */
  private prefs = $state<RigPrefs>({})
  /**
   * Whether a controller was plugged in when the app last knew. Used until the capture backend
   * has reported, so the view does not open on one rig and jump to the other.
   */
  private remembered = $state(true)

  constructor() {
    const p = readPrefs()
    if (p.rigConnected) this.prefs.connected = p.rigConnected
    if (p.rigPad) this.prefs.pad = p.rigPad
    if (p.rigDisconnected) this.prefs.disconnected = p.rigDisconnected
    if (p.hand === 'left' || p.hand === 'right' || p.hand === 'auto') this.hand = p.hand
    for (const side of ['left', 'right'] as const) {
      const id = p[`${side}Device`]
      if (typeof id === 'string' && devicesForHand(side).some((d) => d.id === id)) this.picks[side] = id
    }
    // Never seen before. A first visit to the website has not been given any device yet, so it
    // opens on the keyboard and mouse; anywhere else (the desktop app, which is installed by
    // someone with a stick and throttle, or no page at all) it opens on the controllers.
    const website = typeof window !== 'undefined' && !inDesktopApp()
    this.remembered = typeof p.controllerSeen === 'boolean' ? p.controllerSeen : !website
  }

  /** A stick or throttle is plugged in (or simulated). */
  readonly controllerConnected = $derived.by(() => {
    // Until the backend has reported, and while it is starting, go by what was last known.
    if (!this.settled) return this.remembered
    return liveInput.hotasConnected.size > 0 || (liveInput.simulated && liveInput.on)
  })

  /** The capture backend has said which controllers are there (it is not still starting up). */
  private get settled(): boolean {
    return liveInput.ready && !liveInput.busy
  }

  /** A rig put in view for this session only (a development switch: `?rig=kbm`). */
  private forced = $state<RigId | null>(null)

  /** A game controller is there (pressed since the page opened, and still plugged in). */
  readonly padConnected = $derived(liveInput.padPresent)
  /** That controller is a Steam Controller (read by the desktop app itself). */
  readonly padIsSteam = $derived(isSteamControllerName(liveInput.padName))

  readonly id = $derived.by<RigId>(() => {
    const id = this.forced ?? chooseRig(this.controllerConnected, this.prefs, this.padConnected, this.padIsSteam)
    // The game's one GamePad is shown (and named) as the pad in view. Done here, where the rig is
    // decided, so that nothing reads the rig before the device names follow it.
    setActiveGamepad(id === 'steam' ? steamController2 : xbox360)
    return id
  })
  readonly rig = $derived<Rig>(rigById(this.id))
  /** The keyboard and mouse are in view. */
  readonly isKbm = $derived(this.id === 'kbm')
  /** A game controller (the Xbox pad or the Steam Controller): read through the Gamepad API. */
  readonly isPad = $derived(this.rig.input === 'gamepad')

  // --- the player's hand -------------------------------------------------------------------
  /** Settings: right, left, or automatic (by which stick is there). Persisted. */
  hand = $state<HandChoice>('auto')
  /** Devices the open bindings file uses (set by the shell when the file changes). */
  private inFile = $state.raw<ReadonlySet<string>>(new Set())
  /** A device taken to be the one plugged in, for this session only (a development switch: `omni=left`). */
  private pretend = $state<string | null>(null)
  /** What the player has, as far as can be told: plugged in, and used in the open file. */
  private readonly evidence = $derived<HandEvidence>({ connected: this.pretend ? new Set([this.pretend]) : liveInput.hotasConnected, inFile: this.inFile })
  /** The device the player says is in each hand, whatever is detected (Settings, Devices). Persisted. */
  picks = $state<DevicePicks>({})
  /** The hand in effect: what the picked devices mean, else the choice, or what the sticks plugged in and the file say. */
  readonly resolvedHand = $derived<Hand>(handOfPicks(this.picks) ?? chooseHand(this.hand, this.evidence))
  /** The rig in view has a left-handed form: its own devices (a left-hand stick) or a mirror image (the mouse). */
  readonly supportsLeft = $derived(!!this.rig.leftDevices || this.rig.devices.some((d) => !!d.mirror))
  /** Lay out (and mirror) for the left hand: only where the rig in view supports it. */
  readonly leftHanded = $derived(this.resolvedHand === 'left' && this.supportsLeft)
  /** The stick and throttle the player has, for the hand in effect (whichever rig is in view). */
  readonly controllers = $derived<DeviceDef[]>(hotasDevices(this.resolvedHand, this.evidence, this.picks))
  /** The devices in view, left to right. */
  readonly devices = $derived<DeviceDef[]>(this.id === 'hotas' ? this.controllers : this.leftHanded && this.rig.leftDevices ? this.rig.leftDevices : this.rig.devices)

  /** The device automatic gives a side, with the other side as it is. */
  detected(side: Hand): DeviceDef {
    const others: DevicePicks = { ...this.picks, [side]: undefined }
    const hand = handOfPicks(others) ?? chooseHand(this.hand, this.evidence)
    return hotasDevices(hand, this.evidence, others)[side === 'left' ? 0 : 1]
  }

  /** Whether a device is plugged in now. */
  plugged(id: string): boolean {
    return this.evidence.connected.has(id)
  }

  /** The player says which device is in a hand; null goes back to automatic. Puts the stick and throttle in view. */
  setDevice(side: Hand, id: string | null): void {
    const other: Hand = side === 'left' ? 'right' : 'left'
    const picks: DevicePicks = { ...this.picks, [side]: id ?? undefined }
    // The one throttle that fits either hand is only in one of them.
    if (id && picks[other] === id) picks[other] = undefined
    this.picks = picks
    // The devices say which hand has the stick: a fixed Hand setting that says otherwise gives way.
    const means = handOfPicks(picks)
    if (means && this.hand !== 'auto' && this.hand !== means) this.hand = 'auto'
    writePrefs({ leftDevice: picks.left ?? '', rightDevice: picks.right ?? '', hand: this.hand })
    if (id) this.choose('hotas')
    diag(`devices: ${side} hand ${id ? (deviceById(id)?.name ?? id) : 'automatic'} -> ${this.controllers.map((d) => d.id).join(',')}`)
  }

  /** Show the rig as if this device were the one plugged in, for this session (development switch). */
  showDevice(id: string): void {
    this.pretend = id
    this.picks = {}
    this.forced = 'hotas'
    diag(`rig: as if ${deviceById(id)?.name ?? id} were plugged in (development switch) -> ${this.devices.map((d) => d.id).join(',')}`)
  }

  /** Use a hand for this session without remembering it (development switch `hand=left`). */
  showHand(hand: HandChoice): void {
    this.hand = hand
    diag(`hand: ${hand} (development switch)`)
  }

  setHand(hand: HandChoice): void {
    if (hand === this.hand) return
    this.hand = hand
    // Picked devices that put the stick in the other hand give way to the newer choice.
    const means = handOfPicks(this.picks)
    if (hand !== 'auto' && means && means !== hand) this.picks = {}
    writePrefs({ hand, leftDevice: this.picks.left ?? '', rightDevice: this.picks.right ?? '' })
    diag(`hand: ${hand} -> ${this.resolvedHand}`)
  }

  /** The devices the open bindings file uses, for the automatic hand. */
  noteFile(devices: ReadonlySet<string>): void {
    const same = devices.size === this.inFile.size && [...devices].every((d) => this.inFile.has(d))
    if (same) return
    this.inFile = devices
    if (this.hand === 'auto') diag(`hand: automatic -> ${this.resolvedHand} (file uses ${[...devices].join(',')})`)
  }

  /** True when `deviceId` is one of the devices in view. */
  has(deviceId: string): boolean {
    return this.devices.some((d) => d.id === deviceId)
  }

  /**
   * The player switches rig. Remembered for the situation they are in (a stick or throttle plugged
   * in, a game controller and no stick or throttle, or neither).
   */
  choose(id: RigId): void {
    this.forced = null
    if (id === this.id) return
    const situation = rigSituation(this.controllerConnected, this.padConnected)
    this.prefs[situation] = id
    writePrefs({ rigConnected: this.prefs.connected, rigPad: this.prefs.pad, rigDisconnected: this.prefs.disconnected })
    diag(`rig: chosen ${id} (${situation === 'connected' ? 'controller connected' : situation === 'pad' ? 'game controller only' : 'nothing connected'})`)
  }

  /** Put a rig in view for this session without remembering it (development switch). */
  show(id: RigId): void {
    this.forced = id
    diag(`rig: shown ${id} (development switch)`)
  }

  /** Called once the capture backend has reported, and whenever its devices change. */
  noteHardware(): void {
    if (!this.settled) return
    const now = this.controllerConnected
    if (now === this.remembered) return
    this.remembered = now
    writePrefs({ controllerSeen: now })
    diag(`rig: controller ${now ? 'connected' : 'not connected'} -> ${this.id}`)
  }
}

export const rig = new RigState()
