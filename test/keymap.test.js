"use strict";
const test = require("node:test"),
  assert = require("node:assert/strict");
const { LAYOUTS, LAYOUT_NAMES, shortcut, textToCommands } = require("../src/keymap");

test("layouts put the same character on their own keys", () => {
  assert.deepEqual(textToCommands("z@", "uk").cmds, ["KEY_Z", "LSHIFT+KEY_APOSTROPHE"]);
  assert.deepEqual(textToCommands("z@", "us").cmds, ["KEY_Z", "LSHIFT+KEY_2"]);
  assert.deepEqual(textToCommands("zü", "ch").cmds, ["KEY_Y", "KEY_LEFT_BRACE"]);
});
test("every layout types all printable ASCII", () => {
  const MISSING = { it: "`~" }; // an Italian Windows keyboard has no key for these
  for (const l of Object.keys(LAYOUTS))
    for (let c = 32; c < 127; c++)
      if (!(MISSING[l] || "").includes(String.fromCharCode(c)))
        assert.equal(textToCommands(String.fromCharCode(c), l).skipped, 0, `${l} ${String.fromCharCode(c)}`);
});
test("look-alikes are typed plainly, the rest is counted", () => {
  assert.deepEqual(textToCommands("a\u00A0b\u2019", "uk").cmds, ["KEY_A", "KEY_SPACE", "KEY_B", "KEY_APOSTROPHE"]);
  const r = textToCommands("\u2026\u{1F600}", "uk");
  assert.equal(r.typed, 3);
  assert.equal(r.skipped, 1);
});
test("every layout has a name and only known key commands", () => {
  assert.deepEqual(Object.keys(LAYOUT_NAMES).sort(), Object.keys(LAYOUTS).sort());
  for (const [l, m] of Object.entries(LAYOUTS))
    for (const [c, cmds] of Object.entries(m))
      for (const k of cmds)
        assert.match(
          k,
          /^(LSHIFT\+)?(RALT\+)?KEY_([A-Z0-9]|SPACE|RETURN|TAB|GRAVE|MINUS|EQUAL|LEFT_BRACE|RIGHT_BRACE|BACKSLASH|HASH_TILDE|SEMICOLON|APOSTROPHE|102ND|COMMA|DOT|SLASH)$/,
          `${l} ${c}`,
        );
});
test("accents: own key, dead key with a letter, dead key alone", () => {
  assert.deepEqual(textToCommands("\u00FC\u00E9^", "de").cmds, ["KEY_LEFT_BRACE", "KEY_EQUAL", "KEY_E", "KEY_GRAVE", "KEY_SPACE"]);
  assert.deepEqual(textToCommands("it's", "int").cmds, ["KEY_I", "KEY_T", "KEY_APOSTROPHE", "KEY_SPACE", "KEY_S"]);
  assert.equal(textToCommands("\u00FC\u00E9^", "de").typed, 3);
});
test("shortcuts follow the layout", () => {
  assert.equal(shortcut("LCTRL+KEY_W", "fr"), "LCTRL+KEY_Z");
  assert.equal(shortcut("LCTRL+KEY_W", "de"), "LCTRL+KEY_W");
  assert.equal(shortcut("LCTRL+KEY_EQUAL", "de"), "LCTRL+KEY_RIGHT_BRACE");
  assert.equal(shortcut("LCTRL+KEY_EQUAL", "uk"), "LCTRL+KEY_EQUAL");
});
test("the logo is what the remote takes: PNG, 90 x 90, up to 16 KB, in the root of the archive", () => {
  const fs = require("fs"),
    path = require("path"),
    root = path.join(__dirname, "../build"),
    name = JSON.parse(fs.readFileSync(path.join(root, "driver.json"), "utf8")).icon.replace("custom:", ""),
    b = fs.readFileSync(path.join(root, name));
  assert.equal(b.toString("latin1", 1, 4), "PNG");
  assert.deepEqual([b.readUInt32BE(16), b.readUInt32BE(20)], [90, 90]);
  assert.ok(b.length <= 16384);
});
