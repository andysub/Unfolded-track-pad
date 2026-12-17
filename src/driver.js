"use strict";
// PC Trackpad - Unfolded Circle custom integration
// Serves a swipe trackpad page (shown in a web view on the remote) and turns it into
// mouse moves, clicks, scrolling and keys for a PC paired with the remote over Bluetooth.
// It drives the remote's own Bluetooth HID entity through the local Core REST API.

const fs = require("fs");
const path = require("path");
const http = require("http");
const crypto = require("crypto");
const WebSocket = require("ws");
const uc = require("@unfoldedcircle/integration-api");
const { LAYOUTS, textToCommands } = require("./keymap");

const PAGE_PORT = 10778;
const PAGE_HOST = "127.0.0.1";
const CORE_HOSTS = ["127.0.0.1", "localhost"]; // the Core API listens on port 80 on the remote
const KEY_NAME = "PC Trackpad";
const COMBINE_XY = false; // set true if "MOUSE_X_n+MOUSE_Y_n" turns out to move both axes in one call
const LOG = (...a) => console.log(new Date().toISOString(), "[pc-trackpad]", ...a);

const driver = new uc.IntegrationAPI();
const cfgFile = () => path.join(driver.getConfigDirPath(), "pc_trackpad.json");

let cfg = { api_key: "", bt_entity: "uc_bt.main.profile1", core_host: "", page_token: "", layout: "uk" };
function loadCfg() {
  let saved = {};
  try { saved = JSON.parse(fs.readFileSync(cfgFile(), "utf8")); cfg = Object.assign(cfg, saved); } catch (_) {}
  // Labs are opt-in (setup checkbox). Installs that already used the keyboard lab keep them.
  if (cfg.labs === undefined) { cfg.labs = "kb_autopop" in saved; saveCfg(); }
  if (!cfg.page_token) { cfg.page_token = crypto.randomBytes(18).toString("hex"); saveCfg(); }
  // A separate, low-privilege token for the optional PC helper: it can only report the PC's
  // focused control and open / focus the keyboard view, never type or move the mouse.
  if (!cfg.agent_token) { cfg.agent_token = crypto.randomBytes(12).toString("hex"); saveCfg(); }
  if (cfg.kb_autopop) { cfg.kb_autopop = false; saveCfg(); }       // lab switch: off after every start
}
function saveCfg() {
  try { fs.writeFileSync(cfgFile(), JSON.stringify(cfg)); } catch (e) { LOG("save failed", e.message); }
}

// ---------------------------------------------------------------- Core REST API
const agent = new http.Agent({ keepAlive: true, maxSockets: 2 });
function core(method, apiPath, { body, basicPin, host } = {}) {
  return new Promise((resolve, reject) => {
    const data = body === undefined ? null : Buffer.from(JSON.stringify(body));
    const headers = { Accept: "application/json" };
    if (data) { headers["Content-Type"] = "application/json"; headers["Content-Length"] = data.length; }
    if (basicPin) headers.Authorization = "Basic " + Buffer.from("web-configurator:" + basicPin).toString("base64");
    else if (cfg.api_key) headers.Authorization = "Bearer " + cfg.api_key;
    const req = http.request({ host: host || cfg.core_host || CORE_HOSTS[0], port: 80, path: "/api" + apiPath,
      method, headers, agent, timeout: 4000 }, (res) => {
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => {
        const text = Buffer.concat(chunks).toString();
        let json = null; try { json = text ? JSON.parse(text) : null; } catch (_) {}
        resolve({ status: res.statusCode, json, text });
      });
    });
    req.on("timeout", () => req.destroy(new Error("core API timeout")));
    req.on("error", reject);
    if (data) req.write(data);
    req.end();
  });
}

async function findCoreHost(pin) {
  for (const h of CORE_HOSTS) {
    try { const r = await core("GET", "/system", { basicPin: pin, host: h }); if (r.status === 200) return h; LOG(h, "->", r.status); }
    catch (e) { LOG("core at", h, "unreachable:", e.message); }
  }
  return null;
}

