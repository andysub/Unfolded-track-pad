# PC helper for the PC Trackpad: one-tap typing and click-and-drag (optional, Windows).
#
# 1. Watches which control has the keyboard focus on this PC (Windows UI Automation, 4 times a second)
#    and tells the integration on the remote whenever it changes. While a text field has the focus,
#    the trackpad shows its type bar, and one tap opens the remote's keyboard.
# 2. Holds the left or right mouse button while you drag on the trackpad, because the remote's Bluetooth can only
#    click. It lets go by itself if the remote goes quiet for 4 seconds. -NoDrag turns it off.
# 3. Draws a ring round the mouse pointer while you hold a finger on the trackpad: amber = let go to right-click
#    or slide to drag, violet = drag with the right button, green = dragging. Clicks go through it. -NoRing turns
#    it off, and -Demo shows it once without a remote.
# 4. Only if you allowed it when installing (-Wifi): moves the pointer and types what comes from the remote over Wi-Fi, instead
#    of Bluetooth.
# 5. Tells the remote which apps it can open: those pinned to the taskbar, and shortcuts you put in the Apps folder (Apps.cmd opens
#    it). When you pick one it opens, or comes to the front if it is running. It opens nothing that isn't on that list. It can also
#    put the PC to sleep, and tells the remote the address of the network card, which it needs to wake the PC. -NoSleep turns that off.
#
# All of it goes through one connection, which the helper opens to the remote: nothing listens on this PC. The key is never sent; it
# encrypts everything and makes sure that it comes from your remote. Stop the script with Ctrl+C.
#
# Install it with Install.cmd. To watch it at work instead, run it in a window:
#   powershell -ExecutionPolicy Bypass -File pc-focus-helper.ps1 -Remote ADDRESS -Key KEY
param([string]$Remote, [string]$Key, [int]$Port = 10778, [switch]$Wifi, [switch]$NoDrag, [switch]$NoRing, [switch]$NoSleep, [switch]$Demo, [switch]$Check)
$settingsFile = Join-Path $PSScriptRoot 'settings.json'          # written by the installer
if (Test-Path $settingsFile) {
  $s = Get-Content $settingsFile -Raw | ConvertFrom-Json
  if (-not $Remote) { $Remote = $s.Remote }
  if (-not $Key) { $Key = $s.Key }
  if ($s.NoDrag) { $NoDrag = $true }
  if ($s.NoRing) { $NoRing = $true }
  if ($s.NoSleep) { $NoSleep = $true }
  if ($s.Wifi) { $Wifi = $true }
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
if (-not $Remote -or -not $Key) { Write-Host "The remote's address and the key are missing. Run Install.cmd, or use -Remote and -Key."; exit 1 }
# ---- the connection to the remote: src/wifi.js in the integration is the other end and describes the messages
Add-Type -TypeDefinition @'
using System; using System.Collections.Generic; using System.IO; using System.Net.Sockets; using System.Runtime.InteropServices; using System.Security.Cryptography; using System.Text; using System.Threading;
namespace PcTrackpad {
  public static class Wifi {
    [StructLayout(LayoutKind.Sequential)] struct Mouse { public int X, Y; public uint Data, Flags, Time; public IntPtr Extra; }
    [StructLayout(LayoutKind.Sequential)] struct Key { public ushort Vk, Scan; public uint Flags, Time; public IntPtr Extra; }
    [StructLayout(LayoutKind.Explicit)] struct Either { [FieldOffset(0)] public Mouse M; [FieldOffset(0)] public Key K; }
    [StructLayout(LayoutKind.Sequential)] struct Input { public uint Type; public Either U; }
    [StructLayout(LayoutKind.Sequential)] struct XY { public int X, Y; }
    [DllImport("user32.dll", SetLastError = true)] static extern uint SendInput(uint n, Input[] p, int size);
    [DllImport("user32.dll")] static extern bool GetCursorPos(out XY p);
    [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(XY p);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
    [DllImport("user32.dll")] static extern IntPtr OpenInputDesktop(uint flags, bool inherit, uint access);
    [DllImport("user32.dll")] static extern bool CloseDesktop(IntPtr d);
    [DllImport("kernel32.dll", SetLastError = true)] static extern IntPtr OpenProcess(uint access, bool inherit, uint pid);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
    [DllImport("kernel32.dll")] static extern IntPtr GetCurrentProcess();
    [DllImport("advapi32.dll")] static extern bool OpenProcessToken(IntPtr p, uint access, out IntPtr t);
    [DllImport("advapi32.dll")] static extern bool GetTokenInformation(IntPtr t, int what, IntPtr buf, int size, out int need);
    [DllImport("advapi32.dll")] static extern IntPtr GetSidSubAuthority(IntPtr sid, uint n);
    [DllImport("advapi32.dll")] static extern IntPtr GetSidSubAuthorityCount(IntPtr sid);

    // What the remote wants this PC to do now, as JSON, how often it said so, and when. null: it isn't there.
    public static volatile string State; public static volatile int Number; public static long Heard; public static int Done;
    static readonly AutoResetEvent news = new AutoResetEvent(false); static readonly object gate = new object();
    static Stream stream; static Lane mine; static TcpClient open; static bool allowed; static string flags = "";
    public static bool Wait(int ms) { return news.WaitOne(ms); }
    // A report to the remote. false: it isn't there, or its integration is from before 1.24.
    public static bool Report(string json) {
      lock (gate) { if (State == null || stream == null) return false; try { var f = mine.Seal("r " + json); stream.Write(f, 0, f.Length); return true; } catch (Exception) { return false; } }
    }
    public static double Quiet { get { return (DateTime.UtcNow - new DateTime(Interlocked.Read(ref Heard))).TotalSeconds; } }
    // After the PC has slept the old connection is dead, but nobody says so.
    public static void Again() { try { var c = open; if (c != null) c.Close(); } catch (Exception) { } }
    public static void Start(string host, int port, string key, bool wifi, bool drag) {
      allowed = wifi; flags = (wifi ? "" : " nowifi") + (drag ? "" : " nodrag");
      var t = new Thread(() => { while (true) { try { Talk(host, port, Hex(key)); } catch (Exception) { } lock (gate) { State = null; stream = null; open = null; } news.Set(); Thread.Sleep(1500); } });
      t.IsBackground = true; t.Priority = ThreadPriority.AboveNormal; t.Start();
    }
    static byte[] Hex(string s) { var b = new byte[s.Length / 2]; for (int i = 0; i < b.Length; i++) b[i] = Convert.ToByte(s.Substring(2 * i, 2), 16); return b; }

    // one direction of a connection: encrypts and signs, with a counter so that nothing can be repeated or left out
    class Lane {
      readonly byte[] enc; readonly HMACSHA256 mac; ulong n; readonly RandomNumberGenerator rng = RandomNumberGenerator.Create();
      public Lane(byte[] key, string cn, string sn, string name) {
        using (var h = new HMACSHA256(key)) { enc = h.ComputeHash(Encoding.ASCII.GetBytes("enc|" + name + "|" + cn + "|" + sn)); mac = new HMACSHA256(h.ComputeHash(Encoding.ASCII.GetBytes("mac|" + name + "|" + cn + "|" + sn))); }
      }
      byte[] Sign(byte[] f, int len) {
        var b = new byte[8 + len]; ulong c = n++; for (int i = 7; i >= 0; i--) { b[i] = (byte)c; c >>= 8; }
        Buffer.BlockCopy(f, 0, b, 8, len); return mac.ComputeHash(b);
      }
      static Aes New(byte[] key, byte[] iv) { var a = Aes.Create(); a.Mode = CipherMode.CBC; a.Padding = PaddingMode.PKCS7; a.Key = key; a.IV = iv; return a; }
      public byte[] Seal(string s) {
        var iv = new byte[16]; rng.GetBytes(iv); var plain = Encoding.UTF8.GetBytes(s); byte[] c;
        using (var a = New(enc, iv)) using (var e = a.CreateEncryptor()) c = e.TransformFinalBlock(plain, 0, plain.Length);
        var f = new byte[2 + 16 + c.Length + 16]; int len = f.Length - 2; f[0] = (byte)(len >> 8); f[1] = (byte)len;
        Buffer.BlockCopy(iv, 0, f, 2, 16); Buffer.BlockCopy(c, 0, f, 18, c.Length);
        var body = new byte[16 + c.Length]; Buffer.BlockCopy(f, 2, body, 0, body.Length); Buffer.BlockCopy(Sign(body, body.Length), 0, f, 18 + c.Length, 16); return f;
      }
      public string Open(byte[] f) {
        int len = f.Length - 16; if (len < 32 || len % 16 != 0) throw new InvalidDataException();
        var m = Sign(f, len); int diff = 0; for (int i = 0; i < 16; i++) diff |= m[i] ^ f[len + i]; if (diff != 0) throw new InvalidDataException();
        var iv = new byte[16]; Buffer.BlockCopy(f, 0, iv, 0, 16);
        using (var a = New(enc, iv)) using (var d = a.CreateDecryptor()) return Encoding.UTF8.GetString(d.TransformFinalBlock(f, 16, len - 16));
      }
    }
    static byte[] Read(Stream s, int n) { var b = new byte[n]; for (int i = 0; i < n;) { int r = s.Read(b, i, n - i); if (r <= 0) throw new EndOfStreamException(); i += r; } return b; }

    // Connects and proves the key. null: something answers that isn't the integration, or one from before 1.15.
    static Stream Meet(TcpClient tcp, string host, int port, byte[] key, out Lane mine, out Lane its) {
      mine = its = null; var wait = tcp.BeginConnect(host, port, null, null); if (!wait.AsyncWaitHandle.WaitOne(3000)) throw new TimeoutException(); tcp.EndConnect(wait);
      tcp.NoDelay = true; tcp.ReceiveTimeout = 14000; tcp.SendTimeout = 3000; var s = tcp.GetStream();
      var nonce = new byte[16]; using (var r = RandomNumberGenerator.Create()) r.GetBytes(nonce);
      string cn = BitConverter.ToString(nonce).Replace("-", "").ToLowerInvariant();
      var hello = Encoding.ASCII.GetBytes("GET /pc HTTP/1.1\r\nHost: " + host + "\r\nConnection: Upgrade\r\nUpgrade: pc-trackpad\r\nX-Nonce: " + cn + "\r\n\r\n"); s.Write(hello, 0, hello.Length);
      var head = new StringBuilder(); while (!head.ToString().EndsWith("\r\n\r\n")) { if (head.Length > 2000) return null; head.Append((char)Read(s, 1)[0]); }
      string h = head.ToString(); int at = h.IndexOf("X-Nonce: ", StringComparison.OrdinalIgnoreCase); if (!h.StartsWith("HTTP/1.1 101") || at < 0) return null;
      string sn = h.Substring(at + 9, 32); mine = new Lane(key, cn, sn, "remote"); its = new Lane(key, cn, sn, "pc"); return s;
    }
    static string Hear(Stream s, Lane its) { var l = Read(s, 2); int len = l[0] << 8 | l[1]; if (len > 8192) throw new InvalidDataException(); return its.Open(Read(s, len)); }
    static void Talk(string host, int port, byte[] key) {
      using (var tcp = new TcpClient()) {
        Lane me, its; var s = Meet(tcp, host, port, key, out me, out its); if (s == null) return;
        var f = me.Seal("hello 5" + flags); s.Write(f, 0, f.Length); lock (gate) { mine = me; stream = s; open = tcp; }
        while (true) {
          string m = Hear(s, its); Interlocked.Exchange(ref Heard, DateTime.UtcNow.Ticks);     // only the remote with this key gets this far
          bool good = true; if (m.StartsWith("s ")) { State = m.Substring(2); Number++; news.Set(); } else if (m != "p") good = allowed && Do(m);
          lock (gate) { f = me.Seal(good ? "1" : "0"); s.Write(f, 0, f.Length); }
        }
      }
    }
    // For the installer: 0 the code fits, 2 it doesn't, 3 nobody there, 4 no integration, or one from before 1.24.
    public static int Check(string host, int port, string key) {
      using (var tcp = new TcpClient()) {
        Lane me, its; Stream s;
        try { s = Meet(tcp, host, port, Hex(key), out me, out its); } catch (Exception) { return 3; }
        if (s == null) return 4;
        try { tcp.ReceiveTimeout = 3000; var f = me.Seal("hello check"); s.Write(f, 0, f.Length); return Hear(s, its) == "ok" ? 0 : 4; }
        catch (EndOfStreamException) { return 2; }
        catch (IOException e) { var x = e.InnerException as SocketException; return x != null && x.SocketErrorCode == SocketError.TimedOut ? 4 : 2; }
        catch (Exception) { return 4; }
      }
    }

    // All lines of a message or none of them. false = Windows wouldn't let it through here, so the remote uses Bluetooth.
    static bool Do(string message) {
      var q = new List<Input>(); bool mouse = false;
      foreach (var line in message.Split('\n')) {
        var w = line.Split(' ');
        if (w[0] == "m") { mouse = true; q.Add(M(1, int.Parse(w[1]), int.Parse(w[2]), 0)); }
        else if (w[0] == "w") { mouse = true; q.Add(M(0x800, 0, 0, int.Parse(w[1]) * 120)); }
        else if (w[0] == "f") { mouse = true; q.Add(M(0x800, 0, 0, int.Parse(w[1]))); }
        else if (w[0] == "c") {
          mouse = true; uint d = w[1] == "1" ? 2u : w[1] == "2" ? 8u : 0x20u;
          for (int i = 2; i < w.Length; i++) { q.Add(K(Convert.ToInt32(w[i], 16), 8, false)); }
          q.Add(M(d, 0, 0, 0)); q.Add(M(d << 1, 0, 0, 0)); for (int i = w.Length - 1; i > 1; i--) q.Add(K(Convert.ToInt32(w[i], 16), 8, true));
        }
        else if (w[0] == "k") {
          for (int i = 1; i < w.Length; i++) q.Add(K(Convert.ToInt32(w[i], 16), 8, false)); for (int i = w.Length - 1; i > 0; i--) q.Add(K(Convert.ToInt32(w[i], 16), 8, true));
        } else if (w[0] == "u") { for (int i = 1; i < w.Length; i++) { int c = Convert.ToInt32(w[i], 16); q.Add(K(c, 4, false)); q.Add(K(c, 4, true)); } }
      }
      if (q.Count == 0) return true;
      if (Refused(mouse)) return false;
      if (SendInput((uint)q.Count, q.ToArray(), Marshal.SizeOf(typeof(Input))) == 0) return false;
      Interlocked.Increment(ref Done); return true;
    }
    static Input M(uint flags, int x, int y, int data) { var i = new Input { Type = 0 }; i.U.M = new Mouse { X = x, Y = y, Data = unchecked((uint)data), Flags = flags }; return i; }
    static Input K(int c, uint how, bool up) {
      var i = new Input { Type = 1 }; uint f = how | (up ? 2u : 0u); if (how == 8 && (c & 0xe000) == 0xe000) { f |= 1; c &= 0xff; }
      i.U.K = new Key { Scan = (ushort)c, Flags = f }; return i;
    }

    // Windows quietly drops such input on the sign-in screen and for programs with more rights than this one. It says it took it, so
    // it has to be asked first. While such a program is in front (Task Manager), everything is dropped, movement over other windows too.
    static readonly int own = Level(GetCurrentProcess(), false);
    static readonly Dictionary<IntPtr, KeyValuePair<DateTime, bool>> known = new Dictionary<IntPtr, KeyValuePair<DateTime, bool>>();
    static bool Refused(bool mouse) {
      IntPtr d = OpenInputDesktop(0, false, 0x100); if (d == IntPtr.Zero) return true; CloseDesktop(d);
      if (Above(GetForegroundWindow())) return true;
      XY p; return mouse && GetCursorPos(out p) && Above(WindowFromPoint(p));
    }
    static bool Above(IntPtr window) {
      if (window == IntPtr.Zero) return false;
      KeyValuePair<DateTime, bool> k; if (known.TryGetValue(window, out k) && DateTime.UtcNow < k.Key) return k.Value;
      uint pid; GetWindowThreadProcessId(window, out pid); IntPtr h = OpenProcess(0x1000, false, pid);
      bool above = h != IntPtr.Zero ? Level(h, true) > own : Marshal.GetLastWin32Error() == 5;
      if (known.Count > 100) known.Clear();
      known[window] = new KeyValuePair<DateTime, bool>(DateTime.UtcNow.AddSeconds(1), above); return above;
    }
    static int Level(IntPtr process, bool close) {
      IntPtr t; int level = int.MaxValue, need;                                                 // may not even be asked: more rights
      if (OpenProcessToken(process, 8, out t)) {
        GetTokenInformation(t, 25, IntPtr.Zero, 0, out need); IntPtr b = Marshal.AllocHGlobal(Math.Max(need, 64));
        if (GetTokenInformation(t, 25, b, need, out need)) { IntPtr sid = Marshal.ReadIntPtr(b); level = Marshal.ReadInt32(GetSidSubAuthority(sid, (uint)(Marshal.ReadByte(GetSidSubAuthorityCount(sid)) - 1))); }
        Marshal.FreeHGlobal(b); CloseHandle(t);
      }
      if (close) CloseHandle(process); return level;
    }
  }
}
'@
if ($Check) { exit [PcTrackpad.Wifi]::Check($Remote, $Port, $Key) }
[PcTrackpad.Wifi]::Start($Remote, $Port, $Key, [bool]$Wifi, -not $NoDrag)
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$A = [System.Windows.Automation.AutomationElement]
$last = ""
Write-Host "Watching the focused control. Reporting to $Remote, encrypted  (Ctrl+C to stop)"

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
  [ordered]@{ t = 'focus'; editable = [bool]$editable; ctype = $ctype; name = [string]$c.Name; cls = [string]$c.ClassName; proc = $proc; password = [bool]$c.IsPassword }
}

# After a click from the remote it asks whether that went into the field that has the focus already: it may want to open its keyboard.
Add-Type -Namespace PcTrackpad -Name Pointer -MemberDefinition @'
[StructLayout(LayoutKind.Sequential)] public struct XY { public int X, Y; }
[DllImport("user32.dll")] static extern bool GetCursorPos(out XY p);
[DllImport("user32.dll")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr c);
public static XY At() {                                      // in real pixels, like the frames of the controls
  IntPtr old = IntPtr.Zero; try { old = SetThreadDpiAwarenessContext(new IntPtr(-4)); } catch (EntryPointNotFoundException) { }
  XY p; GetCursorPos(out p); if (old != IntPtr.Zero) SetThreadDpiAwarenessContext(old); return p;
}
'@
$script:look = 0; $script:asked = $false
function Send($o) { [PcTrackpad.Wifi]::Report(($o | ConvertTo-Json -Compress)) }
function Report-Focus {
  if ($null -eq [PcTrackpad.Wifi]::State) { $script:last = ""; return }
  $clicked = $script:asked; $script:asked = $false
  $e = $A::FocusedElement
  if (-not $e) { return }
  $d = Describe $e
  $key = "$($d.editable)|$($d.ctype)|$($d.name)|$($d.proc)|$($d.password)"
  if ($key -eq $script:last) {
    if (-not $clicked -or -not $d.editable) { return }
    $p = [PcTrackpad.Pointer]::At(); if (-not $e.Current.BoundingRectangle.Contains($p.X, $p.Y)) { return }
  }
  $script:last = $key
  $mark = if ($d.editable) { "TEXT " } else { "     " }
  Write-Host ("{0} {1,-10} {2,-14} {3}" -f $mark, $d.ctype, $d.proc, $d.name)
  if (-not (Send $d)) { $script:last = "" }                  # said again when the remote is back
}

# ---- drag
$script:down = 0                                             # 0 = nothing held, 1 = left, 2 = right button
if (-not $NoDrag) {
  Add-Type -Namespace PcTrackpad -Name Mouse -MemberDefinition '[DllImport("user32.dll")] public static extern void mouse_event(uint flags, uint dx, uint dy, uint data, System.UIntPtr extra);'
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

# ---- apps, sleep, and what the remote needs to wake this PC
if (-not $NoDrag) {
  Add-Type -Namespace PcTrackpad -Name Windows -MemberDefinition @'
[DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
[DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
[DllImport("user32.dll")] static extern bool AllowSetForegroundWindow(int pid);
[DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
[DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int how);
[DllImport("user32.dll")] static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
[DllImport("user32.dll")] static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
// Windows only lets a program that had the last input bring a window to the front. This is a key that means nothing.
public static void MayComeForward() { keybd_event(0xFC, 0, 0, UIntPtr.Zero); keybd_event(0xFC, 0, 2, UIntPtr.Zero); AllowSetForegroundWindow(-1); }
public static bool Front(IntPtr h) { MayComeForward(); if (IsIconic(h)) ShowWindow(h, 9); SetForegroundWindow(h); System.Threading.Thread.Sleep(50); return GetForegroundWindow() == h; }
public static void ScreenOff() { PostMessage(new IntPtr(0xffff), 0x112, new IntPtr(0xf170), new IntPtr(2)); }
'@
}
$appDirs = @((Join-Path $env:APPDATA 'PC Trackpad\Apps'), (Join-Path $env:APPDATA 'Microsoft\Internet Explorer\Quick Launch\User Pinned\TaskBar'))
function Get-Apps {                                          # name -> shortcut, your own first
  $all = [ordered]@{}
  foreach ($d in $appDirs) {
    foreach ($f in @(Get-ChildItem -LiteralPath $d -File -ErrorAction SilentlyContinue | Where-Object { $_.Extension -in '.lnk', '.url' } | Sort-Object BaseName)) {
      $n = ($f.BaseName -replace ' - (Shortcut|Verkn.pfung)$', '').Trim()
      if ($n -and $n.Length -le 60 -and -not $all.Contains($n) -and $all.Count -lt 16) { $all[$n] = $f.FullName }
    }
  }
  $all
}
function Open-App([string]$name) {
  $file = (Get-Apps)[$name]
  if (-not $file) { return 'gone' }
  try {
    if ($file -like '*.lnk') {
      $l = (New-Object -ComObject WScript.Shell).CreateShortcut($file); $exe = $l.TargetPath
      # with arguments it may be one of several things that program shows, so then it is simply opened
      if ($exe -like '*.exe' -and -not $l.Arguments -and $exe -notlike '*\explorer.exe') {
        $w = Get-Process | Where-Object { $_.MainWindowHandle -ne 0 -and $_.Path -eq $exe } | Select-Object -First 1
        if ($w -and [PcTrackpad.Windows]::Front($w.MainWindowHandle)) { return 'front' }
      }
    }
    [PcTrackpad.Windows]::MayComeForward()
    # through Explorer, so that the app never gets this helper's administrator rights
    Start-Process (Join-Path $env:SystemRoot 'explorer.exe') -ArgumentList ('"' + $file + '"')
    return 'opened'
  } catch { Write-Host "   $($_.Exception.Message)"; return 'failed' }
}
# The network cards that lead to the router: only their addresses go to the remote, for the message that wakes the PC.
function Get-Macs {
  if ($NoSleep) { return }
  foreach ($n in [System.Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces()) {
    if ($n.OperationalStatus -ne 'Up' -or "$($n.NetworkInterfaceType)" -notmatch '^(Ethernet|GigabitEthernet|Wireless80211)') { continue }
    $mac = $n.GetPhysicalAddress().ToString().ToLower()
    if ($mac.Length -eq 12 -and @($n.GetIPProperties().GatewayAddresses | Where-Object { "$($_.Address)" -notin '0.0.0.0', '::' }).Count) { $mac }
  }
}
function Get-About { @{ t = 'about'; apps = @((Get-Apps).Keys); macs = @(Get-Macs | Select-Object -Unique); sleep = -not $NoSleep } | ConvertTo-Json -Compress }
$told = ''; $nextAbout = [DateTime]::MinValue
function Send-About { $a = Get-About; if ($a -ne $script:told -and [PcTrackpad.Wifi]::Report($a)) { $script:told = $a } }
$job = '0'; $sleepAt = [DateTime]::MaxValue; $seen = 0; $told = ''

$nextFocus = [DateTime]::UtcNow
try {
  while ($true) {
    $now = [DateTime]::UtcNow
    $state = [PcTrackpad.Wifi]::State; $number = [PcTrackpad.Wifi]::Number
    if ($null -eq $state) { Set-Button 0; Set-Ring 0; $told = ''; $nextAbout = $now }      # the remote sleeps: let go, and tell it everything again later
    elseif (-not $NoDrag) {
      if (($script:down -or $script:ring) -and [PcTrackpad.Wifi]::Quiet -gt 4) { Set-Button 0; Set-Ring 0 }
      if ($number -ne $seen) {
        $seen = $number; $did = ''
        try {
          $r = $state | ConvertFrom-Json
          Set-Button ([int]$r.down)
          Set-Ring ([int]$r.ring)
          if ($r.look -and [int]$r.look -ne $script:look) { $script:look = [int]$r.look; $script:asked = $true; $nextFocus = $now }
          $new = $r.job -and "$($r.job.n)" -ne $job
          if ($new) {
            $job = "$($r.job.n)"
            if ($r.job.what -eq 'app') { $did = Open-App "$($r.job.app)"; Write-Host "APP   $did" }
            elseif ($r.job.what -eq 'sleep' -and -not $NoSleep) { $did = 'asleep'; $sleepAt = $now.AddSeconds(1) }       # the remote hears of it first
          }
          $null = Send @{ t = 'have'; down = $script:down; ring = $script:ring; look = $script:look; do = $job; did = $did }
        } catch {}
      }
      if ($now -ge $sleepAt) {
        $sleepAt = [DateTime]::MaxValue; Set-Button 0; Set-Ring 0
        Add-Type -AssemblyName System.Windows.Forms
        # returns after waking up; on PCs that only know the newer kind of standby, switching the screen off leads there
        if (-not [System.Windows.Forms.Application]::SetSuspendState('Suspend', $false, $false)) { [PcTrackpad.Windows]::ScreenOff() }
        [PcTrackpad.Wifi]::Again(); $now = [DateTime]::UtcNow
      }
      if ($now -ge $nextAbout) { $nextAbout = $now.AddSeconds(5); try { Send-About } catch {} }
    }
    if ($now -ge $nextFocus) {
      try { Report-Focus } catch {}
      $nextFocus = [DateTime]::UtcNow.AddMilliseconds(250)
    }
    # Wait for the next look at the focus, but do what the remote wants straight away.
    $null = [PcTrackpad.Wifi]::Wait([int][Math]::Max(1, ($nextFocus - [DateTime]::UtcNow).TotalMilliseconds))
  }
} finally { if (-not $NoDrag) { Set-Button 0 } }
