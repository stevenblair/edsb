# Opens the built app as if a VKB Omni Throttle were plugged in, for looking at it without one.
# Works on the same sandbox copy of the bindings as dev-sandbox.ps1, never the game's own folder.
#   scripts\try-omni.ps1                # left hand, beside the right-hand stick
#   scripts\try-omni.ps1 -Hand right    # right hand, beside the left-hand stick
param([ValidateSet('left', 'right')][string]$Hand = 'left', [string]$Dir = '.sandbox')
$root = Split-Path $PSScriptRoot -Parent
$exe = Join-Path $root 'build\bin\ed-hotas.exe'
if (-not (Test-Path $exe)) { throw "No $exe yet: run scripts\build.ps1 first." }
if (-not [System.IO.Path]::IsPathRooted($Dir)) { $Dir = Join-Path $root $Dir }
$bindings = Join-Path $Dir 'Options\Bindings'
if (-not (Test-Path $bindings)) {
  New-Item -ItemType Directory -Force $bindings | Out-Null
  Copy-Item -Recurse -Force (Join-Path $root 'testdata\Bindings\*') $bindings
}
$set = @{
  EDHOTAS_BINDINGS_DIR = $bindings
  EDHOTAS_BACKUP_DIR   = Join-Path $Dir 'backups'
  EDHOTAS_CONFIG_DIR   = Join-Path $Dir 'config'
  EDHOTAS_DEV_PARAMS   = "rig=hotas&omni=$Hand"
}
# Only the app gets these: put this window's own back, or an app started from it later would use them.
$old = @{}
foreach ($k in $set.Keys) { $old[$k] = [Environment]::GetEnvironmentVariable($k); [Environment]::SetEnvironmentVariable($k, $set[$k]) }
try { Start-Process $exe }
finally { foreach ($k in $old.Keys) { [Environment]::SetEnvironmentVariable($k, $old[$k]) } }
"Opened with a pretend $Hand-hand Omni Throttle, on the bindings in $bindings"
