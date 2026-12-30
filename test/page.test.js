"use strict";
// Drives the real page in Chrome, the way a finger and the remote's keyboard would.
const test = require("node:test"),
  assert = require("node:assert/strict");
const { chromium } = require("playwright-core");
const { start, helper, wifiPc, page, get, post, sleep, COOKIE, PORT } = require("./helpers");

async function withPage(fn, { path = "/type", drag = false, old = false } = {}) {
  const app = await start();
  const h = drag ? helper(app, { old }) : null;
  if (h) await sleep(200);
  const browser = await chromium.launch(
    process.env.CHROME ? { executablePath: process.env.CHROME, args: ["--no-sandbox"] } : { channel: "chrome" },
  );
  try {
    const ctx = await browser.newContext({ viewport: { width: 480, height: 850 } });
    await ctx.addCookies([{ name: "tpk", value: COOKIE, domain: "127.0.0.1", path: "/" }]);
    const p = await ctx.newPage(),
      errors = [];
    p.on("pageerror", (e) => errors.push(String(e)));
    await p.goto(`http://127.0.0.1:${PORT}${path}`);
    await sleep(500);
    const cdp = (p.cdp = await ctx.newCDPSession(p));
    p.key = async (k) => {
      for (const type of ["rawKeyDown", "keyUp"])
        await cdp.send("Input.dispatchKeyEvent", { type, key: k, code: k, windowsVirtualKeyCode: 172 });
    };
    p.box = (v) =>
      p.evaluate((s) => {
        const f = document.getElementById("field");
        f.value = s;
        f.dispatchEvent(new InputEvent("input", { inputType: "insertText" }));
      }, v);
    p.slide = async (dx, dy, { hold = 0, up = true } = {}) => {
      const b = await p.locator("#pad").boundingBox(),
        x = b.x + b.width / 2,
        y = b.y + b.height / 2;
      await p.mouse.move(x, y);
      await p.mouse.down();
      if (hold) await sleep(hold);
      for (let i = 1; i <= 15; i++) {
        await p.mouse.move(x + (dx * i) / 15, y + (dy * i) / 15);
        await sleep(15);
      }
      if (up) await p.mouse.up();
    };
    // a finger resting on one spot, trembling by amp px; then optionally slides on
    p.rest = async (ms, { amp = 0, every = 20, dx = 0, roll = 0 } = {}) => {
      const b = await p.locator("#pad").boundingBox(),
        x = b.x + b.width / 2,
        y = b.y + b.height / 2,
        t0 = Date.now();
      await p.mouse.move(x, y);
      await p.mouse.down();
      if (roll) await p.mouse.move(x + roll, y);
      for (let i = 1; Date.now() - t0 < ms; i++) {
        if (amp) await p.mouse.move(x + roll + (i % 2 ? amp : -amp), y + ((i % 3) - 1) * amp);
        await sleep(every);
      }
      if (dx)
        for (let i = 1; i <= 15; i++) {
          await p.mouse.move(x + (dx * i) / 15, y);
          await sleep(15);
        }
      await p.mouse.up();
    };
    // the five buttons: p.btn("Start"), what is behind them: p.item("Desktop")
    p.btn = (t) => p.locator("#buttons button", { hasText: t });
    p.mid = async (l) => {
      const b = await l.boundingBox();
      return [b.x + b.width / 2, b.y + b.height / 2];
    };
    p.item = (t) => p.locator("#more").getByText(t, { exact: true });
    p.openMenu = async (t) => {
      await p.mouse.move(...(await p.mid(p.btn(t))));
      await p.mouse.down();
      await sleep(420);
      await p.mouse.up();
      await sleep(50);
    };
    p.slideTo = async (l, t) => {
      const [x, y] = await p.mid(l);
      await p.mouse.move(x, y);
      await p.mouse.down();
      await p.mouse.move(x, y - 40, { steps: 4 });
      await p.mouse.move(...(await p.mid(p.item(t))), { steps: 5 });
      await p.mouse.up();
    };
    await fn(p, app, h);
    assert.deepEqual(errors, []);
  } finally {
    if (h) h.stopped = true;
    await browser.close();
    await app.stop();
  }
}
const total = (cmds, axis) => cmds.reduce((s, c) => s + Number((c.match(new RegExp("MOUSE_" + axis + "_(-?\\d+)")) || [0, 0])[1]), 0);

test("typing: spaces, corrections, clicks and closing", () =>
  withPage(async (p, app) => {
    await p.key("BrowserHome");
    await p.keyboard.type("a b");
    await p.box("a b\u00A0");
    await p.box("a b c");
    assert.deepEqual(await app.take(), ["KEY_A", "KEY_SPACE", "KEY_B", "KEY_SPACE", "KEY_C"]);
    await p.locator("#pad").click();
    assert.deepEqual(await app.take(), ["MOUSE_BTN_1"]);
    await p.box("d");
    assert.deepEqual(await app.take(), ["KEY_D"]);
    await p.key("MediaRecord"); // the round button does the same
    await p.box("e");
    assert.deepEqual(await app.take(), []);
  }));
test("pointer speed changes how far the pointer goes", () =>
  withPage(async (p, app) => {
    const ws = await page("x");
    ws.say({ t: "set", k: "aim", v: "off" }); // else it depends on how fast this machine slides
    await sleep(100);
    ws.close();
    await p.slide(100, 0);
    const normal = total(await app.take(), "X");
    await p.mouse.move(...(await p.mid(p.locator("#top button[data-m=pointer]"))));
    await p.mouse.down();
    await sleep(420);
    await p.mouse.up();
    await p.item("5").click();
    await sleep(150);
    assert.equal(await p.innerText("#speedNow"), "Speed 5");
    await p.slide(100, 0);
    const fast = total(await app.take(), "X");
    assert.ok(Math.abs(fast / normal - 1.8) < 0.15, `${normal} -> ${fast}`);
  }));
test("the row of quick keys: off unless wanted, and there while typing with the remote's keyboard", () =>
  withPage(async (p, app) => {
    const row = () => p.locator("#quick").isVisible();
    assert.equal(await row(), false);
    await p.key("BrowserHome");
    assert.equal(await row(), true, "the buttons are under the keyboard then");
    assert.equal(await p.locator("#top").isVisible(), false);
    assert.ok((await p.locator("#quick").boundingBox()).y < (await p.locator("#pad").boundingBox()).y);
    await p.key("BrowserHome");
    assert.equal(await row(), false);
    const ws = await page("x");
    ws.say({ t: "set", k: "quickrow", v: "on" });
    await sleep(150);
    ws.close();
    assert.equal(await row(), true);
    assert.ok((await p.locator("#quick").boundingBox()).y > (await p.locator("#pad").boundingBox()).y, "above the buttons");
    for (const b of await p.locator("#quick button").all()) await b.click();
    assert.deepEqual(await app.take(), ["KEY_TAB", "LCTRL+KEY_V", "LALT+KEY_TAB", "LGUI+KEY_D", "LCTRL+KEY_TAB", "KEY_F5"]);
  }));
test("full screen has the same buttons as the page, and its own settings", () =>
  withPage(async (p, app) => {
    await p.setViewportSize({ width: 480, height: 800 });
    await p.btn("Start").click();
    assert.deepEqual(await app.take(), ["LCTRL+KEY_ESC"]);
    await p.slideTo(p.btn("Back"), "New tab");
    assert.deepEqual(await app.take(), ["LCTRL+KEY_T"]);
    await p.locator("#top button[data-m=circle]").click();
    assert.equal(await p.evaluate(() => document.getElementById("pad").dataset.mode), "circle");
    await p.locator("#top button[data-m=pointer]").click();
    await p.openMenu("Type");
    assert.deepEqual(await p.locator("#more button").allInnerTexts(), ["Settings"]);
    if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + "/full-type.png" });
    await p.item("Settings").click();
    assert.equal(await p.locator("#settings").isVisible(), true);
    await p.getByText("Done", { exact: true }).click();
    await p.btn("Type").click();
    assert.equal(await p.locator("#typebar").isVisible(), true, "the box to tap for the remote's keyboard");
    assert.deepEqual(await app.take(), []);
    if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + "/full.png" });
  }));
test("without the helper, holding is a right-click at once", () =>
  withPage(async (p, app) => {
    await p.slide(0, 0, { hold: 700, up: false });
    assert.deepEqual(await app.take(), ["MOUSE_BTN_2"]);
    await p.mouse.up();
    assert.deepEqual(await app.take(), []);
  }));
test("with the helper: hold and let go, or hold and drag", () =>
  withPage(
    async (p, app, h) => {
      await p.slide(0, 0, { hold: 700 });
      assert.deepEqual(await app.take(), ["MOUSE_BTN_2"]);
      assert.equal(h.changes.length, 0);
      await p.slide(80, 40, { hold: 700 });
      await sleep(200);
      assert.equal(h.down, true);
      assert.equal(await p.innerText("#cue"), "Touch to keep dragging");
      await p.slide(80, 40);
      await sleep(200);
      assert.equal(h.down, true, "second stroke goes on");
      await sleep(700);
      assert.equal(await p.innerText("#cue"), "Dropped");
      await sleep(400);
      assert.equal(h.down, false);
      assert.equal(h.changes.length, 2);
      const c = await app.take();
      assert.ok(total(c, "X") > 150);
      assert.ok(
        c.every((x) => /^MOUSE_[XY]/.test(x)),
        c.join(),
      );
      await p.locator("#pad").click();
      assert.deepEqual(await app.take(), ["MOUSE_BTN_1"]);
    },
    { drag: true },
  ));
test("an idle page asks for no frames", () =>
  withPage(async (p) => {
    assert.equal(
      await p.evaluate(async () => {
        let n = 0;
        const o = requestAnimationFrame;
        window.requestAnimationFrame = (f) => {
          n++;
          return o(f);
        };
        await new Promise((r) => setTimeout(r, 1000));
        return n;
      }),
      0,
    );
  }));
