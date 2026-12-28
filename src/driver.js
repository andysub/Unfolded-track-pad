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
const { LAYOUTS, LAYOUT_NAMES, shortcut, textToCommands } = require("./keymap");
const speller = require("./suggest");
const options = require("./options");
const wifiLink = require("./wifi");

const PAGE_PORT = 10778;
const PAGE_HOST = "127.0.0.1";
const CORE_HOSTS = ["127.0.0.1", "localhost"]; // the Core API listens on port 80 on the remote
const KEY_NAME = "PC Trackpad";
const CORE_PORT = Number(process.env.UC_CORE_PORT) || 80; // only the tests change this
let combineXY = true; // "MOUSE_X_n+MOUSE_Y_n" moves both axes in one request; switched off if the firmware refuses it
const LOG = (...a) => console.log(new Date().toISOString(), "[pc-trackpad]", ...a);

const driver = new uc.IntegrationAPI();
const cfgFile = () => path.join(driver.getConfigDirPath(), "pc_trackpad.json");

let cfg = { api_key: "", bt_entity: "uc_bt.main.profile1", core_host: "", page_token: "", layout: "uk", speed: 3, opt: options.read() };
function loadCfg() {
  let saved = {};
  try {
    saved = JSON.parse(fs.readFileSync(cfgFile(), "utf8"));
    cfg = Object.assign(cfg, saved);
  } catch (_) {}
  cfg.opt = options.read(cfg.opt);
  // settings of the removed test labs (1.6.x)
  if ("labs" in cfg || "kb_autopop" in cfg) {
    delete cfg.labs;
    delete cfg.kb_autopop;
    saveCfg();
  }
  if (!cfg.page_token) {
    cfg.page_token = crypto.randomBytes(18).toString("hex");
    saveCfg();
  }
  // A separate, low-privilege token for the optional PC helper: it can report the PC's focused
  // control, learn when to hold the left button for a drag, and read the log (/log), never type or open anything.
  if (!cfg.agent_token) {
    cfg.agent_token = crypto.randomBytes(12).toString("hex");
    saveCfg();
  }
  // The key for the Wi-Fi way to the PC, which can move the pointer and type. Shown in the setup only, never sent or logged.
  if (!/^[0-9a-f]{32}$/.test(cfg.wifi_key || "")) {
    cfg.wifi_key = crypto.randomBytes(16).toString("hex");
    saveCfg();
  }
}
function saveCfg() {
  try {
    fs.writeFileSync(cfgFile(), JSON.stringify(cfg));
  } catch (e) {
    LOG("save failed", e.message);
  }
}

// ---------------------------------------------------------------- Core REST API
const agent = new http.Agent({ keepAlive: true, maxSockets: 2 });
// file: { name, type, data } is sent as a form upload instead of a JSON body.
function core(method, apiPath, { body, basicPin, host, file } = {}) {
  return new Promise((resolve, reject) => {
    const mark = "----pctp" + crypto.randomBytes(8).toString("hex");
    const data = file
      ? Buffer.concat([
          Buffer.from(
            `--${mark}\r\nContent-Disposition: form-data; name="file"; filename="${file.name}"\r\nContent-Type: ${file.type}\r\n\r\n`,
          ),
          file.data,
          Buffer.from(`\r\n--${mark}--\r\n`),
        ])
      : body === undefined
        ? null
        : Buffer.from(JSON.stringify(body));
    const headers = { Accept: "application/json" };
    if (data) {
      headers["Content-Type"] = file ? "multipart/form-data; boundary=" + mark : "application/json";
      headers["Content-Length"] = data.length;
    }
    if (basicPin) headers.Authorization = "Basic " + Buffer.from("web-configurator:" + basicPin).toString("base64");
    else if (cfg.api_key) headers.Authorization = "Bearer " + cfg.api_key;
    const req = http.request(
      { host: host || cfg.core_host || CORE_HOSTS[0], port: CORE_PORT, path: "/api" + apiPath, method, headers, agent, timeout: 4000 },
      (res) => {
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => {
          const text = Buffer.concat(chunks).toString();
          let json = null;
          try {
            json = text ? JSON.parse(text) : null;
          } catch (_) {}
          resolve({ status: res.statusCode, json, text });
        });
      },
    );
    req.on("timeout", () => req.destroy(new Error("core API timeout")));
    req.on("error", reject);
    if (data) req.write(data);
    req.end();
  });
}

async function findCoreHost(pin) {
  let refused = false; // it answered, but not to this PIN
  for (const h of CORE_HOSTS) {
    try {
      const r = await core("GET", "/system", { basicPin: pin, host: h });
      if (r.status === 200) return { host: h };
      LOG(h, "->", r.status);
      refused = refused || r.status === 401 || r.status === 403;
    } catch (e) {
      LOG("core at", h, "unreachable:", e.message);
    }
  }
  return { host: null, refused };
}

async function createApiKey(pin) {
  const body = { name: KEY_NAME, scopes: ["admin"] };
  let r = await core("POST", "/auth/api_keys", { body, basicPin: pin });
  if (r.status === 401 || r.status === 403) throw new Error("PIN rejected");
  if (r.status !== 201) {
    // A key with this name already exists (e.g. after a reinstall): revoke it and try again.
    const list = await core("GET", "/auth/api_keys?limit=100", { basicPin: pin });
    const old = (list.json || []).find((k) => k.name === KEY_NAME);
    if (old) {
      await core("DELETE", "/auth/api_keys/" + encodeURIComponent(old.key_id), { basicPin: pin });
    }
    r = await core("POST", "/auth/api_keys", { body, basicPin: pin });
  }
  if (r.status !== 201 || !r.json?.api_key) throw new Error("API key not created (" + r.status + " " + r.text.slice(0, 120) + ")");
  return r.json.api_key;
}

// The entity also says whether the PC is really connected; firmware that doesn't report it counts as connected.
let pcConnected = true;
const noBluetooth = () => cfg.bt_entity === "none"; // set up for Wi-Fi only
async function checkAccess() {
  if (noBluetooth()) {
    pcConnected = false;
    return null;
  }
  const r = await core("GET", "/entities/" + encodeURIComponent(cfg.bt_entity));
  if (r.status === 200) {
    pcConnected = r.json?.attributes?.connected !== false;
    return r.json;
  }
  const err = new Error(r.status === 401 || r.status === 403 ? "API key not accepted" : "BT entity " + r.status);
  err.status = r.status;
  throw err;
}

async function refreshStatus() {
  try {
    await checkAccess();
    setStatus(pcConnected || viaWifi() ? "ready" : noBluetooth() ? "error: wifi" : cfg.opt.link === "wifi" ? "error: both" : "error: pc");
  } catch (e) {
    if (viaWifi()) return setStatus("ready");
    setStatus(e.status === 401 || e.status === 403 ? "error: key" : "error: " + e.message);
  }
}
// While a page is open, keep an eye on the Bluetooth connection: every 5 s, and every second while it's
// down, since the remote needs a few seconds to reconnect after standby.
let statusTick = 0;
setInterval(() => {
  statusTick++;
  if (clients.size && !hid.busy && (hid.status !== "ready" || statusTick % 5 === 0)) refreshStatus();
}, 1000).unref();

// ---------------------------------------------------------------- Wi-Fi to the PC helper
const wifi = wifiLink.link({
  key: () => cfg.wifi_key,
  log: (s) => evlog(s),
  changed: () => {
    toPages(linkMsg());
    if (clients.size) refreshStatus();
  },
});
const viaWifi = () => (cfg.opt.link === "wifi" || noBluetooth()) && wifi.on();
const fineScroll = () => viaWifi() && wifi.newer();
const linkMsg = () => ({ t: "link", on: viaWifi(), fine: fineScroll() });
let linkShown = false;
setInterval(() => {
  if (viaWifi() !== linkShown) {
    linkShown = !linkShown;
    toPages(linkMsg());
  }
}, 1000).unref();
// What happened to each command since the last line in the log.
const none = () => ({ n: 0, ms: 0, max: 0, late: 0, blocked: 0, lost: 0 });
let air = none();
async function overWifi(what) {
  hid.moved = Date.now();
  const t0 = performance.now(),
    r = await wifi.send(what),
    ms = performance.now() - t0;
  if (r === "ok") {
    air.n++;
    air.ms += ms;
    air.max = Math.max(air.max, ms);
    if (ms > 30) air.late++;
  } else air[r]++;
  return r;
}
function logAir() {
  const a = air;
  air = none();
  if (!(a.n + a.blocked + a.lost)) return;
  evlog(
    `Wi-Fi: ${a.n} sent, ${a.n ? (a.ms / a.n).toFixed(1) : 0} ms on average until the PC has done it, slowest ${Math.round(a.max)} ms, ${a.late} over 30 ms, ${a.blocked} left to Bluetooth, ${a.lost} lost`,
  );
}

