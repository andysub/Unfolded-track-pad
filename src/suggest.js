"use strict";
// Spelling suggestions for the word just typed. It only ever offers one word, never changes anything by itself,
// and says nothing when it isn't sure: a wrong suggestion is worse than none.
const fs = require("fs"),
  path = require("path");
const OFFERED = 30000; // words it may suggest; the rest are only known to be right
const words = new Map(); // word -> log10 frequency
const offered = new Set(),
  byLength = {}; // byLength: by length and first letter, with a bit per letter used
let sorted = [];
const letters = (w) => {
  let m = 0;
  for (let i = 0; i < w.length; i++) m |= 1 << (w.charCodeAt(i) - 97);
  return m;
};
const bits = (n) => {
  let c = 0;
  while (n) {
    n &= n - 1;
    c++;
  }
  return c;
};
// Everyday at a computer, but rare or missing in the books the list was counted from.
const COMPUTER = (
  "autocorrect autocomplete backspace trackpad touchpad touchscreen screenshot smartphone smartwatch homepage website webpage " +
  "browser download upload username password passcode login logout malware spyware firmware bluetooth ethernet router homelab " +
  "youtube github reddit discord spotify netflix whatsapp podcast livestream playlist emoji hashtag selfie unsubscribe desktop laptop " +
  "keyboard shortcut settings notifications dropdown checkbox plugin addon changelog config localhost docker linux android " +
  "wifi app apps url usb hdmi oled sync vpn nas ssd gpu cpu api json yaml mqtt uint struct repo async regex"
).split(" ");
function put(w) {
  offered.add(w);
  const k = w.length + w[0];
  (byLength[k] = byLength[k] || []).push([w, letters(w)]);
}
function load(file = path.join(__dirname, "words-en.txt")) {
  if (words.size) return;
  for (const line of fs.readFileSync(file, "utf8").split("\n")) {
    if (!line || line[0] === "#") continue;
    const [q, ...ws] = line.split(" ");
    for (const w of ws) {
      words.set(w, q / 10);
      if (offered.size < OFFERED) put(w);
    }
  }
  for (const w of COMPUTER) {
    words.set(w, Math.max(words.get(w) || 0, 6.5));
    if (w.length > 5 && !offered.has(w)) put(w); // short ones are too close to other words
  }
  sorted = [...words.keys()].sort();
}
// How common is the commonest word that begins like this? Somebody may simply not have finished it.
function prefixOf(p) {
  let a = 0,
    b = sorted.length,
    top = 0;
  while (a < b) {
    const m = (a + b) >> 1;
    if (sorted[m] < p) a = m + 1;
    else b = m;
  }
  for (; a < sorted.length && sorted[a].startsWith(p); a++) top = Math.max(top, words.get(sorted[a]));
  return top;
}

const AZ = "abcdefghijklmnopqrstuvwxyz",
  POS = {};
["qwertyuiop", "asdfghjkl", "zxcvbnm"].forEach((r, y) =>
  [...r].forEach((c, x) => {
    POS[c] = [x + [0, 0.5, 1.5][y], y];
  }),
);
const near = (a, b) => !!(POS[a] && POS[b]) && a !== b && Math.hypot(POS[a][0] - POS[b][0], POS[a][1] - POS[b][1]) <= 1.2;
// What a slip costs. The first letter is rarely wrong.
const VOWEL = /[aeiou]/; // seperate, definately
let aim = ""; // per letter the key the finger nearly hit, if known
const subst = (a, b, i) => (aim[i] === b ? 0.45 : near(a, b) ? 1 : VOWEL.test(a) && VOWEL.test(b) ? 1.5 : 2.5),
  SWAP = 1,
  FIRST = 0.8;
const missed = (c, l, r) => (c === l || c === r ? 1 : 1.3); // c left out between l and r
const extra = (c, l, r) => (c === l || c === r ? 1 : near(c, l) || near(c, r) ? 1.3 : 2.2);