test("holding shows what letting go or sliding will do", () =>
  withPage(
    async (p, app) => {
      const t0 = Date.now();
      await p.slide(0, 0, { hold: 50, up: false });
      const early = await p.innerText("#cue");
      if (Date.now() - t0 < 500) assert.equal(early, "", "not held long enough yet"); // a slow machine may already be past it
      await sleep(600);
      assert.match(await p.innerText("#cue"), /Slide to drag/);
      await p.mouse.up();
      assert.equal(await p.innerText("#cue"), "Right-click");
      await sleep(900);
      assert.equal(await p.innerText("#cue"), "");
      await p.locator("#pad").click();
      assert.equal(await p.innerText("#cue"), "", "a tap shows no label");
    },
    { drag: true },
  ));
test("a trembling finger still right-clicks, on the spot where it landed", () =>
  withPage(
    async (p, app, h) => {
      for (const o of [{ amp: 1 }, { amp: 2 }, { amp: 3 }, { amp: 1, every: 60 }, { amp: 1, roll: 8 }]) {
        await p.rest(1000, o);
        const c = await app.take();
        assert.equal(c.at(-1), "MOUSE_BTN_2", JSON.stringify(o) + c.join());
        assert.equal(c.filter((x) => /BTN/.test(x)).length, 1);
        assert.ok(
          Math.abs(total(c, "X")) <= 1 && Math.abs(total(c, "Y")) <= 1,
          JSON.stringify(o) + " moved " + total(c, "X") + "," + total(c, "Y"),
        );
      }
      assert.equal(h.changes.length, 0, "never a drag");
    },
    { drag: true },
  ));
test("a trembling finger can drag; a slow slide is not a hold", () =>
  withPage(
    async (p, app, h) => {
      await p.rest(900, { amp: 2, dx: 80 });
      await sleep(1200);
      assert.deepEqual(
        h.changes.map((c) => c.down),
        [true, false],
      );
      assert.ok(!h.changes[0].right);
      const c = await app.take();
      assert.ok(total(c, "X") > 60);
      assert.ok(!c.some((x) => /BTN/.test(x)));
      const b = await p.locator("#pad").boundingBox(),
        x = b.x + 100,
        y = b.y + b.height / 2;
      await p.mouse.move(x, y);
      await p.mouse.down();
      for (let i = 1; i <= 60; i++) {
        await p.mouse.move(x + i * 0.8, y);
        await sleep(18);
      }
      await p.mouse.up();
      const s = await app.take(1200);
      assert.ok(total(s, "X") > 15, "slow slide moves");
      assert.ok(!s.some((v) => /BTN/.test(v)));
      assert.equal(h.changes.length, 2);
    },
    { drag: true },
  ));
test("holding longer drags with the right button, also over two strokes", () =>
  withPage(
    async (p, app, h) => {
      await p.rest(1700, { amp: 2, dx: 80 });
      await sleep(200);
      assert.deepEqual([h.down, h.right], [true, true]);
      await p.slide(60, 0);
      await sleep(200);
      assert.equal(h.right, true, "second stroke goes on with the right button");
      await sleep(1000);
      assert.equal(h.down, false);
      assert.equal(h.changes.length, 2);
      await app.take();
      await p.rest(1700, { amp: 1 });
      assert.equal((await app.take()).at(-1), "MOUSE_BTN_2", "letting go is still a right-click");
      assert.equal(await p.locator("#pad.right").count(), 0);
    },
    { drag: true },
  ));
test("an older helper: holding longer stays a left drag", () =>
  withPage(
    async (p, app, h) => {
      await p.rest(1700, { dx: 80 });
      await sleep(200);
      assert.deepEqual([h.down, h.right], [true, false]);
    },
    { drag: true, old: true },
  ));
test("the log tells how holding went", () =>
  withPage(
    async (p, app) => {
      await p.rest(900, { amp: 2 });
      await p.rest(900, { amp: 20 });
      await sleep(10500);
      const { get } = require("./helpers");
      assert.match(
        (await get("/log")).body,
        /holds: 1 right-click, 0 drag, 0 right drag, 1 missed \(last: \d+ ms, \d+ px\), tremble up to \d+ px/,
      );
    },
    { drag: true },
  ));
test("the layout is picked from a list", () =>
  withPage(async (p, app) => {
    await p.locator("#layoutBtn").click();
    assert.equal(await p.locator("#picker button[data-l]").count(), 11);
    assert.equal(await p.locator("#picker button[data-l].on").innerText(), "UK");
    await p.locator("#picker button[data-l=de]").click();
    await sleep(150);
    assert.equal(await p.innerText("#layoutBtn"), "DE");
    assert.equal(await p.locator("#picker").isVisible(), false);
    await p.key("BrowserHome");
    await p.box("z\u00E4");
    assert.deepEqual(await app.take(), ["KEY_Y", "KEY_APOSTROPHE"]);
    await p.locator("#layoutBtn").click();
    await p.mouse.click(240, 4);
    assert.equal(await p.locator("#picker").isVisible(), false);
    assert.equal(await p.innerText("#layoutBtn"), "DE");
    assert.deepEqual(await app.take(), [], "closing the list does nothing on the PC");
  }));
test("the PC shows each stage round the pointer", () =>
  withPage(
    async (p, app, h) => {
      const rings = async (f) => {
        h.rings.length = 0;
        await f();
        await sleep(1300);
        return h.rings.join();
      };
      assert.equal(await rings(() => p.mouse.click(200, 500)), "", "a tap shows nothing");
      assert.equal(await rings(() => p.slide(120, 0)), "", "moving shows nothing");
      assert.equal(await rings(() => p.rest(900, { amp: 2 })), "1,2,0");
      assert.equal(await rings(() => p.rest(900, { amp: 2, dx: 80 })), "1,2,4,0");
      assert.equal(await rings(() => p.rest(1700, { dx: 80 })), "1,2,3,5,0");
    },
    { drag: true },
  ));
test("a hold may drift up to 21 px, further is a slide", () =>
  withPage(
    async (p, app, h) => {
      await p.rest(1000, { roll: 20 });
      assert.equal((await app.take()).at(-1), "MOUSE_BTN_2");
      await p.rest(1000, { roll: 24 });
      assert.ok(!(await app.take()).some((x) => /BTN/.test(x)));
    },
    { drag: true },
  ));
test("a suggestion is a button: tapping corrects, Backspace takes it back and it is not offered again", () =>
  withPage(async (p, app) => {
    const chip = async () => (await sleep(150), (await p.locator("#chip").isVisible()) ? p.innerText("#chip") : null);
    await p.key("BrowserHome");
    await p.box("I like teh");
    await p.box("I like teh ");
    assert.equal(await chip(), "the");
    assert.ok(!(await app.take()).includes("KEY_BACKSPACE"), "nothing changes by itself");
    await p.locator("#chip").click();
    assert.equal(await p.inputValue("#field"), "I like the ");
    assert.equal(await chip(), null);
    assert.deepEqual(await app.take(), [...Array(3).fill("KEY_BACKSPACE"), "KEY_H", "KEY_E", "KEY_SPACE"]);
    await p.box("I like the");
    assert.equal(await p.inputValue("#field"), "I like teh ");
    assert.deepEqual(await app.take(), ["KEY_BACKSPACE", "KEY_BACKSPACE", "KEY_BACKSPACE", "KEY_E", "KEY_H", "KEY_SPACE"]);
    await p.box("I like teh x");
    await p.box("I like teh x teh ");
    assert.equal(await chip(), null, "learned");
  }));
test("suggestions stay while the next word is typed, and go after it", () =>
  withPage(async (p, app) => {
    const chip = async () => (await sleep(150), (await p.locator("#chip").isVisible()) ? p.innerText("#chip") : null);
    await p.key("BrowserHome");
    await p.box("teh ");
    assert.equal(await chip(), "the");
    await p.box("teh qu");
    assert.equal(await chip(), "the");
    await p.locator("#chip").click();
    assert.equal(await p.inputValue("#field"), "the qu");
    await p.box("the quick ");
    assert.equal(await chip(), null);
    await p.box("the quick keybaord");
    await sleep(600);
    assert.equal(await chip(), "keyboard", "the last word, without a space");
    await p.box("the quick");
    assert.equal(await chip(), null, "goes when the text is deleted");
  }));
test("a word waved away twice is learned; the switch and forgetting are in the list", () =>
  withPage(
    async (p, app, h) => {
      const chip = async () => (await sleep(150), (await p.locator("#chip").isVisible()) ? p.innerText("#chip") : null);
      const { get } = require("./helpers");
      await p.key("BrowserHome");
      let t = "";
      const say = async (w) => {
        t += w + " ";
        await p.box(t);
      };
      await say("sonarr");
      assert.equal(await chip(), "sonar");
      await say("is");
      await say("good");
      await say("sonarr");
      assert.equal(await chip(), "sonar");
      await say("runs");
      await say("and");
      await say("sonarr");
      assert.equal(await chip(), null);
      await p.locator("#gear").click();
      await p.locator(".set", { hasText: "Keyboard" }).locator("button").click();
      await p.getByText("Forget", { exact: true }).click();
      await sleep(100);
      assert.equal(await p.getByText("learned word").count(), 0);
      await p.key("BrowserHome");
      await p.box("sonarr ");
      assert.equal(await chip(), "sonar");
      await p.locator("#gear").click();
      await p.locator(".set", { hasText: "Keyboard" }).locator("button").click();
      await p.locator(".set", { hasText: "Spelling" }).getByText("Off", { exact: true }).click();
      await sleep(100);
      await p.key("BrowserHome");
      await p.box("teh ");
      assert.equal(await chip(), null, "switched off");
      assert.ok(!/sonar|teh/.test((await get("/log")).body), "no words in the log");
    },
    { drag: true },
  ));
