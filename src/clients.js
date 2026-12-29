"use strict";
// The trackpad pages that are open, and how to tell them something.
const clients = new Set();
function toPages(o, to = clients) {
  const s = JSON.stringify(o);
  for (const c of to) {
    try {
      c.send(s);
    } catch (_) {}
  }
}
module.exports = { clients, toPages };
