"use strict";
// Characters -> Bluetooth HID key commands for the PC's Windows keyboard layout.
// The remote sends physical key positions; Windows turns them into characters using the
// layout it has selected, so the same character needs different keys per layout.
// A dead key (accent that waits for the next key) is followed by a space to print it alone.

const SP = "KEY_SPACE";
const S = (k) => "LSHIFT+" + k;
const G = (k) => "RALT+" + k; // AltGr

function base() {
  const m = { " ": [SP], "\n": ["KEY_RETURN"], "\t": ["KEY_TAB"] };
  for (let c = 97; c <= 122; c++) {
    const ch = String.fromCharCode(c),
      k = "KEY_" + ch.toUpperCase();
    m[ch] = [k];
    m[ch.toUpperCase()] = [S(k)];
  }
  for (let d = 0; d <= 9; d++) m[String(d)] = ["KEY_" + d];
  return m;
}

function us() {
  const m = base();
  Object.assign(m, {
    "-": ["KEY_MINUS"],
    _: [S("KEY_MINUS")],
    "=": ["KEY_EQUAL"],
    "+": [S("KEY_EQUAL")],
    "[": ["KEY_LEFT_BRACE"],
    "{": [S("KEY_LEFT_BRACE")],
    "]": ["KEY_RIGHT_BRACE"],
    "}": [S("KEY_RIGHT_BRACE")],
    "\\": ["KEY_BACKSLASH"],
    "|": [S("KEY_BACKSLASH")],
    ";": ["KEY_SEMICOLON"],
    ":": [S("KEY_SEMICOLON")],
    "'": ["KEY_APOSTROPHE"],
    '"': [S("KEY_APOSTROPHE")],
    "`": ["KEY_GRAVE"],
    "~": [S("KEY_GRAVE")],
    ",": ["KEY_COMMA"],
    "<": [S("KEY_COMMA")],
    ".": ["KEY_DOT"],
    ">": [S("KEY_DOT")],
    "/": ["KEY_SLASH"],
    "?": [S("KEY_SLASH")],
    "!": [S("KEY_1")],
    "@": [S("KEY_2")],
    "#": [S("KEY_3")],
    $: [S("KEY_4")],
    "%": [S("KEY_5")],
    "^": [S("KEY_6")],
    "&": [S("KEY_7")],
    "*": [S("KEY_8")],
    "(": [S("KEY_9")],
    ")": [S("KEY_0")],
  });
  return m;
}

function uk() {
  const m = us();
  Object.assign(m, {
    '"': [S("KEY_2")],
    "@": [S("KEY_APOSTROPHE")],
    "£": [S("KEY_3")],
    "€": [G("KEY_4")],
    "#": ["KEY_HASH_TILDE"],
    "~": [S("KEY_HASH_TILDE")],
    "\\": ["KEY_102ND"],
    "|": [S("KEY_102ND")],
    "¬": [S("KEY_GRAVE")],
  });
  return m;
}