test("suggestions with the remote's keyboard: caret moved late, odd spaces, keys arriving together", () =>
  withPage(async (p, app) => {
    const shown = [],
      seen = async () => {
        if (await p.locator("#chip").isVisible()) {
          const s = await p.innerText("#chip");
          if (shown.at(-1) !== s) shown.push(s);
        }
      };
    const late = (v) =>
      p.evaluate((v) => {
        const f = document.getElementById("field");
        f.value = v;
        f.setSelectionRange(v.length - 1, v.length - 1);
        f.dispatchEvent(new InputEvent("input", { inputType: "insertText" }));
        setTimeout(() => f.setSelectionRange(v.length, v.length), 0);
      }, v);
    await p.key("BrowserHome");
    const text = "teh keybaord dont sonarr wuth it ";
    for (let i = 1; i <= text.length; i++) {
      await late(text.slice(0, i).replace(/ $/, "\u00A0"));
      await sleep(60);
      await seen();
    }
    assert.deepEqual(shown, ["the", "keyboard", "don't", "sonar", "with"]);
    await p.locator("#layoutBtn").click();
    await p.mouse.click(240, 4);
    await p.key("BrowserHome");
    shown.length = 0;
    for (const v of ["this i", "this is te", "this is teh c"]) {
      await late(v);
      await sleep(60);
      await seen();
    }
    assert.deepEqual(shown, ["the"], "space and next letter in one go");
    const { get } = require("./helpers");
    assert.match((await get("/log")).body, /words: 6 checked, 1 fine, 0 unsure, 0 kept quiet/);
  }));
test("a tapped suggestion leaves one space, and going back to a word offers it again", () =>
  withPage(async (p, app) => {
    const chip = async () => (await sleep(300), (await p.locator("#chip").isVisible()) ? p.innerText("#chip") : null),
      text = () => p.inputValue("#field");
    await p.key("BrowserHome");
    await p.box("wuth");
    await sleep(500);
    assert.equal(await chip(), "with");
    await p.locator("#chip").click();
    assert.equal(await text(), "with ", "space added");
    await p.box("with  ");
    assert.equal(await text(), "with ", "not doubled");
    await p.box("with c");
    assert.equal(await text(), "with c");
    await p.box("");
    await p.box("the ");
    await p.box("the keybaord");
    await sleep(500);
    await chip();
    await p.locator("#chip").click();
    await p.box("the keyboard .");
    assert.equal(await text(), "the keyboard.");
    await p.box("the keyboard. teh ");
    assert.equal(await chip(), "the");
    await p.locator("#chip").click();
    assert.equal(await text(), "the keyboard. the ", "the space already there is enough");
    await p.box("the keyboard. the");
    assert.equal(await text(), "the keyboard. teh ");
    assert.equal(await chip(), "the", "offered again after taking it back");
    await p.box("");
    for (const v of ["wuth ", "wuth i", "wuth it ", "wuth it"]) await p.box(v);
    assert.equal(await chip(), null);
    await p.box("wuth i");
    await p.box("wuth ");
    assert.equal(await chip(), "with", "back after the space");
    await p.box("wuth");
    assert.equal(await chip(), "with");
    await p.locator("#chip").click();
    assert.equal(await text(), "with ");
  }));
test("spaces at the end count: WebKit drops them otherwise when the next letter is typed", () =>
  withPage(async (p) => {
    assert.equal(await p.evaluate(() => getComputedStyle(document.getElementById("field")).whiteSpace), "pre");
  }));
test("two buttons when it could be either word", () =>
  withPage(async (p, app) => {
    await p.key("BrowserHome");
    await p.box("tiem ");
    await sleep(150);
    assert.deepEqual([await p.innerText("#chip"), await p.innerText("#chip2")].sort(), ["item", "time"]);
    if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + "/two.png" });
    const second = await p.innerText("#chip2");
    await p.locator("#chip2").click();
    assert.equal(await p.inputValue("#field"), second + " ");
    assert.equal(await p.locator(".chip:visible").count(), 0);
    await p.box(second);
    await sleep(100);
    assert.equal(await p.inputValue("#field"), "tiem ");
    assert.equal(await p.locator(".chip:visible").count(), 2);
    await p.box("tiem wuth ");
    await sleep(150);
    assert.equal(await p.locator(".chip:visible").count(), 1);
  }));
const ch = async (p, k, down) => {
  const c = p.cdp;
  await c.send("Input.dispatchKeyEvent", { type: down ? "rawKeyDown" : "keyUp", key: k, code: k, windowsVirtualKeyCode: 0 });
};
test("CH buttons click, and drag while held", () =>
  withPage(
    async (p, app, h) => {
      await ch(p, "ChannelUp", true);
      await sleep(60);
      await ch(p, "ChannelUp", false);
      await ch(p, "ChannelDown", true);
      await sleep(60);
      await ch(p, "ChannelDown", false);
      assert.deepEqual(await app.take(), ["MOUSE_BTN_1", "MOUSE_BTN_2"]);
      const held = async (k, fn) => {
        await ch(p, k, true);
        const t = setInterval(() => ch(p, k, true), 200);
        await fn();
        clearInterval(t);
        await ch(p, k, false);
        await sleep(200);
      };
      await held("ChannelUp", async () => {
        await p.slide(100, 0);
        await sleep(1200);
        await p.slide(60, 0);
      });
      let c = await app.take();
      assert.ok(total(c, "X") > 60);
      assert.ok(!c.some((x) => /BTN/.test(x)), "a drag is no click");
      assert.deepEqual(
        h.changes.map((x) => [x.down, !!x.right]),
        [
          [true, false],
          [false, false],
        ],
        "one drag over two strokes",
      );
      h.changes.length = 0;
      await held("ChannelDown", () => p.slide(100, 0));
      assert.deepEqual(
        h.changes.map((x) => [x.down, !!x.right]),
        [
          [true, true],
          [false, false],
        ],
      );
      await app.take();
      await held("ChannelUp", () => p.rest(900, { amp: 2 }));
      c = await app.take();
      assert.deepEqual(c, ["MOUSE_BTN_1"], "a resting finger moves nothing and adds no right-click");
      h.changes.length = 0;
      await ch(p, "ChannelUp", true);
      await p.slide(100, 0);
      await sleep(1400);
      assert.equal(h.down, false, "let go by itself when the release gets lost");
      await app.take();
      const pick = async (row, what) => {
        await p.locator(".set", { hasText: row }).getByText(what, { exact: true }).last().click();
        await sleep(120);
      };
      await p.locator("#gear").click();
      await pick("Click buttons", "Swapped");
      await ch(p, "ChannelUp", true);
      await ch(p, "ChannelUp", false);
      assert.deepEqual(await app.take(), ["MOUSE_BTN_2"]);
      await pick("Click buttons", "Scroll");
      await p.getByText("Done", { exact: true }).click();
      await held("ChannelUp", () => p.slide(0, 100));
      c = await app.take();
      assert.ok(c.length && c.every((x) => /WHEEL/.test(x)), String(c));
    },
    { drag: true },
  ));
test("CH buttons without the helper: a click, and the pointer still moves", () =>
  withPage(async (p, app) => {
    await ch(p, "ChannelUp", true);
    await p.slide(60, 0);
    await ch(p, "ChannelUp", false);
    const c = await app.take();
    assert.ok(total(c, "X") > 20);
    assert.equal(c.at(-1), "MOUSE_BTN_1");
  }));
test("the settings change how the page works, and nothing reaches the PC meanwhile", () =>
  withPage(async (p, app) => {
    const pick = async (row, what) => {
      await p.locator(".set", { hasText: row }).getByText(what, { exact: true }).last().click();
      await sleep(120);
    };
    const shot = async (n) => {
      if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + "/" + n + ".png" });
    };
    await p.setViewportSize({ width: 480, height: 800 });
    await shot("main");
    await p.locator("#gear").click();
    await sleep(100);
    await shot("settings");
    assert.ok(
      await p.evaluate(() => {
        const s = document.getElementById("settings");
        return s.scrollHeight <= s.clientHeight;
      }),
      "fits the Remote 3 without scrolling",
    );
    await pick("Scroll strip", "Left");
    await pick("Direction", "Reversed");
    await pick("Hold gestures", "Long");
    await pick("Start in mode", "Swipe");
    await pick("Touch effects", "Off");
    await p.getByText("Change\u2026").click();
    await sleep(100);
    await p.locator(".keys button").nth(2).click();
    await p.locator(".pick").getByText("Undo", { exact: true }).click();
    await sleep(120);
    await pick("Row of quick keys", "On");
    await shot("quick");
    await p.locator("#settings header").getByText("Back", { exact: true }).click();
    await p.getByText("Done", { exact: true }).click();
    assert.deepEqual(await app.take(), []);
    const box = (s) => p.locator(s).boundingBox();
    assert.ok((await box("#strip")).x < (await box("#pad")).x);
    const st = await box("#strip"),
      x = st.x + 20,
      y = st.y + 300;
    await p.mouse.move(x, y);
    await p.mouse.down();
    for (let i = 1; i <= 10; i++) {
      await p.mouse.move(x, y - i * 10);
      await sleep(20);
    }
    await p.mouse.up();
    assert.ok(
      total(
        (await app.take()).map((c) => c.replace("WHEEL", "X")),
        "X",
      ) < 0,
      "finger up now scrolls down",
    );
    await p.locator("#quick button").nth(2).click();
    assert.deepEqual(await app.take(), ["LCTRL+KEY_Z"]);
    await p.rest(650);
    assert.ok(!(await app.take()).includes("MOUSE_BTN_2"), "long hold");
    await p.slide(0, 0, { hold: 1000 });
    assert.ok((await app.take()).includes("MOUSE_BTN_2"));
    await p.reload();
    await sleep(400);
    assert.equal(await p.innerText("#top .on span"), "Swipe");
    await shot("left");
  }));
test("the hold ring still fills with the effects off", () =>
  withPage(async (p) => {
    await p.locator("#gear").click();
    await p.locator(".set", { hasText: "Touch effects" }).getByText("Off", { exact: true }).click();
    await sleep(100);
    await p.getByText("Done", { exact: true }).click();
    const b = await p.locator("#pad").boundingBox();
    await p.mouse.move(b.x + 200, b.y + 300);
    await p.mouse.down();
    await sleep(400);
    const inked = await p.evaluate(() => {
      const c = document.getElementById("fx");
      return c
        .getContext("2d")
        .getImageData(0, 0, c.width, c.height)
        .data.some((x, i) => i % 4 === 3 && x > 200);
    });
    await p.mouse.up();
    assert.ok(inked);
  }));
