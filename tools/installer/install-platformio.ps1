# Installs PlatformIO (the firmware build and USB flashing tool) for the current user, in the place the espLadder helper looks first:
#   %USERPROFILE%\.platformio\penv
# It needs Python 3.8 or newer and an internet connection. It does not change anything else on the computer.
# -Check only reports what is there (as a small JSON text written to -OutFile) and installs nothing.
param([switch]$Check, [string]$OutFile = '', [switch]$Pause)
$ErrorActionPreference = 'Stop'
$penv = Join-Path $env:USERPROFILE '.platformio\penv'
$pioExe = Join-Path $penv 'Scripts\pio.exe'

function Find-Python {
  foreach ($c in @(@{ exe = 'py'; pre = @('-3') }, @{ exe = 'python'; pre = @() }, @{ exe = 'python3'; pre = @() })) {
    try {
      $exe = Get-Command $c.exe -ErrorAction Stop
      # the Microsoft Store stub in WindowsApps prints nothing and exits non zero, so it is rejected here
      $out = (& $exe.Source @($c.pre + '--version') 2>&1 | Out-String).Trim()
      if ($LASTEXITCODE -eq 0 -and $out -match '^Python 3\.(\d+)\.(\d+)' -and [int]$Matches[1] -ge 8) { return @{ exe = $exe.Source; pre = $c.pre; version = $out } }
    } catch { }
  }
  return $null
}
function Find-Pio {
  if (Test-Path $pioExe) { return $pioExe }
  $g = Get-Command pio -ErrorAction SilentlyContinue
  if ($g) { return $g.Source }
  return $null
}

$py = Find-Python
$pio = Find-Pio
$pioVer = ''
if ($pio) { try { $pioVer = (& $pio --version 2>&1 | Out-String).Trim() } catch { } }

if ($Check) {
  $j = '{"pioFound":' + $(if ($pio) { 'true' } else { 'false' }) + ',"pioVersion":"' + ($pioVer -replace '[\\"]', '') + '","pythonFound":' + $(if ($py) { 'true' } else { 'false' }) + ',"pythonVersion":"' + $(if ($py) { $py.version } else { '' }) + '"}'
  if ($OutFile) { Set-Content -Path $OutFile -Value $j -Encoding ASCII } else { $j }
  exit 0
}

function Install {
  if ($pio) { Write-Host "PlatformIO is already installed ($pioVer)."; return 0 }
  if (-not $py) {
    Write-Host 'Python 3.8 or newer was not found.'
    Write-Host 'Install it from https://www.python.org/downloads/ (tick "Add python.exe to PATH"), then run this again.'
    return 10
  }
  Write-Host "Using $($py.version). Installing PlatformIO into $penv"
  Write-Host 'This downloads about 100 MB now. The first firmware build downloads the ESP32 toolchain as well (about 1 GB).'
  try {
    & $py.exe @($py.pre + @('-m', 'venv', $penv)) | Out-Host
    if ($LASTEXITCODE -ne 0) { Write-Host 'Could not create the Python environment. Check that Python 3.8 or newer is installed, then run this again.'; return 11 }
    & (Join-Path $penv 'Scripts\python.exe') -m pip install --upgrade pip setuptools wheel | Out-Host
    & (Join-Path $penv 'Scripts\python.exe') -m pip install platformio | Out-Host
    if ($LASTEXITCODE -ne 0) { Write-Host 'pip could not install PlatformIO. Check the internet connection and try again.'; return 12 }
    $v = (& $pioExe --version 2>&1 | Out-String).Trim()
    Write-Host "Done: $v"
    return 0
  } catch {
    Write-Host "Failed: $($_.Exception.Message)"
    return 12
  }
}
$code = Install
if ($Pause) { Read-Host 'Press Enter to close this window' | Out-Null }
exit $code
