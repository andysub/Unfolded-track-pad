# PC Trackpad for the Unfolded Circle Remote 3

Turn the Remote 3's touchscreen into a **trackpad and keyboard for your PC** – no app or agent on the PC.

The Remote 3 can pair with a computer as a Bluetooth keyboard and mouse. This custom integration adds a
web view page to the remote that turns finger movement into Bluetooth mouse moves, clicks and scrolling,
and lets you type on the PC with the **remote's own on-screen keyboard**.

![PC Trackpad](docs/screenshot.png)

## Features

- **Trackpad** – slide to move (with pointer acceleration), tap to click, hold for right-click,
  scroll strip on the right edge.
- **Typing with the remote's keyboard** – open the full-screen view and tap the text box; whatever you type,
  delete or correct is replayed on the PC live (corrections and suggestions included).
- **Trackpad and keyboard together** – in full screen the trackpad stays usable while the keyboard is open,
  so you can click into the next field and keep typing.
- **Quick keys** – Esc, Tab, Win, Alt+Tab, Copy, Paste, Enter, Backspace.
- **Keyboard layouts** – UK, US and Swiss German (QWERTZ). The Bluetooth link sends key *positions*,
  so the integration maps characters for the layout Windows uses.
- **Physical buttons** – the d-pad and OK send arrow keys and Enter to the PC; volume buttons stay with
  your AV receiver.
- Works with any OS that accepts a Bluetooth keyboard/mouse (developed on Windows 11).

## Requirements

- Unfolded Circle **Remote 3** with firmware that supports **web views** (tested on 2.14 beta) and
  custom integrations.
- The remote paired with your PC as a **Bluetooth peripheral** (Remote settings → Bluetooth → add a device
  profile, then pair it from the PC). Note the entity id of the profile, normally `uc_bt.main.profile1`.
- The web configurator **PIN** (used once during setup, see below).

## Installation

1. Download `uc-intg-pc-trackpad-x.y.z.tar.gz` from the
   [Releases](https://github.com/andysub/Unfolded-track-pad/releases) page.
2. In the web configurator: **Integrations → Add new / Install custom** and upload the file.
3. Start the integration's setup on the remote and enter:
   - the **web configurator PIN** – the integration uses it once to create its own API key named
     "PC Trackpad" and does **not** store the PIN. If the remote asks you to approve the key, accept it.
   - the Bluetooth profile entity (default `uc_bt.main.profile1`).
4. Add the two entities it offers: **PC Trackpad** (web view) and **PC Keyboard** (full-screen typing view).
5. Put a **web view** widget of *PC Trackpad* on a page of your PC activity, and a button that runs
   `webview.open` on *PC Keyboard*. Tip: make the trackpad page the activity's first page.

### Updating

Firmware with in-place updates keeps your setup and API key:

```
curl -u web-configurator:<PIN> -F "file=@uc-intg-pc-trackpad-x.y.z.tar.gz" \
     "http://<remote-ip>/api/intg/install?update=true"
```

## How it works

```
finger on the web view ──WebSocket──▶ integration (on the remote) ──Core REST API──▶ Bluetooth HID entity ──▶ PC
```

- The page runs inside the remote's web view and talks to the integration over a WebSocket on port
  10778. Every request must carry a random cookie created at install, so other devices on the network
  can't use it.
- Pointer movement is accumulated and sent one request at a time, so a slow request never builds a
  backlog – whatever moved in the meantime goes out in the next one. Moves are clamped to the HID range
  (±127 per report).
- Mouse moves are `MOUSE_X_n` / `MOUSE_Y_n`, clicks `MOUSE_BTN_1/2/3`, scrolling `MOUSE_WHEEL_n`, keys
  `KEY_…` with `LSHIFT+` / `RALT+` modifiers, all through `remote.send_cmd` on the Bluetooth entity.
- The remote only shows its own keyboard in the **full-screen** web view, which is why typing opens there.

## Limitations

- The screen is single-touch: no two-finger scroll or pinch – use the scroll strip.
- No click-and-drag (the Bluetooth API sends clicks, not button down/up).
- Characters that the selected keyboard layout can't produce are skipped (the page tells you how many).
- The remote won't pop its keyboard up by itself; one tap on the text box opens it.

## Development

```
npm install
UC_CONFIG_HOME=./config node src/driver.js     # integration API on the default port
bash build.sh                                   # builds the .tar.gz for the remote
```

The page is plain HTML/JS in `src/public/index.html`; `src/keymap.js` holds the character → key tables.

## Credits

Built on the [Unfolded Circle integration API](https://github.com/unfoldedcircle/integration-node-library)
and the Remote's Bluetooth peripheral support. Licensed under the MIT licence.