function ch() {
  // Swiss German (QWERTZ)
  const m = base();
  m.z = ["KEY_Y"];
  m.Z = [S("KEY_Y")];
  m.y = ["KEY_Z"];
  m.Y = [S("KEY_Z")];
  Object.assign(m, {
    "+": [S("KEY_1")],
    '"': [S("KEY_2")],
    "*": [S("KEY_3")],
    ç: [S("KEY_4")],
    "%": [S("KEY_5")],
    "&": [S("KEY_6")],
    "/": [S("KEY_7")],
    "(": [S("KEY_8")],
    ")": [S("KEY_9")],
    "=": [S("KEY_0")],
    "'": ["KEY_MINUS"],
    "?": [S("KEY_MINUS")],
    "^": ["KEY_EQUAL", SP],
    "`": [S("KEY_EQUAL"), SP],
    ü: ["KEY_LEFT_BRACE"],
    è: [S("KEY_LEFT_BRACE")],
    "¨": ["KEY_RIGHT_BRACE", SP],
    "!": [S("KEY_RIGHT_BRACE")],
    ö: ["KEY_SEMICOLON"],
    é: [S("KEY_SEMICOLON")],
    ä: ["KEY_APOSTROPHE"],
    à: [S("KEY_APOSTROPHE")],
    $: ["KEY_BACKSLASH"],
    "£": [S("KEY_BACKSLASH")],
    "§": ["KEY_GRAVE"],
    "°": [S("KEY_GRAVE")],
    "<": ["KEY_102ND"],
    ">": [S("KEY_102ND")],
    ",": ["KEY_COMMA"],
    ";": [S("KEY_COMMA")],
    ".": ["KEY_DOT"],
    ":": [S("KEY_DOT")],
    "-": ["KEY_SLASH"],
    _: [S("KEY_SLASH")],
    "@": [G("KEY_2")],
    "#": [G("KEY_3")],
    "|": [G("KEY_7")],
    "¬": [G("KEY_6")],
    "¦": [G("KEY_1")],
    "¢": [G("KEY_8")],
    "[": [G("KEY_LEFT_BRACE")],
    "]": [G("KEY_RIGHT_BRACE")],
    "{": [G("KEY_APOSTROPHE")],
    "}": [G("KEY_BACKSLASH")],
    "\\": [G("KEY_102ND")],
    "~": [G("KEY_EQUAL"), SP],
    "€": [G("KEY_E")],
    "´": [G("KEY_MINUS"), SP],
    // Capital umlauts: dead ¨ then the capital vowel.
    Ü: ["KEY_RIGHT_BRACE", S("KEY_U")],
    Ö: ["KEY_RIGHT_BRACE", S("KEY_O")],
    Ä: ["KEY_RIGHT_BRACE", S("KEY_A")],
    ë: ["KEY_RIGHT_BRACE", "KEY_E"],
    ï: ["KEY_RIGHT_BRACE", "KEY_I"],
    â: ["KEY_EQUAL", "KEY_A"],
    ê: ["KEY_EQUAL", "KEY_E"],
    î: ["KEY_EQUAL", "KEY_I"],
    ô: ["KEY_EQUAL", "KEY_O"],
    û: ["KEY_EQUAL", "KEY_U"],
    á: [G("KEY_MINUS"), "KEY_A"],
    í: [G("KEY_MINUS"), "KEY_I"],
    ó: [G("KEY_MINUS"), "KEY_O"],
    ú: [G("KEY_MINUS"), "KEY_U"],
    ì: [S("KEY_EQUAL"), "KEY_I"],
    ò: [S("KEY_EQUAL"), "KEY_O"],
    ù: [S("KEY_EQUAL"), "KEY_U"],
    ñ: [G("KEY_EQUAL"), "KEY_N"],
  });
  return m;
}