test("hold gestures off: no right-click, drag or menu, and right-click as a quick key", () =>
  withPage(
    async (p, app, h) => {
      const pick = async (row, what) => {
        await p.locator(".set", { hasText: row }).getByText(what, { exact: true }).last().click();
        await sleep(120);
      };
      await p.locator("#gear").click();
      await pick("Hold gestures", "Off");
      if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + "/off.png" });
      await p.getByText("Change\u2026").click();
      await p.locator(".pick").getByText("Right-click", { exact: true }).click();
      await sleep(120);
      await pick("Row of quick keys", "On");
      await p.locator("#settings header").getByText("Back", { exact: true }).click();
      await p.getByText("Done", { exact: true }).click();
      h.rings.length = 0;
      await p.rest(1800, { amp: 2 });
      await p.rest(900, { dx: 80 });
      const c = await app.take();
      assert.ok(total(c, "X") > 40, "it still moves");
      assert.ok(!c.some((x) => /BTN/.test(x)));
      assert.deepEqual([h.changes, h.rings], [[], []], "nothing held and no ring on the PC");
      assert.equal(await p.innerText("#hint"), "Slide to move \u00b7 tap to click");
      await p.locator("#pad").click();
      await p.locator("#quick button").first().click();
      assert.deepEqual(await app.take(), ["MOUSE_BTN_1", "MOUSE_BTN_2"]);
      await p.locator("#top [data-m=swipe]").click();
      await p.rest(1200);
      assert.ok(!(await app.take()).includes("KEY_APPLICATION"));
    },
    { drag: true },
  ));
test("labels only use characters the remote's font has, and fit their buttons", () =>
  withPage(async (p) => {
    const check = async () => {
      for (const [t, wide] of await p.evaluate(() =>
        [...document.querySelectorAll("button")].map((b) => [b.textContent, b.scrollWidth > b.clientWidth + 1]),
      )) {
        assert.match(t, /^[\x20-\x7E\u00A0-\u00FF\u2013\u2022\u2026\u2212]*$/, t);
        assert.ok(!wide, "too wide: " + t);
      }
    };
    await p.setViewportSize({ width: 480, height: 800 });
    await check();
    await p.locator("#gear").click();
    await check();
    await p.locator(".set", { hasText: "Shortcuts" }).getByText("Mac", { exact: true }).click();
    await sleep(150);
    await check();
    await p.getByText("Change\u2026").click();
    await check();
  }));
// ---- the panel on a normal page of the activity
const panel = (fn, o = {}) =>
  withPage(
    async (p, app, h) => {
      await p.setViewportSize({ width: 480, height: 630 });
      await sleep(100);
      await fn(p, app, h);
    },
    { path: "/", ...o },
  );
const shot = async (p, n) => {
  if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + "/panel-" + n + ".png" });
};
test("panel: a tap does the main thing, holding or sliding opens the rest", () =>
  panel(async (p, app) => {
    await shot(p, "main");
    for (const [t, c] of [
      ["Esc", "KEY_ESC"],
      ["Copy", "LCTRL+KEY_C"],
      ["Back", "LALT+KEY_LEFT_ARROW"],
      ["Start", "LCTRL+KEY_ESC"],
    ]) {
      await p.btn(t).click();
      assert.deepEqual(await app.take(), [c], t);
    }
    await p.slideTo(p.btn("Start"), "Close app");
    assert.deepEqual(await app.take(), ["LALT+KEY_F4"]);
    assert.equal(await p.locator("#more").isVisible(), false);
    await p.openMenu("Back");
    assert.equal(await p.locator("#more").isVisible(), true);
    await shot(p, "browser");
    await p.item("Next tab").click();
    await p.item("Next tab").click();
    assert.deepEqual(await app.take(), ["LCTRL+KEY_TAB", "LCTRL+KEY_TAB"]);
    assert.equal(await p.locator("#more").isVisible(), true, "stays for another one");
    await p.item("Reload").click();
    assert.deepEqual(await app.take(), ["KEY_F5"]);
    assert.equal(await p.locator("#more").isVisible(), false);
    await p.openMenu("Start");
    await shot(p, "windows");
    await p.mouse.click(200, 200);
    assert.equal(await p.locator("#more").isVisible(), false);
    assert.deepEqual(await app.take(), [], "a touch beside it only closes it");
    await p.openMenu("Copy");
    await shot(p, "edit");
    await p.btn("Copy").click();
    assert.equal(await p.locator("#more").isVisible(), false);
    assert.deepEqual(await app.take(), []);
    await p.openMenu("Copy");
    await p.btn("Esc").click();
    assert.deepEqual(await app.take(), ["KEY_ESC"], "another button works at once");
    const [x, y] = await p.mid(p.btn("Copy"));
    await p.mouse.move(x, y);
    await p.mouse.down();
    await p.mouse.move(x, y - 40, { steps: 3 });
    await p.mouse.move(200, 90, { steps: 4 });
    await p.mouse.up();
    assert.equal(await p.locator("#more").isVisible(), false);
    assert.deepEqual(await app.take(), [], "let go beside it: nothing");
    assert.match((await get("/log")).body, /menu WINDOWS: Close app, slid to/);
  }));
test("panel: every entry sends something, in Windows and on a Mac", () =>
  panel(async (p, app) => {
    for (const sys of ["windows", "mac"]) {
      const ws = await page("x");
      ws.say({ t: "set", k: "system", v: sys });
      await sleep(150);
      ws.close();
      for (const b of ["Esc", "Copy", "Back", sys === "mac" ? "Search" : "Start"]) {
        await p.openMenu(b);
        const names = await p.locator("#more button").allInnerTexts();
        await p.mouse.click(200, 90);
        await app.take(50);
        for (const n of names) {
          await p.openMenu(b);
          await p.item(n).click();
          const c = await app.take(80);
          assert.equal(c.length, 1, sys + " " + n + ": " + c);
          assert.doesNotMatch(String(c[0]), /undefined/);
          if (await p.locator("#more").isVisible()) await p.mouse.click(200, 90);
          await app.take(30);
        }
      }
    }
  }));
test("panel: apps, sleep after a second tap, and wake", () =>
  panel(async (p, app) => {
    const h = helper(app, {
      pc: { apps: ["Spotify", "Steam", "Visual Studio Code", "File Explorer"], macs: ["0a1b2c3d4e5f"], sleep: true },
    });
    await sleep(400);
    await p.openMenu("Start");
    await shot(p, "windows-pc");
    await p.item("Apps").click();
    await shot(p, "apps");
    await p.item("Steam").click();
    await sleep(200);
    assert.deepEqual(h.jobs, ["app Steam"]);
    await p.slideTo(p.btn("Start"), "Apps");
    await sleep(100);
    await p.item("Spotify").click();
    await sleep(200);
    assert.deepEqual(h.jobs.splice(0), ["app Steam", "app Spotify"], "also after sliding to Apps");
    h.how = () => "asleep";
    await p.openMenu("Start");
    await p.item("Sleep").click();
    await sleep(200);
    assert.deepEqual(h.jobs, [], "asks first");
    await p.item("Sleep now?").click();
    await sleep(200);
    assert.deepEqual(h.jobs, ["sleep"]);
    await p.openMenu("Start");
    assert.equal(await p.item("Sleep").count(), 0);
    assert.equal(await p.item("Apps").count(), 0);
    await p.item("Wake").click();
    await sleep(200);
    assert.match((await get("/log")).body, /wake: sent for 1 network card/);
    assert.deepEqual(await app.take(), [], "none of it types or clicks anything");
    h.stopped = true;
  }));
test("panel: modes, and the speed behind Pointer", () =>
  panel(async (p, app) => {
    const m = (n) => p.locator("#top button[data-m=" + n + "]"),
      pad = () => p.evaluate(() => document.getElementById("pad").dataset.mode);
    await m("swipe").click();
    assert.equal(await pad(), "swipe");
    await p.slide(100, 0);
    assert.deepEqual(await app.take(), ["KEY_RIGHT_ARROW"].concat([]).slice(0, 1));
    await m("circle").click();
    assert.equal(await pad(), "circle");
    await m("pointer").click();
    assert.equal(await pad(), "pointer");
    await p.mouse.move(...(await p.mid(m("pointer"))));
    await p.mouse.down();
    await sleep(420);
    await p.mouse.up();
    await sleep(50);
    await shot(p, "speed");
    await p.item("5").click();
    await sleep(150);
    assert.equal(await p.innerText("#speedNow"), "Speed 5");
  }));
test("panel: labels fit in every theme and in a smaller panel", () =>
  panel(async (p) => {
    for (const theme of ["fire", "miami", "terminal", "classic"])
      for (const size of [
        { width: 480, height: 630 },
        { width: 440, height: 520 },
      ]) {
        const ws = await page("x");
        ws.say({ t: "set", k: "theme", v: theme });
        await sleep(150);
        ws.close();
        await p.setViewportSize(size);
        await sleep(80);
        if (size.height === 630) await shot(p, "theme-" + theme);
        for (const b of [null, "Esc", "Copy", "Back", "Start", "Type"]) {
          if (b) await p.openMenu(b);
          for (const [t, bad] of await p.evaluate(() =>
            [...document.querySelectorAll("#top button, #buttons button, #more button")].map((e) => [
              e.textContent,
              e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1,
            ]),
          )) {
            assert.ok(!bad, theme + " " + size.width + ": " + t);
            assert.match(t, /^[\x20-\x7E\u2212]*$/);
          }
          if (b) {
            const m = await p.locator("#more").boundingBox();
            assert.ok(m.y >= 0, b + " fits above");
            await p.mouse.click(200, 70);
          }
        }
      }
  }));
