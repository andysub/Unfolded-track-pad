"use strict";
// The setup as the web configurator goes through it.
const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("fs"),
  path = require("path");
const { start, setup, page, sleep, wifiPc } = require("./helpers");
async function withSetup(opts, fn) {
  const app = await start(opts),
    s = await setup();
  const saved = () => JSON.parse(fs.readFileSync(path.join(app.dir, "pc_trackpad.json"), "utf8"));
  try {
    await fn(s, app, saved);
  } finally {
    s.close();
    await app.stop();
  }
}
// The page's screen and the one with the buttons after it.
const YES = { keyboard: "HOME", left: "CHANNEL_UP", right: "CHANNEL_DOWN", fill: "yes" },
  NO = { keyboard: "none", left: "none", right: "none", fill: "no" };
async function pageAnd(s, activity, buttons) {
  const q = await s.answer({ activity });
  assert.equal(q.title, "Buttons");
  return s.answer(buttons);
}
const NEW = { cfg: { api_key: "" } };

test("first time: PIN, then the computer and a guess at the layout, then what to do next", () =>
  withSetup({ ...NEW, country: "CH" }, async (s, app, saved) => {
    let q = await s.begin({ pin: "1234" });
    assert.equal(q.title, "Your computer");
    assert.deepEqual(q.fields.bt_entity, {
      value: "uc_bt.main.profile1",
      items: [{ id: "uc_bt.main.profile1", label: { en: "PC (connected)" } }],
    });
    assert.equal(q.fields.layout.value, "ch");
    assert.equal(q.fields.layout.items.length, 11);
    assert.equal(q.fields.system.value, "windows");
    q = await s.answer({ bt_entity: "uc_bt.main.profile1", system: "windows", layout: "de" });
    assert.match(q.fields.helper.value.en, /helper-token/);
    assert.equal((await s.answer({})).state, "OK");
    const c = saved();
    assert.deepEqual([c.api_key, c.layout, c.bt_entity], ["new-key", "de", "uc_bt.main.profile1"]);
    assert.ok(!JSON.stringify(c).includes("1234"), "the PIN isn't kept");
  }));
