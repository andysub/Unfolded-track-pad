"use strict";
// The setup in the web configurator.
const uc = require("@unfoldedcircle/integration-api");
const { LAYOUTS, LAYOUT_NAMES } = require("./keymap");
const options = require("./options");
const { cfg, save, noBluetooth } = require("./config");
const { core, findCoreHost, createApiKey } = require("./remote-api");
const { LOG } = require("./log");
const { activities, nameOf, pageJob, buttonsNow } = require("./pages");
const { renewViews } = require("./views");
const roles = require("./roles");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Set by the driver: what to do once the computer, system and layout are chosen (offer the entities, tell open pages).
let applied = () => {};
// PIN (only the first time, or to replace the key) -> which computer -> how to go on. The first screen is
// fixed in driver.json; what can go wrong is asked again instead of ending the setup.
const text = (en) => ({ label: { value: { en } } });
const list = (value, items) => ({ dropdown: { value, items: items.map(([id, en]) => ({ id, label: { en } })) } });
let step = null,
  fresh = false;
function askPin(why) {
  step = "pin";
  return new uc.RequestUserInput({ en: "Web configurator PIN" }, [
    { id: "info", label: { en: "PIN needed" }, field: text(why) },
    { id: "pin", label: { en: "Web configurator PIN" }, field: { password: { value: "" } } },
  ]);
}
async function usePin(pin) {
  if (!pin) return askPin("The integration needs the PIN once, to create its own key. It doesn't keep the PIN.");
  const found = await findCoreHost(pin);
  if (!found.host) {
    if (found.refused) return askPin("The remote didn't accept that PIN. It's the one you sign in to the web configurator with.");
    LOG("Core API not reachable");
    return new uc.SetupError("CONNECTION_REFUSED");
  }
  cfg.core_host = found.host;
  cfg.api_key = await createApiKey(pin);
  save();
  // A new key may need approving on the remote first: wait up to 90 s for it to work.
  for (let i = 0; !(await keyWorks()); i++) {
    if (i === 44) {
      LOG("API key not approved");
      return new uc.SetupError("AUTHORIZATION_ERROR");
    }
    await sleep(2000);
  }
  LOG("API key active");
  return choosePc();
}
async function keyWorks() {
  if (!cfg.api_key) return false;
  try {
    const r = await core("GET", "/remotes?kind=BT&limit=100");
    return r.status !== 401 && r.status !== 403;
  } catch (_) {
    return false;
  }
}
// The Bluetooth profiles on the remote: [{ id, name, connected }], or null if it won't say.
async function bluetoothPcs() {
  try {
    const r = await core("GET", "/remotes?kind=BT&limit=100");
    if (r.status !== 200 || !Array.isArray(r.json)) return null;
    const pcs = [];
    for (const { entity_id: id } of r.json) {
      if (typeof id !== "string") continue;
      const e = (await core("GET", "/entities/" + encodeURIComponent(id))).json || {},
        n = e.name;
      pcs.push({
        id,
        name: (typeof n === "string" ? n : n && (n.en || Object.values(n)[0])) || id,
        connected: !!(e.attributes && e.attributes.connected),
      });
    }
    return pcs;
  } catch (_) {
    return null;
  }
}
// A first guess at the keyboard from the remote's own country setting.
const COUNTRY = { GB: "uk", IE: "uk", DE: "de", AT: "de", CH: "ch", FR: "fr", ES: "es", IT: "it", SE: "se", FI: "se", NO: "no", DK: "dk" };
async function guessLayout() {
  try {
    const r = await core("GET", "/cfg/localization");
    return COUNTRY[String((r.json || {}).country_code).toUpperCase()] || "us";
  } catch (_) {
    return "us";
  }
}
async function choosePc(only) {
  const pcs = await bluetoothPcs(),
    without = pcs && !pcs.length && (only || (noBluetooth() && !fresh));
  if (pcs && !pcs.length && !without) {
    step = "pair";
    return new uc.RequestUserInput({ en: "Pair your computer first" }, [
      {
        id: "pair",
        label: { en: "No computer is paired yet" },
        field: text(
          "1. In another tab, open this web configurator, go to Remotes and click the plus under Bluetooth. Give it a name, keep the Default profile and click Start pairing.\n" +
            "2. On the computer, open the Bluetooth settings, add a device and pick the name shown by the remote.\n3. The computer shows a PIN: enter it where the remote asks for it.\n\n" +
            "Then continue here: the computer will be in the list. More help: the README, under Pair the PC over Bluetooth.",
        ),
      },
      {
        id: "how",
        label: { en: "Continue" },
        field: list("paired", [
          ["paired", "The computer is paired"],
          ["wifi", "Without Bluetooth: only Wi-Fi, for a Windows PC with the helper"],
        ]),
      },
    ]);
  }
  if (fresh) cfg.layout = await guessLayout();
  step = "choose";
  const pick = pcs && (pcs.find((p) => p.id === cfg.bt_entity && (p.connected || !fresh)) || pcs.find((p) => p.connected) || pcs[0]);
  return new uc.RequestUserInput({ en: "Your computer" }, [
    without
      ? { id: "bt_entity", label: { en: "Computer" }, field: list("none", [["none", "A Windows PC over Wi-Fi, without Bluetooth"]]) }
      : pcs
        ? {
            id: "bt_entity",
            label: { en: "Computer" },
            field: list(
              pick.id,
              pcs.map((p) => [p.id, p.name + (p.connected ? " (connected)" : " (not connected now)")]),
            ),
          }
        : { id: "bt_entity", label: { en: "Bluetooth profile entity" }, field: { text: { value: cfg.bt_entity } } },
    {
      id: "system",
      label: { en: "It runs" },
      field: list(cfg.opt.system, [
        ["windows", "Windows, or another system with Ctrl shortcuts"],
        ["mac", "macOS"],
      ]),
    },
    { id: "layout", label: { en: "Keyboard layout chosen on the computer" }, field: list(cfg.layout, Object.entries(LAYOUT_NAMES)) },
  ]);
}
// Offers to build the page. Skipped when the remote has no activity to put it in.
async function askPage() {
  let acts = [];
  try {
    acts = await activities();
  } catch (_) {}
  if (!acts.length) return lastScreen("");
  step = "page";
  return new uc.RequestUserInput({ en: "Trackpad page" }, [
    {
      id: "info",
      label: { en: "A ready-made page" },
      field: text(
        "The integration can add a page to one of your activities: the trackpad, and four buttons under it for the keyboard, switching apps, the desktop and the task view. " +
          "It becomes the first page, and the activity gets the entities it needs. Nothing else on your pages changes. If the activity has the trackpad already, choose it here to change its buttons.",
      ),
    },
    {
      id: "activity",
      label: { en: "Add the page to" },
      field: list("none", [["none", "No activity: I'll build it myself"], ...acts.map((a) => [a.entity_id, nameOf(a.name, a.entity_id)])]),
    },
  ]);
}
// Which button does what. One question each, so any of them can be left out.
let asked = null; // { activity, known } of this screen
async function askButtons(activity, picked, problem) {
  let known = null;
  if (activity) known = asked && asked.activity === activity && picked ? asked.known : await buttonsNow(activity).catch(() => null);
  asked = { activity, known };
  step = "buttons";
  const now = picked || (known && known.has) || roles.read(cfg.buttons),
    name = (b) => roles.NAMES[b] + (known && known.taken.includes(b) ? " \u2013 has another job now, which this replaces" : "");
  return new uc.RequestUserInput({ en: "Buttons" }, [
    {
      id: "info",
      label: { en: problem ? "Please change this" : "Buttons on the remote" },
      field: text(
        (problem ? problem + "\n\n" : "") +
          (activity
            ? "Choose a button for each, or None. They work in this activity and in full screen."
            : "Choose a button for each, or None. Without an activity, this is for the full screen only."),
      ),
    },
    ...Object.entries(roles.ROLES).map(([role, { ask }]) => ({
      id: role,
      label: { en: ask },
      field: list(now[role], [[roles.NONE, "None"], ...roles.buttonsFor(role).map((b) => [b, name(b)])]),
    })),
    ...(activity
      ? [
          {
            id: "fill",
            label: { en: "Buttons without a job" },
            field: list((picked && picked.fill) || (known && known.has ? "no" : "yes"), [
              ["yes", "Use them for the computer (arrows, OK, BACK, volume, play)"],
              ["no", "Leave them empty"],
            ]),
          },
        ]
      : []),
  ]);
}
function lastScreen(page) {
  step = "done";
  const mac = cfg.opt.system === "mac";
  return new uc.RequestUserInput({ en: "Almost done" }, [
    {
      id: "next",
      label: { en: "What to do next" },
      field: text(
        page
          ? page + "\n\nOn the next screen, add the other entities you want, such as PC Scroll for the touch slider."
          : "1. Add the entities PC Trackpad, PC Keyboard and PC Buttons on the next screen.\n2. Put a web view widget of PC Trackpad on a page of your activity, 4 wide and as tall as you like.\n" +
              "3. The setup guide shows a good layout, and the commands for the buttons. Or run this setup again and let it build the page.",
      ),
    },
    ...(mac
      ? []
      : [
          {
            id: "helper",
            label: {
              en: noBluetooth()
                ? "Now install the Windows helper, and allow Wi-Fi when it asks"
                : "Optional: the Windows helper, for dragging, one-tap typing and Wi-Fi",
            },
            field: text(
              "Download pc-trackpad-helper.zip from the project's Releases page, unzip it and open Install.cmd. It asks for this remote's address and this code:\n\n" +
                cfg.agent_token +
                "-" +
                cfg.wifi_key +
                "\n\nThe helper reports which control has the focus and holds the left or right mouse button while you drag. It can open the apps you pinned to the taskbar and put the PC to sleep. It never reads what you type. " +
                "If you allow it on the PC, it also moves the pointer and types for you, over Wi-Fi instead of Bluetooth. Everything between the two is encrypted with this code, so keep it to yourself.",
            ),
          },
        ]),
  ]);
}
// The answers to the screens above, each returning the next screen.
async function begin(v) {
  fresh = !cfg.api_key;
  step = null;
  const pin = String(v.pin || "").trim();
  if (pin || !cfg.api_key) return usePin(pin);
  if (await keyWorks()) return choosePc();
  return askPin("The key of this integration no longer works. Enter the PIN to create a new one.");
}
function pcChosen(v) {
  const ent = String(v.bt_entity || "").trim();
  if (ent) cfg.bt_entity = ent;
  if (Object.prototype.hasOwnProperty.call(LAYOUTS, v.layout)) cfg.layout = v.layout;
  cfg.opt = options.change(cfg.opt, "system", noBluetooth() ? "windows" : v.system) || cfg.opt;
  if (noBluetooth()) cfg.opt.link = "wifi";
  save();
  fresh = false;
  applied();
  return askPage();
}
const pageChosen = (v) => askButtons(typeof v.activity === "string" && v.activity !== "none" ? v.activity : null);
async function buttonsChosen(v) {
  const { activity } = asked,
    want = roles.read(v),
    used = Object.values(want).filter((b) => b !== roles.NONE),
    twice = used.find((b, i) => used.indexOf(b) !== i);
  if (twice)
    return askButtons(activity, { ...want, fill: v.fill }, `${roles.NAMES[twice]} is chosen twice. Each button can only do one of these.`);
  cfg.buttons = want;
  if (activity) cfg.page_job = { activity, buttons: want, fill: v.fill === "yes" };
  save();
  renewViews();
  if (!activity) return lastScreen("");
  return lastScreen((await pageJob()) || "Your page is added as soon as this setup is finished. Open the activity to see it.");
}
function finish() {
  if (cfg.page_job) setTimeout(pageJob, 1500).unref();
  return new uc.SetupComplete();
}
const ANSWERS = {
  pin: (v) => usePin(String(v.pin || "").trim()),
  pair: (v) => choosePc(v.how === "wifi"),
  choose: pcChosen,
  page: pageChosen,
  buttons: buttonsChosen,
};
async function setupHandler(msg) {
  try {
    if (msg instanceof uc.DriverSetupRequest) return await begin(msg.setupData || {});
    if (msg instanceof uc.UserDataResponse) return await (ANSWERS[step] || finish)(msg.inputValues || {});
    step = null;
    return new uc.SetupError();
  } catch (e) {
    LOG("setup failed:", e.message);
    return new uc.SetupError(/PIN|key/i.test(e.message) ? "AUTHORIZATION_ERROR" : "OTHER");
  }
}
module.exports = { setupHandler, whenApplied: (fn) => (applied = fn) };
