// Typing with the remote's own keyboard (full screen).
// A chapter of the page's script: all chapters share one scope (see CONTRIBUTING.md).
// ---------------------------------------------------------------- typing (full screen)
let prev = "";
const resetField = () => {
  field.value = "";
  prev = "";
  undo = gap = null;
  doneTo = 0;
  hideChip();
  note.textContent = "";
  side.show();
};
// Clicks, arrows, Tab, app switches and so on may move the PC's cursor. The box then no longer
// matches the text in front of it, so it starts afresh and a later correction can't delete
// something in the wrong place.
function act0() {
  if (field.value || prev) resetField();
}
// After dragging with the left button something may be selected: a few buttons at the foot of the pad for it, gone with the
// next touch or key, or after a while. They only press shortcuts. Search needs a browser in front, which the helper tells.
const BROWSER = /^(chrome|chromium|msedge|firefox|brave|opera|vivaldi|librewolf|waterfox|zen)$/i;
const menu = { dx: 0, dy: 0, t: 0, timer: null, front: "" };
function menuShow() {
  const far = Math.hypot(menu.dx, menu.dy);
  if (!opts || opts.menu !== "on" || far < 25 || !settings.hidden || side.isOpen()) return;
  const all = { COPY: "Copy", CUT: "Cut", PASTE: "Paste" };
  if (dragOK && BROWSER.test(menu.front)) all.SEARCH = "Search";
  if (opts.system !== "mac") all.HISTORY = "History";
  $("sel").replaceChildren(
    ...Object.entries(all).map(([id, text]) => {
      const b = document.createElement("button");
      b.tabIndex = -1;
      b.textContent = text;
      b.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (dropT !== null) dropNow(); // the mouse button is let go first
        menuHide(text);
        if (id === "SEARCH") {
          send({ t: "search" });
          act0();
        } else act(id);
        cue(text, "", 700);
      });
      return b;
    }),
  );
  menu.t = performance.now();
  menu.far = far;
  $("sel").hidden = false;
  $("hint").hidden = true;
  clearTimeout(menu.timer);
  menu.timer = setTimeout(menuHide, 7000, "nothing, ran out");
}
function menuHide(why) {
  if ($("sel").hidden) return;
  clearTimeout(menu.timer);
  $("sel").hidden = true;
  $("hint").hidden = false;
  plog(
    `copy menu in ${menu.front || "?"} after a drag of ${Math.round(menu.far)}: ${why} after ${((performance.now() - menu.t) / 1000).toFixed(1)} s`,
  );
}
addEventListener(
  "pointerdown",
  (e) => {
    if (!e.target.closest || !e.target.closest("#sel")) menuHide("nothing, touched elsewhere");
  },
  true,
);
addEventListener("keydown", () => menuHide("nothing, a button"), true);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) menuHide("nothing, page hidden");
});
// Keys locked on the sideways keyboard with two taps. They stay for clicks and the keys below when it is closed, shown on the pad.
const locks = new Set(),
  LOCKABLE = ["UP", "DOWN", "LEFT", "RIGHT", "ENTER", "TAB", "DELETE", "BACKSPACE", "SPACE", "HOME", "END", "PGUP", "PGDN"];
const lockName = (m) => {
  const mac = opts && opts.system === "mac";
  return { CTRL: "Ctrl", SHIFT: "Shift", ALT: mac ? "Opt" : "Alt", WIN: mac ? "Cmd" : "Win" }[m];
};
function showLocks() {
  $("locks").hidden = !locks.size;
  $("locks").textContent = [...locks].map(lockName).join(" + ") + " locked \u2022 tap to end";
}
function unlock(why) {
  if (locks.size) {
    plog("lock ended by " + (why || "the page") + ": " + [...locks].join("+"));
    locks.clear();
    showLocks();
    side.build();
  }
}
$("locks").addEventListener("pointerdown", (e) => {
  e.preventDefault();
  e.stopPropagation();
  glideOff();
  unlock("the label");
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden) unlock();
}); // nobody expects it after a sleep
function act(n) {
  const mod = [...locks].join("+");
  if (mod && n.endsWith("CLICK")) send({ t: "a", n, mod });
  else if (mod && LOCKABLE.includes(n)) send({ t: "combo", mod, k: n });
  else {
    if (n === "LCLICK") {
      if (!pop.skip) pop.clicked = performance.now();
      pop.skip = false;
    }
    send({ t: "a", n });
  }
  act0();
}
// Whatever changed in the box is replayed on the PC: deletions as Backspace, new text as key
// presses. This also copes with the remote keyboard's corrections and suggestions.
// The remote's text box enters a typed space as a non-breaking space and swaps it for a normal one
// as soon as the next character follows. Both count as the same space here, so that swap no
// longer sends Backspace + space again for every space (fewer key presses over Bluetooth).
const chunks = (s) => {
  const c = Array.from(s),
    out = [];
  for (let i = 0; i < c.length; i += 500) out.push(c.slice(i, i + 500).join(""));
  return out;
};
const SPACES = /[\u00A0\u2007\u2009\u200A\u202F\u205F\u3000]/g;
function sync(byButton) {
  // The remote's keyboard can stay up for a moment after the box closed: that text is not for the PC.
  if (!byButton && document.activeElement !== field) {
    resetField();
    note.textContent = "Press the keyboard button or tap the box to type";
    return;
  }
  const raw = field.value.replace(/\n/g, "");
  if (raw !== field.value) field.value = raw;
  const now = raw.replace(SPACES, " ");
  let p = 0;
  const n = Math.min(prev.length, now.length);
  while (p < n && prev[p] === now[p]) p++;
  for (const s of chunks(prev.slice(p))) send({ t: "del", s });
  for (const s of chunks(now.slice(p))) send({ t: "txt", s });
  prev = now;
  field.scrollLeft = field.scrollWidth;
}
field.addEventListener("input", (e) => {
  note.textContent = "";
  const before = prev;
  tally2.keys++;
  if (e.isComposing) tally2.composing++;
  if (performance.now() - lastTouch < 250) tally2.touches++;
  sync();
  typed(before);
});
