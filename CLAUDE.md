# ED Sidebinder — notes for coding agents

See `docs/ARCHITECTURE.md` for the layout, the contracts and the safety rules (never touch the real
game folder during development; tests use `testdata/Bindings` or temp copies).

## Check and rebuild after code changes

Before reporting a change as done, run:

```
npm --prefix frontend run check
npm --prefix frontend test
go vet ./...
go test ./...
```

Then rebuild the desktop app and the web bundle, and say that it was rebuilt:

```
powershell -ExecutionPolicy Bypass -File scripts\build.ps1
```

This produces `build\bin\ed-hotas.exe` and `frontend\dist-web`. Check first that `ed-hotas.exe`
is not running (the build cannot replace a running exe); if it is, ask for it to be closed.
The scripts in `scripts\` pass `-skipembedcreate`: Wails CLIs up to 2.12 crash on Go 1.27+ without
it (2.17 does not). Install the CLI version pinned in `.github/workflows/ci.yml`.

## Verify in the packaged exe, not only in dev mode

A feature is not done until it is seen working in `build\bin\ed-hotas.exe`: dev mode in a browser
is not sufficient (live input has worked in dev mode and not in the exe). To check the packaged exe
without touching the real game folder:

1. Set `EDHOTAS_BINDINGS_DIR`, `EDHOTAS_BACKUP_DIR`, `EDHOTAS_CONFIG_DIR` to a copy (as
   `scripts\dev-sandbox.ps1` does), and `EDHOTAS_DIAG_LOG` to a file path.
2. Start the exe (`Start-Process ... -WindowStyle Normal`), wait a few seconds, read the diag
   file: it traces what the UI asked for and what the devices sent (`ui:` and `go:` lines).
3. `scripts\winshot.ps1 -ProcessId <pid> -Out <png>` captures only the app's own window.
4. Close that test copy afterwards. WebView remote debugging via environment variables does not
   work with Wails' loader, so use the trace and the window capture.

Do not exercise the keyboard and mouse by sending real key presses (they would go to whatever
window is in front). Set `EDHOTAS_DEV_PARAMS` instead, written like a URL query: `rig=kbm` puts the
keyboard and mouse in view and `simkbm=hold` (or `simkbm=1` for a loop) plays a scripted keyboard
and mouse through the real capture pipeline. The trace then shows `kbm capture on` and
`live on model: [Keyboard/key-w ...]`. The same switches work as URL parameters on the Vite dev
server and on a build served from localhost; the hosted website ignores them (`src/lib/devswitch.ts`).

Features should work without setup: defaults on, no hidden switches a player has to find.

## Hardware facts

- Stick: VKB Gladiator EVO, ED id `231D0200`. Throttle: WinWing Orion 2 + F-15EX grips, `4098BD64`.
- `go run ./cmd/inputdump` prints what the connected devices report (read-only).
- Optional third-party reference files (the game's preset files, photos) go in `reference/`, which
  git ignores; tests that compare against them skip when they are absent.
