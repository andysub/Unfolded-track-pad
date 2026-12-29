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
const roles = require("./roles");
const { ROLES, NAMES, NONE, buttonsFor } = roles;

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
    const at = "/activities/" + enc(a.entity_id) + "/ui/pages",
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
      const w = await core("PATCH", at + "/" + enc(page.page_id), { body: { items } });
      if (!ok(w)) throw new Error("page not accepted (" + w.status + ")");
      changed += n;
    }
  }
  if (changed) evlog("pages:", changed, "icons now in the colour of", theme);
}
// What a button gets if it does nothing in that activity, and what the setup calls it afterwards.
const FILL_BUTTONS = {
  DPAD_UP: ["UP", "arrows"],
  DPAD_DOWN: ["DOWN", "arrows"],
  DPAD_LEFT: ["LEFT", "arrows"],
  DPAD_RIGHT: ["RIGHT", "arrows"],
  DPAD_MIDDLE: ["ENTER", "OK"],
  BACK: ["ESCAPE", "BACK"],
  MENU: ["CONTEXT_MENU", "MENU"],
  VOLUME_UP: ["VOLUME_UP", "volume"],
  VOLUME_DOWN: ["VOLUME_DOWN", "volume"],
  MUTE: ["MUTE", "mute"],
  PLAY: ["PLAY_PAUSE", "play"],
  PREV: ["PREVIOUS_TRACK", "previous"],
  NEXT: ["NEXT_TRACK", "next"],
  STOP: ["STOP", "stop"],
};
const enc = encodeURIComponent;
const listed = (words) => (words.length > 1 ? words.slice(0, -1).join(", ") + " and " + words[words.length - 1] : words[0]);
// Adds the trackpad page to an activity, with what it needs: our entities in the activity, the icons, and if wanted the buttons.
// Returns what happened in a sentence, or null while the remote doesn't know this integration's entities yet (during the first setup).
async function addPage(activity, buttons, fill) {
  const id = await ourEntities();
  if (!id) return null;
  const at = "/activities/" + enc(activity),
    r = await core("GET", at);
  if (!ok(r) || !r.json) return "The activity wasn't found, so no page was added.";
  const name = nameOf(r.json.name, activity);
  if (!(await joinActivity(at, r.json, id))) return null;
  const page = await buildPage(at, name, id);
  if (!page.ok) return page.said;
  return page.said + (buttons ? await setButtons(at, id, buttons) : "") + (fill ? await fillButtons(at, id) : "");
}
// Has the remote configure our entities. Returns a function that gives an entity's full id, or null if they aren't on offer yet.
async function ourEntities() {
  const inst = ((await core("GET", "/intg/instances?limit=100")).json || []).find((i) => i && i.driver_id === DRIVER_ID);
  if (!inst) return null;
  const r = await core("POST", "/intg/instances/" + enc(inst.integration_id) + "/entities", {
    body: ["pc_trackpad", "pc_keyboard", "pc_buttons"],
  });
  return ok(r) ? (n) => inst.integration_id + "." + n : null;
}
// Puts our entities into the activity, next to those it has. False: most likely they aren't configured yet, so once more later.
async function joinActivity(at, activity, id) {
  const had = ((activity.options || {}).included_entities || []).filter((e) => e && e.available !== false).map((e) => e.entity_id),
    entity_ids = [...new Set([...had, id("pc_trackpad"), id("pc_keyboard"), id("pc_buttons")])];
  return ok(await core("PATCH", at, { body: { options: { entity_ids } } }));
}
const command = (id, name) => ({ entity_id: id("pc_buttons"), cmd_id: "remote.send_cmd", params: { command: name } });
// The page: the trackpad over eleven rows of twelve, four buttons in the last. An activity can only show one web view.
async function buildPage(at, name, id) {
  const pages = (await core("GET", at + "/ui/pages")).json || [],
    web = pages.flatMap((p) => p.items || []).find((it) => it.type === "webview");
  if (web) {
    const ours = web.webview && web.webview.webview_id === id("pc_trackpad");
    return {
      ok: true,
      said: ours
        ? `${name} has the trackpad already, so no page was added.`
        : `${name} already shows another web view, and an activity can only have one: no page was added.`,
    };
  }
  await uploadIcons(cfg.opt.theme);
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
      command: command(id, c),
      location: { x, y: 11 },
      size: { width: 1, height: 1 },
    })),
  ];
  const r = await core("POST", at + "/ui/pages", { body: { name: "Trackpad", grid: { width: 4, height: 12 }, items } });
  if (!ok(r) || !r.json || !r.json.page_id)
    return {
      ok: false,
      said: `The remote didn't accept the page for ${name} (${r.status}). The setup guide on GitHub shows how to build it by hand.`,
    };
  await core("PATCH", at + "/ui/pages", { body: { page_order: [r.json.page_id, ...pages.map((p) => p.page_id)] } }); // first; if refused it stays last
  return { ok: true, said: `${name} has a new first page, Trackpad.` };
}
const putButton = async (at, id, button, press, name) =>
  ok(await core("PATCH", at + "/buttons/" + button, { body: { [press]: command(id, name) } }));
