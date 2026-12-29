"use strict";
// The integration's own log.
const fs = require("fs");
const path = require("path");
const config = require("./config");
const { cfg } = config;

// For the remote's system log (journal).
const LOG = (...a) => console.log(new Date().toISOString(), "[pc-trackpad]", ...a);
// Called with the newest lines whenever one is added: the driver shows them on the "PC Trackpad log" sensor.
let shown = () => {};
const onLine = (fn) => (shown = fn);
// A log kept by the integration itself: pages opening and closing, keyboard tests, skipped
// characters, firmware, and the PC's text focus. The "PC Trackpad log" sensor shows the newest
// 120 events plus only the last 3 PC focus changes (they come often and would push everything
// else out). The full history, the last 800 lines, can be read with the helper token:
//   GET http://<remote>:10778/log   header X-Agent-Token: <token>
const evLines = [],
  pcLines = [],
  evAll = [];
const EV_SHOWN = 120,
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
  shown(evText().join(" | ").slice(0, 12000));
}
// The history survives restarts. PC focus lines (app and field names) stay in memory only.
let logTimer = null;
const logFile = () => path.join(config.dir(), "pc_trackpad_log.json");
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
  // with an encrypted helper the token has no use on the network any more, so nobody there needs the log either
  const here = /^(::1|(::ffff:)?127\.)/.test(req.socket.remoteAddress || "");
  if (req.headers["x-agent-token"] !== cfg.agent_token || (cfg.sealed && !here)) {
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
module.exports = { LOG, evlog, evText, onLine, saveLog, loadLog, logRequest, pageLog };
