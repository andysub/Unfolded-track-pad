# Checks the character tables in src/keymap.js against the keyboard layouts of Windows itself.
#   -Keymap file.json   {layout: {character: [key commands]}} as printed by test/windows/export.js
#   -Dump   file.json   also writes what every key gives in every layout
# Meant for a throw-away machine (GitHub's Windows runner): it loads keyboard layouts.
param([string]$Keymap, [string]$Dump)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type -TypeDefinition @'
using System; using System.Text; using System.Runtime.InteropServices;
public static class Kb {
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern IntPtr LoadKeyboardLayoutW(string id, uint flags);
  [DllImport("user32.dll")] static extern uint MapVirtualKeyExW(uint code, uint type, IntPtr hkl);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int ToUnicodeEx(uint vk, uint sc, byte[] state, [Out] char[] buf, int size, uint flags, IntPtr hkl);
  static IntPtr hkl;
  public static void Load(string id) { hkl = LoadKeyboardLayoutW(id, 0x80); if (hkl == IntPtr.Zero) throw new Exception("layout " + id); Clear(); }
  public static uint Vk(uint sc) { return MapVirtualKeyExW(sc, 3, hkl); }
  public static int Dead;
  // what one key press adds; Dead is set when it waits for the next key
  public static string Press(uint sc, bool shift, bool altgr) {
    var st = new byte[256]; if (shift) st[0x10] = st[0xA0] = 0x80;
    if (altgr) { st[0x11] = st[0xA2] = 0x80; st[0x12] = st[0xA5] = 0x80; }
    var buf = new char[16]; uint vk = Vk(sc); if (vk == 0) { Dead = 0; return ""; }
    int n = ToUnicodeEx(vk, sc, st, buf, 16, 0, hkl); Dead = n < 0 ? 1 : 0;
    return n > 0 ? new string(buf, 0, n) : "";
  }
  public static void Clear() { for (int i = 0; i < 4; i++) Press(0x39, false, false); }
}
'@
# USB key name -> scan code (set 1)
$sc = @{ SPACE = 0x39; RETURN = 0x1C; TAB = 0x0F; GRAVE = 0x29; MINUS = 0x0C; EQUAL = 0x0D; LEFT_BRACE = 0x1A; RIGHT_BRACE = 0x1B
  BACKSLASH = 0x2B; HASH_TILDE = 0x2B; SEMICOLON = 0x27; APOSTROPHE = 0x28; '102ND' = 0x56; COMMA = 0x33; DOT = 0x34; SLASH = 0x35 }
$i = 2; foreach ($k in '1234567890'.ToCharArray()) { $sc["$k"] = $i++ }
$i = 0x10; foreach ($k in 'QWERTYUIOP'.ToCharArray()) { $sc["$k"] = $i++ }
$i = 0x1E; foreach ($k in 'ASDFGHJKL'.ToCharArray()) { $sc["$k"] = $i++ }
$i = 0x2C; foreach ($k in 'ZXCVBNM'.ToCharArray()) { $sc["$k"] = $i++ }
$ids = [ordered]@{ us = '00000409'; uk = '00000809'; ch = '00000807'; de = '00000407'; fr = '0000040c'; es = '0000040a'; it = '00000410'
  se = '0000041d'; no = '00000414'; dk = '00000406'; int = '00020409' }

if ($Dump) {
  $all = [ordered]@{}
  foreach ($l in $ids.Keys) {
    [Kb]::Load($ids[$l]); $keys = [ordered]@{}
    foreach ($k in ($sc.Keys | Where-Object { $_ -ne 'HASH_TILDE' } | Sort-Object)) {
      $row = foreach ($m in @(@($false, $false), @($true, $false), @($false, $true), @($true, $true))) {
        $t = [Kb]::Press($sc[$k], $m[0], $m[1]); $d = [Kb]::Dead
        if ($d) { $t = 'DEAD' + [Kb]::Press(0x39, $false, $false) }; [Kb]::Clear(); $t
      }
      $keys[$k] = [ordered]@{ vk = [Kb]::Vk($sc[$k]); out = @($row) }
    }
    $all[$l] = $keys
  }
  [IO.File]::WriteAllText($Dump, ($all | ConvertTo-Json -Depth 6 -Compress))
}

if ($Keymap) {
  $bad = 0; $n = 0
  # the check itself: a wrong table has to be noticed (the key marked Z on a US keyboard types y in German)
  [Kb]::Load($ids['de']); if ([Kb]::Press($sc['Z'], $false, $false) -cne 'y') { Write-Host 'the German layout is not in use, nothing is really checked'; exit 1 }
  $raw = [IO.File]::ReadAllText($Keymap)
  Add-Type -AssemblyName System.Web.Extensions
  $js = New-Object System.Web.Script.Serialization.JavaScriptSerializer; $js.MaxJsonLength = 50MB
  $maps = $js.DeserializeObject($raw)
  foreach ($l in $maps.Keys) {
    if (-not $ids.Contains($l)) { Write-Host "no Windows layout known for $l"; $bad++; continue }
    [Kb]::Load($ids[$l])
    foreach ($pair in $maps[$l]) {
      $c = $pair[0]; $got = ''; [Kb]::Clear()
      foreach ($cmd in $pair[1]) {
        $p = $cmd -split '\+'; $key = $p[-1] -replace '^KEY_', ''
        if (-not $sc.ContainsKey($key)) { $got += "<$key?>"; continue }
        $got += [Kb]::Press($sc[$key], ($p -contains 'LSHIFT'), ($p -contains 'RALT'))
      }
      $n++; if ($got -ceq "`r") { $got = "`n" }
      if ($got -cne $c) { $bad++; Write-Host ("{0}: U+{1:X4} '{2}' via {3} gives '{4}'" -f $l, [int][char]$c, $c, ($pair[1] -join ' '), $got) }
    }
  }
  Write-Host "$n characters checked, $bad wrong"; if ($bad) { exit 1 }
}
