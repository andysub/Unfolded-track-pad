# PC focus helper for the PC Trackpad keyboard lab (optional, Windows).
#
# Watches which control has the keyboard focus on this PC (Windows UI Automation, 4 times a second)
# and tells the integration on the remote whenever it changes. With "Auto-pop" on in the Keyboard
# Lab, focusing a text field on the PC brings up the remote's keyboard.
#
# The token only lets this script report the focused control and open / focus the keyboard view on
# the remote. It can't type, click or change anything. Stop the script with Ctrl+C.
#
# Run: right-click > Run with PowerShell, or:  powershell -ExecutionPolicy Bypass -File pc-focus-helper.ps1
param(
  [string]$Remote = "REMOTE_IP",
  [string]$Token  = "AGENT_TOKEN"
)
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$A = [System.Windows.Automation.AutomationElement]
$url = "http://${Remote}:10778/caret"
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

while ($true) {
  try {
    $e = $A::FocusedElement
    if ($e) {
      $d = Describe $e
      $key = "$($d.editable)|$($d.ctype)|$($d.name)|$($d.proc)"
      if ($key -ne $last) {
        $last = $key
        $mark = if ($d.editable) { "TEXT " } else { "     " }
        Write-Host ("{0} {1,-10} {2,-14} {3}" -f $mark, $d.ctype, $d.proc, $d.name)
        try {
          Invoke-RestMethod -Uri $url -Method Post -TimeoutSec 2 -ContentType 'application/json' `
            -Headers @{ 'X-Agent-Token' = $Token } -Body ($d | ConvertTo-Json -Compress) | Out-Null
        } catch { Write-Host "   (remote not reachable: $($_.Exception.Message))" }
      }
    }
  } catch {}
  Start-Sleep -Milliseconds 250
}