async function createApiKey(pin) {
  const body = { name: KEY_NAME, scopes: ["admin"] };
  let r = await core("POST", "/auth/api_keys", { body, basicPin: pin });
  if (r.status === 401 || r.status === 403) throw new Error("PIN rejected");
  if (r.status !== 201) {
    // A key with this name already exists (e.g. after a reinstall): revoke it and try again.
    const list = await core("GET", "/auth/api_keys?limit=100", { basicPin: pin });
    const old = (list.json || []).find((k) => k.name === KEY_NAME);
    if (old) { await core("DELETE", "/auth/api_keys/" + encodeURIComponent(old.key_id), { basicPin: pin }); }
    r = await core("POST", "/auth/api_keys", { body, basicPin: pin });
  }
  if (r.status !== 201 || !r.json?.api_key) throw new Error("API key not created (" + r.status + " " + r.text.slice(0, 120) + ")");
  return r.json.api_key;
}

async function checkAccess() {
  const r = await core("GET", "/entities/" + encodeURIComponent(cfg.bt_entity));
  if (r.status === 200) return r.json;
  const err = new Error(r.status === 401 || r.status === 403 ? "API key not accepted" : "BT entity " + r.status);
  err.status = r.status; throw err;
}

// ---------------------------------------------------------------- Bluetooth HID sender
// Pointer movement is accumulated and sent one request at a time, so a slow request never
// builds a backlog: whatever moved in the meantime goes out in the next request.
const hid = {
  accX: 0, accY: 0, accW: 0, queue: [], busy: false, status: "idle",
  move(dx, dy) { this.accX += dx; this.accY += dy; this.pump(); },
  wheel(n) { this.accW += n; this.pump(); },
  cmd(c) { if (this.queue.length < 20) this.queue.push(c); this.pump(); },
  type(cmds) { if (this.queue.length + cmds.length <= 600) this.queue.push(...cmds); this.pump(); },
  async send(command) {
    const r = await core("PUT", "/entities/" + encodeURIComponent(cfg.bt_entity) + "/command",
      { body: { cmd_id: "remote.send_cmd", params: { command } } });
    if (r.status >= 300) throw Object.assign(new Error("HID " + r.status + " " + (r.json?.message || "")), { status: r.status });
  },
  async pump() {
    if (this.busy) return;
    this.busy = true;
    const clamp = (v) => Math.max(-127, Math.min(127, Math.trunc(v)));
    try {
      for (;;) {
        if (this.queue.length) { await this.send(this.queue.shift()); continue; }
        const dx = clamp(this.accX), dy = clamp(this.accY);
        if (dx || dy) {
          this.accX -= dx; this.accY -= dy;
          if (COMBINE_XY && dx && dy) await this.send(`MOUSE_X_${dx}+MOUSE_Y_${dy}`);
          else { if (dx) await this.send(`MOUSE_X_${dx}`); if (dy) await this.send(`MOUSE_Y_${dy}`); }
          continue;
        }
        const w = clamp(this.accW);
        if (w) { this.accW -= w; await this.send(`MOUSE_WHEEL_${w}`); continue; }
        break;
      }
      setStatus("ready");
    } catch (e) {
      this.accX = this.accY = this.accW = 0; this.queue.length = 0;
      setStatus(e.status === 401 || e.status === 403 ? "error: key" : "error: " + e.message);
    } finally { this.busy = false; }
  },
};

