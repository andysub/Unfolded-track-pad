// Spelling suggestions.
// A chapter of the page's script: all chapters share one scope (see CONTRIBUTING.md).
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
