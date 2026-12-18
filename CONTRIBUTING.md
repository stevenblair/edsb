# Contributing to ED Sidebinder

Issues and pull requests are welcome. Please run the checks under **Develop** below first, keep changes to
the bindings engine covered by tests (`frontend/src/lib/core`), and do not commit anything from
your own game folder other than as a deliberate test fixture. Support for another stick or throttle
starts with a device definition in `frontend/src/lib/devices` (see the existing ones) and a 3D model
in `frontend/src/lib/three`.

To report a security problem (for instance a way for a crafted file or link to write to someone's
bindings without their say), please open a private security advisory on the repository rather than
a public issue.

## Build

Windows, [Go](https://go.dev/dl/) 1.26 or later, [Node](https://nodejs.org/) 24 and the
[Wails v2 CLI](https://wails.io/docs/gettingstarted/installation)
(`go install github.com/wailsapp/wails/v2/cmd/wails@v2.17.3`).

```
scripts\build.ps1          # build\bin\ed-hotas.exe and frontend\dist-web
scripts\dev-sandbox.ps1    # live-reload development against a copy of testdata\Bindings
scripts\dev.ps1            # live-reload development against your real game folder
```

The scripts pass `-skipembedcreate` to Wails, so an older CLI (2.12) does not crash on
Go 1.27+. On macOS/Linux use `scripts/build.sh` on that platform (Wails does not cross-compile
desktop builds from Windows).

`npm --prefix frontend run build:web` produces `frontend/dist-web`, a static site with relative
URLs that can be served from any host or sub-path (over HTTPS or from localhost: folder access and
live input need it).

`.github/workflows/cloudflare-pages.yml` publishes that site to Cloudflare Pages on every push to
`main` that touches the frontend: GitHub Actions builds it and uploads only the built files. The
one-time setup (a Pages project, an API token and two repository secrets) is described at the top
of that file. `frontend/public/_headers` sets the site's caching and security headers (a content
security policy, no framing). The site must be served over HTTPS (or from localhost): folder access
and live input need it.

## Develop

```
npm --prefix frontend ci         # once
npm --prefix frontend test       # engine, catalogue, layout and UI helper tests
npm --prefix frontend run check  # type-check
go vet ./... && go test ./...    # works on a fresh clone: frontend/dist holds a placeholder
```

See `docs/ARCHITECTURE.md` for the layout, the contracts and the safety rules. In short: never
develop against your real game folder. `scripts\dev-sandbox.ps1` runs the app against a copy of
`testdata/Bindings` (the fixture the tests use); to point the app at another copy, set
`EDHOTAS_BINDINGS_DIR`, `EDHOTAS_BACKUP_DIR` and `EDHOTAS_CONFIG_DIR` before starting it (while one
of these is set, choosing a folder in the app is refused). `EDHOTAS_DIAG_LOG=<file>` writes a trace
of what the UI asked for and what the devices sent.

Development switches (simulated input, a rig or dialog to open, and so on, listed in
`docs/ARCHITECTURE.md`) are URL parameters on the Vite dev server (`npm --prefix frontend run dev`)
and on a build served from localhost, and `EDHOTAS_DEV_PARAMS` in the desktop app. The hosted website
ignores all of them except `sample` and `liveforce`.

Some tests compare the app's data with third-party files (the game's own preset files) that are not
redistributed here. They look in `reference/` (git-ignored) and skip when the files are absent.

Continuous integration (`.github/workflows/ci.yml`) runs the checks above on every push and pull
request (the Go tests with the race detector, on Windows), builds the Windows exe as an artifact,
and for a `v*` tag publishes it as a GitHub release.

To release, first set the new version in all three places: `info.productVersion` in `wails.json`
(the exe's file properties), `AppVersion` in `app.go`, and `version` in `frontend/package.json`
(`npm --prefix frontend version 0.2.0 --no-git-tag-version`). Commit that, then tag it; CI fails
if the three differ or the tag does not match them:

```
git tag -a v0.2.0 -m "ED Sidebinder v0.2.0"
git push origin v0.2.0
```