// Named actions the page may ask for (nothing else is forwarded).
const ACTIONS = {
  UP: "KEY_UP_ARROW", DOWN: "KEY_DOWN_ARROW", LEFT: "KEY_LEFT_ARROW", RIGHT: "KEY_RIGHT_ARROW",
  ENTER: "KEY_RETURN", ESC: "KEY_ESC", START: "LCTRL+KEY_ESC", TASKVIEW: "LGUI+KEY_TAB",
  LCLICK: "MOUSE_BTN_1", RCLICK: "MOUSE_BTN_2", MCLICK: "MOUSE_BTN_3",
  PLAYPAUSE: "CONSUMER_PLAY_PAUSE", FULLSCREEN: "KEY_F11", SPACE: "KEY_SPACE",
  BACKSPACE: "KEY_BACKSPACE", TAB: "KEY_TAB", DELETE: "KEY_DELETE",
  ALTTAB: "LALT+KEY_TAB", COPY: "LCTRL+KEY_C", PASTE: "LCTRL+KEY_V",
  DESKTOP: "LGUI+KEY_D", ZOOMIN: "LCTRL+KEY_EQUAL", ZOOMOUT: "LCTRL+KEY_MINUS",
  MENU: "KEY_APPLICATION",
  // Windows Mouse Keys: numpad 0 (Ins) locks the mouse button down, numpad . (Del) releases it.
  MKLOCK: "KEYPAD_0", MKREL: "KEYPAD_DOT",
  // browser / shape gestures
  BACKNAV: "LALT+KEY_LEFT_ARROW", FWDNAV: "LALT+KEY_RIGHT_ARROW", REFRESH: "KEY_F5",
  CLOSETAB: "LCTRL+KEY_W", NEWTAB: "LCTRL+KEY_T", NEXTTAB: "LCTRL+KEY_TAB",
};

// ---------------------------------------------------------------- page server
const clients = new Set();
function setStatus(s) {
  if (hid.status === s) return;
  hid.status = s; LOG("status", s);
  for (const c of clients) { try { c.send(JSON.stringify({ t: "status", s })); } catch (_) {} }
}
function authorised(req) {
  const ck = req.headers.cookie || "";
  return ck.split(";").some((p) => p.trim() === "tpk=" + cfg.page_token);
}

const PAGE = fs.readFileSync(path.join(__dirname, "public", "index.html"));
const LAB_PAGE = fs.readFileSync(path.join(__dirname, "public", "lab.html"));
const KBLAB_PAGE = fs.readFileSync(path.join(__dirname, "public", "kblab.html"));
const server = http.createServer((req, res) => {
  if (req.method === "POST" && req.url === "/caret") return caretRequest(req, res);
  if (!authorised(req)) { res.writeHead(403); return res.end("forbidden"); }
  if (req.url === "/kblab" || req.url.startsWith("/kblab?")) {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
    return res.end(KBLAB_PAGE);
  }
  if (req.url === "/" || req.url.startsWith("/?")) {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
    return res.end(PAGE);
  }
  if (req.url === "/lab" || req.url.startsWith("/lab?")) {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
    return res.end(LAB_PAGE);
  }
  if (req.url === "/type" || req.url.startsWith("/type?")) {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
    return res.end(PAGE);
  }
  res.writeHead(404); res.end();
});
const wss = new WebSocket.Server({ noServer: true });
server.on("upgrade", (req, sock, head) => {
  if (!authorised(req) || !req.url.startsWith("/ws")) { sock.destroy(); return; }
  wss.handleUpgrade(req, sock, head, (ws) => wss.emit("connection", ws, req));
});
wss.on("connection", (ws, req) => {
  clients.add(ws);
  ws.page = ((req && req.url) || "").split("p=")[1] || "?";
  evlog("page open:", ws.page);
  // a page that opens while the PC is already in a text field shows the type bar straight away
  if (lastCaret && Date.now() - lastCaret.at < 10 * 60000) { try { ws.send(JSON.stringify(lastCaret)); } catch (_) {} }
  ws.send(JSON.stringify({ t: "status", s: hid.status }));
  ws.send(JSON.stringify({ t: "layout", v: cfg.layout }));
  checkAccess().then(() => setStatus("ready"))
    .catch((e) => setStatus(e.status === 401 || e.status === 403 ? "error: key" : "error: " + e.message));
  ws.on("message", (data) => {
    let m; try { m = JSON.parse(data.toString()); } catch (_) { return; }
    if (m.t === "ping") { try { ws.send('{"t":"pong"}'); } catch (_) {} return; }
    const num = (v) => Math.max(-500, Math.min(500, Math.round(Number(v) || 0)));
    if (m.t === "m") hid.move(num(m.dx), num(m.dy));
    else if (m.t === "s") hid.wheel(num(m.n));
    else if (m.t === "a" && Object.prototype.hasOwnProperty.call(ACTIONS, m.n)) hid.cmd(ACTIONS[m.n]);
    else if (m.t === "open_kb") openKeyboard();
    else if (m.t === "diag") LOG("touch test:", JSON.stringify(m).slice(0, 300));
    else if (m.t === "lab" && LAB_KEYS.includes(m.k)) labReport(m.k, String(m.v || ""));
    else if (m.t === "kb_hello") {
      ws.kblab = true;
      ws.send(JSON.stringify({ t: "kb_state", auto: !!cfg.kb_autopop }));
      if (kbPending && Date.now() - kbPending.at < 30000) { ws.send(JSON.stringify({ t: "kb_focus", why: kbPending.why })); evlog("focus sent after", kbPending.why); kbPending = null; }
    }
    else if (m.t === "kb_echo") { evlog("test: focus from integration in", m.delay, "ms"); }
    if (m.t === "kb_echo") { const d = Math.max(0, Math.min(10000, Number(m.delay) || 0)); setTimeout(() => { try { ws.send(JSON.stringify({ t: "kb_focus", why: "msg" })); } catch (_) {} }, d); }
    else if (m.t === "kb_reopen") { evlog("test: reopen in", m.delay, "ms"); }
    if (m.t === "kb_reopen") { const d = Math.max(0, Math.min(15000, Number(m.delay) || 0)); setTimeout(() => { kbPending = { why: "reopen", at: Date.now() }; openView(KBLAB_ENTITY); }, d); }
    else if (m.t === "kb_auto") { cfg.kb_autopop = !!m.on; saveCfg(); evlog("auto-pop", cfg.kb_autopop ? "on" : "off"); }
    else if (m.t === "txt" && typeof m.s === "string") {
      const { cmds, skipped } = textToCommands(m.s.slice(0, 200), cfg.layout);
      hid.type(cmds);
      if (skipped) ws.send(JSON.stringify({ t: "skipped", n: skipped }));
    } else if (m.t === "layout" && Object.prototype.hasOwnProperty.call(LAYOUTS, m.v)) {
      cfg.layout = m.v; saveCfg();
      for (const c of clients) { try { c.send(JSON.stringify({ t: "layout", v: cfg.layout })); } catch (_) {} }
    }
  });
  ws.on("close", () => { clients.delete(ws); evlog("page closed:", ws.page); });
});

