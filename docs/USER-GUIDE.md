# ED Sidebinder: user guide

Everything the app does, in more detail than the README. For building and contributing, see
[CONTRIBUTING.md](../CONTRIBUTING.md).

## What it does

- Reads the bindings file the game will load (`Custom.<version>.binds`) and shows each control's
  function as a callout on the 3D model. Rotate, zoom, click a control or its label.
- Situations: the same button can do different things when flying, driving the SRV, in menus, in
  the FSS and so on. Switch situation to see and edit each set: Everywhere, Ship, SRV and On foot
  are tabs at the top (with All), the others are under **More**.
- Assign from either side: pick a control and choose an action, or pick an action from Elite's
  own menu layout and click the control for it. The choices are exactly the actions the game offers.
- Assign by pressing: in **Actions** (left panel; it lists the actions of the situation chosen at
  the top, and its search looks through all of them) choose Assign on any action and the next
  button, hat direction, switch or axis you operate on the stick or throttle is bound to it.
  Filters narrow the list (on the HOTAS, not on it yet, unbound, axes, changed, conflicts).
- Fill in the rest: after one direction of a hat gets, say, thrust up, the app offers the other
  thrust directions for the hat's other directions; likewise next / previous on a rocker or dial,
  and the second axis of a stick. Tick what you want and add them in one step.
- Layouts: **Start from a layout** (the file name's menu at the top, or the right panel with
  nothing selected) offers, in the left panel, whole arrangements of the devices in view to
  start from. For the stick and throttle: the original one this app was built around, your file
  as it was opened, and a few recommended ones with their sources. For the keyboard and mouse:
  your file as it was opened and the game's own keyboard and mouse preset. For the game
  controller: your file as it was opened and the game's two controller presets, **Control pad
  default** (its PC preset, with a keyboard beside it) and **Default context** (its console
  layout: everything on the pad, a face button held down working as a modifier, with the game's
  menu groups option on). A layout changes only the devices it is for. Choosing one previews it as
  a diff, on the 3D model (green arrives, struck through goes) and as a list per control. Take all
  of it or one situation at a time; it lands in the working copy as one undo step, and the game's
  file is only written by Apply, after the automatic backup. Bindings on other devices are never
  touched.
