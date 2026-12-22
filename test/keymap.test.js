"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const { LAYOUTS, textToCommands } = require("../src/keymap");

test("layouts put the same character on their own keys", () => {
  assert.deepEqual(textToCommands("z@", "uk").cmds, ["KEY_Z", "LSHIFT+KEY_APOSTROPHE"]);
  assert.deepEqual(textToCommands("z@", "us").cmds, ["KEY_Z", "LSHIFT+KEY_2"]);
  assert.deepEqual(textToCommands("zü", "ch").cmds, ["KEY_Y", "KEY_LEFT_BRACE"]);
});
test("every layout types all printable ASCII", () => {
  for (const l of Object.keys(LAYOUTS)) for (let c = 32; c < 127; c++)
    assert.equal(textToCommands(String.fromCharCode(c), l).skipped, 0, `${l} ${String.fromCharCode(c)}`);
});
test("look-alikes are typed plainly, the rest is counted", () => {
  assert.deepEqual(textToCommands("a\u00A0b\u2019", "uk").cmds, ["KEY_A", "KEY_SPACE", "KEY_B", "KEY_APOSTROPHE"]);
  const r = textToCommands("\u2026\u{1F600}", "uk");
  assert.equal(r.typed, 3); assert.equal(r.skipped, 1);
});
