#!/usr/bin/env sh
# Builds the desktop app (build/bin) and the static web bundle (frontend/dist-web).
# -skipembedcreate works around a crash in the Wails 2.12 CLI's embed check on Go 1.27+.
set -e
cd "$(dirname "$0")/.."
wails build -skipembedcreate "$@"
npm --prefix frontend run build:web
