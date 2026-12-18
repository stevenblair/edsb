# Builds the desktop app (build/bin) and the static web bundle (frontend/dist-web).
# -skipembedcreate works around a crash in the Wails 2.12 CLI's embed check on Go 1.27+.
Set-Location (Split-Path $PSScriptRoot -Parent)
wails build -skipembedcreate @args
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
npm --prefix frontend run build:web
exit $LASTEXITCODE
