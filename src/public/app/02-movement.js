// Movement and scrolling on their way to the integration.
// A chapter of the page's script: all chapters share one scope (see CONTRIBUTING.md).
// ---------------------------------------------------------------- trackpad
// Movement is accumulated and flushed once per frame; the driver coalesces further. A frame is
// only asked for when something moved, so an idle page does no work.
let flushing = false;
const moved = () => {
  if (!flushing) {
    flushing = true;
    requestAnimationFrame(flush);
  }
};
function flush() {
  flushing = false;
  const dx = Math.trunc(accX),
    dy = Math.trunc(accY);
  if (dx || dy) {
    send({ t: "m", dx, dy });
    accX -= dx;
    accY -= dy;
  }
  if (fine) {
    const f = Math.trunc((accS * 120) / WHEEL_PX);
    if (f) {
      send({ t: "s", f });
      accS -= (f * WHEEL_PX) / 120;
    }
    return;
  } // over Wi-Fi: smooth
  const n = Math.trunc(accS / WHEEL_PX);
  if (n) {
    send({ t: "s", n });
    accS -= n * WHEEL_PX;
  }
}
// Scrolling with a finger, and the glide after it (off unless chosen): it starts at the speed of the last moments, slows down,
// and ends at once with the next touch or key, so that a Ctrl doesn't turn it into a zoom.
const tallyS = { n: 0, glides: 0, stopped: 0, long: 0, t: null };
function logScroll() {
  const c = tallyS;
  if (!c.n) return;
  send({
    t: "log",
    s:
      `scrolling: ${c.n} strokes, ${fine ? "fine steps" : "whole notches"}, ${c.glides} glides` +
      (c.glides ? `, longest ${Math.round(c.long)} ms, ${c.stopped} stopped by a touch or key` : ""),
  });
  c.n = c.glides = c.stopped = c.long = 0;
}
const glide = { on: false, trace: [], v: 0, t: 0, raf: 0, stopped: -1e9 };
function scrollPx(d) {
  accS += d;
  glide.trace.push([performance.now(), d]);
  if (glide.trace.length > 40) glide.trace.shift();
  moved();
}
function glideOff() {
  if (glide.raf) {
    cancelAnimationFrame(glide.raf);
    glide.raf = 0;
    accS = 0;
    glide.stopped = performance.now();
    tallyS.stopped++;
    tallyS.long = Math.max(tallyS.long, glide.stopped - glide.t0);
  }
  glide.trace = [];
}
function glideOn() {
  const now = performance.now(),
    last = glide.trace.filter((p) => now - p[0] < 100);
  glide.trace = [];
  tallyS.n++;
  clearTimeout(tallyS.t);
  tallyS.t = setTimeout(logScroll, 5000);
  if (!glide.on || last.length < 3) return;
  glide.v = last.reduce((n, p) => n + p[1], 0) / Math.max(16, now - last[0][0]);
  glide.v = Math.max(-3, Math.min(3, glide.v)); // px per ms
  if (Math.abs(glide.v) < 0.25) return;
  glide.t = glide.t0 = now;
  tallyS.glides++;
  const end = fine ? 0.02 : 0.12; // whole notches one by one at the end would look like stumbling
  glide.raf = requestAnimationFrame(function step() {
    const t = performance.now(),
      dt = Math.min(50, t - glide.t);
    glide.t = t;
    if (document.hidden || document.body.classList.contains("offline") || Math.abs(glide.v) < end) {
      glide.raf = 0;
      tallyS.long = Math.max(tallyS.long, t - glide.t0);
      if (!fine) accS = 0;
      return;
    }
    accS += glide.v * dt;
    glide.v *= Math.exp(-dt / 330);
    flush();
    glide.raf = requestAnimationFrame(step);
  });
}
addEventListener("pointerdown", glideOff, true);
addEventListener(
  "keydown",
  (e) => {
    if (!shiftHeld || e.key !== shiftHeld.key) glideOff();
  },
  true,
);

// preventDefault on pointerdown keeps the focus in the text box, so the keyboard stays open
// while the trackpad is used.
function track(el, onMove, onTap, onHold, onEnd) {
  let id = null,
    lx = 0,
    ly = 0,
    t0 = 0,
    travel = 0,
    holdTimer = null,
    held = false;
  el.addEventListener("pointerdown", (e) => {
    if (id !== null) return;
    id = e.pointerId;
    lx = e.clientX;
    ly = e.clientY;
    t0 = performance.now();
    travel = 0;
    held = false;
    el.setPointerCapture(id);
    el.classList.add("active");
    e.preventDefault();
    if (onHold)
      holdTimer = setTimeout(() => {
        if (travel < TAP_PX) {
          held = true;
          el.classList.add("hold");
          onHold();
        }
      }, HOLD_MS);
  });
  el.addEventListener("pointermove", (e) => {
    if (e.pointerId !== id) return;
    const dx = e.clientX - lx,
      dy = e.clientY - ly;
    lx = e.clientX;
    ly = e.clientY;
    if (Math.hypot(dx, dy) > 90) return; // same jump guard as the pad
    travel += Math.abs(dx) + Math.abs(dy);
    onMove(dx, dy);
    e.preventDefault();
  });
  const end = (e) => {
    if (e.pointerId !== id) return;
    clearTimeout(holdTimer);
    if (!held && onTap && performance.now() - t0 < TAP_MS && travel < TAP_PX) onTap();
    if (onEnd && e.type === "pointerup") onEnd();
    id = null;
    el.classList.remove("active", "hold");
  };
  el.addEventListener("pointerup", end);
  el.addEventListener("pointercancel", end);
}
