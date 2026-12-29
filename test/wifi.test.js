"use strict";
const test = require("node:test"),
  assert = require("node:assert/strict");
const { start, page, get, sleep, wifiPc, helper, WIFI, PORT } = require("./helpers"),
  { line, lane, text } = require("../src/wifi");
const { LAYOUTS, textToCommands } = require("../src/keymap");
const run = (cfg, fn) => async () => {
  const app = await start({ cfg });
  try {
    await fn(app);
  } finally {
    await app.stop();
  }
};
const WI = { opt: { link: "wifi" } };

test("every key of every layout has a scan code", () => {
  for (const l of Object.keys(LAYOUTS))
    for (let c = 32; c < 0x2100; c++) for (const k of textToCommands(String.fromCharCode(c), l).cmds) assert.ok(line(k), l + " " + k);
  assert.equal(line("LCTRL+LSHIFT+KEY_T"), "k 1d 2a 14");
  assert.equal(line("MOUSE_X_-3+MOUSE_Y_4"), "m -3 4");
  assert.equal(line("MOUSE_Y_4"), "m 0 4");
  assert.equal(line("NOPE"), null);
  assert.equal(line(""), null);
  assert.equal(text("\u{1F600}"), "u d83d de00");
});
test("messages: only the right key, in order, unchanged, once", () => {
  const k = Buffer.from(WIFI, "hex"),
    a = lane(k, "1", "2", "pc"),
    b = () => lane(k, "1", "2", "pc"),
    one = a.seal("m 1 2").subarray(2),
    two = a.seal("k 1e").subarray(2);
  const r = b();
  assert.equal(r.open(one), "m 1 2");
  assert.equal(r.open(two), "k 1e");
  assert.equal(b().open(two), null);
  const again = b();
  again.open(one);
  assert.equal(again.open(one), null);
  for (let i = 0; i < one.length; i += 5) {
    const c = Buffer.from(one);
    c[i] ^= 1;
    assert.equal(b().open(c), null);
  }
  assert.equal(lane(Buffer.from("ff".repeat(16), "hex"), "1", "2", "pc").open(one), null);
  assert.equal(lane(k, "1", "3", "pc").open(one), null);
  assert.equal(lane(k, "1", "2", "remote").open(one), null);
  assert.ok(!one.toString("latin1").includes("m 1 2"));
});
test(
  "Wi-Fi carries movement, clicks, scrolling, keys and any character",
  run(WI, async (app) => {
    const pc = await wifiPc(),
      ws = await page();
    assert.equal(ws.last("link").on, true);
    ws.say({ t: "m", dx: 5, dy: -6 });
    assert.deepEqual(await pc.take(), ["m 5 -6"]);
    ws.say({ t: "a", n: "LCLICK" });
    ws.say({ t: "s", n: -2 });
    assert.deepEqual(await pc.take(), ["c 1", "w -2"]);
    ws.say({ t: "txt", s: "a \u00c9\u{1F600}" });
    assert.deepEqual(await pc.take(), ["u 61", "k 39", "u c9", "u d83d de00"]);
    ws.say({ t: "del", s: "\u00c9\u{1F600}" });
    assert.deepEqual(await pc.take(), ["k e", "k e"]);
    ws.say({ t: "combo", mod: "CTRL+SHIFT", k: "t" });
    ws.say({ t: "a", n: "COPY" });
    assert.deepEqual(await pc.take(), ["k 1d 2a 14", "k 1d 2e"]);
    for (const mod of ["CTRL+CTRL", "CTRL+NO", "", null, ["CTRL"].concat("__proto__")]) ws.say({ t: "combo", mod, k: "t" });
    assert.deepEqual(await pc.take(), []);
    assert.deepEqual(await app.take(50), [], "nothing over Bluetooth");
    assert.equal(ws.last("skipped"), undefined);
    ws.close();
    await sleep(150);
    const log = (await get("/log")).body;
    assert.match(log, /Wi-Fi: \d+ sent, [\d.]+ ms/);
    assert.ok(!log.includes(WIFI));
    pc.sock.destroy();
  }),
);
test(
  "Bluetooth stays the default, and takes over where Wi-Fi can't",
  run({}, async (app) => {
    const pc = await wifiPc(),
      ws = await page();
    assert.equal(ws.last("link").on, false);
    ws.say({ t: "m", dx: 5, dy: 0 });
    ws.say({ t: "txt", s: "a\u00c9" });
    assert.deepEqual(await app.take(), ["MOUSE_X_5", "KEY_A"]);
    assert.equal(ws.last("skipped").n, 1);
    ws.say({ t: "set", k: "link", v: "wifi" });
    await sleep(100);
    assert.equal(ws.last("link").on, true);
    pc.refuse = true;
    ws.say({ t: "a", n: "ESC" });
    ws.say({ t: "txt", s: "b" });
    ws.say({ t: "combo", mod: "CTRL+SHIFT", k: "t" });
    assert.deepEqual(await app.take(), ["KEY_ESC", "KEY_B", "LCTRL+LSHIFT+KEY_T"]);
    pc.refuse = false;
    app.pc.connected = false;
    ws.say({ t: "m", dx: 1, dy: 1 });
    assert.deepEqual(await pc.take(), ["m 1 1"]);
    await sleep(5500);
    assert.equal(ws.last("status").s, "ready");
    pc.refuse = true;
    ws.say({ t: "a", n: "ESC" });
    await sleep(150);
    assert.ok(ws.last("blocked"), "says that it went nowhere");
    assert.deepEqual(await app.take(50), []);
    assert.equal(ws.last("status").s, "ready");
    pc.refuse = false;
    app.pc.connected = true;
    await sleep(5500);
    pc.silent = true;
    ws.say({ t: "a", n: "TAB" });
    await sleep(900);
    assert.equal(ws.last("link").on, false);
    assert.deepEqual(await app.take(50), [], "not sent twice");
    ws.say({ t: "a", n: "ENTER" });
    assert.deepEqual(await app.take(), ["KEY_RETURN"]);
    const next = await wifiPc();
    assert.equal(ws.last("link").on, true);
    ws.say({ t: "a", n: "ENTER" });
    assert.deepEqual(await next.take(), ["k 1c"]);
    next.sock.destroy();
    ws.close();
  }),
);
test(
  "only a helper with the key gets in; a changed message ends the connection",
  run(WI, async (app) => {
    const bad = await wifiPc({ key: "ff".repeat(16) });
    assert.equal(bad.closed, true);
    const ws = await page();
    assert.equal(ws.last("link").on, false);
    const again = await wifiPc({ key: "ff".repeat(16) });
    assert.equal(again.closed, true);
    assert.equal((await get("/log")).body.match(/another key was refused/g).length, 1, "said once");
    const pc = await wifiPc();
    assert.equal(ws.last("link").on, true);
    pc.sock.write(Buffer.concat([Buffer.from([0, 48]), Buffer.alloc(48)]));
    await sleep(150);
    assert.equal(pc.closed, true);
    assert.equal(ws.last("link").on, false);
    const two = [await wifiPc(), await wifiPc()];
    assert.equal(two[0].closed, true);
    assert.equal(two[1].closed, false);
    ws.say({ t: "a", n: "ESC" });
    assert.deepEqual(await two[1].take(), ["k 1"]);
    // connections that never prove anything don't stay
    const net = require("net"),
      open = Array.from({ length: 6 }, () => {
        const s = net.connect(PORT, "127.0.0.1");
        s.gone = false;
        s.on("error", () => {});
        s.on("close", () => {
          s.gone = true;
        });
        s.resume();
        s.write("GET /pc HTTP/1.1\r\nHost: x\r\nConnection: Upgrade\r\nUpgrade: x\r\nX-Nonce: " + "a".repeat(32) + "\r\n\r\n");
        return s;
      });
    await sleep(300);
    assert.ok(open.some((s) => s.gone));
    await sleep(3200);
    assert.ok(open.every((s) => s.gone));
    two[1].sock.destroy();
    ws.close();
  }),
);
test(
  "the key is in the setup's code, not in the token sensor or the log",
  run({ wifi_key: "" }, async (app) => {
    const saved = JSON.parse(require("fs").readFileSync(app.dir + "/pc_trackpad.json", "utf8"));
    assert.match(saved.wifi_key, /^[0-9a-f]{32}$/);
    assert.ok(!app.output().includes(saved.wifi_key));
    assert.ok(!(await get("/log")).body.includes(saved.wifi_key));
  }),
);
test("a pause of the integration itself is not taken for a lost PC", async () => {
  const { link } = require("../src/wifi"),
    http = require("http"),
    logs = [],
    l = link({ key: () => WIFI, log: (s) => logs.push(s), changed() {} }),
    s = http.createServer();
  s.on("upgrade", (q, sock) => l.upgrade(q, sock));
  await new Promise((r) => s.listen(PORT, "127.0.0.1", r));
  // the other end in a process of its own, so that it answers while this one is busy
  const { spawn } = require("child_process"),
    pc = spawn(process.execPath, ["-e", "require('./test/helpers').wifiPc()"], { cwd: require("path").join(__dirname, "..") });
  for (let i = 0; i < 50 && !l.on(); i++) await sleep(100);
  assert.ok(l.on());
  const r = l.send("m 1 1");
  await new Promise((f) => setImmediate(f));
  const t = Date.now();
  while (Date.now() - t < 650);
  assert.equal(await r, "ok");
  assert.deepEqual(logs, ["PC helper: connected (2)"]);
  pc.kill();
  await sleep(200);
  assert.equal(l.on(), false);
  s.closeAllConnections();
  s.close();
});
test(
  "after a click the helper is asked where it went, only if the sideways keyboard may open",
  run({ opt: { kb: "sideways", kbpop: "on" } }, async (app) => {
    const ws = await page(),
      ask = async (n) => JSON.parse((await get("/button?have=0&v=2&ring=0&look=" + n)).body);
    const t0 = Date.now(),
      wait = ask(0);
    await sleep(100);
    ws.say({ t: "a", n: "LCLICK" });
    const r = await wait;
    assert.equal(r.look, 1);
    assert.ok(Date.now() - t0 < 1500);
    assert.equal((await ask(0)).look, 1, "asked again if the answer got lost");
    ws.say({ t: "set", k: "kbpop", v: "off" });
    await sleep(50);
    ws.say({ t: "a", n: "LCLICK" });
    await sleep(600);
    const late = await Promise.race([ask(1), sleep(500)]);
    assert.equal(late, undefined, "nothing to tell");
    ws.close();
  }),
);
test(
  "fine scrolling and clicks with keys held: over Wi-Fi with a new helper",
  run(WI, async (app) => {
    assert.equal(line("LCTRL+LSHIFT+MOUSE_BTN_1"), "c 1 1d 2a");
    const pc = await wifiPc(),
      ws = await page();
    assert.equal(ws.last("link").fine, true);
    ws.say({ t: "s", f: 35 });
    assert.deepEqual(await pc.take(), ["f 35"]);
    ws.say({ t: "s", f: -3000 });
    const sum = (await pc.take()).reduce((n, x) => n + +x.slice(2), 0);
    assert.ok(sum < 0);
    ws.say({ t: "a", n: "LCLICK", mod: "CTRL" });
    ws.say({ t: "a", n: "RCLICK", mod: "SHIFT+ALT" });
    assert.deepEqual(await pc.take(), ["c 1 1d", "c 2 2a 38"]);
    ws.say({ t: "a", n: "LCLICK", mod: "EVIL" });
    ws.say({ t: "s", f: "x" });
    await pc.take();
    // refused by Windows: whole notches over Bluetooth, and no click at all
    pc.refuse = true;
    await app.take(50);
    for (let i = 0; i < 5; i++) {
      ws.say({ t: "s", f: 50 });
      await sleep(30);
    }
    assert.deepEqual(await app.take(), ["MOUSE_WHEEL_1", "MOUSE_WHEEL_1"]);
    ws.say({ t: "a", n: "LCLICK", mod: "CTRL" });
    assert.deepEqual(await app.take(), []);
    assert.ok(ws.last("blocked"));
    pc.sock.destroy();
    await sleep(150);
    // an older helper would do something else with these: not asked
    const old = await wifiPc({ version: 1 });
    assert.deepEqual([ws.last("link").on, ws.last("link").fine], [true, false]);
    ws.say({ t: "a", n: "LCLICK", mod: "CTRL" });
    assert.deepEqual(await old.take(), []);
    assert.equal(ws.last("blocked").why, "click");
    old.sock.destroy();
    ws.close();
  }),
);

