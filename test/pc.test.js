"use strict";
// Apps, sleep and wake: from the page and the remote's own buttons to the PC helper.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const dgram = require("dgram"),
  WebSocket = require("ws");
const { start, page, helper, get, post, sleep } = require("./helpers");
const { packet, commandFor } = require("../src/pc");
const PC = { apps: ["Spotify", "Caf\u00e9 Player 2", "Steam"], macs: ["0a1b2c3d4e5f"], sleep: true };

async function withPc(fn, pc = PC, plain = false) {
  const app = await start(),
    h = helper(app, { pc, plain });
  try {
    await sleep(300);
    await fn(app, h);
  } finally {
    h.stopped = true;
    await app.stop();
  }
}
test("the packet that wakes a PC, and the names of the commands", () => {
  const p = packet("0a1b2c3d4e5f");
  assert.equal(p.length, 102);
  assert.equal(p.toString("hex"), "ff".repeat(6) + "0a1b2c3d4e5f".repeat(16));
  assert.equal(commandFor("Caf\u00e9 Player 2"), "OPEN_CAFE_PLAYER_2");
  assert.equal(commandFor("Visual Studio Code Insiders"), "OPEN_VISUAL_STUDIO_C");
  for (const n of ["Visual Studio Code Insiders", "a & b", "7-Zip"]) assert.match(commandFor(n), /^[A-Z0-9_]{6,20}$/);
});
test("an app is opened once, only from the helper's list, and never late", () =>
  withPc(async (app, h) => {
    const p = await page("panel");
    assert.deepEqual(p.last("pc"), { t: "pc", up: true, apps: PC.apps, sleep: true, wake: true });
    p.say({ t: "app", n: "Spotify" });
    p.say({ t: "app", n: "C:\\Windows\\System32\\cmd.exe" });
    p.say({ t: "app", n: ["Steam"] });
    await sleep(300);
    assert.deepEqual(h.jobs, ["app Spotify"]);
    h.how = () => "gone";
    p.say({ t: "app", n: "Steam" });
    await sleep(300);
    assert.match(p.last("pcfail").why, /isn't there any more/);
    // the helper goes away with a job waiting: it must not find it minutes later
    h.stopped = true;
    p.say({ t: "app", n: "Spotify" });
    await sleep(5400);
    const later = helper(app);
    await sleep(400);
    assert.deepEqual(later.jobs, []);
    later.stopped = true;
    assert.ok(!(await app.output()).includes("Spotify"), "app names stay out of the log");
    p.close();
  }));
test("sleep, and waking up again", () =>
  withPc(async (app, h) => {
    const got = [],
      lan = dgram.createSocket("udp4");
    await new Promise((r) => lan.bind(10999, "127.0.0.1", r));
    lan.on("message", (m) => got.push(m.toString("hex")));
    const p = await page("panel");
    h.how = (j) => (j.what === "sleep" ? "asleep" : "opened");
    p.say({ t: "sleep" });
    await sleep(300);
    assert.deepEqual(h.jobs, ["sleep"]);
    assert.equal(p.last("pc").up, false, "asleep at once");
    p.say({ t: "wake" });
    await sleep(2000);
    assert.equal(got.length, 3, "sent a few times: nobody confirms it");
    assert.equal(got[0], packet(PC.macs[0]).toString("hex"));
    // a real PC is gone from the network while it sleeps
    h.stopped = true;
    await sleep(300);
    const awake = helper(app, { pc: PC });
    await sleep(500);
    assert.equal(p.last("pc").up, true);
    assert.match((await get("/log")).body, /wake: the PC is there after \d+ s/);
    assert.ok(!(await get("/log")).body.includes(PC.macs[0]), "the address stays out of the log");
    awake.stopped = true;
    lan.close();
    p.close();
  }));
test("sleep, and waking up again, with a helper from before 1.24", () =>
  withPc(
    async (app, h) => {
      const got = [],
        lan = dgram.createSocket("udp4");
      await new Promise((r) => lan.bind(10999, "127.0.0.1", r));
      lan.on("message", (m) => got.push(m.toString("hex")));
      const p = await page("panel");
      h.how = (j) => (j.what === "sleep" ? "asleep" : "opened");
      p.say({ t: "sleep" });
      await sleep(300);
      assert.deepEqual(h.jobs, ["sleep"]);
      assert.equal(p.last("pc").up, false, "asleep at once, though its last question is still open");
      p.say({ t: "wake" });
      await sleep(2000);
      assert.equal(got.length, 3, "sent a few times: nobody confirms it");
      assert.equal(got[0], packet(PC.macs[0]).toString("hex"));
      // as after a real sleep, the helper asks again once its last question has run out (8 s)
      for (let i = 0; i < 40 && !p.last("pc").up; i++) await sleep(250);
      assert.equal(p.last("pc").up, true);
      assert.match((await get("/log")).body, /wake: the PC is there after \d+ s/);
      h.did = "asleep"; // said again after waking up: that is old news
      await get("/button?have=0&v=2&do=" + h.last + "&did=asleep&ring=1");
      await sleep(100);
      assert.equal(p.last("pc").up, true);
      assert.ok(!(await get("/log")).body.includes(PC.macs[0]), "the address stays out of the log");
      lan.close();
      p.close();
    },
    PC,
    true,
  ));
test("a PC that doesn't wake up: sent for a while, then it says so; and no such thing for one that is awake", async () => {
  process.env.WOL_FOR = "2400";
  try {
    await withPc(async (app, h) => {
      const got = [],
        lan = dgram.createSocket("udp4");
      await new Promise((r) => lan.bind(10999, "127.0.0.1", r));
      lan.on("message", () => got.push(1));
      const p = await page("panel");
      p.say({ t: "wake" });
      await sleep(3200);
      assert.equal(got.length, 3);
      assert.equal(p.last("pcfail"), undefined);
      h.how = () => "asleep";
      p.say({ t: "sleep" });
      await sleep(300);
      h.stopped = true;
      p.say({ t: "wake" });
      await sleep(1500);
      assert.equal(p.last("pcfail"), undefined);
      await sleep(2000);
      assert.equal(p.last("pcfail").why, "The PC didn't wake up");
      assert.ok(got.length > 8, "sent again and again: " + got.length);
      const n = got.length;
      await sleep(900);
      assert.equal(got.length, n, "and then no more");
      lan.close();
      p.close();
    });
  } finally {
    delete process.env.WOL_FOR;
  }
});
test("sleep and wake without a helper that allows them", () =>
  withPc(
    async (app, h) => {
      const p = await page("panel");
      assert.deepEqual(p.last("pc"), { t: "pc", up: true, apps: ["Good"], sleep: false, wake: false });
      p.say({ t: "sleep" });
      p.say({ t: "wake" });
      await sleep(200);
      assert.deepEqual(h.jobs, []);
      assert.equal(p.msgs.filter((m) => m.t === "pcfail").length, 2);
      p.close();
    },
    { apps: ["Good", "", 7, null, "x".repeat(99)], macs: ["000000000000", "nonsense"], sleep: "yes" },
  ));
test("only the helper may say what is on the PC, and it is remembered", async () => {
  const app = await start();
  try {
    assert.equal((await get("/button", {})).status, 403);
    await post("/pc", PC);
    await app.restart();
    const p = await page("panel");
    assert.deepEqual(
      p.last("pc"),
      { t: "pc", up: false, apps: PC.apps, sleep: true, wake: true },
      "a sleeping PC can be woken after a restart",
    );
    p.close();
  } finally {
    await app.stop();
  }
});
test("PC Buttons: OPEN_ commands for the apps, SLEEP, WAKE and APPS", () =>
  withPc(async (app, h) => {
    const ws = new WebSocket("ws://127.0.0.1:9099"),
      seen = [];
    await new Promise((r) => ws.on("open", r));
    ws.on("message", (d) => seen.push(JSON.parse(d)));
    let id = 1;
    const ask = async (msg, msg_data) => {
      const n = id++;
      ws.send(JSON.stringify({ kind: "req", id: n, msg, msg_data }));
      for (let i = 0; i < 40; i++) {
        const m = seen.find((x) => x.req_id === n);
        if (m) return m;
        await sleep(50);
      }
      throw new Error("no answer to " + msg);
    };
    const cmd = async (command) =>
      (await ask("entity_command", { entity_type: "remote", entity_id: "pc_buttons", cmd_id: "send_cmd", params: { command } })).code;
    await ask("subscribe_events", { entity_ids: ["pc_buttons"] });
    assert.equal(await cmd("OPEN_CAFE_PLAYER_2"), 200);
    await sleep(200);
    assert.equal(await cmd("SLEEP"), 200);
    await sleep(200);
    assert.deepEqual(h.jobs, ["app Caf\u00e9 Player 2", "sleep"]);
    assert.equal(await cmd("OPEN_NOTHING"), 400);
    assert.equal(await cmd("WAKE"), 200);
    await app.take();
    assert.equal(await cmd("APPS"), 200);
    assert.deepEqual(await app.take(900), ["webview.open"], "no page open: the full screen with the apps");
    const p = await page("type");
    assert.equal(p.last("want").v, "apps");
    p.close();
    ws.close();
  }));
