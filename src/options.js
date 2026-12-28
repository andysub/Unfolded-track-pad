"use strict";
// What can be set on the remote's settings screen, and the quick keys to choose from.
// The first value is the default; anything else a page sends is refused.
const OPTIONS = {
  theme: ["classic", "fire", "miami", "terminal"],
  system: ["windows", "mac"],
  link: ["bluetooth", "wifi"],                                  // wifi: through the PC helper, else Bluetooth
  start: ["last", "pointer", "swipe", "circle"],
  hold: ["normal", "off", "short", "long"],
  effects: ["on", "off"],
  scroll: ["normal", "reversed"],
  scrollspeed: [3, 1, 2, 4, 5],
  glide: ["off", "on"],                                         // scrolling runs on for a moment after the finger has left
  ch: ["clicks", "swapped", "scroll"],
  strip: ["right", "left", "off"],
  menu: ["on", "off"],                                          // Copy, Cut, Paste … after a drag
  kb: ["remote", "sideways"],
  kbpop: ["off", "on"],                                         // opens by itself after a click into a text field
  quickrow: ["off", "on"],                                      // a row of six keys of your choice above the buttons
  kbflip: ["no", "yes"],                                        // which way the remote is turned for it
};
// Plain words only: the remote's font has few symbols and shows a box for the others.
// id: [on the button, in the list] and the same for a Mac where it differs; null = not on a Mac
const QUICK = {
  ESC: ["Esc", "Escape"], TAB: ["Tab", "Tab"], START: ["Win", "Start menu", "Search", "Spotlight"],
  ALTTAB: ["Alt Tab", "Switch app", "Cmd Tab", "Switch app"], COPY: ["Copy", "Copy"], PASTE: ["Paste", "Paste"],
  CUT: ["Cut", "Cut"], UNDO: ["Undo", "Undo"], SELECTALL: ["All", "Select all"], FIND: ["Find", "Find"], SAVE: ["Save", "Save"],
  DELETE: ["Del", "Delete"], BACKNAV: ["Back", "Back"], FWDNAV: ["Forward", "Forward"], REFRESH: ["Reload", "Reload"],
  NEXTTAB: ["Next tab", "Next tab"], NEWTAB: ["New tab", "New tab"], CLOSETAB: ["Close tab", "Close tab"],
  PLAYPAUSE: ["Play", "Play / pause"], SPACE: ["Space", "Space"], DESKTOP: ["Desktop", "Show desktop"],
  TASKVIEW: ["Tasks", "Task view", "Mission", "Mission Control"], FULLSCREEN: ["F11", "Full screen (F11)", null],
  CLOSEAPP: ["Close", "Close app"], RCLICK: ["Right", "Right-click"],
};
const QUICK_DEFAULT = ["TAB", "PASTE", "ALTTAB", "DESKTOP", "NEXTTAB", "REFRESH"];
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

// Saved options, with the default for everything missing or no longer allowed.
function read(saved) {
  const o = {}, s = saved && typeof saved === "object" ? saved : {};
  for (const [k, v] of Object.entries(OPTIONS)) o[k] = v.includes(s[k]) ? s[k] : v[0];
  o.quick = QUICK_DEFAULT.map((d, i) => (Array.isArray(s.quick) && has(QUICK, s.quick[i]) ? s.quick[i] : d));
  return o;
}
// Returns the options with one of them changed, or null if that isn't allowed.
function change(opt, k, v) {
  if (k === "quick") {
    if (!v || !Number.isInteger(v.at) || v.at < 0 || v.at >= QUICK_DEFAULT.length || typeof v.id !== "string" || !has(QUICK, v.id)) return null;
    const quick = [...opt.quick], old = quick.indexOf(v.id);
    if (old >= 0) quick[old] = quick[v.at];                    // already on another button: the two swap places
    quick[v.at] = v.id; return { ...opt, quick };
  }
  return typeof k === "string" && has(OPTIONS, k) && OPTIONS[k].includes(v) ? { ...opt, [k]: v } : null;
}
function quickKeys(system) {
  const mac = system === "mac";
  return Object.entries(QUICK).filter(([, q]) => !(mac && q[2] === null)).map(([id, q]) => ({ id, short: (mac && q[2]) || q[0], name: (mac && q[3]) || q[1] }));
}
module.exports = { OPTIONS, QUICK_DEFAULT, read, change, quickKeys };