// Opens the full-screen typing page, where the remote shows its own keyboard.
const KB_ENTITY = "pc_trackpad.main.pc_keyboard";
async function openView(entity) {
  try {
    const r = await core("PUT", "/entities/" + encodeURIComponent(entity) + "/command", { body: { cmd_id: "webview.open" } });
    evlog("open", entity.split(".").pop(), "->", r.status);
  } catch (e) { evlog("open", entity.split(".").pop(), "failed:", e.message); }
}
const openKeyboard = () => openView(KB_ENTITY);

// ---------------------------------------------------------------- PC focus reports (keyboard lab)
// An optional helper on the PC posts the focused control whenever it changes. With auto-pop on,
// focusing a text field on the PC focuses the keyboard lab's field, or opens the lab first.
const KBLAB_ENTITY = "pc_trackpad.main.pc_kblab";
let kbPending = null, caretWasEditable = false, lastCaret = null;
const caretHist = [];
function caretRequest(req, res) {
  if (req.headers["x-agent-token"] !== cfg.agent_token) { res.writeHead(403); return res.end("forbidden"); }
  let body = "";
  req.on("data", (c) => { body += c; if (body.length > 4000) req.destroy(); });
  req.on("end", () => {
    let m = {}; try { m = JSON.parse(body); } catch (_) {}
    const c = { t: "caret", editable: !!m.editable, ctype: String(m.ctype || "").slice(0, 30), name: String(m.name || "").slice(0, 60),
      cls: String(m.cls || "").slice(0, 40), proc: String(m.proc || "").slice(0, 30) };
    for (const ws of clients) { try { ws.send(JSON.stringify(c)); } catch (_) {} }
    lastCaret = { ...c, at: Date.now() };
    if (c.editable !== caretWasEditable) evlog("PC", c.editable ? "TEXT" : "left text:", c.ctype, c.proc, JSON.stringify(c.name.slice(0, 20)));
    caretHist.unshift((c.editable ? "TEXT " : "- ") + c.ctype + " " + c.proc + " " + JSON.stringify(c.name.slice(0, 24))); caretHist.length = Math.min(caretHist.length, 8);
    driver.updateEntityAttributes("pc_lab_caret", { [uc.SensorAttributes.State]: "ON", [uc.SensorAttributes.Value]: caretHist.join(" | ") });
    // Keyboard lab only: focus its field if the lab is open. The lab is never opened for this any
    // more: it took over the screen from the trackpad (one-tap typing replaced it).
    if (c.editable && !caretWasEditable && cfg.kb_autopop) {
      const open = [...clients].filter((w) => w.kblab);
      if (open.length) { for (const w of open) w.send(JSON.stringify({ t: "kb_focus", why: "caret" })); evlog("lab auto-pop: focus sent to open lab"); }
    }
    caretWasEditable = c.editable;
    res.writeHead(204); res.end();
  });
}

