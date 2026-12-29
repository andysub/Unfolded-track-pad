"use strict";
const test = require("node:test"),
  assert = require("node:assert/strict");
const { start, get, page, helper, sleep, until } = require("./helpers");

async function withApp(opts, fn) {
  const app = await start(opts);
  try {
    await fn(app);
  } finally {
    await app.stop();
  }
}

test("movement goes out on both axes in one request", () =>
  withApp({}, async (app) => {
    const ws = await page();
    ws.say({ t: "m", dx: 10, dy: -7 });
    assert.deepEqual(await app.take(), ["MOUSE_X_10+MOUSE_Y_-7"]);
    ws.say({ t: "m", dx: 300, dy: 0 });
    assert.deepEqual(await app.take(), ["MOUSE_X_127", "MOUSE_X_127", "MOUSE_X_46"]);
    ws.close();
  }));
test("firmware that refuses combined movement gets X and Y separately", () =>
  withApp({ refuseCombined: true }, async (app) => {
    const ws = await page();
    ws.say({ t: "m", dx: 5, dy: 6 });
    assert.deepEqual(await app.take(), ["MOUSE_X_5", "MOUSE_Y_6"]);
    assert.equal(ws.last("status").s, "ready");
    ws.close();
  }));
test("keys are never dropped, repeating gestures are capped", () =>
  withApp({}, async (app) => {
    const ws = await page();
    ws.say({ t: "txt", s: "a".repeat(40) });
    ws.say({ t: "a", n: "ENTER" });
    const c = await app.take(1000);
    assert.equal(c.length, 41);
    assert.equal(c[40], "KEY_RETURN");
    for (let i = 0; i < 100; i++) ws.say({ t: "a", n: "DOWN" });
    assert.ok((await app.take(1000)).length < 30);
    ws.close();
  }));
test("only known actions are forwarded", () =>
  withApp({}, async (app) => {
    const ws = await page();
    for (const n of ["KEY_POWER", "constructor", "nope"]) ws.say({ t: "a", n });
    ws.say({ t: "a", n: "BACKNAV" });
    assert.deepEqual(await app.take(), ["LALT+KEY_LEFT_ARROW"]);
    ws.close();
  }));
test("speed is checked, shared and kept", () =>
  withApp({}, async (app) => {
    const a = await page(),
      b = await page("panel");
    a.say({ t: "speed", v: 5 });
    await sleep(100);
    assert.equal(b.last("speed").v, 5);
    for (const v of [0, 6, 2.5, "3"]) a.say({ t: "speed", v });
    await sleep(100);
    assert.equal(b.last("speed").v, 5);
    a.close();
    b.close();
    await app.restart();
    const c = await page();
    assert.equal(c.last("speed").v, 5);
    c.close();
  }));
for (const plain of [false, true])
  test("drag: held before the movement, released after it" + (plain ? ", with a helper from before 1.24" : ""), () =>
    withApp({ delay: 20 }, async (app) => {
      const h = helper(app, { plain });
      await sleep(200);
      const ws = await page();
      assert.equal(ws.last("drag").on, true);
      ws.say({ t: "drag", on: true });
      ws.say({ t: "m", dx: 300, dy: 300 });
      ws.say({ t: "drag", on: false });
      const c = await app.take(1000);
      assert.deepEqual(c, ["MOUSE_X_127+MOUSE_Y_127", "MOUSE_X_127+MOUSE_Y_127", "MOUSE_X_46+MOUSE_Y_46"]);
      assert.deepEqual(h.changes, [
        { down: true, after: 0 },
        { down: false, after: 3 },
      ]);
      h.stopped = true;
      ws.close();
    }),
  );
test("drag: the button is released when the page closes or goes quiet", () =>
  withApp({}, async (app) => {
    const h = helper(app);
    await sleep(200);
    let ws = await page();
    ws.say({ t: "drag", on: true });
    await sleep(300);
    assert.equal(h.down, true);
    ws.terminate();
    await sleep(300);
    assert.equal(h.down, false);
    ws = await page();
    ws.say({ t: "drag", on: true });
    await sleep(300);
    assert.equal(h.down, true);
    await sleep(6500);
    assert.equal(h.down, false);
    h.stopped = true;
    ws.close();
  }));
