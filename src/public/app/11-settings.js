// The settings.
// A chapter of the page's script: all chapters share one scope (see CONTRIBUTING.md).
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
  slowest = AIM[opts.aim] || AIM.off;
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
// name: the label, or [label, what it means] where the label alone doesn't say it
const row = (name, ...what) => {
  const [label, about] = [].concat(name);
  return el(
    "div",
    { className: "set" },
    el("span", { textContent: label }, ...(about ? [el("small", { textContent: about })] : [])),
    ...what,
  );
};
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
      choice(["Row of quick keys", "Six extra keys above the buttons"], "quickrow", { on: "On", off: "Off" }),
      choice(["Copy menu", "Copy, Cut and Paste after a drag"], "menu", { on: "On", off: "Off" }),
      el("p", { textContent: "To change one, tap it and choose below." }),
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
      choice("Type with", "kb", { remote: "Remote's own", sideways: "Sideways" }),
      ...(opts.kb === "sideways" ? [choice("Open by itself when I click into text", "kbpop", { on: "On", off: "Off" })] : []),
      row("Layout set on the computer", btn(layouts[layout] || layout, false, pickLayout, "go")),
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
    choice(["Slow aiming", "Easier to hit small things"], "aim", { off: "Off", light: "Light", normal: "Normal" }),
    choice(["Hold gestures", "For right-click and drag"], "hold", {
      off: "Off",
      short: "Short",
      normal: "Normal",
      long: "Long",
    }),
    choice(["Click buttons", "What they do in full screen"], "ch", {
      clicks: "Click",
      swapped: "Swapped",
      scroll: "Scroll",
    }),
    choice("Start in mode", "start", { last: "Last", pointer: "Pointer", swipe: "Swipe", circle: "Circle" }),
    h("Scrolling"),
    stepper("Speed", opts.scrollspeed, (v) => set("scrollspeed", v)),
    choice("Direction", "scroll", { normal: "Normal", reversed: "Reversed" }),
    choice(["Glide", "Keeps scrolling after a flick"], "glide", { off: "Off", on: "On" }),
    choice(["Scroll strip", "At the side of the trackpad"], "strip", { left: "Left", right: "Right", off: "Off" }),
    h("Computer"),
    choice("Connection", "link", { bluetooth: "Bluetooth", wifi: "Wi-Fi" }),
    row(
      "Keyboard",
      btn(
        (opts.kb === "sideways" ? "Sideways" : "Remote's own") + "\u2026",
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
      ["Quick keys", "And the copy menu"],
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
