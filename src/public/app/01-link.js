// Constants, and the connection to the integration.
// A chapter of the page's script: all chapters share one scope (see CONTRIBUTING.md).
const SENS = 1.4,
  ACCEL = 0.04,
  TAP_MS = 260,
  TAP_PX = 12;
// For small targets: a slow finger moves the pointer less. Up to CRAWL (px per ms, about 4 mm/s) it does that part (AIM,
// a setting) of the normal distance, from STROLL (about 30 mm/s) all of it. The first LAND_MS of a touch stay on the page while the finger is within LAND_PX:
// that is it landing, or a tap, and a tap should click where the pointer was.
const CRAWL = 0.05,
  STROLL = 0.4,
  AIM = { normal: 0.35, light: 0.65, off: 1 },
  LAND_MS = 110,
  LAND_PX = 6;
// from the settings: how long to hold, and how far a finger slides per wheel notch
let HOLD_MS = 550,
  slowest = AIM.off,
  WHEEL_PX = 22,
  scrollDir = 1,
  effects = true,
  holding = true;
// Holding: a finger never rests quite still, so what counts is how far it is from where it landed, not the
// distance it covers trembling. It may roll up to HOLD_PX, and has to have settled (REST) before the hold
// counts, so a slow slide isn't taken for one. Then DRAG_PX starts a drag; RIGHT_MS longer = right button.
const HOLD_PX = 22,
  REST_PX = 6,
  REST_MS = 300,
  DRAG_PX = 14,
  RIGHT_MS = 900;
// The page runs in the small web view panel of the activity ("/") and in the full-screen web view
// ("/type"). The remote only shows its own keyboard in full screen, so typing lives there.
const FULL = location.pathname === "/type";
document.body.classList.toggle("full", FULL);
// Pointer speed 1–5, chosen on the page and kept by the integration.
const SPEEDS = [0, 0.6, 0.8, 1, 1.35, 1.8];
let speed = 3,
  dragOK = false,
  pc = { up: false, apps: [], sleep: false, wake: false }, // from the helper: see src/pc.js
  sleepAsked = -1e9, // when Sleep was tapped the first time
  rightOK = false;
let ws = null,
  accX = 0,
  accY = 0,
  accS = 0,
  layout = "uk",
  layouts = {},
  sugOn = false,
  learned = 0,
  syms = "",
  caps = "",
  wifi = false,
  fine = false,
  ACC = "";
const themeRgb = () => getComputedStyle(document.documentElement).getPropertyValue("--rgb").trim();
ACC = themeRgb();
const $ = (id) => document.getElementById(id);
const dot = $("dot"),
  stxt = $("stxt"),
  note = $("note"),
  field = $("field");

// Link health. Not connected (page <-> integration, or the PC over Bluetooth) turns the pad red
// with what is wrong. A heartbeat catches a link that died while the remote slept: no answer
// within 3.5 s and the page reconnects at once instead of dropping taps into a dead socket.
let offT = null,
  lastPong = 0,
  pendingKb = 0,
  pendingFor = "type";
