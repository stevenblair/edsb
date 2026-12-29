# Opens the built app as if a VKB STECS throttle were plugged in, for looking at it without one.
# Works on the same sandbox copy of the bindings as dev-sandbox.ps1, never the game's own folder.
#   scripts\try-stecs.ps1                              # Space grip, Standard, left hand
#   scripts\try-stecs.ps1 -Size MiniPlus -Hand right   # Space grip only; there is no right-hand Max
#   scripts\try-stecs.ps1 -Grip Modern -Size Max
param(
  [ValidateSet('Space', 'Modern')][string]$Grip = 'Space',
  [ValidateSet('Mini', 'MiniPlus', 'Standard', 'Max')][string]$Size = 'Standard',
  [ValidateSet('left', 'right')][string]$Hand = 'left',
  [string]$Dir = '.sandbox'
)
$ids = @{
  'Modern left'  = @{ Mini = '231D012B'; MiniPlus = '231D012C'; Standard = '231D012D'; Max = '231D012E' }
  'Space left'   = @{ Mini = '231D0136'; MiniPlus = '231D0137'; Standard = '231D0138'; Max = '231D0139' }
  'Space right'  = @{ Mini = '231D013A'; MiniPlus = '231D013B'; Standard = '231D013C' }
}
$id = if ($ids["$Grip $Hand"]) { $ids["$Grip $Hand"][$Size] }
if (-not $id) { throw "The app does not know a $Hand-hand STECS $Grip $Size." }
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
  EDHOTAS_DEV_PARAMS   = "rig=hotas&device=$id"
}
# Only the app gets these: put this window's own back, or an app started from it later would use them.
$old = @{}
foreach ($k in $set.Keys) { $old[$k] = [Environment]::GetEnvironmentVariable($k); [Environment]::SetEnvironmentVariable($k, $set[$k]) }
try { Start-Process $exe }
finally { foreach ($k in $old.Keys) { [Environment]::SetEnvironmentVariable($k, $old[$k]) } }
"Opened with a pretend STECS $Grip $Size, $Hand hand ($id), on the bindings in $bindings"
