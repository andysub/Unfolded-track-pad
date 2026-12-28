// The five buttons, with more behind each of them.
// A chapter of the page's script: all chapters share one scope (see CONTRIBUTING.md).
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
        ? [A("Switch app", "ALTTAB"), A("Mission Control", "TASKVIEW"), A("Desktop", "DESKTOP"), A("Close app", "CLOSEAPP", { warn: true })]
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
