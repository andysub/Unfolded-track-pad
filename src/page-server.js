"use strict";
// Serves the trackpad page to the remote's web view, and does what the page asks for.
const fs = require("fs");
const path = require("path");
const http = require("http");
const WebSocket = require("ws");
const { LAYOUTS, LAYOUT_NAMES } = require("./keymap");
const options = require("./options");
const { cfg, save: saveCfg } = require("./config");
const { evlog, logRequest, pageLog } = require("./log");
const { ACTIONS, MAC } = require("./actions");
const { themeIcons, pagesJob } = require("./pages");
const { clients, toPages } = require("./clients");
const helper = require("./helper");
const { hid, refreshStatus, linkMsg } = require("./hid");
const drag = require("./drag");
const pc = require("./pc");
const speller = require("./suggest");
const spell = require("./spelling");
const { health, logHealth } = require("./health");
const { modsOf, heldClick, searchSelection, combo, layoutMsg, text, erase } = require("./input");
const { openKeyboard, wanted } = require("./views");

const VERSION = JSON.parse(fs.readFileSync(path.join(__dirname, "driver.json"), "utf8")).version;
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

function authorised(req) {
  const ck = req.headers.cookie || "";
  return ck.split(";").some((p) => p.trim() === "tpk=" + cfg.page_token);
}

const PAGE = fs.readFileSync(path.join(__dirname, "public", "index.html"), "utf8");
const page = () => PAGE.replace('data-theme="classic"', 'data-theme="' + cfg.opt.theme + '"'); // already right in the first frame
const FILES = {
  "/app.js": ["text/javascript; charset=utf-8", require("./page-script")],
  "/style.css": ["text/css; charset=utf-8", fs.readFileSync(path.join(__dirname, "public", "style.css"))],
};
const ART = Object.fromEntries(
  ["fire", "miami"].map((n) => ["/themes/" + n + ".jpg", fs.readFileSync(path.join(__dirname, "public", "themes", n + ".jpg"))]),
);
const server = http.createServer((req, res) => {
  if (helper.plain(req, res)) return;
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
  if (req.url === "/pc") return helper.wifi.upgrade(req, sock);
  if (!authorised(req) || !req.url.startsWith("/ws")) {
    sock.destroy();
    return;
  }
  wss.handleUpgrade(req, sock, head, (ws) => wss.emit("connection", ws, req));
});
wss.on("connection", (ws, req) => {
  clients.add(ws);
  const tell = (o) => toPages(o, [ws]);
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
  if (helper.field && Date.now() - helper.field.at < 10 * 60000) tell(helper.field);
  tell({ t: "status", s: hid.status });
  tell({ t: "layouts", v: LAYOUT_NAMES });
  tell(layoutMsg());
  spell.tell([ws]);
  tell(pc.state());
  tell({ t: "speed", v: cfg.speed });
  tell(optState());
  tell(drag.state());
  tell(linkMsg());
  if (ws.page === "type") {
    const what = wanted();
    if (what) tell({ t: "want", v: what });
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
    // most: far more than a fast finger does between two messages, so that a stroke counts in full. src/hid.js cuts it into steps.
    const num = (v, most) => Math.max(-most, Math.min(most, Math.round(Number(v) || 0)));
    if (m.t === "m") hid.move(num(m.dx, 3000), num(m.dy, 3000));
    else if (m.t === "s") {
      if (m.f !== undefined) hid.fine(num(m.f, 6000));
      else hid.wheel(num(m.n, 500));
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
    } else if (m.t === "app") pc.open(m.n);
    else if (m.t === "sleep") pc.sleep();
    else if (m.t === "wake") pc.wake();
    else if (m.t === "search") hid.step(searchSelection);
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
    else if (m.t === "take") takes(ws, m.id);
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
    else if (m.t === "txt" && typeof m.s === "string") text(ws, m.s.slice(0, 2000));
    else if (m.t === "del" && typeof m.s === "string") erase(m.s.slice(0, 2000));
    else if (m.t === "layout" && Object.prototype.hasOwnProperty.call(LAYOUTS, m.v)) {
      cfg.layout = m.v;
      saveCfg();
      evlog("layout", m.v);
      toPages(layoutMsg());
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

let takes = () => {}; // a page is there for a button of the remote
module.exports = { server, VERSION, optState, whenTaken: (fn) => (takes = fn) };