// ---------------------------------------------------------------- Bluetooth HID sender
// Pointer movement is accumulated and sent one request at a time, so a slow request never
// builds a backlog: whatever moved in the meantime goes out in the next request.
const clamp = (v) => Math.max(-127, Math.min(127, Math.trunc(v)));
const QUEUE_MAX = 6000;
const REPEATS = new Set([
  "KEY_UP_ARROW",
  "KEY_DOWN_ARROW",
  "KEY_LEFT_ARROW",
  "KEY_RIGHT_ARROW",
  "LCTRL+KEY_EQUAL",
  "LCTRL+KEY_MINUS",
  "LGUI+KEY_EQUAL",
  "LGUI+KEY_MINUS",
]);
const hid = {
  accX: 0,
  accY: 0,
  accW: 0,
  queue: [],
  busy: false,
  status: "idle",
  moves: 0,
  moveMs: 0,
  move(dx, dy) {
    this.accX += dx;
    this.accY += dy;
    this.pump();
  },
  wheel(n) {
    this.accW += n;
    this.pump();
  },
  // Scrolling in 120ths of a notch, which only Wi-Fi can pass on. Over Bluetooth, or where Windows refuses it, they add up to whole notches.
  accF: 0,
  fine(n) {
    this.accF += n;
    this.pump();
  },
  async sendFine(n) {
    if (fineScroll() && (await overWifi("f " + n)) !== "blocked") {
      this.sentBy = "Wi-Fi";
      return;
    }
    this.sentBy = "Bluetooth";
    this.rest = (this.rest || 0) + n;
    const w = Math.trunc(this.rest / 120);
    this.rest -= w * 120;
    if (w) await this.bluetooth(`MOUSE_WHEEL_${w}`);
  },
  // Repeating gestures (arrows, zoom) must not run on long after the finger stopped, so at most 20
  // of the same one wait. Everything else, above all Enter and Backspace, is never dropped quietly.
  cmd(c) {
    const repeats = REPEATS.has(c);
    c = shortcut(c, cfg.layout);
    if (repeats && this.queue.filter((q) => q === c).length >= 20) return;
    this.type([c]);
  },
  type(cmds) {
    if (this.queue.length + cmds.length > QUEUE_MAX) {
      evlog("too much waiting, dropped", cmds.length, "keys");
      toPages({ t: "full" });
      return;
    }
    for (const c of cmds) this.queue.push(c);
    this.pump();
  },
  // Runs a step in order with the keys and movement: everything that moved before it goes out first.
  step(fn) {
    while (Math.trunc(this.accX) || Math.trunc(this.accY)) {
      const dx = clamp(this.accX),
        dy = clamp(this.accY);
      this.accX -= dx;
      this.accY -= dy;
      this.queue.push(() => this.sendMove(dx, dy));
    }
    this.queue.push(fn);
    this.pump();
  },
  async sendMove(dx, dy) {
    const t0 = Date.now();
    if (dx && dy && combineXY) {
      try {
        await this.send(`MOUSE_X_${dx}+MOUSE_Y_${dy}`);
      } catch (e) {
        if (!(e.status >= 400 && e.status < 500) || e.status === 401 || e.status === 403) throw e;
        combineXY = false;
        evlog("combined movement refused (" + e.status + "), sending X and Y separately");
        return this.sendMove(dx, dy);
      }
    } else {
      if (dx) await this.send(`MOUSE_X_${dx}`);
      if (dy) await this.send(`MOUSE_Y_${dy}`);
    }
    this.moved = Date.now();
    if (this.sentBy === "Bluetooth") {
      this.moves++;
      this.moveMs += Date.now() - t0;
    }
  },
  logMoves() {
    logAir();
    if (this.moves > 20) evlog("movement:", this.moves, "requests, average", Math.round(this.moveMs / this.moves) + " ms");
    this.moves = this.moveMs = 0;
  },
  // A command goes over Wi-Fi if that is chosen and the PC is there, else over Bluetooth, also where Windows refuses the helper
  // (sign-in, programs run as administrator). One that was on its way when the Wi-Fi went is not sent again: twice is worse than not.
  // { u, cmds } is a character: typed as itself over Wi-Fi, with the layout's keys over Bluetooth.
  async send(command) {
    const ch = typeof command === "object";
    if (viaWifi()) {
      const what = ch ? wifiLink.text(command.u) : wifiLink.line(command);
      if (what && (await overWifi(what)) !== "blocked") {
        this.sentBy = "Wi-Fi";
        return;
      }
    }
    this.sentBy = "Bluetooth";
    if (!ch) return this.bluetooth(command);
    for (const c of command.cmds) await this.bluetooth(c);
  },
  async bluetooth(command) {
    if (noBluetooth() || (viaWifi() && !pcConnected)) {
      // Windows refused it over Wi-Fi, and there is no other way
      if (!viaWifi()) throw new Error("wifi");
      if (Date.now() - (this.told || 0) > 2000) {
        this.told = Date.now();
        toPages({ t: "blocked" });
      }
      return;
    }
    const r = await core("PUT", "/entities/" + encodeURIComponent(cfg.bt_entity) + "/command", {
      body: { cmd_id: "remote.send_cmd", params: { command } },
    });
    if (r.status >= 300) throw Object.assign(new Error("HID " + r.status + " " + (r.json?.message || "")), { status: r.status });
  },
  async pump() {
    if (this.busy) return;
    this.busy = true;
    try {
      for (;;) {
        if (this.queue.length) {
          const q = this.queue.shift();
          if (typeof q === "function") await q();
          else await this.send(q);
          continue;
        }
        const dx = clamp(this.accX),
          dy = clamp(this.accY);
        if (dx || dy) {
          this.accX -= dx;
          this.accY -= dy;
          await this.sendMove(dx, dy);
          continue;
        }
        const f = Math.max(-1200, Math.min(1200, this.accF));
        if (f) {
          this.accF -= f;
          await this.sendFine(f);
          continue;
        }
        const w = clamp(this.accW);
        if (w) {
          this.accW -= w;
          await this.send(`MOUSE_WHEEL_${w}`);
          continue;
        }
        break;
      }
      if (pcConnected || viaWifi()) setStatus("ready");
    } catch (e) {
      this.accX = this.accY = this.accW = this.accF = 0;
      this.queue.length = 0;
      drag.release(); // never leave the button held
      setStatus(e.status === 401 || e.status === 403 ? "error: key" : "error: " + e.message);
    } finally {
      this.busy = false;
    }
  },
};

// ---------------------------------------------------------------- drag (through the PC helper)
// The remote's Bluetooth can only click, not hold a button. The PC helper can: it keeps one request
// to /button open, which is answered when the left or right button should go down or up. That is all it can
// be asked to do. The button is released when the page closes, goes quiet or a command fails, and
// the helper releases it by itself when it hears nothing for a few seconds.
const drag = {
  want: 0,
  have: 0,
  right: false,
  owner: null,
  polls: new Set(),
  seen: 0,
  acks: [],
  shown: null, // 0 = none, 1 = left, 2 = right button
  // What the helper draws round the pointer: 0 nothing, 1 holding, 2 held (right-click or drag), 3 held for the
  // right button, 4 dragging left, 5 dragging right. 1 to 3 come from the page.
  stage: 0,
  stageOf: null,
  // Raised a moment after a click: the helper then says again which field has the focus, if the pointer is in it.
  look: 0,
  clicked() {
    if (cfg.opt.kb === "sideways" && cfg.opt.kbpop === "on")
      setTimeout(() => {
        this.look = (this.look % 1e6) + 1;
        for (const p of [...this.polls]) p();
      }, 350);
  },
  ring() {
    return this.want ? this.want + 3 : this.stage;
  },
  hold(ws, n) {
    if (this.owner || (this.stage && this.stageOf !== ws)) return;
    this.stage = n;
    this.stageOf = n ? ws : null;
    ws.heard = Date.now();
    for (const p of [...this.polls]) p();
  },
  unhold(ws) {
    if (this.stage && this.stageOf === ws) this.hold(ws, 0);
  },
  available() {
    return this.polls.size > 0 || Date.now() - this.seen < 3000;
  },
  state() {
    const on = this.available();
    return { t: "drag", on, right: on && this.right };
  }, // right: the helper is 1.8.2 or newer
  announce() {
    const s = this.state(),
      k = s.on + "/" + s.right;
    if (k !== this.shown) {
      this.shown = k;
      toPages(s);
    }
  },
  set(button) {
    this.want = button;
    for (const p of [...this.polls]) p();
  },
  release() {
    this.owner = null;
    this.stage = 0;
    this.stageOf = null;
    if (this.want) this.set(0);
  },
  start(ws, right) {
    if (!this.available() || this.owner || (right && !this.right)) return;
    const button = right ? 2 : 1;
    this.owner = ws;
    ws.heard = Date.now();
    const t0 = Date.now();
    hid.step(async () => {
      if (this.owner !== ws) return;
      this.stage = 0;
      this.stageOf = null;
      this.set(button);
      if (await this.ack(button)) evlog(right ? "drag: right button held after" : "drag: button held after", Date.now() - t0, "ms");
      else {
        evlog("drag: no answer from the PC helper");
        this.release();
        try {
          ws.send('{"t":"dragfail"}');
        } catch (_) {}
      }
    });
  },
  end(ws) {
    if (this.owner !== ws) return;
    hid.step(async () => {
      const held = this.want;
      this.release();
      if ((await this.ack(0)) && held) evlog("drag: released");
    });
  },
  ack(button) {
    if (this.have === button) return Promise.resolve(true);
    return new Promise((resolve) => {
      const t = setTimeout(() => done(false), 1000);
      const done = (ok) => {
        clearTimeout(t);
        this.acks = this.acks.filter((a) => a !== check);
        resolve(ok);
      };
      const check = () => {
        if (this.have === button) done(true);
      };
      this.acks.push(check);
    });
  },
};
function buttonRequest(req, res) {
  if (req.headers["x-agent-token"] !== cfg.agent_token) {
    res.writeHead(403);
    return res.end("forbidden");
  }
  drag.have = Number((/[?&]have=([12])/.exec(req.url) || [0, 0])[1]);
  drag.right = /[?&]v=2/.test(req.url);
  drag.seen = Date.now();
  const ring = /[?&]ring=([0-5])/.exec(req.url),
    shows = ring ? Number(ring[1]) : null,
    look = /[?&]look=(\d{1,7})(?:&|$)/.exec(req.url),
    saw = look ? Number(look[1]) : null; // null: a helper from before 1.9
  for (const a of [...drag.acks]) a();
  const answer = () => {
    clearTimeout(t);
    drag.polls.delete(poke);
    drag.seen = Date.now();
    if (!res.writableEnded) {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ down: drag.want > 0, right: drag.want === 2, ring: drag.ring(), look: drag.look }));
    }
  };
  const changed = () => drag.have !== drag.want || (shows !== null && shows !== drag.ring()) || (saw !== null && saw !== drag.look);
  const poke = () => {
    if (changed()) answer();
  };
  const t = setTimeout(answer, drag.ring() ? 1500 : 8000);
  res.on("close", () => {
    clearTimeout(t);
    drag.polls.delete(poke);
  });
  drag.polls.add(poke);
  drag.announce();
  poke();
}
setInterval(() => {
  drag.announce();
  if ((hid.moves || air.n + air.blocked + air.lost) && Date.now() - hid.moved > 10000) hid.logMoves();
  if (drag.owner && Date.now() - drag.owner.heard > 5000) {
    evlog("drag: page went quiet, button released");
    drag.release();
  }
  if (drag.stageOf && Date.now() - drag.stageOf.heard > 5000) drag.unhold(drag.stageOf);
}, 1000).unref();

