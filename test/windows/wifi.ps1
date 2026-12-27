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
function Helper([string[]]$more) { Start-Process powershell.exe -ArgumentList (@('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "`"$helper`"", '-Remote', '127.0.0.1', '-Port', '10779', '-Token', 'x', '-NoRing') + $more) -PassThru -WindowStyle Hidden -RedirectStandardOutput "$env:TEMP\wifi-helper.txt" }
$p = $null
try {
  Start-Sleep 2
  $p = Helper @(); Start-Sleep 6; Check ((Ask 'on') -eq 'false') 'without a key it does not connect'; Stop-Process $p.Id -Force
  $p = Helper @('-Key', ('ff' * 16)); Start-Sleep 6; Check ((Ask 'on') -eq 'false') 'with another key it is refused'; Stop-Process $p.Id -Force
  $p = Helper @('-Key', $key); for ($i = 0; $i -lt 40 -and (Ask 'on') -ne 'true'; $i++) { Start-Sleep -Milliseconds 500 }
  Check ((Ask 'on') -eq 'true') 'with the key it connects'
  $f = New-Object Windows.Forms.Form; $f.TopMost = $true; $f.StartPosition = 'Manual'; $f.Location = New-Object Drawing.Point 200, 200; $f.Size = New-Object Drawing.Size 500, 300
  $t = New-Object Windows.Forms.RichTextBox; $t.Dock = 'Fill'; $t.ShortcutsEnabled = $true; $f.Controls.Add($t); $script:clicks = 0; $script:rights = 0; $script:wheel = 0
  $t.ContextMenuStrip = New-Object Windows.Forms.ContextMenuStrip; $t.add_MouseDown({ if ($_.Button -eq 'Left') { $script:clicks++ } else { $script:rights++ } }); $t.add_MouseWheel({ $script:wheel += $_.Delta })
  $f.Show(); Pump 500; [Windows.Forms.Cursor]::Position = New-Object Drawing.Point 400, 330; Pump 200
  $r = Do2 'c 1'; Check ($r -eq 'ok' -and $clicks -eq 1) "a click lands ($r, $clicks)"
  $null = Do2 'c 2'; Check ($rights -eq 1) 'a right-click lands'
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
  Pump 1500; $n = [int](Ask 'carets'); Pump 1000; Check ($box.IsKeyboardFocused -and $n -gt 0 -and [int](Ask 'carets') -eq $n) "a field is told once ($n)"
  $null = Ask 'look'; Pump 1200; $c = [int](Ask 'carets'); Check ($c -eq $n + 1) "again when asked, with the pointer in it ($c)"
  [Windows.Forms.Cursor]::Position = $at; Pump 200; $null = Ask 'look'; Pump 1200; $c = [int](Ask 'carets'); Check ($c -eq $n + 1) "not with the pointer beside it ($c)"
  $f.Controls.Remove($one); $t.Focus() | Out-Null; Pump 300
  $r = Do2 ('u ' + (($want.ToCharArray() | ForEach-Object { '{0:x}' -f [int]$_ }) -join ' ')); Check ($t.Text -eq $want) "types any character ($r, $($t.Text.Length) of $($want.Length))"
  $null = Do2 'k 1d 1e'; Check ($t.SelectionLength -eq $want.Length) 'Ctrl A'
  $null = Do2 'k 2a 23'; $null = Do2 'k 17'; Check ($t.Text -ceq 'Hi') "keys by their position ($($t.Text))"
  $null = Do2 'k e'; Check ($t.Text -ceq 'H') 'Backspace'
  $null = Do2 'k e047'; $null = Do2 'k e053'; Check ($t.Text -eq '') 'Home and Delete'
  $null = Do2 'k 1d 2a 1e'; Check ([Windows.Forms.Control]::ModifierKeys -eq 'None') 'no key stays held'
  Write-Host ('     ' + (Ask 'time'))
} finally { if ($p) { Stop-Process $p.Id -Force -ErrorAction SilentlyContinue }; Stop-Process $node.Id -Force -ErrorAction SilentlyContinue; Get-Content "$env:TEMP\wifi-node.txt", "$env:TEMP\wifi-helper.txt" -ErrorAction SilentlyContinue }
if ($bad) { exit 1 }
