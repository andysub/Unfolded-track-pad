"use strict";
// The integration's end of the Wi-Fi way, for wifi.ps1: GET /do?m=<message> sends it to the helper and answers with what came of it.
const http = require("http"),
  { link } = require("../../src/wifi"),
  l = link({ key: () => "00112233445566778899aabbccddeeff", log: (s) => console.log(s), changed() {} });
let about = "",
  job,
  did = "",
  carets = 0,
  look = 0;
const s = http.createServer(async (q, r) => {
  r.setHeader("Content-Type", "text/plain");
  const u = new URL(q.url, "http://x");
  if (u.pathname === "/on") return r.end(String(l.on()));
  if (u.pathname === "/time") {
    const ms = [];
    for (let i = 0; i < 300; i++) {
      const t = performance.now();
      await l.send("m " + (i % 2 ? 1 : -1) + " 0");
      ms.push(performance.now() - t);
    }
    ms.sort((a, b) => a - b);
    return r.end(`middle ${ms[150].toFixed(2)} ms, 95% under ${ms[285].toFixed(2)} ms`);
  }
  if (u.pathname === "/do") return r.end(await l.send(u.searchParams.get("m")));
  if (u.pathname === "/look") {
    look++;
    return r.end("ok");
  }
  if (u.pathname === "/button")
    return setTimeout(
      () => r.end(JSON.stringify({ down: false, right: false, ring: 0, look, job })),
      100,
      (did = u.searchParams.get("did") || did),
    );
  // for apps.ps1: what the helper said about the PC, a job for it, and how that went
  if (u.pathname === "/pc") {
    about = "";
    q.setEncoding("utf8");
    q.on("data", (d) => (about += d));
    return q.on("end", () => r.end());
  }
  r.setHeader("Content-Type", "text/plain; charset=utf-8");
  if (u.pathname === "/about") return r.end(about);
  if (u.pathname === "/job") {
    did = "";
    if (!u.searchParams.get("what")) return ((job = undefined), r.end("ok")); // no job any more
    job = { n: String(Date.now()), what: u.searchParams.get("what"), app: u.searchParams.get("app") };
    return r.end("ok");
  }
  if (u.pathname === "/did") return r.end(did);
  if (u.pathname === "/caret") carets++;
  if (u.pathname === "/carets") return r.end(String(carets));
  q.resume();
  r.end();
});
s.on("upgrade", (q, sock) => l.upgrade(q, sock));
s.listen(10779, "127.0.0.1");
