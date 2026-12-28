"use strict";
const { test } = require("node:test"),
  assert = require("node:assert/strict");
const fs = require("fs"),
  path = require("path"),
  S = require("../src/suggest");
const { start, page, helper, post, sleep } = require("./helpers");

test("typical slips", () => {
  const want = {
    teh: "the",
    adn: "and",
    recieve: "receive",
    keybaord: "keyboard",
    tomorow: "tomorrow",
    definately: "definitely",
    dont: "don't",
    im: "I'm",
    wuth: "with",
    seperate: "separate",
    alot: "a lot",
  };
  for (const [a, b] of Object.entries(want)) assert.equal(S.suggest(a), b, a);
  assert.equal(S.suggest("Teh", { start: true }), "The");
});
test("the key the finger nearly hit settles it", () => {
  const best = (w, aim) => S.choices(w, { done: true, aim })[0];
  assert.equal(best("cst", " a "), "cat");
  assert.equal(best("wint", " e  "), "went");
  assert.equal(best("fon", " i "), "fin");
  assert.deepEqual(S.choices("wint", { done: true, aim: "xx" }), S.choices("wint", { done: true })); // not as long as the word: ignored
  assert.equal(S.choices("hello", { done: true, aim: "  k  " }), null); // a right word stays right
});
test("quiet when it should be", () => {
  for (const w of [
    "hello",
    "yikes",
    "colour",
    "color",
    "realise",
    "don't",
    "dog's",
    "its",
    "were",
    "well",
    "ill",
    "Zurich",
    "Teh",
    "NASA",
    "iPhone",
    "h264",
    "a",
    "ok",
    "xkcd",
    "jellyfin",
    "townscaper",
    "über",
    "",
  ])
    assert.equal(S.suggest(w), null, w);
  assert.equal(S.suggest("keybo", { done: false }), null, "not finished yet");
  assert.equal(S.suggest("sonarr", { learned: new Set(["sonarr"]) }), null);
});
test("every suggestion is a word of the list, and quick", () => {
  let max = 0;
  for (const w of ["exchqnged", "consisdt", "developmnet", "uncomfrotable", "zzzzzzzzz", "abcdefghijk", "straightforwrd"]) {
    const t = performance.now(),
      s = S.suggest(w);
    max = Math.max(max, performance.now() - t);
    if (s) assert.ok(S.isKnown(s));
  }
  assert.ok(max < 60, max + " ms");
});

async function withApp(o, fn) {
  const app = await start(o);
  try {
    await fn(app);
  } finally {
    await app.stop();
  }
}
const ask = async (ws, w, o = {}) => {
  const id = ++ask.n;
  ws.say({ t: "word", id, w, done: true, ...o });
  for (let i = 0; i < 100; i++) {
    await sleep(20);
    const m = ws.last("sug");
    if (m && m.id === id) return m.s && m.s.join("|");
  } // the first one may load the list
  throw new Error("no answer for " + w);
};
ask.n = 0;
const focus = (o) => post("/caret", { editable: true, ctype: "Edit", name: "x", cls: "", proc: "chrome", ...o });

test("off in password fields, terminals and for other languages", () =>
  withApp({}, async (app) => {
    const h = helper(app);
    await sleep(200);
    const ws = await page();
    assert.equal(await ask(ws, "teh"), "the");
    await focus({ password: true });
    assert.equal(await ask(ws, "teh"), null);
    await focus({ proc: "WindowsTerminal" });
    assert.equal(await ask(ws, "teh"), null);
    await focus({});
    assert.equal(await ask(ws, "teh"), "the");
    for (const w of ["ich", "habe", "nicht", "gewusst"]) await ask(ws, w);
    assert.equal(await ask(ws, "merci"), null, "not English");
    ws.say({ t: "layout", v: "de" });
    await sleep(80);
    assert.equal(ws.last("suggest").on, false, "off with a German layout");
    h.stopped = true;
    ws.close();
  }));
test("words are written down only when the helper vouches for the field", () =>
  withApp({}, async (app) => {
    const file = path.join(app.dir, "pc_trackpad_words.json");
    let ws = await page();
    ws.say({ t: "undone", w: "sonarr" });
    await sleep(80);
    assert.equal(await ask(ws, "sonarr"), null);
    assert.ok(!fs.existsSync(file), "no helper");
    const h = helper(app);
    await sleep(200);
    await focus({ password: true });
    ws.say({ t: "undone", w: "hunterr" });
    await sleep(80);
    assert.ok(!fs.existsSync(file), "password field");
    await focus({});
    ws.say({ t: "ignored", w: "radarr" });
    await sleep(80);
    assert.ok(!fs.existsSync(file));
    ws.say({ t: "ignored", w: "radarr" });
    await sleep(80);
    assert.deepEqual(JSON.parse(fs.readFileSync(file, "utf8")), ["radarr"]);
    for (let i = 0; i < 3; i++) ws.say({ t: "ignored", w: "teh" });
    await sleep(80);
    assert.equal(await ask(ws, "teh"), "the", "common words stay");
    ws.say({ t: "forget" });
    await sleep(80);
    assert.deepEqual(JSON.parse(fs.readFileSync(file, "utf8")), []);
    assert.equal(await ask(ws, "radarr"), "radar");
    h.stopped = true;
    ws.close();
  }));
test("everyday computer words, rare or missing in books", () => {
  const { suggest, isKnown } = require("../src/suggest");
  for (const [a, b] of [
    ["backsapce", "backspace"],
    ["autocorect", "autocorrect"],
    ["trackapd", "trackpad"],
    ["screenhsot", "screenshot"],
  ])
    assert.equal(suggest(a), b);
  for (const w of ["homelab", "youtube", "github", "smartphone", "emoji", "podcast"]) {
    assert.ok(isKnown(w), w);
    assert.equal(suggest(w), null);
  }
});
test("a good share of everyday slips", () => {
  const { choices } = require("../src/suggest"),
    one = (w, o) => (choices(w, o) || []).join("|");
  for (const [a, b] of [
    ["ofthe", "of the"],
    ["canyou", "can you"],
    ["thankyou", "thank you"],
    ["calender", "calendar"],
    ["wether", "whether"],
    ["usefull", "useful"],
    ["diffrent", "different"],
    ["everthing", "everything"],
    ["tommorow", "tomorrow"],
    ["wensday", "Wednesday"],
    ["hae", "have"],
    ["knwo", "know"],
    ["thsi", "this"],
  ])
    assert.equal(one(a), b);
  assert.deepEqual(choices("tiem").sort(), ["item", "time"]);
  assert.equal(one("teh", { done: false }), "the", "long before Tehran is finished");
  assert.equal(one("tomor", { done: false }), "");
  for (const w of ["wok", "fir", "soup", "hut", "kid", "van", "laptop", "homepage", "tehran"]) assert.equal(one(w), "", w);
});