test("panel: the sideways keyboard is part of it, types, pops up and slides away as in full screen", () =>
  panel(async (p, app) => {
    await sideways(p, app);
    const open = () => p.locator("#side").isVisible();
    await p.btn("Type").click();
    assert.equal(await open(), true);
    await shot(p, "keyboard");
    assert.deepEqual(
      await p.evaluate(() =>
        [...document.querySelectorAll("#side div")]
          .filter((d) => d.style.display !== "none" && !d.classList.contains("txt") && d.scrollWidth > d.clientWidth + 1)
          .map((d) => d.textContent),
      ),
      [],
    );
    await p.write("hi there");
    await p.tap("ENTER");
    assert.equal((await app.take()).join(), "KEY_H,KEY_I,KEY_SPACE,KEY_T,KEY_H,KEY_E,KEY_R,KEY_E,KEY_RETURN");
    await p.tap("Ctrl");
    await p.tap("Ctrl");
    await p.tap("Close");
    assert.equal(await open(), false);
    assert.equal(await p.innerText("#locks"), "Ctrl locked \u2022 tap to end");
    await p.locator("#locks").click();
    await p.locator("#pad").click();
    await app.take();
    await post("/caret", { editable: true, name: "x", proc: "chrome" });
    await sleep(900);
    assert.equal(await open(), true, "came by itself");
    const [x, y] = await p.at("g");
    await p.mouse.move(x, y);
    await p.mouse.down();
    await p.mouse.move(x + 90, y, { steps: 9 });
    await p.mouse.up();
    assert.equal(await open(), false);
    const c = await app.take();
    assert.ok(c.length && c.every((k) => k.startsWith("MOUSE_X")), c.join());
    await p.openMenu("Type");
    await shot(p, "type");
    await p.item("Pop-up on").click();
    await sleep(150);
    await p.locator("#pad").click();
    await post("/caret", { editable: true, name: "y", proc: "chrome" });
    await sleep(900);
    assert.equal(await open(), false, "switched off");
  }));
test("panel: the copy menu and the drag are there too", () =>
  panel(
    async (p, app) => {
      await p.slide(80, 40, { hold: 700 });
      await sleep(100);
      assert.equal(await p.locator("#sel").isVisible(), true);
      await shot(p, "copy");
      await p.locator("#sel").getByText("Copy", { exact: true }).click();
      assert.ok((await app.take()).includes("LCTRL+KEY_C"));
    },
    { drag: true },
  ));
test("panel: DRAG from one of the remote's own buttons, dropped with a tap or a press", () =>
  panel(
    async (p, app, h) => {
      const WebSocket = require("ws"),
        ws = new WebSocket("ws://127.0.0.1:9099");
      await new Promise((r) => ws.on("open", r));
      let id = 1;
      ws.send(JSON.stringify({ kind: "req", id: id++, msg: "subscribe_events", msg_data: { entity_ids: ["pc_buttons"] } }));
      await sleep(100);
      const cmd = async (command, more = {}) => {
        ws.send(
          JSON.stringify({
            kind: "req",
            id: id++,
            msg: "entity_command",
            msg_data: { entity_type: "remote", entity_id: "pc_buttons", cmd_id: "send_cmd", params: { command, ...more } },
          }),
        );
        await sleep(300);
      };
      await cmd("LEFT_CLICK");
      assert.deepEqual(await app.take(), ["MOUSE_BTN_1"]);
      await cmd("LEFT_CLICK", { repeat: 4 });
      assert.deepEqual(await app.take(), [], "kept down: not again");
      await cmd("DRAG");
      assert.equal(h.down, true);
      await sleep(1200);
      assert.equal(h.down, true, "stays");
      await p.slide(80, 40);
      await sleep(100);
      await p.slide(80, 40);
      assert.equal(h.down, true, "several strokes");
      assert.ok(total(await app.take(), "X") > 100);
      await p.mouse.click(200, 200);
      await sleep(200);
      assert.equal(h.down, false);
      assert.deepEqual(
        (await app.take()).filter((c) => c.startsWith("MOUSE_BTN")),
        [],
        "that tap doesn't click",
      );
      await cmd("DRAG");
      assert.equal(h.down, true);
      await cmd("LEFT_CLICK");
      assert.equal(h.down, false);
      assert.deepEqual(
        (await app.take()).filter((c) => c.startsWith("MOUSE_BTN")),
        [],
      );
      ws.close();
    },
    { drag: true },
  ));
test("panel: without a link it says so", () =>
  panel(async (p, app) => {
    assert.equal(await p.locator("#status").isVisible(), false);
    app.pc.connected = false;
    await sleep(7000);
    assert.equal(await p.locator("#status").isVisible(), true);
    await shot(p, "offline");
  }));
test("full screen opened from the panel for one thing closes itself after it", () =>
  withPage(async (p, app) => {
    await p.setViewportSize({ width: 480, height: 800 });
    const again = async (what) => {
      await app.take(50);
      const ws = await page("panel");
      ws.say({ t: "open_kb", for: what });
      await sleep(100);
      assert.deepEqual(await app.take(), ["webview.open"]);
      ws.close();
      await p.reload();
      await p.evaluate(() => {
        window.closed2 = 0;
        window.close = () => {
          window.closed2++;
        };
      });
      await sleep(500);
    };
    const closed = async () => {
      await sleep(150);
      return p.evaluate(() => window.closed2);
    };
    await again("settings");
    assert.equal(await p.locator("#settings").isVisible(), true);
    await p.getByText("Done", { exact: true }).click();
    assert.equal(await closed(), 1);
    await again("type");
    await p.key("BrowserHome");
    await p.box("a");
    assert.equal(await closed(), 0);
    await p.key("BrowserHome");
    assert.equal(await closed(), 1, "the remote's keyboard");
    await again("type");
    await post("/caret", { editable: true, name: "x" });
    await p.key("BrowserHome");
    await post("/caret", { editable: false });
    await sleep(900);
    assert.equal(await closed(), 1, "the PC left the field");
    await sideways(p, app);
    await again("type");
    assert.equal(await p.locator("#side").isVisible(), true, "straight to the sideways keyboard");
    await p.tap("Close");
    assert.equal(await closed(), 1);
    await again("full");
    await p.key("BrowserHome");
    await p.tap("Close");
    assert.equal(await closed(), 0, "opened to stay");
    await p.reload();
    await sleep(400);
    await p.locator("#gear").click();
    await p.getByText("Done", { exact: true }).click();
    assert.equal(await closed(), undefined, "opened by itself");
  }));
test("themes: switched in the settings, kept, and readable in every state", () =>
  withPage(
    async (p, app, h) => {
      const shot = async (n) => {
        if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + "/t-" + n + ".png" });
      };
      const css = (q, k) => p.evaluate(([q, k]) => getComputedStyle(document.querySelector(q))[k], [q, k]),
        { get } = require("./helpers");
      await p.setViewportSize({ width: 480, height: 800 });
      const bad = [];
      p.on("pageerror", (e) => bad.push(e.message));
      p.on("response", (r) => {
        if (r.status() >= 400) bad.push(r.url());
      });
      for (const [name, id] of [
        ["Fire", "fire"],
        ["Miami", "miami"],
        ["Terminal", "terminal"],
        ["Classic", "classic"],
      ]) {
        await p.slide(120, 60);
        await p.locator("#gear").click();
        await p.locator(".set", { hasText: "Theme" }).getByText(name, { exact: true }).click();
        await sleep(150);
        assert.equal(await p.evaluate(() => document.documentElement.dataset.theme), id);
        await shot(id + "-settings");
        assert.ok(
          await p.evaluate(() => {
            const s = document.getElementById("settings");
            return s.scrollHeight <= s.clientHeight && s.scrollWidth <= s.clientWidth;
          }),
          id + ": the settings fit",
        );
        assert.deepEqual(
          await p.evaluate(() =>
            [...document.querySelectorAll("button")].filter((b) => b.scrollWidth > b.clientWidth + 1).map((b) => b.textContent),
          ),
          [],
          id,
        );
        await p.getByText("Done", { exact: true }).click();
        await p.reload();
        await sleep(400);
        assert.equal(await p.evaluate(() => document.documentElement.dataset.theme), id, "kept");
        assert.equal((await css("#pad", "backgroundImage")).includes("/themes/"), id === "fire" || id === "miami");
        const b = await p.locator("#pad").boundingBox(),
          x = b.x + 200,
          y = b.y + 250;
        await p.mouse.move(x, y);
        await p.mouse.down();
        await sleep(450);
        await shot(id + "-hold");
        await sleep(350);
        for (let i = 1; i < 10; i++) {
          await p.mouse.move(x + i * 8, y + i * 4);
          await sleep(20);
        }
        await shot(id + "-drag");
        await p.mouse.up();
        await sleep(1000);
        app.pc.connected = false;
        await sleep(200);
        await p.evaluate(() => document.body.classList.add("offline"));
        assert.equal((await css("#pad", "backgroundImage")) === "none", true, "no picture without a link");
        await shot(id + "-off");
        app.pc.connected = true;
        await p.reload();
        await sleep(400);
      }
      assert.deepEqual(bad, []);
      assert.equal((await get("/themes/fire.jpg")).status, 403, "only for the page");
    },
    { drag: true },
  ));