const delButton = async (at, button, press) => ok(await core("DELETE", at + "/buttons/" + button + "/" + press));
// All buttons of an activity: { HOME: { short_press, long_press } … }, or null if it can't be read.
async function mapping(at) {
  const r = await core("GET", at),
    all = ((r.json || {}).options || {}).button_mapping;
  return ok(r) && Array.isArray(all) ? Object.fromEntries(all.filter((x) => x && x.button).map((x) => [x.button, x])) : null;
}
// The command of PC Buttons on a press of a button, or null when it does something else or nothing.
const ourCommand = (press) =>
  (press && String(press.entity_id).startsWith(DRIVER_ID + ".") && press.params && press.params.command) || null;
// For the setup: which buttons do our jobs in this activity (null: none does), and which do something else.
async function buttonsNow(activity) {
  const now = await mapping("/activities/" + enc(activity));
  if (!now) return null;
  const has = Object.fromEntries(
      Object.entries(ROLES).map(([role, { commands }]) => [
        role,
        buttonsFor(role).find((b) => now[b] && ourCommand(now[b].short_press) === commands[0]) || NONE,
      ]),
    ),
    taken = Object.keys(now).filter((b) => ["short_press", "long_press", "double_press"].some((p) => now[b][p] && !ourCommand(now[b][p])));
  return { has: Object.values(has).some((b) => b !== NONE) ? has : null, taken };
}
// Puts the chosen jobs on their buttons, and takes them off the ones that had them before.
async function setButtons(at, id, want) {
  const now = (await mapping(at)) || {},
    chosen = Object.values(want);
  let all = true;
  const freed = [];
  for (const [role, { commands }] of Object.entries(ROLES)) {
    for (const [b, m] of Object.entries(now)) {
      if (chosen.includes(b) || ourCommand(m.short_press) !== commands[0]) continue;
      all = (await delButton(at, b, "short_press")) && all;
      if (ourCommand(m.long_press) === commands[1]) all = (await delButton(at, b, "long_press")) && all;
      freed.push(NAMES[b] || b);
    }
    if (want[role] === NONE) continue;
    all = (await putButton(at, id, want[role], "short_press", commands[0])) && all;
    all = (await putButton(at, id, want[role], "long_press", commands[1])) && all;
  }
  const said = Object.entries(ROLES).filter(([role]) => want[role] !== NONE);
  return (
    (said.length ? "\n\n" + said.map(([role, { ask }]) => `${ask}: ${NAMES[want[role]]}`).join("\n") : "") +
    (freed.length ? `\n\nFree again: ${listed(freed)}.` : "") +
    (all ? "" : "\n\nSome of the buttons could not be set.")
  );
}
// Buttons that do nothing in this activity get the obvious key. One that does anything at all is left alone.
async function fillButtons(at, id) {
  const now = await mapping(at);
  if (!now) return "";
  const filled = [];
  for (const [b, [name, word]] of Object.entries(FILL_BUTTONS)) {
    const m = now[b];
    if (m && (m.short_press || m.long_press || m.double_press)) continue;
    if (await putButton(at, id, b, "short_press", name)) filled.push(word);
  }
  if (!filled.length) return "";
  return `\n\nNow also for the computer: ${listed([...new Set(filled)])}.`;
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
      said = await addPage(job.activity, job.buttons && roles.read(job.buttons), job.fill === true);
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
module.exports = { buttonsNow, activities, nameOf, themeIcons, pagesJob, pageJob };
