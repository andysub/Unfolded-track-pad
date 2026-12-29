# The helper's list of apps, opening them and bringing them to the front. Sleep itself can't be tested here, only that -NoSleep refuses it.
$ErrorActionPreference = 'Stop'
$bad = $false
function Check($ok, $what) { if ($ok) { Write-Host "ok   $what" } else { Write-Host "FAIL $what"; $script:bad = $true } }
function Ask([string]$path) { (Invoke-WebRequest "http://127.0.0.1:10779/$path" -UseBasicParsing -TimeoutSec 10).Content }
function Soon($what, [int]$s = 20) { for ($i = 0; $i -lt $s * 4; $i++) { if (& $what) { return $true }; Start-Sleep -Milliseconds 250 }; $false }
function Job([string]$what, [string]$app) { $null = Ask ("job?what=$what&app=" + [uri]::EscapeDataString($app)); $null = Soon { Ask 'did' } 12; Ask 'did' }
Add-Type -Namespace T -Name W -MemberDefinition '[DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow(); [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint p); [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int n);'
function InFront { $p = [uint32]0; $null = [T.W]::GetWindowThreadProcessId([T.W]::GetForegroundWindow(), [ref]$p); (Get-Process -Id $p -ErrorAction SilentlyContinue).ProcessName }
$apps = Join-Path $env:APPDATA 'PC Trackpad\Apps'; New-Item -ItemType Directory -Force $apps | Out-Null
$name = 'Caf' + [char]0xe9 + ' Editor'; $sh = New-Object -ComObject WScript.Shell
function Link([string]$n, [string]$target, [string]$more) { $l = $sh.CreateShortcut((Join-Path $apps "$n.lnk")); $l.TargetPath = $target; $l.Arguments = $more; $l.Save() }
Link 'Editor' "$env:SystemRoot\System32\charmap.exe" ''; Rename-Item (Join-Path $apps 'Editor.lnk') "$name.lnk"
Link 'Other' "$env:SystemRoot\System32\msinfo32.exe" ''
Set-Content (Join-Path $apps 'notes.txt') 'not an app'
$node = Start-Process node -ArgumentList "`"$PSScriptRoot\wifi-remote.js`"" -PassThru -WindowStyle Hidden
$helper = Join-Path $PSScriptRoot '..\..\tools\pc-focus-helper.ps1'
function Helper([string[]]$more) { Start-Process powershell.exe -ArgumentList (@('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "`"$helper`"", '-Remote', '127.0.0.1', '-Port', '10779', '-Key', '00112233445566778899aabbccddeeff', '-NoRing') + $more) -PassThru -WindowStyle Hidden -RedirectStandardOutput "$env:TEMP\apps-helper.txt" -RedirectStandardError "$env:TEMP\apps-helper-err.txt" }
$p = $null
try {
  Start-Sleep 2; $p = Helper @()
  Check (Soon { Ask 'about' } 40) 'the helper says what is on the PC'
  $a = Ask 'about' | ConvertFrom-Json
  Check (@($a.apps)[0] -ceq $name -and @($a.apps)[1] -ceq 'Other' -and @($a.apps) -notcontains 'notes') "the apps ($(@($a.apps) -join ', '))"
  Check (@($a.macs).Count -ge 1 -and @($a.macs)[0] -match '^[0-9a-f]{12}$') "a network card that can be woken ($(@($a.macs).Count))"
  Check ($a.sleep -eq $true) 'sleep is offered'
  $r = Job 'app' $name; Check ($r -eq 'opened') "opens an app ($r)"
  Check (Soon { (InFront) -eq 'charmap' }) "which comes to the front ($(InFront))"
  $r = Job 'app' 'Other'; Check ($r -eq 'opened' -and (Soon { (InFront) -eq 'msinfo32' })) "another one in front of it ($r, $(InFront))"
  $null = [T.W]::ShowWindow((Get-Process charmap).MainWindowHandle, 6); Start-Sleep 1
  $r = Job 'app' $name; Check ($r -eq 'front' -and (InFront) -eq 'charmap') "one that is running comes back to the front ($r, $(InFront))"
  Check (@(Get-Process charmap).Count -eq 1) 'and is not started twice'
  $r = Job 'app' 'cmd.exe'; Check ($r -eq 'gone') "nothing that isn't on the list ($r)"
  Remove-Item (Join-Path $apps 'Other.lnk'); Check (Soon { @((Ask 'about' | ConvertFrom-Json).apps) -notcontains 'Other' }) 'a change of the list is told'
  Stop-Process $p.Id -Force; $null = Ask 'job'; $p = Helper @('-NoSleep')
  Check (Soon { (Ask 'about' | ConvertFrom-Json).sleep -eq $false } 40) 'with -NoSleep it offers no sleep'
  Check (@((Ask 'about' | ConvertFrom-Json).macs).Count -eq 0) 'and no address to wake it'
  $null = Ask 'job?what=sleep&app='; Start-Sleep 4; Check (-not (Ask 'did')) 'and ignores it when asked'
} finally {
  if ($p) { Stop-Process $p.Id -Force -ErrorAction SilentlyContinue }; Stop-Process $node.Id -Force -ErrorAction SilentlyContinue
  Get-Process charmap, msinfo32 -ErrorAction SilentlyContinue | Stop-Process -Force
  Get-Content "$env:TEMP\apps-helper.txt", "$env:TEMP\apps-helper-err.txt" -ErrorAction SilentlyContinue
  Remove-Item (Split-Path $apps) -Recurse -Force -ErrorAction SilentlyContinue
}
if ($bad) { exit 1 }
