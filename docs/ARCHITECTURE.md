# ED Sidebinder — architecture

A desktop (Wails v2) and web app for viewing and editing Elite Dangerous control bindings against a
rotatable 3D model of the user's HOTAS. First supported hardware only:

| Role | Hardware | ED device id |
|---|---|---|
| Stick (right hand) | VKB Gladiator EVO / NXT EVO, right | `231D0200` |
| Throttle (left hand) | WinWing Orion Throttle Base II + F15EX handles L+R | `4098BD64` |
| Stick, left hand | VKB Gladiator NXT EVO, left | `231D0201` |
| Stick with SEM module | VKB Gladiator NXT EVO SEM, right (numbering unconfirmed) | `231D0204` |
| Omni Throttle | VKB Gladiator NXT EVO OT, left / right (numbering unconfirmed) | `231D3201` / `231D3200` |
| STECS throttle | VKB STECS, Modern grip: Mini / Mini Plus / Standard / Max (numbering unconfirmed) | `231D012B` / `012C` / `012D` / `012E` |
| STECS throttle | VKB STECS, Space grip, left: Mini / Mini Plus / Standard / Max; right: Mini / Mini Plus / Standard (numbering unconfirmed) | `231D0136` to `0139`; `231D013A` to `013C` |

## Safety rules for development

- **Never write, move or delete anything under your real game folder**
  (`%LOCALAPPDATA%\Frontier Developments\Elite Dangerous`) or the Steam install while developing.
  Tests use `testdata/Bindings` (a real-world bindings file) or temp folders copied from it, and
  `scripts/dev-sandbox.ps1` runs the app against a copy.
- Go code that resolves the game folder must honour the `EDHOTAS_BINDINGS_DIR` and
  `EDHOTAS_BACKUP_DIR` environment variables first, so tests and dev runs never touch real files.
- Do not modify files in `testdata/` in place; copy to a temp dir first.
- The contract files (`**/types.ts`, this document) are shared by every part of the app: change
  them deliberately, and update this document with them.

## Layout

```
main.go, app.go, internal/…      Go: file I/O, backups, game detection (thin; no bindings logic)
frontend/src/lib/core/           TS bindings engine: parse, edit, serialise, conflicts, diff
frontend/src/lib/catalog/        Everything ED can bind: labels, menu groups, contexts
frontend/src/lib/devices/        Pure-data hardware definitions (controls -> ED keys); rigs.ts groups them into what is shown together
frontend/src/lib/input/          Live input: capture backends for the controllers, kbm.ts for the keyboard and mouse, one pipeline after them
frontend/src/lib/three/          three.js device models + the rotatable labelled viewer; ship.ts flies the ship: the Mandalay (ship-parts/hull.ts) or the Sidewinder (ship-parts/sidewinder.ts), built from ship-parts/common.ts and driven the same way through ShipParts (span sizes the ship and its effects); app.shipKind (Settings, saved; `ship=` for a session)
frontend/src/lib/ship/           What live input asks of the ship: bindings + poses -> commands -> ship state
frontend/src/lib/devctl/         Device lights and vibration: the reports (pure), settings, desktop and WebHID transports
internal/devctl/                 Go gate: only the known-safe light and vibration reports reach the two devices
internal/steampad/               Go: reads the Steam Controller (2026) directly, read-only (outside Steam it is no gamepad to Windows)
frontend/src/lib/backend/        Storage abstraction: desktop (Wails) / folder (FS Access) / file
frontend/src/lib/ui/, App.svelte App shell, inspector, action picker, apply + backup flows
frontend/dev/                    Stand-alone harness pages for developing one piece in isolation
testdata/Bindings/               Fixture: a real-world Custom.4.2.binds etc. (read-only)
reference/                       Optional, not in git: third-party reference files some tests compare against
```

All bindings logic lives in TypeScript so the desktop and web builds behave identically. Go only
moves bytes safely.

## Contracts (read these first)