// ---- the sideways keyboard
const sideways = async (p, app) => {
  const ws = await page("side");
  ws.say({ t: "set", k: "kb", v: "sideways" });
  ws.say({ t: "set", k: "kbpop", v: "on" });
  await sleep(150);
  ws.close();
  p.at = (label) =>
    p.evaluate((t) => {
      const e = [...document.querySelectorAll("#side div:not(.txt)")].find(
        (d) =>
          d.style.display !== "none" &&
          (d.textContent === t ||
            (t === "BACK" && d.style.top === "61px" && d.querySelector("svg")) ||
            (t === "ENTER" && d.style.top !== "61px" && d.querySelector("svg"))),
      );
      if (!e) throw new Error("no key " + t);
      const b = e.getBoundingClientRect();
      return [b.x + b.width / 2, b.y + b.height / 2, b.width, b.height];
    }, label);
  p.tap = async (label, dx = 0, dy = 0) => {
    const [x, y] = await p.at(label);
    await p.mouse.move(x + dx, y + dy);
    await p.mouse.down();
    await p.mouse.up();
  };
  p.write = async (t) => {
    for (const c of t) await p.tap(c === " " ? "space" : c);
  };
  p.line = () => p.locator("#side .txt").textContent();
  await app.take(50);
};
test("sideways keyboard: typing, Shift, symbols, Backspace, Enter, open and close", () =>
  withPage(async (p, app) => {
    await sideways(p, app);
    const open = () => p.locator("#side").isVisible();
    assert.equal(await open(), false);
    await p.key("BrowserHome");
    assert.equal(await open(), true);
    await p.tap("Shift");
    await p.tap("H");
    await p.write("i ");
    await p.tap("&123");
    await p.tap("?");
    await p.tap("abc");
    await p.tap("BACK");
    assert.deepEqual(await app.take(), ["LSHIFT+KEY_H", "KEY_I", "KEY_SPACE", "LSHIFT+KEY_SLASH", "KEY_BACKSPACE"]);
    assert.equal(await p.line(), "Hi |");
    await p.tap("Shift");
    await p.tap("Shift");
    await p.tap("A");
    await p.tap("B");
    await p.tap("Shift");
    await p.tap("ENTER");
    assert.deepEqual(await app.take(), ["LSHIFT+KEY_A", "LSHIFT+KEY_B", "KEY_RETURN"]);
    assert.doesNotMatch(await p.line(), /Hi/);
    await p.tap("BACK");
    assert.deepEqual(await app.take(), ["KEY_BACKSPACE"]); // nothing in the line: still a Backspace
    await p.tap("Close");
    assert.equal(await open(), false);
    await p.key("BrowserHome");
    await p.key("BrowserHome");
    assert.equal(await open(), false);
    assert.match((await get("/log")).body, /sideways keyboard: \d+ keys/);
    assert.doesNotMatch((await get("/log")).body, /Hi/); // counts only, never the text
  }));
test("sideways keyboard: shortcuts and the Fn keys", () =>
  withPage(async (p, app) => {
    await sideways(p, app);
    await p.key("BrowserHome");
    await p.tap("Ctrl");
    await p.tap("t");
    await p.tap("Alt");
    await p.tap("Fn");
    await p.tap("F4");
    await p.tap("F5");
    await p.tap("Win");
    await p.tap("Left");
    await p.tap("Home");
    await p.tap("Shift");
    await p.tap("End");
    await p.tap("Fn");
    await p.tap("Ctrl");
    await p.tap("BACK");
    await p.tap("Ctrl");
    await p.tap("Ctrl");
    await p.tap("Ctrl");
    await p.tap("a");
    assert.deepEqual(await app.take(), [
      "LCTRL+KEY_T",
      "LALT+KEY_F4",
      "KEY_F5",
      "LGUI+KEY_LEFT_ARROW",
      "KEY_HOME",
      "LSHIFT+KEY_END",
      "LCTRL+KEY_BACKSPACE",
      "KEY_A",
    ]);
  }));
test("sideways keyboard: suggestions, also from where the finger landed", () =>
  withPage(async (p, app) => {
    await sideways(p, app);
    await p.key("BrowserHome");
    await p.write("teh ");
    await sleep(200);
    await p.tap("the");
    await p.write("x");
    assert.equal(await p.line(), "the x|");
    await app.take();
  }));
test("sideways keyboard: holding Backspace, gaps, a second finger, turning round", () =>
  withPage(async (p, app) => {
    await sideways(p, app);
    await p.key("BrowserHome");
    await p.write("abcdefgh");
    await app.take();
    let [x, y] = await p.at("BACK");
    await p.mouse.move(x, y);
    await p.mouse.down();
    await sleep(800);
    await p.mouse.up();
    const n = (await app.take()).length;
    assert.ok(n >= 3 && n <= 7, n + " backspaces");
    const [, , , len] = await p.at("d");
    await p.tap("d", 0, len / 2 + 1);
    assert.equal((await app.take()).length, 1); // between two keys
    [x, y] = await p.at("s");
    const [x2, y2] = await p.at("l");
    await p.mouse.move(x, y);
    await p.mouse.down();
    await p.mouse.move(x2, y2);
    await p.mouse.up();
    assert.deepEqual(await app.take(), ["KEY_S", "KEY_L"]); // the finger "jumped"
    await p.mouse.move(x, y);
    await p.mouse.down();
    for (let i = 1; i < 8; i++) await p.mouse.move(x, y + i * 5);
    await p.mouse.up();
    assert.deepEqual(await app.take(), ["KEY_S"]); // a finger that rolls
    await p.key("ArrowUp");
    assert.deepEqual(await app.take(), ["KEY_LEFT_ARROW"]);
    const a = await p.at("q");
    await p.tap("Turn");
    await sleep(150);
    const b = await p.at("q");
    assert.ok(a[1] < 200 && b[1] > 600, "q moved to the other end");
    await p.tap("q");
    await p.key("ArrowUp");
    assert.deepEqual(await app.take(), ["KEY_Q", "KEY_RIGHT_ARROW"]);
  }));
test("sideways keyboard: a password field on the PC hides the line", () =>
  withPage(async (p, app) => {
    await sideways(p, app);
    await post("/caret", { editable: true, password: true, proc: "chrome", name: "Password", type: "Edit" });
    await sleep(150);
    await p.key("BrowserHome");
    await p.write("abc");
    assert.equal(await p.line(), "\u2022\u2022\u2022|");
  }));
test("sideways keyboard: every key types in every layout, and fits", () =>
  withPage(async (p, app) => {
    await sideways(p, app);
    const ws = await page("side"),
      { LAYOUTS, textToCommands } = require("../src/keymap");
    await p.key("BrowserHome");
    for (const l of Object.keys(LAYOUTS)) {
      ws.say({ t: "layout", v: l });
      await sleep(120);
      for (const layer of ["abc", "Shift", "&123"]) {
        if (layer !== "abc") await p.tap(layer); // an accented capital the layout lacks stays small
        const k = await p.evaluate(() =>
          [...document.querySelectorAll("#side div:not(.txt):not(.s):not(.sug)")].map((d) => ({
            c: d.textContent,
            over: d.scrollWidth > d.clientWidth,
            w: d.offsetWidth,
          })),
        );
        assert.ok(k.length > 30, l + " " + k.length);
        for (const { c: x, over, w } of k) {
          assert.equal(textToCommands(x, l).skipped, 0, l + " can't type " + x);
          assert.ok(!over && w > 45, l + " " + x + " " + w);
          assert.match(x, /^[\x20-\x7E\u00A0-\u00FF\u20AC]$/);
        }
        if (layer !== "abc") await p.tap(layer === "Shift" ? "Shift" : "abc");
        await sleep(10);
      }
    }
    ws.close();
  }));
test("over Wi-Fi: Ctrl and Shift together, and it says so", () =>
  withPage(async (p, app) => {
    await sideways(p, app);
    const ws = await page("x");
    ws.say({ t: "set", k: "link", v: "wifi" });
    const pc = await wifiPc();
    await sleep(100);
    assert.equal(await p.locator("#stxt").textContent(), "PC ready \u2022 Wi-Fi");
    await p.key("BrowserHome");
    await p.tap("Ctrl");
    await p.tap("Alt");
    await p.tap("Shift");
    await p.tap("T");
    await p.tap("Ctrl");
    await p.tap("Ctrl");
    await p.tap("Ctrl");
    await p.tap("t");
    await p.tap("Shift");
    await p.tap("Tab");
    assert.deepEqual(await pc.take(), ["k 1d 38 2a 14", "u 74", "k 2a f"]);
    pc.sock.destroy();
    await sleep(200);
    assert.equal(await p.locator("#stxt").textContent(), "PC ready");
    await p.tap("Ctrl");
    await p.tap("Alt");
    await p.tap("t");
    assert.deepEqual(await app.take(), ["LCTRL+LALT+KEY_T"], "over Bluetooth as well");
    ws.close();
  }));
test("sideways keyboard: opens by itself after a click into a text field, unless switched off", () =>
  withPage(async (p, app) => {
    await sideways(p, app);
    const ws = await page("x"),
      open = () => p.locator("#side").isVisible();
    let n = 0;
    ws.say({ t: "set", k: "kbpop", v: "off" });
    await sleep(100);
    const field = (editable = true) => post("/caret", { editable, proc: "chrome", name: "Field " + n++, type: "Edit" });
    const b = await p.locator("#pad").boundingBox(),
      tap = async () => {
        await p.mouse.move(b.x + 150, b.y + 150);
        await p.mouse.down();
        await p.mouse.up();
      };
    await tap();
    await field();
    await sleep(900);
    assert.equal(await open(), false, "switched off");
    await field(false);
    await sleep(900);
    ws.say({ t: "set", k: "kbpop", v: "on" });
    await sleep(2000);
    await field();
    await sleep(900);
    assert.equal(await open(), false, "nobody clicked here");
    await field(false);
    await sleep(900);
    await tap();
    await field();
    await sleep(150);
    assert.equal(await open(), false);
    await tap();
    await sleep(250);
    assert.equal(await open(), false, "waits for the double-click");
    await sleep(600);
    assert.equal(await open(), true);
    await field();
    await sleep(900);
    assert.equal(await open(), true, "Tab to the next field");
    await field(false);
    await sleep(1000);
    assert.equal(await open(), false, "closes with the field");
    await tap();
    await field();
    await sleep(900);
    assert.equal(await open(), true);
    await p.key("BrowserHome");
    await sleep(900);
    assert.equal(await open(), false, "stays closed");
    const same = { editable: true, proc: "chrome", name: "Same", type: "Edit" };
    await tap();
    await post("/caret", same);
    await sleep(900);
    await p.key("BrowserHome");
    await sleep(2600);
    await post("/caret", same);
    await sleep(900);
    assert.equal(await open(), false);
    await tap();
    await post("/caret", same);
    await sleep(900);
    assert.equal(await open(), true, "a click into the same field");
    await p.key("BrowserHome");
    await sleep(100);
    await p.key("BrowserHome");
    await field(false);
    await sleep(1000);
    assert.equal(await open(), true, "opened by hand: stays");
    await p.key("BrowserHome");
    ws.close();
    assert.match((await get("/log")).body, /open via a click into a text field/);
  }));
