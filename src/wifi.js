"use strict";
// The connection to the PC helper, which it keeps open to this integration. Everything between the two goes through it.
// Nothing listens on the PC. Both ends know a key that is shown in the setup and never sent; it proves who is who and encrypts
// everything (AES-256-CBC, then HMAC-SHA256 over a counter, so nothing can be read, changed, replayed or left out).
//
// Frame: length (2 bytes), IV (16), ciphertext, MAC (16). To the PC: lines of "m dx dy", "w notches", "f 120ths of a notch", "c button [scan codes held meanwhile]", "k scan codes",
// "u UTF-16 units" or "p" (are you there). Back: "1" done, "0" Windows doesn't let the helper do it here, or the user didn't allow it.
// Helpers from 5 on also get "s {json}", what they should be doing now (src/helper.js), and send "r {json}" by themselves, a report.
// The first message is "hello VERSION [nowifi] [nodrag]", or "hello check" from the installer, which only wants to know if the code fits.
const crypto = require("crypto");
const hmac = (k, ...d) => {
  const h = crypto.createHmac("sha256", k);
  for (const x of d) h.update(x);
  return h.digest();
};
const LIMIT = 8192,
  ANSWER = 500,
  GRACE = 200,
  QUIET = 9000,
  PING = 4500;

// one direction of one connection
function lane(key, cn, sn, name) {
  const enc = hmac(key, "enc|" + name + "|" + cn + "|" + sn),
    mac = hmac(key, "mac|" + name + "|" + cn + "|" + sn);
  let n = 0n;
  const count = () => {
    const b = Buffer.alloc(8);
    b.writeBigUInt64BE(n++);
    return b;
  };
  return {
    seal(text) {
      const iv = crypto.randomBytes(16),
        c = crypto.createCipheriv("aes-256-cbc", enc, iv),
        body = Buffer.concat([iv, c.update(text, "utf8"), c.final()]);
      const len = Buffer.alloc(2);
      len.writeUInt16BE(body.length + 16);
      return Buffer.concat([len, body, hmac(mac, count(), body).subarray(0, 16)]);
    },
    open(frame) {
      // null: not from the other end, or not the next one
      if (frame.length < 48 || frame.length % 16) return null;
      const body = frame.subarray(0, -16);
      if (!crypto.timingSafeEqual(hmac(mac, count(), body).subarray(0, 16), frame.subarray(-16))) return null;
      const d = crypto.createDecipheriv("aes-256-cbc", enc, body.subarray(0, 16));
      try {
        return Buffer.concat([d.update(body.subarray(16)), d.final()]).toString("utf8");
      } catch (_) {
        return null;
      }
    },
  };
}
// Calls back with each whole frame; false when the other end talks nonsense.
function frames(each) {
  let buf = Buffer.alloc(0);
  return (d) => {
    buf = Buffer.concat([buf, d]);
    while (buf.length >= 2) {
      const n = buf.readUInt16BE(0);
      if (n > LIMIT) return false;
      if (buf.length < n + 2) return true;
      const f = buf.subarray(2, n + 2);
      buf = buf.subarray(n + 2);
      if (each(f) === false) return false;
    }
    return true;
  };
}

// The key positions the Bluetooth commands mean, as PC scan codes: Windows' own layout turns them into characters, just as with Bluetooth.
const SCAN = {};
const put = (names, first) =>
  names.split(" ").forEach((n, i) => {
    SCAN["KEY_" + n] = first + i;
  });
put("1 2 3 4 5 6 7 8 9 0 MINUS EQUAL BACKSPACE TAB Q W E R T Y U I O P LEFT_BRACE RIGHT_BRACE RETURN", 0x02);
put("A S D F G H J K L SEMICOLON APOSTROPHE GRAVE", 0x1e);
put("BACKSLASH Z X C V B N M COMMA DOT SLASH", 0x2b);
put("F1 F2 F3 F4 F5 F6 F7 F8 F9 F10", 0x3b);
Object.assign(SCAN, {
  KEY_ESC: 0x01,
  KEY_HASH_TILDE: 0x2b,
  KEY_SPACE: 0x39,
  KEY_102ND: 0x56,
  KEY_F11: 0x57,
  KEY_F12: 0x58,
  LCTRL: 0x1d,
  LSHIFT: 0x2a,
  LALT: 0x38,
  RALT: 0xe038,
  LGUI: 0xe05b,
  KEY_HOME: 0xe047,
  KEY_UP_ARROW: 0xe048,
  KEY_PAGE_UP: 0xe049,
  KEY_LEFT_ARROW: 0xe04b,
  KEY_RIGHT_ARROW: 0xe04d,
  KEY_END: 0xe04f,
  KEY_DOWN_ARROW: 0xe050,
  KEY_PAGE_DOWN: 0xe051,
  KEY_INSERT: 0xe052,
  KEY_DELETE: 0xe053,
  KEY_SYSRQ: 0xe037,
  KEY_APPLICATION: 0xe05d,
  CONSUMER_PLAY_PAUSE: 0xe022,
  CONSUMER_SCAN_NEXT_TRACK: 0xe019,
  CONSUMER_SCAN_PREVIOUS_TRACK: 0xe010,
  CONSUMER_STOP: 0xe024,
  CONSUMER_VOLUME_INCREMENT: 0xe030,
  CONSUMER_VOLUME_DECREMENT: 0xe02e,
  CONSUMER_MUTE: 0xe020,
});
// A Bluetooth command in the words above, or null if it has none.
function line(command) {
  let m = /^(?:MOUSE_X_(-?\d+))?\+?(?:MOUSE_Y_(-?\d+))?$/.exec(command);
  if (m && command) return `m ${m[1] || 0} ${m[2] || 0}`;
  m = /^MOUSE_WHEEL_(-?\d+)$/.exec(command);
  if (m) return "w " + m[1];
  m = /^MOUSE_BTN_([123])$/.exec(command);
  if (m) return "c " + m[1];
  m = /^((?:L(?:CTRL|SHIFT|ALT|GUI)\+)+)MOUSE_BTN_([123])$/.exec(command);
  if (m)
    return (
      `c ${m[2]} ` +
      m[1]
        .slice(0, -1)
        .split("+")
        .map((x) => SCAN[x].toString(16))
        .join(" ")
    );
  const k = command.split("+").map((x) => SCAN[x]);
  return k.every(Boolean) ? "k " + k.map((x) => x.toString(16)).join(" ") : null;
}
const text = (s) => "u " + Array.from({ length: s.length }, (_, i) => s.charCodeAt(i).toString(16)).join(" ");

