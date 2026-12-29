"use strict";
// Starts the integration against a small stand-in for the remote's Core API and records what the PC would get.
const http = require("http"),
  fs = require("fs"),
  os = require("os"),
  path = require("path");
const { spawn } = require("child_process");
const WebSocket = require("ws");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Waits until it is so, instead of a fixed time that a busy machine may need longer than. The assert after it says what is wrong.
const until = async (so, ms = 5000) => {
  for (const end = Date.now() + ms; !so() && Date.now() < end;) await sleep(10);
};
const TOKEN = "helper-token",
  COOKIE = "page-cookie",
  PORT = 10778;

async function start({
  firmware = "2.15.0",
  refuseCombined = false,
  delay = 5,
  cfg = {},
  battery = 80,
  pin = "1234",
  country = "GB",
} = {}) {
  // pcs: the Bluetooth profiles on the remote; key: the only API key it accepts; approve: a new key works at once
  const pc = { cmds: [], connected: true, pcs: [{ id: "uc_bt.main.profile1", name: { en: "PC" }, connected: true }], key: "k" };
  const core = http.createServer((q, r) => {
    let b = "";
    q.on("data", (c) => {
      b += c;
    });
    q.on("end", () => {
      const reply = (o, code = 200) => {
        r.writeHead(code, { "Content-Type": "application/json" });
        r.end(JSON.stringify(o));
      };
      const auth = String(q.headers.authorization),
        basic = auth === "Basic " + Buffer.from("web-configurator:" + pin).toString("base64");
      if (q.url === "/api/system") return reply({}, basic ? 200 : 401);
      if (q.url.startsWith("/api/auth/api_keys")) {
        if (!basic) return reply({}, 401);
        pc.key = "new-key";
        return reply({ api_key: pc.key }, 201);
      }
      if (q.url.startsWith("/api/remotes?kind=BT"))
        return auth === "Bearer " + pc.key ? reply(pc.pcs.map((x) => ({ entity_id: x.id, name: x.name }))) : reply({}, 401);
      if (q.url === "/api/cfg/localization") return reply({ country_code: country });
      const one = pc.pcs.find((x) => q.method === "GET" && q.url === "/api/entities/" + x.id);
      if (one && pc.pcs.length > 1) return reply({ name: one.name, attributes: { connected: one.connected } });
      if (one) return reply({ name: one.name, attributes: { connected: pc.connected } });
      if (q.url === "/api/pub/version") return reply({ os: firmware });
      if (pc.remote && own(q, b, reply)) return;
      if (q.url === "/api/system/power/battery") return battery ? reply({ capacity: battery, status: "DISCHARGING" }) : reply({}, 403);
      if (q.method === "GET") return reply({ attributes: { connected: pc.connected } });
      const m = JSON.parse(b),
        c = m.params ? m.params.command : m.cmd_id;
      if (refuseCombined && /^MOUSE_X.*\+/.test(c)) return reply({ message: "invalid" }, 400);
      setTimeout(() => {
        pc.cmds.push(c);
        reply({});
      }, delay);
    });
  });
  // The part of the remote that holds activities, pages, buttons and icons: only there once a test sets pc.remote =
  // { instances: [{ integration_id, driver_id }], known: [entity ids the remote has configured], activities: { id: { name, entities: [], pages: [], buttons: {} } }, icons: [] }
  function own(q, b, reply) {
    const R = pc.remote,
      u = q.url.split("?")[0].replace("/api", ""),
      m = q.method,
      json = () => {
        try {
          return JSON.parse(b);
        } catch (_) {
          return null;
        }
      };
    const act = /^\/activities\/([^/]+)(\/.*)?$/.exec(u),
      a = act && R.activities[decodeURIComponent(act[1])],
      rest = act && (act[2] || "");
    R.calls = R.calls || [];
    if (m !== "GET") R.calls.push(m + " " + u);
    if (u === "/intg/instances" && m === "GET") return (reply(R.instances), true);
    const ent = /^\/intg\/instances\/([^/]+)\/entities$/.exec(u);
    if (ent && m === "POST") {
      const i = R.instances.find((x) => x.integration_id === decodeURIComponent(ent[1]));
      if (!i || R.offered === false) return (reply({}, 404), true);
      for (const e of json()) R.known.push(i.integration_id + "." + e);
      return (reply(json(), 201), true);
    }
    if (u === "/resources/Icon" && m === "POST") {
      const f = /filename="([^"]+)"/.exec(b)[1];
      if (R.icons.includes(f)) return (reply({}, 422), true);
      if (!b.includes("PNG")) return (reply({}, 400), true);
      R.icons.push(f);
      return (reply([{ type: "Icon", id: f }], 201), true);
    }
    if (u === "/activities" && m === "GET")
      return (reply(Object.entries(R.activities).map(([entity_id, x]) => ({ entity_id, name: { en: x.name } }))), true);
    if (!act) return false;
    if (!a) return (reply({}, 404), true);
    if (rest === "" && m === "GET")
      return (
        reply({
          name: { en: a.name },
          options: {
            included_entities: a.entities.map((entity_id) => ({ entity_id })),
            button_mapping:
              "BACK HOME POWER VOLUME_UP VOLUME_DOWN DPAD_UP DPAD_LEFT DPAD_MIDDLE DPAD_RIGHT DPAD_DOWN CHANNEL_UP CHANNEL_DOWN MUTE RECORD MENU VOICE PREV STOP PLAY NEXT"
                .split(" ")
                .map((button) => ({ button, ...a.buttons[button] })),
          },
        }),
        true
      );
    if (rest === "" && m === "PATCH") {
      const ids = json().options.entity_ids;
      if (ids.some((x) => !R.known.includes(x) && !a.entities.includes(x))) return (reply({ code: "NOT_FOUND" }, 400), true);
      a.entities = ids;
      return (reply({}), true);
    }
    if (rest === "/ui/pages" && m === "GET") return (reply(a.pages), true);
    if (rest === "/ui/pages" && m === "POST") {
      const page = json(),
        all = [...a.pages, page].flatMap((x) => x.items || []);
      if (
        all.filter((x) => x.type === "webview").length > 1 ||
        all.some((x) => x.command && !a.entities.includes(x.command.entity_id)) ||
        all.some((x) => x.icon && x.icon.startsWith("custom:") && !R.icons.includes(x.icon.slice(7)))
      )
        return (reply({ code: "VALIDATION_ERROR" }, 400), true);
      page.page_id = "p" + (a.pages.length + 1);
      a.pages.push(page);
      return (reply({ page_id: page.page_id }, 201), true);
    }
    if (rest === "/ui/pages" && m === "PATCH") {
      a.pages = json().page_order.map((id) => a.pages.find((x) => x.page_id === id));
      return (reply({}), true);
    }
    const one = /^\/ui\/pages\/([^/]+)$/.exec(rest),
      btn = /^\/buttons\/([A-Z_]+)$/.exec(rest);
    if (one && m === "PATCH") {
      const page = a.pages.find((x) => x.page_id === one[1]),
        items = json().items;
      if (!page || items.some((x) => x.icon && x.icon.startsWith("custom:pctp") && !R.icons.includes(x.icon.slice(7))))
        return (reply({}, 400), true);
      page.items = items;
      return (reply({}), true);
    }
    const press = /^\/buttons\/([A-Z_]+)\/(short_press|long_press)$/.exec(rest);
    if (press && m === "DELETE") {
      delete (a.buttons[press[1]] || {})[press[2]];
      return (reply({}), true);
    }
    if (btn && m === "PATCH") {
      a.buttons[btn[1]] = { ...a.buttons[btn[1]], ...json() };
      return (reply({}), true);
    }
    return false;
  }
  helperNow = null;
  await new Promise((r) => core.listen(0, "127.0.0.1", r));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pctp-"));
  fs.writeFileSync(
    path.join(dir, "pc_trackpad.json"),
    JSON.stringify({
      api_key: "k",
      bt_entity: "uc_bt.main.profile1",
      core_host: "127.0.0.1",
      page_token: COOKIE,
      layout: "uk",
      agent_token: TOKEN,
      wifi_key: WIFI,
      ...cfg,
    }),
  );
  const root = path.join(__dirname, "..");
  const env = {
    ...process.env,
    UC_CONFIG_HOME: dir,
    UC_INTEGRATION_HTTP_PORT: "9099",
    UC_CORE_PORT: String(core.address().port),
    UC_DISABLE_MDNS_PUBLISH: "true",
    WOL_TO: "127.0.0.1",
    WOL_PORT: "10999",
  };
  let out = "",
    proc;
  const boot = async () => {
    proc = spawn(process.execPath, [path.join(root, "build/bin/driver.js")], { env });
    proc.stdout.on("data", (d) => {
      out += d;
    });
    proc.stderr.on("data", (d) => {
      out += d;
    });
    for (let i = 0; i < 50; i++) {
      await sleep(100);
      try {
        await get("/log");
        return;
      } catch (_) {}
    }
    throw new Error("integration did not start:\n" + out);
  };
  const halt = () =>
    new Promise((r) => {
      proc.once("exit", r);
      proc.kill("SIGTERM");
    });
  await boot();
  return {
    pc,
    dir,
    output: () => out,
    restart: async () => {
      await halt();
      await boot();
    },
    take: async (ms = 300) => {
      await sleep(ms);
      return pc.cmds.splice(0);
    },
    stop: async () => {
      await halt();
      core.closeAllConnections();
      core.close();
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}
function get(p, headers = { "X-Agent-Token": TOKEN }) {
  return new Promise((resolve, reject) => {
    const q = http.get({ host: "127.0.0.1", port: PORT, path: p, headers, agent: false }, (s) => {
      let d = "";
      s.on("data", (c) => {
        d += c;
      });
      s.on("end", () => resolve({ status: s.statusCode, body: d }));
      s.on("error", reject);
    });
    q.on("error", reject);
  });
}
let helperNow = null; // an encrypted helper that is there: then reports go through it
const asReport = { "/caret": "focus", "/pc": "about" };
function post(p, o) {
  if (helperNow && asReport[p]) {
    helperNow.report({ ...o, t: asReport[p] });
    return sleep(30);
  }
  return new Promise((resolve, reject) => {
    const q = http.request(
      { host: "127.0.0.1", port: PORT, path: p, method: "POST", headers: { "X-Agent-Token": TOKEN }, agent: false },
      (s) => {
        s.resume();
        s.on("end", resolve);
      },
    );
    q.on("error", reject);
    q.end(JSON.stringify(o));
  });
}
async function page(kind = "type") {
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws?p=${kind}`, { headers: { Cookie: "tpk=" + COOKIE } });
  // like the real page, it says that it is there when a button of the remote is offered to it (unless ws.deaf)
  ws.msgs = [];
  ws.on("message", (d) => {
    const m = JSON.parse(d);
    ws.msgs.push(m);
    if (m.t === "offer" && !ws.deaf) ws.send(JSON.stringify({ t: "take", id: m.id }));
  });
  await new Promise((r, j) => {
    ws.on("open", r);
    ws.on("error", j);
  });
  ws.say = (o) => ws.send(JSON.stringify(o));
  ws.last = (t) => ws.msgs.filter((m) => m.t === t).pop();
  await sleep(100);
  return ws;
}
// Plays a PC helper from before 1.24: asks over plain HTTP, keeps /button open.
// old = a helper from before 1.8.2, which only knows the left button.
function plainHelper(app, { old = false, pc = null } = {}) {
  // pc: what a helper from 1.23 on tells about the PC; jobs: what it was asked to do, answered with h.how
  const h = {
    jobs: [],
    did: "",
    last: "0",
    how: () => "opened",
    down: false,
    right: false,
    ring: 0,
    rings: [],
    changes: [],
    stopped: false,
  };
  (async () => {
    if (pc) await post("/pc", pc);
    while (!h.stopped) {
      try {
        const have = h.down ? (h.right ? 2 : 1) : 0;
        const r = JSON.parse(
            (
              await get(
                "/button?have=" + have + (old ? "" : "&v=2&ring=" + h.ring) + (pc ? "&do=" + h.last + (h.did ? "&did=" + h.did : "") : ""),
              )
            ).body,
          ),
          right = !old && !!r.right;
        h.did = "";
        if (r.job && r.job.n !== h.last) {
          h.last = r.job.n;
          h.jobs.push(r.job.app ? r.job.what + " " + r.job.app : r.job.what);
          h.did = h.how(r.job);
        }
        if (!old && r.ring !== h.ring) {
          h.ring = r.ring;
          h.rings.push(r.ring);
        }
        if (r.down !== h.down || right !== h.right) {
          h.down = r.down;
          h.right = right;
          h.changes.push({ down: r.down, ...(right ? { right } : {}), after: app.pc.cmds.length });
        }
      } catch (_) {
        await sleep(100);
      }
    }
  })();
  return h;
}
// Plays the PC helper, and notes every change of the mouse button with what the PC had received by then.
// pc: what it tells about the PC; jobs: what it was asked to do, answered with h.how. old, plain: one from before 1.24.
function helper(app, { old = false, plain = old, pc = null, flags = "nowifi" } = {}) {
  if (plain) return plainHelper(app, { old, pc });
  const h = { jobs: [], last: "0", how: () => "opened", down: false, right: false, ring: 0, rings: [], changes: [], states: 0 };
  let link = null,
    stopped = false;
  const does = (w) => {
    if (stopped) return;
    h.states++;
    let did = "";
    if (w.job && w.job.n !== h.last) {
      h.last = w.job.n;
      h.jobs.push(w.job.app ? w.job.what + " " + w.job.app : w.job.what);
      did = h.how(w.job);
    }
    if (w.ring !== h.ring) h.rings.push((h.ring = w.ring));
    const down = w.down > 0,
      right = w.down === 2;
    if (down !== h.down || right !== h.right) {
      Object.assign(h, { down, right });
      h.changes.push({ down, ...(right ? { right } : {}), after: app.pc.cmds.length });
    }
    h.look = w.look;
    h.report({ t: "have", down: w.down, ring: w.ring, look: w.look, do: h.last, did });
  };
  h.report = (m) => link && link.report(m);
  h.ready = wifiPc({ version: 5, flags, does }).then((l) => {
    link = h.link = l;
    if (stopped) return l.sock.destroy();
    helperNow = h;
    if (pc) h.report({ t: "about", ...pc });
  });
  Object.defineProperty(h, "stopped", {
    get: () => stopped,
    set: () => {
      stopped = true;
      if (helperNow === h) helperNow = null;
      if (link) link.sock.destroy();
    },
  });
  return h;
}
// Plays the remote's side of the setup: each call answers a screen and returns the next one.
async function setup() {
  const ws = new WebSocket("ws://127.0.0.1:9099"),
    seen = [];
  let id = 1,
    wake = () => {};
  ws.on("message", (d) => {
    const m = JSON.parse(d);
    if ((m.msg === "driver_setup_change" && m.msg_data.state !== "SETUP") || (m.msg_data && m.msg_data.require_user_action)) {
      seen.push(m.msg_data);
      wake();
    }
  });
  await new Promise((r, j) => {
    ws.on("open", r);
    ws.on("error", j);
  });
  const ask = async (msg, msg_data) => {
    ws.send(JSON.stringify({ kind: "req", id: id++, msg, msg_data }));
    if (!seen.length)
      await Promise.race([
        new Promise((r) => {
          wake = r;
        }),
        sleep(8000),
      ]);
    const m = seen.shift();
    if (!m) throw new Error("no answer to " + msg);
    const input = m.require_user_action && m.require_user_action.input;
    return input
      ? { title: input.title.en, fields: Object.fromEntries(input.settings.map((x) => [x.id, Object.values(x.field)[0]])) }
      : { state: m.state, error: m.error };
  };
  return {
    begin: (setup_data) => ask("setup_driver", { reconfigure: false, setup_data }),
    answer: (input_values) => ask("set_driver_user_data", { input_values }),
    close: () => ws.close(),
  };
}
// Plays the Wi-Fi part of the PC helper: notes what it is told to do; refuse = as if a program with more rights were in front.
const WIFI = "00112233445566778899aabbccddeeff";
// does: called with what a helper from 1.24 on should be doing.
async function wifiPc({ key = WIFI, version = 2, flags = "", does = null } = {}) {
  const net = require("net"),
    { lane, frames } = require("../src/wifi"),
    cn = require("crypto").randomBytes(16).toString("hex");
  const pc = {
      got: [],
      refuse: false,
      silent: false,
      closed: false,
      raw: [],
      take: async (ms = 200) => {
        await sleep(ms);
        return pc.got.splice(0);
      },
    },
    s = (pc.sock = net.connect(PORT, "127.0.0.1"));
  s.on("close", () => {
    pc.closed = true;
  });
  s.on("error", () => {});
  s.setNoDelay(true);
  s.write(`GET /pc HTTP/1.1\r\nHost: x\r\nConnection: Upgrade\r\nUpgrade: pc-trackpad\r\nX-Nonce: ${cn}\r\n\r\n`);
  let head = "",
    feed = null;
  s.on("data", (d) => {
    if (!feed) {
      head += d.toString("latin1");
      const e = head.indexOf("\r\n\r\n");
      if (e < 0) return;
      const sn = /X-Nonce: (\w+)/.exec(head)[1],
        k = Buffer.from(key, "hex"),
        mine = lane(k, cn, sn, "remote"),
        its = lane(k, cn, sn, "pc");
      pc.seal = (t) => mine.seal(t);
      pc.report = (m) => s.write(mine.seal("r " + JSON.stringify(m)));
      feed = frames((f) => {
        pc.raw.push(Buffer.from(f));
        const t = its.open(f);
        if (t === null) throw new Error("bad frame");
        if (pc.silent) return;
        if (t.startsWith("s ")) {
          s.write(mine.seal("1"));
          if (does) does(JSON.parse(t.slice(2)));
          return;
        }
        if (t === "ok") pc.ok = true;
        if (t !== "p" && !pc.refuse) pc.got.push(t);
        s.write(mine.seal(t !== "p" && pc.refuse ? "0" : "1"));
      });
      s.write(mine.seal("hello " + version + (flags ? " " + flags : "")));
      d = Buffer.from(head.slice(e + 4), "latin1");
      if (!d.length) return;
    }
    feed(d);
  });
  await sleep(250);
  return pc;
}
module.exports = { wifiPc, WIFI, setup, start, get, post, page, helper, sleep, until, COOKIE, PORT };
