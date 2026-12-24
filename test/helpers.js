"use strict";
// Starts the integration against a small stand-in for the remote's Core API and records what the PC would get.
const http = require("http"), fs = require("fs"), os = require("os"), path = require("path");
const { spawn } = require("child_process");
const WebSocket = require("ws");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const TOKEN = "helper-token", COOKIE = "page-cookie", PORT = 10778;

async function start({ firmware = "2.15.0", refuseCombined = false, delay = 5, cfg = {}, battery = 80 } = {}) {
  const pc = { cmds: [], connected: true };
  const core = http.createServer((q, r) => {
    let b = ""; q.on("data", (c) => { b += c; });
    q.on("end", () => {
      const reply = (o, code = 200) => { r.writeHead(code, { "Content-Type": "application/json" }); r.end(JSON.stringify(o)); };
      if (q.url === "/api/pub/version") return reply({ os: firmware });
      if (q.url === "/api/system/power/battery") return battery ? reply({ capacity: battery, status: "DISCHARGING" }) : reply({}, 403);
      if (q.method === "GET") return reply({ attributes: { connected: pc.connected } });
      const m = JSON.parse(b), c = m.params ? m.params.command : m.cmd_id;
      if (refuseCombined && /^MOUSE_X.*\+/.test(c)) return reply({ message: "invalid" }, 400);
      setTimeout(() => { pc.cmds.push(c); reply({}); }, delay);
    });
  });
  await new Promise((r) => core.listen(0, "127.0.0.1", r));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pctp-"));
  fs.writeFileSync(path.join(dir, "pc_trackpad.json"), JSON.stringify({ api_key: "k", bt_entity: "uc_bt.main.profile1",
    core_host: "127.0.0.1", page_token: COOKIE, layout: "uk", agent_token: TOKEN, ...cfg }));
  const root = path.join(__dirname, "..");
  const env = { ...process.env, UC_CONFIG_HOME: dir, UC_INTEGRATION_HTTP_PORT: "9099", UC_CORE_PORT: String(core.address().port), UC_DISABLE_MDNS_PUBLISH: "true" };
  let out = "", proc;
  const boot = async () => {
    proc = spawn(process.execPath, [path.join(root, "build/bin/driver.js")], { env });
    proc.stdout.on("data", (d) => { out += d; }); proc.stderr.on("data", (d) => { out += d; });
    for (let i = 0; i < 50; i++) { await sleep(100); try { await get("/log"); return; } catch (_) {} }
    throw new Error("integration did not start:\n" + out);
  };
  const halt = () => new Promise((r) => { proc.once("exit", r); proc.kill("SIGTERM"); });
  await boot();
  return {
    pc, dir, output: () => out, restart: async () => { await halt(); await boot(); },
    take: async (ms = 300) => { await sleep(ms); return pc.cmds.splice(0); },
    stop: async () => { await halt(); core.closeAllConnections(); core.close(); fs.rmSync(dir, { recursive: true, force: true }); },
  };
}
function get(p, headers = { "X-Agent-Token": TOKEN }) {
  return new Promise((resolve, reject) => {
    const q = http.get({ host: "127.0.0.1", port: PORT, path: p, headers, agent: false }, (s) => {
      let d = ""; s.on("data", (c) => { d += c; }); s.on("end", () => resolve({ status: s.statusCode, body: d })); s.on("error", reject);
    });
    q.on("error", reject);
  });
}
function post(p, o) {
  return new Promise((resolve, reject) => {
    const q = http.request({ host: "127.0.0.1", port: PORT, path: p, method: "POST", headers: { "X-Agent-Token": TOKEN }, agent: false }, (s) => { s.resume(); s.on("end", resolve); });
    q.on("error", reject); q.end(JSON.stringify(o));
  });
}
async function page(kind = "type") {
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws?p=${kind}`, { headers: { Cookie: "tpk=" + COOKIE } });
  ws.msgs = []; ws.on("message", (d) => ws.msgs.push(JSON.parse(d)));
  await new Promise((r, j) => { ws.on("open", r); ws.on("error", j); });
  ws.say = (o) => ws.send(JSON.stringify(o));
  ws.last = (t) => ws.msgs.filter((m) => m.t === t).pop();
  await sleep(100); return ws;
}
// Plays the PC helper: keeps /button open and notes every change with what the PC had received by then.
// old = a helper from before 1.8.2, which only knows the left button.
function helper(app, { old = false } = {}) {
  const h = { down: false, right: false, ring: 0, rings: [], changes: [], stopped: false };
  (async () => {
    while (!h.stopped) {
      try {
        const have = h.down ? (h.right ? 2 : 1) : 0;
        const r = JSON.parse((await get("/button?have=" + have + (old ? "" : "&v=2&ring=" + h.ring))).body), right = !old && !!r.right;
        if (!old && r.ring !== h.ring) { h.ring = r.ring; h.rings.push(r.ring); }
        if (r.down !== h.down || right !== h.right) {
          h.down = r.down; h.right = right;
          h.changes.push({ down: r.down, ...(right ? { right } : {}), after: app.pc.cmds.length });
        }
      } catch (_) { await sleep(100); }
    }
  })();
  return h;
}
module.exports = { start, get, post, page, helper, sleep, COOKIE, PORT };