test("drag: the right button, only with a helper that knows it", () =>
  withApp({}, async (app) => {
    let h = helper(app);
    await sleep(200);
    let ws = await page();
    assert.equal(ws.last("drag").right, true);
    ws.say({ t: "drag", on: true, right: true });
    await sleep(200);
    assert.deepEqual([h.down, h.right], [true, true]);
    ws.say({ t: "drag", on: false });
    await sleep(200);
    assert.equal(h.down, false);
    h.stopped = true;
    ws.close();
    await sleep(200);
  }));
test("drag: an older helper still drags left, and is never asked for right", () =>
  withApp({}, async (app) => {
    const h = helper(app, { old: true });
    await sleep(200);
    const ws = await page();
    assert.deepEqual([ws.last("drag").on, ws.last("drag").right], [true, false]);
    ws.say({ t: "drag", on: true, right: true });
    await sleep(200);
    assert.equal(h.down, false);
    ws.say({ t: "drag", on: true });
    await sleep(200);
    assert.equal(h.down, true);
    h.stopped = true;
    ws.close();
  }));
test("a click lands after the movement before it", () =>
  withApp({ delay: 20 }, async (app) => {
    const ws = await page();
    ws.say({ t: "m", dx: 300, dy: 0 });
    ws.say({ t: "a", n: "RCLICK" });
    assert.deepEqual(await app.take(500), ["MOUSE_X_127", "MOUSE_X_127", "MOUSE_X_46", "MOUSE_BTN_2"]);
    ws.close();
  }));
test("battery in the log; a refusal is noted once", async () => {
  await withApp({}, async () => {
    const ws = await page();
    await sleep(200);
    assert.match((await get("/log")).body, /health: battery 80% discharging/);
    ws.close();
  });
  await withApp({ battery: 0 }, async () => {
    const ws = await page();
    await sleep(200);
    assert.match((await get("/log")).body, /battery level not available \(403\)/);
    ws.close();
  });
});
test("the battery is only logged again while the trackpad is used", async () => {
  process.env.HEALTH_MS = "500";
  try {
    await withApp({}, async () => {
      const lines = async () => ((await get("/log")).body.match(/health:/g) || []).length;
      const ws = await page();
      await sleep(1800);
      assert.equal(await lines(), 1, "a page that just sits there adds nothing");
      ws.say({ t: "m", dx: 5, dy: 0 });
      await sleep(900);
      assert.equal(await lines(), 2);
      await sleep(1200);
      assert.equal(await lines(), 2);
      ws.close();
    });
  } finally {
    delete process.env.HEALTH_MS;
  }
});
test("the ring goes away with the page", () =>
  withApp({}, async (app) => {
    const h = helper(app);
    await sleep(200);
    const ws = await page();
    ws.say({ t: "hold", s: 2 });
    await sleep(150);
    assert.equal(h.ring, 2);
    ws.close();
    await sleep(200);
    assert.equal(h.ring, 0);
    assert.equal(h.down, false);
    h.stopped = true;
  }));
test("drag: nothing is held without the helper", () =>
  withApp({}, async (app) => {
    const ws = await page();
    assert.equal(ws.last("drag").on, false);
    ws.say({ t: "drag", on: true });
    ws.say({ t: "m", dx: 3, dy: 3 });
    assert.deepEqual(await app.take(), ["MOUSE_X_3+MOUSE_Y_3"]);
    ws.close();
  }));
test("pages, log and button need their own secret", () =>
  withApp({}, async () => {
    for (const p of ["/log", "/button", "/", "/type"]) assert.equal((await get(p, {})).status, 403, p);
    assert.equal((await get("/log")).status, 200);
    assert.equal((await get("/type")).status, 403);
  }));
test("the log survives a restart without the PC's app and field names", () =>
  withApp({}, async (app) => {
    const ws = await page();
    await new Promise((r) => {
      const q = require("http").request(
        { host: "127.0.0.1", port: 10778, path: "/caret", method: "POST", headers: { "X-Agent-Token": "helper-token" } },
        (s) => {
          s.resume();
          s.on("end", r);
        },
      );
      q.end(JSON.stringify({ editable: true, name: "SecretField" }));
    });
    assert.match((await get("/log")).body, /SecretField/);
    ws.close();
    await sleep(100);
    await app.restart();
    const l = (await get("/log")).body;
    assert.match(l, /page open: type/);
    assert.doesNotMatch(l, /SecretField/);
  }));
