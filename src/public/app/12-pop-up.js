// One-tap typing: the keyboard that comes when the PC has a text field.
// A chapter of the page's script: all chapters share one scope (see CONTRIBUTING.md).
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