// key() gives the key, log() writes a line, changed() is called when the PC comes or goes, report(m) for each report.
function link({ key, log, changed, report = () => {} }) {
  let pc = null,
    waiting = 0,
    refused = false;
  function drop(c, why) {
    c.sock.destroy();
    if (pc !== c) return;
    pc = null;
    for (const w of c.wait.splice(0)) w("lost");
    log("PC helper: gone" + (why ? " (" + why + ")" : ""));
    changed();
  }
  function ask(c, what) {
    return new Promise((resolve) => {
      // Loading the word list stops everything for half a second: the answer may be here, only unread. Hence the second look.
      let t = setTimeout(() => {
        t = setTimeout(() => drop(c, "no answer"), GRACE);
      }, ANSWER);
      const done = (r) => {
        clearTimeout(t);
        resolve(r);
      };
      c.wait.push(done);
      c.said = Date.now();
      c.sock.write(c.out.seal(what));
    });
  }
  setInterval(() => {
    // By what was sent, not by what was heard: the PC may report all the time, and hangs up when it hears nothing itself.
    if (pc && !pc.wait.length && Date.now() - pc.said > PING) ask(pc, "p");
  }, 1000).unref();
  return {
    upgrade(req, sock) {
      const cn = String(req.headers["x-nonce"] || "");
      sock.on("error", () => {});
      if (!/^[0-9a-f]{32}$/.test(cn) || waiting >= 4) {
        sock.destroy();
        return;
      }
      const sn = crypto.randomBytes(16).toString("hex"),
        k = Buffer.from(key(), "hex"),
        into = lane(k, cn, sn, "remote"),
        c = { sock, out: lane(k, cn, sn, "pc"), wait: [], heard: 0, said: Date.now() };
      let known = false;
      waiting++;
      const met = () => {
        if (!known) {
          known = true;
          waiting--;
          clearTimeout(t);
        }
      };
      const t = setTimeout(() => sock.destroy(), 3000);
      sock.setNoDelay(true);
      sock.setTimeout(0);
      sock.write("HTTP/1.1 101 Switching Protocols\r\nUpgrade: pc-trackpad\r\nConnection: Upgrade\r\nX-Nonce: " + sn + "\r\n\r\n");
      const feed = frames((f) => {
        const s = into.open(f);
        if (s === null) {
          if (known) log("PC helper: a broken message, connection closed");
          else if (!refused) {
            refused = true;
            log("PC helper: one with another key was refused (it keeps trying: said once)");
          }
          return false;
        }
        c.heard = Date.now();
        if (!known) {
          // only the holder of the key gets here
          if (!s.startsWith("hello ")) return false;
          met();
          refused = false;
          if (s === "hello check") {
            sock.end(c.out.seal("ok"));
            return true;
          }
          c.version = parseInt(s.slice(6), 10) || 1;
          c.flags = s.split(" ").slice(2);
          const old = pc;
          pc = c;
          if (old) {
            old.sock.destroy();
            for (const w of old.wait.splice(0)) w("lost");
          }
          log("PC helper: connected (" + c.version + (c.flags.length ? ", " + c.flags.join(", ") : "") + ")");
          changed();
          return true;
        }
        if (c.version >= 5 && s.startsWith("r ")) {
          let m = null;
          try {
            m = JSON.parse(s.slice(2));
          } catch (_) {}
          if (m && typeof m === "object" && pc === c) report(m);
          return true;
        }
        const w = c.wait.shift();
        if (w) w(s === "1" ? "ok" : "blocked");
        return true;
      });
      sock.on("data", (d) => {
        if (!feed(d)) drop(c, "not understood");
      });
      sock.on("end", () => sock.destroy()); // http leaves its sockets half open
      sock.on("close", () => {
        met();
        drop(c);
      });
    },
    // Heard from lately: after the remote has slept, an old connection may only look alive.
    on: () => !!pc && Date.now() - pc.heard < QUIET,
    // the user allowed the remote to move the pointer and type
    control: () => !!pc && Date.now() - pc.heard < QUIET && !pc.flags.includes("nowifi"),
    // helpers from 1.16 on: fine scrolling, and keys held during a click
    newer: () => !!pc && pc.version >= 2,
    // helpers from 1.24 on: everything goes through here
    whole: () => !!pc && pc.version >= 5 && Date.now() - pc.heard < QUIET,
    drags: () => !!pc && !pc.flags.includes("nodrag"),
    send: (what) => (pc ? ask(pc, what) : Promise.resolve("lost")),
  };
}
module.exports = { link, lane, frames, line, text, SCAN };
