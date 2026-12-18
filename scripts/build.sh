#!/usr/bin/env sh
# Builds the desktop app (build/bin) and the static web bundle (frontend/dist-web).
# -skipembedcreate avoids a crash in older Wails CLIs' embed check on Go 1.27+ (2.12 had it; 2.17 does not).
set -e
cd "$(dirname "$0")/.."
wails build -skipembedcreate "$@"
npm --prefix frontend run build:web
