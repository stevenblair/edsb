# Runs the desktop app with live reload. To develop against a copy instead of the real game
# folder, set EDHOTAS_BINDINGS_DIR / EDHOTAS_BACKUP_DIR / EDHOTAS_CONFIG_DIR first.
Set-Location (Split-Path $PSScriptRoot -Parent)
wails dev -skipembedcreate @args
