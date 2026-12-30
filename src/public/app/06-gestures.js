// The gesture engine: what a finger on the pad means.
// A chapter of the page's script: all chapters share one scope (see CONTRIBUTING.md).
// --- the gesture engine
const AMBER = "rgba(229,168,59,",
  GREEN = "rgba(60,207,122,",
  VIOLET = "rgba(167,139,250,"; // the ripples' colours, without how strong
// g is the touch in progress, or null. dropT runs in the pause after a drag, before it lets go.
let g = null,
  dropT = null,
  dropNow = null,
  lastTapAt = 0,
  tapTimer = null;
const turn = (a) => {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
};
// Has the finger settled? Compares where it is with where it was REST_MS ago.
function rested(now) {
  let was = g.trace[0];
  for (const p of g.trace) if (p.t <= now - REST_MS) was = p;
  return Math.hypot(g.x - was.x, g.y - was.y) <= REST_PX;
}
// The PC helper draws the same stages round the pointer. Shown once a tap would be over, so taps don't flash.
let told = 0;
function tell(n) {
  if (n === told || !dragOK) return;
  told = n;
  send({ t: "hold", s: n });
}
function showHold() {
  if (!g || g.held || g.far >= HOLD_PX || shiftHeld || mb || mode !== "pointer") return;
  if (rested(performance.now())) tell(1);
  else g.showT = setTimeout(showHold, 60);
}
// The finger has rested long enough: that is a hold.
function holdCheck() {
  if (!g || g.drag || g.far >= HOLD_PX || shiftHeld || mb) return;
  if (!rested(performance.now())) {
    g.holdT = setTimeout(holdCheck, 60);
    return;
  }
  g.held = true;
  g.ax = g.x;
  g.ay = g.y;
  pad.classList.add("hold");
  tally.tremble = Math.max(tally.tremble, g.far);
  if (mode === "pointer") {
    undoTremble();
    if (dragOK) armDrag();
    else rightClick();
  } else if (mode === "swipe") {
    act("MENU");
    cue("Menu", "", 700);
  }
  ripple(g.x, g.y, AMBER);
}
// Puts the pointer back where it was when the finger landed: trembling mustn't move the target.
function undoTremble() {
  accX -= g.mx;
  accY -= g.my;
  g.mx = g.my = g.wx = g.wy = 0;
  flush();
}
// With the helper, a hold can become a drag (slide), a right-click (let go) or, held on, a drag with the right button.
function armDrag() {
  g.armed = true;
  tell(2);
  cue("Slide to drag \u00b7 let go to right-click");
  if (rightOK) g.holdT = setTimeout(armRight, RIGHT_MS);
}
function armRight() {
  if (!g || !g.armed || g.drag) return;
  g.right = true;
  tell(3);
  pad.classList.add("right");
  cue("Slide to drag with the right button", "right");
  ripple(g.x, g.y, VIOLET);
}
function rightClick() {
  tally.rclick++;
  act("RCLICK");
  cue("Right-click", "", 700);
}
// How the holds went, for the log: one line once the pad has been left alone for a while.
const none = () => ({ tap: 0, roll: 0, rollMax: 0, ch: 0, chdrag: 0, rclick: 0, drag: 0, rdrag: 0, missed: 0, last: "", tremble: 0 });
let tally = none(),
  tallyT = null;
function logHolds() {
  clearTimeout(tallyT);
  const c = tally;
  tally = none();
  if (c.tap)
    send({
      t: "log",
      s: `taps: ${c.tap}, the finger rolled ${(c.roll / c.tap).toFixed(1)} px on average, ${Math.round(c.rollMax)} at most`,
    });
  if (c.ch + c.chdrag) send({ t: "log", s: `CH buttons: ${c.ch} clicks, ${c.chdrag} drags` });
  if (!(c.rclick + c.drag + c.rdrag + c.missed)) return;
  send({
    t: "log",
    s:
      `holds: ${c.rclick} right-click, ${c.drag} drag, ${c.rdrag} right drag, ${c.missed} missed` +
      (c.last ? ` (last: ${c.last})` : "") +
      `, tremble up to ${Math.round(c.tremble)} px`,
  });
}
addEventListener("pagehide", () => {
  logHolds();
  logScroll();
});

