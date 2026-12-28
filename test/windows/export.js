"use strict";
// Prints the character tables as {layout: [[character, commands], ...]} for layouts.ps1 (pairs, since JSON keys lose case there).
const { LAYOUTS } = require("../../src/keymap");
process.stdout.write(
  JSON.stringify(Object.fromEntries(Object.entries(LAYOUTS).map(([l, m]) => [l, Object.entries(m)]))).replace(
    /[\u007f-\uffff]/g,
    (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"),
  ),
);
