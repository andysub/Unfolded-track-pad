"use strict";
// Sends movement, clicks and keys to the PC, over Bluetooth or through the PC helper, and knows whether the PC is there.
const { shortcut } = require("./keymap");
const { cfg, noBluetooth } = require("./config");
const { evlog } = require("./log");
const { core } = require("./remote-api");
const { clients, toPages } = require("./clients");
const helper = require("./helper");
const wifiLink = require("./wifi");
const wifi = helper.wifi;

let combineXY = true; // "MOUSE_X_n+MOUSE_Y_n" moves both axes in one request; switched off if the firmware refuses it

// The entity also says whether the PC is really connected; firmware that doesn't report it counts as connected.
let pcConnected = true;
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

// ---------------------------------------------------------------- over Wi-Fi, through the PC helper
const viaWifi = () => (cfg.opt.link === "wifi" || noBluetooth()) && wifi.control();
const fineScroll = () => viaWifi() && wifi.newer();
const linkMsg = () => ({ t: "link", on: viaWifi(), fine: fineScroll() });
helper.on("link", () => {
  toPages(linkMsg());
  if (clients.size) refreshStatus();
});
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
  failed: () => {}, // src/drag.js lets go of the button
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
      this.failed(); // never leave a mouse button held
      setStatus(e.status === 401 || e.status === 403 ? "error: key" : "error: " + e.message);
    } finally {
      this.busy = false;
    }
  },
};

function setStatus(s) {
  if (hid.status === s) return;
  hid.status = s;
  evlog("status", s);
  toPages({ t: "status", s });
}
// Every ten seconds without movement: what it was like, in the log.
setInterval(() => {
  if ((hid.moves || air.n + air.blocked + air.lost) && Date.now() - hid.moved > 10000) hid.logMoves();
}, 1000).unref();
module.exports = { hid, refreshStatus, viaWifi, fineScroll, overWifi, linkMsg };
