"use strict";
// The PC helper, as the rest of the integration sees it: it says what has the focus and what is on the PC, and is told whether to hold
// a mouse button, what to draw round the pointer, and which app to open.
// Helpers from 1.24 on do all of that over the encrypted connection (src/wifi.js). Older ones ask over plain HTTP, with a token. That is
// still answered, but only until an encrypted helper has been here once: from then on nobody can pass for an old one.
// Events: "link" it came or went, "focus" another field on the PC, "about" what is on the PC, "have" what it is doing.
const EventEmitter = require("events");
const { cfg, save } = require("./config");
const { evlog } = require("./log");
const { toPages } = require("./clients");
const wifiLink = require("./wifi");

const helper = new EventEmitter();
const wifi = wifiLink.link({
  key: () => cfg.wifi_key,
  log: (s) => evlog(s),
  changed: () => {
    sent = "";
    if (wifi.whole() && !cfg.sealed) {
      cfg.sealed = true;
      save();
    }
    helper.poke();
    helper.emit("link");
  },
  report: (m) => {
    if (m.t === "focus") focus(m);
    else if (m.t === "about") helper.emit("about", m);
    else if (m.t === "have") have({ down: m.down, ring: m.ring, look: m.look, had: m.do, did: m.did });
  },
});
const plain = { polls: new Set(), seen: 0, right: false }; // an older helper
let sent = "",
  sentAt = 0,
  had = ""; // the last job it knows about
Object.assign(helper, {
  wifi,
  field: null, // what has the focus on the PC, and since when
  right: () => wifi.whole() || plain.right, // it can hold the right button too: from 1.8.2 on
  wants: () => ({ down: 0, ring: 0, look: 0 }), // src/drag.js says
  job: () => null, // src/pc.js says
  present: () => wifi.whole() || plain.polls.size > 0 || Date.now() - plain.seen < 3000,
  // and may press mouse buttons
  drags: () => helper.present() && (!wifi.whole() || wifi.drags()),
  // something it should do may have changed
  poke() {
    push();
    for (const p of [...plain.polls]) p();
  },
});
function push(again) {
  if (!wifi.whole()) return;
  const s = JSON.stringify({ ...helper.wants(), job: helper.job(had) || undefined });
  if (s === sent && !again) return;
  sent = s;
  sentAt = Date.now();
  wifi.send("s " + s);
}
// It lets go of the button by itself when it hears nothing for a few seconds.
setInterval(() => {
  const w = helper.wants();
  if ((w.down || w.ring) && Date.now() - sentAt > 1400) push(true);
}, 500).unref();
function have(m) {
  had = String(m.had || "");
  helper.emit("have", m);
  push();
}
function focus(m) {
  const c = {
      t: "caret",
      editable: !!m.editable,
      ctype: String(m.ctype || "").slice(0, 30),
      name: String(m.name || "").slice(0, 60),
      cls: String(m.cls || "").slice(0, 40),
      proc: String(m.proc || "").slice(0, 30),
      password: m.password === true,
    },
    was = !!helper.field && helper.field.editable;
  toPages(c);
  helper.field = { ...c, at: Date.now() };
  if (c.editable !== was) evlog("PC", c.editable ? "TEXT" : "left text:", c.ctype, c.proc, JSON.stringify(c.name.slice(0, 20)));
}

// ---------------------------------------------------------------- helpers from before 1.24
let refusedOld = false;
function mayAsk(req, res) {
  const known = req.headers["x-agent-token"] === cfg.agent_token;
  if (known && !cfg.sealed) return true;
  if (known && !refusedOld) {
    refusedOld = true;
    evlog("PC helper: an old one was refused, since a new one has been here. Install the current helper.");
  }
  res.writeHead(403);
  res.end("forbidden");
  return false;
}
function body(req, res, then) {
  if (!mayAsk(req, res)) return;
  let b = "";
  req.on("data", (c) => {
    b += c;
    if (b.length > 4000) req.destroy();
  });
  req.on("end", () => {
    let m = {};
    try {
      m = JSON.parse(b);
    } catch (_) {}
    then(m && typeof m === "object" ? m : {});
    res.writeHead(204);
    res.end();
  });
}
// It keeps one request to /button open, which is answered when there is something to do.
function button(req, res) {
  if (!mayAsk(req, res)) return;
  const get = (re) => (re.exec(req.url) || [])[1],
    ring = get(/[?&]ring=([0-5])/), // missing: from before 1.9
    look = get(/[?&]look=(\d{1,7})(?:&|$)/),
    done = get(/[?&]do=(\d{1,16})/),
    down = Number(get(/[?&]have=([12])/) || 0);
  plain.seen = Date.now();
  plain.right = /[?&]v=2/.test(req.url);
  have({ down, had: done, did: get(/[?&]did=([a-z]{1,10})/) });
  const job = () => (done && helper.job(done)) || undefined;
  const answer = () => {
    clearTimeout(t);
    plain.polls.delete(poke);
    plain.seen = Date.now();
    if (res.writableEnded) return;
    const w = helper.wants();
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ...w, down: w.down > 0, right: w.down === 2, job: job() }));
  };
  const poke = () => {
    const w = helper.wants();
    if (down !== w.down || (ring && Number(ring) !== w.ring) || (look && Number(look) !== w.look) || job()) answer();
  };
  const t = setTimeout(answer, helper.wants().ring ? 1500 : 8000);
  res.on("close", () => {
    clearTimeout(t);
    plain.polls.delete(poke);
  });
  plain.polls.add(poke);
  helper.emit("link");
  poke();
}
// Answers a request of an old helper, or returns false.
helper.plain = (req, res) => {
  const what = req.method + " " + req.url.split("?")[0];
  if (what === "GET /button") button(req, res);
  else if (what === "POST /caret") body(req, res, focus);
  else if (what === "POST /pc") body(req, res, (m) => helper.emit("about", m));
  else return false;
  return true;
};
module.exports = helper;
