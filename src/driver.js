"use strict";
// PC Trackpad - Unfolded Circle custom integration
// Serves a trackpad page (shown in a web view on the remote) and turns it into mouse moves, clicks, scrolling and keys for a PC paired
// with the remote over Bluetooth, or through a helper on the PC. This file only puts the parts together: CONTRIBUTING.md lists them.
const path = require("path");
const uc = require("@unfoldedcircle/integration-api");
const driver = require("./api");
const config = require("./config");
const { cfg } = config;
const log = require("./log");
const { LOG, evlog, loadLog } = log;
const { clients, toPages } = require("./clients");
const { hid, refreshStatus } = require("./hid");
const pc = require("./pc");
const { pageJob } = require("./pages");
const setup = require("./setup");
const slider = require("./slider");
const spell = require("./spelling");
const { health } = require("./health");
const { layoutMsg } = require("./input");
const views = require("./views");
const { server, VERSION, optState, whenTaken } = require("./page-server");

// One slip in a corner must not end everything: it is logged, and the integration carries on.
process.on("uncaughtException", (e) => {
  try {
    evlog(
      "error:",
      String((e && e.stack) || e)
        .split("\n")
        .slice(0, 2)
        .join(" ")
        .slice(0, 300),
    );
  } catch (_) {}
  LOG("uncaught", e);
});
process.on("unhandledRejection", (e) => {
  try {
    evlog("error:", String((e && e.message) || e).slice(0, 300));
  } catch (_) {}
  LOG("unhandled", e);
});
const buttons = require("./buttons")({ hid, clients, openKeyboard: views.openKeyboard, pc, used: () => (health.used = Date.now()) });
whenTaken(buttons.taken);
pc.changed = () => driver.updateAvailableEntity(buttons.entity());
function addEntities() {
  driver.addAvailableEntity(views.webviewEntity());
  driver.addAvailableEntity(views.keyboardEntity());
  for (const e of [buttons.entity(), ...slider.entities(), ...views.infoEntities()]) driver.addAvailableEntity(e);
}
log.onLine((text) => driver.updateEntityAttributes("pc_lab_log", { [uc.SensorAttributes.State]: "ON", [uc.SensorAttributes.Value]: text }));
setup.whenApplied(() => {
  driver.clearAvailableEntities();
  addEntities();
  refreshStatus();
  toPages(layoutMsg());
  toPages(optState());
  spell.tell();
});
config.load(() => driver.getConfigDirPath());
spell.init();
loadLog();
driver.init(path.join(__dirname, "driver.json"), setup.setupHandler);
if (cfg.api_key) addEntities();
driver.on(uc.Events.Connect, async () => {
  await driver.setDeviceState(uc.DeviceStates.Connected);
  if (cfg.api_key) views.checkFirmware(); // again on every connect: the firmware may have been updated
  if (cfg.page_job) pageJob();
});
driver.on(uc.Events.Disconnect, async () => {
  await driver.setDeviceState(uc.DeviceStates.Disconnected);
});
evlog("started", VERSION);
server.listen(views.PAGE_PORT, "0.0.0.0", () => LOG("trackpad page on port", views.PAGE_PORT));
