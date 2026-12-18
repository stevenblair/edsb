# Mobile layout plan (web version only)

Status: built 2026-11-19 (web version), with editing kept on phones. Not yet tried on a real phone.

## Where it stands today

At phone width (375 px) the desktop layout is squeezed, not adapted:

- the top bar overlaps itself (file name under the undo buttons, "Connect devices…" over both);
- the Controls panel takes the whole width, the right panel is cut off, and the 3D view is not
  visible at all;
- the situation strip scrolls off the side.

## Ground rules

- **The regular UI does not change.** Everything below lives behind one switch, `mobile`: true
  when the window is at most 760 px wide, or is a touch screen less than 500 px tall (a phone
  turned sideways). All mobile styles sit under that media query, and the layout code only branches
  on the flag.
- **The desktop app can never be in mobile mode**: its window has a minimum width of 1100 px
  (`main.go`). So this is the website only.
- Before and after each phase, headless screenshots of the desktop layout at 1440 × 900 and
  1280 × 800 are compared, and must match.

## Layout

One thing on screen at a time, switched by a tab bar at the bottom. The 3D view is the home tab.

```
┌─────────────────────────────┐
│ ⬡  Custom.4.2.binds ▾    ⋯ │  top bar: logo (home), file menu, overflow menu
├─────────────────────────────┤
│ Everywhere  Ship 62  SRV  ▸ │  situations: chips that scroll sideways, More at the end
├─────────────────────────────┤
│                             │
│        3D view              │  drag to turn, pinch to zoom, tap a control to select it
│                             │
│                             │
├─────────────────────────────┤
│ ▔▔▔▔ D1 · HUD mode      ˄   │  selected control: a sheet, peeking (one line)…
├─────────────────────────────┤
│  Model    Controls  Actions │  bottom tabs
└─────────────────────────────┘
```

- **Top bar**: logo (goes home, as now on the web), the file name menu, and a `⋯` menu holding
  Undo, Redo, Discard, Settings and Help. **Download file** appears in the bar only while changes
  are pending, as on desktop.
- **Situations**: the same tabs as a single row of chips that scrolls sideways; More opens as a
  list. Always visible, because every list and callout depends on it.
- **Bottom tabs**:
  - **Model**: the 3D view, full width.
  - **Controls**: today's left-panel list, full width, with its filter.
  - **Actions**: the action browser with search and filter chips, full width.
- **Selected control**: today's right panel, as a bottom sheet over whichever tab is showing.
  Peeking, it shows the control's heading (name, inputs, how many bindings). Swiped up (or
  tapped), it opens to about two thirds of the screen with the full panel: inputs, bindings,
  assign, clear. Swiping down lowers it to the peek again, and the selection is kept. Picking a
  control in the Controls list switches to Model with the sheet peeking, so you see where the
  control is.
- **Nothing selected**: on Model, the sheet peeks with "Pick a control"; opened, it holds the same
  overview as the desktop's right panel (conflicts, worth binding). Over a list it is not shown.
- **Assigning from Actions**: Assign switches to Model to tap the control, then goes back to the
  list.
- **Held sideways** (a touch screen under 500 px tall): one bar at the top with the situations in
  it, the tabs as a rail down the left, and the details as a panel on the right.

## The 3D view on a phone

- **Touch**: one finger turns, two fingers pinch to zoom and pan. The camera controls support this
  already.
- **Tapping a control** selects it (a tap is a click today).
- **Callouts**: Labels defaults to *Selected only*, since 40 callouts do not fit a phone. The
  Labels menu still lets you switch, and the choice is remembered separately from the desktop
  setting.
- **Toolbar over the view**: icons only, 40 px tall. The rig menu and Default stay, View keeps its
  camera positions (without the key hints), and Labels stays. The Both / Throttle / Stick switch
  becomes part of the rig menu, to save width.
- **Ship**: off by default on phones (it fills the small view and costs battery); it can be
  turned on in Settings.

## What is not available on mobile

| Feature | On mobile | Why |
|---|---|---|
| Live input from a stick, throttle or controller | Hidden | Phone browsers cannot read HID devices; a HOTAS is not plugged into a phone |
| Keyboard and mouse capture | Hidden | No pointer lock or physical keyboard |
| Assign by pressing | Hidden | Needs live input; you assign by choosing an action instead |
| Right-click to operate a control on the model | Hidden | No right button (a long-press could come later, see below) |
| Lights and vibration | Settings tab hidden | Needs WebHID |
| Check hardware (Help) | Tab hidden | Needs live input |
| Keyboard shortcuts (Help) | Tab hidden | No keyboard |
| Open a bindings folder | Hidden | Phone browsers have no folder access; Open file and Download file still work |
| Resizing panels | Gone | One panel at a time |
| Throttle levers locked together (Settings, details) | Hidden | Only matters when dragging levers or reading them live |
| Keyboard capture while assigning | Off | No keyboard to read |

Everything else stays: opening a file, browsing and searching actions, situations, conflicts,
assigning and clearing bindings, layouts, undo and redo, downloading the result, Settings
(Devices, 3D view) and Help (Basics).

## Dialogs

- Every dialog opens as a full-screen sheet with its title and a close button at the top. Apply
  already has a narrow-screen layout (640 px), so it only needs the full-screen frame.
- Tabs inside dialogs (Settings, Help) stay, minus the hidden ones.
- Menus (file menu, More, View, Labels) open as bottom sheets with large touch targets.

## Sizes

- Touch targets at least 44 px tall (rows in the lists, menu items, tab bar); chips 36 px, buttons
  in the panels at least 36–40 px.
- Text no smaller than 14 px. The current 11–12.5 px notes go up a step on mobile only.
- Respect the phone's safe areas (notch, home bar) at the top and bottom.

## Phases

1. **Shell**: the mobile switch, top bar with `⋯` menu, situation chips, bottom tabs, one panel at
   a time. Check: the desktop screenshots are unchanged; a phone shows each tab without overlap.
2. **Selected control sheet**: the right panel as a bottom sheet, tap-to-select on the model,
   picking from the list jumps to the model. Check: select, assign, clear and undo on a phone-sized
   view.
3. **Hide what cannot work**: the table above, plus full-screen dialogs and bottom-sheet menus.
   Check: no control on a phone leads to something that cannot work.
4. **Fit and polish**: Labels default, ship off by default, 44 px targets, safe areas, landscape,
   and a performance check on a mid-range phone (frame rate with the stick and throttle shown).

Each phase is built, checked at phone sizes in the browser pane (375 × 812 and 812 × 375), and the
desktop screenshots are compared, before the next one starts.

How it was checked (2026-11-19): in the browser pane at 375 × 812 and 740 × 360 (tap to select,
open and lower the sheet, assign from the list and from Actions, undo from the menu, Settings,
Help, Open, Review changes, file and rig menus); the desktop layout at 1440 × 900 and 1280 × 800
compared with screenshots taken before the work (identical). Not checked: a real phone (touch
swipes, safe areas, frame rate), and Safari.

## Later, if wanted

- **Long-press to operate** a control on the model (the touch version of right-drag).
- **A phone as a viewer** for someone else's bindings: open a shared file read-only.

## Decisions

1. **Editing stays on phones** (decided 2026-11-19): assign, clear, undo and download all work.
2. **Breakpoint**: 760 px wide, or a touch screen less than 500 px tall.
3. **Ship on phones**: off by default; Settings can turn it on.
