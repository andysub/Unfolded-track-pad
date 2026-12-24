# Plays the ring's demo and looks at the screen: every colour shows round the pointer, clicks and focus are left alone.
param([string]$Out)
$ErrorActionPreference = 'Stop'
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System; using System.Drawing; using System.Runtime.InteropServices;
public static class Scr {
  [StructLayout(LayoutKind.Sequential)] public struct P { public int X, Y; }
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(P p);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  public static uint Under(int x, int y) { uint pid; GetWindowThreadProcessId(WindowFromPoint(new P { X = x, Y = y }), out pid); return pid; }
  public static Bitmap Grab(int x, int y, int r) { var b = new Bitmap(2 * r, 2 * r); using (var g = Graphics.FromImage(b)) g.CopyFromScreen(x - r, y - r, 0, 0, b.Size); return b; }
}
'@
$x = 400; $y = 300; $null = [Scr]::SetCursorPos($x, $y); $fore = [Scr]::GetForegroundWindow()
$helper = Join-Path $PSScriptRoot '..\..\tools\pc-focus-helper.ps1'
$p = Start-Process powershell.exe -ArgumentList '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "`"$helper`"", '-Demo' -PassThru -WindowStyle Hidden -RedirectStandardOutput "$env:TEMP\ring.out"
$colours = @{ amber = @(245, 176, 65); violet = @(167, 139, 250); green = @(60, 207, 122) }; $seen = @{}; $shots = @(); $caught = $false; $moved = $false
$end = (Get-Date).AddSeconds(40)
while (-not $p.HasExited -and (Get-Date) -lt $end) {
  $b = [Scr]::Grab($x, $y, 40); $now = @()
  for ($a = 0; $a -lt 360; $a += 6) {
    $c = $b.GetPixel(40 + [int][Math]::Round(25 * [Math]::Sin($a * [Math]::PI / 180)), 40 - [int][Math]::Round(25 * [Math]::Cos($a * [Math]::PI / 180)))
    foreach ($n in $colours.Keys) { $q = $colours[$n]; if ([Math]::Abs($c.R - $q[0]) + [Math]::Abs($c.G - $q[1]) + [Math]::Abs($c.B - $q[2]) -lt 24) { $now += $n } }
  }
  if ($now) { foreach ($n in $now) { $seen[$n] = 1 }; $shots += $b; if ([Scr]::Under($x + 25, $y) -eq $p.Id) { $caught = $true } }
  if ([Scr]::GetForegroundWindow() -ne $fore) { $moved = $true }
  Start-Sleep -Milliseconds 120
}
$bad = $false
function Check($ok, $what) { if ($ok) { Write-Host "ok   $what" } else { Write-Host "FAIL $what"; $script:bad = $true } }
Get-Content "$env:TEMP\ring.out"
foreach ($n in 'amber', 'violet', 'green') { Check $seen[$n] "the ring turns $n" }
Check (-not $caught) 'clicks go through it'
Check (-not $moved) 'it does not take the focus'
$b = [Scr]::Grab($x, $y, 40); $left = $b.GetPixel(65, 40); $q = $colours.green
Check ([Math]::Abs($left.R - $q[0]) + [Math]::Abs($left.G - $q[1]) -gt 24) 'it is gone afterwards'
if ($Out -and $shots) {
  $n = $shots.Count; $sheet = New-Object System.Drawing.Bitmap (80 * [Math]::Min($n, 12)), (80 * [Math]::Ceiling($n / 12)); $g = [System.Drawing.Graphics]::FromImage($sheet)
  for ($i = 0; $i -lt $n; $i++) { $g.DrawImage($shots[$i], 80 * ($i % 12), 80 * [Math]::Floor($i / 12), 80, 80) }
  $ms = New-Object IO.MemoryStream; $sheet.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png); $t = [Convert]::ToBase64String($ms.ToArray())
  for ($i = 0; $i -lt $t.Length; $i += 4000) { Write-Host ("SHOT:" + $t.Substring($i, [Math]::Min(4000, $t.Length - $i))) }
}
if ($bad) { exit 1 }