// --- a finger lands
// travel = distance covered, far = furthest from where it landed, mx/my = pointer movement of this touch, wx/wy = movement that
// waits to see whether this is only a tap, speed = of the finger, px per ms, smoothed, vx/vy = which way it goes lately (Circle)
const newTouch = (e, now) => ({
  id: e.pointerId,
  x: e.clientX,
  y: e.clientY,
  x0: e.clientX,
  y0: e.clientY,
  t0: now,
  travel: 0,
  far: 0,
  mx: 0,
  my: 0,
  wx: 0,
  wy: 0,
  speed: null,
  movedAt: now,
  trace: [{ t: now, x: e.clientX, y: e.clientY }],
  held: false,
  stopper: now - glide.stopped < 60, // this touch ended a glide: it isn't a click as well
  dir: null,
  turned: 0,
  vx: 0,
  vy: 0,
  swipe: null,
  lastMove: now,
  armed: false,
  drag: false,
  right: false,
});
// Back within the pause after a drag: it goes on.
function dragAgain() {
  g.drag = g.held = true;
  g.right = !!(fx.drop && fx.drop.right);
  pad.classList.add("drag");
  fx.drop = null;
  cue("Dragging", g.right ? "right" : "go");
}
pad.addEventListener("pointerdown", (e) => {
  if (g) return;
  const again = dropT !== null;
  clearTimeout(dropT);
  dropT = null;
  e.preventDefault();
  try {
    pad.setPointerCapture(e.pointerId);
  } catch (_) {}
  keepAwake();
  clearTimeout(tallyT);
  if (shiftHeld) {
    shiftHeld.axis = null;
    shiftHeld.ax = shiftHeld.ay = shiftHeld.zx = 0;
  } // each slide picks its own direction
  g = newTouch(e, performance.now());
  if (again) dragAgain();
  pad.classList.add("active");
  fx.finger = local(e.clientX, e.clientY);
  kick();
  if (holding) g.holdT = setTimeout(holdCheck, HOLD_MS);
  if (holding && !again) g.showT = setTimeout(showHold, TAP_MS);
});

