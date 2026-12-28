"use strict";
// Draws icons/<theme>/*.png: icons in the colours of the themes, for the remote's own buttons under the trackpad.
//   CHROME=/path/to/chrome node art/page-icons.js        (needs npm ci)
// 90 x 90 with the drawing in the upper part, so that it clears the page dots in a row of 60 px. The remote cuts off empty edges:
// two nearly invisible corner pixels keep the size.
const path = require("path"),
  fs = require("fs"),
  { chromium } = require("playwright-core");
const ICONS = {
  keyboard:
    '<rect x="2" y="5.5" width="20" height="13" rx="2"/><path d="M6 9.5h.01M10 9.5h.01M14 9.5h.01M18 9.5h.01M6 12.5h.01M10 12.5h.01M14 12.5h.01M18 12.5h.01M8 15.5h8"/>',
  switch:
    '<rect x="2.5" y="4" width="13" height="10" rx="1.5"/><path d="M8.5 17v1.5a1.5 1.5 0 0 0 1.5 1.5h10a1.5 1.5 0 0 0 1.5-1.5v-7a1.5 1.5 0 0 0-1.5-1.5h-1.5"/>',
  desktop: '<rect x="2.5" y="4" width="19" height="12.5" rx="1.5"/><path d="M12 16.5V20M8 20.5h8"/>',
  tasks:
    '<rect x="3" y="4" width="8" height="7" rx="1.2"/><rect x="13" y="4" width="8" height="7" rx="1.2"/><rect x="3" y="13" width="8" height="7" rx="1.2"/><rect x="13" y="13" width="8" height="7" rx="1.2"/>',
};
const COLOURS = { classic: "#d8dce6", fire: "#ff9d52", miami: "#ff7cc6", terminal: "#8dffb4" };
(async () => {
  const browser = await chromium.launch(
    process.env.CHROME ? { executablePath: process.env.CHROME, args: ["--no-sandbox"] } : { channel: "chrome" },
  );
  const page = await browser.newPage({ viewport: { width: 90, height: 90 } });
  for (const [theme, colour] of Object.entries(COLOURS))
    for (const [name, drawing] of Object.entries(ICONS)) {
      const dir = path.join(__dirname, "..", "icons", theme);
      fs.mkdirSync(dir, { recursive: true });
      await page.setContent(`<style>body{margin:0}i{position:absolute;width:1px;height:1px;background:rgba(0,0,0,.02)}svg{position:absolute;left:15px;top:4px}</style><i style="left:0;top:0"></i><i style="right:0;bottom:0"></i>
      <svg width="60" height="60" viewBox="0 0 24 24" fill="none" stroke="${colour}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${drawing}</svg>`);
      await page.screenshot({ path: path.join(dir, `pctp-${theme}-${name}.png`), omitBackground: true });
    }
  await browser.close();
})();
