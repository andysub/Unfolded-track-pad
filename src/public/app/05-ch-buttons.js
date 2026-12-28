// CH+ and CH− in full screen: click and drag, or scroll and zoom.
// A chapter of the page's script: all chapters share one scope (see CONTRIBUTING.md).
// --- CH+ / CH− held = scroll while sliding up/down, zoom (Ctrl +/−) while sliding sideways
// (full screen sends them as keys). The Remote 3 screen only reports one finger, so this stands
// in for pinch-to-zoom. The direction is locked by the first ~14 px of each slide.
const ZOOM_PX = 40;
let shiftHeld = null;
function chKey(e, down) {
  if (e.key !== "ChannelUp" && e.key !== "ChannelDown") return false;
  const now = performance.now();
  if (chMode !== "scroll") {
    chClick((e.key === "ChannelDown") === (chMode === "clicks"), down, now);
    e.preventDefault();
    return true;
  }
  if (down) {
    if (!shiftHeld) {
      shiftHeld = { key: e.key, t0: now, used: false, axis: null, ax: 0, ay: 0, zx: 0 };
      pad.classList.add("shift");
    }
    shiftHeld.last = now;
  } else if (shiftHeld) {
    if (!shiftHeld.used && now - shiftHeld.t0 < 400) send({ t: "s", n: e.key === "ChannelUp" ? 3 : -3 });
    shiftHeld = null;
    pad.classList.remove("shift");
  }
  e.preventDefault();
  return true;
}
setInterval(() => {
  if (shiftHeld && performance.now() - shiftHeld.last > 700) {
    shiftHeld = null;
    pad.classList.remove("shift");
  }
}, 200);

// --- or, the default: CH+ is the left mouse button and CH− the right one (or swapped, in the settings).
// Press to click. With the PC helper, hold it and slide to drag; the finger may lift and carry on meanwhile.
let chMode = "clicks",
  mb = null; // mb: the mouse button held down
const canDrag = (right) => mode === "pointer" && (right ? rightOK : dragOK);
function chClick(right, down, now) {
  if (down) {
    if (mb) {
      if (mb.right === right) mb.last = now;
      return;
    }
    if (side.dismiss("a CH button")) pop.skip = true; // the mouse is wanted, not the keyboard
    if ((g && g.drag) || dropT !== null) return; // already dragging with a finger
    if (g) {
      clearTimeout(g.holdT);
      clearTimeout(g.showT);
      g.held = g.armed = g.right = false;
      g.pressed = true;
      tell(0);
      pad.classList.remove("hold", "right");
    }
    mb = { right, last: now, dx: 0, dy: 0, drag: false };
    keepAwake();
  } else if (mb && mb.right === right) chUp();
}
function chUp() {
  const b = mb;
  mb = null;
  if (b.drag) {
    send({ t: "drag", on: false });
    pad.classList.remove("drag", "right");
    cue("Dropped", "go", 700);
    if (!b.right) menuShow();
    return;
  }
  tally.ch++;
  act(b.right ? "RCLICK" : "LCLICK");
  cue(b.right ? "Right-click" : "Click", "", 500);
  clearTimeout(tallyT);
  tallyT = setTimeout(logHolds, 10000);
}
// Moves while a button is held: nothing until it is clearly a slide, so a click stays on its target.
function chDrag(dx, dy) {
  if (!mb || mb.drag || !canDrag(mb.right)) return false;
  mb.dx += dx;
  mb.dy += dy;
  if (Math.hypot(mb.dx, mb.dy) < TAP_PX) return true; // from where it was, so trembling doesn't count
  mb.drag = true;
  tally.chdrag++;
  flush();
  act0();
  menu.dx = menu.dy = 0;
  send({ t: "drag", on: true, right: mb.right });
  pad.classList.add("drag");
  if (mb.right) pad.classList.add("right");
  cue("Dragging", mb.right ? "right" : "go");
  return false;
}
// a held button repeats; when that stops without a release, it was let go
setInterval(() => {
  if (mb && performance.now() - mb.last > (mb.sticky ? 20000 : 900)) chUp();
}, 200); // one started with a press of a button: when nothing has moved for long