// Named actions the page may ask for (nothing else is forwarded).
const ACTIONS = {
  UP: "KEY_UP_ARROW",
  DOWN: "KEY_DOWN_ARROW",
  LEFT: "KEY_LEFT_ARROW",
  RIGHT: "KEY_RIGHT_ARROW",
  ENTER: "KEY_RETURN",
  ESC: "KEY_ESC",
  START: "LCTRL+KEY_ESC",
  TASKVIEW: "LGUI+KEY_TAB",
  LCLICK: "MOUSE_BTN_1",
  RCLICK: "MOUSE_BTN_2",
  MCLICK: "MOUSE_BTN_3",
  PLAYPAUSE: "CONSUMER_PLAY_PAUSE",
  FULLSCREEN: "KEY_F11",
  SPACE: "KEY_SPACE",
  BACKSPACE: "KEY_BACKSPACE",
  TAB: "KEY_TAB",
  DELETE: "KEY_DELETE",
  ALTTAB: "LALT+KEY_TAB",
  COPY: "LCTRL+KEY_C",
  PASTE: "LCTRL+KEY_V",
  DESKTOP: "LGUI+KEY_D",
  ZOOMIN: "LCTRL+KEY_EQUAL",
  ZOOMOUT: "LCTRL+KEY_MINUS",
  MENU: "KEY_APPLICATION",
  // browser / shape gestures
  BACKNAV: "LALT+KEY_LEFT_ARROW",
  FWDNAV: "LALT+KEY_RIGHT_ARROW",
  REFRESH: "KEY_F5",
  CLOSETAB: "LCTRL+KEY_W",
  NEWTAB: "LCTRL+KEY_T",
  NEXTTAB: "LCTRL+KEY_TAB",
  F1: "KEY_F1",
  F2: "KEY_F2",
  F3: "KEY_F3",
  F4: "KEY_F4",
  F5: "KEY_F5",
  F6: "KEY_F6",
  F7: "KEY_F7",
  F8: "KEY_F8",
  F9: "KEY_F9",
  F10: "KEY_F10",
  F11: "KEY_F11",
  F12: "KEY_F12",
  HOME: "KEY_HOME",
  END: "KEY_END",
  PGUP: "KEY_PAGE_UP",
  PGDN: "KEY_PAGE_DOWN",
  INSERT: "KEY_INSERT",
  PRTSC: "KEY_SYSRQ",
  CUT: "LCTRL+KEY_X",
  UNDO: "LCTRL+KEY_Z",
  SELECTALL: "LCTRL+KEY_A",
  FIND: "LCTRL+KEY_F",
  SAVE: "LCTRL+KEY_S",
  REDO: "LCTRL+KEY_Y",
  REOPENTAB: "LCTRL+LSHIFT+KEY_T",
  CLOSEAPP: "LALT+KEY_F4",
  SNAPL: "LGUI+KEY_LEFT_ARROW",
  SNAPR: "LGUI+KEY_RIGHT_ARROW",
  SNAPUP: "LGUI+KEY_UP_ARROW",
  SNAPDOWN: "LGUI+KEY_DOWN_ARROW",
  MONITOR: "LGUI+LSHIFT+KEY_RIGHT_ARROW",
  TASKMGR: "LCTRL+LSHIFT+KEY_ESC",
  SNIP: "LGUI+LSHIFT+KEY_S",
  HISTORY: "LGUI+KEY_V", // Windows' own list of what was copied
};
// Where a Mac uses something else.
const MAC = {
  START: "LGUI+KEY_SPACE",
  TASKVIEW: "LCTRL+KEY_UP_ARROW",
  DESKTOP: "KEY_F11",
  ALTTAB: "LGUI+KEY_TAB",
  COPY: "LGUI+KEY_C",
  PASTE: "LGUI+KEY_V",
  CUT: "LGUI+KEY_X",
  UNDO: "LGUI+KEY_Z",
  SELECTALL: "LGUI+KEY_A",
  FIND: "LGUI+KEY_F",
  SAVE: "LGUI+KEY_S",
  ZOOMIN: "LGUI+KEY_EQUAL",
  ZOOMOUT: "LGUI+KEY_MINUS",
  BACKNAV: "LGUI+KEY_LEFT_ARROW",
  FWDNAV: "LGUI+KEY_RIGHT_ARROW",
  REFRESH: "LGUI+KEY_R",
  CLOSETAB: "LGUI+KEY_W",
  NEWTAB: "LGUI+KEY_T",
  REDO: "LGUI+LSHIFT+KEY_Z",
  REOPENTAB: "LGUI+LSHIFT+KEY_T",
  CLOSEAPP: "LGUI+KEY_Q",
};
const VERSION = JSON.parse(fs.readFileSync(path.join(__dirname, "driver.json"), "utf8")).version;
// Ctrl, Alt, Win or Shift with one other key, from the sideways keyboard: k is a character or the name of an action that is a single key.
const MODS = { CTRL: "LCTRL", ALT: "LALT", WIN: "LGUI", SHIFT: "LSHIFT" },
  own = (o, k) => typeof k === "string" && Object.prototype.hasOwnProperty.call(o, k);
function modsOf(mod) {
  const l = String(mod).split("+");
  return l.length <= 4 && new Set(l).size === l.length && l.every((m) => own(MODS, m)) ? l : null;
}
// A click with keys held. The remote's Bluetooth only takes them with other keys, and a plain click instead would undo a selection: so not at all.
async function heldClick(mods, button) {
  const t0 = performance.now();
  const what = wifiLink.line(mods.map((m) => MODS[m]).join("+") + "+" + button),
    r = fineScroll() ? await overWifi(what) : "none";
  evlog(
    "click with",
    mods.join("+") + ":",
    r === "none" ? "not possible without Wi-Fi and a new helper" : r,
    r === "ok" ? Math.round(performance.now() - t0) + " ms" : "",
  );
  if (r === "none" || r === "blocked") toPages({ t: "blocked", why: r === "none" ? "click" : undefined });
}
// Searches the web for what is selected: copy, new tab, paste, Enter. Elsewhere than in a browser that would do damage (in Word it
// would replace the selection), so the helper has to say that one is in front, and then that the new tab waits for an address.
const BROWSER = /^(chrome|chromium|msedge|firefox|brave|opera|vivaldi|librewolf|waterfox|zen)$/i;
async function searchSelection() {
  const key = (n) => hid.send((cfg.opt.system === "mac" && MAC[n]) || ACTIONS[n]),
    t0 = Date.now();
  const stop = (why) => {
    evlog("search: stopped,", why);
    toPages({ t: "nosearch" });
  };
  if (!drag.available() || !lastCaret || !BROWSER.test(lastCaret.proc)) return stop("no browser in front");
  await key("COPY");
  await sleep(150);
  const t1 = Date.now();
  await key("NEWTAB");
  while (!(lastCaret.at >= t1 && lastCaret.editable)) {
    if (Date.now() - t1 > 2000) return stop("the new tab didn't take the cursor");
    await sleep(30);
  }
  if (!BROWSER.test(lastCaret.proc) || lastCaret.password) return stop("something else has the cursor");
  await sleep(60);
  await key("PASTE");
  await sleep(100);
  await key("ENTER");
  evlog("search: done in", Date.now() - t0, "ms");
}
function combo(mod, k) {
  const mods = modsOf(mod);
  if (!mods || typeof k !== "string") return;
  const c = own(ACTIONS, k) ? ACTIONS[k] : [...k].length === 1 ? textToCommands(k.toLowerCase(), cfg.layout).cmds : [],
    one = Array.isArray(c) ? (c.length === 1 ? c[0] : "") : c;
  if (/^KEY_\w+$/.test(one)) hid.type([mods.map((m) => MODS[m]).join("+") + "+" + one]);
}
// The layout, with the symbols it can type, for the sideways keyboard.
const SYMBOLS = "!@#$%^&*()-_=+[]{}\\|;:'\"<>/?`~\u00a3\u20ac\u00a7\u00b0";
const can = (s) => [...s].filter((c) => !textToCommands(c, cfg.layout).skipped).join("");
const layoutMsg = () => ({
  t: "layout",
  v: cfg.layout,
  sym: can(SYMBOLS),
  caps: can("\u00c4\u00d6\u00dc\u00c9\u00c8\u00c0\u00c7\u00d9\u00d1\u00d2\u00cc\u00c5\u00d8\u00c6"),
});
const optState = () => ({ t: "options", v: cfg.opt, keys: options.quickKeys(cfg.opt.system), version: VERSION });
function setOption(k, v) {
  const o = options.change(cfg.opt, k, v);
  if (!o) return;
  cfg.opt = o;
  saveCfg();
  evlog("setting", k, k === "quick" ? v.at + 1 + " = " + v.id : v);
  toPages(optState());
  if (k === "link") {
    toPages(linkMsg());
    refreshStatus();
  }
  if (k === "theme") pagesJob(themeIcons);
}

// ---------------------------------------------------------------- page server
const clients = new Set();
function toPages(o) {
  for (const c of clients) {
    try {
      c.send(JSON.stringify(o));
    } catch (_) {}
  }
}
function setStatus(s) {
  if (hid.status === s) return;
  hid.status = s;
  evlog("status", s);
  toPages({ t: "status", s });
}
function authorised(req) {
  const ck = req.headers.cookie || "";
  return ck.split(";").some((p) => p.trim() === "tpk=" + cfg.page_token);
}

