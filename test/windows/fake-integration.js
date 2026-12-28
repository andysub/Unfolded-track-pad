"use strict";
// Stand-in for the integration: accepts the token "good" and notes every question about the mouse button.
const http = require("http"),
  fs = require("fs"),
  seen = process.argv[2];
http
  .createServer((q, r) => {
    if (q.headers["x-agent-token"] !== "good") {
      r.writeHead(403);
      return r.end();
    }
    q.resume();
    if (q.url.startsWith("/button")) {
      fs.appendFileSync(seen, q.url + "\n");
      const ring = Math.floor(Date.now() / 1000) % 2 ? 2 : 0;
      setTimeout(() => r.end(JSON.stringify({ down: false, right: false, ring })), 300);
      return;
    }
    r.end("ok");
  })
  .listen(10778, "127.0.0.1");