function oneSlip(w) {
  const out = new Map(),
    add = (c, k) => {
      if (offered.has(c) && !(out.get(c) <= k)) out.set(c, k);
    };
  for (let i = 0; i <= w.length; i++) {
    const a = w.slice(0, i),
      b = w.slice(i),
      f = i === 0 ? FIRST : 0;
    if (b) add(a + b.slice(1), extra(b[0], w[i - 1], b[1]) + f);
    if (b.length > 1 && b[0] !== b[1]) add(a + b[1] + b[0] + b.slice(2), SWAP);
    for (const c of AZ) {
      if (b && c !== b[0]) add(a + c + b.slice(1), subst(b[0], c, i) + f);
      add(a + c + b, missed(c, w[i - 1], b[0]) + f);
    }
  }
  return out;
}
// Two slips, for longer words only: a weighted edit distance to every word of about that length.
function twoSlips(w, max = 2.4) {
  const out = new Map(),
    n = w.length,
    mine = letters(w);
  for (let l = n - 2; l <= n + 2; l++)
    for (const [c, m] of byLength[l + w[0]] || []) {
      if (bits(mine & ~m) > 2 || bits(m & ~mine) > 2) continue; // more than two letters apart
      let pp = null,
        p = Array.from({ length: l + 1 }, (_, j) => j * 1.3),
        ok = true;
      for (let i = 1; i <= n && ok; i++) {
        const cur = [i * 1.3];
        let low = cur[0];
        for (let j = 1; j <= l; j++) {
          let k = w[i - 1] === c[j - 1] ? p[j - 1] : p[j - 1] + subst(w[i - 1], c[j - 1], i - 1);
          k = Math.min(k, p[j] + extra(w[i - 1], w[i - 2], w[i]), cur[j - 1] + missed(c[j - 1], w[i - 1], w[i]));
          if (pp && w[i - 1] === c[j - 2] && w[i - 2] === c[j - 1]) k = Math.min(k, pp[j - 2] + SWAP);
          cur[j] = k;
          if (k < low) low = k;
        }
        ok = low <= max;
        pp = p;
        p = cur;
      }
      if (ok && p[l] <= max) out.set(c, p[l]);
    }
  return out;
}

// Missing apostrophes, where the result isn't another word (so not its, well, were, hell, shell, wed, ill).
const APOSTROPHE = {};
for (const w of (
  "don't can't won't isn't aren't wasn't weren't doesn't didn't hasn't haven't hadn't couldn't shouldn't wouldn't mustn't " +
  "i'm i've you're you've you'll they're they've they'll we've that's there's what's who's he's she's let's it'll"
).split(" "))
  APOSTROPHE[w.replace("'", "")] = w;
for (const w of ["were", "its", "lets", "whos"]) delete APOSTROPHE[w];

// Common mistakes that are rare words themselves, too close to several words, or too far from the right one.
for (const p of (
  "alot:a lot wierd:weird untill:until calender:calendar wether:whether wheather:weather minuet:minute instal:install noone:no one " +
  "ot:to hte:the hae:have ane:and sone:some fro:for aswell:as well infact:in fact eachother:each other thankyou:thank you incase:in case " +
  "truely:truly probly:probably prolly:probably wensday:Wednesday wednesday:Wednesday nessecary:necessary neccesary:necessary lightening:lightning " +
  "tommorow:tomorrow tommorrow:tomorrow tomorow:tomorrow begining:beginning beautifull:beautiful collegue:colleague concious:conscious " +
  "curiousity:curiosity existance:existence foriegn:foreign grammer:grammar gaurd:guard happend:happened independant:independent " +
  "maintainance:maintenance millenium:millennium noticable:noticeable occurence:occurrence persistant:persistent posession:possession " +
  "priviledge:privilege pronounciation:pronunciation publically:publicly questionaire:questionnaire rythm:rhythm shedule:schedule " +
  "suposed:supposed vaccum:vacuum monday:Monday tuesday:Tuesday thursday:Thursday friday:Friday saturday:Saturday sunday:Sunday " +
  "january:January february:February april:April june:June july:July september:September october:October november:November december:December"
).split(/ (?=[a-z]+:)/)) {
  const i = p.indexOf(":");
  APOSTROPHE[p.slice(0, i)] = p.slice(i + 1);
}
// Two common words without the space between them: "ofthe", "canyou". Short words have to be very common ones.
const SMALL = new Set(
  "a i the to of in on at is it be we he my me do go so no if or as by an and you for can with this that was are not have will your".split(
    " ",
  ),
);
function joined(w) {
  let best = null,
    top = 0;
  for (let i = 1; i < w.length; i++) {
    const a = w.slice(0, i),
      b = w.slice(i),
      fa = words.get(a) || 0,
      fb = words.get(b) || 0,
      ok = (x, f) => (x.length === 1 ? x === "a" || x === "i" : f >= (x.length < 4 ? 8.6 : 7.4));
    if ((SMALL.has(a) || SMALL.has(b)) && ok(a, fa) && ok(b, fb) && Math.min(a.length, b.length) + w.length > 5 && fa + fb > top) {
      top = fa + fb;
      best = (a === "i" ? "I" : a) + " " + b;
    }
  }
  return best;
}

