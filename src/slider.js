"use strict";
// The touch slider as a scroll wheel. The Remote 3's touch slider can be pointed at a media player's volume (or a light's brightness).
// These entities aren't real devices: whatever level the slider sets is turned into scroll-wheel
// notches. A pause starts a new swipe (so a slider that jumps to the finger's position doesn't
// cause a big scroll), and the level is put back to the middle afterwards so there's always room
// to scroll both ways.
const uc = require("@unfoldedcircle/integration-api");
const driver = require("./api");
const { LOG } = require("./log");
const { hid } = require("./hid");

const SCROLL_PLAYER = "pc_scroll",
  SCROLL_LIGHT = "pc_scroll_light";
const SLIDER_MID = 50,
  SLIDER_PER_NOTCH = 3,
  SLIDER_GAP_MS = 400,
  SLIDER_RESET_MS = 700,
  SLIDER_DIR = -1;
const slider = { last: SLIDER_MID, t: 0, acc: 0, reset: null, swipe: null, history: [] };
// Each swipe is summarised (updates, duration, gaps, values, notches) and the last three are shown
// in the PC Scroll entity's media fields, so the slider's behaviour can be read without the logs.
function closeSwipe() {
  const w = slider.swipe;
  if (!w) return;
  slider.swipe = null;
  const gaps = w.times.slice(1).map((t, i) => t - w.times[i]);
  const med = gaps.length ? gaps.slice().sort((a, b) => a - b)[Math.floor(gaps.length / 2)] : 0;
  const steps = w.values.slice(1).map((v, i) => Math.abs(v - w.values[i]));
  const sum =
    `${w.values.length} upd ${w.times[w.times.length - 1] - w.times[0]}ms gap med ${med} max ${gaps.length ? Math.max(...gaps) : 0}ms ` +
    `${w.values[0]}→${w.values[w.values.length - 1]} step max ${steps.length ? Math.max(...steps) : 0} notches ${w.notches}`;
  const raw = w.values
    .slice(0, 40)
    .map((v, i) => `${i ? w.times[i] - w.times[i - 1] : 0}:${v}`)
    .join(" ");
  slider.history.unshift(sum + " | " + raw);
  slider.history.length = Math.min(slider.history.length, 3);
  LOG("slider swipe:", sum, "|", raw);
  driver.updateEntityAttributes(SCROLL_PLAYER, {
    [uc.MediaPlayerAttributes.MediaTitle]: slider.history[0] || "",
    [uc.MediaPlayerAttributes.MediaArtist]: slider.history[1] || "",
    [uc.MediaPlayerAttributes.MediaAlbum]: slider.history[2] || "",
  });
}
function sliderLevel(level, src) {
  const v = Math.max(0, Math.min(100, Number(level)));
  if (!Number.isFinite(v)) return;
  const now = Date.now();
  if (now - slider.t > SLIDER_GAP_MS) {
    closeSwipe();
    slider.last = v;
    slider.acc = 0;
    slider.swipe = { times: [], values: [], notches: 0 };
  }
  if (!slider.swipe) slider.swipe = { times: [], values: [], notches: 0 };
  slider.swipe.times.push(now);
  slider.swipe.values.push(Math.round(v * 10) / 10);
  slider.acc += v - slider.last;
  slider.last = v;
  slider.t = now;
  const n = Math.trunc(slider.acc / SLIDER_PER_NOTCH);
  if (n) {
    slider.acc -= n * SLIDER_PER_NOTCH;
    slider.swipe.notches += SLIDER_DIR * n;
    hid.wheel(SLIDER_DIR * n);
  }
  publishSlider(v);
  clearTimeout(slider.reset);
  slider.reset = setTimeout(() => {
    closeSwipe();
    slider.last = SLIDER_MID;
    publishSlider(SLIDER_MID);
  }, SLIDER_RESET_MS);
}
function publishSlider(v) {
  driver.updateEntityAttributes(SCROLL_PLAYER, { [uc.MediaPlayerAttributes.Volume]: Math.round(v) });
  driver.updateEntityAttributes(SCROLL_LIGHT, { state: "ON", brightness: Math.round(v * 2.55) });
}
async function scrollCmd(entity, cmd, params) {
  if (cmd === "volume") sliderLevel(params?.volume, "volume");
  else if (cmd === "volume_up")
    hid.wheel(SLIDER_DIR); // same direction as sliding the level up
  else if (cmd === "volume_down") hid.wheel(-SLIDER_DIR);
  else if (cmd === "on" && params && params.brightness !== undefined) sliderLevel(Number(params.brightness) / 2.55, "brightness");
  return uc.StatusCodes.Ok;
}
function scrollEntities() {
  return [
    new uc.MediaPlayer(
      SCROLL_PLAYER,
      { en: "PC Scroll" },
      {
        features: [
          uc.MediaPlayerFeatures.Volume,
          uc.MediaPlayerFeatures.VolumeUpDown,
          uc.MediaPlayerFeatures.MediaTitle,
          uc.MediaPlayerFeatures.MediaArtist,
          uc.MediaPlayerFeatures.MediaAlbum,
        ],
        attributes: { [uc.MediaPlayerAttributes.State]: uc.MediaPlayerStates.On, [uc.MediaPlayerAttributes.Volume]: SLIDER_MID },
        cmdHandler: scrollCmd,
      },
    ),
    new uc.Light(
      SCROLL_LIGHT,
      { en: "PC Scroll (light)" },
      {
        features: [uc.LightFeatures.OnOff, uc.LightFeatures.Dim],
        attributes: { state: "ON", brightness: Math.round(SLIDER_MID * 2.55) },
        cmdHandler: scrollCmd,
      },
    ),
  ];
}

module.exports = { entities: scrollEntities };