const PAGE = fs.readFileSync(path.join(__dirname, "public", "index.html"), "utf8");
const page = () => PAGE.replace('data-theme="classic"', 'data-theme="' + cfg.opt.theme + '"'); // already right in the first frame
const FILES = {
  "/app.js": ["text/javascript; charset=utf-8", fs.readFileSync(path.join(__dirname, "public", "app.js"))],
  "/style.css": ["text/css; charset=utf-8", fs.readFileSync(path.join(__dirname, "public", "style.css"))],
};
const ART = Object.fromEntries(
  ["fire", "miami"].map((n) => ["/themes/" + n + ".jpg", fs.readFileSync(path.join(__dirname, "public", "themes", n + ".jpg"))]),
);
const server = http.createServer((req, res) => {
  if (req.method === "POST" && req.url === "/caret") return caretRequest(req, res);
  if (req.method === "GET" && req.url.split("?")[0] === "/button") return buttonRequest(req, res);
  if (req.method === "GET" && req.url === "/log") return logRequest(req, res);
  if (!authorised(req)) {
    res.writeHead(403);
    return res.end("forbidden");
  }
  if (req.url === "/" || req.url.startsWith("/?")) {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
    return res.end(page());
  }
  if (req.url === "/type" || req.url.startsWith("/type?")) {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
    return res.end(page());
  }
  if (Object.prototype.hasOwnProperty.call(FILES, req.url)) {
    res.writeHead(200, { "Content-Type": FILES[req.url][0], "Cache-Control": "no-store" });
    return res.end(FILES[req.url][1]);
  }
  if (Object.prototype.hasOwnProperty.call(ART, req.url)) {
    res.writeHead(200, { "Content-Type": "image/jpeg", "Cache-Control": "max-age=86400" });
    return res.end(ART[req.url]);
  }
  res.writeHead(404);
  res.end();
});
const wss = new WebSocket.Server({ noServer: true });
server.on("upgrade", (req, sock, head) => {
  if (req.url === "/pc") return wifi.upgrade(req, sock);
  if (!authorised(req) || !req.url.startsWith("/ws")) {
    sock.destroy();
    return;
  }
  wss.handleUpgrade(req, sock, head, (ws) => wss.emit("connection", ws, req));
});
wss.on("connection", (ws, req) => {
  clients.add(ws);
  ws.page = ((req && req.url) || "").split("p=")[1] || "?";
  evlog("page open:", ws.page);
  logHealth(60000);
  if (ws.page === "type")
    evlog(
      "using",
      VERSION + ":",
      Object.entries(cfg.opt)
        .filter(([k]) => k !== "quick")
        .map(([k, v]) => k + "=" + v)
        .join(" "),
      "speed=" + cfg.speed,
      "layout=" + cfg.layout,
    );
  // a page that opens while the PC is already in a text field shows the type bar straight away
  if (lastCaret && Date.now() - lastCaret.at < 10 * 60000) {
    try {
      ws.send(JSON.stringify(lastCaret));
    } catch (_) {}
  }
  ws.send(JSON.stringify({ t: "status", s: hid.status }));
  ws.send(JSON.stringify({ t: "layouts", v: LAYOUT_NAMES }));
  ws.send(JSON.stringify(layoutMsg()));
  spell.tell([ws]);
  ws.send(JSON.stringify({ t: "speed", v: cfg.speed }));
  ws.send(JSON.stringify(optState()));
  ws.send(JSON.stringify(drag.state()));
  ws.send(JSON.stringify(linkMsg()));
  if (ws.page === "type" && wantView) {
    if (Date.now() - wantView.at < 15000) ws.send(JSON.stringify({ t: "want", v: wantView.what }));
    wantView = null;
  }
  refreshStatus();
  ws.on("message", (data) => {
    let m;
    try {
      m = JSON.parse(data.toString());
    } catch (_) {
      return;
    }
    if (!m || typeof m !== "object") return;
    ws.heard = Date.now();
    if (m.t === "ping") {
      try {
        ws.send('{"t":"pong"}');
      } catch (_) {}
      return;
    }
    if (["m", "s", "a", "search", "combo", "drag", "txt", "del"].includes(m.t)) health.used = Date.now();
    const num = (v) => Math.max(-500, Math.min(500, Math.round(Number(v) || 0)));
    if (m.t === "m") hid.move(num(m.dx), num(m.dy));
    else if (m.t === "s") {
      if (m.f !== undefined) hid.fine(Math.trunc(num(m.f)));
      else hid.wheel(num(m.n));
    } else if (m.t === "a" && Object.prototype.hasOwnProperty.call(ACTIONS, m.n)) {
      const c = (cfg.opt.system === "mac" && MAC[m.n]) || ACTIONS[m.n];
      const held = m.mod === undefined ? null : modsOf(m.mod);
      if (held && c.startsWith("MOUSE_BTN")) hid.step(() => heldClick(held, c));
      else if (c.startsWith("MOUSE_BTN"))
        hid.step(async () => {
          await hid.send(c);
          if (m.n === "LCLICK") drag.clicked();
        });
      else hid.cmd(c); // a click lands after the movement before it
    } else if (m.t === "search") hid.step(searchSelection);
    else if (m.t === "combo") combo(m.mod, m.k);
    else if (m.t === "drag") {
      if (m.on) drag.start(ws, m.right === true);
      else drag.end(ws);
    } else if (m.t === "hold" && [0, 1, 2, 3].includes(m.s)) drag.hold(ws, m.s);
    else if (m.t === "speed" && Number.isInteger(m.v) && m.v >= 1 && m.v <= 5) {
      cfg.speed = m.v;
      saveCfg();
      toPages({ t: "speed", v: cfg.speed });
    } else if (m.t === "set") setOption(m.k, m.v);
    else if (m.t === "defaults") {
      // not the layout: that has to match the computer
      cfg.opt = options.read({ system: cfg.opt.system, link: cfg.opt.link });
      cfg.speed = 3;
      saveCfg();
      evlog("settings back to the defaults");
      toPages(optState());
      toPages({ t: "speed", v: cfg.speed });
    } else if (m.t === "open_kb") openKeyboard(m.for);
    else if (m.t === "take") taken(ws, m.id);
    else if (m.t === "log" && typeof m.s === "string") pageLog(m.s);
    else if (m.t === "word") spell.answer(ws, m);
    else if (m.t === "ignored" || m.t === "undone") spell.learn(m.w, m.t === "undone");
    else if (m.t === "suggest" && typeof m.on === "boolean") {
      cfg.suggest = m.on;
      saveCfg();
      evlog("suggestions switched", m.on ? "on" : "off");
      spell.tell();
      if (m.on) setTimeout(speller.load, 50);
    } else if (m.t === "forget") spell.forget();
    else if (m.t === "txt" && typeof m.s === "string") {
      const s = m.s.slice(0, 2000);
      if (viaWifi()) {
        // every character as itself, whatever the layout
        hid.type(
          [...s].map((c) => {
            const k = textToCommands(c, cfg.layout).cmds;
            return /[ \n\t]/.test(c) ? k[0] : { u: c, cmds: k };
          }),
        );
        return;
      }
      const { cmds, skipped, skippedChars } = textToCommands(s, cfg.layout);
      hid.type(cmds);
      if (skipped) {
        ws.send(JSON.stringify({ t: "skipped", n: skipped }));
        // the code points show which character the keyboard really sent (e.g. an unusual space)
        evlog(
          "skipped in",
          cfg.layout.toUpperCase() + ":",
          [...new Set(skippedChars)]
            .slice(0, 6)
            .map((c) => "U+" + c.codePointAt(0).toString(16).toUpperCase().padStart(4, "0"))
            .join(" "),
        );
      }
    } else if (m.t === "del" && typeof m.s === "string") {
      // text removed from the box: one Backspace for each character that really reached the PC
      const s = m.s.slice(0, 2000);
      hid.type(Array(viaWifi() ? [...s].length : textToCommands(s, cfg.layout).typed).fill(ACTIONS.BACKSPACE));
    } else if (m.t === "layout" && Object.prototype.hasOwnProperty.call(LAYOUTS, m.v)) {
      cfg.layout = m.v;
      saveCfg();
      evlog("layout", m.v);
      for (const c of clients) {
        try {
          c.send(JSON.stringify(layoutMsg()));
        } catch (_) {}
      }
      spell.tell();
    }
  });
  ws.on("close", () => {
    clients.delete(ws);
    evlog("page closed:", ws.page);
    if (drag.owner === ws) drag.release();
    else drag.unhold(ws);
    hid.logMoves();
    if (!clients.size) logHealth(60000);
  });
});

// Opens the full-screen typing page, where the remote shows its own keyboard.
const KB_ENTITY = "pc_trackpad.main.pc_keyboard";
async function openView(entity) {
  try {
    const r = await core("PUT", "/entities/" + encodeURIComponent(entity) + "/command", { body: { cmd_id: "webview.open" } });
    evlog("open", entity.split(".").pop(), "->", r.status);
  } catch (e) {
    evlog("open", entity.split(".").pop(), "failed:", e.message);
  }
}
// what: the one thing it is opened for ("type", "settings"), after which the page closes itself, or "full" to stay
const VIEWS = ["type", "settings", "full"];
let wantView = null;
const openKeyboard = (what) => {
  wantView = VIEWS.includes(what) ? { what, at: Date.now() } : null;
  return openView(KB_ENTITY);
};

// ---------------------------------------------------------------- PC focus reports (one-tap typing)
// The optional helper on the PC posts the focused control whenever it changes. The pages show
// the type bar while a text field has the focus.
let caretWasEditable = false,
  lastCaret = null;
// ---------------------------------------------------------------- spelling suggestions
// The page asks about each finished word and shows the answer as a button; nothing is changed unless it is
// tapped. Words waved away twice, or put back with Backspace, are left alone from then on.
const learnedFile = () => path.join(driver.getConfigDirPath(), "pc_trackpad_words.json"),
  LEARNED_MAX = 1000;
const QUIET_IN =
  /^(WindowsTerminal|OpenConsole|conhost|cmd|powershell|pwsh|putty|mintty|wezterm-gui|alacritty|Code|devenv|idea64|sublime_text)$/i; // terminals and code