const clean = (w) => w.replace(/[\u2019\u02BC]/g, "'");
const known = (w) => words.has(w) || words.has(w.replace(/'s?$/, "")) || (w.includes("'") && words.has(w.replace(/'/g, "")));

// raw: the word as typed. start: it begins a sentence (a capital is normal there, elsewhere it is a name).
// done: it is finished; otherwise the beginning of a longer word stays quiet. learned: words to leave alone.
// Returns one word, two when it could well be either, or none.
function choices(raw, o = {}) {
  aim = typeof o.aim === "string" && o.aim.length === raw.length ? o.aim : "";
  try {
    return pick(raw, o);
  } finally {
    aim = "";
  }
}
function pick(raw, { start = false, done = true, learned = new Set() } = {}) {
  load();
  raw = clean(raw);
  if (raw.length < 2 || raw.length > 24 || !/^[A-Za-z']+$/.test(raw)) return null; // digits, @, dots, other alphabets
  const w = raw.toLowerCase(),
    first = raw[0] !== w[0];
  if (raw.slice(1) !== w.slice(1) || (first && !start)) return null; // names, iPhone, NASA
  if (learned.has(w)) return null;
  const shape = (s) => (s.startsWith("i'") ? "I" + s.slice(1) : first ? s[0].toUpperCase() + s.slice(1) : s);
  if (Object.prototype.hasOwnProperty.call(APOSTROPHE, w)) return [shape(APOSTROPHE[w])];
  if (w.length < 3 || w.includes("'")) return null;
  const own = known(w) ? words.get(w) || 9 : 0; // a rare word may still be a slip of a very common one
  if (own > 6.2) return null;
  const rank = (m) => [...m].map(([c, k]) => [c, words.get(c) - 2.2 * k, k]).sort((x, y) => y[1] - x[1]);
  let list = rank(oneSlip(w)),
    max = 1.9;
  if (!own && w.length >= 6 && (!list.length || list[0][1] < 4)) {
    const two = rank(twoSlips(w));
    if (two.length) {
      list = two;
      max = 2.4;
    }
  }
  const best = list[0],
    f = best ? words.get(best[0]) : 0;
  if (own && !(best && best[2] <= 1 && f >= 8 && f - own >= (w.length < 5 ? 3 : 2.2))) return null;
  // not finished yet: quiet, unless what it could become is far rarer than what it is close to
  const longer = done ? 0 : prefixOf(w);
  if (longer && (!best || best[2] > 1 || f < longer + 2.5)) return null;
  const lead = !best ? 0 : list.length > 1 ? best[1] - list[1][1] : 9;
  const good = best && best[2] <= max && best[1] >= (w.length <= 4 ? 5 : 3) && lead >= (w.length <= 3 ? 1 : w.length === 4 ? 0.7 : 0.45);
  if (good) return [shape(best[0])];
  if (own) return null;
  const two = joined(w);
  if (two) return [shape(two)];
  const both = list.slice(0, 2).filter(([c, , k]) => k <= max && words.get(c) >= 6.5);
  return both.length === 2 && both[1][1] > both[0][1] - 1.5 ? both.map(([c]) => shape(c)) : null;
}
const suggest = (raw, o) => {
  const c = choices(raw, o);
  return c && c.length === 1 ? c[0] : null;
};
const isKnown = (raw) => {
  load();
  return known(clean(raw).toLowerCase());
};
module.exports = { load, choices, suggest, isKnown, words, offered, near };
