"use strict";
// Battery and, where the firmware shows it, the temperature: when a page opens and closes, and every
// 5 minutes while it is being used (not while the page just sits open on the dock), to see what using the trackpad costs. What the remote refuses is not asked again.
const fs = require("fs");
const path = require("path");
const { evlog } = require("./log");
const { core } = require("./remote-api");
const { clients } = require("./clients");

const health = { at: 0, used: 0, battery: true },
  HEALTH_MS = Number(process.env.HEALTH_MS) || 5 * 60000;
function temperature() {
  const base = "/sys/class/thermal";
  let max = null;
  try {
    for (const z of fs.readdirSync(base)) {
      if (!z.startsWith("thermal_zone")) continue;
      try {
        const t = Number(fs.readFileSync(path.join(base, z, "temp"), "utf8")) / 1000;
        if (t > 0 && t < 150 && (max === null || t > max)) max = t;
      } catch (_) {}
    }
  } catch (_) {}
  return max;
}
async function logHealth(minGap) {
  if (Date.now() - health.at < minGap) return;
  health.at = Date.now();
  const parts = [],
    t = temperature();
  if (health.battery) {
    try {
      const r = await core("GET", "/system/power/battery");
      if (r.status === 200 && r.json && Number.isFinite(r.json.capacity))
        parts.push("battery " + r.json.capacity + "%" + (r.json.status ? " " + String(r.json.status).toLowerCase() : ""));
      else if (r.status >= 400 && r.status < 500) {
        health.battery = false;
        parts.push("battery level not available (" + r.status + ")");
      }
    } catch (_) {}
  }
  if (t !== null) parts.push("chip " + Math.round(t) + " C");
  if (parts.length) evlog("health:", parts.join(", "));
}
setInterval(() => {
  if (clients.size && health.used > health.at) logHealth(HEALTH_MS * 0.98);
}, HEALTH_MS / 10).unref();

module.exports = { health, logHealth };