// --- it moves
pad.addEventListener("pointermove", (e) => {
  if (!g || e.pointerId !== g.id) return;
  e.preventDefault();
  const dx = e.clientX - g.x,
    dy = e.clientY - g.y,
    now = performance.now();
  g.x = e.clientX;
  g.y = e.clientY;
  if (jumped(dx, dy)) return;
  if (mb && mb.sticky) mb.last = now;
  if (chDrag(dx, dy)) {
    g.pressed = true;
    return;
  }
  follow(dx, dy, now);
  if (shiftHeld) slideWithCh(dx, dy);
  else if (mode === "pointer") movePointer(dx, dy, now);
  else if (mode === "circle") moveCircle(dx, dy);
  else if (mode === "swipe") moveSwipe(dx, dy, now);
});
// Jump guard: a real finger can't travel this far between two events (50 per second); the
// remote has been seen reporting bogus positions (e.g. back where the touch started).
function jumped(dx, dy) {
  const step = Math.hypot(dx, dy),
    backToStart = Math.hypot(g.x - g.x0, g.y - g.y0) < 12 && step > 30 && g.travel > 40;
  return step > 90 || backToStart;
}
// Keeps count of how far the finger went, for the holds, and draws the trail.
function follow(dx, dy, now) {
  g.travel += Math.abs(dx) + Math.abs(dy);
  g.far = Math.max(g.far, Math.hypot(g.x - g.x0, g.y - g.y0));
  if (told === 1 && g.far >= HOLD_PX) tell(0);
  if (!g.held) {
    g.trace.push({ t: now, x: g.x, y: g.y });
    while (g.trace.length > 2 && g.trace[1].t < now - 2 * REST_MS) g.trace.shift();
  }
  const p = local(g.x, g.y);
  fx.finger = p;
  fx.trail.push({ x: p.x, y: p.y, t: now, first: g.seen !== true });
  g.seen = true;
  kick();
}
// A CH button is held (when CH is set to scroll and zoom): up and down scrolls, sideways zooms.
function slideWithCh(dx, dy) {
  const ch = shiftHeld;
  ch.used = true;
  if (!ch.axis) {
    ch.ax += Math.abs(dx);
    ch.ay += Math.abs(dy);
    if (ch.ax + ch.ay > 14) ch.axis = ch.ax > ch.ay * 1.3 ? "zoom" : "scroll";
    return;
  }
  if (ch.axis === "scroll") {
    scrollPx(-dy * scrollDir);
    return;
  }
  ch.zx += dx; // right = zoom in, left = zoom out
  while (Math.abs(ch.zx) >= ZOOM_PX) {
    const zin = ch.zx > 0;
    ch.zx -= zin ? ZOOM_PX : -ZOOM_PX;
    send({ t: "a", n: zin ? "ZOOMIN" : "ZOOMOUT" });
    ripple(g.x, g.y, zin ? GREEN : AMBER);
  }
}
// How much of the normal distance a finger at this speed moves the pointer.
function careful(step, now) {
  const v = step / Math.max(4, now - g.movedAt);
  g.speed = g.speed === null ? v : g.speed * 0.6 + v * 0.4;
  g.movedAt = now;
  const part = (g.speed - CRAWL) / (STROLL - CRAWL);
  return slowest + (1 - slowest) * Math.max(0, Math.min(1, part));
}
function movePointer(dx, dy, now) {
  if (g.armed && !g.drag) {
    if (Math.hypot(g.x - g.ax, g.y - g.ay) < DRAG_PX) return; // still resting: the pointer stays put
    startDrag();
  }
  const step = Math.hypot(dx, dy),
    f = SENS * SPEEDS[speed] * (1 + Math.min(step, 40) * ACCEL) * careful(step, now);
  g.wx += dx * f;
  g.wy += dy * f;
  if (!g.held && now - g.t0 < LAND_MS && g.far < LAND_PX) return;
  accX += g.wx;
  accY += g.wy;
  g.mx += g.wx;
  g.my += g.wy;
  menu.dx += g.wx;
  menu.dy += g.wy;
  g.wx = g.wy = 0;
  moved();
}
function startDrag() {
  clearTimeout(g.holdT);
  g.drag = true;
  pad.classList.add("drag");
  cue("Dragging", g.right ? "right" : "go");
  act0();
  if (g.right) tally.rdrag++;
  else tally.drag++;
  told = 0;
  menu.dx = menu.dy = 0;
  send({ t: "drag", on: true, right: g.right }); // the integration goes on to the dragging ring by itself
}
// Circle: every seventh of half a turn is one notch of the wheel; flush() sends it in fine steps where it can.
// A finger wobbles, and in fine steps the PC would show it. So the direction is that of the last ROUND_PX or so, and it has to
// change by more than SLACK before the wheel comes along.
function moveCircle(dx, dy) {
  const NOTCH = Math.PI / 7,
    ROUND_PX = 12,
    SLACK = 0.2,
    keep = Math.exp(-Math.hypot(dx, dy) / ROUND_PX);
  g.vx = g.vx * keep + dx;
  g.vy = g.vy * keep + dy;
  if (Math.hypot(g.vx, g.vy) < 4) return;
  const dir = Math.atan2(g.vy, g.vx),
    change = g.dir === null ? 0 : turn(dir - g.dir);
  g.dir = dir;
  if (Math.abs(change) > 2) return; // the finger went back the way it came, which isn't a turn
  g.turned += change;
  const by = g.turned - Math.max(-SLACK, Math.min(SLACK, g.turned));
  if (!by) return;
  g.turned -= by;
  accS -= (by / NOTCH) * WHEEL_PX; // clockwise = down
  fx.ring += by;
  fx.ringFlash = 1;
  moved();
}
// Swipe: an arrow key once the direction is clear, and another for every 60 px further that way.
function moveSwipe(dx, dy, now) {
  if (!g.swipe) {
    const tx = g.x - g.x0,
      ty = g.y - g.y0;
    if (Math.hypot(tx, ty) <= 40) return;
    g.swipe = Math.abs(tx) > Math.abs(ty) ? (tx > 0 ? "RIGHT" : "LEFT") : ty > 0 ? "DOWN" : "UP";
    act(g.swipe);
    arrow(g.swipe);
    g.sx = g.x;
    g.sy = g.y;
    g.lastMove = now;
    return;
  }
  const along = { RIGHT: g.x - g.sx, LEFT: g.sx - g.x, DOWN: g.y - g.sy, UP: g.sy - g.y }[g.swipe];
  if (along > 60) {
    send({ t: "a", n: g.swipe });
    arrow(g.swipe);
    g.sx = g.x;
    g.sy = g.y;
  }
  if (Math.abs(dx) + Math.abs(dy) > 1) g.lastMove = now;
}
// swipe and hold: keep repeating the arrow while the finger rests at the end of a swipe
setInterval(() => {
  if (!g || mode !== "swipe" || !g.swipe || shiftHeld) return;
  if (performance.now() - g.lastMove > 400) {
    send({ t: "a", n: g.swipe });
    arrow(g.swipe);
  }
}, 150);