// ---------------------------------------------------------------- touch slider -> scroll wheel
// The Remote 3's touch slider can be pointed at a media player's volume (or a light's brightness).
// These entities aren't real devices: whatever level the slider sets is turned into scroll-wheel
// notches. A pause starts a new swipe (so a slider that jumps to the finger's position doesn't
// cause a big scroll), and the level is put back to the middle afterwards so there's always room
// to scroll both ways.
const SCROLL_PLAYER = "pc_scroll", SCROLL_LIGHT = "pc_scroll_light";
const SLIDER_MID = 50, SLIDER_PER_NOTCH = 3, SLIDER_GAP_MS = 400, SLIDER_RESET_MS = 700, SLIDER_DIR = -1;
const slider = { last: SLIDER_MID, t: 0, acc: 0, reset: null, swipe: null, history: [] };
// Each swipe is summarised (updates, duration, gaps, values, notches) and the last three are shown
// in the PC Scroll entity's media fields, so the slider's behaviour can be read without the logs.
function closeSwipe() {
  const w = slider.swipe; if (!w) return;
  slider.swipe = null;
  const gaps = w.times.slice(1).map((t, i) => t - w.times[i]);
  const med = gaps.length ? gaps.slice().sort((a, b) => a - b)[Math.floor(gaps.length / 2)] : 0;
  const steps = w.values.slice(1).map((v, i) => Math.abs(v - w.values[i]));
  const sum = `${w.values.length} upd ${w.times[w.times.length - 1] - w.times[0]}ms gap med ${med} max ${gaps.length ? Math.max(...gaps) : 0}ms ` +
    `${w.values[0]}→${w.values[w.values.length - 1]} step max ${steps.length ? Math.max(...steps) : 0} notches ${w.notches}`;
  const raw = w.values.slice(0, 40).map((v, i) => `${i ? w.times[i] - w.times[i - 1] : 0}:${v}`).join(" ");
  slider.history.unshift(sum + " | " + raw);
  slider.history.length = Math.min(slider.history.length, 3);
  LOG("slider swipe:", sum, "|", raw);
  driver.updateEntityAttributes(SCROLL_PLAYER, {
    [uc.MediaPlayerAttributes.MediaTitle]: slider.history[0] || "",
    [uc.MediaPlayerAttributes.MediaArtist]: slider.history[1] || "",
    [uc.MediaPlayerAttributes.MediaAlbum]: slider.history[2] || "",
  });
}
function sliderLevel(level, src) {
  const v = Math.max(0, Math.min(100, Number(level)));
  if (!Number.isFinite(v)) return;
  const now = Date.now();
  if (now - slider.t > SLIDER_GAP_MS) {
    closeSwipe();
    slider.last = v; slider.acc = 0; slider.swipe = { times: [], values: [], notches: 0 };
  }
  if (!slider.swipe) slider.swipe = { times: [], values: [], notches: 0 };
  slider.swipe.times.push(now); slider.swipe.values.push(Math.round(v * 10) / 10);
  slider.acc += v - slider.last; slider.last = v; slider.t = now;
  const n = Math.trunc(slider.acc / SLIDER_PER_NOTCH);
  if (n) { slider.acc -= n * SLIDER_PER_NOTCH; slider.swipe.notches += SLIDER_DIR * n; hid.wheel(SLIDER_DIR * n); }
  publishSlider(v);
  clearTimeout(slider.reset);
  slider.reset = setTimeout(() => { closeSwipe(); slider.last = SLIDER_MID; publishSlider(SLIDER_MID); }, SLIDER_RESET_MS);
}
function publishSlider(v) {
  driver.updateEntityAttributes(SCROLL_PLAYER, { [uc.MediaPlayerAttributes.Volume]: Math.round(v) });
  driver.updateEntityAttributes(SCROLL_LIGHT, { state: "ON", brightness: Math.round(v * 2.55) });
}
async function scrollCmd(entity, cmd, params) {
  if (cmd === "volume") sliderLevel(params?.volume, "volume");
  else if (cmd === "volume_up") hid.wheel(SLIDER_DIR);     // same direction as sliding the level up
  else if (cmd === "volume_down") hid.wheel(-SLIDER_DIR);
  else if (cmd === "on" && params && params.brightness !== undefined) sliderLevel(Number(params.brightness) / 2.55, "brightness");
  return uc.StatusCodes.Ok;
}
function scrollEntities() {
  return [
    new uc.MediaPlayer(SCROLL_PLAYER, { en: "PC Scroll" }, {
      features: [uc.MediaPlayerFeatures.Volume, uc.MediaPlayerFeatures.VolumeUpDown, uc.MediaPlayerFeatures.MediaTitle,
        uc.MediaPlayerFeatures.MediaArtist, uc.MediaPlayerFeatures.MediaAlbum],
      attributes: { [uc.MediaPlayerAttributes.State]: uc.MediaPlayerStates.On, [uc.MediaPlayerAttributes.Volume]: SLIDER_MID },
      cmdHandler: scrollCmd,
    }),
    new uc.Light(SCROLL_LIGHT, { en: "PC Scroll (light)" }, {
      features: [uc.LightFeatures.OnOff, uc.LightFeatures.Dim],
      attributes: { state: "ON", brightness: Math.round(SLIDER_MID * 2.55) },
      cmdHandler: scrollCmd,
    }),
  ];
}

