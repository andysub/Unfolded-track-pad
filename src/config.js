"use strict";
// What the integration remembers between starts: its key for the remote, the chosen computer, the settings.
// One object, cfg, shared by every module. Call save() after changing it.
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const options = require("./options");

const cfg = { api_key: "", bt_entity: "uc_bt.main.profile1", core_host: "", page_token: "", layout: "uk", speed: 3, opt: options.read() };
let dir = () => ".";
const file = () => path.join(dir(), "pc_trackpad.json");
// configDir: a function that gives the folder the remote lets the integration write to
function load(configDir) {
  dir = configDir;
  try {
    Object.assign(cfg, JSON.parse(fs.readFileSync(file(), "utf8")));
  } catch (_) {}
  cfg.opt = options.read(cfg.opt);
  // settings of the removed test labs (1.6.x)
  if ("labs" in cfg || "kb_autopop" in cfg) {
    delete cfg.labs;
    delete cfg.kb_autopop;
    save();
  }
  if (!cfg.page_token) {
    cfg.page_token = crypto.randomBytes(18).toString("hex");
    save();
  }
  // A separate, low-privilege token for the optional PC helper: it can report the PC's focused
  // control, learn when to hold the left button for a drag, and read the log (/log), never type or open anything.
  if (!cfg.agent_token) {
    cfg.agent_token = crypto.randomBytes(12).toString("hex");
    save();
  }
  // The key for the Wi-Fi way to the PC, which can move the pointer and type. Shown in the setup only, never sent or logged.
  if (!/^[0-9a-f]{32}$/.test(cfg.wifi_key || "")) {
    cfg.wifi_key = crypto.randomBytes(16).toString("hex");
    save();
  }
}
function save() {
  try {
    fs.writeFileSync(file(), JSON.stringify(cfg));
  } catch (e) {
    console.log(new Date().toISOString(), "[pc-trackpad] save failed", e.message);
  }
}
const noBluetooth = () => cfg.bt_entity === "none"; // set up for Wi-Fi only
module.exports = { cfg, load, save, noBluetooth, dir: () => dir() };