test("the settings fit with the sideways keyboard and learned words too", () =>
  withPage(async (p) => {
    await p.setViewportSize({ width: 480, height: 800 });
    const ws = await page("x");
    for (const [k, v] of [
      ["kb", "sideways"],
      ["link", "wifi"],
    ])
      ws.say({ t: "set", k, v });
    ws.say({ t: "undone", w: "zzyx" });
    await sleep(200);
    ws.close();
    await p.evaluate(() =>
      document.getElementById("gear").dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true })),
    );
    await sleep(300);
    if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + "/full.png" });
    const m = () =>
      p.evaluate(() => {
        const s = document.getElementById("settings");
        return [s.textContent.includes("learned word"), s.scrollHeight, s.clientHeight];
      });
    let r = await m();
    assert.ok(r[1] <= r[2], r.join(" "));
    await p.locator(".set", { hasText: "Keyboard" }).locator("button").click();
    await sleep(100);
    if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + "/kbpage.png" });
    r = await m();
    assert.ok(r[0] && r[1] <= r[2], r.join(" "));
    await p.locator("#settings header").getByText("Back", { exact: true }).click();
    assert.equal(await p.locator("#settings header b").textContent(), "Settings");
  }));
test("sideways keyboard: says when the PC is gone", () =>
  withPage(async (p, app) => {
    await sideways(p, app);
    await p.key("BrowserHome");
    await p.write("ab");
    app.pc.connected = false;
    await sleep(7000);
    assert.equal(await p.line(), "PC not connected over Bluetooth");
    if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + "/side-off.png" });
    app.pc.connected = true;
    await sleep(2500);
    assert.equal(await p.line(), "ab|");
  }));
const flick = async (p, dy, n = 8) => {
  const b = await p.locator("#strip").boundingBox(),
    x = b.x + b.width / 2,
    y = b.y + b.height / 2;
  await p.mouse.move(x, y);
  await p.mouse.down();
  for (let i = 1; i <= n; i++) {
    await p.mouse.move(x, y + i * dy);
    await sleep(14);
  }
  await p.mouse.up();
};
const scrolled = (l) => l.reduce((n, x) => n + (/^f /.test(x) ? +x.slice(2) : 0), 0);
test("scrolling: fine over Wi-Fi, and gliding stops with a touch or a key", () =>
  withPage(async (p, app) => {
    const ws = await page("x");
    ws.say({ t: "set", k: "link", v: "wifi" });
    const pc = await wifiPc();
    await sleep(100);
    await pc.take();
    await flick(p, -11);
    let l = await pc.take(500);
    assert.ok(l.length > 4 && l.every((x) => /^f \d+$/.test(x)), l.join());
    assert.ok(Math.abs(scrolled(l) - (88 * 120) / 22) < 30, "as far as in notches: " + scrolled(l));
    const without = scrolled(l);
    ws.say({ t: "set", k: "glide", v: "on" });
    await sleep(100);
    await flick(p, -11);
    l = await pc.take(2500);
    assert.ok(scrolled(l) > without * 1.5, "runs on: " + scrolled(l));
    const end = l.slice(-5).map((x) => +x.slice(2));
    assert.ok(
      end.every((v) => v < 12),
      "slows down smoothly: " + end,
    );
    assert.deepEqual(await pc.take(300), []);
    await flick(p, -11);
    await sleep(120);
    await pc.take(0);
    const b = await p.locator("#pad").boundingBox();
    await p.mouse.move(b.x + 100, b.y + 100);
    await p.mouse.down();
    await p.mouse.up();
    await pc.take(60);
    assert.deepEqual(await pc.take(500), [], "a touch ends it and isn't a click");
    await flick(p, -11);
    await sleep(120);
    await p.key("Enter");
    l = await pc.take(60);
    assert.ok(l.includes("k 1c"));
    assert.deepEqual(
      (await pc.take(500)).filter((x) => /^f/.test(x)),
      [],
      "a key ends it",
    );
    const s = await p.locator("#strip").boundingBox();
    await p.mouse.move(s.x + 10, s.y + 200);
    await p.mouse.down();
    for (let i = 1; i < 9; i++) {
      await p.mouse.move(s.x + 10, s.y + 200 - i * 11);
      await sleep(14);
    }
    await sleep(200);
    await p.mouse.up();
    await pc.take(150);
    assert.deepEqual(await pc.take(400), [], "rested before lifting: no glide");
    pc.sock.destroy();
    await sleep(200);
    await app.take(50);
    await flick(p, -11);
    l = await app.take(1500);
    assert.ok(l.length > 4 && l.every((x) => /^MOUSE_WHEEL_\d+$/.test(x)), "whole notches over Bluetooth: " + l);
    ws.close();
  }));
test("two taps lock Ctrl and Shift, also for clicks after the keyboard has closed", () =>
  withPage(async (p, app) => {
    await sideways(p, app);
    const ws = await page("x");
    ws.say({ t: "set", k: "link", v: "wifi" });
    const pc = await wifiPc();
    await sleep(100);
    const b = await p.locator("#pad").boundingBox(),
      tap = async () => {
        await p.mouse.move(b.x + 100, b.y + 200);
        await p.mouse.down();
        await p.mouse.up();
      },
      label = () => p.locator("#locks");
    await p.key("BrowserHome");
    await p.tap("Ctrl");
    await p.tap("Ctrl");
    await p.tap("a");
    await p.tap("c");
    assert.deepEqual(await pc.take(), ["k 1d 1e", "k 1d 2e"]);
    await p.key("BrowserHome");
    assert.equal(await label().textContent(), "Ctrl locked • tap to end");
    if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + "/locks.png" });
    await tap();
    await sleep(400);
    await tap();
    await p.key("ArrowDown");
    assert.deepEqual(await pc.take(), ["c 1 1d", "c 1 1d", "k 1d e050"]);
    await p.key("BrowserHome");
    await p.tap("Shift");
    await p.tap("Shift");
    await p.key("BrowserHome");
    assert.match(await label().textContent(), /^Ctrl \+ Shift locked/);
    await tap();
    assert.deepEqual(await pc.take(), ["c 1 1d 2a"]);
    await label().dispatchEvent("pointerdown");
    assert.equal(await label().isVisible(), false);
    await tap();
    assert.deepEqual(await pc.take(), ["c 1"]);
    await p.key("BrowserHome");
    await p.tap("a");
    assert.deepEqual(await pc.take(), ["u 61"], "neither Ctrl nor capitals");
    await p.tap("Alt");
    await sleep(600);
    await p.tap("Alt");
    await p.tap("b");
    assert.deepEqual(await pc.take(), ["u 62"], "two slow taps: on and off");
    await p.tap("Ctrl");
    await p.tap("Ctrl");
    await sleep(500);
    await p.tap("Ctrl");
    await p.tap("c");
    assert.deepEqual(await pc.take(), ["u 63"], "a third tap lets go");
    await p.tap("Ctrl");
    await p.tap("Ctrl");
    await p.key("BrowserHome");
    pc.sock.destroy();
    await sleep(200);
    await app.take(50);
    await tap();
    assert.deepEqual(await app.take(), []);
    assert.match(await p.locator("#cue").textContent(), /needs the PC helper and Wi-Fi/);
    await p.key("ArrowDown");
    assert.deepEqual(await app.take(), ["LCTRL+KEY_DOWN_ARROW"]);
    ws.close();
  }));
test("the copy menu after a drag: what it sends, when it goes, Search only with a browser in front", () =>
  withPage(
    async (p, app, h) => {
      const front = (proc, editable = false, name = "Page") => post("/caret", { editable, proc, name, type: "Document" }),
        open = () => p.locator("#sel").isVisible();
      const names = () => p.locator("#sel button").allTextContents(),
        b = await p.locator("#pad").boundingBox(),
        ws = await page("x");
      const drag = async (dy = 120) => {
        await p.mouse.move(b.x + 100, b.y + 150);
        await p.mouse.down();
        await sleep(1000);
        for (let i = 1; i <= 8; i++) {
          await p.mouse.move(b.x + 100, b.y + 150 + (i * dy) / 8);
          await sleep(16);
        }
        await p.mouse.up();
        await sleep(60);
      };
      const hit = async (t) => {
        const r = await p.locator("#sel button", { hasText: t }).boundingBox();
        await p.mouse.move(r.x + 20, r.y + 20);
        await p.mouse.down();
        await p.mouse.up();
      };
      const keys = async (ms) => (await app.take(ms)).filter((x) => !x.startsWith("MOUSE_"));
      await front("WINWORD");
      await drag();
      assert.deepEqual(await names(), ["Copy", "Cut", "Paste", "History"]);
      if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + "/menu.png" });
      await hit("Copy");
      assert.equal(await open(), false);
      assert.deepEqual(await keys(400), ["LCTRL+KEY_C"]);
      assert.match((await get("/log")).body.split("\n").slice(0, 6).join(), /drag: released/, "the mouse button is let go");
      await drag();
      await hit("History");
      assert.deepEqual(await keys(400), ["LGUI+KEY_V"]);
      await drag();
      await p.mouse.move(b.x + 60, b.y + 60);
      await p.mouse.down();
      await p.mouse.up();
      assert.equal(await open(), false, "a touch elsewhere");
      await sleep(1000);
      await keys();
      await drag(8);
      assert.equal(await open(), false, "hardly moved");
      await sleep(1000);
      await front("chrome");
      await drag();
      assert.deepEqual(await names(), ["Copy", "Cut", "Paste", "Search", "History"]);
      await keys(50);
      await hit("Search");
      await sleep(400);
      assert.deepEqual(await keys(0), ["LCTRL+KEY_C", "LCTRL+KEY_T"], "waits for the new tab");
      await front("chrome", true, "Address");
      assert.deepEqual(await keys(500), ["LCTRL+KEY_V", "KEY_RETURN"]);
      await front("chrome");
      await drag();
      await hit("Search");
      await sleep(2700);
      assert.deepEqual(await keys(0), ["LCTRL+KEY_C", "LCTRL+KEY_T"], "no address bar: nothing pasted");
      assert.match(await p.locator("#cue").textContent(), /stopped/);
      await front("WINWORD");
      ws.say({ t: "search" });
      assert.deepEqual(await keys(400), [], "nor when asked in Word");
      ws.say({ t: "set", k: "menu", v: "off" });
      await sleep(100);
      await drag();
      assert.equal(await open(), false);
      await sleep(900);
      ws.close();
      const log = (await get("/log")).body;
      for (const x of [
        /copy menu in WINWORD after a drag of \d+: Copy after/,
        /touched elsewhere/,
        /search: done in/,
        /search: stopped, the new tab/,
        /search: stopped, no browser/,
        /using 1\.\d+\.\d+: .*menu=on/,
      ])
        assert.match(log, x);
    },
    { drag: true, path: "/type" },
  ));
