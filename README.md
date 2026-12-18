# ED Sidebinder

[![CI](../../actions/workflows/ci.yml/badge.svg)](../../actions/workflows/ci.yml)

![ED Sidebinder: the bindings shown on 3D models of the stick and throttle, moving with live input](docs/demo.gif)

See what every control on your HOTAS does in Elite Dangerous, on a 3D model of the hardware.
Change it, then apply it to the game. Runs on Windows as a desktop app, or in any browser at
**https://edsb.pages.dev**.

| Role | Supported hardware |
|---|---|
| Stick | VKB Gladiator EVO / NXT EVO (right or left hand) |
| Throttle | WinWing Orion Throttle Base II + F-15EX handles |
| Game controller | Xbox 360, One or Series pad; Valve Steam Controller (2026) |
| Keyboard and mouse | UK keyboard layout |

## Features

- **Bindings on the model:** every control's function is shown as a callout. Rotate, zoom, and
  click a control to edit it.
- **Assign by pressing:** pick an action, then press the button or move the axis you want for it.
- **Situations:** ship, SRV, on foot, menus and so on, each with its own set of bindings.
- **Layouts:** start from a recommended layout or the game's own presets, previewed as a diff first.
- **Live input:** the model and a ship beyond it move as you operate the real hardware.
- **Safe writes:** a review of every change before applying, an automatic backup each time, and
  only the changed lines rewritten.
- **Device lights:** set the stick's LEDs and the throttle's backlight without the makers' software.

The [user guide](docs/USER-GUIDE.md) covers all of it, including the
[known limits](docs/USER-GUIDE.md#known-limits).

## Get it

- **Desktop (Windows):** download the exe from the [latest release](../../releases/latest). It
  finds the game's Bindings folder by itself.
- **Website:** https://edsb.pages.dev. Chrome and Edge can edit the Bindings folder in place. Other
  browsers open a `.binds` file and download the edited copy. Nothing is uploaded anywhere.

Apply with Elite closed: the game reads bindings when it starts.

## Contributing

Issues and pull requests are welcome. [CONTRIBUTING.md](CONTRIBUTING.md) covers building, testing
and the safety rules. Please report security problems through a private security advisory, not a
public issue.

## Credits and licence

Built on public work by EDRefCard, Joystick Diagrams, pyvkb, the Linux `hid-winwing` driver and
SDL, among others: see [docs/CREDITS.md](docs/CREDITS.md). MIT licence: see [LICENSE](LICENSE).

Elite Dangerous is a trademark of Frontier Developments. This project is not affiliated with
Frontier or with any hardware maker.
