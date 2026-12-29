"use strict";
// Holding a mouse button on the PC, and the ring round the pointer that shows what a held finger will do.
// The remote's Bluetooth can only click, not hold a button. The PC helper can: src/helper.js tells it. The button is released when
// the page closes, goes quiet or a command fails, and the helper releases it by itself when it hears nothing for a few seconds.
const { cfg } = require("./config");
const { evlog } = require("./log");
const { toPages } = require("./clients");
const { hid } = require("./hid");
const helper = require("./helper");

const drag = {
  want: 0,
  have: 0,
  owner: null,
  acks: [],
  shown: null, // 0 = none, 1 = left, 2 = right button
  // What the helper draws round the pointer: 0 nothing, 1 holding, 2 held (right-click or drag), 3 held for the
  // right button, 4 dragging left, 5 dragging right. 1 to 3 come from the page.
  stage: 0,
  stageOf: null,
  // Raised a moment after a click: the helper then says again which field has the focus, if the pointer is in it.
  look: 0,
  clicked() {
    if (cfg.opt.kb === "sideways" && cfg.opt.kbpop === "on")
      setTimeout(() => {
        this.look = (this.look % 1e6) + 1;
        helper.poke();
      }, 350);
  },
  ring() {
    return this.want ? this.want + 3 : this.stage;
  },
  hold(ws, n) {
    if (this.owner || (this.stage && this.stageOf !== ws)) return;
    this.stage = n;
    this.stageOf = n ? ws : null;
    ws.heard = Date.now();
    helper.poke();
  },
  unhold(ws) {
    if (this.stage && this.stageOf === ws) this.hold(ws, 0);
  },
  state() {
    const on = helper.drags();
    return { t: "drag", on, right: on && helper.right() };
  }, // right: the helper is 1.8.2 or newer
  announce() {
    const s = this.state(),
      k = s.on + "/" + s.right;
    if (k !== this.shown) {
      this.shown = k;
      toPages(s);
    }
  },
  set(button) {
    this.want = button;
    helper.poke();
  },
  release() {
    this.owner = null;
    this.stage = 0;
    this.stageOf = null;
    if (this.want) this.set(0);
  },
  start(ws, right) {
    if (!helper.drags() || this.owner || (right && !helper.right())) return;
    const button = right ? 2 : 1;
    this.owner = ws;
    ws.heard = Date.now();
    const t0 = Date.now();
    hid.step(async () => {
      if (this.owner !== ws) return;
      this.stage = 0;
      this.stageOf = null;
      this.set(button);
      if (await this.ack(button)) evlog(right ? "drag: right button held after" : "drag: button held after", Date.now() - t0, "ms");
      else {
        evlog("drag: no answer from the PC helper");
        this.release();
        try {
          ws.send('{"t":"dragfail"}');
        } catch (_) {}
      }
    });
  },
  end(ws) {
    if (this.owner !== ws) return;
    hid.step(async () => {
      const held = this.want;
      this.release();
      if ((await this.ack(0)) && held) evlog("drag: released");
    });
  },
  ack(button) {
    if (this.have === button) return Promise.resolve(true);
    return new Promise((resolve) => {
      const t = setTimeout(() => done(false), 1000);
      const done = (ok) => {
        clearTimeout(t);
        this.acks = this.acks.filter((a) => a !== check);
        resolve(ok);
      };
      const check = () => {
        if (this.have === button) done(true);
      };
      this.acks.push(check);
    });
  },
};
helper.wants = () => ({ down: drag.want, ring: drag.ring(), look: drag.look });
helper.on("have", (m) => {
  drag.have = [1, 2].includes(m.down) ? m.down : 0;
  for (const a of [...drag.acks]) a();
});
helper.on("link", () => drag.announce());
hid.failed = () => drag.release();
setInterval(() => {
  drag.announce();
  if (drag.owner && Date.now() - drag.owner.heard > 5000) {
    evlog("drag: page went quiet, button released");
    drag.release();
  }
  if (drag.stageOf && Date.now() - drag.stageOf.heard > 5000) drag.unhold(drag.stageOf);
}, 1000).unref();
module.exports = drag;
