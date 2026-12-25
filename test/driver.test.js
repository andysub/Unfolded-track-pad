"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const { start, get, page, helper, sleep } = require("./helpers");

async function withApp(opts, fn) { const app = await start(opts); try { await fn(app); } finally { await app.stop(); } }

test("movement goes out on both axes in one request", () => withApp({}, async (app) => {
  const ws = await page(); ws.say({ t: "m", dx: 10, dy: -7 });
  assert.deepEqual(await app.take(), ["MOUSE_X_10+MOUSE_Y_-7"]);
  ws.say({ t: "m", dx: 300, dy: 0 });
  assert.deepEqual(await app.take(), ["MOUSE_X_127", "MOUSE_X_127", "MOUSE_X_46"]); ws.close();
}));
test("firmware that refuses combined movement gets X and Y separately", () => withApp({ refuseCombined: true }, async (app) => {
  const ws = await page(); ws.say({ t: "m", dx: 5, dy: 6 });
  assert.deepEqual(await app.take(), ["MOUSE_X_5", "MOUSE_Y_6"]);
  assert.equal(ws.last("status").s, "ready"); ws.close();
}));
test("keys are never dropped, repeating gestures are capped", () => withApp({}, async (app) => {
  const ws = await page();
  ws.say({ t: "txt", s: "a".repeat(40) }); ws.say({ t: "a", n: "ENTER" });
  const c = await app.take(1000); assert.equal(c.length, 41); assert.equal(c[40], "KEY_RETURN");
  for (let i = 0; i < 100; i++) ws.say({ t: "a", n: "DOWN" });
  assert.ok((await app.take(1000)).length < 30); ws.close();
}));
test("only known actions are forwarded", () => withApp({}, async (app) => {
  const ws = await page();
  for (const n of ["KEY_POWER", "constructor", "nope"]) ws.say({ t: "a", n });
  ws.say({ t: "a", n: "BACKNAV" });
  assert.deepEqual(await app.take(), ["LALT+KEY_LEFT_ARROW"]); ws.close();
}));
test("speed is checked, shared and kept", () => withApp({}, async (app) => {
  const a = await page(), b = await page("panel");
  a.say({ t: "speed", v: 5 }); await sleep(100); assert.equal(b.last("speed").v, 5);
  for (const v of [0, 6, 2.5, "3"]) a.say({ t: "speed", v });
  await sleep(100); assert.equal(b.last("speed").v, 5);
  a.close(); b.close(); await app.restart();
  const c = await page(); assert.equal(c.last("speed").v, 5); c.close();
}));
test("drag: held before the movement, released after it", () => withApp({ delay: 20 }, async (app) => {
  const h = helper(app); await sleep(200); const ws = await page(); assert.equal(ws.last("drag").on, true);
  ws.say({ t: "drag", on: true }); ws.say({ t: "m", dx: 300, dy: 300 }); ws.say({ t: "drag", on: false });
  const c = await app.take(1000);
  assert.deepEqual(c, ["MOUSE_X_127+MOUSE_Y_127", "MOUSE_X_127+MOUSE_Y_127", "MOUSE_X_46+MOUSE_Y_46"]);
  assert.deepEqual(h.changes, [{ down: true, after: 0 }, { down: false, after: 3 }]);
  h.stopped = true; ws.close();
}));
test("drag: the button is released when the page closes or goes quiet", () => withApp({}, async (app) => {
  const h = helper(app); await sleep(200); let ws = await page();
  ws.say({ t: "drag", on: true }); await sleep(300); assert.equal(h.down, true);
  ws.terminate(); await sleep(300); assert.equal(h.down, false);
  ws = await page(); ws.say({ t: "drag", on: true }); await sleep(300); assert.equal(h.down, true);
  await sleep(6500); assert.equal(h.down, false); h.stopped = true; ws.close();
}));
test("drag: the right button, only with a helper that knows it", () => withApp({}, async (app) => {
  let h = helper(app); await sleep(200); let ws = await page(); assert.equal(ws.last("drag").right, true);
  ws.say({ t: "drag", on: true, right: true }); await sleep(200); assert.deepEqual([h.down, h.right], [true, true]);
  ws.say({ t: "drag", on: false }); await sleep(200); assert.equal(h.down, false); h.stopped = true; ws.close(); await sleep(200);
}));
test("drag: an older helper still drags left, and is never asked for right", () => withApp({}, async (app) => {
  const h = helper(app, { old: true }); await sleep(200); const ws = await page();
  assert.deepEqual([ws.last("drag").on, ws.last("drag").right], [true, false]);
  ws.say({ t: "drag", on: true, right: true }); await sleep(200); assert.equal(h.down, false);
  ws.say({ t: "drag", on: true }); await sleep(200); assert.equal(h.down, true); h.stopped = true; ws.close();
}));
test("a click lands after the movement before it", () => withApp({ delay: 20 }, async (app) => {
  const ws = await page(); ws.say({ t: "m", dx: 300, dy: 0 }); ws.say({ t: "a", n: "RCLICK" });
  assert.deepEqual(await app.take(500), ["MOUSE_X_127", "MOUSE_X_127", "MOUSE_X_46", "MOUSE_BTN_2"]); ws.close();
}));
test("battery in the log; a refusal is noted once", async () => {
  await withApp({}, async () => { const ws = await page(); await sleep(200); assert.match((await get("/log")).body, /health: battery 80% discharging/); ws.close(); });
  await withApp({ battery: 0 }, async () => { const ws = await page(); await sleep(200); assert.match((await get("/log")).body, /battery level not available \(403\)/); ws.close(); });
});
test("the battery is only logged again while the trackpad is used", async () => {
  process.env.HEALTH_MS = "500";
  try {
    await withApp({}, async () => {
      const lines = async () => ((await get("/log")).body.match(/health:/g) || []).length;
      const ws = await page(); await sleep(1800); assert.equal(await lines(), 1, "a page that just sits there adds nothing");
      ws.say({ t: "m", dx: 5, dy: 0 }); await sleep(900); assert.equal(await lines(), 2);
      await sleep(1200); assert.equal(await lines(), 2); ws.close();
    });
  } finally { delete process.env.HEALTH_MS; }
});
test("the ring goes away with the page", () => withApp({}, async (app) => {
  const h = helper(app); await sleep(200); const ws = await page(); ws.say({ t: "hold", s: 2 }); await sleep(150); assert.equal(h.ring, 2);
  ws.close(); await sleep(200); assert.equal(h.ring, 0); assert.equal(h.down, false); h.stopped = true;
}));
test("drag: nothing is held without the helper", () => withApp({}, async (app) => {
  const ws = await page(); assert.equal(ws.last("drag").on, false);
  ws.say({ t: "drag", on: true }); ws.say({ t: "m", dx: 3, dy: 3 });
  assert.deepEqual(await app.take(), ["MOUSE_X_3+MOUSE_Y_3"]); ws.close();
}));
test("pages, log and button need their own secret", () => withApp({}, async () => {
  for (const p of ["/log", "/button", "/", "/type"]) assert.equal((await get(p, {})).status, 403, p);
  assert.equal((await get("/log")).status, 200);
  assert.equal((await get("/type")).status, 403);
}));
test("the log survives a restart without the PC's app and field names", () => withApp({}, async (app) => {
  const ws = await page();
  await new Promise((r) => { const q = require("http").request({ host: "127.0.0.1", port: 10778, path: "/caret", method: "POST", headers: { "X-Agent-Token": "helper-token" } }, (s) => { s.resume(); s.on("end", r); }); q.end(JSON.stringify({ editable: true, name: "SecretField" })); });
  assert.match((await get("/log")).body, /SecretField/); ws.close(); await sleep(100); await app.restart();
  const l = (await get("/log")).body; assert.match(l, /page open: type/); assert.doesNotMatch(l, /SecretField/);
}));
test("settings are checked, shared and kept", () => withApp({}, async (app) => {
  const a = await page(), b = await page("panel"), v = () => b.last("options").v;
  assert.equal(v().strip, "right"); a.say({ t: "set", k: "strip", v: "left" }); await sleep(100); assert.equal(v().strip, "left");
  for (const [k, x] of [["strip", "up"], ["constructor", "x"], ["quick", { at: 99, id: "ESC" }], ["quick", { at: 0, id: "toString" }], ["quick", null], ["scrollspeed", "3"], [null, 1]]) a.say({ t: "set", k, v: x });
  a.say({ t: "set", k: "quick", v: { at: 0, id: "UNDO" } }); a.say({ t: "set", k: "quick", v: { at: 1, id: "COPY" } }); await sleep(100);
  assert.deepEqual(v().quick.slice(0, 6), ["UNDO", "COPY", "START", "ALTTAB", "TAB", "PASTE"], "a key that is already there swaps places");
  a.close(); b.close(); await app.restart(); const c = await page(); assert.deepEqual([c.last("options").v.strip, c.last("options").v.quick[0]], ["left", "UNDO"]);
  c.say({ t: "defaults" }); await sleep(100); assert.deepEqual([c.last("options").v.strip, c.last("options").v.quick[0]], ["right", "ESC"]); assert.equal(c.last("layout").v, "uk"); c.close();
}));
test("shortcuts for a Mac, and by letter on other layouts", () => withApp({ cfg: { layout: "de" } }, async (app) => {
  const ws = await page(); for (const n of ["UNDO", "COPY", "ZOOMIN"]) ws.say({ t: "a", n });
  assert.deepEqual(await app.take(), ["LCTRL+KEY_Y", "LCTRL+KEY_C", "LCTRL+KEY_RIGHT_BRACE"]);
  ws.say({ t: "set", k: "system", v: "mac" }); for (const n of ["UNDO", "COPY", "BACKNAV", "START", "ESC"]) ws.say({ t: "a", n });
  assert.deepEqual(await app.take(), ["LGUI+KEY_Y", "LGUI+KEY_C", "LGUI+KEY_LEFT_ARROW", "LGUI+KEY_SPACE", "KEY_ESC"]); ws.close();
}));
