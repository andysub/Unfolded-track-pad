# PC helper for the PC Trackpad: one-tap typing and click-and-drag (optional, Windows).
#
# 1. Watches which control has the keyboard focus on this PC (Windows UI Automation, 4 times a second)
#    and tells the integration on the remote whenever it changes. While a text field has the focus,
#    the trackpad shows its type bar, and one tap opens the remote's keyboard.
# 2. Holds the left or right mouse button while you drag on the trackpad, because the remote's Bluetooth can only
#    click. Pressing and releasing one of those two is all the remote can ask for: no typing, no
#    moving. It lets go by itself if the remote goes quiet for 4 seconds. -NoDrag turns it off.
# 3. Draws a ring round the mouse pointer while you hold a finger on the trackpad: amber = let go to right-click
#    or slide to drag, violet = drag with the right button, green = dragging. Clicks go through it. -NoRing turns
#    it off, and -Demo shows it once without a remote.
#
# The token also opens the integration's log. Stop the script with Ctrl+C.
#
# Install it with Install.cmd. To watch it at work instead, run it in a window:
#   powershell -ExecutionPolicy Bypass -File pc-focus-helper.ps1 -Remote ADDRESS -Token TOKEN
param([string]$Remote, [string]$Token, [int]$Port = 10778, [switch]$NoDrag, [switch]$NoRing, [switch]$Demo)
$settingsFile = Join-Path $PSScriptRoot 'settings.json'          # written by the installer
if (Test-Path $settingsFile) {
  $s = Get-Content $settingsFile -Raw | ConvertFrom-Json
  if (-not $Remote) { $Remote = $s.Remote }
  if (-not $Token) { $Token = $s.Token }
  if ($s.NoDrag) { $NoDrag = $true }
  if ($s.NoRing) { $NoRing = $true }
}