- Axis options (invert, deadzone), hold/toggle, held modifiers, primary and secondary slots.
- Undo/redo, clash detection, and a review of every change before anything is written.
- Apply writes only the bindings you changed; every other line of the file is left byte-for-byte.
- Backups: an automatic backup before each apply, plus manual ones. Each backup is a new dated
  folder, and existing backups are never changed or removed. Restore from the list (the file
  name's menu at the top, or Ctrl+B).
- The top bar keeps to the file (its name is a menu: the bindings files, reload, layouts,
  backups), undo, the situation, live input, Settings and Help (icons) and Apply. The stick and throttle
  lights and vibration are a section of Settings. The left panel folds away to give the 3D view the room; Ctrl+F or the button at the top
  left of the view brings it back.
- Help has **Check your hardware**: which of the model's inputs you have used this session, and
  any input the hardware sent that the model does not have.
- Optional: write button-name files so Elite's own Controls menu shows "Rapid-fire Pull" instead
  of "Joy 22".
- Save the current 3D view with its labels as a PNG reference card.
- Live input: press or move something on the hardware and the matching part moves on the model,
  and a Mandalay (or, in Settings, a Sidewinder) beyond the HOTAS does what your bindings make
  of it (turns, thrusts, throttles up, boosts, fires, drops its gear, hardpoints and cargo scoop). **Live input** at the bottom of
  the right panel says what each input does in the situation shown, with a short history; it
  folds down to one line.

- Device lights and vibration, without the makers' software: the stick's three LEDs (colour,
  on, off, blinking), the throttle's panel backlight and its A/A and A/G button lights, and a
  test buzz of each throttle handle's motor. The devices forget these when unplugged, so the app
  can set them again each time it starts. Nothing is written into the devices, and calibration,
  button modes and firmware are never touched.

- Keyboard and mouse: with no stick or throttle plugged in, the view shows a keyboard and a mouse
  instead (UK keyboard layout), and their bindings are edited the same
  way. Bound keys are lit in the colour of what they do. **Use keyboard & mouse** (the live input
  switch at the top) captures both so that what you press shows on the models and flies the
  Mandalay; **Esc** gives them back (so
  does switching away from the window). Nothing is read from the keyboard or mouse outside a
  capture. The menu at the top left of the 3D view (**HOTAS** / **Keyboard & mouse** /
  **Xbox 360** / **Steam Controller**) changes between the sets of controls at any time, and your
  choice is remembered.
  Left-handed: see below.
- Game controller: a black Xbox 360 controller, which is how the game sees any XInput pad (one
  device, `GamePad`; the face buttons are named by position, A being "Face down"). It shows by
  itself when a controller is there and no stick or throttle is. It is read through the page's
  Gamepad API, in the desktop app as on the website, from its first button press (a page sees a
  controller only from then), whenever live input is on. The controller has a bindings file of
  its own (`XboxController.4.2.binds`), apart from the one the stick and throttle and the keyboard
  and mouse use: a clean set of controls, started the first time from the game's console preset
  (Default context). Apply creates it; you choose it in the game's Controls menu (the app does
  not switch the game's active preset). Each file keeps its own unapplied changes while the other
  is in view.
- Steam Controller: Valve's 2026 controller, black. The game sees it through Steam Input as the
  same XInput pad (`GamePad`), so the app offers the same presets; it has its own model and its
  own bindings file (`SteamController.4.2.binds`). Outside Steam, Windows shows the controller
  only as a mouse and a keyboard, so the desktop app reads it itself (by cable or through its
  wireless receiver, Steam running or not), from its first press while live input is on, and
  then shows it by itself when no stick or throttle is plugged in. Its four grip buttons (L4,
  L5, R4, R5) are controls too: the game cannot see them, so each stands for a keyboard key
  (the numpad's / * − + by default, changeable in the right panel) that you set Steam to send for it, and
  actions put on a grip are bound to that key. Its trackpads and gyro are set up in Steam, not in
  the game's bindings; with live input on, the model tilts as you tilt the controller (its motion
  sensor, read directly; the game never sees this). "Tilt steers" (at the bottom of the 3D view)
  lets the tilt work its left or right stick for the ship beyond it, as Steam's gyro set to
  that stick ("joystick deflection") does for the game, and a twist (turning it flat, like a
  wheel) work the other stick's sideways axis (yaw in its default layout); Level takes how you
  hold it as centre.
- Right-click a control on the 3D model to operate it without the hardware: hold the button down,
  and drag to work a hat, stick, lever or slider (or the stick's grip, or a throttle handle), turn
  a knob, or step a switch through its positions (it stays where you leave it). Drag the part the
  way you would push it: it follows from any angle you view it. A click flips a two-position
  switch such as LDG GEAR. A
  throttle lever dragged on past IDLE goes into OFF (reverse), or past MAX through its front
  detent (turbo). The throttle's two levers move together unless "Throttle levers locked
  together" is turned off in Settings. It lights up, shows in the input monitor and flies the
  ship as the real control would.
- The 3D view: callouts are one line each (what the control does first, and how many more); point
  at one or select it to see all of it. With live input on, every button, hat or key you press
  opens too, for as long as you hold it (moving an axis keeps it to one line). **View** has the
  camera positions, zoom to fit and **Save as image** (a reference card with every callout in
  full); **Labels** chooses which controls get callouts.
- Choosing your devices: **Settings → Devices → In your hands**, or **Choose your devices…** in the
  HOTAS menu above the 3D view. Each hand is on Automatic, which goes by what is plugged in and what
  your bindings use. Pick a stick or a throttle to show it instead, plugged in or not; the choice is
  remembered. A pick for one hand also settles the other: with a throttle in your right hand,
  Automatic shows the left-hand stick. You can have a stick in each hand.
- Left-handed: **Settings → 3D view → Hand** (Automatic, Right, Left). Left shows the left-hand
  VKB stick on the left and the throttle on the right, and the mouse on the left of the keyboard as
  its mirror image. Automatic picks left when only the left-hand stick is plugged in, or when it is
  the stick the bindings file uses. Bindings are never changed by this.
- VKB Omni Throttle (Gladiator NXT EVO OT, left or right hand): shown in the throttle's place, beside
  the stick, when it is plugged in, or when nothing is and your bindings use it. With two throttles
  plugged in, the one your bindings use is shown. The built-in layouts are written for the WinWing
  throttle: they leave the Omni Throttle's bindings alone, and the list says so before you take one.
- VKB STECS (the Modern grip, and the Space grip for the left or right hand, in the Mini, Mini Plus,
  Standard, and Max sizes): shown in the throttle's place in the same way, with the panels your size
  has. The built-in layouts leave its bindings alone too.

Bindings on a device the app has no model of are shown and preserved, not edited.

## The website

The website (https://edsb.pages.dev) opens straight into the
bundled example bindings; **Open your bindings…** in the file name's menu switches to your own. In
Chrome/Edge the site can edit the game's Bindings folder in place once you grant it (and reopens it
on later visits); in other browsers you open a `.binds` file and download the edited copy.
Add `?sample=1` to a link to show the example even where a folder is connected.
Nothing is uploaded anywhere: there is no server side.

What the website cannot do that the desktop app does:

- find the Bindings folder by itself (you pick it once; the browser may ask again on a later visit);
- tell whether Elite is running (the apply dialog reminds you to close it instead);
- open folders in Explorer;
- edit in place in Firefox and Safari (open a file and download the result there; live input
  falls back to the Gamepad API).

Live input on the website uses WebHID in Chrome/Edge: the browser asks once which devices the page
may read. Add `?liveforce=gamepad` to try the Gamepad API fallback other browsers would get.

## Known limits

- The 3D models are hand-built in code from photos and video frames of real units, manufacturer
  photos, and WinWing's manual. Layout and proportions match the hardware; fine surface detail is
  simplified (see `docs/model-comparison/` for photo-versus-render pairs). The Xbox 360 controller is built
  from Microsoft's published size and public-domain drawings and photos (the sources are listed in
  `frontend/src/lib/three/gamepad-parts/layout.ts`); no source gives its heights, so those are
  estimated from the photos. The Steam Controller is traced from Valve's labelled top and
  underside drawings and its published size (sources in
  `frontend/src/lib/three/steam-parts/layout.ts`); its heights are likewise estimated from photos.
- The Steam Controller is read directly by the desktop app on Windows (`internal/steampad`,
  read-only, following SDL's driver for it) and by the website in Chrome and Edge through WebHID,
  once it is picked in the browser's list (**Controller connect** in the top bar). Firefox and
  Safari have no WebHID: there the website sees it only where Steam presents it as a pad. While Steam is not running the controller also works as a mouse and keyboard ("lizard
  mode"), as it does everywhere: the app leaves that as it is. Its Bluetooth connection is not
  tested.
- The game's controller presets were transcribed from EDRefCard's copy of the game's files (2021).
  The tests compare them with the game's own `ControlPad.binds` and `ConsoleX360.binds` when those
  are copied into `reference/ed-controlschemes`.
- Throttle base numbering is confirmed by WinWing's Throttle Base II manual. Grip numbering
  follows a community template and is not confirmed on a physical unit. On the stick base,
  Joy_23-26 (Sw1 / En1) are unconfirmed for the EVO base.
- The Omni Throttle and the Gladiator with a SEM module were added from their USB ids, without a unit
  to test on. Their buttons and axes are taken to be numbered like the right-hand Gladiator EVO's
  and are marked as unconfirmed; **Help → Check hardware** shows what yours sends. The
  shape of the Omni Throttle's adapter was measured from VKB's product photos; the SEM module's
  switches are not shown; and the light settings do not reach either device.
- The STECS throttles were added the same way, without a unit to test on. Their numbering follows the
  button maps other owners have published, for VKB's factory profile. On the Modern grip the
  sources disagree about which lever is X and which is Y, and about the hats' numbers, which move when
  their modules are swapped, so check yours with **Help → Check hardware**. A right-hand Space Max
  is not recognised yet, because its USB id is not known.
- If VKB's software is set to split a STECS into several virtual controllers, the game sees two or
  more devices with the same id, and tells them apart by a number this app does not show or set. Such
  bindings are kept as they are until you change them, but live input and new bindings only suit the
  first of them. Turn the split off in VKB's software if you can.
- Live input on the website without WebHID falls back to the browser Gamepad API, which reports
  at most about 32 buttons per device and no hat directions, so most of the throttle's higher
  buttons will not register there. The desktop app and Chrome/Edge read every button.
- Elite reads bindings at start-up and when its Controls menu is opened. Apply with the game
  closed; if you change controls in game afterwards, the game rewrites the file.

## Device lights: where the commands come from

Neither maker publishes these. The stick's LED command is the one VKBDevCfg sends, as worked out
by the pyvkb project (github.com/ventorvar/pyvkb) and the Joystick Gremlin LED plugin built on it
(github.com/WesCov/vkb_led_jg_plugin). The throttle's light and vibration reports are the ones in
the Linux kernel's `hid-winwing` driver (drivers/hid/hid-winwing.c), except that the F-15EX right
handle's motor answers at address `02`, not that driver's `03` (found by trying on a real unit).
`internal/devctl` lets only
those exact reports through to those two devices; `go run ./cmd/hidprobe` shows, read-only, what
the connected devices accept.
