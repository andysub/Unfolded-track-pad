"use strict";
// The remote's own pages: icons in the colours of the themes, and a ready-made page for an activity.
// The row of buttons under the trackpad belongs to the remote, with icons that are files on the remote. The integration brings them
// in the colours of its themes (icons/) and, when the theme changes, points the buttons that use one of them to the new colour.
// It changes nothing else on a page, and no button with another icon.
const fs = require("fs");
const path = require("path");
const { cfg, save } = require("./config");
const { core, ok } = require("./remote-api");
const { evlog } = require("./log");

const DRIVER_ID = JSON.parse(fs.readFileSync(path.join(__dirname, "driver.json"), "utf8")).driver_id;
const ICONS = { keyboard: "KEYBOARD", switch: "SWITCH_APP", desktop: "DESKTOP", tasks: "TASK_VIEW" };
const OUR_ICON = /^custom:pctp-(classic|fire|miami|terminal)-(keyboard|switch|desktop|tasks)\.png$/;
const ICON_DIR = [path.join(__dirname, "icons"), path.join(__dirname, "..", "icons")].find((d) => fs.existsSync(d));
const iconName = (theme, n) => `pctp-${theme}-${n}.png`;
let pagesBusy = Promise.resolve();
const pagesJob = (fn) => (pagesBusy = pagesBusy.then(fn).catch((e) => evlog("pages: failed,", e.message)));
async function uploadIcons(theme, names = Object.keys(ICONS)) {
  if (!ICON_DIR) throw new Error("the icons are missing from this build");
  for (const n of names) {
    const name = iconName(theme, n),
      r = await core("POST", "/resources/Icon", {
        file: { name, type: "image/png", data: fs.readFileSync(path.join(ICON_DIR, theme, name)) },
      });
    if (!ok(r) && r.status !== 422) throw new Error("icon " + name + " not accepted (" + r.status + ")"); // 422: it is there already
  }
}
async function activities() {
  const all = [];
  for (let page = 1; page <= 5; page++) {
    const r = await core("GET", "/activities?limit=100&page=" + page);
    if (!ok(r) || !Array.isArray(r.json)) break;
    all.push(...r.json.filter((a) => a && typeof a.entity_id === "string"));
    if (r.json.length < 100) break;
  }
  return all;
}
const nameOf = (n, id) => (typeof n === "string" ? n : n && (n.en || Object.values(n)[0])) || id;
async function themeIcons() {
  if (!cfg.api_key) return;
  const theme = cfg.opt.theme;
  let changed = 0,
    uploaded = false;
  for (const a of await activities()) {
    const at = "/activities/" + encodeURIComponent(a.entity_id) + "/ui/pages",
      r = await core("GET", at);
    if (!ok(r) || !Array.isArray(r.json)) continue;
    for (const page of r.json) {
      let n = 0;
      const items = (page.items || []).map((it) => {
        const m = OUR_ICON.exec(it.icon || "");
        if (!m || m[1] === theme) return it;
        n++;
        return { ...it, icon: "custom:" + iconName(theme, m[2]) };
      });
      if (!n) continue;
      if (!uploaded) {
        await uploadIcons(theme);
        uploaded = true;
      }
      const w = await core("PATCH", at + "/" + encodeURIComponent(page.page_id), { body: { items } });
      if (!ok(w)) throw new Error("page not accepted (" + w.status + ")");
      changed += n;
    }
  }
  if (changed) evlog("pages:", changed, "icons now in the colour of", theme);
}
// Adds the trackpad page to an activity, with what it needs: our entities in the activity, the icons, and if wanted HOME and CH.
// Returns what happened in a sentence, or null while the remote doesn't know this integration's entities yet (during the first setup).
const PAGE_BUTTONS = {
  HOME: ["KEYBOARD", "START_MENU"],
  CHANNEL_UP: ["LEFT_CLICK", "DRAG"],
  CHANNEL_DOWN: ["RIGHT_CLICK", "MIDDLE_CLICK"],
};
const FILL_BUTTONS = {
  DPAD_UP: "UP",
  DPAD_DOWN: "DOWN",
  DPAD_LEFT: "LEFT",
  DPAD_RIGHT: "RIGHT",
  DPAD_MIDDLE: "ENTER",
  BACK: "ESCAPE",
  MENU: "CONTEXT_MENU",
  VOLUME_UP: "VOLUME_UP",
  VOLUME_DOWN: "VOLUME_DOWN",
  MUTE: "MUTE",
  PLAY: "PLAY_PAUSE",
  PREV: "PREVIOUS_TRACK",
  NEXT: "NEXT_TRACK",
  STOP: "STOP",
};
async function addPage(activity, buttons) {
  const inst = ((await core("GET", "/intg/instances?limit=100")).json || []).find((i) => i && i.driver_id === DRIVER_ID);
  if (!inst) return null;
  const id = (n) => inst.integration_id + "." + n,
    enc = encodeURIComponent,
    act = "/activities/" + enc(activity);
  let r = await core("POST", "/intg/instances/" + enc(inst.integration_id) + "/entities", {
    body: ["pc_trackpad", "pc_keyboard", "pc_buttons"],
  });
  if (!ok(r)) return null; // the entities aren't on offer yet
  r = await core("GET", act);
  if (!ok(r) || !r.json) return "The activity wasn't found, so no page was added.";
  const name = nameOf(r.json.name, activity),
    had = ((r.json.options || {}).included_entities || []).filter((e) => e && e.available !== false).map((e) => e.entity_id);
  r = await core("PATCH", act, {
    body: { options: { entity_ids: [...new Set([...had, id("pc_trackpad"), id("pc_keyboard"), id("pc_buttons")])] } },
  });
  if (!ok(r)) return null; // most likely not configured yet: once more later
  const pages = (await core("GET", act + "/ui/pages")).json || [],
    web = pages.flatMap((p) => p.items || []).find((it) => it.type === "webview");
  let said;
  if (web)
    said =
      web.webview && web.webview.webview_id === id("pc_trackpad")
        ? `${name} has the trackpad already, so no page was added.`
        : `${name} already shows another web view, and an activity can only have one: no page was added.`;
  else {
    await uploadIcons(cfg.opt.theme);
    const cmd = (command) => ({ entity_id: id("pc_buttons"), cmd_id: "remote.send_cmd", params: { command } });
    const items = [
      {
        type: "webview",
        webview: { webview_id: id("pc_trackpad"), interactive: true },
        location: { x: 0, y: 0 },
        size: { width: 4, height: 11 },
      },
      ...Object.entries(ICONS).map(([n, c], x) => ({
        type: "icon",
        icon: "custom:" + iconName(cfg.opt.theme, n),
        command: cmd(c),
        location: { x, y: 11 },
        size: { width: 1, height: 1 },
      })),
    ];
    r = await core("POST", act + "/ui/pages", { body: { name: "Trackpad", grid: { width: 4, height: 12 }, items } });
    if (!ok(r) || !r.json || !r.json.page_id)
      return `The remote didn't accept the page for ${name} (${r.status}). The README says how to build it by hand.`;
    await core("PATCH", act + "/ui/pages", { body: { page_order: [r.json.page_id, ...pages.map((p) => p.page_id)] } }); // first; if refused it stays last
    said = `${name} has a new first page, Trackpad.`;
  }
  if (buttons) {
    const put = (b, press, command) =>
      core("PATCH", act + "/buttons/" + b, {
        body: { [press]: { entity_id: id("pc_buttons"), cmd_id: "remote.send_cmd", params: { command } } },
      });
    let set = true;
    for (const [b, [short, long]] of Object.entries(PAGE_BUTTONS))
      for (const [press, command] of [
        ["short_press", short],
        ["long_press", long],
      ])
        set = ok(await put(b, press, command)) && set;
    said += set ? " HOME and CH+ / CH\u2212 are set for it." : " Some of the buttons could not be set.";
    // Buttons that do nothing in this activity get the obvious key. One that does anything at all is left alone.
    r = await core("GET", act);
    const now = ((r.json || {}).options || {}).button_mapping;
    if (ok(r) && Array.isArray(now)) {
      let filled = 0;
      for (const [b, command] of Object.entries(FILL_BUTTONS)) {
        const m = now.find((x) => x && x.button === b);
        if (m && (m.short_press || m.long_press || m.double_press)) continue;
        if (ok(await put(b, "short_press", command))) filled++;
      }
      if (filled) said += ` ${filled} buttons that did nothing there now work on the computer: arrows, OK, BACK, volume and play.`;
    }
  }
  return said;
}
// Chosen in the setup. During the first setup the remote doesn't know our entities yet, so it is tried again until it does.
let pageTimer = null;
function pageJob() {
  clearTimeout(pageTimer);
  const job = cfg.page_job;
  if (!job || !cfg.api_key) return Promise.resolve(null);
  return pagesJob(async () => {
    if (cfg.page_job !== job) return null;
    let said = null;
    try {
      said = await addPage(job.activity, job.buttons === true);
    } catch (e) {
      evlog("pages: not yet,", e.message);
    }
    if (said === null && (job.tries = (job.tries || 0) + 1) < 40) {
      pageTimer = setTimeout(pageJob, 3000);
      pageTimer.unref();
      return null;
    }
    delete cfg.page_job;
    save();
    evlog("pages:", said || "the page could not be added: the remote never offered the entities");
    return said;
  });
}
module.exports = { activities, nameOf, themeIcons, pagesJob, pageJob };
