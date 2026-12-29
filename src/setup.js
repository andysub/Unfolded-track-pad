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
          "1. Open this web configurator in another tab, go to Remotes and click the plus under Bluetooth.\n" +
            "2. Give it a name, keep the Default profile and click Start pairing.\n" +
            "3. On the computer, add a Bluetooth device and pick the name the remote shows.\n" +
            "4. The computer shows a PIN. Enter it on the remote's page.\n\n" +
            "Then come back here and continue.",
        ),
      },
      {
        id: "how",
        label: { en: "Continue" },
        field: list("paired", [
          ["paired", "My computer is paired now"],
          ["wifi", "Skip Bluetooth: use a Windows PC over Wi-Fi"],
        ]),
      },
    ]);
  }
  if (fresh) cfg.layout = await guessLayout();
  step = "choose";
  const pick = pcs && (pcs.find((p) => p.id === cfg.bt_entity && (p.connected || !fresh)) || pcs.find((p) => p.connected) || pcs[0]);
  return new uc.RequestUserInput({ en: "Your computer" }, [
    without
      ? { id: "bt_entity", label: { en: "Computer" }, field: list("none", [["none", "Windows PC over Wi-Fi"]]) }
      : pcs
        ? {
            id: "bt_entity",
            label: { en: "Computer" },
            field: list(
              pick.id,
              pcs.map((p) => [p.id, p.name + (p.connected ? " (connected)" : " (not connected now)")]),
            ),
          }
        : { id: "bt_entity", label: { en: "Bluetooth device (its entity ID on the remote)" }, field: { text: { value: cfg.bt_entity } } },
    {
      id: "system",
      label: { en: "System" },
      field: list(cfg.opt.system, [
        ["windows", "Windows (or Linux)"],
        ["mac", "macOS"],
      ]),
    },
    { id: "layout", label: { en: "Keyboard layout set on the computer" }, field: list(cfg.layout, Object.entries(LAYOUT_NAMES)) },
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
      label: { en: "Add the trackpad to an activity" },
      field: text(
        "Choose an activity, and it gets a new first page with the trackpad. Your other pages stay as they are.\n\n" +
          "Has the activity got the trackpad already? Choose it to change its buttons.",
      ),
    },
    {
      id: "activity",
      label: { en: "Activity" },
      field: list("none", [["none", "None, I'll build the page myself"], ...acts.map((a) => [a.entity_id, nameOf(a.name, a.entity_id)])]),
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
    name = (b) => roles.NAMES[b] + (known && known.taken.includes(b) ? " (in use now, will be replaced)" : "");
  return new uc.RequestUserInput({ en: "Buttons" }, [
    {
      id: "info",
      label: { en: problem ? "Please change this" : "Buttons on the remote" },
      field: text(
        (problem ? problem + "\n\n" : "") +
          (activity
            ? "Choose a button for each, or None. They work on the trackpad's page and in full screen."
            : "Choose a button for each, or None. You chose no activity, so they only work in full screen."),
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
            label: { en: "Buttons that do nothing yet" },
            field: list((picked && picked.fill) || (known && known.has ? "no" : "yes"), [
              ["yes", "Use them for the computer: arrows, OK, BACK, MENU, volume and play"],
              ["no", "Leave them as they are"],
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
          ? page +
              "\n\nThe next screen lists more entities. You don't need them, except PC Scroll if you want to scroll with the touch slider."
          : "1. On the next screen, add PC Trackpad, PC Keyboard and PC Buttons.\n" +
              "2. Put a web view widget with PC Trackpad on a page of your activity.\n\n" +
              "The setup guide on GitHub shows a good layout. Or run this setup again and choose an activity: then the page is made for you.",
      ),
    },
    ...(mac
      ? []
      : [
          {
            id: "helper",
            label: {
              en: noBluetooth() ? "Next: install the PC helper" : "Optional: the PC helper for Windows",
            },
            field: text(
              (noBluetooth()
                ? "Your PC needs it, because it isn't paired over Bluetooth."
                : "It adds dragging, opening apps, sleep and wake, a keyboard that opens when you click into text, and Wi-Fi.") +
                "\n\n1. Download pc-trackpad-helper.zip from the project's Releases page on GitHub and unzip it.\n2. Open Install.cmd.\n3. Enter this remote's address and this helper code:\n\n" +
                cfg.agent_token +
                "-" +
                cfg.wifi_key +
                (noBluetooth() ? "\n4. Answer y when it asks about Wi-Fi." : "") +
                "\n\nKeep the code to yourself: it protects the connection. The helper never reads what you type.",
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
    return askButtons(activity, { ...want, fill: v.fill }, `${roles.NAMES[twice]} is chosen twice. Pick another button for one of them.`);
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