# ---- the ring: a small window of its own that follows the pointer, never gets clicks or the focus, and is
# drawn at the real resolution of the screen it is on
if ($Demo -or (-not $NoRing -and -not $NoDrag)) {
  try {
    Add-Type -ReferencedAssemblies System.Drawing, System.Windows.Forms -TypeDefinition @'
using System; using System.Drawing; using System.Drawing.Imaging; using System.Runtime.InteropServices; using System.Threading; using System.Windows.Forms;
namespace PcTrackpad {
  public class Ring : Form {
    [StructLayout(LayoutKind.Sequential)] struct XY { public int X, Y; public XY(int x, int y) { X = x; Y = y; } }
    [StructLayout(LayoutKind.Sequential, Pack = 1)] struct Blend { public byte Op, Flags, Alpha, Format; }
    [DllImport("user32.dll")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr c);
    [DllImport("user32.dll")] static extern bool GetCursorPos(out XY p);
    [DllImport("user32.dll")] static extern IntPtr MonitorFromPoint(XY p, uint flags);
    [DllImport("shcore.dll")] static extern int GetDpiForMonitor(IntPtr m, int type, out uint x, out uint y);
    [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int cmd);
    [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int hh, uint flags);
    [DllImport("user32.dll")] static extern bool UpdateLayeredWindow(IntPtr h, IntPtr dst, ref XY pos, ref XY size, IntPtr src, ref XY from, int key, ref Blend b, int flags);
    [DllImport("user32.dll")] static extern IntPtr GetDC(IntPtr h);
    [DllImport("user32.dll")] static extern int ReleaseDC(IntPtr h, IntPtr dc);
    [DllImport("gdi32.dll")] static extern IntPtr CreateCompatibleDC(IntPtr dc);
    [DllImport("gdi32.dll")] static extern bool DeleteDC(IntPtr dc);
    [DllImport("gdi32.dll")] static extern IntPtr SelectObject(IntPtr dc, IntPtr o);
    [DllImport("gdi32.dll")] static extern bool DeleteObject(IntPtr o);

    // sizes in units of 1/96 inch, times in ms: how long the trackpad takes to the next stage, and the fade
    const double R = 25, W = 3, HALO = 3; const int FILL = 290, NEXT = 900, FADE = 160;
    static readonly double[] AMBER = { 245, 176, 65 }, VIOLET = { 167, 139, 250 }, GREEN = { 60, 207, 122 };
    static Ring me;
    int stage, last; DateTime since; bool visible; string drawn = ""; System.Windows.Forms.Timer timer;

    public static void Start() {
      var ready = new ManualResetEvent(false);
      var t = new Thread(() => {
        try { SetThreadDpiAwarenessContext(new IntPtr(-4)); } catch (EntryPointNotFoundException) {}      // sharp on every screen
        me = new Ring(); var h = me.Handle; ready.Set(); Application.Run();
      });
      t.SetApartmentState(ApartmentState.STA); t.IsBackground = true; t.Start(); ready.WaitOne(5000);
    }
    // 0 nothing, 1 holding, 2 held, 3 held for the right button, 4 dragging left, 5 dragging right
    public static void Stage(int n) { if (me != null) me.BeginInvoke(new Action(() => me.Set(n))); }

    Ring() { FormBorderStyle = FormBorderStyle.None; ShowInTaskbar = false; timer = new System.Windows.Forms.Timer { Interval = 15 }; timer.Tick += (s, e) => Draw(); }
    protected override bool ShowWithoutActivation { get { return true; } }
    protected override CreateParams CreateParams { get {
      var p = base.CreateParams; p.Style = unchecked((int)0x80000000);
      p.ExStyle = 0x80000 | 0x20 | 0x80 | 0x8000000 | 0x8;      // layered, clicks pass through, not in Alt+Tab, never active, on top
      return p; } }
    void Set(int n) {
      if (n == stage) return;
      if (n == 0) last = stage;
      stage = n; since = DateTime.UtcNow; drawn = ""; if (n != 0 || visible) { Draw(); timer.Start(); }
    }
    void Hide2() { timer.Stop(); ShowWindow(Handle, 0); visible = false; }

    void Draw() {
      double ms = (DateTime.UtcNow - since).TotalMilliseconds, alpha = 1; int s = stage;
      if (s == 0) { alpha = 1 - ms / FADE; s = last; if (alpha <= 0) { Hide2(); return; } }
      XY p; if (!GetCursorPos(out p)) return;
      uint dx = 96, dy; try { GetDpiForMonitor(MonitorFromPoint(p, 2), 0, out dx, out dy); } catch (Exception) { dx = 96; }
      double k = dx / 96.0; int half = (int)Math.Ceiling((R + W + HALO + 1) * k), size = 2 * half + 1;
      double part = stage == 0 ? 1 : s == 1 ? Math.Min(1, ms / FILL) : s == 2 ? Math.Min(1, ms / NEXT) : 1;
      string key = s + "/" + (int)(part * 360) + "/" + (int)(alpha * 50) + "/" + size;
      var pos = new XY(p.X - half, p.Y - half);
      if (key == drawn) SetWindowPos(Handle, new IntPtr(-1), pos.X, pos.Y, 0, 0, 0x11);
      else { Paint2(s, part, alpha, k, half, size, pos, stage == 0); drawn = key; }
      if (!visible) { visible = true; ShowWindow(Handle, 4); SetWindowPos(Handle, new IntPtr(-1), 0, 0, 0, 0, 0x13); }
    }
    static double Clamp(double v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
    // How much of a pixel the arc from the top, clockwise, covers; with round ends.
    static double Arc(double x, double y, double r, double w, double part) {
      double d = Math.Sqrt(x * x + y * y), band = Math.Abs(d - r);
      if (part < 1) {
        double a = Math.Atan2(x, -y); if (a < 0) a += 2 * Math.PI; double end = part * 2 * Math.PI;
        if (a > end) band = Math.Min(Math.Sqrt(x * x + (y + r) * (y + r)), Math.Sqrt(Math.Pow(x - r * Math.Sin(end), 2) + Math.Pow(y + r * Math.Cos(end), 2)));
      }
      return Clamp(w / 2 - band + 0.5);
    }
    void Paint2(int s, double part, double alpha, double k, int half, int size, XY pos, bool fading) {
      double r = R * k, w = (s >= 4 ? W + 1 : W) * k; var px = new int[size * size];
      double[] main = s == 1 || s == 2 ? AMBER : s == 4 ? GREEN : VIOLET;
      for (int j = 0; j < size; j++) for (int i = 0; i < size; i++) {
        double x = i - half, y = j - half, band = Math.Abs(Math.Sqrt(x * x + y * y) - r) - w / 2;
        if (band > HALO * k + 1) continue;
        double cr = 0, cg = 0, cb = 0, ca = 0.38 * Math.Pow(Clamp(1 - Math.Max(0, band) / (HALO * k)), 2);      // soft dark edge, so it shows on white too
        Action<double[], double> over = (c, a) => { cr = c[0] / 255 * a + cr * (1 - a); cg = c[1] / 255 * a + cg * (1 - a); cb = c[2] / 255 * a + cb * (1 - a); ca = a + ca * (1 - a); };
        if (s == 1) { over(new double[] { 255, 255, 255 }, 0.22 * Arc(x, y, r, w, 1)); over(main, Arc(x, y, r, w, part)); }
        else { over(main, Arc(x, y, r, w, 1)); if (s == 2 && !fading) over(VIOLET, Arc(x, y, r, w, part)); }
        px[j * size + i] = (int)(ca * alpha * 255 + .5) << 24 | (int)(cr * alpha * 255 + .5) << 16 | (int)(cg * alpha * 255 + .5) << 8 | (int)(cb * alpha * 255 + .5);
      }
      using (var bmp = new Bitmap(size, size, PixelFormat.Format32bppPArgb)) {
        var data = bmp.LockBits(new Rectangle(0, 0, size, size), ImageLockMode.WriteOnly, PixelFormat.Format32bppPArgb);
        Marshal.Copy(px, 0, data.Scan0, px.Length); bmp.UnlockBits(data);
        IntPtr screen = GetDC(IntPtr.Zero), dc = CreateCompatibleDC(screen), h = bmp.GetHbitmap(Color.FromArgb(0)), old = SelectObject(dc, h);
        var sz = new XY(size, size); var from = new XY(0, 0); var b = new Blend { Alpha = 255, Format = 1 };
        UpdateLayeredWindow(Handle, screen, ref pos, ref sz, dc, ref from, 0, ref b, 2);
        SelectObject(dc, old); DeleteObject(h); DeleteDC(dc); ReleaseDC(IntPtr.Zero, screen);
      }
    }
  }
}
'@
    [PcTrackpad.Ring]::Start(); $ringOn = $true
  } catch { Write-Host "No ring on this PC: $($_.Exception.Message)" }
}
$script:ring = 0
function Set-Ring([int]$n) { if ($n -ne $script:ring) { $script:ring = $n; if ($ringOn) { [PcTrackpad.Ring]::Stage($n) } } }
if ($Demo) {
  foreach ($step in @(@(1, 290), @(2, 900), @(3, 1200), @(5, 1500), @(0, 500), @(1, 290), @(2, 700), @(4, 1500), @(0, 500))) { Set-Ring $step[0]; Start-Sleep -Milliseconds $step[1] }
  exit 0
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
  [ordered]@{ editable = [bool]$editable; ctype = $ctype; name = [string]$c.Name; cls = [string]$c.ClassName; proc = $proc; password = [bool]$c.IsPassword }
}

function Report-Focus {
  $e = $A::FocusedElement
  if (-not $e) { return }
  $d = Describe $e
  $key = "$($d.editable)|$($d.ctype)|$($d.name)|$($d.proc)|$($d.password)"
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
      if (($script:down -or $script:ring) -and ($now - $heard).TotalSeconds -gt 4) { Set-Button 0; Set-Ring 0 }
      if ($poll -and $poll.IsCompleted) {
        if ($poll.Status -eq 'RanToCompletion') {
          $heard = $now
          try {
            $r = $poll.Result | ConvertFrom-Json
            Set-Button $(if (-not $r.down) { 0 } elseif ($r.right) { 2 } else { 1 })
            Set-Ring ([int]$r.ring)
          } catch {}
        } else {
          # remote asleep, or an integration older than 1.8: let go and try again later
          $null = $poll.Exception; Set-Button 0; Set-Ring 0; $retryAt = $now.AddSeconds(3)
        }
        $poll = $null
      }
      if (-not $poll -and $now -ge $retryAt) {
        $poll = $http.GetStringAsync("http://${Remote}:${Port}/button?have=$($script:down)&v=2&ring=$($script:ring)")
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