test("settings are checked, shared and kept", () =>
  withApp({}, async (app) => {
    const a = await page(),
      b = await page("panel"),
      v = () => b.last("options").v;
    assert.equal(v().strip, "right");
    a.say({ t: "set", k: "strip", v: "left" });
    await until(() => v().strip === "left");
    assert.equal(v().strip, "left");
    for (const [k, x] of [
      ["strip", "up"],
      ["constructor", "x"],
      ["quick", { at: 99, id: "ESC" }],
      ["quick", { at: 0, id: "toString" }],
      ["quick", null],
      ["scrollspeed", "3"],
      [null, 1],
    ])
      a.say({ t: "set", k, v: x });
    a.say({ t: "set", k: "quick", v: { at: 0, id: "UNDO" } });
    a.say({ t: "set", k: "quick", v: { at: 1, id: "ALTTAB" } });
    await until(() => v().quick[1] === "ALTTAB");
    assert.deepEqual(v().quick, ["UNDO", "ALTTAB", "PASTE", "DESKTOP", "NEXTTAB", "REFRESH"], "a key that is already there swaps places");
    a.close();
    b.close();
    await app.restart();
    const c = await page();
    assert.deepEqual([c.last("options").v.strip, c.last("options").v.quick[0]], ["left", "UNDO"]);
    c.say({ t: "defaults" });
    await until(() => c.last("options").v.strip === "right");
    assert.deepEqual([c.last("options").v.strip, c.last("options").v.quick[0]], ["right", "TAB"]);
    assert.equal(c.last("layout").v, "uk");
    c.close();
  }));
test("shortcuts for a Mac, and by letter on other layouts", () =>
  withApp({ cfg: { layout: "de" } }, async (app) => {
    const ws = await page();
    for (const n of ["UNDO", "COPY", "ZOOMIN"]) ws.say({ t: "a", n });
    assert.deepEqual(await app.take(), ["LCTRL+KEY_Y", "LCTRL+KEY_C", "LCTRL+KEY_RIGHT_BRACE"]);
    ws.say({ t: "set", k: "system", v: "mac" });
    for (const n of ["UNDO", "COPY", "BACKNAV", "START", "ESC"]) ws.say({ t: "a", n });
    assert.deepEqual(await app.take(), ["LGUI+KEY_Y", "LGUI+KEY_C", "LGUI+KEY_LEFT_ARROW", "LGUI+KEY_SPACE", "KEY_ESC"]);
    ws.close();
  }));
test("PC Buttons: commands for the remote's own buttons and pages", async () => {
  const app = await start(),
    WebSocket = require("ws");
  const ws = new WebSocket("ws://127.0.0.1:9099"),
    codes = [];
  let id = 1;
  try {
    await new Promise((r) => ws.on("open", r));
    ws.on("message", (d) => {
      const m = JSON.parse(d);
      if (m.kind === "resp" && m.req_id > 1) codes.push(m.code);
    });
    ws.send(JSON.stringify({ kind: "req", id: id++, msg: "subscribe_events", msg_data: { entity_ids: ["pc_buttons"] } }));
    await sleep(100);
    const cmd = async (command) => {
      ws.send(
        JSON.stringify({
          kind: "req",
          id: id++,
          msg: "entity_command",
          msg_data: { entity_type: "remote", entity_id: "pc_buttons", cmd_id: "send_cmd", params: { command } },
        }),
      );
      return app.take(200);
    };
    assert.deepEqual(await cmd("CLOSE_APP"), ["LALT+KEY_F4"]);
    assert.deepEqual(await cmd("LEFT_CLICK"), ["MOUSE_BTN_1"]);
    assert.deepEqual(await cmd("SCROLL_DOWN"), ["MOUSE_WHEEL_-3"]);
    assert.deepEqual(await cmd("KEYBOARD"), ["webview.open"], "no page open: the full screen");
    assert.deepEqual(await cmd("constructor"), []);
    assert.deepEqual(codes, [200, 200, 200, 200, 400]);
    const p = await page("panel");
    p.say({ t: "ping" });
    await sleep(50);
    assert.deepEqual(await cmd("KEYBOARD"), [], "the open page does it");
    assert.equal(p.last("btn").n, "KEYBOARD");
    await cmd("RIGHT_CLICK");
    assert.equal(p.last("btn").n, "RCLICK");
    p.close();
  } finally {
    ws.close();
    await app.stop();
  }
});
test("a malformed message doesn't stop the integration", () =>
  withApp({}, async (app) => {
    const ws = await page("panel");
    for (const m of ["null", "5", "[1]", '"x"', '{"t":"take","id":{}}', '{"t":"open_kb","for":{}}']) ws.send(m);
    await new Promise((r) => {
      const q = require("http").request(
        { host: "127.0.0.1", port: 10778, path: "/caret", method: "POST", headers: { "X-Agent-Token": "helper-token" }, agent: false },
        (s) => {
          s.resume();
          s.on("end", r);
        },
      );
      q.end("null");
    });
    const uc = new (require("ws"))("ws://127.0.0.1:9099");
    await new Promise((r) => uc.on("open", r));
    uc.send(JSON.stringify({ kind: "req", id: 1, msg: "subscribe_events", msg_data: { entity_ids: ["pc_buttons"] } }));
    await sleep(100);
    for (const more of [
      { cmd_id: "send_cmd" },
      { cmd_id: "send_cmd", params: null },
      { cmd_id: "stop_send", params: { command: "LEFT_CLICK" } },
    ])
      uc.send(
        JSON.stringify({
          kind: "req",
          id: 2,
          msg: "entity_command",
          msg_data: { entity_type: "remote", entity_id: "pc_buttons", ...more },
        }),
      );
    await app.take(300);
    ws.say({ t: "a", n: "ESC" });
    assert.deepEqual(await app.take(), ["KEY_ESC"], "still there");
    uc.close();
    ws.close();
  }));
