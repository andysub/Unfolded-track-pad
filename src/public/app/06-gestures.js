// The gesture engine: what a finger on the pad means.
// A chapter of the page's script: all chapters share one scope (see CONTRIBUTING.md).
// --- the gesture engine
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
  // put the pointer back where it was when the finger landed: trembling mustn't move the target
  if (mode === "pointer") {
    accX -= g.mx;
    accY -= g.my;
    g.mx = g.my = 0;
    flush();
  }
  if (mode === "pointer") {
    if (dragOK) {
      g.armed = true;
      tell(2);
      cue("Slide to drag \u00b7 let go to right-click");
      if (rightOK)
        g.holdT = setTimeout(() => {
          if (!g || !g.armed || g.drag) return;
          g.right = true;
          tell(3);
          pad.classList.add("right");
          cue("Slide to drag with the right button", "right");
          ripple(g.x, g.y, "rgba(167,139,250,");
        }, RIGHT_MS);
    } else {
      tally.rclick++;
      act("RCLICK");
      cue("Right-click", "", 700);
    }
  } else if (mode === "swipe") {
    act("MENU");
    cue("Menu", "", 700);
  }
  ripple(g.x, g.y, "rgba(229,168,59,");
}
// How the holds went, for the log: one line once the pad has been left alone for a while.
const none = () => ({ ch: 0, chdrag: 0, rclick: 0, drag: 0, rdrag: 0, missed: 0, last: "", tremble: 0 });
let tally = none(),
  tallyT = null;
