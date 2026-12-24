# PC helper for the PC Trackpad: one-tap typing and click-and-drag (optional, Windows).
#
# 1. Watches which control has the keyboard focus on this PC (Windows UI Automation, 4 times a second)
#    and tells the integration on the remote whenever it changes. While a text field has the focus,
#    the trackpad shows its type bar, and one tap opens the remote's keyboard.
# 2. Holds the left or right mouse button while you drag on the trackpad, because the remote's Bluetooth can only
#    click. Pressing and releasing one of those two is all the remote can ask for: no typing, no
#    moving. It lets go by itself if the remote goes quiet for 4 seconds. -NoDrag turns it off.
#
# The token also opens the integration's log. Stop the script with Ctrl+C.
#
# Install it with Install.cmd. To watch it at work instead, run it in a window:
#   powershell -ExecutionPolicy Bypass -File pc-focus-helper.ps1 -Remote ADDRESS -Token TOKEN
param([string]$Remote, [string]$Token, [int]$Port = 10778, [switch]$NoDrag)
$settingsFile = Join-Path $PSScriptRoot 'settings.json'          # written by the installer
if (Test-Path $settingsFile) {
  $s = Get-Content $settingsFile -Raw | ConvertFrom-Json
  if (-not $Remote) { $Remote = $s.Remote }
  if (-not $Token) { $Token = $s.Token }
  if ($s.NoDrag) { $NoDrag = $true }
}
if (-not $Remote -or -not $Token) { Write-Host "The remote's address and the token are missing. Run Install.cmd, or use -Remote and -Token."; exit 1 }
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, System.Net.Http
$A = [System.Windows.Automation.AutomationElement]
$url = "http://${Remote}:${Port}/caret"
$last = ""
Write-Host "Watching the focused control. Reporting to $url  (Ctrl+C to stop)"

function Describe($e) {
  $c = $e.Current
  $ctype = $c.ControlType.ProgrammaticName -replace '^ControlType\.', ''
  $ro = $null
  try { $ro = $e.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern).Current.IsReadOnly } catch {}
  $hasText = $false
  try { $null = $e.GetCurrentPattern([System.Windows.Automation.TextPattern]::Pattern); $hasText = $true } catch {}
  # Text boxes are Edit controls; rich editors and web page text areas are often Documents with text.
  $editable = (($ctype -eq 'Edit') -and ($ro -ne $true)) -or
              (($ctype -eq 'Document') -and $hasText -and ($ro -ne $true)) -or
              (($ctype -eq 'ComboBox') -and ($ro -eq $false))
  $proc = ""
  try { $proc = (Get-Process -Id $c.ProcessId -ErrorAction Stop).ProcessName } catch {}
  [ordered]@{ editable = [bool]$editable; ctype = $ctype; name = [string]$c.Name; cls = [string]$c.ClassName; proc = $proc }
}

function Report-Focus {
  $e = $A::FocusedElement
  if (-not $e) { return }
  $d = Describe $e
  $key = "$($d.editable)|$($d.ctype)|$($d.name)|$($d.proc)"
  if ($key -eq $script:last) { return }
  $script:last = $key
  $mark = if ($d.editable) { "TEXT " } else { "     " }
  Write-Host ("{0} {1,-10} {2,-14} {3}" -f $mark, $d.ctype, $d.proc, $d.name)
  try {
    Invoke-RestMethod -Uri $url -Method Post -TimeoutSec 2 -ContentType 'application/json' `
      -Headers @{ 'X-Agent-Token' = $Token } -Body ($d | ConvertTo-Json -Compress) | Out-Null
  } catch { Write-Host "   (remote not reachable: $($_.Exception.Message))" }
}

# ---- drag: one request stays open at the integration and is answered when the button should change
$script:down = 0                                             # 0 = nothing held, 1 = left, 2 = right button
$poll = $null; $retryAt = [DateTime]::MinValue; $heard = [DateTime]::UtcNow
if (-not $NoDrag) {
  Add-Type -Namespace PcTrackpad -Name Mouse -MemberDefinition '[DllImport("user32.dll")] public static extern void mouse_event(uint flags, uint dx, uint dy, uint data, System.UIntPtr extra);'
  $http = New-Object System.Net.Http.HttpClient
  $http.Timeout = [TimeSpan]::FromSeconds(11)
  $http.DefaultRequestHeaders.Add('X-Agent-Token', $Token)
}
function Set-Button([int]$want) {
  if ($want -eq $script:down) { return }
  $none = [UIntPtr]::Zero
  if ($script:down -eq 1) { [PcTrackpad.Mouse]::mouse_event(4, 0, 0, 0, $none) }       # left up
  if ($script:down -eq 2) { [PcTrackpad.Mouse]::mouse_event(16, 0, 0, 0, $none) }      # right up
  if ($want -eq 1) { [PcTrackpad.Mouse]::mouse_event(2, 0, 0, 0, $none) }              # left down
  if ($want -eq 2) { [PcTrackpad.Mouse]::mouse_event(8, 0, 0, 0, $none) }              # right down
  $script:down = $want
  Write-Host $(if ($want -eq 2) { "DRAG  right button held" } elseif ($want) { "DRAG  button held" } else { "DRAG  button released" })
}

$nextFocus = [DateTime]::UtcNow
try {
  while ($true) {
    $now = [DateTime]::UtcNow
    if (-not $NoDrag) {
      if ($script:down -and ($now - $heard).TotalSeconds -gt 4) { Set-Button 0 }
      if ($poll -and $poll.IsCompleted) {
        if ($poll.Status -eq 'RanToCompletion') {
          $heard = $now
          try {
            $r = $poll.Result | ConvertFrom-Json
            Set-Button $(if (-not $r.down) { 0 } elseif ($r.right) { 2 } else { 1 })
          } catch {}
        } else {
          # remote asleep, or an integration older than 1.8: let go and try again later
          $null = $poll.Exception; Set-Button 0; $retryAt = $now.AddSeconds(3)
        }
        $poll = $null
      }
      if (-not $poll -and $now -ge $retryAt) {
        $poll = $http.GetStringAsync("http://${Remote}:${Port}/button?have=$($script:down)&v=2")
      }
    }
    if ($now -ge $nextFocus) {
      try { Report-Focus } catch {}
      $nextFocus = [DateTime]::UtcNow.AddMilliseconds(250)
    }
    # Wait for the next look at the focus, but answer the button straight away.
    $ms = [int][Math]::Max(1, ($nextFocus - [DateTime]::UtcNow).TotalMilliseconds)
    if ($poll) { try { $null = $poll.Wait($ms) } catch {} } else { Start-Sleep -Milliseconds $ms }
  }
} finally { if (-not $NoDrag) { Set-Button 0 } }
