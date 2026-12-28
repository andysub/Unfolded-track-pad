// The buttons: the five of the panel with more behind them, the remote's own, and the way to the full screen and back.
// A chapter of the page's script: all chapters share one scope (see CONTRIBUTING.md).
// Buttons act on pointerdown and cancel it, so they never take the focus from the text box.
function press(b, fn) {
  b.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    fn();
  });
}
document.querySelectorAll("button[data-a]").forEach((b) => press(b, () => act(b.dataset.a)));
// While the PC sleeps the pad is red: a tap on the line that says so wakes it.
function wakeUp() {
  send({ t: "wake" });
  cue("Waking the PC", "go", 2500);
}
$("status").addEventListener("pointerdown", (e) => {
  if (!document.body.classList.contains("wake") || e.target.closest("button")) return;
  e.preventDefault();
  e.stopPropagation();
  wakeUp();
});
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
  else if (what === "apps") more.open("APPS");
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
// DRAG: takes hold of what is under the pointer until a tap or another press. The page isn't told when a button is let go.
function takeHold() {
  if (side.isOpen()) side.close("a button");
  if (mode !== "pointer") setMode("pointer");
  if (!dragOK) {
    cue("Dragging needs the PC helper", "bad", 1500);
    return;
  }
  if ((g && g.drag) || dropT !== null) return;
  mb = { right: false, last: performance.now(), dx: 0, dy: 0, drag: true, sticky: true };
  tally.chdrag++;
  flush();
  act0();
  menu.dx = menu.dy = 0;
  send({ t: "drag", on: true, right: false });
  pad.classList.add("drag");
  cue("Dragging \u2022 tap or CH to drop", "go");
  keepAwake();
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
  } else if (n === "APPS") {
    if (side.isOpen()) side.close("a button");
    more.open("APPS");
  } else if (n === "NEXT_MODE") {
    setMode(MODES[(MODES.indexOf(mode) + 1) % 3]);
    cue(mode[0].toUpperCase() + mode.slice(1), "", 900);
  } else if (mb && mb.sticky)
    chUp(); // any click or the same button again drops it
  else if (n === "DRAG") takeHold();
  else if (n === "LCLICK" || n === "RCLICK") {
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
  // Sleep asks once more: it is next to other things, and someone may be watching a film from that PC.
  const power = () =>
    !pc.up && pc.wake
      ? [{ name: "Wake", quiet: true, run: wakeUp }]
      : pc.up && pc.sleep
        ? [
            performance.now() - sleepAsked < 5000
              ? {
                  name: "Sleep now?",
                  warn: true,
                  on: true,
                  run: () => {
                    sleepAsked = -1e9;
                    send({ t: "sleep" });
                  },
                }
              : {
                  name: "Sleep",
                  warn: true,
                  quiet: true,
                  run: () => {
                    sleepAsked = performance.now();
                    open("WINDOWS");
                  },
                },
          ]
        : [];
  function items(g) {
    if (g === "APPS") return pc.apps.map((name) => ({ name, run: () => send({ t: "app", n: name }) }));
    const mac = opts && opts.system === "mac";
    if (g === "SPEED")
      return [
        ...[1, 2, 3, 4, 5].map((v) => ({
          name: String(v),
          on: v === speed,
          run: () => {
            setMode("pointer");
            send({ t: "speed", v });
          },
        })),
        ...Object.keys(AIM).map((v) => ({
          name: "Aim " + v,
          wide: true,
          on: !!opts && opts.aim === v,
          run: () => {
            setMode("pointer");
            set("aim", v);
            cue("Slow aiming: " + v, "", 900);
          },
        })),
      ];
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
        ? [A("Switch app", "ALTTAB"), A("Mission Control", "TASKVIEW"), A("Desktop", "DESKTOP"), A("Close app", "CLOSEAPP", { warn: true })]
        : [
            ...(pc.up && pc.apps.length ? [{ name: "Apps", quiet: true, run: () => open("APPS") }] : []),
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
            ...power(),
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
        e.className = (it.warn ? "warn " : "") + (it.wide ? "wide " : "") + (it.on ? "on" : "");
        e.addEventListener("click", () => {
          if (!byTouch) return;
          run(it, "tapped");
        });
        return e;
      }),
    );
    if (!list.length)
      box.append(
        Object.assign(document.createElement("span"), {
          className: "empty",
          textContent: pc.up ? "Pin apps to the taskbar of the PC: they show up here" : "Needs the PC helper, and the PC awake",
        }),
      );
    box.hidden = false;
    b.classList.add("held");
    byTouch = false;
    keepAwake();
    later();
  }
  // opened by something else than its own button: then it is tapped
  function open(g) {
    show(g, document.querySelector("#buttons button[data-g=WINDOWS]"));
    setTimeout(() => {
      byTouch = true;
    }, 0);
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
    const g = from.g;
    from = null;
    if (g === "APPS" && guest === "apps") leave("the apps are closed");
  }
  function mark(e) {
    if (hit === e) return;
    if (hit) hit.classList.remove("hit");
    hit = e;
    if (e) e.classList.add("hit");
  }
  function run(it, how) {
    const g = from.g;
    plog("menu " + g + ": " + (g === "APPS" ? "an app" : it.name) + ", " + how);
    if (it.again && how === "tapped") later();
    else hide();
    it.run();
    if (it.quiet) return;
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
        mark(o && o.parentNode === box && o.tagName === "BUTTON" ? o : null);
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
  return { hide, open, isOpen: () => !!from };
})();
