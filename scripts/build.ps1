# Builds the desktop app (build/bin) and the static web bundle (frontend/dist-web).
# -skipembedcreate avoids a crash in older Wails CLIs' embed check on Go 1.27+ (2.12 had it; 2.17 does not).
Set-Location (Split-Path $PSScriptRoot -Parent)
wails build -skipembedcreate @args
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
npm --prefix frontend run build:web
exit $LASTEXITCODE