// ---------------------------------------------------------------- lab (capability probe + gesture lab)
// The lab page reports what the remote's web view can do. Each part of the report is shown as
// the value of a "PC Lab …" sensor, so it can be read on the remote and through the Core API.
const LAB_KEYS = ["env", "apis", "device", "keys", "motion", "gestures", "kb"];
const labLast = {};
// A short log kept by the integration itself (shown on the "PC Lab log" sensor), so a test can be
// reviewed even when a page never reported anything.
const evLines = [];
function evlog(...a) {
  const t = new Date().toTimeString().slice(0, 8);
  evLines.unshift(t + " " + a.join(" ")); evLines.length = Math.min(evLines.length, 14);
  LOG("ev", a.join(" "));
  driver.updateEntityAttributes("pc_lab_log", { [uc.SensorAttributes.State]: "ON", [uc.SensorAttributes.Value]: evLines.join(" | ").slice(0, 1500) });
}
function labReport(k, v) {
  v = v.replace(/[\u0000-\u001f]/g, " ").slice(0, 600);
  if (labLast[k] === v) return;
  labLast[k] = v;
  LOG("lab", k + ":", v);
  if (k === "kb" && v) evlog("kb answers:", v.split(" | ").slice(-1)[0]);
  driver.updateEntityAttributes("pc_lab_" + k, { [uc.SensorAttributes.State]: "ON", [uc.SensorAttributes.Value]: v || "-" });
}
function labEntities() {
  const page = (id, name, extra) => new uc.Webview(id, { en: name }, {
    attributes: { state: "ON" },
    options: {
      url: `http://${PAGE_HOST}:${PAGE_PORT}/lab`,
      cookies: [{ name: "tpk", value: cfg.page_token, http_only: true, path: "/" }],
      background_color: "#0B0D12",
      zoom: 100,
      show_navigation: false,
      // Every button that can be sent to the page is, so the probe sees which ones arrive.
      // BACK keeps closing the view; volume and mute stay with the AV receiver.
      buttons: {
        CHANNEL_UP: { action: "key", key: "ChannelUp" },
        CHANNEL_DOWN: { action: "key", key: "ChannelDown" },
        PLAY: { action: "key", key: "MediaPlayPause" },
        PREV: { action: "key", key: "MediaTrackPrevious" },
        NEXT: { action: "key", key: "MediaTrackNext" },
        STOP: { action: "key", key: "MediaStop" },
        RECORD: { action: "key", key: "MediaRecord" },
        MENU: { action: "key", key: "ContextMenu" },
        VOLUME_UP: { action: "pass" },
        VOLUME_DOWN: { action: "pass" },
        MUTE: { action: "pass" },
      },
      ...extra,
    },
  });
  const sensors = LAB_KEYS.map((k) => new uc.Sensor("pc_lab_" + k, { en: "PC Lab " + k }, {
    deviceClass: uc.SensorDeviceClasses.Custom,
    attributes: { [uc.SensorAttributes.State]: "ON", [uc.SensorAttributes.Value]: labLast[k] || "-" },
  }));
  const kblab = new uc.Webview("pc_kblab", { en: "Keyboard Lab" }, {
    attributes: { state: "ON" },
    options: {
      url: `http://${PAGE_HOST}:${PAGE_PORT}/kblab`,
      cookies: [{ name: "tpk", value: cfg.page_token, http_only: true, path: "/" }],
      background_color: "#0B0D12", zoom: 100, show_navigation: false,
      buttons: { VOLUME_UP: { action: "pass" }, VOLUME_DOWN: { action: "pass" }, MUTE: { action: "pass" } },
    },
  });
  // The PC helper's token, so the helper script can be set up from here. It only allows focus reports.
  const evSensor = new uc.Sensor("pc_lab_log", { en: "PC Lab log" }, {
    deviceClass: uc.SensorDeviceClasses.Custom,
    attributes: { [uc.SensorAttributes.State]: "ON", [uc.SensorAttributes.Value]: evLines.join(" | ") || "-" },
  });
  const agent = new uc.Sensor("pc_lab_agent", { en: "PC Lab helper token" }, {
    deviceClass: uc.SensorDeviceClasses.Custom,
    attributes: { [uc.SensorAttributes.State]: "ON", [uc.SensorAttributes.Value]: cfg.agent_token },
  });
  // A second copy with the device state API, separate in case the firmware refuses the option.
  return [page("pc_lab", "PC Lab", {}), page("pc_lab_dev", "PC Lab (device API)", { device_api: true }), kblab, agent, evSensor, ...sensors];
}