test("a wrong or missing PIN is asked again", () =>
  withSetup(NEW, async (s) => {
    let q = await s.begin({ pin: "" });
    assert.equal(q.title, "Web configurator PIN");
    q = await s.answer({ pin: "9" });
    assert.match(q.fields.info.value.en, /didn't accept that PIN/);
    q = await s.answer({ pin: "1234" });
    assert.equal(q.title, "Your computer");
  }));
test("no computer paired yet: says how, and looks again", () =>
  withSetup(NEW, async (s, app) => {
    const pcs = app.pc.pcs;
    app.pc.pcs = [];
    let q = await s.begin({ pin: "1234" });
    assert.equal(q.title, "Pair your computer first");
    q = await s.answer({});
    assert.equal(q.title, "Pair your computer first");
    app.pc.pcs = pcs;
    q = await s.answer({});
    assert.equal(q.title, "Your computer");
  }));
test("several computers: the connected one first time, the chosen one after that", () =>
  withSetup(NEW, async (s, app, saved) => {
    app.pc.pcs = [
      { id: "uc_bt.main.profile1", name: { en: "Laptop" }, connected: false },
      { id: "uc_bt.main.profile2", name: "Mac mini", connected: true },
    ];
    let q = await s.begin({ pin: "1234" });
    assert.equal(q.fields.bt_entity.value, "uc_bt.main.profile2");
    assert.deepEqual(
      q.fields.bt_entity.items.map((x) => x.label.en),
      ["Laptop (not connected now)", "Mac mini (connected)"],
    );
    q = await s.answer({ bt_entity: "uc_bt.main.profile1", system: "mac", layout: "us" });
    assert.equal(q.fields.helper, undefined, "the helper is for Windows");
    assert.equal((await s.answer({})).state, "OK");
    assert.equal(saved().opt.system, "mac");
    q = await s.begin({});
    assert.equal(q.fields.bt_entity.value, "uc_bt.main.profile1");
    assert.equal(q.fields.layout.value, "us");
  }));
test("already set up: no PIN needed, unless the key was deleted", () =>
  withSetup({}, async (s, app, saved) => {
    let q = await s.begin({ pin: "" });
    assert.equal(q.title, "Your computer");
    assert.equal(q.fields.layout.value, "uk");
    app.pc.key = "other";
    q = await s.begin({ pin: "" });
    assert.match(q.fields.info.value.en, /no longer works/);
    q = await s.answer({ pin: "1234" });
    assert.equal(q.title, "Your computer");
    assert.equal(saved().api_key, "new-key");
  }));
test("without Bluetooth: Wi-Fi only", () =>
  withSetup(NEW, async (s, app, saved) => {
    app.pc.pcs = [];
    let q = await s.begin({ pin: "1234" });
    assert.match(q.fields.pair.value.en, /Remotes/);
    assert.equal(q.fields.how.value, "paired");
    q = await s.answer({ how: "wifi" });
    assert.equal(q.title, "Your computer");
    assert.equal(q.fields.bt_entity.value, "none");
    q = await s.answer({ bt_entity: "none", system: "mac", layout: "uk" });
    assert.ok(q.fields.helper);
    assert.equal((await s.answer({})).state, "OK");
    const c = saved();
    assert.deepEqual([c.bt_entity, c.opt.link, c.opt.system], ["none", "wifi", "windows"]);
    const ws = await page();
    await sleep(200);
    assert.equal(ws.last("status").s, "error: wifi");
    ws.say({ t: "a", n: "ESC" });
    assert.deepEqual(await app.take(), []);
    const pc = await wifiPc({ key: c.wifi_key });
    await sleep(200);
    assert.equal(ws.last("status").s, "ready");
    ws.say({ t: "defaults" });
    ws.say({ t: "a", n: "ESC" });
    assert.deepEqual(await pc.take(), ["k 1"]);
    assert.equal(ws.last("options").v.link, "wifi");
    pc.sock.destroy();
    ws.close();
    q = await s.begin({});
    assert.equal(q.title, "Your computer", "asked once");
    assert.equal(q.fields.bt_entity.value, "none");
  }));

// ---- the ready-made page
const remote = (more = {}) => ({
  instances: [{ integration_id: "pc_trackpad.main", driver_id: "pc_trackpad" }],
  known: [],
  icons: [],
  activities: {
    "uc.main.a1": {
      name: "PC",
      entities: ["hass.main.light"],
      pages: [{ page_id: "p1", name: "Mine", items: [{ type: "text", text: "Hi" }] }],
      buttons: { HOME: { short_press: { entity_id: "hass.main.light", cmd_id: "light.toggle" } } },
    },
    "uc.main.a2": { name: "TV", entities: [], pages: [], buttons: {} },
  },
  ...more,
});
const OURS = ["pc_trackpad.main.pc_trackpad", "pc_trackpad.main.pc_keyboard", "pc_trackpad.main.pc_buttons"];
test("the setup offers to build the page: entities, icons, page first, buttons", () =>
  withSetup({}, async (s, app, saved) => {
    const R = (app.pc.remote = remote()),
      a = R.activities["uc.main.a1"];
    let q = await s.begin({ pin: "" });
    q = await s.answer({ bt_entity: "uc_bt.main.profile1", system: "windows", layout: "uk" });
    assert.equal(q.title, "Trackpad page");
    assert.equal(q.fields.activity.value, "none");
    assert.deepEqual(
      q.fields.activity.items.map((x) => x.label.en),
      ["No activity: I'll build it myself", "PC", "TV"],
    );
    q = await pageAnd(s, "uc.main.a1", YES);
    assert.match(
      q.fields.next.value.en,
      /^PC has a new first page, Trackpad\.\n\nOpen and close the keyboard: HOME\nLeft click: CH\+\nRight click: CH\u2212\n\nThese did nothing/,
    );
    assert.deepEqual(a.entities, ["hass.main.light", ...OURS]);
    assert.deepEqual(
      a.pages.map((p) => p.name),
      ["Trackpad", "Mine"],
    );
    assert.deepEqual(a.pages[1].items, [{ type: "text", text: "Hi" }], "untouched");
    const [pad, ...row] = a.pages[0].items;
    assert.deepEqual(a.pages[0].grid, { width: 4, height: 12 });
    assert.deepEqual(pad, {
      type: "webview",
      webview: { webview_id: OURS[0], interactive: true },
      location: { x: 0, y: 0 },
      size: { width: 4, height: 11 },
    });
    assert.deepEqual(
      row.map((i) => [i.icon, i.command.params.command, i.location.x, i.location.y]),
      [
        ["custom:pctp-classic-keyboard.png", "KEYBOARD", 0, 11],
        ["custom:pctp-classic-switch.png", "SWITCH_APP", 1, 11],
        ["custom:pctp-classic-desktop.png", "DESKTOP", 2, 11],
        ["custom:pctp-classic-tasks.png", "TASK_VIEW", 3, 11],
      ],
    );
    assert.equal(R.icons.length, 4);
    assert.deepEqual(
      [
        a.buttons.HOME.short_press.params.command,
        a.buttons.HOME.long_press.params.command,
        a.buttons.CHANNEL_UP.long_press.params.command,
        a.buttons.CHANNEL_DOWN.short_press.params.command,
      ],
      ["KEYBOARD", "START_MENU", "DRAG", "RIGHT_CLICK"],
    );
    assert.equal((await s.answer({})).state, "OK");
    assert.equal(saved().page_job, undefined);
    // again: nothing twice
    q = await s.begin({ pin: "" });
    q = await s.answer({ bt_entity: "uc_bt.main.profile1", system: "windows", layout: "uk" });
    q = await pageAnd(s, "uc.main.a1", NO);
    assert.match(q.fields.next.value.en, /^PC has the trackpad already, so no page was added\./);
    assert.equal(a.pages.length, 2);
    assert.equal(R.icons.length, 4);
  }));
test("the page: left alone unless asked, buttons only if wanted, and not next to another web view", () =>
  withSetup({}, async (s, app) => {
    const R = (app.pc.remote = remote()),
      a = R.activities["uc.main.a1"],
      go = async (answer) => {
        await s.begin({ pin: "" });
        await s.answer({ bt_entity: "uc_bt.main.profile1", system: "windows", layout: "uk" });
        return pageAnd(s, ...answer);
      };
    let q = await go(["none", YES]);
    assert.match(q.fields.next.value.en, /^1\. Add the entities/);
    assert.deepEqual(R.calls || [], [], "nothing on the remote was changed");
    q = await go(["uc.main.a1", NO]);
    assert.match(q.fields.next.value.en, /new first page, Trackpad\.\n/);
    assert.equal(a.buttons.HOME.short_press.cmd_id, "light.toggle");
    assert.equal(a.buttons.CHANNEL_UP, undefined);
    R.activities["uc.main.a2"].pages.push({ page_id: "p1", items: [{ type: "webview", webview: { webview_id: "uc_web.main.x" } }] });
    q = await go(["uc.main.a2", NO]);
    assert.match(q.fields.next.value.en, /^TV already shows another web view/);
    assert.equal(R.activities["uc.main.a2"].pages.length, 1);
  }));
test("each job on the button of your choice, on another one later, or on none", () =>
  withSetup({}, async (s, app, saved) => {
    const R = (app.pc.remote = remote()),
      a = R.activities["uc.main.a1"],
      cmd = (b, p = "short_press") => a.buttons[b] && a.buttons[b][p] && a.buttons[b][p].params && a.buttons[b][p].params.command,
      ask = async (activity = "uc.main.a1") => {
        await s.begin({ pin: "" });
        await s.answer({ bt_entity: "uc_bt.main.profile1", system: "windows", layout: "uk" });
        return s.answer({ activity });
      },
      values = (q) => ["keyboard", "left", "right", "fill"].map((k) => q.fields[k] && q.fields[k].value),
      labels = (q, k) => q.fields[k].items.map((x) => x.label.en);
    a.buttons.RECORD = { long_press: { entity_id: "hass.main.scene", cmd_id: "button.push" } };
    let q = await ask();
    assert.deepEqual(values(q), ["HOME", "CHANNEL_UP", "CHANNEL_DOWN", "yes"]);
    assert.deepEqual(labels(q, "keyboard").slice(0, 4), [
      "None",
      "HOME \u2013 has another job now, which this replaces",
      "Round button (record) \u2013 has another job now, which this replaces",
      "CH+",
    ]);
    assert.ok(!labels(q, "left").some((x) => x.startsWith("HOME")));
    assert.ok(!labels(q, "keyboard").includes("OK"));
    // one button twice: asked again, with what was chosen
    q = await s.answer({ keyboard: "RECORD", left: "DPAD_MIDDLE", right: "DPAD_MIDDLE", fill: "no" });
    assert.equal(q.title, "Buttons");
    assert.match(q.fields.info.value.en, /^OK is chosen twice\./);
    assert.deepEqual(values(q), ["RECORD", "DPAD_MIDDLE", "DPAD_MIDDLE", "no"]);
    assert.equal(cmd("RECORD"), undefined, "nothing was changed yet");
    q = await s.answer({ keyboard: "RECORD", left: "DPAD_MIDDLE", right: "none", fill: "no" });
    assert.match(q.fields.next.value.en, /\n\nOpen and close the keyboard: Round button \(record\)\nLeft click: OK\n\n/);
    assert.deepEqual([cmd("RECORD"), cmd("RECORD", "long_press")], ["KEYBOARD", "START_MENU"]);
    assert.deepEqual([cmd("DPAD_MIDDLE"), cmd("DPAD_MIDDLE", "long_press")], ["LEFT_CLICK", "DRAG"]);
    assert.equal(a.buttons.HOME.short_press.cmd_id, "light.toggle", "not ours, not touched");
    assert.equal(a.buttons.CHANNEL_DOWN, undefined);
    assert.equal(a.buttons.BACK, undefined, "not filled");
    // next time the screen shows how it is, and the old buttons are let go
    q = await ask();
    assert.deepEqual(values(q), ["RECORD", "DPAD_MIDDLE", "none", "no"]);
    a.buttons.DPAD_MIDDLE.long_press = { entity_id: "hass.main.light", cmd_id: "light.toggle" };
    q = await s.answer({ keyboard: "none", left: "CHANNEL_DOWN", right: "CHANNEL_UP", fill: "no" });
    assert.match(q.fields.next.value.en, /\n\nNo longer used: Round button \(record\) and OK\./);
    assert.deepEqual([cmd("RECORD"), cmd("RECORD", "long_press"), cmd("DPAD_MIDDLE")], [undefined, undefined, undefined]);
    assert.equal(a.buttons.DPAD_MIDDLE.long_press.cmd_id, "light.toggle", "what you put there yourself stays");
    assert.deepEqual([cmd("CHANNEL_DOWN"), cmd("CHANNEL_UP")], ["LEFT_CLICK", "RIGHT_CLICK"]);
    assert.deepEqual(saved().buttons, { keyboard: "none", left: "CHANNEL_DOWN", right: "CHANNEL_UP" });
    // without an activity: only the full screen, and nothing on the remote changes
    const calls = R.calls.length;
    q = await ask("none");
    assert.deepEqual(values(q), ["none", "CHANNEL_DOWN", "CHANNEL_UP", undefined]);
    assert.match(q.fields.info.value.en, /for the full screen only/);
    await s.answer({ keyboard: "MENU", left: "none", right: "none" });
    assert.equal(R.calls.length, calls);
    assert.deepEqual(saved().buttons, { keyboard: "MENU", left: "none", right: "none" });
  }));
test("the chosen buttons in full screen", () => {
  const { cfg } = require("../src/config"),
    { forWebview } = require("../src/roles"),
    key = (k) => ({ action: "key", key: k }),
    pass = { action: "pass" };
  const with_ = (b, home = true) => ((cfg.buttons = b), forWebview(home));
  assert.deepEqual(with_(undefined), { HOME: key("BrowserHome"), CHANNEL_UP: key("ChannelUp"), CHANNEL_DOWN: key("ChannelDown") });
  assert.deepEqual(with_(undefined, false), { CHANNEL_UP: key("ChannelUp"), CHANNEL_DOWN: key("ChannelDown") }, "older firmware");
  assert.deepEqual(with_({ keyboard: "RECORD", left: "CHANNEL_DOWN", right: "none" }), {
    RECORD: key("MediaRecord"),
    CHANNEL_DOWN: key("ChannelUp"),
    CHANNEL_UP: pass,
  });
  assert.deepEqual(with_({ keyboard: "none", left: "none", right: "none" }), { CHANNEL_UP: pass, CHANNEL_DOWN: pass });
  assert.deepEqual(with_({ keyboard: "POWER", left: "HOME", right: "x" }), with_(undefined), "nonsense: the defaults");
});
test("the first setup: the page comes once the remote knows the integration", () =>
  withSetup({ ...NEW }, async (s, app, saved) => {
    const R = (app.pc.remote = remote({ instances: [] })),
      a = R.activities["uc.main.a2"];
    let q = await s.begin({ pin: "1234" });
    q = await s.answer({ bt_entity: "uc_bt.main.profile1", system: "windows", layout: "uk" });
    q = await pageAnd(s, "uc.main.a2", YES);
    assert.match(q.fields.next.value.en, /^Your page is added as soon as this setup is finished/);
    assert.ok(q.fields.helper);
    assert.equal((await s.answer({})).state, "OK");
    assert.equal(a.pages.length, 0);
    assert.equal(saved().page_job.activity, "uc.main.a2");
    R.instances.push({ integration_id: "pc_trackpad.main", driver_id: "pc_trackpad" });
    await sleep(4500);
    assert.deepEqual(
      a.pages.map((p) => p.name),
      ["Trackpad"],
    );
    assert.equal(a.buttons.HOME.short_press.params.command, "KEYBOARD");
    assert.equal(saved().page_job, undefined);
    const { get } = require("./helpers");
    assert.match((await get("/log")).body, /pages: TV has a new first page, Trackpad/);
  }));
test("without activities the setup doesn't ask about a page", () =>
  withSetup({}, async (s, app) => {
    app.pc.remote = remote({ activities: {} });
    await s.begin({ pin: "" });
    const q = await s.answer({ bt_entity: "uc_bt.main.profile1", system: "windows", layout: "uk" });
    assert.equal(q.title, "Almost done");
  }));
test("buttons that do nothing get keys for the computer, and one that does anything is left alone", () =>
  withSetup({}, async (s, app) => {
    const R = (app.pc.remote = remote()),
      a = R.activities["uc.main.a1"],
      mine = { entity_id: "hass.main.light", cmd_id: "light.toggle" };
    Object.assign(a.buttons, { BACK: { short_press: mine }, DPAD_UP: { long_press: mine }, MUTE: { double_press: mine } });
    await s.begin({ pin: "" });
    await s.answer({ bt_entity: "uc_bt.main.profile1", system: "windows", layout: "uk" });
    const q = await pageAnd(s, "uc.main.a1", YES),
      cmd = (b) => a.buttons[b].short_press && a.buttons[b].short_press.params && a.buttons[b].short_press.params.command;
    assert.match(
      q.fields.next.value.en,
      /\nThese did nothing there and now work on the computer: arrows, OK, MENU, volume, play, previous, next and stop\./,
    );
    assert.deepEqual(
      ["DPAD_DOWN", "DPAD_LEFT", "DPAD_RIGHT", "DPAD_MIDDLE", "MENU", "VOLUME_UP", "VOLUME_DOWN", "PLAY", "PREV", "NEXT", "STOP"].map(cmd),
      ["DOWN", "LEFT", "RIGHT", "ENTER", "CONTEXT_MENU", "VOLUME_UP", "VOLUME_DOWN", "PLAY_PAUSE", "PREVIOUS_TRACK", "NEXT_TRACK", "STOP"],
    );
    assert.deepEqual(
      [a.buttons.BACK, a.buttons.DPAD_UP, a.buttons.MUTE],
      [{ short_press: mine }, { long_press: mine }, { double_press: mine }],
    );
    assert.equal(a.buttons.POWER, undefined);
    assert.equal(a.buttons.RECORD, undefined);
    // "no" touches no button at all
    const b = R.activities["uc.main.a2"];
    await s.begin({ pin: "" });
    await s.answer({ bt_entity: "uc_bt.main.profile1", system: "windows", layout: "uk" });
    await pageAnd(s, "uc.main.a2", NO);
    assert.deepEqual(b.buttons, {});
  }));
