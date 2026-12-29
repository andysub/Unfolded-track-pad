"use strict";
// Which of the remote's buttons does what: the keyboard, the left and the right click. Chosen in the setup, each on its own, or none.
const { cfg } = require("./config");

const NONE = "none";
// ask: the question in the setup. commands: of PC Buttons, for a short and a long press. key: what the full-screen page listens to.
const ROLES = {
  keyboard: { ask: "Open and close the keyboard", commands: ["KEYBOARD", "START_MENU"], key: "MediaRecord", first: "HOME" },
  left: { ask: "Left click", commands: ["LEFT_CLICK", "DRAG"], key: "ChannelUp", first: "CHANNEL_UP" },
  right: { ask: "Right click", commands: ["RIGHT_CLICK", "MIDDLE_CLICK"], key: "ChannelDown", first: "CHANNEL_DOWN" },
};
const NAMES = {
  HOME: "HOME",
  RECORD: "Round button (record)",
  CHANNEL_UP: "CH+",
  CHANNEL_DOWN: "CH\u2212",
  DPAD_MIDDLE: "OK",
  MENU: "MENU",
  STOP: "Stop",
  PREV: "Previous",
  PLAY: "Play / pause",
  NEXT: "Next",
};
// HOME can't click: in full screen the remote keeps a held HOME for itself, so there would be no dragging.
// OK can't be the keyboard's: in full screen it goes into the text box.
const buttonsFor = (role) => Object.keys(NAMES).filter((b) => b !== (role === "keyboard" ? "DPAD_MIDDLE" : "HOME"));
const allowed = (role, b) => b === NONE || buttonsFor(role).includes(b);
// What was chosen, with the default for everything missing: { keyboard: "HOME", left: "CHANNEL_UP", right: "CHANNEL_DOWN" }
function read(saved) {
  const s = saved && typeof saved === "object" ? saved : {};
  return Object.fromEntries(Object.entries(ROLES).map(([r, { first }]) => [r, allowed(r, s[r]) ? s[r] : first]));
}
// The buttons of a full-screen web view. HOME only if the firmware lets a page have it.
function forWebview(homeToPage) {
  const out = { CHANNEL_UP: { action: "pass" }, CHANNEL_DOWN: { action: "pass" } }; // not chosen: they do what they do in the activity
  for (const [role, b] of Object.entries(read(cfg.buttons))) {
    if (b === NONE || (b === "HOME" && !homeToPage)) continue;
    out[b] = { action: "key", key: b === "HOME" ? "BrowserHome" : ROLES[role].key };
  }
  return out;
}
module.exports = { NONE, ROLES, NAMES, buttonsFor, allowed, read, forWebview };
