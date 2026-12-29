# Credits and sources

Device light and vibration commands: the pyvkb project (github.com/ventorvar/pyvkb), the Joystick
Gremlin LED plugin (github.com/WesCov/vkb_led_jg_plugin) and the Linux kernel's `hid-winwing`
driver; see [the user guide](USER-GUIDE.md#device-lights-where-the-commands-come-from). Steam
Controller report format: SDL's `SDL_hidapi_steam_triton.c` (zlib licence).

Button numbering for the throttle and stick layouts: the Joystick Diagrams templates
(github.com/Rexeh/joystick-diagrams). For the VKB STECS throttles: the button maps of EDCD's
EliteCustomButtonNames (github.com/EDCD/EliteCustomButtonNames, MIT) and, for the Modern Mini, the
joystick files of MobiFlight (mobiflight.com). STECS geometry: VKB's dimension sheets and product
photos (vkbcontrollers.com, flightsimcontrols.com). Action names and grouping: cross-checked against EDRefCard
(github.com/richardbuckle/EDRefCard), whose copy of the game's preset files is also where the
controller presets come from. Xbox 360 controller geometry: Xbox360_gamepad.svg and photos of the
black controller on Wikimedia Commons (public domain), gamepadviewer.com and SDL's
testgamecontroller.c. Steam Controller geometry: Valve's published size and its labelled line
drawings (as shown on iFixit), checked against Valve's render and review photos. Omni Throttle
Adapter geometry: measured off VKB's product photos (vkb-sim.com.au, flightsimcontrols.com). Mouse shape:
measured in part off Hayden Schiff's photo set "Logitech MX Master 3S" on Wikimedia Commons
(CC BY 4.0). Font: Nunito (SIL Open Font License, `frontend/src/assets/fonts/OFL.txt`).

Elite Dangerous is a trademark of Frontier Developments; the ship models are fan-made. VKB, WinWing,
Logitech, Xbox (Microsoft) and Steam (Valve) are trademarks of their owners. This project is not
affiliated with or endorsed by any of them.
