"use strict";
// The setup as the web configurator goes through it.
const test = require("node:test"), assert = require("node:assert/strict"), fs = require("fs"), path = require("path");
const { start, setup, page, sleep, wifiPc } = require("./helpers");
async function withSetup(opts, fn) {
  const app = await start(opts), s = await setup();
  const saved = () => JSON.parse(fs.readFileSync(path.join(app.dir, "pc_trackpad.json"), "utf8"));
  try { await fn(s, app, saved); } finally { s.close(); await app.stop(); }
}
const NEW = { cfg: { api_key: "" } };

test("first time: PIN, then the computer and a guess at the layout, then what to do next", () => withSetup({ ...NEW, country: "CH" }, async (s, app, saved) => {
  let q = await s.begin({ pin: "1234" }); assert.equal(q.title, "Your computer");
  assert.deepEqual(q.fields.bt_entity, { value: "uc_bt.main.profile1", items: [{ id: "uc_bt.main.profile1", label: { en: "PC (connected)" } }] });
  assert.equal(q.fields.layout.value, "ch"); assert.equal(q.fields.layout.items.length, 11); assert.equal(q.fields.system.value, "windows");
  q = await s.answer({ bt_entity: "uc_bt.main.profile1", system: "windows", layout: "de" }); assert.match(q.fields.helper.value.en, /helper-token/);
  assert.equal((await s.answer({})).state, "OK");
  const c = saved(); assert.deepEqual([c.api_key, c.layout, c.bt_entity], ["new-key", "de", "uc_bt.main.profile1"]); assert.ok(!JSON.stringify(c).includes("1234"), "the PIN isn't kept");
}));
test("a wrong or missing PIN is asked again", () => withSetup(NEW, async (s) => {
  let q = await s.begin({ pin: "" }); assert.equal(q.title, "Web configurator PIN");
  q = await s.answer({ pin: "9" }); assert.match(q.fields.info.value.en, /didn't accept that PIN/);
  q = await s.answer({ pin: "1234" }); assert.equal(q.title, "Your computer");
}));
test("no computer paired yet: says how, and looks again", () => withSetup(NEW, async (s, app) => {
  const pcs = app.pc.pcs; app.pc.pcs = [];
  let q = await s.begin({ pin: "1234" }); assert.equal(q.title, "Pair your computer first");
  q = await s.answer({}); assert.equal(q.title, "Pair your computer first");
  app.pc.pcs = pcs; q = await s.answer({}); assert.equal(q.title, "Your computer");
}));
test("several computers: the connected one first time, the chosen one after that", () => withSetup(NEW, async (s, app, saved) => {
  app.pc.pcs = [{ id: "uc_bt.main.profile1", name: { en: "Laptop" }, connected: false }, { id: "uc_bt.main.profile2", name: "Mac mini", connected: true }];
  let q = await s.begin({ pin: "1234" }); assert.equal(q.fields.bt_entity.value, "uc_bt.main.profile2");
  assert.deepEqual(q.fields.bt_entity.items.map((x) => x.label.en), ["Laptop (not connected now)", "Mac mini (connected)"]);
  q = await s.answer({ bt_entity: "uc_bt.main.profile1", system: "mac", layout: "us" }); assert.equal(q.fields.helper, undefined, "the helper is for Windows");
  assert.equal((await s.answer({})).state, "OK"); assert.equal(saved().opt.system, "mac");
  q = await s.begin({}); assert.equal(q.fields.bt_entity.value, "uc_bt.main.profile1"); assert.equal(q.fields.layout.value, "us");
}));
test("already set up: no PIN needed, unless the key was deleted", () => withSetup({}, async (s, app, saved) => {
  let q = await s.begin({ pin: "" }); assert.equal(q.title, "Your computer"); assert.equal(q.fields.layout.value, "uk");
  app.pc.key = "other"; q = await s.begin({ pin: "" }); assert.match(q.fields.info.value.en, /no longer works/);
  q = await s.answer({ pin: "1234" }); assert.equal(q.title, "Your computer"); assert.equal(saved().api_key, "new-key");
}));
test("without Bluetooth: Wi-Fi only", () => withSetup(NEW, async (s, app, saved) => {
  app.pc.pcs = []; let q = await s.begin({ pin: "1234" }); assert.match(q.fields.pair.value.en, /Remotes/); assert.equal(q.fields.how.value, "paired");
  q = await s.answer({ how: "wifi" }); assert.equal(q.title, "Your computer"); assert.equal(q.fields.bt_entity.value, "none");
  q = await s.answer({ bt_entity: "none", system: "mac", layout: "uk" }); assert.ok(q.fields.helper); assert.equal((await s.answer({})).state, "OK");
  const c = saved(); assert.deepEqual([c.bt_entity, c.opt.link, c.opt.system], ["none", "wifi", "windows"]);
  const ws = await page(); await sleep(200); assert.equal(ws.last("status").s, "error: wifi"); ws.say({ t: "a", n: "ESC" }); assert.deepEqual(await app.take(), []);
  const pc = await wifiPc({ key: c.wifi_key }); await sleep(200); assert.equal(ws.last("status").s, "ready"); ws.say({ t: "defaults" }); ws.say({ t: "a", n: "ESC" }); assert.deepEqual(await pc.take(), ["k 1"]); assert.equal(ws.last("options").v.link, "wifi"); pc.sock.destroy(); ws.close();
  q = await s.begin({}); assert.equal(q.title, "Your computer", "asked once"); assert.equal(q.fields.bt_entity.value, "none");
}));
