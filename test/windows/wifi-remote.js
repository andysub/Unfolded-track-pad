"use strict";
// The integration's end of the connection to the PC helper, for the Windows tests, with the integration's own code (src/wifi.js).
// node wifi-remote.js [port]. What the tests ask it, over plain HTTP:
//   /on /control /flags   is a helper there, may it be used for the pointer, how did it introduce itself
//   /do?m=MESSAGE         sends that to the helper and answers with what came of it; /time does it 300 times
//   /want?down=&ring=     what the helper should do; /look, /job?what=&app= likewise; /have what it says it does
//   /about /did /focuses  what it said about the PC, how the last job went, and how often it named a field
const http = require("http"),
  { link } = require("../../src/wifi"),
  want = { down: 0, ring: 0, look: 0 },
  KEY = "00112233445566778899aabbccddeeff";
let about = "",
  did = "",
  have = {},
  focuses = 0,
  comes = 0;
const l = link({
  key: () => KEY,
  log: (s) => console.log(s),
  changed: () => {
    if (l.on()) comes++;
    tell();
  },
  report: (m) => {
    if (m.t === "focus") focuses++;
    else if (m.t === "about") about = JSON.stringify(m);
    else if (m.t === "have") {
      have = m;
      did = m.did || did;
    }
  },
});
const tell = () => l.on() && l.send("s " + JSON.stringify(want));
setInterval(() => (want.down || want.ring) && tell(), 1400);
const s = http.createServer(async (q, r) => {
  r.setHeader("Content-Type", "text/plain; charset=utf-8");
  const u = new URL(q.url, "http://x"),
    p = u.searchParams;
  const answers = {
    "/on": () => String(l.on()),
    "/control": () => String(l.control()),
    "/flags": () => String(l.drags()),
    "/comes": () => String(comes),
    "/do": () => l.send(p.get("m")),
    "/time": async () => {
      const ms = [];
      for (let i = 0; i < 300; i++) {
        const t = performance.now();
        await l.send("m " + (i % 2 ? 1 : -1) + " 0");
        ms.push(performance.now() - t);
      }
      ms.sort((a, b) => a - b);
      return `middle ${ms[150].toFixed(2)} ms, 95% under ${ms[285].toFixed(2)} ms`;
    },
    "/want": () => {
      want.down = Number(p.get("down") || 0);
      want.ring = Number(p.get("ring") || 0);
      tell();
      return "ok";
    },
    "/look": () => {
      want.look++;
      tell();
      return "ok";
    },
    "/job": () => {
      did = "";
      want.job = p.get("what") ? { n: String(Date.now()), what: p.get("what"), app: p.get("app") } : undefined;
      tell();
      return "ok";
    },
    "/have": () => JSON.stringify(have),
    "/about": () => about,
    "/did": () => did,
    "/focuses": () => String(focuses),
  };
  const f = answers[u.pathname];
  if (!f) r.writeHead(404);
  r.end(f ? await f() : "");
});
s.on("upgrade", (q, sock) => l.upgrade(q, sock));
s.listen(Number(process.argv[2]) || 10779, "127.0.0.1");
