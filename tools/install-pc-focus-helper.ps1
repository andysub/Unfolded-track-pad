# Installs or updates the PC helper of the PC Trackpad. Easiest: double-click Install.cmd next to it.
#
# It asks for your remote's address and the helper code (shown at the end of the integration's setup), checks them, and starts the helper hidden at every sign-in.
# Run it again to update: it keeps the settings. No administrator rights needed.
#
#   -Uninstall                    stops the helper and removes everything again
#   -Remote ADDRESS -Token CODE   gives the settings instead of being asked
#   -Wifi                         lets the remote move the pointer and type over Wi-Fi (-NoWifi stops it)
#   -NoDrag                       only one-tap typing, the helper never presses a mouse button
#   -NoRing                       no ring round the mouse pointer (-Ring brings it back)
#   -Quiet                        asks nothing (for scripts)
#
# What it does: copies pc-focus-helper.ps1 to %LOCALAPPDATA%\PC Trackpad with a settings file and a small
# launcher that runs it without a window, and registers the scheduled task "PC Trackpad focus helper" for you.
param([string]$Remote, [string]$Token, [switch]$NoDrag, [switch]$NoRing, [switch]$Ring, [switch]$Wifi, [switch]$NoWifi, [switch]$Uninstall, [switch]$Quiet)
$ErrorActionPreference = 'Stop'
$task = 'PC Trackpad focus helper'
$dir  = Join-Path $env:LOCALAPPDATA 'PC Trackpad'
$settingsFile = Join-Path $dir 'settings.json'
$helper = Join-Path $dir 'pc-focus-helper.ps1'

function Finish([int]$code) { if (-not $Quiet) { Read-Host 'Press Enter to close' | Out-Null }; exit $code }
function Stop-Helpers {
  Get-CimInstance Win32_Process -Filter "Name='powershell.exe' OR Name='pwsh.exe'" |
    Where-Object { $_.CommandLine -match '-File "?[^"]*\\pc-focus-helper\.ps1' -and $_.ProcessId -ne $PID } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
}
# "http://192.168.1.20/" -> "192.168.1.20"
function Clean-Address([string]$a) { (($a -replace '^\s*https?://', '') -replace '[/:].*$', '').Trim() }
# ok, token (refused) or offline
function Test-Remote([string]$a, [string]$t) {
  try {
    $null = Invoke-WebRequest -Uri "http://${a}:10778/log" -Headers @{ 'X-Agent-Token' = $t } -TimeoutSec 5 -UseBasicParsing
    return 'ok'
  } catch {
    if ($_.Exception.Response -and [int]$_.Exception.Response.StatusCode -eq 403) { return 'token' }
    return 'offline'
  }
}

if ($Uninstall) {
  Unregister-ScheduledTask -TaskName $task -Confirm:$false -ErrorAction SilentlyContinue
  Stop-Helpers
  Remove-Item $dir -Recurse -Force -ErrorAction SilentlyContinue
  Write-Host 'Removed the PC helper.'
  Finish 0
}

$src = Join-Path $PSScriptRoot 'pc-focus-helper.ps1'
if (-not (Test-Path $src)) { Write-Host 'pc-focus-helper.ps1 is missing. Unzip the whole download first, then run this again.'; Finish 1 }

# Settings from the last installation; before 1.9 they were written into the helper itself.
$old = @{ Remote = ''; Token = ''; NoDrag = $false; NoRing = $false; Key = '' }
if (Test-Path $settingsFile) {
  try { $s = Get-Content $settingsFile -Raw | ConvertFrom-Json; $old.Remote = "$($s.Remote)"; $old.Token = "$($s.Token)"; $old.NoDrag = [bool]$s.NoDrag; $old.NoRing = [bool]$s.NoRing; $old.Key = "$($s.Key)" } catch {}
} elseif (Test-Path $helper) {
  $text = Get-Content $helper -Raw
  if ($text -match '\$Remote\s*=\s*"([^"]+)"' -and $Matches[1] -ne 'REMOTE_IP') { $old.Remote = $Matches[1] }
  if ($text -match '\$Token\s*=\s*"([^"]+)"' -and $Matches[1] -ne 'AGENT_TOKEN') { $old.Token = $Matches[1] }
}
if (-not $PSBoundParameters.ContainsKey('NoDrag')) { $NoDrag = $old.NoDrag }
if (-not $NoRing) { $NoRing = $old.NoRing -and -not $Ring }
# The code is the token, and after the dash the key for Wi-Fi.
$Key = $old.Key; $newKey = $false
function Split-Code { if ($script:Token -match '^\s*([^\s-]+)-([0-9a-fA-F]{32})\s*$') { $script:Token = $Matches[1]; $script:Key = $Matches[2].ToLower(); $script:newKey = $true } }
$askRemote = -not $Remote; $askToken = -not $Token
if ($askRemote) { $Remote = $old.Remote }
if ($askToken) { $Token = $old.Token }
$known = $Remote -and $Token
Split-Code
if ($known -and ($askRemote -or $askToken)) {
  Write-Host 'Updating with your saved settings.'
  if (-not $Quiet -and $askToken -and -not $Key) {
    Write-Host "`nNew: the trackpad can also work over Wi-Fi. For that, paste the helper code from the end of the integration's setup."
    $in = Read-Host 'Helper code (Enter = no Wi-Fi)'; if ($in.Trim()) { $Token = $in; Split-Code; if (-not $newKey) { Write-Host 'That is not the whole code.'; $Token = $old.Token } }
  }
}