// --- it lifts
function end(e) {
  if (!g || e.pointerId !== g.id) return;
  clearTimeout(g.holdT);
  clearTimeout(g.showT);
  tell(0);
  if (shiftHeld && shiftHeld.axis === "scroll" && e.type === "pointerup") glideOn();
  const dur = performance.now() - g.t0,
    short = dur < TAP_MS && g.far < TAP_PX,
    free = !g.held && !shiftHeld && !mb && !g.pressed, // not a hold, and no button had a part in it
    tap = short && free && !g.stopper;
  if (holding && mode === "pointer" && free && dur >= HOLD_MS - 100 && g.far < 40) {
    tally.missed++;
    tally.last = Math.round(dur) + " ms, " + Math.round(g.far) + " px";
  }
  clearTimeout(tallyT);
  tallyT = setTimeout(logHolds, 10000);
  if (mb && mb.sticky && short) chUp(); // a tap drops it
  if (g.drag) endDrag();
  else if (g.armed) {
    pad.classList.remove("right");
    rightClick();
    ripple(g.x, g.y, AMBER);
  } else if (tap && mode === "pointer") {
    tally.tap++;
    tally.roll += g.far;
    tally.rollMax = Math.max(tally.rollMax, g.far);
    undoTremble();
    act("LCLICK");
    ripple(g.x, g.y);
  } else if (tap && mode === "swipe") tapSwipe(g.x, g.y);
  g = null;
  fx.finger = null;
  kick();
  pad.classList.remove("active", "hold");
}
// A short pause before letting go, so a long drag can be done in several strokes. A tap drops at once.
function endDrag() {
  const { x, y, right } = g,
    tapped = g.far < TAP_PX;
  const drop = () => {
    clearTimeout(dropT);
    dropT = null;
    fx.drop = null;
    pad.classList.remove("drag", "right");
    send({ t: "drag", on: false });
    cue("Dropped", "go", 700);
    ripple(x, y, right ? VIOLET : GREEN);
  };
  dropNow = drop;
  if (tapped) {
    drop();
    return;
  }
  if (!right) menuShow(); // not after a tap that only lets go
  dropT = setTimeout(drop, DROP_MS);
  fx.drop = { ...local(x, y), t: performance.now(), right };
  cue("Touch to keep dragging", right ? "right" : "go");
}
// In Swipe a tap is Enter and two quick ones Esc, so the first waits to see whether another follows.
function tapSwipe(x, y) {
  const now = performance.now();
  if (now - lastTapAt < 320) {
    clearTimeout(tapTimer);
    lastTapAt = 0;
    act("ESC");
    ripple(x, y, "rgba(229,83,59,");
    return;
  }
  lastTapAt = now;
  tapTimer = setTimeout(() => {
    lastTapAt = 0;
    act("ENTER");
    ripple(x, y);
  }, 320);
}
pad.addEventListener("pointerup", end);
pad.addEventListener("pointercancel", end);
setMode(mode);
if (mode === "circle") drawIdleRing();
// Finger up on the strip scrolls the page up, like a touchpad with natural scrolling off (or the other way, in the settings).
track($("strip"), (dx, dy) => scrollPx(-dy * scrollDir), null, null, glideOn);