- `frontend/src/lib/core/types.ts` — `BindingsDoc`, `ActionState`, `KeyRef`, `Usage`, `Conflict`, `Change`
- `frontend/src/lib/catalog/types.ts` — `ActionMeta`, `GroupDef`, `ContextId`
- `frontend/src/lib/layouts/` — whole arrangements of one rig: the stick and throttle, the
  keyboard and mouse, or the game controller. `types.ts` (`Layout`: its `rig`; per action, its
  bindings on that rig; `covers`: the situations it arranges; `settings`: options it relies on,
  such as the game's menu groups for a console layout), `engine.ts` (`applyLayout(doc, layout,
  scope)` replaces the rig's side of every action live in the scope (`onRig`) and never touches
  other devices or pushes them out of a slot; it sets a layout's options where their situation is
  arranged and the file has them; `layoutFromDoc(doc, meta, rig)` captures a document;
  `inputChanges` is the per-input diff on one rig), `author.ts` (`defineLayout`: hand-written stick
  and throttle layouts in hardware names, checked when built), `data.ts` (the recommended ones, with
  sources), `frontier-kbm.ts` (the game's own keyboard and mouse preset, generated from its
  `KeyboardMouseOnly.binds`; `frontier-kbm.test.ts` checks it against `reference/` when that is
  there), `frontier-pad.ts` (the game's two controller presets, "Control Pad Default" and the
  console layout "Default Context", transcribed from EDRefCard's copy of the game's files with the
  names brought up to date; `frontier-pad.test.ts` checks them against `ControlPad.binds` and
  `ConsoleX360.binds` in `reference/ed-controlschemes` when those are there), `index.ts`
  (`builtinLayouts(rig)`, `originalLayout()` from the bundled sample, `openedLayout(baseDoc, rig)`,
  which also puts back the options the rig's presets change, `frontierKbmLayout()`,
  `frontierPadLayout()`, `frontierPadContextLayout()`). The store offers the layouts of the rig in
  view (`app.layouts`) and previews one without editing (`layoutChoice`, which remembers its rig,
  → `layoutPreview`; `labels` become a diff with `change` marks that the viewer draws) and commits
  it with `useLayout()`. UI: `ui/LayoutsPanel.svelte` (shown
  in the left panel by `startFromLayout()` in `ui/shell-util/interact.ts`, from the file name's
  menu and the overview; it is not a tab), `ui/LayoutBanner.svelte`. Writing to the game stays
  with Apply and its automatic backup.
- **Shell**: the top bar is the file's menu (`ui/FileMenu.svelte`: `FilesDialog`, reload, layouts,
  backups), undo, the situation (`ContextBar`: Everywhere, Ship, SRV and On foot as tabs with All,
  the rest under More, `ui/shell-util/situations.ts`), live input, Settings and Help (icon buttons; the device
  lights and vibration, `ui/dialogs/DeviceLights.svelte`, are a section of Settings) and Apply. The left panel (`SidePanel`: Controls, Actions) folds away (`app.sideOpen`,
  saved); the Actions list follows the situation chosen at the top. The right panel (`Inspector`:
  the selected control, or `Overview`) has the live input monitor (`ui/InputMonitor.svelte`)
  docked at its bottom while live input is on; it folds to its header (`input.monitorOpen`,
  saved), and the action picker covers only the part above it. The numbering check is in Help
  (`ui/NumberingCheck.svelte`).
- `frontend/src/lib/catalog/families.ts` — `FAMILIES`, `familiesOf(action)`: actions that belong
  together on one control (the thrust directions, next / previous pairs, two-axis pairs). Mostly
  read off the game's action names; power distribution and panel focus are listed by hand.
- `frontend/src/lib/app/related.ts` — `relatedOffer(doc, action, key)`: pure "fill in the rest"
  suggestions for the other inputs of the control `key` is on. The store makes the offer after
  every plain `bind()` (`app.relatedOffer`, `fillRelated`, `dismissRelated`); `ui/RelatedOffer.svelte`
  shows it at the top of the left panel. Capture mode is `app.assigning` (`startAssign` /
  `completeAssign`); a physical press completes it in `ui/shell-util/live.ts`.
- `frontend/src/lib/devices/types.ts` — `DeviceDef`, `DeviceControl`, `ControlInput`
- `frontend/src/lib/three/types.ts` — `DeviceModel`, `ControlLabel`
- `frontend/src/lib/backend/types.ts` — `Backend` and its DTOs (Go mirrors these)

## Rigs: the stick and throttle, the keyboard and mouse, or a game controller

A rig (`devices/rigs.ts`) is a set of devices used and shown together. There are four: `hotas`
(`DEVICES`), `kbm` (`KBM_DEVICES`: a UK ISO keyboard and a mouse, with the game's own device
ids `Keyboard` and `Mouse`), `pad` (`PAD_DEVICES`: an Xbox 360 controller, the game's
`GamePad`) and `steam` (`STEAM_DEVICES`: Valve's Steam Controller, which Steam Input presents to
the game as the same `GamePad`, so it has the same keys under its own names and its own model).
The registry shows the game's one GamePad as the pad in view (`setActiveGamepad`, set where the
rig is decided); models are picked and kept by `DeviceDef.model` where two devices share an id;
rig membership is `rigHasDevice`, not `rigOfDevice`, for that reason. Each has its words for sentences (`phrase`, `phraseOr`: "your controller"). More rigs,
and later other games, are meant to be entries there; code asks for the rig in view (`app.rig`,
`app.devices`) rather than naming devices.

- **Which rig is in view** (`app/rig.svelte.ts`, pure rule in `chooseRig`): a stick or throttle
  plugged in shows the HOTAS; else a game controller that is there shows it; else the keyboard and
  mouse. The rig menu (`ui/RigMenu.svelte`) overrides that, remembered per situation
  (`rigSituation`: stick or throttle / game controller only / neither).
- **Which file is open** follows the rig (`app.followRig`, run from `App.svelte`): the game
  controller has a bindings file of its own (`PAD_PRESET`, `XboxController.<major>.<minor>.binds`; the
  Steam Controller `STEAM_PRESET`, `SteamController...`),
  the other rigs share the game's active file. The first time, the controller's file is made from
  the shared one's structure and options with every binding cleared (`clearAllBindings`), then the
  game's console preset as an edit, so Apply creates it (`app.newFile`). The file not in view is
  set aside with its edits and history (`parked`; `parkedDirtyFile` for the close prompt). The app
  never changes `StartPreset`: the player picks the controller's preset in the game.
- **Registry** (`devices/index.ts`): `deviceById`, `resolveInput` and the hardware names cover
  every device. `DEVICES` and `isSupportedDevice` still mean the stick and throttle only: the
  game's button-name files are about those, and must never treat `Keyboard` or `GamePad` as one.
  Layouts say which rig they arrange (`Layout.rig`, `onRig` in `layouts/engine.ts`).
- **Game controller** (`devices/xbox360.ts`, `input/pad.ts`): the game reads any XInput pad as one
  device, `GamePad`, and names the face buttons by position (`GamePad_FaceDown` is A; before game
  version 2.3 they were `Pad_A`…). The app reads it the same way through the page's Gamepad API
  (WebView2 has it too, so one reader serves the desktop app and the website): `PadReader` polls
  while live input is on and sends named keys and axes with XInput's signs (up and right +1,
  triggers 0..1). Browsers show a pad only from its first press, so it is "there" from then
  (`input.padPresent`). The Guide button is a state key: drawn, never offered. `simpad=1|hold`
  plays a scripted pad through the same reader (like `simkbm`). The model (`three/gamepad.ts`,
  `three/gamepad-parts/`) is the black controller: `layout.ts` holds every number and its sources
  (Microsoft's size, public-domain drawings and photos); the shell is a distance field (its
  top-view outline stood up between a top and an underside height, edges rounded, holes cut for
  the controls) meshed by marching cubes in `three/sdf.ts`; `rig.ts` moves the parts. The Steam
  Controller (`three/steam-controller.ts`, `three/steam-parts/`) is built the same way from Valve's
  size and its labelled top and underside drawings (sources in its `layout.ts`); it fills the same
  `PadParts`, so `assemblePad` in `three/gamepad.ts` and the same rig serve both. The model is
  chosen by `DeviceDef.model` (`three/models.ts`), since both pads are the one `GamePad`. Its
  trackpads and Quick Access button are drawn but are not controls: the game never sees them. Its
  four grip buttons are controls whose input carries `bind` (`devices/types.ts`): live input
  reports them by their own key (`SteamGrip_L4`…, buttons 17 to 20 from its readers), while the
  game sees the keyboard key Steam is set to send (Numpad / * - + unless changed; `setGripKey`).
  `gameKey`/`liveKeyOf` in `devices/index.ts` turn one into the other; the store reads and writes
  bindings on the keyboard key, and while the Steam Controller is in view that key resolves to
  the grip. Outside Steam, Windows shows the Steam Controller only as a mouse, a keyboard and a
  vendor-defined collection, so the Gamepad API cannot see it: `internal/steampad` reads that
  collection (Valve's vendor id and the controller's product ids only, read-only, never the
  mouse or keyboard collections; report format from SDL's `SDL_hidapi_steam_triton.c`) while the
  pad reader runs (`StartSteamPad` / `StopSteamPad`), and sends it as a standard-layout pad
  (`steampad:state`), which `input/steampad.ts` adds to the pad reader's list. A pad named
  "Steam Controller …" puts the `steam` rig in view (chooseRig). `go run ./cmd/steamdump`
  prints what the controller reports (read-only). Its motion sensor reports unasked (accel and
  gyro in every state report; nothing is written to turn it on): both readers pass it on as
  `motion`, the pad reader turns it into `InputSnapshot.tilt` (`input/tilt.ts`, a complementary
  filter whose facing eases back to the player), and the pad model turns about its middle to
  match (`DeviceInputState.tilt`, `three/gamepad.ts`). Tilt is for the model only: it is not an
  input, so it never glows, logs or binds. `simpad=steam` rocks it from side to side. "Tilt
  steers" (`ui/TiltBar.svelte`, `app.tiltStick`, saved; off by default) stands the tilt in for
  one of its sticks for the ship preview only (`ship/tilt-steer.ts`, applied in `Viewport` before
  `readShipControls`): the push from where it was levelled, full at 30°, as Steam's gyro set to
  that stick (joystick deflection) gives the game. A twist about the vertical (`InputSnapshot.turn`,
  integrated from the gyro and, unlike the model's facing, not eased back) pushes the other
  stick's X. `tiltsteer=left|right` turns it on for a session.
- **Operating controls on the model** (`input/manual.ts`, `ui/shell-util/manual.ts`): the right
  mouse button on a control in the 3D view operates it (the engine takes a right press on a
  control in the capture phase, before the camera controls, and reports the drag as
  `onActuate`). `ManualDrag` turns the press and drag into held inputs and axis values by what
  the control's inputs are (direction glyphs, push, stages, axes ↔ ↕ ⟲ ⤓): buttons hold, staged
  triggers add a stage per drag step, hats and rockers push while still and take the drag's
  direction, rotary encoders pulse one detent per `DETENT_PX` dragged up (+) or down (−) (the
  shell sends each as a short press, with at most a few waiting, so the knob stops when the pointer
  does), sticks follow and centre, levers follow and stay. On a control with a push and another
  way of working it, a quick click (under `HOLD_MS`, no drag) pushes it once; holding it is only
  for dragging. A switch whose every position is reported (a toggle's ↑ · ↓, a rotary switch's
  ↷ · ↶), unless its notes call it momentary, steps one position per `SWITCH_STEP_PX` dragged and
  stays where it is left; a two-way one clicked without a drag flips to its other position.
  Up/down and across are only the fallback: with the press, `ViewerEngine.screenDirs`
  (viewer/probe.ts) poses the model for each of the control's inputs, synchronously before the
  next frame, and sees which way the point under the pointer goes on screen. `ManualTarget.screen`
  then drives each axis, switch and hat along that, so a part is worked the way the pointer pushes
  it from any camera angle. Inputs left out (motion mostly towards the camera, mouse, keyboard,
  encoders) keep the fallback. `LiveInput.operate` lays that over
  the device's own report (or over a device at rest) and feeds the usual pipeline, so callouts,
  the monitor, follow mode and the ship all respond; `live` is on from the first use.
  Parts that are not controls can work one: `DeviceModel.handles` (the stick's grip works
  `stick-xy`, each throttle handle its lever), picked by `ControlIndex.pickToOperate` for the
  right button only; a control on the handle still answers for itself. `DeviceDef.pairedLevers`
  with `app.leversLocked` (on by default, saved) makes a dragged lever's partner follow.
  `DeviceDef.leverZones` gives the keys a lever sends past the ends of its axis (the Orion 2's
  OFF behind IDLE, its front detent through MAX): dragged `ZONE_PAST` beyond an end, the lever
  holds that key and stays there; a locked partner enters the same zone.
  `simoperate=1` (also `EDHOTAS_DEV_PARAMS`) plays a right-drag on the stick through the same
  path, for checking a packaged build (trace: `operate 231D0200 stick-xy`).
- **Key names** (`input/kbm-keys.ts`): the browser's `KeyboardEvent.code` to ED's names. ED names a
  character key by what it types in the player's layout (`Key_Hash` is the UK `#` key), so those
  go through the browser's layout map when it has one, else UK. Checked against Frontier's key
  list and game-written files (`reference/ed-controlschemes`, EDDiscovery's tables). Esc cannot
  be bound in the game and is the release key here.
- **Capture** (`input/kbm.ts`, `KbmCapture`): the page's own key and pointer events, so the website
  and the desktop app share it. Nothing is read until a capture starts. `full` locks the pointer
  to the 3D view and takes keys, buttons, wheel and movement; `keys` takes the keyboard only (one
  key for "pick a control", or when the browser refuses the lock). Esc, losing the pointer lock,
  window blur and a hidden page all release, and a release lets go of everything. The mouse
  reports as a virtual stick (`Mouse_XAxis` / `Mouse_YAxis`, springing back) and the wheel as
  `Mouse_ZAxis` pulsed per notch. Snapshots carry named inputs in `InputSnapshot.keys` and go
  through the same trackers, poses and press stream as the controllers (`LiveInput.startKbm`,
  `kbm`, `kbmOn`; `live` is true for either source, `hotasLive` for the controllers alone).
- **Viewer**: a `dense` device (the keyboard) gets callouts only for the selected, hovered, live
  and held-down controls; what is bound is shown on the model through `DeviceModel.setTones` (the
  engine's `setLabels`). Flat desk devices get a steeper seated view (`DESK_VIEW` in
  `viewer/engine.ts`). Callouts are single lines (`compactByDefault` in `viewer/layout.ts` and
  `overlay.ts`): the selected, the hovered and every pressed control open in full, room allowing
  (pinned boxes give way by priority, so the selected one keeps its lines longest); a layout
  preview and a saved image show them all in full. "Pressed" is `LiveControl.pressed` (a digital
  input made it live) or `HeldControl.down` (held down on a control that springs back, past the
  bright glow); axes being moved and switches resting in a position stay single lines. Their
  titles are `DeviceControl.short` where a control has one. The toolbar puts what is shown on the
  left (the host's `toolbarStart`, the app's `RigMenu`, then the device focus) and how it is
  looked at on the right (View and Labels menus, `ui/kit/MenuButton`).
- **Ship**: keys and mouse buttons are read like any button; mouse flight follows the file's
  `MouseXMode` / `MouseYMode` options (`MOUSE_MODES` in `ship/controls.ts`).
- **Hand** (`chooseHand` in `rigs.ts`, `rig.resolvedHand`): Settings offers automatic, right or
  left. Left-handed HOTAS is its own devices (`LEFT_DEVICES`): the left-hand VKB stick
  (`vkbGladiatorEvoLeft`, ED id `231D0201`, a separate device in the game; numbering assumed to
  match the right-hand grip) on the left and the same throttle on the right, unmirrored, because
  that is the hardware sold (replica throttles are left-hand only). The stick model mirrors only
  its grip (`LEFT_GRIP_MIRROR` in `three/stick.ts` swaps hat Right/Left back). The keyboard and
  mouse rig mirrors the mouse instead (`DeviceDef.mirror`, `three/mirror.ts`). Automatic picks
  left when only the left-hand stick is plugged in, or the file uses it and not the right-hand one.
- **Which stick and throttle** (`hotasDevices` in `rigs.ts`, `rig.controllers`): `ALTERNATES`
  (`devices/index.ts`) are devices that stand in for one of the usual two: the SEM stick, the
  Omni Throttle for either hand, and the STECS throttles. In each place the one plugged in is shown, else the one the file
  uses, else the usual one. An Omni Throttle is a stick by role and model with
  `DeviceDef.place: 'throttle'`, which is what the viewer orders by. `ONE_OF` groups what a player
  has one of, for "not connected" and the browser's chooser. The built-in layouts name the usual two
  only, so they carry `Layout.leaves`: applying one never touches an alternate's bindings.
  `omni=left|right` shows the rig as if that Omni Throttle were plugged in (`simoperate=omni` works
  it); on a page, `siminput=1&simomni=left|right` simulates one. `scripts/try-omni.ps1` opens the
  built app that way on a sandbox copy. Its model is the stick's (`buildStickModel({ omni: true })`)
  with VKB's adapter between shaft and grip: `three/stick-parts/omni.ts` holds the measured shape,
  and the grip twists about its seat on the elbow, not about the shaft.
- **Picked devices** (`DevicePicks`, `devicesForHand`, `handOfPicks` in `rigs.ts`; `rig.picks`,
  `rig.setDevice`): Settings, Devices names the device in each hand, saved as `leftDevice` and
  `rightDevice`. A pick wins over the evidence for its side, and says which hand has the stick, so the
  automatic side follows it. A pick and a fixed Hand that disagree cannot both stand: the newer wins.
- **STECS** (`devices/vkb-stecs.ts`, `three/stecs.ts`, `three/stecs-parts/`): modular hardware, so one
  builder makes all eleven definitions and one the models, from `STECS_VARIANTS` (grip, size, hand).
  Numbers run base, ATEM, grip, STEM. The grips are lofted from cross-sections read off product photos
  (`Body` in `kit.ts`), with their rubber laid on the same surface (`Body.patch`): grey on the Modern
  Mini and Mini Plus, red on the rest. The base and the Space grip are mirrored for the right hand, the
  ATEM and STEM are not. `sprungAxes` marks the Space grip's gimbal. `device=231D0138` shows the rig as
  if that device were plugged in (any stick or throttle id), `simoperate=stecs` works its lever and
  START, `siminput=1&simstecs=231D0138` simulates one on a page, `frontend/dev/stecs.html?id=231D0138`
  is the model on its own, and `scripts/try-stecs.ps1` opens the built app with one.
- **`DeviceIndex`**: the game's mark for one of several devices with the same id. The app does not model
  it. It is written back unchanged while the key it is on is unchanged, and dropped with it
  (`keyExtraAttrs` in `core/serialize.ts`).
- **Development switches** (honoured on the Vite dev server and on pages served from localhost; the
  hosted site ignores all but `sample` and `liveforce`, see `src/lib/devswitch.ts`): `?rig=kbm|hotas` puts a rig in view for the session, `?hand=left|right|auto` uses that hand for the session (Settings → 3D view → Hand
  is the saved choice); `?simkbm=1`
  plays a scripted keyboard and mouse into the real pipeline, `?simkbm=hold` holds one moment.
  A packaged exe has no address bar, so the same switches are read from the `EDHOTAS_DEV_PARAMS`
  environment variable (`App.DevParams` in `diag.go`, `devParams()` in `input/desktop.ts`).

## Stack and conventions

- Svelte 5 (runes: `$state`, `$derived`, `$props`, `$effect`), TypeScript strict, Vite, vitest.
- three.js `^0.187` (import from `three` and `three/addons/...`). No other 3D libraries.
- No UI component library and no CSS framework; hand-written CSS using the tokens in `src/style.css`.
- Tests sit next to the code as `*.test.ts` and run with `npm test` in `frontend/`.
- Prefer small pure functions. No network access at runtime: the app works fully offline.
- Go: standard library where possible; `go vet ./...` and `go test ./...` must pass.
- Windows is the primary platform. Node 24, Go 1.26 or later, Wails 2.17.

## Facts established about the game and the hardware

- The game's active file is named in `StartPreset.4.start` (four lines, one per device class);
  the fixture's are all `Custom`, so `Custom.4.2.binds` is the file it loads.
- ED shows these devices by raw id because they are not in the game's `DeviceMappings.xml`.
- `DeviceButtonMaps/<deviceId>.buttonMap` in the Bindings folder renames inputs in ED's own menu
  (`<Root><Joy_1>Trigger 1st stage</Joy_1>…</Root>`); confirmed working with raw ids as file names.
- Stick input names (VKB, from EDRefCard): Joy_1 trigger 1st stage, Joy_2 trigger 2nd stage, Joy_3 A2
  (red thumb button), Joy_4 B1 (side button), Joy_5 D1 (pinky), Joy_6-10 A3 hat up/right/down/left/push,
  Joy_11-15 A4 hat up/right/down/left/push, Joy_16-20 C1 hat up/right/down/left/push, Joy_21/22
  rapid-fire lever push/pull, Joy_23/24 base encoder En1 up/down, Joy_25/26 base encoder En2 up/down,
  Joy_27-29 base buttons F1-F3, POV1 = A1 thumb hat, X/Y stick, RZ twist, Z base throttle lever,
  RX/RY A1 as analogue ministick (when in that mode).
- Throttle input numbering comes from the Joystick Diagrams template (github.com/Rexeh/joystick-diagrams)
  and the base manual. Grip numbering assumes factory numbering and is not confirmed on a physical unit.