test("a button of the remote is done once: by the page if it answers, else directly", () =>
  withApp({}, async (app) => {
    const uc = new (require("ws"))("ws://127.0.0.1:9099");
    await new Promise((r) => uc.on("open", r));
    let id = 1;
    uc.send(JSON.stringify({ kind: "req", id: id++, msg: "subscribe_events", msg_data: { entity_ids: ["pc_buttons"] } }));
    await sleep(100);
    const cmd = async (command, ms) => {
      uc.send(
        JSON.stringify({
          kind: "req",
          id: id++,
          msg: "entity_command",
          msg_data: { entity_type: "remote", entity_id: "pc_buttons", cmd_id: "send_cmd", params: { command } },
        }),
      );
      return app.take(ms);
    };
    const p = await page("panel");
    await sleep(3500); // long quiet, as after the display was off
    assert.deepEqual(await cmd("KEYBOARD", 300), [], "the page takes it");
    assert.equal(p.msgs.filter((m) => m.t === "btn").length, 1);
    p.deaf = true;
    assert.deepEqual(await cmd("LEFT_CLICK", 300), [], "waits for the page");
    assert.deepEqual(await app.take(600), ["MOUSE_BTN_1"], "then does it itself");
    p.deaf = false;
    p.say({ t: "take", id: 2 });
    await sleep(100);
    assert.equal(p.msgs.filter((m) => m.t === "btn").length, 1, "an answer that comes too late does nothing");
    assert.deepEqual(await cmd("KEYBOARD", 900), [], "taken again");
    p.deaf = true;
    await sleep(400);
    assert.deepEqual(await cmd("KEYBOARD", 900), ["webview.open"], "no answer: the full screen");
    assert.match((await get("/log")).body, /button: LEFT_CLICK \(the page didn't answer\)/);
    uc.close();
    p.close();
  }));
test("the icons under the trackpad follow the theme, and nothing else on the pages changes", () =>
  withApp({}, async (app) => {
    const item = (icon, x) => ({
      type: "icon",
      icon,
      command: { entity_id: "e", cmd_id: "c" },
      location: { x, y: 5 },
      size: { width: 1, height: 1 },
    });
    const R = (app.pc.remote = {
      instances: [],
      known: [],
      icons: ["pctp-classic-keyboard.png", "pctp-classic-tasks.png", "pctp-fire-keyboard.png"],
      activities: {
        a1: {
          name: "PC",
          entities: ["e"],
          buttons: {},
          pages: [
            {
              page_id: "p1",
              items: [
                { type: "text", text: "Hi" },
                item("custom:pctp-classic-keyboard.png", 0),
                item("custom:mine.png", 1),
                item("uc:tv", 2),
                item("custom:pctp-classic-tasks.png", 3),
              ],
            },
            { page_id: "p2", items: [{ type: "text", text: "x" }] },
          ],
        },
        a2: { name: "TV", entities: [], buttons: {}, pages: [{ page_id: "p1", items: [item("custom:pctp-miami-desktop.png", 0)] }] },
      },
    });
    const ws = await page(),
      icons = (a, p = 0) => R.activities[a].pages[p].items.map((i) => i.icon || i.text);
    ws.say({ t: "set", k: "theme", v: "fire" });
    await sleep(500);
    assert.deepEqual(icons("a1"), ["Hi", "custom:pctp-fire-keyboard.png", "custom:mine.png", "uc:tv", "custom:pctp-fire-tasks.png"]);
    assert.deepEqual(icons("a2"), ["custom:pctp-fire-desktop.png"]);
    assert.deepEqual(R.activities.a1.pages[0].items[1], item("custom:pctp-fire-keyboard.png", 0), "only the icon");
    assert.ok(R.icons.includes("pctp-fire-switch.png"));
    assert.deepEqual(
      R.calls.filter((c) => c.startsWith("PATCH")),
      ["PATCH /activities/a1/ui/pages/p1", "PATCH /activities/a2/ui/pages/p1"],
      "pages without our icons are not written",
    );
    R.calls.length = 0;
    ws.say({ t: "set", k: "theme", v: "fire" });
    ws.say({ t: "set", k: "strip", v: "left" });
    await sleep(400);
    assert.deepEqual(R.calls, [], "nothing to do");
    ws.say({ t: "set", k: "theme", v: "terminal" });
    ws.say({ t: "set", k: "theme", v: "classic" });
    await sleep(700);
    assert.deepEqual(icons("a2"), ["custom:pctp-classic-desktop.png"], "one after the other");
    assert.match((await get("/log")).body, /pages: 3 icons now in the colour of fire/);
    ws.close();
  }));
test("PC Buttons: arrows, volume and media for buttons that were empty, repeating only where that is wanted", () =>
  withApp({}, async (app) => {
    const uc = new (require("ws"))("ws://127.0.0.1:9099");
    await new Promise((r) => uc.on("open", r));
    let id = 1;
    uc.send(JSON.stringify({ kind: "req", id: id++, msg: "subscribe_events", msg_data: { entity_ids: ["pc_buttons"] } }));
    await sleep(100);
    const cmd = async (command, more = {}) => {
      uc.send(
        JSON.stringify({
          kind: "req",
          id: id++,
          msg: "entity_command",
          msg_data: { entity_type: "remote", entity_id: "pc_buttons", cmd_id: "send_cmd", params: { command, ...more } },
        }),
      );
      return app.take(150);
    };
    const all = {};
    for (const c of [
      "UP",
      "DOWN",
      "LEFT",
      "RIGHT",
      "ENTER",
      "ESCAPE",
      "CONTEXT_MENU",
      "PAGE_UP",
      "VOLUME_UP",
      "VOLUME_DOWN",
      "MUTE",
      "PLAY_PAUSE",
      "NEXT_TRACK",
      "PREVIOUS_TRACK",
      "STOP",
    ])
      all[c] = (await cmd(c))[0];
    assert.deepEqual(all, {
      UP: "KEY_UP_ARROW",
      DOWN: "KEY_DOWN_ARROW",
      LEFT: "KEY_LEFT_ARROW",
      RIGHT: "KEY_RIGHT_ARROW",
      ENTER: "KEY_RETURN",
      ESCAPE: "KEY_ESC",
      CONTEXT_MENU: "KEY_APPLICATION",
      PAGE_UP: "KEY_PAGE_UP",
      VOLUME_UP: "CONSUMER_VOLUME_INCREMENT",
      VOLUME_DOWN: "CONSUMER_VOLUME_DECREMENT",
      MUTE: "CONSUMER_MUTE",
      PLAY_PAUSE: "CONSUMER_PLAY_PAUSE",
      NEXT_TRACK: "CONSUMER_SCAN_NEXT_TRACK",
      PREVIOUS_TRACK: "CONSUMER_SCAN_PREVIOUS_TRACK",
      STOP: "CONSUMER_STOP",
    });
    assert.deepEqual(await cmd("DOWN", { repeat: 3 }), ["KEY_DOWN_ARROW"], "a held arrow goes on");
    assert.deepEqual(await cmd("VOLUME_UP", { press: true }), ["CONSUMER_VOLUME_INCREMENT"]);
    assert.deepEqual(await cmd("ENTER", { repeat: 3 }), [], "a held Enter doesn't");
    assert.deepEqual(await cmd("MUTE", { repeat: 2 }), []);
    const { line } = require("../src/wifi");
    assert.deepEqual(
      ["CONSUMER_VOLUME_INCREMENT", "CONSUMER_MUTE", "CONSUMER_STOP"].map(line),
      ["k e030", "k e020", "k e024"],
      "over Wi-Fi too",
    );
    uc.close();
  }));
