// Notes about the keyboard for the log.
// A chapter of the page's script: all chapters share one scope (see CONTRIBUTING.md).
// ---------------------------------------------------------------- keyboard log
// Every focus of the box is logged with where it came from (tap, HOME or a button such as OK),
// and the first text typed after it shows the keyboard was up. Nothing typed is logged. Read it on
// the "PC Trackpad log" sensor.
const plog = (s) => send({ t: "log", s });
let focusSrc = null,
  typedSinceFocus = false,
  lastH = innerHeight;
field.addEventListener("focus", () => {
  const now = performance.now();
  focusSrc = now - lastFieldTap < 800 ? "tap" : now - lastHome < 800 ? "HOME" : "button/OK";
  typedSinceFocus = false;
  if (FULL) plog("box focus via " + focusSrc + (document.body.classList.contains("pctext") ? " (PC text field)" : ""));
});
field.addEventListener("input", () => {
  if (FULL && !typedSinceFocus && focusSrc) {
    typedSinceFocus = true;
    plog("keyboard was up: typed after focus via " + focusSrc);
  }
});
field.addEventListener("blur", () => {
  if (FULL && focusSrc) plog("box blur" + (typedSinceFocus ? "" : " (nothing typed)"));
  focusSrc = null;
});
// If the keyboard resizes the web view rather than covering it, this shows it.
addEventListener("resize", () => {
  if (FULL && Math.abs(innerHeight - lastH) > 40)
    plog("view height " + lastH + "→" + innerHeight + (document.activeElement === field ? " (box focused)" : ""));
  lastH = innerHeight;
});

// HOME (firmware 2.15+, when the integration hands it to the page), or another button chosen in the setup (it arrives as MediaRecord), toggles the keyboard: it
// focuses the text box from inside the button's own key event, which counts as a user action,
// and closes it again while typing. Press and hold HOME still goes to the remote's home screen.
let lastHome = 0;
function homeKey(e) {
  if (e.key !== "BrowserHome" && e.key !== "GoHome" && e.key !== "MediaRecord") return false;
  e.preventDefault();
  settings.hidden = picker.hidden = true;
  if (e.repeat) return true;
  if (side.isOpen()) {
    side.close("HOME");
    return true;
  }
  if (side.wanted()) {
    side.open("HOME");
    return true;
  }
  if (document.activeElement === field) {
    field.blur();
    plog("HOME: keyboard closed");
    leave("HOME");
    return true;
  }
  // Only full screen passes HOME on, so this is the trackpad opened full screen: go to the typing page.
  if (!FULL) {
    plog("HOME on the trackpad: opening the keyboard page");
    send({ t: "open_kb", for: "type" });
    return true;
  }
  document.body.classList.add("typing"); // the type bar may be hidden: show it first
  lastHome = performance.now();
  field.focus({ preventScroll: true });
  try {
    field.click();
  } catch (_) {}
  if (document.activeElement !== field) {
    document.body.classList.remove("typing");
    plog("HOME: box would not take the focus");
  }
  return true;
}
if (FULL) {
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) resetField();
  });
}

// Physical d-pad and OK, when the page gets them as keys, go to the PC.
const KEYS = { ArrowUp: "UP", ArrowDown: "DOWN", ArrowLeft: "LEFT", ArrowRight: "RIGHT", Enter: "ENTER", Escape: "ESC" };
addEventListener("keydown", (e) => {
  if (homeKey(e) || chKey(e, true)) return;
  const n = KEYS[e.key];
  if (n) {
    act(side.dpad(n));
    e.preventDefault();
  }
});
addEventListener("keyup", (e) => {
  chKey(e, false);
});
document.addEventListener(
  "touchmove",
  (e) => {
    if (e.target !== field) e.preventDefault();
  },
  { passive: false },
);