function setOffline(on) {
  document.body.classList.toggle("offline", on);
  ACC = on ? "229,83,59" : themeRgb();
  try {
    kick();
    side.show();
  } catch (_) {}
}
function link(ok, now) {
  clearTimeout(offT);
  if (ok) setOffline(false);
  else if (now) setOffline(true);
  else offT = setTimeout(() => setOffline(true), 800);
}
function status(s) {
  const ok = s === "ready",
    err = s.startsWith("error");
  stxt.textContent = ok
    ? wifi
      ? "PC ready \u2022 Wi-Fi"
      : "PC ready"
    : s === "idle"
      ? "Reconnecting…"
      : s === "error: key"
        ? "API key not accepted. Run the setup again"
        : s === "error: pc"
          ? "PC not connected over Bluetooth"
          : s === "error: wifi"
            ? "PC not connected over Wi-Fi"
            : s === "error: both"
              ? "PC not connected over Wi-Fi or Bluetooth"
              : err
                ? "PC not reachable – is Bluetooth connected?"
                : s;
  dot.className = ok ? "ok" : err ? "err" : "wait";
  link(ok, err);
  if (ok && pendingKb) {
    if (performance.now() - pendingKb < 15000) send({ t: "open_kb", for: pendingFor });
    pendingKb = 0;
  }
}
function connect() {
  const sock = new WebSocket("ws://" + location.host + "/ws?p=" + (FULL ? "type" : "panel"));
  ws = sock;
  lastPong = performance.now();
  sock.onmessage = (e) => {
    try {
      const m = JSON.parse(e.data);
      lastPong = performance.now();
      if (m.t === "status") status(m.s);
      else if (m.t === "layouts") layouts = m.v;
      else if (m.t === "suggest") {
        sugOn = m.on;
        learned = m.learned;
        if (!sugOn) hideChip();
        if (!settings.hidden) showSettings();
      } else if (m.t === "sug") suggested(m);
      else if (m.t === "layout") {
        layout = m.v;
        syms = m.sym || "";
        caps = m.caps || "";
        side.build();
        $("layoutBtn").textContent = m.v.toUpperCase();
        if (!settings.hidden) showSettings();
      } else if (m.t === "skipped") note.textContent = m.n + " skipped: not on the " + (layouts[layout] || layout) + " layout";
      else if (m.t === "speed") {
        speed = m.v;
        $("speedNow").textContent = "Speed " + m.v;
        if (!settings.hidden) showSettings();
      } else if (m.t === "options") setOptions(m);
      else if (m.t === "want") wanted(m.v);
      else if (m.t === "offer")
        send({ t: "take", id: m.id }); // a button of the remote: this page is here and does it
      else if (m.t === "btn") button(m.n);
      else if (m.t === "link") {
        wifi = m.on;
        fine = !!m.fine;
        if (stxt.textContent.startsWith("PC ready")) stxt.textContent = wifi ? "PC ready \u2022 Wi-Fi" : "PC ready";
        if (!settings.hidden) showSettings();
      } else if (m.t === "blocked") {
        const c = m.why === "click";
        cue(c ? "This click needs the PC helper and Wi-Fi" : "Windows blocks this over Wi-Fi", "bad", 2000);
        if (!c) {
          note.textContent = "Windows blocks this over Wi-Fi";
          side.show();
        }
      } else if (m.t === "nosearch") cue("Search stopped", "bad", 2000);
      else if (m.t === "dragfail") {
        if (mb && mb.sticky) mb = null;
        pad.classList.remove("drag", "right");
        cue("PC helper didn\u2019t answer", "bad", 2000);
      } else if (m.t === "drag") {
        dragOK = m.on;
        rightOK = !!m.right;
        hint();
      } else if (m.t === "pc") {
        pc = m;
        if (!m.up) sleepAsked = -1e9;
        document.body.classList.toggle("wake", m.wake && !m.up);
      } else if (m.t === "pcfail") cue(m.why, "bad", 2000);
      else if (m.t === "full") note.textContent = "Too much text at once: some was not sent";
      else if (m.t === "caret") pcFocus(m);
    } catch (_) {}
  };
  sock.onclose = () => {
    if (ws !== sock) return;
    status("idle");
    setTimeout(connect, 1000);
  };
}
function reconnectNow() {
  const old = ws;
  ws = null;
  status("idle");
  if (old) {
    old.onclose = null;
    old.onmessage = null;
    try {
      old.close();
    } catch (_) {}
  }
  connect();
}
setInterval(() => {
  if (!ws || ws.readyState !== 1) return;
  if (performance.now() - lastPong > 3500) {
    reconnectNow();
    return;
  }
  try {
    ws.send('{"t":"ping"}');
  } catch (_) {}
}, 1000);
// Back from sleep: check the link straight away (an unanswered check reconnects within ~1 s).
document.addEventListener("visibilitychange", () => {
  if (document.hidden || !ws || ws.readyState !== 1) return;
  lastPong = Math.min(lastPong, performance.now() - 2500);
  try {
    ws.send('{"t":"ping"}');
  } catch (_) {}
});
const send = (o) => {
  if (ws && ws.readyState === 1) ws.send(JSON.stringify(o));
};
connect();