test("a keyboard that came by itself: a slide sends it off and moves the pointer, a tap types", () =>
  withPage(async (p, app) => {
    await sideways(p, app);
    const open = () => p.locator("#side").isVisible(),
      b = await p.locator("#pad").boundingBox();
    let n = 0;
    const come = async () => {
      await post("/caret", { editable: false, proc: "chrome", name: "Page", type: "Document" });
      await p.mouse.move(b.x + 150, b.y + 150);
      await p.mouse.down();
      await p.mouse.up();
      await post("/caret", { editable: true, proc: "chrome", name: "Field " + n++, type: "Edit" });
      await sleep(900);
      assert.equal(await open(), true);
      await app.take(20);
    };
    const slide = async (steps, dx = 9, dy = 6) => {
      await p.mouse.move(200, 400);
      await p.mouse.down();
      for (let i = 1; i <= steps; i++) {
        await p.mouse.move(200 + i * dx, 400 + i * dy);
        await sleep(12);
      }
    };
    await come();
    await slide(12);
    assert.equal(await p.evaluate(() => document.getElementById("side").style.opacity), "0");
    await p.mouse.up();
    await sleep(50);
    assert.equal(await open(), false);
    let l = await app.take();
    assert.ok(l.length > 3 && l.every((x) => x.startsWith("MOUSE_X") || x.startsWith("MOUSE_Y")), "moves, types and clicks nothing: " + l);
    await come();
    await p.tap("a");
    assert.deepEqual(await app.take(), ["KEY_A"]);
    await slide(12);
    await p.mouse.up();
    assert.equal(await open(), true, "in use: it stays");
    await p.key("BrowserHome");
    await app.take(50);
    await come();
    await slide(2);
    await p.mouse.up();
    assert.equal((await app.take()).length, 1, "a finger that rolls still types");
    await p.key("BrowserHome");
    await app.take(50);
    await come();
    let [x, y] = await p.at("BACK");
    await p.mouse.move(x, y);
    await p.mouse.down();
    await sleep(1300);
    await p.mouse.up();
    assert.ok((await app.take()).length >= 4, "the first key can be held");
    await p.key("BrowserHome");
    await app.take(50);
    await come();
    await p.tap("Close");
    await sleep(50);
    assert.equal(await open(), false);
    assert.deepEqual(await app.take(), []);
    await come();
    await p.key("ChannelDown");
    assert.equal(await open(), false);
    await post("/caret", { editable: true, proc: "chrome", name: "Field " + (n - 1), type: "Edit" });
    await sleep(900);
    assert.equal(await open(), false, "its own click doesn't bring it back");
    await app.take(50);
    await p.key("BrowserHome");
    await slide(12);
    await p.mouse.up();
    assert.equal(await open(), true, "opened by hand: stays");
    await p.key("BrowserHome");
    const log = (await get("/log")).body;
    assert.match(log, /closed: slid away/);
    assert.match(log, /closed: a CH button/);
  }));
test("small targets: a tap clicks where the pointer was, though the finger rolls", () =>
  withPage(async (p, app) => {
    for (const [ms, roll] of [
      [60, 5],
      [180, 10],
    ]) {
      await p.rest(ms, { roll });
      const c = await app.take();
      assert.equal(c[c.length - 1], "MOUSE_BTN_1", `${ms} ms: ${c}`);
      assert.equal(total(c, "X"), 0, `${ms} ms, ${roll} px: ${c}`);
      if (ms < 100) assert.deepEqual(c, ["MOUSE_BTN_1"], "a quick tap doesn't move it at all");
    }
  }));
test("small targets: a slow finger moves the pointer less, a fast one as before", () =>
  withPage(async (p, app) => {
    const ws = await page("x");
    ws.say({ t: "set", k: "hold", v: "off" }); // on a busy machine the slow finger gets slow enough for a hold
    ws.say({ t: "set", k: "aim", v: "normal" });
    await sleep(100);
    ws.close();
    const b = await p.locator("#pad").boundingBox(),
      go = async (px, step, every) => {
        await p.mouse.move(b.x + 60, b.y + 200);
        await p.mouse.down();
        await sleep(150);
        for (let x = step; x <= px; x += step) {
          await p.mouse.move(b.x + 60 + x, b.y + 200);
          await sleep(every);
        }
        await sleep(300); // no tap
        await p.mouse.up();
        return total(await app.take(), "X") / px;
      };
    const slow = await go(40, 1, 25),
      fast = await go(240, 16, 12);
    assert.ok(slow > 0.4 && slow < 0.75, "slow: " + slow);
    assert.ok(fast > 1.9 && fast < 2.5, "fast: " + fast);
    // how much, from behind the Pointer button
    const choose = async (what) => {
      await p.mouse.move(...(await p.mid(p.locator("#top button[data-m=pointer]"))));
      await p.mouse.down();
      await sleep(420);
      await p.mouse.up();
      if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + "/aim.png" });
      await p.item(what).click();
      await sleep(150);
    };
    await choose("Aim light");
    const light = await go(40, 1, 25);
    assert.ok(light > slow + 0.2 && light < 1.15, "light: " + light);
    await choose("Aim off");
    const off = await go(40, 1, 25);
    assert.ok(off > 1.35 && off < 1.6, "off: " + off);
    assert.ok(Math.abs((await go(240, 16, 12)) - fast) < 0.2, "fast stays");
  }));
// Draws on the pad: turns = rounds of a circle, more than 0 is clockwise. The positions are whole pixels, and wobble moves each one a bit.
const circle = async (p, ...parts) => {
  const b = await p.locator("#pad").boundingBox(),
    x = b.x + b.width / 2,
    y = b.y + b.height / 2;
  let a = 0,
    down = false;
  for (const { turns, r = 80, step = 6, wobble = 0 } of parts) {
    const n = Math.round((Math.abs(turns) * 2 * Math.PI * r) / step);
    for (let i = 0; i <= n; i++) {
      const at = a + (turns * 2 * Math.PI * i) / n,
        off = wobble * [1, -1, 0, 1, 0, -1, -1][i % 7];
      await p.mouse.move(Math.round(x + Math.cos(at) * (r + off)), Math.round(y + Math.sin(at) * (r + off)));
      if (!down) await p.mouse.down();
      down = true;
      await sleep(12);
    }
    a += turns * 2 * Math.PI;
  }
  await p.mouse.up();
};
test("Circle: as smooth as the strip over Wi-Fi, and as far as in notches", () =>
  withPage(async (p) => {
    const ws = await page("x");
    ws.say({ t: "set", k: "link", v: "wifi" });
    const pc = await wifiPc();
    await p.locator("#top button[data-m=circle]").click();
    await sleep(100);
    await pc.take();
    const ROUND = 14 * 120; // a round is 14 notches
    const near = (l, want, why) => assert.ok(Math.abs(scrolled(l) - want) < 240, `${why}: ${scrolled(l)} instead of ${want}`);
    await circle(p, { turns: 2 });
    let l = await pc.take(400);
    assert.ok(l.length > 40 && l.every((x) => /^f -\d+$/.test(x)), "small steps, all one way: " + l.join());
    near(l, -2 * ROUND, "clockwise is down");
    await circle(p, { turns: -1, wobble: 1 });
    l = await pc.take(400);
    near(l, ROUND, "a wobbling finger");
    const back = l.reduce((n, x) => n + Math.min(0, +x.slice(2)), 0);
    assert.ok(back > -ROUND / 50, "doesn't shake: " + back);
    await circle(p, { turns: 0.5, r: 50, step: 1.2 });
    near(await pc.take(400), -ROUND / 2, "a slow finger counts too");
    await circle(p, { turns: 0.5 }, { turns: -0.5 });
    near(await pc.take(400), 0, "turning round doesn't jump");
    ws.close();
    pc.sock.destroy();
  }));
test("Circle: whole notches over Bluetooth", () =>
  withPage(async (p, app) => {
    await p.locator("#top button[data-m=circle]").click();
    await circle(p, { turns: 1 });
    const l = await app.take(600);
    assert.ok(l.length && l.every((c) => /^MOUSE_WHEEL_-\d+$/.test(c)), l.join());
    const n = l.reduce((s, c) => s + +c.slice(12), 0);
    assert.ok(n <= -13 && n >= -14, "a round is 14 notches: " + n);
  }));
test("fast strokes count in full, also at the highest speeds", () =>
  withPage(async (p) => {
    const ws = await page("x");
    ws.say({ t: "set", k: "link", v: "wifi" });
    ws.say({ t: "set", k: "scrollspeed", v: 5 });
    const pc = await wifiPc();
    await sleep(100);
    await pc.take();
    await flick(p, -60, 6);
    const l = await pc.take(500);
    assert.ok(Math.abs(scrolled(l) - (360 * 120) / 10) < 30, "scrolling: " + scrolled(l));
    ws.say({ t: "m", dx: 700, dy: -590 });
    const far = [0, 0];
    for (const x of await pc.take()) x.split(" ").forEach((v, i) => i && (far[i - 1] += +v));
    assert.deepEqual(far, [700, -590], "the pointer");
    ws.close();
    pc.sock.destroy();
  }));
