// The sideways keyboard.
// A chapter of the page's script: all chapters share one scope (see CONTRIBUTING.md).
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