while ($true) {
  if (-not $Quiet -and -not $known) {
    if ($askRemote) {
      Write-Host "`nYour remote's address: the one you open the web configurator with, e.g. 192.168.1.20"
      $hint = if ($Remote) { " [$Remote]" } else { '' }
      $in = Read-Host "Remote address$hint"; if ($in.Trim()) { $Remote = $in }
    }
    if ($askToken) {
      Write-Host "`nThe helper code: shown at the end of the integration's setup."
      $hint = if ($Token) { ' [Enter keeps the last one]' } else { '' }
      $in = Read-Host "Helper code$hint"; if ($in.Trim()) { $Token = $in; Split-Code }
    }
  }
  $Remote = Clean-Address $Remote; $Token = $Token.Trim()
  if (-not $Remote -or -not $Token) { Write-Host 'Both the address and the code are needed.'; if ($Quiet) { exit 1 }; $known = $false; continue }
  Write-Host "`nChecking $Remote ..."
  $r = Test-Remote $Remote $Token
  if ($r -eq 'ok') { Write-Host 'The remote answers and accepts the code.'; break }
  if ($r -eq 'token') { Write-Host 'The remote answers, but does not accept this code.'; if ($Quiet) { exit 1 } }
  else {
    Write-Host 'No answer. Pick the remote up to wake it, and check the address.'
    if ($Quiet) { break }                                       # it may just be asleep
    if ((Read-Host 'Try again? (y = again, i = install anyway)') -match '^\s*i') { break }
  }
  $known = $false
}

if (-not $Quiet -and -not $known -and -not $NoDrag -and -not $NoRing -and -not $Ring) {
  $NoRing = (Read-Host "`nShow a ring round the mouse pointer while you hold a finger on the trackpad? (Y/n)") -match '^\s*n'
}

if (-not $Quiet -and -not $Key -and -not $NoWifi -and -not $newKey) {
  Write-Host "`nWi-Fi stays off: for that, the code has to be the long one, with a dash in it, from the last page of the"
  Write-Host "integration's setup (web configurator > Integrations > PC Trackpad > Start setup). Run this again when you have it."
}
# Typing for the remote is a bigger step than the rest, so it is only on after a yes.
if ($NoWifi) { $Key = '' }
elseif ($Wifi) {
  if (-not $Key) { Write-Host 'Wi-Fi needs the whole helper code from the end of the integration''s setup, so it stays off.' }
}
elseif ($newKey -and -not $old.Key) {
  if ($Quiet) { $Key = '' }
  else {
    Write-Host "`nWi-Fi: the remote can move the pointer and type through this helper, encrypted, instead of over Bluetooth."
    if ((Read-Host 'Allow that? (y/N)') -notmatch '^\s*(y|j)') { $Key = '' }
  }
}

New-Item -ItemType Directory -Force -Path $dir | Out-Null
Copy-Item $src $helper -Force
Unblock-File $helper -ErrorAction SilentlyContinue
@{ Remote = $Remote; Token = $Token; NoDrag = [bool]$NoDrag; NoRing = [bool]$NoRing; Key = $Key } | ConvertTo-Json | Set-Content -Path $settingsFile -Encoding UTF8
# wscript runs PowerShell with window style 0, so nothing flashes up at sign-in.
$vbs = Join-Path $dir 'start-hidden.vbs'
$cmd = 'powershell.exe -NoProfile -ExecutionPolicy Bypass -File ""' + $helper + '""'
Set-Content -Path $vbs -Encoding Unicode -Value ('CreateObject("WScript.Shell").Run "' + $cmd + '", 0, False')

$action   = New-ScheduledTaskAction -Execute 'wscript.exe' -Argument ('"' + $vbs + '"')
$me       = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name    # DOMAIN\user, also when env vars are missing
$trigger  = New-ScheduledTaskTrigger -AtLogOn -User $me
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew
$principal = New-ScheduledTaskPrincipal -UserId $me -LogonType Interactive -RunLevel Limited
Register-ScheduledTask -TaskName $task -Action $action -Trigger $trigger -Settings $settings -Principal $principal `
  -Description 'Tells the PC Trackpad integration on the Unfolded Circle remote when a text field has the focus, holds the mouse button for drags and, if allowed, moves the pointer and types over Wi-Fi.' -Force | Out-Null

Stop-Helpers
Start-ScheduledTask -TaskName $task
$running = $false
for ($i = 0; $i -lt 10 -and -not $running; $i++) {
  Start-Sleep -Seconds 1
  $running = [bool](Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" | Where-Object { $_.CommandLine -match '-File "?[^"]*\\pc-focus-helper\.ps1' })
}
if ($running) { Write-Host "`nDone. The helper is running and starts by itself whenever you sign in." }
else { Write-Host "`nInstalled, but the helper isn't running yet. Sign out and in again; if that doesn't help, see the README." }
if ($Key) { Write-Host 'Wi-Fi is allowed. Switch to it on the remote: Settings > Connection > Wi-Fi.' }
Write-Host 'To remove it, open Uninstall.cmd.'
Finish 0
