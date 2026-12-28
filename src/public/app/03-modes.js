// Pointer, Swipe and Circle.
// A chapter of the page's script: all chapters share one scope (see CONTRIBUTING.md).
// ---------------------------------------------------------------- pad: modes, gestures and visuals
// Pointer: slide to move, tap = click, hold = right-click.
// Swipe:   swipe = arrow key (keep going or hold to repeat), tap = Enter, double tap = Esc, long press = menu key.
// Circle:  draw circles to scroll, like an iPod click wheel. Clockwise = down.
// In full screen, holding CH+ or CH− turns sliding into scrolling in every mode; a short press scrolls 3 notches.
const pad = $("pad"),
  cv = $("fx"),
  cx2 = cv.getContext("2d");
const MODES = ["pointer", "swipe", "circle"];
// With the PC helper: hold, then slide = drag; hold and let go = right-click.
const HINTS = {
  tap: "Slide to move · tap to click",
  pointer: "Slide to move · tap to click · hold for right-click",
  drag: "Tap to click · hold for right-click · hold and slide to drag",
  swipe: "Swipe for arrows · hold to repeat · tap = Enter · double tap = Esc",
  circle: "Draw circles to scroll · clockwise = down",
};
let mode = "pointer";
try {
  const m = localStorage.getItem("tp_mode");
  if (MODES.includes(m)) mode = m;
} catch (_) {}
function setMode(m) {
  mode = m;
  try {
    localStorage.setItem("tp_mode", m);
  } catch (_) {}
  document.querySelectorAll("button[data-m]").forEach((b) => b.classList.toggle("on", b.dataset.m === m));
  hint();
  pad.dataset.mode = m;
}
function hint() {
  $("hint").textContent = HINTS[mode !== "pointer" ? mode : !holding ? "tap" : dragOK ? "drag" : mode];
}
document.querySelectorAll("button[data-m]:not(.more)").forEach((b) =>
  b.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    setMode(b.dataset.m);
  }),
);
