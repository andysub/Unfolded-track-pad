# The helper's Wi-Fi part against the integration's own code, typing and clicking into a real window.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms, System.Drawing, PresentationFramework, PresentationCore, WindowsBase, WindowsFormsIntegration
$bad = $false
function Check($ok, $what) { if ($ok) { Write-Host "ok   $what" } else { Write-Host "FAIL $what"; $script:bad = $true } }
function Pump([int]$ms) { $e = (Get-Date).AddMilliseconds($ms); while ((Get-Date) -lt $e) { [Windows.Forms.Application]::DoEvents(); Start-Sleep -Milliseconds 10 } }
function Ask([string]$path) { (Invoke-WebRequest "http://127.0.0.1:10779/$path" -UseBasicParsing -TimeoutSec 10).Content }
function Do2([string]$m) { $r = Ask ('do?m=' + [uri]::EscapeDataString($m)); Pump 150; $r }
$helper = Join-Path $PSScriptRoot '..\..\tools\pc-focus-helper.ps1'; $key = '00112233445566778899aabbccddeeff'
$node = Start-Process node -ArgumentList "`"$PSScriptRoot\wifi-remote.js`"" -PassThru -WindowStyle Hidden -RedirectStandardOutput "$env:TEMP\wifi-node.txt"
function Helper([string[]]$more) { Start-Process powershell.exe -ArgumentList (@('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "`"$helper`"", '-Remote', '127.0.0.1', '-Port', '10779', '-NoRing') + $more) -PassThru -WindowStyle Hidden -RedirectStandardOutput "$env:TEMP\wifi-helper.txt" }
$p = $null
try {
  Start-Sleep 2
  $p = Helper @(); Start-Sleep 6; Check ((Ask 'on') -eq 'false' -and $p.HasExited) 'without a key it does not start'
  function Try-Code([string]$k, [string]$port) { $null = & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $helper -Remote 127.0.0.1 -Port $port -Key $k -NoRing -NoDrag -Check; $LASTEXITCODE }
  $c = @((Try-Code $key 10779), (Try-Code ('ff' * 16) 10779), (Try-Code $key 10780)); Check (($c -join ',') -eq '0,2,3') "the installer can tell a good code, a wrong one and nobody there ($c)"
  $p = Helper @('-Key', ('ff' * 16)); Start-Sleep 6; Check ((Ask 'on') -eq 'false') 'with another key it is refused'; Stop-Process $p.Id -Force
  $p = Helper @('-Key', $key, '-Wifi'); for ($i = 0; $i -lt 40 -and (Ask 'on') -ne 'true'; $i++) { Start-Sleep -Milliseconds 500 }
  Check ((Ask 'on') -eq 'true') 'with the key it connects'
  function Have([string]$what, $n) { for ($i = 0; $i -lt 40; $i++) { if ((Ask 'have' | ConvertFrom-Json).$what -eq $n) { return $true }; Pump 50 }; $false }
  $f = New-Object Windows.Forms.Form; $f.TopMost = $true; $f.StartPosition = 'Manual'; $f.Location = New-Object Drawing.Point 200, 200; $f.Size = New-Object Drawing.Size 500, 300
  $t = New-Object Windows.Forms.RichTextBox; $t.Dock = 'Fill'; $t.ShortcutsEnabled = $true; $f.Controls.Add($t); $script:clicks = 0; $script:rights = 0; $script:wheel = 0
  $t.ContextMenuStrip = New-Object Windows.Forms.ContextMenuStrip; $t.add_MouseDown({ if ($_.Button -eq 'Left') { $script:clicks++ } else { $script:rights++ } }); $t.add_MouseWheel({ $script:wheel += $_.Delta })
  $f.Show(); Pump 500; [Windows.Forms.Cursor]::Position = New-Object Drawing.Point 400, 330; Pump 200
  $r = Do2 'c 1'; Check ($r -eq 'ok' -and $clicks -eq 1) "a click lands ($r, $clicks)"
  $null = Do2 'c 2'; Check ($rights -eq 1) 'a right-click lands'
  $clicks = 0; $script:ups = 0; $t.add_MouseUp({ if ($_.Button -eq 'Left') { $script:ups++ } }); $null = Ask 'want?down=1'; $h = Have 'down' 1; Pump 300
  Check ($h -and $clicks -eq 1 -and $ups -eq 0) "the button goes down for a drag and stays down ($clicks, $ups)"
  Pump 6000; Check ($ups -eq 0) 'for as long as the remote says so'
  $null = Ask 'want?down=0'; $h = Have 'down' 0; Pump 200; Check ($h -and $ups -eq 1) "and comes up again ($ups)"
  $null = Do2 'w -2'; Check ($wheel -eq -240) "the wheel turns ($wheel)"
  $wheel = 0; $null = Do2 'f 30'; $null = Do2 'f 15'; Check ($wheel -eq 45) "and in small steps ($wheel)"
  $script:mods = ''; $t.add_MouseDown({ $script:mods = "$([Windows.Forms.Control]::ModifierKeys)" }); $r = Do2 'c 1 1d 2a'; Check ($mods -eq 'Shift, Control') "a click with Ctrl and Shift held ($r, $mods)"
  $null = Do2 'c 1'; Check ($mods -eq 'None') "which don't stay held ($mods)"
  $a = [Windows.Forms.Cursor]::Position; $null = Do2 'm 6 -4'; $b = [Windows.Forms.Cursor]::Position
  Check ($b.X -gt $a.X -and $b.Y -lt $a.Y) "the pointer moves ($($b.X - $a.X), $($b.Y - $a.Y))"
  $want = 'Gr' + [char]0xfc + 'ezi ' + [char]0x20ac + [char]0xc9 + [char]::ConvertFromUtf32(0x1f600)
  $box = New-Object Windows.Controls.TextBox; $one = New-Object Windows.Forms.Integration.ElementHost; $one.Child = $box; $one.Height = 40; $one.Dock = 'Top';     # tells Windows that it is a text field, as browsers do
  $f.Controls.Add($one); Pump 300
  $at = [Windows.Forms.Cursor]::Position; [Windows.Forms.Cursor]::Position = $one.PointToScreen((New-Object Drawing.Point 60, 20)); Pump 200; $null = Do2 'c 1'
  Pump 1500; $n = [int](Ask 'focuses'); Pump 1000; Check ($box.IsKeyboardFocused -and $n -gt 0 -and [int](Ask 'focuses') -eq $n) "a field is told once ($n)"
  $null = Ask 'look'; Pump 1200; $c = [int](Ask 'focuses'); Check ($c -eq $n + 1) "again when asked, with the pointer in it ($c)"
  [Windows.Forms.Cursor]::Position = $at; Pump 200; $null = Ask 'look'; Pump 1200; $c = [int](Ask 'focuses'); Check ($c -eq $n + 1) "not with the pointer beside it ($c)"
  $f.Controls.Remove($one); $t.Focus() | Out-Null; Pump 300
  $r = Do2 ('u ' + (($want.ToCharArray() | ForEach-Object { '{0:x}' -f [int]$_ }) -join ' ')); Check ($t.Text -eq $want) "types any character ($r, $($t.Text.Length) of $($want.Length))"
  $null = Do2 'k 1d 1e'; Check ($t.SelectionLength -eq $want.Length) 'Ctrl A'
  $null = Do2 'k 2a 23'; $null = Do2 'k 17'; Check ($t.Text -ceq 'Hi') "keys by their position ($($t.Text))"
  $null = Do2 'k e'; Check ($t.Text -ceq 'H') 'Backspace'
  $null = Do2 'k e047'; $null = Do2 'k e053'; Check ($t.Text -eq '') 'Home and Delete'
  $null = Do2 'k 1d 2a 1e'; Check ([Windows.Forms.Control]::ModifierKeys -eq 'None') 'no key stays held'
  Write-Host ('     ' + (Ask 'time'))
  # the button held when the remote disappears, then a helper that may not type
  $f.Activate(); [Windows.Forms.Cursor]::Position = New-Object Drawing.Point 400, 330; Pump 200; $ups = 0; $null = Ask 'want?down=1'; $null = Have 'down' 1; Stop-Process $node.Id -Force; Pump 6000
  Check ($ups -eq 1) "the remote is gone: the button is let go ($ups)"
  Stop-Process $p.Id -Force; $node = Start-Process node -ArgumentList "`"$PSScriptRoot\wifi-remote.js`"" -PassThru -WindowStyle Hidden; Start-Sleep 2
  $p = Helper @('-Key', $key); for ($i = 0; $i -lt 40 -and (Ask 'on') -ne 'true'; $i++) { Start-Sleep -Milliseconds 500 }
  $n = $clicks; $r = Do2 'c 1'; Check ((Ask 'on') -eq 'true' -and (Ask 'control') -eq 'false' -and $r -eq 'blocked' -and $clicks -eq $n) "without -Wifi it connects, but neither clicks nor types ($r)"
  $null = Ask 'want?down=1'; Check (Have 'down' 1) 'dragging works all the same'; $null = Ask 'want?down=0'; $null = Have 'down' 0
} finally { if ($p) { Stop-Process $p.Id -Force -ErrorAction SilentlyContinue }; Stop-Process $node.Id -Force -ErrorAction SilentlyContinue; Get-Content "$env:TEMP\wifi-node.txt", "$env:TEMP\wifi-helper.txt" -ErrorAction SilentlyContinue }
if ($bad) { exit 1 }
