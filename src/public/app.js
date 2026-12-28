"use strict";
// The trackpad page: the same script on a page of the activity ("/") and in full screen ("/type").
(() => {
  const SENS = 1.4,
    ACCEL = 0.04,
    TAP_MS = 260,
    TAP_PX = 12;
  // from the settings: how long to hold, and how far a finger slides per wheel notch
  let HOLD_MS = 550,
    WHEEL_PX = 22,
    scrollDir = 1,
    effects = true,
    holding = true;
  // Holding: a finger never rests quite still, so what counts is how far it is from where it landed, not the
  // distance it covers trembling. It may roll up to HOLD_PX, and has to have settled (REST) before the hold
  // counts, so a slow slide isn't taken for one. Then DRAG_PX starts a drag; RIGHT_MS longer = right button.
  const HOLD_PX = 22,
    REST_PX = 6,
    REST_MS = 300,
    DRAG_PX = 14,
    RIGHT_MS = 900;
  // The page runs in the small web view panel of the activity ("/") and in the full-screen web view
  // ("/type"). The remote only shows its own keyboard in full screen, so typing lives there.
  const FULL = location.pathname === "/type";
  document.body.classList.toggle("full", FULL);
  // Pointer speed 1–5, chosen on the page and kept by the integration.
  const SPEEDS = [0, 0.6, 0.8, 1, 1.35, 1.8];
  let speed = 3,
    dragOK = false,
    rightOK = false;
  let ws = null,
    accX = 0,
    accY = 0,
    accS = 0,
    layout = "uk",
    layouts = {},
    sugOn = false,
    learned = 0,
    syms = "",
    caps = "",
    wifi = false,
    fine = false,
    ACC = "";
  const themeRgb = () => getComputedStyle(document.documentElement).getPropertyValue("--rgb").trim();
  ACC = themeRgb();
  const $ = (id) => document.getElementById(id);
  const dot = $("dot"),
    stxt = $("stxt"),
    note = $("note"),
    field = $("field");

  // Link health. Not connected (page <-> integration, or the PC over Bluetooth) turns the pad red
  // with what is wrong. A heartbeat catches a link that died while the remote slept: no answer
  // within 3.5 s and the page reconnects at once instead of dropping taps into a dead socket.
  let offT = null,
    lastPong = 0,
    pendingKb = 0,
    pendingFor = "type";
  function setOffline(on) {
    document.body.classList.toggle("offline", on);
    ACC = on ? "229,83,59" : themeRgb();
    try {
      kick();
      side.show();
    } catch (_) {}
  }
  function link(ok, now) {
    clearTimeout(offT);
    if (ok) setOffline(false);
    else if (now) setOffline(true);
    else offT = setTimeout(() => setOffline(true), 800);
  }
  function status(s) {
    const ok = s === "ready",
      err = s.startsWith("error");
    stxt.textContent = ok
      ? wifi
        ? "PC ready \u2022 Wi-Fi"
        : "PC ready"
      : s === "idle"
        ? "Reconnecting…"
        : s === "error: key"
          ? "API key not accepted – re-run the integration setup"
          : s === "error: pc"
            ? "PC not connected over Bluetooth"
            : s === "error: wifi"
              ? "PC not connected over Wi-Fi"
              : s === "error: both"
                ? "PC not connected over Wi-Fi or Bluetooth"
                : err
                  ? "PC not reachable – is Bluetooth connected?"
                  : s;
    dot.className = ok ? "ok" : err ? "err" : "wait";
    link(ok, err);
    if (ok && pendingKb) {
      if (performance.now() - pendingKb < 15000) send({ t: "open_kb", for: pendingFor });
      pendingKb = 0;
    }
  }
  function connect() {
    const sock = new WebSocket("ws://" + location.host + "/ws?p=" + (FULL ? "type" : "panel"));
    ws = sock;
    lastPong = performance.now();
    sock.onmessage = (e) => {
      try {
        const m = JSON.parse(e.data);
        lastPong = performance.now();
        if (m.t === "status") status(m.s);
        else if (m.t === "layouts") layouts = m.v;
        else if (m.t === "suggest") {
          sugOn = m.on;
          learned = m.learned;
          if (!sugOn) hideChip();
          if (!settings.hidden) showSettings();
        } else if (m.t === "sug") suggested(m);
        else if (m.t === "layout") {
          layout = m.v;
          syms = m.sym || "";
          caps = m.caps || "";
          side.build();
          $("layoutBtn").textContent = m.v.toUpperCase();
          if (!settings.hidden) showSettings();
        } else if (m.t === "skipped") note.textContent = m.n + " not typeable in " + (layouts[layout] || layout);
        else if (m.t === "speed") {
          speed = m.v;
          $("speedNow").textContent = "Speed " + m.v;
          if (!settings.hidden) showSettings();
        } else if (m.t === "options") setOptions(m);
        else if (m.t === "want") wanted(m.v);
        else if (m.t === "offer")
          send({ t: "take", id: m.id }); // a button of the remote: this page is here and does it
        else if (m.t === "btn") button(m.n);
        else if (m.t === "link") {
          wifi = m.on;
          fine = !!m.fine;
          if (stxt.textContent.startsWith("PC ready")) stxt.textContent = wifi ? "PC ready \u2022 Wi-Fi" : "PC ready";
          if (!settings.hidden) showSettings();
        } else if (m.t === "blocked") {
          const c = m.why === "click";
          cue(c ? "This click needs Wi-Fi and the new PC helper" : "Not possible here over Wi-Fi", "bad", 2000);
          if (!c) {
            note.textContent = "Windows blocks this over Wi-Fi";
            side.show();
          }
        } else if (m.t === "nosearch") cue("Search stopped", "bad", 2000);
        else if (m.t === "dragfail") {
          if (mb && mb.sticky) mb = null;
          pad.classList.remove("drag", "right");
          cue("PC helper didn\u2019t answer", "bad", 2000);
        } else if (m.t === "drag") {
          dragOK = m.on;
          rightOK = !!m.right;
          hint();
        } else if (m.t === "full") note.textContent = "Too much at once – some text was not sent";
        else if (m.t === "caret") pcFocus(m);
      } catch (_) {}
    };
    sock.onclose = () => {
      if (ws !== sock) return;
      status("idle");
      setTimeout(connect, 1000);
    };
  }
  function reconnectNow() {
    const old = ws;
    ws = null;
    status("idle");
    if (old) {
      old.onclose = null;
      old.onmessage = null;
      try {
        old.close();
      } catch (_) {}
    }
    connect();
  }
  setInterval(() => {
    if (!ws || ws.readyState !== 1) return;
    if (performance.now() - lastPong > 3500) {
      reconnectNow();
      return;
    }
    try {
      ws.send('{"t":"ping"}');
    } catch (_) {}
  }, 1000);
  // Back from sleep: check the link straight away (an unanswered check reconnects within ~1 s).
  document.addEventListener("visibilitychange", () => {
    if (document.hidden || !ws || ws.readyState !== 1) return;
    lastPong = Math.min(lastPong, performance.now() - 2500);
    try {
      ws.send('{"t":"ping"}');
    } catch (_) {}
  });
  const send = (o) => {
    if (ws && ws.readyState === 1) ws.send(JSON.stringify(o));
  };
  connect();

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

  // --- visuals: a soft glow under the finger, a fading trail, tap ripples, swipe arrows and the scroll ring
  const fx = { trail: [], ripples: [], arrows: [], finger: null, ring: 0, ringFlash: 0, running: false, drop: null };
  function sizeCanvas() {
    const r = pad.getBoundingClientRect(),
      d = devicePixelRatio || 1;
    cv.width = Math.round(r.width * d);
    cv.height = Math.round(r.height * d);
    cx2.setTransform(d, 0, 0, d, 0, 0);
  }
  addEventListener("resize", sizeCanvas);
  sizeCanvas();
  const local = (x, y) => {
    const r = pad.getBoundingClientRect();
    return { x: x - r.left, y: y - r.top };
  };
  function kick() {
    if (!fx.running) {
      fx.running = true;
      requestAnimationFrame(draw);
    }
  }
  // The finger's trail in the themes, drawn from the points it passed alone: nothing to keep, nothing moves once it is gone.
  const CELL = 12;
  const TRAILS = {
    terminal(pts, now, life) {
      // blocks on a grid that go out in steps
      const cells = new Map();
      for (let i = 0; i < pts.length; i++) {
        const b = pts[i],
          a = i && !b.first ? pts[i - 1] : b,
          n = Math.min(40, Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / CELL)));
        for (let j = 1; j <= n; j++)
          cells.set(Math.floor((a.x + ((b.x - a.x) * j) / n) / CELL) + "," + Math.floor((a.y + ((b.y - a.y) * j) / n) / CELL), b.t);
      }
      for (const [k, t] of cells) {
        const [x, y] = k.split(",");
        cx2.fillStyle = "rgba(" + ACC + "," + (Math.ceil((1 - (now - t) / life) * 4) / 4) * 0.6 + ")";
        cx2.fillRect(x * CELL, y * CELL, CELL - 2, CELL - 2);
      }
    },
    fire(pts, now, life) {
      // sparks that rise, shrink and cool down
      cx2.lineCap = "round";
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1],
          b = pts[i];
        if (b.first) continue;
        const n = Math.min(6, Math.max(1, Math.round(Math.hypot(b.x - a.x, b.y - a.y) / 9)));
        for (let j = 1; j <= n; j++) {
          const r = Math.abs(Math.sin((b.t % 1000) * 12.9898 + j * 78.233) * 43758.5453) % 1,
            k = (now - b.t) / life,
            r2 = (r * 7.31) % 1; // the same for a spark in every frame
          const x = a.x + ((b.x - a.x) * j) / n + (r - 0.5) * (8 + 34 * k),
            y = a.y + ((b.y - a.y) * j) / n - (14 + 46 * r2) * k * k + (r2 - 0.5) * 8;
          cx2.fillStyle =
            "rgba(255," + Math.round(215 - 150 * k) + "," + Math.round(120 * (1 - k) * (1 - k)) + "," + (0.95 * (1 - k)).toFixed(2) + ")";
          cx2.beginPath();
          cx2.arc(x, y, (1.2 + 3 * r) * (1 - k * 0.8), 0, Math.PI * 2);
          cx2.fill();
        }
      }
    },
    miami(pts, now, life) {
      // two neon tubes, side by side
      cx2.lineCap = cx2.lineJoin = "round";
      for (const [off, col] of [
        [-5, "255,79,176"],
        [5, "70,230,255"],
      ])
        for (const [w, al] of [
          [9, 0.22],
          [2.5, 0.95],
        ])
          for (let i = 1; i < pts.length; i++) {
            const a = pts[i - 1],
              b = pts[i],
              k = 1 - (now - b.t) / life;
            if (b.first) continue;
            cx2.strokeStyle = "rgba(" + col + "," + (al * k).toFixed(2) + ")";
            cx2.lineWidth = w;
            cx2.beginPath();
            cx2.moveTo(a.x + off, a.y + off);
            cx2.lineTo(b.x + off, b.y + off);
            cx2.stroke();
          }
    },
  };
  function draw(t) {
    const w = cv.width / (devicePixelRatio || 1),
      h = cv.height / (devicePixelRatio || 1);
    cx2.clearRect(0, 0, w, h);
    let busy = false;
    if (mode === "circle") {
      // the wheel
      const R = Math.min(w, h) * 0.3,
        mx = w / 2,
        my = h / 2;
      cx2.lineWidth = 2;
      cx2.strokeStyle = "rgba(" + ACC + "," + (0.18 + fx.ringFlash * 0.5) + ")";
      cx2.beginPath();
      cx2.arc(mx, my, R, 0, Math.PI * 2);
      cx2.stroke();
      if (fx.finger) {
        const a = fx.ring;
        cx2.fillStyle = "rgba(" + ACC + ",0.9)";
        cx2.beginPath();
        cx2.arc(mx + Math.cos(a) * R, my + Math.sin(a) * R, 5, 0, Math.PI * 2);
        cx2.fill();
      }
      if (fx.ringFlash > 0.01) {
        fx.ringFlash *= 0.85;
        busy = true;
      }
    }
    // trail
    const now = performance.now();
    if (!effects) fx.trail = fx.ripples = fx.arrows = []; // the hold and drag ring stays: it tells what happens
    const look = document.body.classList.contains("offline") ? "classic" : document.documentElement.dataset.theme,
      LIFE = { fire: 560, terminal: 420, miami: 340 }[look] || 260;
    fx.trail = fx.trail.filter((p) => now - p.t < LIFE);
    if (TRAILS[look]) {
      if (fx.trail.length) {
        TRAILS[look](fx.trail, now, LIFE);
        busy = true;
      }
    } else if (fx.trail.length > 1) {
      cx2.lineCap = "round";
      cx2.lineJoin = "round";
      for (let i = 1; i < fx.trail.length; i++) {
        const a = fx.trail[i - 1],
          b = fx.trail[i],
          k = 1 - (now - b.t) / 260;
        if (b.first) continue;
        cx2.strokeStyle = "rgba(" + ACC + "," + 0.45 * k + ")";
        cx2.lineWidth = 2 + 6 * k;
        cx2.beginPath();
        cx2.moveTo(a.x, a.y);
        cx2.lineTo(b.x, b.y);
        cx2.stroke();
      }
      busy = true;
    }
    // finger glow
    if (fx.finger) busy = true;
    if (fx.finger && effects && look === "terminal") {
      // a block cursor
      const q = (v) => Math.floor(v / CELL) * CELL;
      cx2.fillStyle = "rgba(" + ACC + ",.9)";
      cx2.fillRect(q(fx.finger.x) - CELL, q(fx.finger.y) - CELL, CELL * 2 - 2, CELL * 2 - 2);
    } else if (fx.finger && effects) {
      const f = fx.finger,
        gr = cx2.createRadialGradient(f.x, f.y, 0, f.x, f.y, 46);
      gr.addColorStop(0, shiftHeld ? "rgba(229,168,59,0.35)" : "rgba(" + ACC + ",0.30)");
      gr.addColorStop(1, "rgba(" + ACC + ",0)");
      cx2.fillStyle = gr;
      cx2.beginPath();
      cx2.arc(f.x, f.y, 46, 0, Math.PI * 2);
      cx2.fill();
      busy = true;
    }
    // Ring around the finger: fills up while holding, stays while dragging, and runs out after lifting
    // (until it is empty, another touch carries on the drag). It starts late, so taps don't flash.
    const ringAt = (x, y, part, col) => {
      cx2.lineCap = "round";
      cx2.lineWidth = 15;
      cx2.strokeStyle = "rgba(0,0,0,.5)"; // an edge, for themes with a picture
      cx2.beginPath();
      cx2.arc(x, y, 64, 0, Math.PI * 2);
      cx2.stroke();
      cx2.lineWidth = 7;
      cx2.strokeStyle = "rgba(255,255,255,.10)";
      cx2.beginPath();
      cx2.arc(x, y, 64, 0, Math.PI * 2);
      cx2.stroke();
      cx2.strokeStyle = col;
      cx2.beginPath();
      cx2.arc(x, y, 64, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * part);
      cx2.stroke();
      busy = true;
    };
    if (g && fx.finger && !shiftHeld) {
      const held = now - g.t0;
      if (mb && mb.drag) ringAt(fx.finger.x, fx.finger.y, 1, mb.right ? "#a78bfa" : "#3ccf7a");
      else if (mb || g.pressed) {
      } else if (g.right) ringAt(fx.finger.x, fx.finger.y, 1, "#a78bfa");
      else if (g.drag) ringAt(fx.finger.x, fx.finger.y, 1, "#3ccf7a");
      else if (g.held) ringAt(fx.finger.x, fx.finger.y, 1, "#e5a83b");
      else if (holding && mode !== "circle" && g.far < HOLD_PX && held > 150)
        ringAt(fx.finger.x, fx.finger.y, Math.min(1, (held - 150) / (HOLD_MS - 150)), "#e5a83b");
    } else if (fx.drop) ringAt(fx.drop.x, fx.drop.y, Math.max(0, 1 - (now - fx.drop.t) / DROP_MS), fx.drop.right ? "#a78bfa" : "#3ccf7a");
    // ripples
    fx.ripples = fx.ripples.filter((r) => now - r.t < 380);
    for (const r of fx.ripples) {
      const k = (now - r.t) / 380;
      cx2.strokeStyle = (r.c || "rgba(" + ACC + ",") + 0.6 * (1 - k) + ")";
      cx2.lineWidth = 2;
      busy = true;
      if (look === "terminal") {
        const q = 8 + 34 * k;
        cx2.strokeRect(r.x - q, r.y - q, 2 * q, 2 * q);
        continue;
      }
      cx2.beginPath();
      cx2.arc(r.x, r.y, 8 + 34 * k, 0, Math.PI * 2);
      cx2.stroke();
    }
    // swipe arrows: a chevron that slides out from the middle
    fx.arrows = fx.arrows.filter((a) => now - a.t < 320);
    for (const a of fx.arrows) {
      const k = (now - a.t) / 320,
        mx = w / 2 + a.dx * 40 * k,
        my = h / 2 + a.dy * 40 * k,
        s = 22;
      cx2.strokeStyle = "rgba(216,220,230," + 0.8 * (1 - k) + ")";
      cx2.lineWidth = 4;
      cx2.lineCap = "round";
      cx2.save();
      cx2.translate(mx, my);
      cx2.rotate(Math.atan2(a.dy, a.dx));
      cx2.beginPath();
      cx2.moveTo(-s / 2, -s);
      cx2.lineTo(s / 2, 0);
      cx2.lineTo(-s / 2, s);
      cx2.stroke();
      cx2.restore();
      busy = true;
    }
    if (busy || (mode === "circle" && fx.finger)) requestAnimationFrame(draw);
    else {
      fx.running = false;
      cx2.clearRect(0, 0, w, h);
      if (mode === "circle") drawIdleRing();
    }
  }
  function drawIdleRing() {
    const w = cv.width / (devicePixelRatio || 1),
      h = cv.height / (devicePixelRatio || 1),
      R = Math.min(w, h) * 0.3;
    cx2.clearRect(0, 0, w, h);
    cx2.lineWidth = 2;
    cx2.strokeStyle = "rgba(" + ACC + ",0.18)";
    cx2.beginPath();
    cx2.arc(w / 2, h / 2, R, 0, Math.PI * 2);
    cx2.stroke();
  }
  const ripple = (x, y, c) => {
    const p = local(x, y);
    fx.ripples.push({ x: p.x, y: p.y, t: performance.now(), c });
    kick();
  };
  const arrow = (dir) => {
    const d = { UP: [0, -1], DOWN: [0, 1], LEFT: [-1, 0], RIGHT: [1, 0] }[dir];
    fx.arrows.push({ dx: d[0], dy: d[1], t: performance.now() });
    kick();
  };

  // --- the label for hold and drag; the web view can neither vibrate nor play a sound
  const DROP_MS = 800;
  let cueT = null;
  function cue(text, cls, ms) {
    clearTimeout(cueT);
    $("cue").textContent = text;
    $("cue").className = cls || "";
    if (ms) cueT = setTimeout(() => cue(""), ms);
  }

  // --- keep the remote's screen on while the trackpad is in use (if the web view allows it)
  let wake = null,
    wakeIdle = null;
  function keepAwake() {
    clearTimeout(wakeIdle);
    wakeIdle = setTimeout(() => {
      if (wake) {
        wake.release().catch(() => {});
        wake = null;
      }
    }, 90000);
    if (wake || !navigator.wakeLock) return;
    navigator.wakeLock
      .request("screen")
      .then((w) => {
        wake = w;
        w.addEventListener("release", () => {
          wake = null;
        });
      })
      .catch(() => {});
  }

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
  // ---------------------------------------------------------------- the panel's buttons
  // Each does one thing with a tap and has related ones behind it. Hold it, or press and slide: they appear above it. Slide on to
  // one and let go, all in one go; or let go at once and tap one. Tapping the same thing again (Next tab, Undo) keeps them open.
  const more = (() => {
    const box = $("more"),
      HOLD = 320,
      SLIDE = 26;
    let from = null,
      byTouch = false,
      timer = null,
      hit = null,
      list = [];
    const A = (name, id, o) => ({
        name,
        run: () => {
          act(id);
        },
        ...o,
      }),
      again = { again: true };
    function items(g) {
      const mac = opts && opts.system === "mac";
      if (g === "SPEED")
        return [1, 2, 3, 4, 5].map((v) => ({
          name: String(v),
          on: v === speed,
          run: () => {
            setMode("pointer");
            send({ t: "speed", v });
          },
        }));
      if (g === "KEYS")
        return [
          A("Tab", "TAB", again),
          A("Enter", "ENTER"),
          A("Space", "SPACE"),
          A("Delete", "DELETE", again),
          A("Home", "HOME"),
          A("End", "END"),
          A("Right-click", "RCLICK"),
          A("Middle click", "MCLICK"),
        ];
      if (g === "EDIT")
        return [
          A("Cut", "CUT"),
          A("Paste", "PASTE"),
          A("Undo", "UNDO", again),
          A("Redo", "REDO", again),
          A("Select all", "SELECTALL"),
          A("Find", "FIND"),
          A("Save", "SAVE"),
          ...(mac ? [] : [A("History", "HISTORY")]),
        ];
      if (g === "WEB")
        return [
          A("Forward", "FWDNAV", again),
          A("Reload", "REFRESH"),
          A("New tab", "NEWTAB"),
          A("Next tab", "NEXTTAB", again),
          A("Zoom \u2212", "ZOOMOUT", again),
          A("Zoom +", "ZOOMIN", again),
          A("Reopen tab", "REOPENTAB"),
          A("Close tab", "CLOSETAB", { warn: true }),
        ];
      if (g === "WINDOWS")
        return mac
          ? [
              A("Switch app", "ALTTAB"),
              A("Mission Control", "TASKVIEW"),
              A("Desktop", "DESKTOP"),
              A("Close app", "CLOSEAPP", { warn: true }),
            ]
          : [
              A("Switch app", "ALTTAB"),
              A("Task view", "TASKVIEW"),
              A("Desktop", "DESKTOP"),
              A("Close app", "CLOSEAPP", { warn: true }),
              A("Left half", "SNAPL", again),
              A("Right half", "SNAPR", again),
              A("Bigger", "SNAPUP", again),
              A("Smaller", "SNAPDOWN", again),
              A("Full screen F11", "FULLSCREEN"),
              A("Other monitor", "MONITOR", again),
              A("Task Manager", "TASKMGR"),
              A("Screenshot", "SNIP"),
            ];
      const s = side.wanted(),
        pops = opts && opts.kbpop === "on";
      return [
        ...(s && !FULL ? [{ name: "Bigger keyboard", run: () => goFull("type") }] : []),
        ...(s ? [{ name: "Pop-up " + (pops ? "on" : "off"), on: pops, run: () => set("kbpop", pops ? "off" : "on") }] : []),
        ...(FULL ? [] : [{ name: "Full screen", run: () => goFull("full") }]),
        { name: "Settings", run: () => (FULL ? openSettings() : goFull("settings")) },
      ];
    }
    const TAP = {
      KEYS: () => act("ESC"),
      EDIT: () => act("COPY"),
      WEB: () => act("BACKNAV"),
      WINDOWS: () => act("START"),
      TYPE: () => {
        if (side.wanted()) side.open("the button");
        else if (FULL) document.body.classList.add("want");
        else goFull("type");
      },
      SPEED: () => setMode("pointer"),
    };
    function show(g, b) {
      hide();
      from = { g, b };
      menuHide("nothing, touched elsewhere");
      list = items(g);
      box.className = g === "SPEED" ? "down" : "";
      box.replaceChildren(
        ...list.map((it) => {
          const e = document.createElement("button");
          e.tabIndex = -1;
          e.textContent = it.name;
          e.className = (it.warn ? "warn " : "") + (it.on ? "on" : "");
          e.addEventListener("click", () => {
            if (!byTouch) return;
            run(it, "tapped");
          });
          return e;
        }),
      );
      box.hidden = false;
      b.classList.add("held");
      byTouch = false;
      keepAwake();
      later();
    }
    function later() {
      clearTimeout(timer);
      timer = setTimeout(hide, 8000, "nothing, ran out");
    }
    function hide(why) {
      clearTimeout(timer);
      if (box.hidden) return;
      box.hidden = true;
      mark(null);
      from.b.classList.remove("held");
      if (why) plog("menu " + from.g + ": " + why);
      from = null;
    }
    function mark(e) {
      if (hit === e) return;
      if (hit) hit.classList.remove("hit");
      hit = e;
      if (e) e.classList.add("hit");
    }
    function run(it, how) {
      const g = from.g;
      plog("menu " + g + ": " + it.name + ", " + how);
      if (it.again && how === "tapped") later();
      else hide();
      it.run();
      if (g !== "TYPE" && g !== "SPEED") cue(it.name, "", 600);
    }
    function attach(b, g) {
      let id = null,
        x0 = 0,
        y0 = 0,
        t = null,
        open = false;
      b.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        if (id !== null) return;
        const mine = from && from.b === b;
        hide(mine ? "nothing, closed" : "");
        if (mine) return;
        id = e.pointerId;
        x0 = e.clientX;
        y0 = e.clientY;
        open = false;
        try {
          b.setPointerCapture(id);
        } catch (_) {}
        b.classList.add("held");
        t = setTimeout(() => {
          open = true;
          show(g, b);
        }, HOLD);
      });
      b.addEventListener("pointermove", (e) => {
        if (e.pointerId !== id) return;
        const far = Math.hypot(e.clientX - x0, e.clientY - y0);
        if (!open && far > SLIDE) {
          clearTimeout(t);
          open = true;
          show(g, b);
        }
        if (open) {
          const o = document.elementFromPoint(e.clientX, e.clientY);
          mark(o && o.parentNode === box ? o : null);
        }
      });
      const up = (e) => {
        if (e.pointerId !== id) return;
        id = null;
        clearTimeout(t);
        if (!open) {
          b.classList.remove("held");
          if (e.type === "pointerup") TAP[g]();
          return;
        }
        if (!from) return;
        const i = hit ? [...box.children].indexOf(hit) : -1,
          o = document.elementFromPoint(e.clientX, e.clientY);
        if (e.type === "pointerup" && i >= 0) run(list[i], "slid to");
        else if (o && b.contains(o))
          setTimeout(() => {
            byTouch = true;
          }, 0);
        else hide("nothing, let go beside it");
      };
      b.addEventListener("pointerup", up);
      b.addEventListener("pointercancel", up);
    }
    // a touch beside it only closes it, and doesn't click anything on the PC
    addEventListener(
      "pointerdown",
      (e) => {
        if (!from || !byTouch || box.contains(e.target) || (e.target.closest && e.target.closest("button.more"))) return;
        e.preventDefault();
        e.stopPropagation();
        hide("nothing, touched beside it");
      },
      true,
    );
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) hide();
    });
    document.querySelectorAll("#buttons button").forEach((b) => attach(b, b.dataset.g));
    attach(document.querySelector("#top button[data-m=pointer]"), "SPEED");
    return { hide, isOpen: () => !!from };
  })();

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
      note.textContent = "Press HOME or tap the box to type";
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
  // ---------------------------------------------------------------- spelling suggestions
  // One word on a button, two if it could well be either, or nothing. The text only changes when it is tapped, and Backspace straight
  // after puts back what was typed. Going back to a word with Backspace offers it again.
  const chips = [$("chip"), $("chip2")];
  let sug = null,
    undo = null,
    gap = null,
    asked = null,
    askId = 0,
    askT = null,
    doneTo = 0,
    lastTouch = -1e9;
  const none2 = () => ({
    two: 0,
    asked: 0,
    known: 0,
    unsure: 0,
    quiet: 0,
    again: 0,
    shown: 0,
    taken: 0,
    ignored: 0,
    undone: 0,
    slowest: 0,
    keys: 0,
    touches: 0,
    composing: 0,
  });
  let tally2 = none2();
  addEventListener(
    "pointerdown",
    () => {
      lastTouch = performance.now();
    },
    true,
  );
  function hideChip() {
    sug = null;
    asked = null;
    clearTimeout(askT);
    for (const c of chips) c.hidden = true;
    side.show();
  }
  function ignore() {
    if (sug) {
      tally2.ignored++;
      send({ t: sug.back ? "undone" : "ignored", w: sug.w });
    }
    hideChip();
  }
  function ask(w, at, done, again) {
    const head = prev.slice(0, at).trim();
    asked = { id: ++askId, w, at, done, again, text: prev, t: performance.now() };
    send({ t: "word", id: askId, w, done, again, aim: side.aimOf(at, w.length), start: !head || /[.!?]["')]*$/.test(head) });
  }
  function typed(before) {
    const now = prev;
    clearTimeout(askT);
    if (undo && before === undo.after && now === before.slice(0, -1)) {
      // The typed word is back with its suggestion. Only going on without it teaches the word.
      const u = undo;
      undo = gap = null;
      tally2.undone++;
      hideChip();
      put(u.before);
      offer({ w: u.w, at: u.at, s: u.s, back: true });
      return;
    }
    undo = null;
    if (gap !== null && before === gap) {
      // the space was added by the button, so don't double it
      const c = now.slice(gap.length);
      if (now.startsWith(gap) && /^[ .,;:!?)]$/.test(c)) put(c === " " ? gap : gap.slice(0, -1) + c);
      gap = null;
      if (prev !== now) return;
    }
    gap = null;
    if (!sugOn) return;
    if (sug && now.slice(sug.at, sug.at + sug.w.length) !== sug.w) hideChip(); // corrected by hand
    if (sug && /[A-Za-z']/.test(now[sug.at + sug.w.length] || "")) hideChip(); // the word goes on
    if (now.length < doneTo) doneTo = now.length;
    if (now.length < before.length && before.startsWith(now)) {
      // back at the end of a finished word: offer it again
      const b = /(?:^|[\s("])([A-Za-z'\u2019]+)([.,;:!?)]{0,2}\s+)?$/.exec(now);
      if (b && (b[2] || !/[A-Za-z'\u2019]/.test(before[now.length]))) {
        const at = now.indexOf(b[1], b.index);
        askT = setTimeout(() => {
          if (!sug && prev === now) ask(b[1], at, true, true);
        }, 120);
      }
      return;
    }
    // Only for text added at the end. The caret says nothing yet: the remote's keyboard moves it after this event.
    if (now.length <= before.length || !now.startsWith(before)) return;
    // the last finished word, also when the space and the next letter arrive together
    let m = /(?:^|[\s("])([A-Za-z'\u2019]+)[.,;:!?)]{0,2}\s+[^\s]*$/.exec(now);
    if (m) {
      const at = now.indexOf(m[1], m.index),
        end = at + m[1].length;
      if (end > doneTo) {
        doneTo = end;
        if (sug && sug.at === at) return;
        ignore();
        ask(m[1], at, true);
        return;
      }
    }
    // no space yet: it may be the last word before Enter
    m = /(?:^|[\s("])([A-Za-z'\u2019]+)$/.exec(now);
    if (m) {
      const at = now.length - m[1].length;
      askT = setTimeout(() => {
        if (!sug && !asked && prev === now) ask(m[1], at, false);
      }, 500);
    }
  }
  function suggested(m) {
    if (!asked || m.id !== asked.id) return;
    const a = asked;
    asked = null;
    tally2.slowest = Math.max(tally2.slowest, Math.round(performance.now() - a.t));
    if (a.again) tally2.again++;
    else if (a.done) {
      tally2.asked++;
      if (m.why) tally2[m.why]++;
    }
    if (!m.s || !sugOn || (a.done ? !prev.startsWith(a.text) : prev !== a.text)) return;
    offer({ w: a.w, at: a.at, s: m.s });
  }
  function offer(o) {
    sug = o;
    tally2.shown++;
    if (o.s[1]) tally2.two++;
    chips.forEach((c, i) => {
      c.textContent = o.s[i] || "";
      c.hidden = !o.s[i];
    });
    field.scrollLeft = field.scrollWidth;
    side.show();
  }
  function put(text) {
    field.value = text;
    field.setSelectionRange(text.length, text.length);
    sync(true);
    side.show();
  }
  function take(i) {
    if (!sug || !sug.s[i]) return;
    const { w, at } = sug,
      all = sug.s,
      s = all[i],
      before = prev,
      rest = before.slice(at + w.length),
      after = before.slice(0, at) + s + (rest || " ");
    tally2.taken++;
    hideChip();
    put(after);
    undo = { w, at, s: all, before, after };
    gap = rest ? null : after;
  }
  chips.forEach((chip, i) => press(chip, () => take(i)));
  function logSuggestions() {
    const c = tally2;
    tally2 = none2();
    if (!c.keys) return;
    plog(`typing: ${c.keys} changes, touches seen ${c.touches}, composing ${c.composing}`);
    if (sugOn) plog(`words: ${c.asked} checked, ${c.known} fine, ${c.unsure} unsure, ${c.quiet} kept quiet, ${c.again} gone back to`);
    if (sugOn)
      plog(
        `suggestions: ${c.shown} shown (${c.two} with two words), ${c.taken} taken, ${c.ignored} ignored, ${c.undone} undone, slowest answer ${c.slowest} ms`,
      );
  }

  setInterval(logSuggestions, 60000); // the log can be read while the box is still open
  field.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      e.stopPropagation();
      ignore();
      send({ t: "a", n: "ENTER" });
      resetField();
    } else if (e.key === "Backspace" && field.value === "") {
      e.preventDefault();
      send({ t: "a", n: "BACKSPACE" });
    } else if (e.key === "Tab") {
      e.preventDefault();
      send({ t: "a", n: "TAB" });
      resetField();
    } else if (e.key.startsWith("Arrow")) {
      e.preventDefault();
      e.stopPropagation();
      act(e.key.slice(5).toUpperCase());
    }
  });
  field.addEventListener("focus", () => document.body.classList.add("typing"));
  field.addEventListener("blur", () => {
    document.body.classList.remove("typing");
    resetField();
    logSuggestions();
  });
  document.querySelectorAll("button[data-k]").forEach((b) =>
    press(b, () => {
      if (b.dataset.k === "BACKSPACE" && field.value) {
        const before = prev;
        put(Array.from(field.value).slice(0, -1).join(""));
        typed(before);
      } else {
        if (b.dataset.k === "ENTER") ignore();
        send({ t: "a", n: b.dataset.k });
        if (b.dataset.k === "ENTER") resetField();
      }
    }),
  );
  // All layouts at a glance; a tap beside the list closes it.
  const picker = $("picker");
  function pickLayout() {
    if (document.activeElement === field) field.blur();
    picker.replaceChildren(
      ...Object.entries(layouts).map(([id, name]) => {
        const b = document.createElement("button");
        b.tabIndex = -1;
        b.textContent = name;
        b.dataset.l = id;
        b.className = id === layout ? "on" : "";
        return b;
      }),
    );
    picker.hidden = false;
  }
  press($("layoutBtn"), pickLayout);
  // on click, not on touch: the finger that opened or closes the list must not reach what lies under it
  picker.addEventListener("click", (e) => {
    const id = e.target.dataset.l;
    if (id) send({ t: "layout", v: id });
    picker.hidden = true;
  });
  // ---------------------------------------------------------------- the sideways keyboard
  // Drawn by the page, for a remote turned on its side: wider keys than the remote's own keyboard can have, and it knows where
  // the finger landed. What it types goes through the same text box, so layouts and suggestions work as ever.
  const side = (() => {
    const box = $("side"),
      H = 480,
      BAR = 56,
      GAP = 5;
    const ROWS = {
      de: ["qwertzuiop\u00fc", "asdfghjkl\u00f6\u00e4", "yxcvbnm\u00df"],
      ch: ["qwertzuiop\u00fc", "asdfghjkl\u00f6\u00e4", "yxcvbnm\u00e9\u00e0\u00e8"],
      fr: ["azertyuiop", "qsdfghjklm", "wxcvbn\u00e9\u00e8\u00e0\u00e7\u00f9"],
      es: ["qwertyuiop", "asdfghjkl\u00f1", "zxcvbnm"],
      it: ["qwertyuiop\u00e8", "asdfghjkl\u00f2\u00e0", "zxcvbnm\u00f9\u00ec"],
      se: ["qwertyuiop\u00e5", "asdfghjkl\u00f6\u00e4", "zxcvbnm"],
      no: ["qwertyuiop\u00e5", "asdfghjkl\u00f8\u00e6", "zxcvbnm"],
      dk: ["qwertyuiop\u00e5", "asdfghjkl\u00e6\u00f8", "zxcvbnm"],
    };
    let W = 800,
      keys = [],
      layer = "abc",
      shift = 0,
      mod = null,
      aims = [],
      cur = null,
      rep = null,
      last = null,
      hideTxt = false,
      shiftAt = 0,
      leaving = false;
    const none = () => ({ keys: 0, caught: 0, back: 0, between: 0, busy: 0, at: 0 });
    let tally3 = none();
    const icon = (k) => document.querySelector("#typebar button[data-k=" + k + "] svg").cloneNode(true);
    // a key: [label, width, what it does, class]
    const chr = (c) => [c, 1, { c }],
      K = (label, w, does, cls) => [label, w, does, cls === undefined ? "s" : cls];
    function rows() {
      const [a, b, c] = ROWS[layout] || ["qwertyuiop", "asdfghjkl'", "zxcvbnm"],
        mac = opts && opts.system === "mac",
        bk = K("BACKSPACE", 1.5, { back: 1 }),
        en = K("ENTER", 1.5, { enter: 1 });
      const digits = [K("Esc", 1, { n: "ESC" }), ..."1234567890"].map((x) => (typeof x === "string" ? chr(x) : x)).concat([bk]),
        sh = K("Shift", 1.5, { shift: 1 });
      const foot = [
        K(layer === "sym" ? "abc" : "&123", 1.2, { layer: "sym" }),
        K("Fn", 0.9, { layer: "fn" }),
        K("Ctrl", 0.95, { mod: "CTRL" }),
        K(mac ? "Cmd" : "Win", 0.95, { mod: "WIN" }),
        K(mac ? "Opt" : "Alt", 0.95, { mod: "ALT" }),
        K("space", 3, { c: " " }),
        chr(","),
        chr("."),
        K("Tab", 0.95, { n: "TAB" }),
      ];
      if (layer === "sym") {
        const s = [...syms],
          n = Math.ceil(s.length / 3);
        return [digits, ...[0, 1, 2].map((i) => s.slice(i * n, i * n + n).map(chr)).map((r, i) => (i === 2 ? [...r, en] : r)), foot];
      }
      if (layer === "fn") {
        const N = (l, n) => K(l, 1, { n });
        return [
          Array.from({ length: 12 }, (_, i) => N("F" + (i + 1), "F" + (i + 1))).concat([bk]),
          [
            N("Ins", "INSERT"),
            N("Del", "DELETE"),
            N("Home", "HOME"),
            N("End", "END"),
            N("Pg up", "PGUP"),
            N("Pg dn", "PGDN"),
            N("PrtSc", "PRTSC"),
            N("Play", "PLAYPAUSE"),
          ],
          [
            N("Left", "LEFT"),
            N("Up", "UP"),
            N("Down", "DOWN"),
            N("Right", "RIGHT"),
            N("Tasks", "TASKVIEW"),
            N("Desktop", "DESKTOP"),
            N(mac ? "Cmd Tab" : "Alt Tab", "ALTTAB"),
          ],
          [
            sh,
            N("All", "SELECTALL"),
            N("Copy", "COPY"),
            N("Cut", "CUT"),
            N("Paste", "PASTE"),
            N("Undo", "UNDO"),
            N("Find", "FIND"),
            N("Save", "SAVE"),
            en,
          ],
          foot,
        ];
      }
      return [digits, [...a].map(chr), [...b].map(chr), [sh, ...[...c].map(chr), en], foot];
    }
    function add(label, x, y, w, h, does, cls) {
      const d = document.createElement("div");
      d.className = cls || "";
      d.style.cssText = `left:${x}px;top:${y}px;width:${w}px;height:${h}px`;
      if (does && (does.back || does.enter)) d.append(icon(label));
      else d.textContent = label;
      box.append(d);
      const k = { x, y, w, h, does, el: d, label };
      if (does) keys.push(k);
      return k;
    }
    let txt,
      pick,
      flipped = false;
    function build() {
      if (shift === 2 && !locks.has("SHIFT")) shift = 0; // let go on the pad
      if (box.hidden) return;
      const T = innerHeight,
        S = innerWidth;
      W = FULL ? 800 : Math.max(560, Math.min(800, Math.round((T * H) / S)));
      box.classList.toggle("slim", W < 700); // in the panel: as long as there is room
      const zoom = Math.min(T / W, S / H);
      flipped = opts && opts.kbflip === "yes";
      box.style.width = W + "px";
      box.style.height = H + "px";
      box.style.transform = flipped
        ? `translate(${(S - H * zoom) / 2}px, ${T - (T - W * zoom) / 2}px) rotate(-90deg) scale(${zoom})`
        : `translate(${S - (S - H * zoom) / 2}px, ${(T - W * zoom) / 2}px) rotate(90deg) scale(${zoom})`;
      box.replaceChildren();
      keys = [];
      cur = null;
      txt = add("", GAP, GAP, W - 2 * GAP, BAR - GAP, null, "txt");
      pick = [0, 1].map((i) => add("", 0, GAP, 120, BAR - GAP, { pick: i }, "sug"));
      add("Turn", W - 146, GAP, 68, BAR - GAP, { flip: 1 }, "s");
      add("Close", W - 73, GAP, 68, BAR - GAP, { close: 1 }, "s");
      const all = rows(),
        h = (H - BAR - GAP) / all.length;
      all.forEach((r, i) => {
        const sum = r.reduce((n, k) => n + k[1], 0),
          u = Math.min(110, (W - GAP) / sum);
        let x = GAP / 2 + (W - GAP - u * sum) / 2;
        for (const [label, w, does, cls] of r) {
          add(label, x + GAP / 2, BAR + GAP / 2 + i * h + GAP / 2, w * u - GAP, h - GAP, does, cls);
          x += w * u;
        }
      });
      paint();
      show();
    }
    const up = (c) => {
      const u = c.toUpperCase();
      return /^[A-Z]$/.test(u) || caps.includes(u) ? u : c;
    };
    function paint() {
      for (const k of keys) {
        const d = k.does;
        if (d.c && layer === "abc") k.el.textContent = d.c === " " ? k.label : shift ? up(d.c) : d.c;
        if (d.shift) {
          k.el.classList.toggle("on", shift === 1);
          k.el.classList.toggle("lock", shift === 2);
        }
        if (d.mod) {
          k.el.classList.toggle("lock", locks.has(d.mod));
          k.el.classList.toggle("on", !locks.has(d.mod) && mods().includes(d.mod));
        }
        if (d.layer) k.el.classList.toggle("on", layer === d.layer);
      }
    }
    // the line at the top: what was typed, and the suggestions
    function show() {
      if (box.hidden || !txt) return;
      const s = sug ? sug.s : [];
      let right = W - 151;
      for (const i of [1, 0]) {
        const k = pick[i],
          on = !!s[i];
        k.el.hidden = !on;
        k.el.style.display = on ? "" : "none";
        k.on = on;
        if (!on) continue;
        k.el.textContent = s[i];
        k.w = Math.min(190, 34 + s[i].length * 13);
        k.x = right - k.w;
        right = k.x - GAP;
        k.el.style.left = k.x + "px";
        k.el.style.width = k.w + "px";
      }
      txt.el.style.width = right - GAP + "px";
      const off = document.body.classList.contains("offline");
      txt.el.classList.toggle("empty", off || !prev);
      txt.el.classList.toggle("off", off);
      txt.el.textContent = off
        ? stxt.textContent
        : prev
          ? (hideTxt ? "\u2022".repeat(Math.min(40, prev.length)) : prev.slice(-60)) + "|"
          : note.textContent || field.placeholder.replace("Tap to type", "Typing");
    }
    // screen -> keyboard
    function local2(e) {
      const r = box.getBoundingClientRect(),
        z = r.height / W;
      return flipped ? [(r.bottom - e.clientY) / z, (e.clientX - r.left) / z] : [(e.clientY - r.top) / z, (r.right - e.clientX) / z];
    }
    const dist = (k, x, y) => Math.hypot(Math.max(k.x - x, 0, x - k.x - k.w), Math.max(k.y - y, 0, y - k.y - k.h));
    function keyAt(x, y) {
      let best = null,
        d = 1e9;
      for (const k of keys) {
        if (k.does.pick !== undefined && !k.on) continue;
        const q = dist(k, x, y);
        if (q < d) {
          d = q;
          best = k;
        }
      }
      return d < 40 ? best : null;
    }
    // the letter next to it, if the finger landed well off the middle of the key
    function nearly(k, x, y) {
      const ox = (x - k.x - k.w / 2) / k.w,
        oy = (y - k.y - k.h / 2) / k.h;
      if (Math.max(Math.abs(ox), Math.abs(oy)) < 0.27) return " ";
      let best = null,
        d = 1e9;
      for (const q of keys) {
        if (q === k || !/^[a-z]$/.test(q.does.c || "")) continue;
        const n = dist(q, x, y);
        if (n < d) {
          d = n;
          best = q;
        }
      }
      return best && d < 26 ? best.does.c : " ";
    }
    // Ctrl, Alt, Win and Shift, also several together: one tap for the next key, two quick ones to lock, another to let go
    const mods = () => [...new Set([...locks].filter((m) => m !== "SHIFT").concat(mod ? mod.split("+") : []))],
      held = () => [...mods(), ...(shift ? ["SHIFT"] : [])].join("+");
    let modAt = 0,
      modLast = null;
    function toggleMod(m) {
      const now = performance.now(),
        l = mod ? mod.split("+") : [],
        twice = modLast === m && now - modAt < 450;
      modAt = now;
      modLast = m;
      if (locks.has(m)) {
        locks.delete(m);
        modLast = null;
        plog("lock ended on the keyboard: " + m);
      } else if (twice && l.includes(m)) {
        locks.add(m);
        plog("locked " + m);
        mod = l.filter((x) => x !== m).join("+") || null;
      } else mod = (l.includes(m) ? l.filter((x) => x !== m) : [...l, m]).join("+") || null;
      showLocks();
      paint();
    }
    function setShift(v) {
      shift = v;
      if (v === 2) {
        locks.add("SHIFT");
        plog("locked SHIFT");
      } else locks.delete("SHIFT");
      showLocks();
      paint();
    }
    function unshift() {
      if (shift === 1) {
        shift = 0;
        paint();
      }
    }
    function type(c, aim) {
      if (mods().length) {
        ignore();
        send({ t: "combo", mod: held(), k: c });
        mod = null;
        unshift();
        paint();
        act0();
        return;
      }
      const s = shift && layer === "abc" ? up(c) : c,
        before = prev;
      tally2.keys++;
      aims.length = before.length;
      aims[before.length] = aim || " ";
      if (aim && aim !== " ") tally3.between++;
      put(before + s);
      typed(before);
      unshift();
    }
    function back() {
      tally3.back++;
      if (mods().length) {
        send({ t: "combo", mod: held(), k: "BACKSPACE" });
        mod = null;
        unshift();
        paint();
        act0();
        return;
      }
      if (!prev) {
        send({ t: "a", n: "BACKSPACE" });
        return;
      }
      const before = prev;
      tally2.keys++;
      put(Array.from(before).slice(0, -1).join(""));
      typed(before);
    }
    function run(k, x, y) {
      const d = k.does;
      if (d.c) type(d.c, layer === "abc" && /[a-z]/.test(d.c) ? nearly(k, x, y) : " ");
      else if (d.back) back();
      else if (d.enter) {
        ignore();
        if (held()) send({ t: "combo", mod: held(), k: "ENTER" });
        else send({ t: "a", n: "ENTER" });
        mod = null;
        unshift();
        paint();
        resetField();
      } else if (d.n) {
        ignore();
        if (held()) send({ t: "combo", mod: held(), k: d.n });
        else send({ t: "a", n: d.n });
        mod = null;
        unshift();
        paint();
        act0();
      } else if (d.shift) {
        const now = performance.now();
        setShift(shift === 2 ? 0 : shift === 1 ? (now - shiftAt < 450 ? 2 : 0) : 1);
        shiftAt = now;
      } else if (d.mod) toggleMod(d.mod);
      else if (d.layer) {
        layer = layer === d.layer ? "abc" : d.layer;
        build();
      } else if (d.pick !== undefined) take(d.pick);
      else if (d.flip) set("kbflip", flipped ? "no" : "yes");
      else if (d.close) leaving = true; // when the finger is off, so it doesn't reach what lies under
    }
    function down(e) {
      const [x, y] = local2(e),
        now = performance.now(),
        k = keyAt(x, y);
      up2();
      last = { x, y, t: now };
      if (!k) return;
      if (tally3.at && now - tally3.at < 2000) tally3.busy += now - tally3.at;
      tally3.at = now;
      tally3.keys++;
      cur = k;
      k.el.classList.add("hit");
      setTimeout(() => k.el.classList.remove("hit"), 110);
      keepAwake();
      run(k, x, y);
      let n = 0; // should the finger's release get lost, it ends by itself
      if (k.does.back || ["LEFT", "RIGHT", "UP", "DOWN"].includes(k.does.n))
        rep = setTimeout(function again() {
          if (box.hidden || document.hidden || ++n > 100) return;
          run(k, x, y);
          rep = setTimeout(again, 75);
        }, 450);
    }
    function up2() {
      clearTimeout(rep);
      rep = null;
      cur = null;
    }
    // Come up by itself and not used yet, it may be in the way: then a slide sends it off and moves the pointer straight on. So the
    // first key waits until it is clear that the finger taps, and a slide types nothing.
    const SLIDE_PX = 28;
    let fresh = false,
      first = null,
      slid = null;
    const commit = () => {
      const e = first;
      first = null;
      clearTimeout(e.timer);
      fresh = false;
      down(e.at);
    };
    function slide(e) {
      const v = Math.hypot(e.clientX - slid.x, e.clientY - slid.y);
      if (v > 90) {
        slid.x = e.clientX;
        slid.y = e.clientY;
        return;
      }
      const f = SENS * SPEEDS[speed] * (1 + Math.min(v, 40) * ACCEL);
      accX += (e.clientX - slid.x) * f;
      accY += (e.clientY - slid.y) * f;
      slid.x = e.clientX;
      slid.y = e.clientY;
      moved();
    }
    box.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      if (!fresh) {
        down(e);
        return;
      }
      const at = { clientX: e.clientX, clientY: e.clientY };
      keepAwake();
      first = {
        at,
        far: 0,
        timer: setTimeout(() => {
          if (first && first.far < 10) commit();
        }, 400),
      }; // resting on a key: Backspace may repeat
    });
    // The screen reports one finger. When the next thumb lands before the last one has left, that finger seems to jump: a new key.
    box.addEventListener("pointermove", (e) => {
      if (slid) {
        slide(e);
        return;
      }
      if (first) {
        const d = Math.hypot(e.clientX - first.at.clientX, e.clientY - first.at.clientY);
        if (d - first.far > 90) {
          commit();
          tally3.caught++;
          down(e);
          return;
        } // the other thumb
        first.far = Math.max(first.far, d);
        if (d < SLIDE_PX) return;
        clearTimeout(first.timer);
        slid = { x: first.at.clientX, y: first.at.clientY };
        first = null;
        fresh = false;
        box.style.opacity = 0;
        slide(e);
        return; // gone from view at once, really closed when the finger is off
      }
      if (!last) return;
      const [x, y] = local2(e),
        now = performance.now(),
        far = Math.hypot(x - last.x, y - last.y);
      if (far > 95 && now - last.t < 120) {
        tally3.caught++;
        down(e);
      } else last = { x, y, t: now };
    });
    for (const n of ["pointerup", "pointercancel"])
      box.addEventListener(n, () => {
        if (slid) {
          slid = null;
          close("slid away");
          return;
        }
        if (first) commit();
        up2();
        last = null;
        if (leaving) close("Close");
      });
    function log() {
      const c = tally3;
      tally3 = none();
      if (!c.keys) return;
      plog(
        `sideways keyboard: ${c.keys} keys, ${c.busy ? Math.round(c.keys / (c.busy / 60000)) : 0} a minute, ${c.caught} caught while another finger was down, ${c.back} backspaces, ${c.between} between two keys`,
      );
    }
    setInterval(log, 60000);
    function open(via, byItself) {
      fresh = byItself === true;
      first = slid = null;
      box.style.opacity = "";
      if (document.activeElement === field) field.blur();
      resetField();
      layer = "abc";
      shift = locks.has("SHIFT") ? 2 : 0;
      mod = null;
      box.hidden = false;
      build();
      plog("sideways keyboard open via " + via);
    }
    function close(via) {
      leaving = pop.open = fresh = false;
      if (first) clearTimeout(first.timer);
      first = slid = null;
      box.style.opacity = "";
      if (box.hidden) return;
      up2();
      last = null;
      box.hidden = true;
      log();
      logSuggestions();
      resetField();
      plog("sideways keyboard closed: " + via);
      if (guest === "type") leave("the keyboard is closed");
    }
    // the d-pad turns with the remote
    const TURN = { UP: "LEFT", LEFT: "DOWN", DOWN: "RIGHT", RIGHT: "UP" },
      BACKTURN = { LEFT: "UP", DOWN: "LEFT", RIGHT: "DOWN", UP: "RIGHT" };
    return {
      build,
      show,
      open,
      close,
      dismiss: (why) => {
        if (!fresh) return false;
        close(why);
        return true;
      },
      isOpen: () => !box.hidden,
      wanted: () => !!opts && opts.kb === "sideways",
      dpad: (n) => (box.hidden ? n : (flipped ? BACKTURN : TURN)[n] || n),
      aimOf: (at, n) => (box.hidden ? undefined : Array.from({ length: n }, (_, i) => aims[at + i] || " ").join("")),
      secret: (on) => {
        hideTxt = on;
        show();
      },
    };
  })();
  addEventListener("resize", side.build);
  $("typebar").addEventListener("pointerdown", (e) => {
    if (side.wanted() && !e.target.closest("button")) {
      e.preventDefault();
      side.open("tap");
    }
  });
  // ---------------------------------------------------------------- settings (full screen)
  // Kept by the integration, so the panel and the full screen share them. Built afresh after every change.
  const settings = $("settings");
  let opts = null,
    keys = [],
    version = "",
    slot = null,
    kbPage = false,
    started = false,
    sure = false;
  const HOLDS = { short: 400, normal: 550, long: 800 },
    WHEELS = [0, 44, 32, 22, 15, 10];
  function setOptions(m) {
    opts = m.v;
    keys = m.keys;
    version = m.version;
    holding = opts.hold !== "off";
    HOLD_MS = HOLDS[opts.hold] || HOLDS.normal;
    hint();
    WHEEL_PX = WHEELS[opts.scrollspeed];
    if (document.documentElement.dataset.theme !== opts.theme) {
      document.documentElement.dataset.theme = opts.theme;
      if (!document.body.classList.contains("offline")) ACC = themeRgb();
      if (mode === "circle") drawIdleRing();
    }
    scrollDir = opts.scroll === "reversed" ? -1 : 1;
    glide.on = opts.glide === "on";
    if (!glide.on) glideOff();
    effects = opts.effects === "on";
    chMode = opts.ch;
    document.body.classList.toggle("sideways", side.wanted());
    if (!side.wanted()) {
      side.close("settings");
      unlock();
    }
    showLocks();
    side.build();
    document.body.classList.toggle("stripleft", opts.strip === "left");
    document.body.classList.toggle("nostrip", opts.strip === "off");
    sizeCanvas();
    const mac = opts.system === "mac";
    $("startName").textContent = mac ? "Search" : "Start";
    document.querySelectorAll("#quick button").forEach((b, i) => {
      b.dataset.a = opts.quick[i];
      b.textContent = keyOf(opts.quick[i]).short;
    });
    document.body.classList.toggle("quickrow", opts.quickrow === "on");
    sizeCanvas();
    if (!started) {
      started = true;
      if (opts.start !== "last") setMode(opts.start);
    }
    if (!settings.hidden) showSettings();
  }
  const keyOf = (id) => keys.find((k) => k.id === id) || { short: "\u2013", name: "" };
  function el(tag, props, ...kids) {
    const e = Object.assign(document.createElement(tag), props);
    e.append(...kids);
    return e;
  }
  function btn(text, on, fn, cls) {
    // on click: the finger mustn't reach what the next screen shows there
    const b = el("button", { tabIndex: -1, textContent: text, className: on ? "on" : cls || "" });
    b.addEventListener("click", fn);
    return b;
  }
  const row = (name, ...what) => el("div", { className: "set" }, el("span", { textContent: name }), ...what);
  const set = (k, v) => send({ t: "set", k, v });
  const choice = (name, k, all) =>
    row(name, el("div", { className: "seg" }, ...Object.entries(all).map(([v, t]) => btn(t, opts[k] === v, () => set(k, v)))));
  const stepper = (name, v, fn) =>
    row(
      name,
      btn("\u2212", false, () => v > 1 && fn(v - 1), "go"),
      el("output", { textContent: v }),
      btn("+", false, () => v < 5 && fn(v + 1), "go"),
    );
  function showSettings() {
    if (!opts) return;
    const head = (title, ...b) => el("header", {}, el("b", { textContent: title }), ...b),
      h = (t) => el("h2", { textContent: t });
    if (slot !== null) {
      // choosing the quick keys: tap a button, then what it does
      settings.replaceChildren(
        head(
          "Quick keys",
          btn("Back", false, () => {
            slot = null;
            showSettings();
          }),
        ),
        choice("Row of quick keys above the buttons", "quickrow", { on: "On", off: "Off" }),
        choice("Copy menu after a drag", "menu", { on: "On", off: "Off" }),
        el("p", { textContent: "Tap a quick key, then choose what it does." }),
        el(
          "div",
          { className: "keys" },
          ...opts.quick.map((id, i) =>
            btn(keyOf(id).short, i === slot, () => {
              slot = i;
              showSettings();
            }),
          ),
        ),
        h("What it does"),
        el(
          "div",
          { className: "pick" },
          ...keys.map((k) => btn(k.name, k.id === opts.quick[slot], () => set("quick", { at: slot, id: k.id }))),
        ),
      );
      return;
    }
    if (kbPage) {
      settings.replaceChildren(
        head(
          "Keyboard",
          btn("Back", false, () => {
            kbPage = false;
            showSettings();
          }),
        ),
        choice("Typing with", "kb", { remote: "Remote's", sideways: "Sideways" }),
        ...(opts.kb === "sideways" ? [choice("Open when I click into text", "kbpop", { on: "On", off: "Off" })] : []),
        row("Layout on the computer", btn(layouts[layout] || layout, false, pickLayout, "go")),
        row(
          "Spelling suggestions (English)",
          el(
            "div",
            { className: "seg" },
            btn("On", sugOn, () => send({ t: "suggest", on: true })),
            btn("Off", !sugOn, () => send({ t: "suggest", on: false })),
          ),
        ),
        ...(learned
          ? [
              row(
                learned + (learned === 1 ? " learned word" : " learned words"),
                btn("Forget", false, () => send({ t: "forget" }), "go"),
              ),
            ]
          : []),
      );
      return;
    }
    settings.replaceChildren(
      head(
        "Settings",
        btn(sure ? "Sure?" : "Reset", sure, () => {
          if (sure) send({ t: "defaults" });
          sure = !sure;
          showSettings();
        }),
        btn("Done", false, () => {
          settings.hidden = true;
          if (guest === "settings") leave("the settings are done");
        }),
      ),
      h("Look"),
      choice("Theme", "theme", { classic: "Classic", fire: "Fire", miami: "Miami", terminal: "Terminal" }),
      choice("Touch effects", "effects", { on: "On", off: "Off" }),
      h("Pointer"),
      stepper("Speed", speed, (v) => send({ t: "speed", v })),
      choice("Hold gestures", "hold", { off: "Off", short: "Short", normal: "Normal", long: "Long" }),
      choice("CH+ / CH\u2212", "ch", { clicks: "Left / Right", swapped: "Right / Left", scroll: "Scroll" }),
      choice("Starts in", "start", { last: "Last", pointer: "Pointer", swipe: "Swipe", circle: "Circle" }),
      h("Scrolling"),
      stepper("Speed", opts.scrollspeed, (v) => set("scrollspeed", v)),
      choice("Direction", "scroll", { normal: "Normal", reversed: "Reversed" }),
      choice("Glide on after a flick", "glide", { off: "Off", on: "On" }),
      choice("Scroll strip", "strip", { left: "Left", right: "Right", off: "Off" }),
      h("Computer"),
      choice("Connection", "link", { bluetooth: "Bluetooth", wifi: "Wi-Fi" }),
      row(
        "Keyboard",
        btn(
          (opts.kb === "sideways" ? "Sideways" : "Remote's") + "\u2026",
          false,
          () => {
            kbPage = true;
            showSettings();
          },
          "go",
        ),
      ),
      choice("Shortcuts for", "system", { windows: "Windows", mac: "Mac" }),
      row(
        "Quick keys",
        btn(
          "Change\u2026",
          false,
          () => {
            slot = 0;
            showSettings();
          },
          "go",
        ),
      ),
      el("p", {
        textContent:
          "PC Trackpad " +
          version +
          " \u00b7 PC helper " +
          (dragOK ? "connected" : "not connected") +
          (opts.link === "wifi" && !wifi ? " \u00b7 No Wi-Fi link, using Bluetooth" : ""),
      }),
    );
  }
  function openSettings() {
    if (document.activeElement === field) field.blur();
    slot = null;
    kbPage = sure = false;
    settings.hidden = false;
    showSettings();
    settings.scrollTop = 0;
  }
  press($("gear"), openSettings);
  // ---------------------------------------------------------------- one-tap typing + auto-hide
  // The optional PC helper reports when a text field on the PC gets or loses the focus. The remote
  // opens its keyboard for a tap on the text box (or HOME on firmware 2.15+), so: PC text field
  // focused -> the type bar shows and glows, one tap types; PC focus leaves the field -> the keyboard closes.
  let hideT = null;
  // The sideways keyboard is the page's own, so it can also open by itself: when a click from here puts the PC into a text field,
  // not when a program or the PC's own mouse does. It waits until the finger has been away for a moment, so that the second tap of
  // a double-click doesn't land on a key.
  const pop = { skip: false, clicked: -1e9, open: false, down: false, up: -1e9, t: null };
  addEventListener(
    "pointerdown",
    () => {
      pop.down = true;
    },
    true,
  );
  for (const n of ["pointerup", "pointercancel"])
    addEventListener(
      n,
      () => {
        pop.down = false;
        pop.up = performance.now();
      },
      true,
    );
  function popUp(until) {
    clearTimeout(pop.t);
    const now = performance.now();
    if (
      now > until ||
      !side.wanted() ||
      opts.kbpop !== "on" ||
      side.isOpen() ||
      more.isOpen() ||
      !settings.hidden ||
      !picker.hidden ||
      !document.body.classList.contains("pctext")
    )
      return;
    if (pop.down || now - pop.up < 450) {
      pop.t = setTimeout(popUp, 100, until);
      return;
    }
    side.open("a click into a text field", true);
    pop.open = true;
    pop.clicked = -1e9; // one click, one keyboard
  }
  function pcFocus(m) {
    if (m.proc) menu.front = m.proc;
    document.body.classList.add("helper");
    clearTimeout(hideT);
    side.secret(m.editable && m.password === true);
    if (m.editable) {
      document.body.classList.add("pctext");
      const nm = (m.name || "").trim();
      field.placeholder = nm ? "Tap to type into “" + (nm.length > 28 ? nm.slice(0, 27) + "…" : nm) + "”" : "Tap to type…";
      if (performance.now() - pop.clicked < 2500) popUp(performance.now() + 3000);
    } else {
      // short pause: focus often passes through a list or a button for a moment (autocomplete etc.)
      hideT = setTimeout(() => {
        document.body.classList.remove("pctext");
        field.placeholder = "Tap to type…";
        if (document.activeElement === field) {
          field.blur();
          leave("the PC has left the text field");
        }
        if (pop.open) side.close("left the text field"); // only if it came by itself
      }, 700);
    }
  }
  // A tap on an already focused box may not bring the keyboard back: drop the focus first, so the
  // tap focuses it again itself.
  let lastFieldTap = 0;
  field.addEventListener("pointerdown", () => {
    lastFieldTap = performance.now();
    if (document.activeElement === field && FULL) field.blur();
  });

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

  // HOME (firmware 2.15+, when the integration hands it to the page) toggles the keyboard: it
  // focuses the text box from inside the button's own key event, which counts as a user action,
  // and closes it again while typing. Press and hold HOME still goes to the remote's home screen.
  let lastHome = 0;
  function homeKey(e) {
    if (e.key !== "BrowserHome" && e.key !== "GoHome") return false;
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
})();
