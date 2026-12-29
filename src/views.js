"use strict";
// The integration's web views and log sensor, as the remote sees them.
const uc = require("@unfoldedcircle/integration-api");
const driver = require("./api");
const { cfg } = require("./config");
const { evlog, evText } = require("./log");
const { core } = require("./remote-api");

const PAGE_PORT = 10778;
const PAGE_HOST = "127.0.0.1";
// Firmware 2.15 lets a full-screen web page have the HOME button (press and hold HOME still goes
// home). Older firmware has HOME fixed, so it's only handed over once the firmware is known to be new enough.
let homeToPage = false;
const HOME_BUTTON = { HOME: { action: "key", key: "BrowserHome" } };
const ROUND_BUTTON = { RECORD: { action: "key", key: "MediaRecord" } };
// The button that opens and closes the keyboard in full screen, as chosen in the setup. With the round one, HOME stays with the remote.
const keyboardButton = () => (cfg.kb_button === "round" ? ROUND_BUTTON : homeToPage ? HOME_BUTTON : {});
function verAtLeast(v, min) {
  const a = String(v || "")
      .split(/[.-]/)
      .map((x) => parseInt(x, 10) || 0),
    b = min.split(".").map(Number);
  for (let i = 0; i < b.length; i++) {
    if ((a[i] || 0) !== b[i]) return (a[i] || 0) > b[i];
  }
  return true;
}
function renewViews() {
  driver.updateAvailableEntity(webviewEntity());
  driver.updateAvailableEntity(keyboardEntity());
}
async function checkFirmware() {
  try {
    const r = await core("GET", "/pub/version");
    const os = r.json && (r.json.os || r.json.version);
    if (!os) {
      evlog("firmware version unknown (" + r.status + "), HOME stays with the remote");
      return;
    }
    const want = verAtLeast(os, "2.15.0");
    if (want !== homeToPage) {
      homeToPage = want;
      renewViews();
    }
    evlog("firmware", os + (homeToPage ? ": HOME goes to the page" : ": HOME stays with the remote"));
  } catch (e) {
    evlog("firmware check failed:", e.message);
  }
}

function keyboardEntity() {
  return new uc.Webview(
    "pc_keyboard",
    { en: "PC Keyboard" },
    {
      icon: "uc:keyboard",
      attributes: { state: "ON" },
      options: {
        url: `http://${PAGE_HOST}:${PAGE_PORT}/type`,
        cookies: [{ name: "tpk", value: cfg.page_token, http_only: true, path: "/" }],
        background_color: "#0B0D12",
        zoom: 100,
        show_navigation: false,
        buttons: {
          DPAD_MIDDLE: { action: "function", function: "focus_next" },
          CHANNEL_UP: { action: "key", key: "ChannelUp" }, // CH+ / CH−: click, drag or scroll
          CHANNEL_DOWN: { action: "key", key: "ChannelDown" },
          VOLUME_UP: { action: "pass" },
          VOLUME_DOWN: { action: "pass" },
          MUTE: { action: "pass" },
          ...keyboardButton(),
        },
      },
    },
  );
}

function webviewEntity() {
  return new uc.Webview(
    "pc_trackpad",
    { en: "PC Trackpad" },
    {
      icon: "uc:mouse",
      attributes: { state: "ON" },
      options: {
        url: `http://${PAGE_HOST}:${PAGE_PORT}/`,
        cookies: [{ name: "tpk", value: cfg.page_token, http_only: true, path: "/" }],
        background_color: "#0B0D12",
        zoom: 100,
        show_navigation: false,
        // Full screen only (the activity's own button mapping applies in the panel): BACK keeps
        // its default of closing the full-screen view, volume stays with the AV receiver.
        buttons: {
          DPAD_MIDDLE: { action: "function", function: "focus_next" },
          CHANNEL_UP: { action: "key", key: "ChannelUp" }, // CH+ / CH−: click, drag or scroll
          CHANNEL_DOWN: { action: "key", key: "ChannelDown" },
          VOLUME_UP: { action: "pass" },
          VOLUME_DOWN: { action: "pass" },
          MUTE: { action: "pass" },
          ...keyboardButton(),
        },
      },
    },
  );
}

// Entity ids are kept from 1.6.x (pc_lab_*), so remotes that already have them keep them.
function infoEntities() {
  return [
    new uc.Sensor(
      "pc_lab_log",
      { en: "PC Trackpad log" },
      {
        deviceClass: uc.SensorDeviceClasses.Custom,
        attributes: { [uc.SensorAttributes.State]: "ON", [uc.SensorAttributes.Value]: evText().join(" | ") || "-" },
      },
    ),
  ];
}
// Opens the full-screen typing page, where the remote shows its own keyboard.
const KB_ENTITY = "pc_trackpad.main.pc_keyboard";
async function openView(entity) {
  try {
    const r = await core("PUT", "/entities/" + encodeURIComponent(entity) + "/command", { body: { cmd_id: "webview.open" } });
    evlog("open", entity.split(".").pop(), "->", r.status);
  } catch (e) {
    evlog("open", entity.split(".").pop(), "failed:", e.message);
  }
}
// what: the one thing it is opened for ("type", "settings", "apps"), after which the page closes itself, or "full" to stay
const VIEWS = ["type", "settings", "full", "apps"];
let wantView = null;
const openKeyboard = (what) => {
  wantView = VIEWS.includes(what) ? { what, at: Date.now() } : null;
  return openView(KB_ENTITY);
};

const wanted = () => {
  const w = wantView;
  wantView = null;
  return w && Date.now() - w.at < 15000 ? w.what : null;
};
module.exports = { PAGE_PORT, webviewEntity, keyboardEntity, infoEntities, renewViews, checkFirmware, openKeyboard, wanted };
