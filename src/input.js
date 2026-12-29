"use strict";
// What the pages can ask for beyond single keys: key combinations, clicks with keys held, a web search, and text.
const { textToCommands } = require("./keymap");
const wifiLink = require("./wifi");
const { cfg } = require("./config");
const { evlog } = require("./log");
const { ACTIONS, MAC } = require("./actions");
const { toPages } = require("./clients");
const { hid, viaWifi, fineScroll, overWifi } = require("./hid");
const helper = require("./helper");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Ctrl, Alt, Win or Shift with one other key, from the sideways keyboard: k is a character or the name of an action that is a single key.
const MODS = { CTRL: "LCTRL", ALT: "LALT", WIN: "LGUI", SHIFT: "LSHIFT" },
  own = (o, k) => typeof k === "string" && Object.prototype.hasOwnProperty.call(o, k);
function modsOf(mod) {
  const l = String(mod).split("+");
  return l.length <= 4 && new Set(l).size === l.length && l.every((m) => own(MODS, m)) ? l : null;
}
// A click with keys held. The remote's Bluetooth only takes them with other keys, and a plain click instead would undo a selection: so not at all.
async function heldClick(mods, button) {
  const t0 = performance.now();
  const what = wifiLink.line(mods.map((m) => MODS[m]).join("+") + "+" + button),
    r = fineScroll() ? await overWifi(what) : "none";
  evlog(
    "click with",
    mods.join("+") + ":",
    r === "none" ? "not possible without Wi-Fi and a new helper" : r,
    r === "ok" ? Math.round(performance.now() - t0) + " ms" : "",
  );
  if (r === "none" || r === "blocked") toPages({ t: "blocked", why: r === "none" ? "click" : undefined });
}
// Searches the web for what is selected: copy, new tab, paste, Enter. Elsewhere than in a browser that would do damage (in Word it
// would replace the selection), so the helper has to say that one is in front, and then that the new tab waits for an address.
const BROWSER = /^(chrome|chromium|msedge|firefox|brave|opera|vivaldi|librewolf|waterfox|zen)$/i;
async function searchSelection() {
  const key = (n) => hid.send((cfg.opt.system === "mac" && MAC[n]) || ACTIONS[n]),
    t0 = Date.now();
  const stop = (why) => {
    evlog("search: stopped,", why);
    toPages({ t: "nosearch" });
  };
  if (!helper.present() || !helper.field || !BROWSER.test(helper.field.proc)) return stop("no browser in front");
  await key("COPY");
  await sleep(150);
  const t1 = Date.now();
  await key("NEWTAB");
  while (!(helper.field.at >= t1 && helper.field.editable)) {
    if (Date.now() - t1 > 2000) return stop("the new tab didn't take the cursor");
    await sleep(30);
  }
  if (!BROWSER.test(helper.field.proc) || helper.field.password) return stop("something else has the cursor");
  await sleep(60);
  await key("PASTE");
  await sleep(100);
  await key("ENTER");
  evlog("search: done in", Date.now() - t0, "ms");
}
function combo(mod, k) {
  const mods = modsOf(mod);
  if (!mods || typeof k !== "string") return;
  const c = own(ACTIONS, k) ? ACTIONS[k] : [...k].length === 1 ? textToCommands(k.toLowerCase(), cfg.layout).cmds : [],
    one = Array.isArray(c) ? (c.length === 1 ? c[0] : "") : c;
  if (/^KEY_\w+$/.test(one)) hid.type([mods.map((m) => MODS[m]).join("+") + "+" + one]);
}
// The layout, with the symbols it can type, for the sideways keyboard.
const SYMBOLS = "!@#$%^&*()-_=+[]{}\\|;:'\"<>/?`~\u00a3\u20ac\u00a7\u00b0";
const can = (s) => [...s].filter((c) => !textToCommands(c, cfg.layout).skipped).join("");
const layoutMsg = () => ({
  t: "layout",
  v: cfg.layout,
  sym: can(SYMBOLS),
  caps: can("\u00c4\u00d6\u00dc\u00c9\u00c8\u00c0\u00c7\u00d9\u00d1\u00d2\u00cc\u00c5\u00d8\u00c6"),
});
// Text from the page, as keys of the layout or, over Wi-Fi, every character as itself.
function text(ws, s) {
  if (viaWifi()) {
    // every character as itself, whatever the layout
    hid.type(
      [...s].map((c) => {
        const k = textToCommands(c, cfg.layout).cmds;
        return /[ \n\t]/.test(c) ? k[0] : { u: c, cmds: k };
      }),
    );
    return;
  }
  const { cmds, skipped, skippedChars } = textToCommands(s, cfg.layout);
  hid.type(cmds);
  if (skipped) {
    ws.send(JSON.stringify({ t: "skipped", n: skipped }));
    // the code points show which character the keyboard really sent (e.g. an unusual space)
    evlog(
      "skipped in",
      cfg.layout.toUpperCase() + ":",
      [...new Set(skippedChars)]
        .slice(0, 6)
        .map((c) => "U+" + c.codePointAt(0).toString(16).toUpperCase().padStart(4, "0"))
        .join(" "),
    );
  }
}
// text removed from the box: one Backspace for each character that really reached the PC
const erase = (s) => hid.type(Array(viaWifi() ? [...s].length : textToCommands(s, cfg.layout).typed).fill(ACTIONS.BACKSPACE));
module.exports = { own, modsOf, heldClick, searchSelection, combo, layoutMsg, text, erase };
