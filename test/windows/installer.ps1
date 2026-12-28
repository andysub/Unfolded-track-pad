# Installs, updates and removes the PC helper against a small stand-in for the integration.
# For a throw-away machine: it registers and removes the real scheduled task.
$ErrorActionPreference = 'Stop'
$tools = Join-Path $PSScriptRoot '..\..\tools'; $dir = Join-Path $env:LOCALAPPDATA 'PC Trackpad'; $seen = Join-Path $env:TEMP 'helper-seen.txt'
$node = Start-Process node -ArgumentList "`"$PSScriptRoot\fake-integration.js`"", "`"$seen`"" -PassThru -WindowStyle Hidden
function Run([string[]]$a, [string]$file = 'Install.cmd') { & cmd /c (Join-Path $tools $file) -Quiet @a | Out-Host; $LASTEXITCODE }
function Check($ok, $what) { if ($ok) { Write-Host "ok   $what" } else { Write-Host "FAIL $what"; $script:bad = $true } }
function Helpers { @(Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" | Where-Object { $_.CommandLine -match '-File "?[^"]*\\pc-focus-helper\.ps1' }) }
# up to 20 s: the helper starts slowly on a busy machine
function Soon($what) { for ($i = 0; $i -lt 80; $i++) { if (& $what) { return $true }; Start-Sleep -Milliseconds 250 }; $false }
function Polls { if (Test-Path $seen) { @(Get-Content $seen).Count } else { 0 } }
$bad = $false
try {
  Start-Sleep 2
  Check ((Run @()) -eq 1) 'without settings it stops'
  Check ((Run @('-Remote', '127.0.0.1', '-Token', 'wrong')) -eq 1) 'a wrong token is noticed'
  Check (-not (Test-Path $dir)) 'nothing installed so far'
  Check ((Run @('-Remote', 'http://127.0.0.1/', '-Token', 'good')) -eq 0) 'installs; the address may be a link'
  $s = Get-Content "$dir\settings.json" -Raw | ConvertFrom-Json
  Check ($s.Remote -eq '127.0.0.1' -and $s.Token -eq 'good' -and -not $s.NoDrag) 'settings saved'
  Check (Soon { (Polls) -gt 0 }) 'the helper talks to the integration'
  Check (Soon { [bool](Select-String -Path $seen -Pattern 'ring=2' -Quiet) }) 'and shows the ring it is told to'
  $first = @(Helpers)[0].ProcessId
  Check ((Run @()) -eq 0) 'updates without asking again'
  $h = @(Helpers); Check ($first -and $h.Count -eq 1 -and $h[0].ProcessId -ne $first) 'one new helper instead of the old one'
  $code = 'good-' + ('0123456789abcdef' * 2)
  Check ((Run @('-Token', $code)) -eq 0) 'takes the code from the setup'
  $s = Get-Content "$dir\settings.json" -Raw | ConvertFrom-Json; Check ($s.Token -eq 'good' -and -not $s.Key) 'Wi-Fi stays off without a yes'
  Check ((Run @('-Token', $code, '-Wifi')) -eq 0) 'allows Wi-Fi'
  $null = Run @(); $s = Get-Content "$dir\settings.json" -Raw | ConvertFrom-Json; Check ($s.Key -eq '0123456789abcdef' * 2) 'and an update keeps it'
  Check ((Run @('-NoWifi', '-NoRing')) -eq 0) 'switches Wi-Fi and the ring off'
  $s = Get-Content "$dir\settings.json" -Raw | ConvertFrom-Json; Check (-not $s.Key -and $s.NoRing) 'both are off'
  $null = Run @('-Ring'); $s = Get-Content "$dir\settings.json" -Raw | ConvertFrom-Json; Check (-not $s.Key -and -not $s.NoRing) 'the ring comes back, Wi-Fi stays off'
  # an installation from before 1.9 had the settings inside the helper
  Remove-Item "$dir\settings.json"; Set-Content "$dir\pc-focus-helper.ps1" "param(`n  [string]`$Remote = `"127.0.0.1`",`n  [string]`$Token  = `"good`"`n)"
  Check ((Run @('-NoDrag')) -eq 0) 'updates an installation from before 1.9'
  $s = Get-Content "$dir\settings.json" -Raw | ConvertFrom-Json
  Check ($s.Remote -eq '127.0.0.1' -and $s.Token -eq 'good' -and $s.NoDrag) 'its settings were taken over, dragging off'
  $n = Polls; Start-Sleep 4; Check ((Polls) -eq $n) 'with -NoDrag it never asks about the button'
  Check ((Run @() 'Uninstall.cmd') -eq 0) 'uninstalls'
  Check (-not (Test-Path $dir) -and @(Helpers).Count -eq 0 -and -not (Get-ScheduledTask 'PC Trackpad focus helper' -ErrorAction SilentlyContinue)) 'nothing left behind'
} finally { Stop-Process -Id $node.Id -Force -ErrorAction SilentlyContinue }
if ($bad) { exit 1 }
