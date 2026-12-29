"use strict";
// Opening apps on the PC, and putting it to sleep and waking it.
// The PC helper says which apps there are: those pinned to the taskbar and the user's own shortcuts. It only ever opens something from
// that list, by name; no path and no command goes to the PC. It also says which network card can wake the PC, so nobody has to look
// that up. Waking is a "magic packet" from the remote itself, because the helper sleeps too.
const dgram = require("dgram");
const os = require("os");
const { cfg, save } = require("./config");
const { evlog } = require("./log");
const { toPages } = require("./clients");
const helper = require("./helper");

const WAKE_FOR = Number(process.env.WOL_FOR) || 40000; // ms: a PC takes up to about 20 s until its helper is back
const MAX_APPS = 16,
  FRESH = 5000; // ms: what the helper hasn't fetched by then is dropped, so nothing old happens after a restart or a sleep

// The command that opens an app, for PC Buttons. The remote allows capitals, digits and a few signs, 20 at most.
const commandFor = (app) =>
  "OPEN_" +
  app
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 15)
    .replace(/_+$/, "");

let job = null, // { n, what, app, at } for the helper
  count = Date.now(), // never the number of a job from before a restart
  heardOf = "", // the job whose result is known
  waking = 0,
  wakeTimer = null,
  asleep = 0;
const tell = () => toPages(pc.state());
// Tells the pages why it didn't work.
function failed(why) {
  evlog("helper:", why);
  toPages({ t: "pcfail", why });
}
const known = () => cfg.pc || { apps: [], macs: [], sleep: false };
function give(what, app) {
  if (!helper.drags()) return false;
  job = { n: ++count, what, app, at: Date.now() };
  helper.poke();
  return true;
}
const pc = {
  commandFor,
  changed: () => {}, // other apps: other commands for PC Buttons
  commands: () => [...new Set(known().apps.map(commandFor))].filter((c) => c.length > 5),
  // for the pages
  state: () => ({ t: "pc", up: helper.drags() && !asleep, apps: known().apps, sleep: known().sleep, wake: known().macs.length > 0 }),
  // the helper's list, whenever it changes. Returns whether that changed anything here.
  heard(m) {
    const list = (l, ok, max) => (Array.isArray(l) ? [...new Set(l.filter((x) => typeof x === "string" && ok(x)))].slice(0, max) : []);
    const now = {
      apps: list(m.apps, (a) => a.trim() && a.length <= 60, MAX_APPS),
      macs: list(m.macs, (a) => /^[0-9a-f]{12}$/i.test(a) && !/^0+$/.test(a), 4),
      sleep: m.sleep === true,
    };
    if (JSON.stringify(now) === JSON.stringify(cfg.pc)) return false;
    cfg.pc = now;
    save();
    evlog(
      "helper:",
      now.apps.length,
      "apps,",
      now.macs.length ? "can be woken" : "can't be woken" + (now.sleep ? "" : ", sleep not allowed"),
    );
    tell();
    return true;
  },
  open(app) {
    if (typeof app !== "string" || !known().apps.includes(app)) return false;
    if (give("app", app)) return true;
    failed("PC helper not connected");
    return true;
  },
  openByCommand: (c) => pc.open(known().apps.find((a) => commandFor(a) === c)),
  sleep() {
    if (!known().sleep) return failed("Update the PC helper to use Sleep");
    if (!give("sleep")) return failed("PC helper not connected");
    evlog("sleep: asked");
  },
  wake() {
    const { macs } = known();
    if (!macs.length) return failed("Update the PC helper to use Wake");
    const there = helper.drags() && !asleep; // nothing to wait for
    asleep = 0;
    waking = there ? 0 : Date.now();
    for (const again of [0, 400, 1500]) setTimeout(() => magic(macs), again);
    evlog("wake: sent for", macs.length, macs.length > 1 ? "network cards" : "network card");
    // again until it is there: the network card may still be changing over to its sleep. Then say so, instead of nothing.
    clearInterval(wakeTimer);
    wakeTimer = setInterval(() => {
      if (!waking) return clearInterval(wakeTimer);
      if (Date.now() - waking < WAKE_FOR) return magic(macs);
      clearInterval(wakeTimer);
      failed("The PC didn't wake up");
    }, WAKE_FOR / 8);
    wakeTimer.unref();
  },
  // what the helper gets with its next answer; saw is the number of the last job it had
  job(saw) {
    if (job && (Date.now() - job.at > FRESH || String(job.n) === saw)) job = null;
    return job && { n: String(job.n), what: job.what, app: job.app };
  },
  // how the last job went
  did(how, n) {
    if (String(count) !== n || !how || n === heardOf) return; // it may say so twice, for example before and after a sleep
    heardOf = n;
    if (how === "asleep") {
      asleep = Date.now();
      tell();
    } else if (how === "gone" || how === "failed") failed(how === "gone" ? "That app isn't there any more" : "The app didn't open");
    evlog("helper:", { asleep: "going to sleep", front: "app brought to the front", opened: "app opened" }[how] || how);
  },
  // the helper is there: after a sleep, that means the PC is awake again
  seen(back) {
    // the last answers before it falls asleep don't count; coming back does
    if (asleep && (back || Date.now() - asleep > 6000)) {
      asleep = 0;
      tell();
    }
    if (waking && !asleep) {
      const s = Math.round((Date.now() - waking) / 1000);
      waking = 0;
      tell();
      if (s < 300) evlog("wake: the PC is there after", s, "s");
    }
  },
};
helper.job = (saw) => pc.job(saw);
helper.on("about", (m) => {
  if (pc.heard(m)) pc.changed();
});
helper.on("have", (m) => {
  if (!m.had) return; // from before 1.23
  if (typeof m.did === "string" && m.did) pc.did(m.did, String(m.had));
  pc.seen();
});
let shown = false;
function watch() {
  if (helper.drags() === shown) return;
  shown = !shown;
  if (shown) pc.seen(true);
  tell();
}
helper.on("link", watch);
setInterval(watch, 1000).unref();

// Six times FF and sixteen times the address, to everyone on the network: the PC's network card listens for that while the PC sleeps.
function packet(mac) {
  return Buffer.concat([Buffer.alloc(6, 0xff), ...Array(16).fill(Buffer.from(mac, "hex"))]);
}
function broadcasts() {
  const all = new Set(["255.255.255.255"]);
  for (const l of Object.values(os.networkInterfaces()))
    for (const a of l)
      if ((a.family === "IPv4" || a.family === 4) && !a.internal) {
        const ip = a.address.split(".").map(Number),
          m = a.netmask.split(".").map(Number);
        all.add(ip.map((x, i) => (x & m[i]) | (~m[i] & 255)).join("."));
      }
  return [...all];
}
function magic(macs) {
  const s = dgram.createSocket("udp4"),
    to = process.env.WOL_TO ? [process.env.WOL_TO] : broadcasts(), // for the tests
    port = Number(process.env.WOL_PORT) || 9;
  let open = macs.length * to.length,
    bad = null;
  s.on("error", (e) => {
    evlog("wake: not possible,", e.message);
    s.close();
  });
  s.bind(() => {
    s.setBroadcast(true);
    for (const mac of macs)
      for (const a of to)
        s.send(packet(mac), port, a, (e) => {
          bad = e || bad;
          if (--open) return;
          if (bad) evlog("wake: not everything was sent,", bad.message);
          s.close();
        });
  });
}
module.exports = Object.assign(pc, { packet });
