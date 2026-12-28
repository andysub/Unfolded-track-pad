"use strict";
// PC Buttons: an entity with commands for the remote's own buttons and for icons on its pages.
// A normal page keeps the activity's own button mapping, so CH and HOME don't reach the trackpad page there. These commands can
// be put on them instead. Clicks and the keyboard go through the open page, which knows about locked keys and the open keyboard.
const uc = require("@unfoldedcircle/integration-api");
const { cfg } = require("./config");
const { evlog } = require("./log");
const { BUTTONS, HELD_OK, keysFor } = require("./actions");

const own = (o, k) => typeof k === "string" && Object.prototype.hasOwnProperty.call(o, k);

// pc: apps, sleep and wake. hid: the sender to the PC. clients: the open pages. openKeyboard(what): opens the full screen. used(): the trackpad is in use.
module.exports = ({ hid, clients, openKeyboard, pc, used }) => {
  // A page is asked first and has to answer: after a sleep its connection may only look alive. So the button is done exactly once,
  // by the page, or here when the page stays silent.
  const offers = new Map();
  let offerId = 0;
  function throughPage(n, otherwise) {
    const ws = [...clients].reverse().find((c) => (c.page === "panel" || c.page === "type") && c.readyState === 1);
    if (!ws) return otherwise("no page open");
    const id = ++offerId,
      t = setTimeout(() => {
        offers.delete(id);
        otherwise("the page didn't answer");
      }, 600);
    offers.set(id, { ws, n, t });
    try {
      ws.send(JSON.stringify({ t: "offer", id }));
    } catch (_) {
      clearTimeout(t);
      offers.delete(id);
      otherwise("the page is gone");
    }
  }
  // The page's answer to an offer.
  function taken(ws, id) {
    const o = offers.get(id);
    if (!o || o.ws !== ws) return;
    clearTimeout(o.t);
    offers.delete(id);
    try {
      ws.send(JSON.stringify({ t: "btn", n: o.n }));
    } catch (_) {}
  }
  const pressed = {};
  // held: the remote says the button is being kept down, and sends the command again every 150 ms
  function press(name, held) {
    if (!own(BUTTONS, name)) {
      if (typeof name !== "string" || !name.startsWith("OPEN_")) return false;
      if (held) return true;
      used();
      return pc.openByCommand(name);
    }
    const now = Date.now(),
      gap = now - (pressed[name] || 0);
    pressed[name] = now;
    if (!HELD_OK.has(name) && (held || ((name === "KEYBOARD" || name === "DRAG") && gap < 350))) return true;
    const n = BUTTONS[name];
    used();
    const direct = () => {
      const c = keysFor(n, cfg.opt.system);
      if (c.startsWith("MOUSE_BTN")) hid.step(() => hid.send(c));
      else hid.cmd(c);
    };
    if (typeof n === "number") {
      evlog("button:", name);
      hid.wheel(n);
      return true;
    }
    if (name === "SLEEP" || name === "WAKE") {
      evlog("button:", name);
      if (name === "SLEEP") pc.sleep();
      else pc.wake();
      return true;
    }
    if (n === null || n === "LCLICK" || n === "RCLICK") {
      throughPage(n || name, (why) => {
        evlog("button:", name, "(" + why + ")");
        if (name === "KEYBOARD") openKeyboard("type");
        else if (name === "APPS") openKeyboard("apps");
        else if (n) direct();
      });
      return true;
    }
    if (!held) evlog("button:", name);
    direct();
    return true;
  }
  function entity() {
    return new uc.Remote(
      "pc_buttons",
      { en: "PC Buttons" },
      {
        icon: "uc:button",
        features: [uc.RemoteFeatures.SendCmd],
        attributes: { [uc.RemoteAttributes.State]: uc.RemoteStates.On },
        simpleCommands: [...Object.keys(BUTTONS), ...pc.commands()],
        cmdHandler: async (entity, cmd, params) => {
          const p = params && typeof params === "object" ? params : {};
          const l =
            cmd === "send_cmd" ? [p.command] : cmd === "send_cmd_sequence" && Array.isArray(p.sequence) ? p.sequence.slice(0, 20) : [];
          return l.length && l.every((c) => press(c, cmd === "send_cmd" && (p.press === true || p.repeat > 1)))
            ? uc.StatusCodes.Ok
            : uc.StatusCodes.BadRequest;
        },
      },
    );
  }
  return { entity, taken, press };
};