// ---------------------------------------------------------------- UC integration
function keyboardEntity() {
  return new uc.Webview("pc_keyboard", { en: "PC Keyboard" }, {
    icon: "uc:keyboard",
    attributes: { state: "ON" },
    options: {
      url: `http://${PAGE_HOST}:${PAGE_PORT}/type`,
      cookies: [{ name: "tpk", value: cfg.page_token, http_only: true, path: "/" }],
      background_color: "#0B0D12",
      zoom: 100,
      show_navigation: false,
      buttons: {
        DPAD_MIDDLE: { action: "function", function: "focus_next" },
        CHANNEL_UP: { action: "key", key: "ChannelUp" },       // hold CH+ / CH− and slide to scroll
        CHANNEL_DOWN: { action: "key", key: "ChannelDown" },
        VOLUME_UP: { action: "pass" },
        VOLUME_DOWN: { action: "pass" },
        MUTE: { action: "pass" },
      },
    },
  });
}

function webviewEntity() {
  return new uc.Webview("pc_trackpad", { en: "PC Trackpad" }, {
    icon: "uc:mouse",
    attributes: { state: "ON" },
    options: {
      url: `http://${PAGE_HOST}:${PAGE_PORT}/`,
      cookies: [{ name: "tpk", value: cfg.page_token, http_only: true, path: "/" }],
      background_color: "#0B0D12",
      zoom: 100,
      show_navigation: false,
      // Full screen only (the activity's own button mapping applies in the panel): BACK keeps
      // its default of closing the full-screen view, volume stays with the AV receiver.
      buttons: {
        DPAD_MIDDLE: { action: "function", function: "focus_next" },
        CHANNEL_UP: { action: "key", key: "ChannelUp" },       // hold CH+ / CH− and slide to scroll
        CHANNEL_DOWN: { action: "key", key: "ChannelDown" },
        VOLUME_UP: { action: "pass" },
        VOLUME_DOWN: { action: "pass" },
        MUTE: { action: "pass" },
      },
    },
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// After the PIN step, one more screen shows the token for the optional PC helper (one-tap typing),
// so it can be copied from the web configurator.
function helperScreen() {
  return new uc.RequestUserInput({ en: "Optional: one-tap typing" }, [
    { id: "helper", label: { en: "PC helper token" }, field: { label: { value: { en:
      "To make the type bar appear when you click into a text field on the PC, run the small helper from the " +
      "project's tools folder on the PC (see the README) with this remote's address and this token:\n\n" +
      cfg.agent_token + "\n\nThe token only lets the helper report which control has the focus; it can't type or click. " +
      "Without the helper everything else works as usual." } } } },
  ]);
}

async function setupHandler(msg) {
  if (msg instanceof uc.UserDataResponse) return new uc.SetupComplete();
  if (!(msg instanceof uc.DriverSetupRequest)) return new uc.SetupComplete();
  cfg.labs = String(msg.setupData.labs) === "true";
  const pin = String(msg.setupData.pin || "").trim();
  const ent = String(msg.setupData.bt_entity || "").trim();
  if (ent) cfg.bt_entity = ent;
  if (!pin) { LOG("no PIN given"); return new uc.SetupError("AUTHORIZATION_ERROR"); }
  try {
    const host = await findCoreHost(pin);
    if (!host) { LOG("Core API not reachable or PIN wrong"); return new uc.SetupError("CONNECTION_REFUSED"); }
    cfg.core_host = host;
    cfg.api_key = await createApiKey(pin);
    saveCfg();
    // A new key may need approving on the remote first: wait up to 90 s for it to work.
    for (let i = 0; i < 45; i++) {
      try { await checkAccess(); LOG("API key active"); break; }
      catch (e) { if (i === 44) throw e; await sleep(2000); }
    }
    driver.clearAvailableEntities();
    driver.addAvailableEntity(webviewEntity());
    driver.addAvailableEntity(keyboardEntity());
    for (const e of scrollEntities()) driver.addAvailableEntity(e);
    if (cfg.labs) for (const e of labEntities()) driver.addAvailableEntity(e);
    saveCfg();
    return helperScreen();
  } catch (e) {
    LOG("setup failed:", e.message);
    return new uc.SetupError(/PIN|key/i.test(e.message) ? "AUTHORIZATION_ERROR" : "OTHER");
  }
}

loadCfg();
driver.init(path.join(__dirname, "driver.json"), setupHandler);
if (cfg.api_key) {
  driver.addAvailableEntity(webviewEntity()); driver.addAvailableEntity(keyboardEntity());
  for (const e of scrollEntities()) driver.addAvailableEntity(e);
  if (cfg.labs) for (const e of labEntities()) driver.addAvailableEntity(e);
}
driver.on(uc.Events.Connect, async () => { await driver.setDeviceState(uc.DeviceStates.Connected); });
driver.on(uc.Events.Disconnect, async () => { await driver.setDeviceState(uc.DeviceStates.Disconnected); });
server.listen(PAGE_PORT, "0.0.0.0", () => LOG("trackpad page on port", PAGE_PORT));
