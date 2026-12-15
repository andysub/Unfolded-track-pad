# Installs the PC focus helper so it starts hidden whenever you sign in to Windows.
#
# Put this file next to your filled-in pc-focus-helper.ps1 (with your remote's address and token)
# and run it: right-click > Run with PowerShell. No administrator rights needed.
#
#   -Uninstall   stops the helper and removes it again.
#
# What it does: copies the helper to %LOCALAPPDATA%\PC Trackpad, adds a small launcher that runs it
# without a window, registers a scheduled task "PC Trackpad focus helper" for your user at sign-in,
# stops any helper window that is already running, and starts the hidden one now.
param([switch]$Uninstall)
$ErrorActionPreference = 'Stop'
$task = 'PC Trackpad focus helper'
$dir  = Join-Path $env:LOCALAPPDATA 'PC Trackpad'

function Stop-Helpers {
  Get-CimInstance Win32_Process -Filter "Name='powershell.exe' OR Name='pwsh.exe'" |
    Where-Object { $_.CommandLine -match 'pc-focus-helper' -and $_.ProcessId -ne $PID } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
}

if ($Uninstall) {
  Unregister-ScheduledTask -TaskName $task -Confirm:$false -ErrorAction SilentlyContinue
  Stop-Helpers
  Remove-Item $dir -Recurse -Force -ErrorAction SilentlyContinue
  Write-Host "Removed the PC focus helper."
  Read-Host "Press Enter to close"; exit
}

$src = Join-Path $PSScriptRoot 'pc-focus-helper.ps1'
if (-not (Test-Path $src)) { Write-Host "pc-focus-helper.ps1 not found next to this script."; Read-Host "Press Enter to close"; exit 1 }
if ((Get-Content $src -Raw) -match '"REMOTE_IP"|"AGENT_TOKEN"') {
  Write-Host "Fill in your remote's address and the helper token in pc-focus-helper.ps1 first."; Read-Host "Press Enter to close"; exit 1
}

New-Item -ItemType Directory -Force -Path $dir | Out-Null
Copy-Item $src (Join-Path $dir 'pc-focus-helper.ps1') -Force
# wscript runs PowerShell with window style 0, so nothing flashes up at sign-in.
$vbs = Join-Path $dir 'start-hidden.vbs'
$cmd = 'powershell.exe -NoProfile -ExecutionPolicy Bypass -File ""' + (Join-Path $dir 'pc-focus-helper.ps1') + '""'
Set-Content -Path $vbs -Encoding ASCII -Value ('CreateObject("WScript.Shell").Run "' + $cmd + '", 0, False')

$action   = New-ScheduledTaskAction -Execute 'wscript.exe' -Argument ('"' + $vbs + '"')
$me       = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name    # DOMAIN\user, also when env vars are missing
$trigger  = New-ScheduledTaskTrigger -AtLogOn -User $me
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew
$principal = New-ScheduledTaskPrincipal -UserId $me -LogonType Interactive -RunLevel Limited
Register-ScheduledTask -TaskName $task -Action $action -Trigger $trigger -Settings $settings -Principal $principal `
  -Description 'Tells the PC Trackpad integration on the Unfolded Circle remote when a text field has the focus.' -Force | Out-Null

Stop-Helpers
Start-ScheduledTask -TaskName $task
Start-Sleep -Seconds 2
$running = Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" | Where-Object { $_.CommandLine -match 'pc-focus-helper' }
Write-Host ("Installed. The helper starts hidden at every sign-in. Running now: {0}" -f [bool]$running)
Write-Host "To remove it: run this script with -Uninstall."
Read-Host "Press Enter to close"