// The other layouts, as Windows itself reports them (test/windows/layouts.ps1 checks every character on a
// real Windows). One string per key row, one word per key: what the key gives alone, with Shift, with AltGr
// and with Shift + AltGr. ␣ = nothing, † = a dead key.
const KEYS = [
  "GRAVE 1 2 3 4 5 6 7 8 9 0 MINUS EQUAL",
  "Q W E R T Y U I O P LEFT_BRACE RIGHT_BRACE BACKSLASH",
  "A S D F G H J K L SEMICOLON APOSTROPHE",
  "102ND Z X C V B N M COMMA DOT SLASH",
].map((r) => r.split(" ").map((k) => "KEY_" + k));
const ROWS = {
  de: [
    '†^° 1! 2"² 3§³ 4$ 5% 6& 7/{ 8([ 9)] 0=} ß?\\ẞ †´†`',
    "qQ@ wW eE€ rR tT zZ uU iI oO pP üÜ +*~ #'",
    "aA sS dD fF gG hH jJ kK lL öÖ äÄ",
    "<>| yY xX cC vV bB nN mMµ ,; .: -_",
  ],
  fr: [
    "² &1 é2†~ \"3# '4{ (5[ -6| è7†` _8\\ ç9^ à0@ )°] =+}",
    "aA zZ eE€ rR tT yY uU iI oO pP †^†¨ $£¤ *µ",
    "qQ sS dD fF gG hH jJ kK lL mM ù%",
    "<> wW xX cC vV bB nN ,? ;. :/ !§",
  ],
  es: [
    "ºª\\ 1!| 2\"@ 3·# 4$†~ 5%€ 6&¬ 7/ 8( 9) 0= '? ¡¿",
    "qQ wW eE€ rR tT yY uU iI oO pP †`†^[ +*] çÇ}",
    "aA sS dD fF gG hH jJ kK lL ñÑ †´†¨{",
    "<> zZ xX cC vV bB nN mM ,; .: -_",
  ],
  it: [
    "\\| 1! 2\" 3£ 4$ 5%€ 6& 7/ 8( 9) 0= '? ì^",
    "qQ wW eE€ rR tT yY uU iI oO pP èé[{ +*]} ù§",
    "aA sS dD fF gG hH jJ kK lL òç@ à°#",
    "<> zZ xX cC vV bB nN mM ,; .: -_",
  ],
  se: [
    '§½ 1! 2"@ 3#£ 4¤$ 5%€ 6& 7/{ 8([ 9)] 0=} +?\\ †´†`',
    "qQ wW eE€ rR tT yY uU iI oO pP åÅ †¨†^†~ '*",
    "aA sS dD fF gG hH jJ kK lL öÖ äÄ",
    "<>| zZ xX cC vV bB nN mMµ ,; .: -_",
  ],
  no: [
    '|§ 1! 2"@ 3#£ 4¤$ 5%€ 6& 7/{ 8([ 9)] 0=} +? \\†`†´',
    "qQ wW eE€ rR tT yY uU iI oO pP åÅ †¨†^†~ '*",
    "aA sS dD fF gG hH jJ kK lL øØ æÆ",
    "<> zZ xX cC vV bB nN mMµ ,; .: -_",
  ],
  dk: [
    '½§ 1! 2"@ 3#£ 4¤$ 5%€ 6& 7/{ 8([ 9)] 0=} +? †´†`|',
    "qQ wW eE€ rR tT yY uU iI oO pP åÅ †¨†^†~ '*",
    "aA sS dD fF gG hH jJ kK lL æÆ øØ",
    "<>\\ zZ xX cC vV bB nN mMµ ,; .: -_",
  ],
  int: [
    "†`†~ 1!¡¹ 2@² 3#³ 4$¤£ 5%€ 6†^¼ 7&½ 8*¾ 9(‘ 0)’ -_¥ =+×÷",
    "qQäÄ wWåÅ eEéÉ rR® tTþÞ yYüÜ uUúÚ iIíÍ oOóÓ pPöÖ [{« ]}» \\|¬¦",
    "aAáÁ sSß§ dDðÐ fF gG hH jJ kK lLøØ ;:¶° †'†\"´¨",
    "\\| zZæÆ xX cC©¢ vV bB nNñÑ mMµ ,<çÇ .> /?¿",
  ],
};
// Which accents a dead key adds, and to which letters (more would not work everywhere).
const ACCENTS = { "^": "\u0302", "`": "\u0300", "´": "\u0301", "¨": "\u0308", "~": "\u0303", "'": "\u0301", '"': "\u0308" };
const ACCENTED = {
  "^": "aeiouAEIOU",
  "`": "aeiouAEIOU",
  "´": "aeiouyAEIOUY",
  "¨": "aeiouyAEIOU",
  "~": "anoANO",
  "'": "aeiouyAEIOUY",
  '"': "aeiouyAEIOU",
};
function fromRows(rows) {
  const m = { " ": [SP], "\n": ["KEY_RETURN"], "\t": ["KEY_TAB"] },
    dead = {};
  const LEVELS = [(k) => k, S, G, (k) => "LSHIFT+" + G(k)];
  for (let level = 0; level < 4; level++)
    rows.forEach((row, r) =>
      row.split(" ").forEach((cell, i) => {
        const out = cell.match(/†?./gu)[level],
          cmd = LEVELS[level](KEYS[r][i]);
        if (!out || out === "␣") return;
        if (out[0] === "†") {
          if (!dead[out[1]]) dead[out[1]] = cmd;
        } else if (!m[out]) m[out] = [cmd];
      }),
    );
  for (const [a, cmd] of Object.entries(dead)) {
    if (!m[a]) m[a] = [cmd, SP];
    for (const l of ACCENTED[a] || "") {
      const c = (l + ACCENTS[a]).normalize("NFC");
      if (c.length === 1 && !m[c]) m[c] = [cmd, ...m[l]];
    }
  }
  return m;
}