const spell = {
  learned: new Set(),
  saved: new Set(),
  waved: new Map(), // saved: the learned words that are written down
  init() {
    try {
      this.saved = new Set(
        JSON.parse(fs.readFileSync(learnedFile(), "utf8"))
          .filter((w) => typeof w === "string")
          .slice(-LEARNED_MAX),
      );
      this.learned = new Set(this.saved);
    } catch (_) {}
    if (this.on())
      setTimeout(() => {
        const t = Date.now();
        speller.load();
        evlog("word list loaded in", Date.now() - t, "ms");
      }, 1500).unref();
  },
  // English only, so by default only on with a layout that suggests English is what's typed
  on() {
    return cfg.suggest === undefined ? ["uk", "us", "int"].includes(cfg.layout) : cfg.suggest;
  },
  tell(to = clients) {
    for (const c of to) {
      try {
        c.send(JSON.stringify({ t: "suggest", on: this.on(), learned: this.learned.size }));
      } catch (_) {}
    }
  },
  // Only the helper knows what the text goes into. Without it nothing is written down.
  field() {
    return drag.available() && lastCaret ? lastCaret : null;
  },
  answer(ws, m) {
    const f = this.field();
    let s = null,
      why = "quiet"; // why nothing is offered, for the counts in the log
    if (this.on() && typeof m.w === "string" && m.w.length <= 30 && !(f && (f.password || QUIET_IN.test(f.proc)))) {
      s = speller.choices(m.w, { start: m.start === true, done: m.done === true, learned: this.learned, aim: m.aim });
      const fine = speller.isKnown(m.w) || this.learned.has(m.w.toLowerCase());
      why = s ? "" : fine ? "known" : "unsure";
      if (m.done && m.again !== true && m.w.length > 2) {
        // mostly words that are neither English nor close to it: another language, or not text at all
        ws.strange = [...(ws.strange || []), !s && !fine].slice(-4);
        if (s && ws.strange.filter(Boolean).length >= 2) {
          s = null;
          why = "quiet";
        }
      }
    }
    try {
      ws.send(JSON.stringify({ t: "sug", id: m.id, s, why }));
    } catch (_) {}
  },
  learn(word, now) {
    const w = String(word).slice(0, 30).toLowerCase(),
      f = this.field();
    if (!/^[a-z']{2,}$/.test(w) || this.learned.has(w)) return;
    // Waving away "teh" may just mean it wasn't noticed: only Backspace teaches a slip of a very common word.
    if (!now) {
      const s = (speller.choices(w) || [])[0];
      if (s && (/[ ']/.test(s) || speller.words.get(s.toLowerCase()) >= 8)) return;
    }
    const n = (this.waved.get(w) || 0) + 1;
    this.waved.set(w, n);
    if (this.waved.size > 500) this.waved.delete(this.waved.keys().next().value);
    if (n < 2 && !now) return;
    this.waved.delete(w);
    this.learned.add(w);
    if (this.learned.size > LEARNED_MAX) this.learned.delete(this.learned.values().next().value);
    if (f && !f.password) {
      this.saved.add(w);
      this.save();
    }
    this.tell();
  },
  save() {
    try {
      fs.writeFileSync(learnedFile(), JSON.stringify([...this.saved].slice(-LEARNED_MAX)));
    } catch (e) {
      LOG("words not saved:", e.message);
    }
  },
  forget() {
    this.learned.clear();
    this.waved.clear();
    this.saved.clear();
    this.save();
    evlog("learned words forgotten");
    this.tell();
  },
};

function caretRequest(req, res) {
  if (req.headers["x-agent-token"] !== cfg.agent_token) {
    res.writeHead(403);
    return res.end("forbidden");
  }
  let body = "";
  req.on("data", (c) => {
    body += c;
    if (body.length > 4000) req.destroy();
  });
  req.on("end", () => {
    let m = {};
    try {
      m = JSON.parse(body);
    } catch (_) {}
    if (!m || typeof m !== "object") m = {};
    const c = {
      t: "caret",
      editable: !!m.editable,
      ctype: String(m.ctype || "").slice(0, 30),
      name: String(m.name || "").slice(0, 60),
      cls: String(m.cls || "").slice(0, 40),
      proc: String(m.proc || "").slice(0, 30),
      password: m.password === true,
    };
    for (const ws of clients) {
      try {
        ws.send(JSON.stringify(c));
      } catch (_) {}
    }
    lastCaret = { ...c, at: Date.now() };
    if (c.editable !== caretWasEditable)
      evlog("PC", c.editable ? "TEXT" : "left text:", c.ctype, c.proc, JSON.stringify(c.name.slice(0, 20)));
    caretWasEditable = c.editable;
    res.writeHead(204);
    res.end();
  });
}

// ---------------------------------------------------------------- touch slider -> scroll wheel
// The Remote 3's touch slider can be pointed at a media player's volume (or a light's brightness).
// These entities aren't real devices: whatever level the slider sets is turned into scroll-wheel
// notches. A pause starts a new swipe (so a slider that jumps to the finger's position doesn't
// cause a big scroll), and the level is put back to the middle afterwards so there's always room
// to scroll both ways.
const SCROLL_PLAYER = "pc_scroll",
  SCROLL_LIGHT = "pc_scroll_light";
const SLIDER_MID = 50,
  SLIDER_PER_NOTCH = 3,
  SLIDER_GAP_MS = 400,
  SLIDER_RESET_MS = 700,
  SLIDER_DIR = -1;
const slider = { last: SLIDER_MID, t: 0, acc: 0, reset: null, swipe: null, history: [] };
// Each swipe is summarised (updates, duration, gaps, values, notches) and the last three are shown
// in the PC Scroll entity's media fields, so the slider's behaviour can be read without the logs.
function closeSwipe() {
  const w = slider.swipe;
  if (!w) return;
  slider.swipe = null;
  const gaps = w.times.slice(1).map((t, i) => t - w.times[i]);
  const med = gaps.length ? gaps.slice().sort((a, b) => a - b)[Math.floor(gaps.length / 2)] : 0;
  const steps = w.values.slice(1).map((v, i) => Math.abs(v - w.values[i]));
  const sum =
    `${w.values.length} upd ${w.times[w.times.length - 1] - w.times[0]}ms gap med ${med} max ${gaps.length ? Math.max(...gaps) : 0}ms ` +
    `${w.values[0]}→${w.values[w.values.length - 1]} step max ${steps.length ? Math.max(...steps) : 0} notches ${w.notches}`;
  const raw = w.values
    .slice(0, 40)
    .map((v, i) => `${i ? w.times[i] - w.times[i - 1] : 0}:${v}`)
    .join(" ");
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
    slider.last = v;
    slider.acc = 0;
    slider.swipe = { times: [], values: [], notches: 0 };
  }
  if (!slider.swipe) slider.swipe = { times: [], values: [], notches: 0 };
  slider.swipe.times.push(now);
  slider.swipe.values.push(Math.round(v * 10) / 10);
  slider.acc += v - slider.last;
  slider.last = v;
  slider.t = now;
  const n = Math.trunc(slider.acc / SLIDER_PER_NOTCH);
  if (n) {
    slider.acc -= n * SLIDER_PER_NOTCH;
    slider.swipe.notches += SLIDER_DIR * n;
    hid.wheel(SLIDER_DIR * n);
  }
  publishSlider(v);
  clearTimeout(slider.reset);
  slider.reset = setTimeout(() => {
    closeSwipe();
    slider.last = SLIDER_MID;
    publishSlider(SLIDER_MID);
  }, SLIDER_RESET_MS);
}
function publishSlider(v) {
  driver.updateEntityAttributes(SCROLL_PLAYER, { [uc.MediaPlayerAttributes.Volume]: Math.round(v) });
  driver.updateEntityAttributes(SCROLL_LIGHT, { state: "ON", brightness: Math.round(v * 2.55) });
}
async function scrollCmd(entity, cmd, params) {
  if (cmd === "volume") sliderLevel(params?.volume, "volume");
  else if (cmd === "volume_up")
    hid.wheel(SLIDER_DIR); // same direction as sliding the level up
  else if (cmd === "volume_down") hid.wheel(-SLIDER_DIR);
  else if (cmd === "on" && params && params.brightness !== undefined) sliderLevel(Number(params.brightness) / 2.55, "brightness");
  return uc.StatusCodes.Ok;
}
function scrollEntities() {
  return [
    new uc.MediaPlayer(
      SCROLL_PLAYER,
      { en: "PC Scroll" },
      {
        features: [
          uc.MediaPlayerFeatures.Volume,
          uc.MediaPlayerFeatures.VolumeUpDown,
          uc.MediaPlayerFeatures.MediaTitle,
          uc.MediaPlayerFeatures.MediaArtist,
          uc.MediaPlayerFeatures.MediaAlbum,
        ],
        attributes: { [uc.MediaPlayerAttributes.State]: uc.MediaPlayerStates.On, [uc.MediaPlayerAttributes.Volume]: SLIDER_MID },
        cmdHandler: scrollCmd,
      },
    ),
    new uc.Light(
      SCROLL_LIGHT,
      { en: "PC Scroll (light)" },
      {
        features: [uc.LightFeatures.OnOff, uc.LightFeatures.Dim],
        attributes: { state: "ON", brightness: Math.round(SLIDER_MID * 2.55) },
        cmdHandler: scrollCmd,
      },
    ),
  ];
}

// ---------------------------------------------------------------- PC Buttons: the same things for the remote's own buttons and pages
// A normal page keeps the activity's own button mapping, so CH and HOME don't reach the trackpad there. These commands can be put on
// them, or on icons and texts of a page. Clicks and the keyboard go through the open page, which knows about locked keys.
const BUTTONS = {
  KEYBOARD: null,
  NEXT_MODE: null,
  DRAG: null,
  LEFT_CLICK: "LCLICK",
  RIGHT_CLICK: "RCLICK",
  MIDDLE_CLICK: "MCLICK",
  SWITCH_APP: "ALTTAB",
  TASK_VIEW: "TASKVIEW",
  DESKTOP: "DESKTOP",
  CLOSE_APP: "CLOSEAPP",
  START_MENU: "START",
  BACK: "BACKNAV",
  FORWARD: "FWDNAV",
  NEW_TAB: "NEWTAB",
  NEXT_TAB: "NEXTTAB",
  CLOSE_TAB: "CLOSETAB",
  COPY: "COPY",
  PASTE: "PASTE",
  UNDO: "UNDO",
  ESCAPE: "ESC",
  SCROLL_UP: 3,
  SCROLL_DOWN: -3,
};
// A page is asked first and has to answer: after a sleep its connection may only look alive. So the button is done exactly once,
// by the page, or here when the page stays silent.
const offers = new Map();
let offerId = 0;
function throughPage(n, otherwise) {
  const ws = [...clients].reverse().find((c) => (c.page === "panel" || c.page === "type") && c.readyState === 1);
  if (!ws) return otherwise("no page open");
  const id = ++offerId,
    t = setTimeout(() => {
      offers.delete(id);
      otherwise("the page didn't answer");
    }, 600);
  offers.set(id, { ws, n, t });
  try {
    ws.send(JSON.stringify({ t: "offer", id }));
  } catch (_) {
    clearTimeout(t);
    offers.delete(id);
    otherwise("the page is gone");
  }
}
function taken(ws, id) {
  const o = offers.get(id);
  if (!o || o.ws !== ws) return;
  clearTimeout(o.t);
  offers.delete(id);
  try {
    ws.send(JSON.stringify({ t: "btn", n: o.n }));
  } catch (_) {}
}
const pressed = {};
function pressButton(name, held) {
  if (!own(BUTTONS, name)) return false;
  // a button kept down: the remote sends the command again every 150 ms, which is only right for scrolling
  const now = Date.now(),
    gap = now - (pressed[name] || 0);
  pressed[name] = now;
  if (typeof BUTTONS[name] !== "number" && (held || ((name === "KEYBOARD" || name === "DRAG") && gap < 350))) return true;
  const n = BUTTONS[name];
  health.used = Date.now();
  const direct = () => {
    const c = (cfg.opt.system === "mac" && MAC[n]) || ACTIONS[n];
    if (c.startsWith("MOUSE_BTN")) hid.step(() => hid.send(c));
    else hid.cmd(c);
  };
  if (typeof n === "number") {
    evlog("button:", name);
    hid.wheel(n);
    return true;
  }
  if (n === null || n === "LCLICK" || n === "RCLICK") {
    throughPage(n || name, (why) => {
      evlog("button:", name, "(" + why + ")");
      if (name === "KEYBOARD") openKeyboard("type");
      else if (n) direct();
    });
    return true;
  }
  evlog("button:", name);
  direct();
  return true;
}
function buttonsEntity() {
  return new uc.Remote(
    "pc_buttons",
    { en: "PC Buttons" },
    {
      icon: "uc:button",
      features: [uc.RemoteFeatures.SendCmd],
      attributes: { [uc.RemoteAttributes.State]: uc.RemoteStates.On },
      simpleCommands: Object.keys(BUTTONS),
      cmdHandler: async (entity, cmd, params) => {
        const p = params && typeof params === "object" ? params : {};
        const l =
          cmd === "send_cmd" ? [p.command] : cmd === "send_cmd_sequence" && Array.isArray(p.sequence) ? p.sequence.slice(0, 20) : [];
        return l.length && l.every((c) => pressButton(c, cmd === "send_cmd" && (p.press === true || p.repeat > 1)))
          ? uc.StatusCodes.Ok
          : uc.StatusCodes.BadRequest;
      },
    },
  );
}

// ---------------------------------------------------------------- the remote's own pages: icons in the theme's colours, a ready-made page
// The row of buttons under the trackpad belongs to the remote, with icons that are files on the remote. The integration brings them
// in the colours of its themes (icons/) and, when the theme changes, points the buttons that use one of them to the new colour.
// It changes nothing else on a page, and no button with another icon.
const DRIVER_ID = JSON.parse(fs.readFileSync(path.join(__dirname, "driver.json"), "utf8")).driver_id;
const ICONS = { keyboard: "KEYBOARD", switch: "SWITCH_APP", desktop: "DESKTOP", tasks: "TASK_VIEW" };
const OUR_ICON = /^custom:pctp-(classic|fire|miami|terminal)-(keyboard|switch|desktop|tasks)\.png$/;
const ICON_DIR = [path.join(__dirname, "icons"), path.join(__dirname, "..", "icons")].find((d) => fs.existsSync(d));
const iconName = (theme, n) => `pctp-${theme}-${n}.png`;
const ok = (r) => r.status >= 200 && r.status < 300;
let pagesBusy = Promise.resolve();
const pagesJob = (fn) => (pagesBusy = pagesBusy.then(fn).catch((e) => evlog("pages: failed,", e.message)));
async function uploadIcons(theme, names = Object.keys(ICONS)) {
  if (!ICON_DIR) throw new Error("the icons are missing from this build");
  for (const n of names) {
    const name = iconName(theme, n),
      r = await core("POST", "/resources/Icon", {
        file: { name, type: "image/png", data: fs.readFileSync(path.join(ICON_DIR, theme, name)) },
      });
    if (!ok(r) && r.status !== 422) throw new Error("icon " + name + " not accepted (" + r.status + ")"); // 422: it is there already
  }
}
async function activities() {
  const all = [];
  for (let page = 1; page <= 5; page++) {
    const r = await core("GET", "/activities?limit=100&page=" + page);
    if (!ok(r) || !Array.isArray(r.json)) break;
    all.push(...r.json.filter((a) => a && typeof a.entity_id === "string"));
    if (r.json.length < 100) break;
  }
  return all;
}
const nameOf = (n, id) => (typeof n === "string" ? n : n && (n.en || Object.values(n)[0])) || id;
async function themeIcons() {
  if (!cfg.api_key) return;
  const theme = cfg.opt.theme;
  let changed = 0,
    uploaded = false;
  for (const a of await activities()) {
    const at = "/activities/" + encodeURIComponent(a.entity_id) + "/ui/pages",
      r = await core("GET", at);
    if (!ok(r) || !Array.isArray(r.json)) continue;
    for (const page of r.json) {
      let n = 0;
      const items = (page.items || []).map((it) => {
        const m = OUR_ICON.exec(it.icon || "");
        if (!m || m[1] === theme) return it;
        n++;
        return { ...it, icon: "custom:" + iconName(theme, m[2]) };
      });
      if (!n) continue;
      if (!uploaded) {
        await uploadIcons(theme);
        uploaded = true;
      }
      const w = await core("PATCH", at + "/" + encodeURIComponent(page.page_id), { body: { items } });
      if (!ok(w)) throw new Error("page not accepted (" + w.status + ")");
      changed += n;
    }
  }
  if (changed) evlog("pages:", changed, "icons now in the colour of", theme);
}
// Adds the trackpad page to an activity, with what it needs: our entities in the activity, the icons, and if wanted HOME and CH.
// Returns what happened in a sentence, or null while the remote doesn't know this integration's entities yet (during the first setup).
const PAGE_BUTTONS = {
  HOME: ["KEYBOARD", "START_MENU"],
  CHANNEL_UP: ["LEFT_CLICK", "DRAG"],
  CHANNEL_DOWN: ["RIGHT_CLICK", "MIDDLE_CLICK"],
};
async function addPage(activity, buttons) {
  const inst = ((await core("GET", "/intg/instances?limit=100")).json || []).find((i) => i && i.driver_id === DRIVER_ID);
  if (!inst) return null;
  const id = (n) => inst.integration_id + "." + n,
    enc = encodeURIComponent,
    act = "/activities/" + enc(activity);
  let r = await core("POST", "/intg/instances/" + enc(inst.integration_id) + "/entities", {
    body: ["pc_trackpad", "pc_keyboard", "pc_buttons"],
  });
  if (!ok(r)) return null; // the entities aren't on offer yet
  r = await core("GET", act);
  if (!ok(r) || !r.json) return "The activity wasn't found, so no page was added.";
  const name = nameOf(r.json.name, activity),
    had = ((r.json.options || {}).included_entities || []).filter((e) => e && e.available !== false).map((e) => e.entity_id);
  r = await core("PATCH", act, {
    body: { options: { entity_ids: [...new Set([...had, id("pc_trackpad"), id("pc_keyboard"), id("pc_buttons")])] } },
  });
  if (!ok(r)) return null; // most likely not configured yet: once more later
  const pages = (await core("GET", act + "/ui/pages")).json || [],
    web = pages.flatMap((p) => p.items || []).find((it) => it.type === "webview");
  let said;
  if (web)
    said =
      web.webview && web.webview.webview_id === id("pc_trackpad")
        ? `${name} has the trackpad already, so no page was added.`
        : `${name} already shows another web view, and an activity can only have one: no page was added.`;
  else {
    await uploadIcons(cfg.opt.theme);
    const cmd = (command) => ({ entity_id: id("pc_buttons"), cmd_id: "remote.send_cmd", params: { command } });
    const items = [
      {
        type: "webview",
        webview: { webview_id: id("pc_trackpad"), interactive: true },
        location: { x: 0, y: 0 },
        size: { width: 4, height: 11 },
      },
      ...Object.entries(ICONS).map(([n, c], x) => ({
        type: "icon",
        icon: "custom:" + iconName(cfg.opt.theme, n),
        command: cmd(c),
        location: { x, y: 11 },
        size: { width: 1, height: 1 },
      })),
    ];
    r = await core("POST", act + "/ui/pages", { body: { name: "Trackpad", grid: { width: 4, height: 12 }, items } });
    if (!ok(r) || !r.json || !r.json.page_id)
      return `The remote didn't accept the page for ${name} (${r.status}). The README says how to build it by hand.`;
    await core("PATCH", act + "/ui/pages", { body: { page_order: [r.json.page_id, ...pages.map((p) => p.page_id)] } }); // first; if refused it stays last
    said = `${name} has a new first page, Trackpad.`;
  }
  if (buttons) {
    let set = true;
    for (const [b, [short, long]] of Object.entries(PAGE_BUTTONS))
      for (const [press, command] of [
        ["short_press", short],
        ["long_press", long],
      ]) {
        r = await core("PATCH", act + "/buttons/" + b, {
          body: { [press]: { entity_id: id("pc_buttons"), cmd_id: "remote.send_cmd", params: { command } } },
        });
        set = set && ok(r);
      }
    said += set ? " HOME and CH+ / CH\u2212 are set for it." : " Some of the buttons could not be set.";
  }
  return said;
}
// Chosen in the setup. During the first setup the remote doesn't know our entities yet, so it is tried again until it does.
let pageTimer = null;
function pageJob() {
  clearTimeout(pageTimer);
  const job = cfg.page_job;
  if (!job || !cfg.api_key) return Promise.resolve(null);
  return pagesJob(async () => {
    if (cfg.page_job !== job) return null;
    let said = null;
    try {
      said = await addPage(job.activity, job.buttons === true);
    } catch (e) {
      evlog("pages: not yet,", e.message);
    }
    if (said === null && (job.tries = (job.tries || 0) + 1) < 40) {
      pageTimer = setTimeout(pageJob, 3000);
      pageTimer.unref();
      return null;
    }
    delete cfg.page_job;
    saveCfg();
    evlog("pages:", said || "the page could not be added: the remote never offered the entities");
    return said;
  });
}

// ---------------------------------------------------------------- log and helper token
// A log kept by the integration itself: pages opening and closing, keyboard tests, skipped
// characters, firmware, and the PC's text focus. The "PC Trackpad log" sensor shows the newest
// 30 events plus only the last 3 PC focus changes (they come often and would push everything
// else out). The full history, the last 300 lines, can be read with the helper token:
//   GET http://<remote>:10778/log   header X-Agent-Token: <token>
const evLines = [],
  pcLines = [],
  evAll = [];
const EV_SHOWN = 30,
  PC_SHOWN = 3,
  EV_KEPT = 800;
const evText = () => [...evLines, ...pcLines].sort((a, b) => b.at - a.at).map((l) => l.s);
function evlog(...a) {
  const now = new Date(),
    s = now.toTimeString().slice(0, 8) + " " + a.join(" ");
  const pc = a[0] === "PC";
  const list = pc ? pcLines : evLines;
  list.unshift({ s, at: now.getTime() });
  list.length = Math.min(list.length, pc ? PC_SHOWN : EV_SHOWN);
  const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  evAll.unshift(day + " " + s);
  evAll.length = Math.min(evAll.length, EV_KEPT);
  if (!pc && !logTimer) logTimer = setTimeout(saveLog, 30000);
  LOG("ev", a.join(" "));
  driver.updateEntityAttributes("pc_lab_log", {
    [uc.SensorAttributes.State]: "ON",
    [uc.SensorAttributes.Value]: evText().join(" | ").slice(0, 4000),
  });
}
// The history survives restarts. PC focus lines (app and field names) stay in memory only.
let logTimer = null;
const logFile = () => path.join(driver.getConfigDirPath(), "pc_trackpad_log.json");
function saveLog() {
  clearTimeout(logTimer);
  logTimer = null;
  try {
    fs.writeFileSync(logFile(), JSON.stringify(evAll.filter((l) => !/^\S+ \S+ PC /.test(l))));
  } catch (e) {
    LOG("log not saved", e.message);
  }
}
function loadLog() {
  try {
    const l = JSON.parse(fs.readFileSync(logFile(), "utf8"));
    if (Array.isArray(l)) evAll.push(...l.map(String).slice(0, EV_KEPT));
  } catch (_) {}
}
for (const sig of ["SIGTERM", "SIGINT"])
  process.on(sig, () => {
    saveLog();
    process.exit(0);
  });
function logRequest(req, res) {
  if (req.headers["x-agent-token"] !== cfg.agent_token) {
    res.writeHead(403);
    return res.end("forbidden");
  }
  res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
  res.end(evAll.join("\n") + "\n");
}
// Notes from the page (keyboard focus): printable text only, short, at most 40 a minute.
let pageLogs = [];
function pageLog(s) {
  const now = Date.now();
  pageLogs = pageLogs.filter((t) => now - t < 60000);
  if (pageLogs.length >= 40) return;
  pageLogs.push(now);
  evlog("page:", s.replace(/[^\x20-\x7E\u2190-\u21FF]/g, "").slice(0, 120));
}
// Battery and, where the firmware shows it, the temperature: when a page opens and closes, and every
// 5 minutes while it is being used (not while the page just sits open on the dock), to see what using the trackpad costs. What the remote refuses is not asked again.
const health = { at: 0, used: 0, battery: true },
  HEALTH_MS = Number(process.env.HEALTH_MS) || 5 * 60000;
function temperature() {
  const base = "/sys/class/thermal";
  let max = null;
  try {
    for (const z of fs.readdirSync(base)) {
      if (!z.startsWith("thermal_zone")) continue;
      try {
        const t = Number(fs.readFileSync(path.join(base, z, "temp"), "utf8")) / 1000;
        if (t > 0 && t < 150 && (max === null || t > max)) max = t;
      } catch (_) {}
    }
  } catch (_) {}
  return max;
}
async function logHealth(minGap) {
  if (Date.now() - health.at < minGap) return;
  health.at = Date.now();
  const parts = [],
    t = temperature();
  if (health.battery) {
    try {
      const r = await core("GET", "/system/power/battery");
      if (r.status === 200 && r.json && Number.isFinite(r.json.capacity))
        parts.push("battery " + r.json.capacity + "%" + (r.json.status ? " " + String(r.json.status).toLowerCase() : ""));
      else if (r.status >= 400 && r.status < 500) {
        health.battery = false;
        parts.push("battery level not available (" + r.status + ")");
      }
    } catch (_) {}
  }
  if (t !== null) parts.push("chip " + Math.round(t) + " C");
  if (parts.length) evlog("health:", parts.join(", "));
}
setInterval(() => {
  if (clients.size && health.used > health.at) logHealth(HEALTH_MS * 0.98);
}, HEALTH_MS / 10).unref();

// Entity ids are kept from 1.6.x (pc_lab_*), so remotes that already have them keep them.
function infoEntities() {
  return [
    new uc.Sensor(
      "pc_lab_log",
      { en: "PC Trackpad log" },
      {
        deviceClass: uc.SensorDeviceClasses.Custom,
        attributes: { [uc.SensorAttributes.State]: "ON", [uc.SensorAttributes.Value]: evText().join(" | ") || "-" },
      },
    ),
    // the PC helper's token, so the helper can be set up later too; it allows focus reports, drag and reading the log
    new uc.Sensor(
      "pc_lab_agent",
      { en: "PC helper token" },
      {
        deviceClass: uc.SensorDeviceClasses.Custom,
        attributes: { [uc.SensorAttributes.State]: "ON", [uc.SensorAttributes.Value]: cfg.agent_token },
      },
    ),
  ];
}

// ---------------------------------------------------------------- UC integration
// Firmware 2.15 lets a full-screen web page have the HOME button (press and hold HOME still goes
// home). Older firmware has HOME fixed, so it's only handed over once the firmware is known to be new enough.
let homeToPage = false;
const HOME_BUTTON = { HOME: { action: "key", key: "BrowserHome" } };
function verAtLeast(v, min) {
  const a = String(v || "")
      .split(/[.-]/)
      .map((x) => parseInt(x, 10) || 0),
    b = min.split(".").map(Number);
  for (let i = 0; i < b.length; i++) {
    if ((a[i] || 0) !== b[i]) return (a[i] || 0) > b[i];
  }
  return true;
}
async function checkFirmware() {
  try {
    const r = await core("GET", "/pub/version");
    const os = r.json && (r.json.os || r.json.version);
    if (!os) {
      evlog("firmware version unknown (" + r.status + "), HOME stays with the remote");
      return;
    }
    const want = verAtLeast(os, "2.15.0");
    if (want !== homeToPage) {
      homeToPage = want;
      driver.updateAvailableEntity(webviewEntity());
      driver.updateAvailableEntity(keyboardEntity());
    }
    evlog("firmware", os + (homeToPage ? ": HOME goes to the page" : ": HOME stays with the remote"));
  } catch (e) {
    evlog("firmware check failed:", e.message);
  }
}

function keyboardEntity() {
  return new uc.Webview(
    "pc_keyboard",
    { en: "PC Keyboard" },
    {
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
          CHANNEL_UP: { action: "key", key: "ChannelUp" }, // CH+ / CH−: click, drag or scroll
          CHANNEL_DOWN: { action: "key", key: "ChannelDown" },
          VOLUME_UP: { action: "pass" },
          VOLUME_DOWN: { action: "pass" },
          MUTE: { action: "pass" },
          ...(homeToPage ? HOME_BUTTON : {}),
        },
      },
    },
  );
}

function webviewEntity() {
  return new uc.Webview(
    "pc_trackpad",
    { en: "PC Trackpad" },
    {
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
          CHANNEL_UP: { action: "key", key: "ChannelUp" }, // CH+ / CH−: click, drag or scroll
          CHANNEL_DOWN: { action: "key", key: "ChannelDown" },
          VOLUME_UP: { action: "pass" },
          VOLUME_DOWN: { action: "pass" },
          MUTE: { action: "pass" },
          ...(homeToPage ? HOME_BUTTON : {}),
        },
      },
    },
  );
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------- setup
// PIN (only the first time, or to replace the key) -> which computer -> how to go on. The first screen is
// fixed in driver.json; what can go wrong is asked again instead of ending the setup.
const text = (en) => ({ label: { value: { en } } });
const list = (value, items) => ({ dropdown: { value, items: items.map(([id, en]) => ({ id, label: { en } })) } });
let step = null,
  fresh = false;
function askPin(why) {
  step = "pin";
  return new uc.RequestUserInput({ en: "Web configurator PIN" }, [
    { id: "info", label: { en: "PIN needed" }, field: text(why) },
    { id: "pin", label: { en: "Web configurator PIN" }, field: { password: { value: "" } } },
  ]);
}
async function usePin(pin) {
  if (!pin) return askPin("The integration needs the PIN once, to create its own key. It doesn't keep the PIN.");
  const found = await findCoreHost(pin);
  if (!found.host) {
    if (found.refused) return askPin("The remote didn't accept that PIN. It's the one you sign in to the web configurator with.");
    LOG("Core API not reachable");
    return new uc.SetupError("CONNECTION_REFUSED");
  }
  cfg.core_host = found.host;
  cfg.api_key = await createApiKey(pin);
  saveCfg();
  // A new key may need approving on the remote first: wait up to 90 s for it to work.
  for (let i = 0; !(await keyWorks()); i++) {
    if (i === 44) {
      LOG("API key not approved");
      return new uc.SetupError("AUTHORIZATION_ERROR");
    }
    await sleep(2000);
  }
  LOG("API key active");
  return choosePc();
}
async function keyWorks() {
  if (!cfg.api_key) return false;
  try {
    const r = await core("GET", "/remotes?kind=BT&limit=100");
    return r.status !== 401 && r.status !== 403;
  } catch (_) {
    return false;
  }
}
// The Bluetooth profiles on the remote: [{ id, name, connected }], or null if it won't say.
async function bluetoothPcs() {
  try {
    const r = await core("GET", "/remotes?kind=BT&limit=100");
    if (r.status !== 200 || !Array.isArray(r.json)) return null;
    const pcs = [];
    for (const { entity_id: id } of r.json) {
      if (typeof id !== "string") continue;
      const e = (await core("GET", "/entities/" + encodeURIComponent(id))).json || {},
        n = e.name;
      pcs.push({
        id,
        name: (typeof n === "string" ? n : n && (n.en || Object.values(n)[0])) || id,
        connected: !!(e.attributes && e.attributes.connected),
      });
    }
    return pcs;
  } catch (_) {
    return null;
  }
}
// A first guess at the keyboard from the remote's own country setting.
const COUNTRY = { GB: "uk", IE: "uk", DE: "de", AT: "de", CH: "ch", FR: "fr", ES: "es", IT: "it", SE: "se", FI: "se", NO: "no", DK: "dk" };
async function guessLayout() {
  try {
    const r = await core("GET", "/cfg/localization");
    return COUNTRY[String((r.json || {}).country_code).toUpperCase()] || "us";
  } catch (_) {
    return "us";
  }
}
async function choosePc(only) {
  const pcs = await bluetoothPcs(),
    without = pcs && !pcs.length && (only || (noBluetooth() && !fresh));
  if (pcs && !pcs.length && !without) {
    step = "pair";
    return new uc.RequestUserInput({ en: "Pair your computer first" }, [
      {
        id: "pair",
        label: { en: "No computer is paired yet" },
        field: text(
          "1. In another tab, open this web configurator, go to Remotes and click the plus under Bluetooth. Give it a name, keep the Default profile and click Start pairing.\n" +
            "2. On the computer, open the Bluetooth settings, add a device and pick the name shown by the remote.\n3. The computer shows a PIN: enter it where the remote asks for it.\n\n" +
            "Then continue here: the computer will be in the list. More help: the README, under Pair the PC over Bluetooth.",
        ),
      },
      {
        id: "how",
        label: { en: "Continue" },
        field: list("paired", [
          ["paired", "The computer is paired"],
          ["wifi", "Without Bluetooth: only Wi-Fi, for a Windows PC with the helper"],
        ]),
      },
    ]);
  }
  if (fresh) cfg.layout = await guessLayout();
  step = "choose";
  const pick = pcs && (pcs.find((p) => p.id === cfg.bt_entity && (p.connected || !fresh)) || pcs.find((p) => p.connected) || pcs[0]);
  return new uc.RequestUserInput({ en: "Your computer" }, [
    without
      ? { id: "bt_entity", label: { en: "Computer" }, field: list("none", [["none", "A Windows PC over Wi-Fi, without Bluetooth"]]) }
      : pcs
        ? {
            id: "bt_entity",
            label: { en: "Computer" },
            field: list(
              pick.id,
              pcs.map((p) => [p.id, p.name + (p.connected ? " (connected)" : " (not connected now)")]),
            ),
          }
        : { id: "bt_entity", label: { en: "Bluetooth profile entity" }, field: { text: { value: cfg.bt_entity } } },
    {
      id: "system",
      label: { en: "It runs" },
      field: list(cfg.opt.system, [
        ["windows", "Windows, or another system with Ctrl shortcuts"],
        ["mac", "macOS"],
      ]),
    },
    { id: "layout", label: { en: "Keyboard layout chosen on the computer" }, field: list(cfg.layout, Object.entries(LAYOUT_NAMES)) },
  ]);
}
// Offers to build the page. Skipped when the remote has no activity to put it in.
async function askPage() {
  let acts = [];
  try {
    acts = await activities();
  } catch (_) {}
  if (!acts.length) return lastScreen("");
  step = "page";
  return new uc.RequestUserInput({ en: "Trackpad page" }, [
    {
      id: "info",
      label: { en: "A ready-made page" },
      field: text(
        "The integration can add a page to one of your activities: the trackpad, and four buttons under it for the keyboard, switching apps, the desktop and the task view. " +
          "It becomes the first page, and the activity gets the entities it needs. Nothing else on your pages changes.",
      ),
    },
    {
      id: "activity",
      label: { en: "Add the page to" },
      field: list("none", [["none", "No activity: I'll build it myself"], ...acts.map((a) => [a.entity_id, nameOf(a.name, a.entity_id)])]),
    },
    {
      id: "buttons",
      label: {
        en: "Also set HOME (keyboard; held: Start menu) and CH+ / CH\u2212 (left and right click; held: drag and middle click) in that activity",
      },
      field: list("yes", [
        ["yes", "Yes, replace what these three buttons do there"],
        ["no", "No, leave my buttons"],
      ]),
    },
  ]);
}
function lastScreen(page) {
  step = "done";
  const mac = cfg.opt.system === "mac";
  return new uc.RequestUserInput({ en: "Almost done" }, [
    {
      id: "next",
      label: { en: "What to do next" },
      field: text(
        page
          ? page + "\n\nOn the next screen, add the other entities you want, such as PC Scroll for the touch slider."
          : "1. Add the entities PC Trackpad, PC Keyboard and PC Buttons on the next screen.\n2. Put a web view widget of PC Trackpad on a page of your activity, 4 wide and as tall as you like.\n" +
              "3. The README shows a good layout, and what to put on HOME and CH. Or run this setup again and let it build the page.",
      ),
    },
    ...(mac
      ? []
      : [
          {
            id: "helper",
            label: {
              en: noBluetooth()
                ? "Now install the Windows helper, and allow Wi-Fi when it asks"
                : "Optional: the Windows helper, for dragging, one-tap typing and Wi-Fi",
            },
            field: text(
              "Download pc-trackpad-helper.zip from the project's Releases page, unzip it and open Install.cmd. It asks for this remote's address and this code:\n\n" +
                cfg.agent_token +
                "-" +
                cfg.wifi_key +
                "\n\nThe helper reports which control has the focus and holds the left or right mouse button while you drag. It never reads what you type. " +
                "If you allow it on the PC, it also moves the pointer and types for you, over Wi-Fi instead of Bluetooth. The code is the key to that and to this integration's log, so keep it to yourself.",
            ),
          },
        ]),
  ]);
}
function addEntities() {
  driver.addAvailableEntity(webviewEntity());
  driver.addAvailableEntity(keyboardEntity());
  for (const e of [buttonsEntity(), ...scrollEntities(), ...infoEntities()]) driver.addAvailableEntity(e);
}
async function setupHandler(msg) {
  try {
    if (msg instanceof uc.DriverSetupRequest) {
      fresh = !cfg.api_key;
      step = null;
      const pin = String((msg.setupData || {}).pin || "").trim();
      if (!pin && cfg.api_key)
        return (await keyWorks())
          ? await choosePc()
          : askPin("The key of this integration no longer works. Enter the PIN to create a new one.");
      return await usePin(pin);
    }
    if (!(msg instanceof uc.UserDataResponse)) {
      step = null;
      return new uc.SetupError();
    }
    const v = msg.inputValues || {};
    if (step === "pin") return await usePin(String(v.pin || "").trim());
    if (step === "pair") return await choosePc(v.how === "wifi");
    if (step === "choose") {
      const ent = String(v.bt_entity || "").trim();
      if (ent) cfg.bt_entity = ent;
      if (Object.prototype.hasOwnProperty.call(LAYOUTS, v.layout)) cfg.layout = v.layout;
      cfg.opt = options.change(cfg.opt, "system", noBluetooth() ? "windows" : v.system) || cfg.opt;
      if (noBluetooth()) cfg.opt.link = "wifi";
      saveCfg();
      fresh = false;
      driver.clearAvailableEntities();
      addEntities();
      refreshStatus();
      toPages(layoutMsg());
      toPages(optState());
      spell.tell();
      return await askPage();
    }
    if (step === "page") {
      let said = "";
      if (typeof v.activity === "string" && v.activity !== "none") {
        cfg.page_job = { activity: v.activity, buttons: v.buttons === "yes" };
        saveCfg();
        said = (await pageJob()) || "Your page is added as soon as this setup is finished. Open the activity to see it.";
      }
      return lastScreen(said);
    }
    if (cfg.page_job) setTimeout(pageJob, 1500).unref();
    return new uc.SetupComplete();
  } catch (e) {
    LOG("setup failed:", e.message);
    return new uc.SetupError(/PIN|key/i.test(e.message) ? "AUTHORIZATION_ERROR" : "OTHER");
  }
}

// One slip in a corner must not end everything: it is logged, and the integration carries on.
process.on("uncaughtException", (e) => {
  try {
    evlog(
      "error:",
      String((e && e.stack) || e)
        .split("\n")
        .slice(0, 2)
        .join(" ")
        .slice(0, 300),
    );
  } catch (_) {}
  LOG("uncaught", e);
});
process.on("unhandledRejection", (e) => {
  try {
    evlog("error:", String((e && e.message) || e).slice(0, 300));
  } catch (_) {}
  LOG("unhandled", e);
});
loadCfg();
spell.init();
loadLog();
driver.init(path.join(__dirname, "driver.json"), setupHandler);
if (cfg.api_key) addEntities();
driver.on(uc.Events.Connect, async () => {
  await driver.setDeviceState(uc.DeviceStates.Connected);
  if (cfg.api_key) checkFirmware(); // again on every connect: the firmware may have been updated
  if (cfg.page_job) pageJob();
});
driver.on(uc.Events.Disconnect, async () => {
  await driver.setDeviceState(uc.DeviceStates.Disconnected);
});
evlog("started", VERSION);
server.listen(PAGE_PORT, "0.0.0.0", () => LOG("trackpad page on port", PAGE_PORT));
