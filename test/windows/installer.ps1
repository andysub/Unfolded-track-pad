# Installs, updates and removes the PC helper against a small stand-in for the integration.
# For a throw-away machine: it registers and removes the real scheduled task.
$ErrorActionPreference = 'Stop'
$tools = Join-Path $PSScriptRoot '..\..\tools'; $dir = Join-Path $env:LOCALAPPDATA 'PC Trackpad'
$node = Start-Process node -ArgumentList "`"$PSScriptRoot\wifi-remote.js`"", '10778' -PassThru -WindowStyle Hidden
$key = '00112233445566778899aabbccddeeff'; $code = "token-$key"
function Ask([string]$path) { try { (Invoke-WebRequest "http://127.0.0.1:10778/$path" -UseBasicParsing -TimeoutSec 5).Content } catch { '' } }
function Saved([string]$d = $dir) { Get-Content "$d\settings.json" -Raw | ConvertFrom-Json }
function Run([string[]]$a, [string]$file = 'Install.cmd') { & cmd /c (Join-Path $tools $file) -Quiet @a | Out-Host; $LASTEXITCODE }
function Check($ok, $what) { if ($ok) { Write-Host "ok   $what" } else { Write-Host "FAIL $what"; $script:bad = $true } }
function Helpers { @(Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" | Where-Object { $_.CommandLine -match '-File "?[^"]*\\pc-focus-helper\.ps1' }) }
# up to 20 s: the helper starts slowly on a busy machine
function Soon($what) { for ($i = 0; $i -lt 80; $i++) { if (& $what) { return $true }; Start-Sleep -Milliseconds 250 }; $false }
$bad = $false
try {
  Start-Sleep 2
  Check ((Run @()) -eq 1) 'without settings it stops'
  Check ((Run @('-Remote', '127.0.0.1', '-Token', ('token-' + 'f' * 32))) -eq 1) 'a wrong code is noticed'
  Check ((Run @('-Remote', '127.0.0.1', '-Token', 'token')) -eq 1) 'and half a code'
  Check (-not (Test-Path $dir)) 'nothing installed so far'
  Check ((Run @('-Remote', 'http://127.0.0.1/', '-Token', $code)) -eq 0) 'installs; the address may be a link'
  $s = Saved; Check ($s.Remote -eq '127.0.0.1' -and $s.Key -eq $key -and -not $s.NoDrag -and -not $s.Wifi) 'settings saved, Wi-Fi control off without a yes'
  Check (Soon { (Ask 'on') -eq 'true' }) 'the helper talks to the integration'
  Check ((Ask 'control') -eq 'false') 'and says that it may not type'
  $null = Ask 'want?ring=2'; Check (Soon { (Ask 'have' | ConvertFrom-Json).ring -eq 2 }) 'and shows the ring it is told to'; $null = Ask 'want'
  $first = @(Helpers)[0].ProcessId
  Check ((Run @()) -eq 0) 'updates without asking again'
  $h = @(Helpers); Check ($first -and $h.Count -eq 1 -and $h[0].ProcessId -ne $first) 'one new helper instead of the old one'
  Check ((Run @('-Wifi')) -eq 0 -and (Saved).Wifi) 'allows Wi-Fi control'
  Check (Soon { (Ask 'control') -eq 'true' }) 'and the helper says so'
  $null = Run @(); Check ((Saved).Wifi) 'an update keeps it'
  Check ((Run @('-NoWifi', '-NoRing')) -eq 0) 'switches Wi-Fi control and the ring off'
  $s = Saved; Check ($s.Key -and -not $s.Wifi -and $s.NoRing) 'both are off, the key stays'
  $null = Run @('-Ring'); $s = Saved; Check (-not $s.Wifi -and -not $s.NoRing) 'the ring comes back, Wi-Fi stays off'
  # with administrator rights (this machine has them already, so Windows doesn't ask)
  $adm = Join-Path $env:ProgramFiles 'PC Trackpad'; $level = { "$((Get-ScheduledTask 'PC Trackpad focus helper').Principal.RunLevel)" }
  Check ((Run @('-Token', $code, '-Wifi') 'Install-Admin.cmd') -eq 0) 'installs with administrator rights'
  $s = Saved $adm
  Check ($s.Key -and $s.Wifi -and -not (Test-Path $dir)) 'settings moved to Program Files, nothing left in the user folder'
  Check ((& $level) -eq 'Highest') 'the task runs with the highest rights'
  Check (-not ((& icacls.exe $adm) -match 'BUILTIN\\Users|Authenticated Users|Everyone')) 'only administrators get at that folder'
  $h = @(Helpers); Check ($h.Count -eq 1 -and $h[0].CommandLine -like "*$adm*") 'one helper, from there'
  $n = [int](Ask 'comes'); Check (Soon { (Ask 'on') -eq 'true' }) 'and it talks to the integration'
  Check ((Run @()) -eq 0 -and (Test-Path "$adm\settings.json") -and (& $level) -eq 'Highest') 'an update keeps the rights'
  Check ((Run @('-NoAdmin')) -eq 0 -and -not (Test-Path $adm) -and (& $level) -eq 'Limited') 'and -NoAdmin gives them up'
  $s = Saved; Check ($s.Key -and $s.Wifi) 'with the settings back in the user folder'
  # settings from before 1.24
  @{ Remote = '127.0.0.1'; Token = 'good'; NoDrag = $false; Key = $key } | ConvertTo-Json | Set-Content "$dir\settings.json"
  Check ((Run @('-NoDrag')) -eq 0) 'updates an installation from before 1.24'
  $s = Saved; Check ($s.Key -eq $key -and $s.Wifi -and $s.NoDrag -and -not $s.Token) 'its settings were taken over, the token is gone, dragging off'
  Check (Soon { (Ask 'flags') -eq 'false' }) 'with -NoDrag it says that it holds no buttons'
  @{ Remote = '127.0.0.1'; Token = 'good'; Key = '' } | ConvertTo-Json | Set-Content "$dir\settings.json"; $h = @(Helpers)[0].ProcessId
  Check ((Run @()) -eq 1 -and @(Helpers)[0].ProcessId -eq $h) 'one without the key is left as it is until the code is there'
  Check ((Run @('-Token', $code)) -eq 0 -and (Saved).Key -and -not (Saved).Wifi) 'then it updates, and Wi-Fi control stays off'
  $null = Run @() 'Install-Admin.cmd'
  Check ((Run @() 'Uninstall.cmd') -eq 0) 'uninstalls'
  Check (-not (Test-Path $dir) -and -not (Test-Path $adm) -and @(Helpers).Count -eq 0 -and -not (Get-ScheduledTask 'PC Trackpad focus helper' -ErrorAction SilentlyContinue)) 'nothing left behind'
} finally { Stop-Process -Id $node.Id -Force -ErrorAction SilentlyContinue }
if ($bad) { exit 1 }
