# Runs the desktop app with live reload against a sandbox copy of the bindings, never the game's
# own folder. The first run copies testdata\Bindings into the sandbox (default .sandbox\, which git
# ignores); later runs keep what is there, so edits and backups made while developing survive.
#   scripts\dev-sandbox.ps1                  # .sandbox\
#   scripts\dev-sandbox.ps1 -Dir D:\edtest   # another folder
param([string]$Dir = '.sandbox')
$root = Split-Path $PSScriptRoot -Parent
Set-Location $root
if (-not [System.IO.Path]::IsPathRooted($Dir)) { $Dir = Join-Path $root $Dir }
$bindings = Join-Path $Dir 'Options\Bindings'
if (-not (Test-Path $bindings)) {
  New-Item -ItemType Directory -Force $bindings | Out-Null
  Copy-Item -Recurse -Force (Join-Path $root 'testdata\Bindings\*') $bindings
}
$env:EDHOTAS_BINDINGS_DIR = $bindings
$env:EDHOTAS_BACKUP_DIR = Join-Path $Dir 'backups'
$env:EDHOTAS_CONFIG_DIR = Join-Path $Dir 'config'
wails dev -skipembedcreate @args