// From 1.24 on everything between the helper and the integration is encrypted.
test(
  "a new helper: nothing goes over the network in the clear, and an old one isn't believed any more",
  run({}, async (app) => {
    const ask = async (h) => (await get("/button?have=0&v=2&do=1", h)).status;
    assert.equal(await Promise.race([ask(), sleep(300).then(() => "waits")]), "waits", "an old helper is still answered");
    const h = helper(app, { pc: { apps: ["Spotify"], macs: ["0a1b2c3d4e5f"], sleep: true } }),
      ws = await page();
    await h.ready;
    await sleep(100);
    assert.equal(ws.last("drag").on, true);
    assert.equal(ws.last("link").on, false, "without Wi-Fi control the pointer stays with Bluetooth");
    h.report({ t: "focus", editable: true, ctype: "Edit", name: "SecretField", proc: "chrome" });
    ws.say({ t: "app", n: "Spotify" });
    await sleep(200);
    assert.equal(ws.last("caret").name, "SecretField");
    assert.deepEqual(h.jobs, ["app Spotify"]);
    const raw = Buffer.concat(h.link.raw).toString("latin1");
    for (const w of ["Spotify", "job", "ring", "helper-token"]) assert.ok(!raw.includes(w), w);
    assert.equal(await ask(), 403);
    assert.match((await get("/log")).body, /an old one was refused/);
    h.stopped = true;
    await sleep(200);
    assert.equal(await ask(), 403, "also while the new one is away");
    await app.restart();
    assert.equal(await ask(), 403, "and after a restart");
    const next = await page();
    assert.equal(next.last("drag").on, false);
    next.close();
  }),
);
test(
  "what the user didn't allow when installing the helper isn't offered",
  run(WI, async (app) => {
    const h = helper(app, { flags: "nowifi nodrag" }),
      ws = await page();
    await h.ready;
    await sleep(100);
    assert.deepEqual([ws.last("drag").on, ws.last("link").on, ws.last("pc").up], [false, false, false]);
    ws.say({ t: "drag", on: true });
    ws.say({ t: "hold", s: 1 });
    ws.say({ t: "a", n: "ESC" });
    assert.deepEqual(await app.take(), ["KEY_ESC"]);
    assert.deepEqual(h.changes, []);
    h.stopped = true;
    ws.close();
  }),
);
test(
  "a held button is confirmed every now and then, and let go when the helper comes back after a drop",
  run({}, async (app) => {
    const h = helper(app),
      ws = await page();
    await h.ready;
    ws.say({ t: "drag", on: true });
    const beat = setInterval(() => ws.say({ t: "ping" }), 1000);
    await sleep(300);
    assert.equal(h.down, true);
    const n = h.states;
    await sleep(3500);
    assert.ok(h.states >= n + 2, "the helper lets go after 4 s of silence");
    ws.say({ t: "drag", on: false });
    await sleep(200);
    assert.equal(h.down, false);
    clearInterval(beat);
    h.stopped = true;
    ws.close();
  }),
);
test(
  "the installer's question about the code doesn't disturb a helper that is there",
  run({}, async (app) => {
    const h = helper(app);
    await h.ready;
    const good = await wifiPc({ version: "check" });
    assert.equal(good.ok, true);
    assert.equal(good.closed, true);
    assert.equal((await wifiPc({ version: "check", key: "ff".repeat(16) })).ok, undefined);
    assert.equal(h.link.closed, false);
    h.stopped = true;
  }),
);
test(
  "reports that make no sense change nothing",
  run({}, async (app) => {
    const h = helper(app),
      ws = await page();
    await h.ready;
    for (const m of [{}, { t: "constructor" }, { t: "have", down: 9, ring: "x", did: {} }, { t: "about", apps: 5 }, []]) h.report(m);
    h.link.sock.write(h.link.seal("r nonsense"));
    h.link.sock.write(h.link.seal("r null"));
    await sleep(200);
    assert.equal(h.link.closed, false);
    assert.equal(ws.last("drag").on, true);
    assert.ok(!(await get("/log")).body.includes("error:"));
    h.stopped = true;
    ws.close();
  }),
);
test(
  "a PC that reports all the time still hears from the remote: without that the helper hangs up after 14 s",
  run(WI, async () => {
    const pc = await wifiPc({ version: 5 });
    await sleep(300);
    const before = pc.raw.length;
    for (let i = 0; i < 12; i++) {
      pc.report({ t: "focus", editable: false, ctype: "Window", name: "Window " + i, proc: "explorer" });
      await sleep(1000);
    }
    assert.ok(pc.raw.length - before >= 2, "heard " + (pc.raw.length - before) + " times in 12 s");
    assert.equal(pc.closed, false);
    pc.sock.destroy();
  }),
);