function logHolds() {
  clearTimeout(tallyT);
  const c = tally;
  tally = none();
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

pad.addEventListener("pointerdown", (e) => {
  if (g) return;
  const again = dropT !== null;
  clearTimeout(dropT);
  dropT = null; // back within the pause: the drag goes on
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
  const t0 = performance.now();
  // travel = distance covered, far = furthest from where it landed, mx/my = pointer movement of this touch
  g = {
    id: e.pointerId,
    x: e.clientX,
    y: e.clientY,
    x0: e.clientX,
    y0: e.clientY,
    t0,
    travel: 0,
    far: 0,
    mx: 0,
    my: 0,
    trace: [{ t: t0, x: e.clientX, y: e.clientY }],
    held: false,
    stopper: t0 - glide.stopped < 60, // this touch ended a glide: it isn't a click as well
    dir: null,
    turned: 0,
    swipe: null,
    lastMove: t0,
    armed: false,
    drag: again,
    right: again && !!(fx.drop && fx.drop.right),
  };
  if (again) {
    g.held = true;
    pad.classList.add("drag");
    fx.drop = null;
    cue("Dragging", g.right ? "right" : "go");
  }
  pad.classList.add("active");
  fx.finger = local(e.clientX, e.clientY);
  kick();
  if (holding) g.holdT = setTimeout(holdCheck, HOLD_MS);
  if (holding && !again) g.showT = setTimeout(showHold, TAP_MS);
});
pad.addEventListener("pointermove", (e) => {
  if (!g || e.pointerId !== g.id) return;
  e.preventDefault();
  const dx = e.clientX - g.x,
    dy = e.clientY - g.y,
    now = performance.now();
  g.x = e.clientX;
  g.y = e.clientY;
  // Jump guard: a real finger can't travel this far between two events (50 per second); the
  // remote has been seen reporting bogus positions (e.g. back where the touch started).
  const backToStart = Math.hypot(g.x - g.x0, g.y - g.y0) < 12 && Math.hypot(dx, dy) > 30 && g.travel > 40;
  if (Math.hypot(dx, dy) > 90 || backToStart) return;
  if (mb && mb.sticky) mb.last = now;
  if (chDrag(dx, dy)) {
    g.pressed = true;
    return;
  }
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
  if (shiftHeld) {
    shiftHeld.used = true;
    if (!shiftHeld.axis) {
      shiftHeld.ax += Math.abs(dx);
      shiftHeld.ay += Math.abs(dy);
      if (shiftHeld.ax + shiftHeld.ay > 14) shiftHeld.axis = shiftHeld.ax > shiftHeld.ay * 1.3 ? "zoom" : "scroll";
      return;
    }
    if (shiftHeld.axis === "scroll") {
      scrollPx(-dy * scrollDir);
      return;
    }
    shiftHeld.zx += dx; // right = zoom in, left = zoom out
    while (Math.abs(shiftHeld.zx) >= ZOOM_PX) {
      const zin = shiftHeld.zx > 0;
      shiftHeld.zx -= zin ? ZOOM_PX : -ZOOM_PX;
      send({ t: "a", n: zin ? "ZOOMIN" : "ZOOMOUT" });
      ripple(g.x, g.y, zin ? "rgba(60,207,122," : "rgba(229,168,59,");
    }
    return;
  }
  if (mode === "pointer") {
    if (g.armed && !g.drag) {
      if (Math.hypot(g.x - g.ax, g.y - g.ay) < DRAG_PX) return; // still resting: the pointer stays put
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
    const v = Math.hypot(dx, dy),
      f = SENS * SPEEDS[speed] * (1 + Math.min(v, 40) * ACCEL);
    accX += dx * f;
    accY += dy * f;
    g.mx += dx * f;
    g.my += dy * f;
    menu.dx += dx * f;
    menu.dy += dy * f;
    moved();
  } else if (mode === "circle") {
    if (Math.hypot(dx, dy) < 1.5) return;
    const dir = Math.atan2(dy, dx);
    if (g.dir !== null) g.turned += turn(dir - g.dir);
    g.dir = dir;
    const STEP = Math.PI / 7;
    while (Math.abs(g.turned) >= STEP) {
      const cw = g.turned > 0;
      g.turned -= cw ? STEP : -STEP;
      send({ t: "s", n: cw ? -1 : 1 });
      fx.ring += cw ? STEP : -STEP;
      fx.ringFlash = 1;
    }
  } else if (mode === "swipe") {
    const tx = g.x - g.x0,
      ty = g.y - g.y0;
    if (!g.swipe && Math.hypot(tx, ty) > 40) {
      g.swipe = Math.abs(tx) > Math.abs(ty) ? (tx > 0 ? "RIGHT" : "LEFT") : ty > 0 ? "DOWN" : "UP";
      act(g.swipe);
      arrow(g.swipe);
      g.sx = g.x;
      g.sy = g.y;
      g.lastMove = now;
    } else if (g.swipe) {
      const along = g.swipe === "RIGHT" ? g.x - g.sx : g.swipe === "LEFT" ? g.sx - g.x : g.swipe === "DOWN" ? g.y - g.sy : g.sy - g.y;
      if (along > 60) {
        send({ t: "a", n: g.swipe });
        arrow(g.swipe);
        g.sx = g.x;
        g.sy = g.y;
      }
      if (Math.abs(dx) + Math.abs(dy) > 1) g.lastMove = now;
    }
  }
});
// swipe and hold: keep repeating the arrow while the finger rests at the end of a swipe
setInterval(() => {
  if (!g || mode !== "swipe" || !g.swipe || shiftHeld) return;
  if (performance.now() - g.lastMove > 400) {
    send({ t: "a", n: g.swipe });
    arrow(g.swipe);
  }
}, 150);
function end(e) {
  if (!g || e.pointerId !== g.id) return;
  clearTimeout(g.holdT);
  clearTimeout(g.showT);
  tell(0);
  if (shiftHeld && shiftHeld.axis === "scroll" && e.type === "pointerup") glideOn();
  const dur = performance.now() - g.t0,
    tap = !g.stopper && !g.held && dur < TAP_MS && g.far < TAP_PX && !shiftHeld && !mb && !g.pressed;
  if (holding && mode === "pointer" && !g.held && !shiftHeld && !mb && !g.pressed && dur >= HOLD_MS - 100 && g.far < 40) {
    tally.missed++;
    tally.last = Math.round(dur) + " ms, " + Math.round(g.far) + " px";
  }
  clearTimeout(tallyT);
  tallyT = setTimeout(logHolds, 10000);
  if (mb && mb.sticky && dur < TAP_MS && g.far < TAP_PX) chUp(); // a tap drops it
  if (g.drag) {
    // A short pause before letting go, so a long drag can be done in several strokes. A tap drops at once.
    const at = { x: g.x, y: g.y },
      right = g.right;
    const drop = () => {
      clearTimeout(dropT);
      dropT = null;
      fx.drop = null;
      pad.classList.remove("drag", "right");
      send({ t: "drag", on: false });
      cue("Dropped", "go", 700);
      ripple(at.x, at.y, right ? "rgba(167,139,250," : "rgba(60,207,122,");
    };
    dropNow = drop;
    if (!right && g.far >= TAP_PX) menuShow(); // a tap that only lets go doesn't bring it back
    if (g.far < TAP_PX) drop();
    else {
      dropT = setTimeout(drop, DROP_MS);
      fx.drop = { ...local(at.x, at.y), t: performance.now(), right };
      cue("Touch to keep dragging", right ? "right" : "go");
    }
  } else if (g.armed) {
    tally.rclick++;
    pad.classList.remove("right");
    act("RCLICK");
    cue("Right-click", "", 700);
    ripple(g.x, g.y, "rgba(229,168,59,");
  } else if (tap && mode === "pointer") {
    act("LCLICK");
    ripple(g.x, g.y);
  } else if (tap && mode === "swipe") {
    const now = performance.now(),
      x = g.x,
      y = g.y;
    if (now - lastTapAt < 320) {
      clearTimeout(tapTimer);
      lastTapAt = 0;
      act("ESC");
      ripple(x, y, "rgba(229,83,59,");
    } else {
      lastTapAt = now;
      tapTimer = setTimeout(() => {
        lastTapAt = 0;
        act("ENTER");
        ripple(x, y);
      }, 320);
    }
  }
  g = null;
  fx.finger = null;
  kick();
  pad.classList.remove("active", "hold");
}
pad.addEventListener("pointerup", end);
pad.addEventListener("pointercancel", end);
setMode(mode);
if (mode === "circle") drawIdleRing();
// Finger up on the strip scrolls the page up, like a touchpad with natural scrolling off (or the other way, in the settings).
track($("strip"), (dx, dy) => scrollPx(-dy * scrollDir), null, null, glideOn);

// Buttons act on pointerdown and cancel it, so they never take the focus from the text box.
function press(b, fn) {
  b.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    fn();
  });
}
document.querySelectorAll("button[data-a]").forEach((b) => press(b, () => act(b.dataset.a)));
// To the full screen: for typing with the remote's own keyboard or a bigger sideways one, for the settings, or to stay there.
// While the link is down, the tap is remembered and the page opens once it is back (15 s).
function goFull(what) {
  // the link answers every second: silent for 1.5 s means it died (e.g. the remote just woke)
  const alive = ws && ws.readyState === 1 && performance.now() - lastPong < 1500;
  if (alive) {
    send({ t: "open_kb", for: what });
    return;
  }
  pendingKb = performance.now();
  pendingFor = what;
  if (ws && ws.readyState === 1 && performance.now() - lastPong >= 1500) reconnectNow();
  stxt.textContent = "Reconnecting\u2026 it opens when the link is back";
}
// Opened from the panel for one thing: when that is done, the full screen closes itself, back to the page it came from.
let guest = null;
function wanted(what) {
  if (!FULL) return;
  guest = what;
  plog("full screen opened from a page: " + what);
  if (what === "settings") openSettings();
  else if (what === "type") {
    if (side.wanted()) side.open("the panel");
    else document.body.classList.add("want");
  }
}
function leave(why) {
  if (!guest || guest === "full") return;
  plog("full screen closes itself: " + why);
  guest = null;
  document.body.classList.remove("want");
  setTimeout(() => window.close(), 60);
  setTimeout(() => plog("still open: the remote didn't close the page"), 1500);
}
// Commands from the remote's own buttons and pages (the PC Buttons entity).
function button(n) {
  glideOff();
  menuHide("nothing, a button");
  more.hide("a button");
  if (n === "KEYBOARD") {
    if (side.isOpen()) side.close("a button");
    else if (side.wanted()) side.open("a button");
    else if (!FULL) goFull("type");
    else document.body.classList.add("want");
  } else if (n === "NEXT_MODE") {
    setMode(MODES[(MODES.indexOf(mode) + 1) % 3]);
    cue(mode[0].toUpperCase() + mode.slice(1), "", 900);
  } else if (mb && mb.sticky)
    chUp(); // any click or the same button again drops it
  else if (n === "DRAG") {
    if (side.isOpen()) side.close("a button");
    if (mode !== "pointer") setMode("pointer");
    if (!dragOK) {
      cue("Dragging needs the PC helper", "bad", 1500);
      return;
    }
    if ((g && g.drag) || dropT !== null) return;
    const now = performance.now();
    mb = { right: false, last: now, dx: 0, dy: 0, drag: true, sticky: true };
    tally.chdrag++;
    flush();
    act0();
    menu.dx = menu.dy = 0;
    send({ t: "drag", on: true, right: false });
    pad.classList.add("drag");
    cue("Dragging \u2022 tap or CH to drop", "go");
    keepAwake();
  } else if (n === "LCLICK" || n === "RCLICK") {
    if (side.dismiss("a button")) pop.skip = true;
    act(n);
    cue(n === "LCLICK" ? "Click" : "Right-click", "", 500);
  }
}