const LAYOUTS = { us: us(), uk: uk(), ch: ch() };
for (const l of Object.keys(ROWS)) LAYOUTS[l] = fromRows(ROWS[l]);
const LAYOUT_NAMES = {
  us: "US",
  int: "US International",
  uk: "UK",
  de: "German",
  ch: "Swiss German",
  fr: "French (AZERTY)",
  es: "Spanish",
  it: "Italian",
  se: "Swedish / Finnish",
  no: "Norwegian",
  dk: "Danish",
};

// Shortcuts go by key position too. These differ from a US keyboard: Ctrl+W on AZERTY, and the + and - keys
// that programs take for zooming (the number pad's where the layout has no such key).
const PLUS = {
  de: "KEY_RIGHT_BRACE",
  es: "KEY_RIGHT_BRACE",
  it: "KEY_RIGHT_BRACE",
  se: "KEY_MINUS",
  no: "KEY_MINUS",
  dk: "KEY_MINUS",
  ch: "KEY_KPPLUS",
};
const MINUS = {
  de: "KEY_SLASH",
  es: "KEY_SLASH",
  it: "KEY_SLASH",
  se: "KEY_SLASH",
  no: "KEY_SLASH",
  dk: "KEY_SLASH",
  ch: "KEY_SLASH",
  fr: "KEY_KPMINUS",
};
function shortcut(cmd, layout) {
  const m = /^(L(?:CTRL|GUI)\+(?:LSHIFT\+)?)KEY_(EQUAL|MINUS|[A-Z])$/.exec(cmd);
  if (!m) return cmd;
  if (m[2] === "EQUAL") return m[1] + (PLUS[layout] || "KEY_EQUAL");
  if (m[2] === "MINUS") return m[1] + (MINUS[layout] || "KEY_MINUS");
  return m[1] + textToCommands(m[2].toLowerCase(), layout).cmds[0]; // Undo is Ctrl+Y on a German keyboard's positions
}

// On-screen keyboards and autocorrect like to insert look-alikes: non-breaking and thin spaces,
// curly quotes, dashes, an ellipsis. They are typed as their plain versions.
const LOOKALIKES = {
  "\u00A0": " ",
  "\u2007": " ",
  "\u2009": " ",
  "\u200A": " ",
  "\u202F": " ",
  "\u205F": " ",
  "\u3000": " ",
  "\u2018": "'",
  "\u2019": "'",
  "\u201A": "'",
  "\u2032": "'",
  "\u201C": '"',
  "\u201D": '"',
  "\u201E": '"',
  "\u2033": '"',
  "\u2013": "-",
  "\u2014": "-",
  "\u2212": "-",
  "\u2026": "...",
};
const INVISIBLE = /[\u200B-\u200D\u2060\uFEFF]/g; // zero-width characters: dropped

// Returns { cmds, typed, skipped, skippedChars } for a string; characters the layout cannot type are
// skipped. typed is how many characters appear on the PC, so also how many Backspaces remove them.
function textToCommands(text, layout) {
  const map = LAYOUTS[layout] || LAYOUTS.us;
  const cmds = [];
  let skipped = 0,
    typed = 0;
  const skippedChars = [];
  for (const raw0 of String(text).normalize("NFC").replace(INVISIBLE, "")) {
    for (const raw of LOOKALIKES[raw0] || raw0) {
      const c = raw === "\r" ? "\n" : raw;
      const k = map[c];
      if (k) {
        cmds.push(...k);
        typed++;
      } else {
        skipped++;
        skippedChars.push(c);
      }
    }
  }
  return { cmds, typed, skipped, skippedChars };
}

module.exports = { LAYOUTS, LAYOUT_NAMES, shortcut, textToCommands };
