"use strict";
// Spelling suggestions. The page asks about each finished word and shows the answer as a button; nothing is changed unless it is
// tapped. Words waved away twice, or put back with Backspace, are left alone from then on.
const fs = require("fs");
const path = require("path");
const config = require("./config");
const { cfg } = config;
const { LOG, evlog } = require("./log");
const { toPages } = require("./clients");
const speller = require("./suggest");
const helper = require("./helper");

const learnedFile = () => path.join(config.dir(), "pc_trackpad_words.json"),
  LEARNED_MAX = 1000;
const QUIET_IN =
  /^(WindowsTerminal|OpenConsole|conhost|cmd|powershell|pwsh|putty|mintty|wezterm-gui|alacritty|Code|devenv|idea64|sublime_text)$/i; // terminals and code
const spell = {
  learned: new Set(),
  saved: new Set(),
  waved: new Map(), // saved: the learned words that are written down
  init() {
    try {
      this.saved = new Set(
        JSON.parse(fs.readFileSync(learnedFile(), "utf8"))
          .filter((w) => typeof w === "string")
          .slice(-LEARNED_MAX),
      );
      this.learned = new Set(this.saved);
    } catch (_) {}
    if (this.on())
      setTimeout(() => {
        const t = Date.now();
        speller.load();
        evlog("word list loaded in", Date.now() - t, "ms");
      }, 1500).unref();
  },
  // English only, so by default only on with a layout that suggests English is what's typed
  on() {
    return cfg.suggest === undefined ? ["uk", "us", "int"].includes(cfg.layout) : cfg.suggest;
  },
  tell(to) {
    toPages({ t: "suggest", on: this.on(), learned: this.learned.size }, to);
  },
  // Only the helper knows what the text goes into. Without it nothing is written down.
  field() {
    return helper.present() ? helper.field : null;
  },
  answer(ws, m) {
    const f = this.field();
    let s = null,
      why = "quiet"; // why nothing is offered, for the counts in the log
    if (this.on() && typeof m.w === "string" && m.w.length <= 30 && !(f && (f.password || QUIET_IN.test(f.proc)))) {
      s = speller.choices(m.w, { start: m.start === true, done: m.done === true, learned: this.learned, aim: m.aim });
      const fine = speller.isKnown(m.w) || this.learned.has(m.w.toLowerCase());
      why = s ? "" : fine ? "known" : "unsure";
      if (m.done && m.again !== true && m.w.length > 2) {
        // mostly words that are neither English nor close to it: another language, or not text at all
        ws.strange = [...(ws.strange || []), !s && !fine].slice(-4);
        if (s && ws.strange.filter(Boolean).length >= 2) {
          s = null;
          why = "quiet";
        }
      }
    }
    try {
      ws.send(JSON.stringify({ t: "sug", id: m.id, s, why }));
    } catch (_) {}
  },
  learn(word, now) {
    const w = String(word).slice(0, 30).toLowerCase(),
      f = this.field();
    if (!/^[a-z']{2,}$/.test(w) || this.learned.has(w)) return;
    // Waving away "teh" may just mean it wasn't noticed: only Backspace teaches a slip of a very common word.
    if (!now) {
      const s = (speller.choices(w) || [])[0];
      if (s && (/[ ']/.test(s) || speller.words.get(s.toLowerCase()) >= 8)) return;
    }
    const n = (this.waved.get(w) || 0) + 1;
    this.waved.set(w, n);
    if (this.waved.size > 500) this.waved.delete(this.waved.keys().next().value);
    if (n < 2 && !now) return;
    this.waved.delete(w);
    this.learned.add(w);
    if (this.learned.size > LEARNED_MAX) this.learned.delete(this.learned.values().next().value);
    if (f && !f.password) {
      this.saved.add(w);
      this.save();
    }
    this.tell();
  },
  save() {
    try {
      fs.writeFileSync(learnedFile(), JSON.stringify([...this.saved].slice(-LEARNED_MAX)));
    } catch (e) {
      LOG("words not saved:", e.message);
    }
  },
  forget() {
    this.learned.clear();
    this.waved.clear();
    this.saved.clear();
    this.save();
    evlog("learned words forgotten");
    this.tell();
  },
};

module.exports = spell;
