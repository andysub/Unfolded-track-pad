# PC Trackpad for the Unfolded Circle Remote 3

Turn the Remote 3's touchscreen into a **trackpad and keyboard for your PC** – nothing to install on the PC
(an optional helper adds one-tap typing and click-and-drag).

The Remote 3 can pair with a computer as a Bluetooth keyboard and mouse. This custom integration adds a
web view page to the remote that turns finger movement into Bluetooth mouse moves, clicks and scrolling,
and lets you type on the PC with the **remote's own on-screen keyboard**.

![PC Trackpad](docs/screenshot.png)

## Features

- **Three trackpad modes**, switched at the top right and remembered:
  - **Pointer** – slide to move (with pointer acceleration), tap to click, hold for right-click.
    With the [PC helper](#optional-one-tap-typing-and-drag-windows): hold and let go = right-click, **hold and slide = drag**. Lift your finger
    briefly to carry on dragging with another stroke; tap to drop at once.
    **Keep holding** about a second longer, until the pad turns violet, and slide to drag with the **right** button
    (needs the helper from 1.8.2 or newer).
    A ring around the finger and a label at the top of the pad show each stage: amber = held, green = dragging,
    violet = right button. The finger needn't be perfectly still, and the pointer stays put while you hold.
  - **Swipe** – swipe for arrow keys (keep sliding or rest your finger to repeat), tap = Enter,
    double tap = Esc, long press = menu key. Made for Steam Big Picture, media centres and menus.
  - **Circle** – draw circles to scroll, like an iPod click wheel; clockwise scrolls down.
- **Pointer speed** – the *Speed* button at the top right steps through five speeds and is remembered.
- **Browser shortcuts** in the full-screen view: back, forward, reload, next tab, new tab, close tab.
- **Scroll strip** on the right edge, and **hold CH+ or CH− while sliding** to scroll in any mode
  (full-screen view); a short press scrolls three notches.
- **Zoom without pinching** – hold CH+ or CH− and slide **sideways**: right zooms in, left zooms out
  (Ctrl + / Ctrl − on the PC). Each slide picks scroll or zoom by its first movement.
- **HOME opens the keyboard** (firmware 2.15 or later, full-screen view) – a short press opens the
  remote's keyboard on the type bar, a second press closes it. Press and hold HOME still goes to the
  home screen. The integration checks the firmware and only takes HOME over on 2.15+.
- **Look-alike characters** from the keyboard's autocorrect (non-breaking or thin spaces, curly quotes,
  dashes, …) are typed as their plain versions; anything still skipped is logged with its code point.
- **Touch slider scrolling** – point the Remote 3's touch slider at the *PC Scroll* entity.
- Subtle visuals: a glow under the finger, a fading trail, tap ripples, swipe arrows and the scroll ring.
- **Typing with the remote's keyboard** – open the full-screen view and tap the text box; whatever you type,
  delete or correct is replayed on the PC live (corrections and suggestions included).
- **One-tap typing** (optional PC helper) – click into a text field on the PC and a type bar slides in
  ("Tap to type into “Message #general”"); one tap opens the keyboard. Click out of the field and the
  keyboard closes again.
- **Trackpad and keyboard together** – in full screen the trackpad stays usable while the keyboard is open,
  so you can click into the next field and keep typing.
- **Quick keys** – Esc, Tab, Win, Alt+Tab, Copy, Paste, Enter, Backspace.
- **Keyboard layouts** – UK, US and Swiss German (QWERTZ). The Bluetooth link sends key *positions*,
  so the integration maps characters for the layout Windows uses.
- **Physical buttons** – the d-pad and OK send arrow keys and Enter to the PC; volume buttons stay with
  your AV receiver.
- **Connection at a glance** – the pad turns red with "Reconnecting…" while it isn't connected, and
  reconnects within a second after the remote wakes up.
- Works with any OS that accepts a Bluetooth keyboard/mouse (developed on Windows 11).

## Requirements

- Unfolded Circle **Remote 3** with firmware that supports **web views** (tested on 2.14 and 2.15 beta) and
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
4. The last setup screen shows the **PC helper token** for one-tap typing – copy it if you want the helper.
5. Add the entities it offers: **PC Trackpad** (web view), **PC Keyboard** (the full-screen trackpad with
   typing) and, if you like, **PC Scroll** for the touch slider. *PC Trackpad log* and *PC helper token*
   are optional sensors for troubleshooting and for setting up the helper later.
6. Put a **web view** widget of *PC Trackpad* on a page of your PC activity, and a button that runs
   `webview.open` on *PC Keyboard*. The full-screen view is the one to use for typing and CH-hold scrolling.

### Optional: one-tap typing and drag (Windows)

The remote only opens its keyboard when you tap a text box, so it can't pop up by itself. What it *can* do
is know when you click into a text field on the PC – then the type bar shows up and one tap is enough.

1. Copy `tools/pc-focus-helper.ps1` and `tools/install-pc-focus-helper.ps1` to the PC.
2. In `pc-focus-helper.ps1`, replace `REMOTE_IP` with your remote's address and `AGENT_TOKEN` with the
   token from the setup screen.
3. Right-click `install-pc-focus-helper.ps1` → **Run with PowerShell**. It starts the helper hidden at every
   sign-in (a per-user scheduled task, no administrator rights). `-Uninstall` removes it again.

The helper uses Windows UI Automation to check four times a second which control has the keyboard focus
and reports changes (control type, name, app) to the integration on your network. For dragging it
keeps one request open to the integration, which answers when the left or right button should go down or up. Those two
buttons are all the remote can ask for, and the helper lets go by itself if the remote goes quiet for 4 seconds;
start it with `-NoDrag` to switch dragging off. The token also opens the integration's log. Chrome, Edge, Electron apps (Discord, Slack, …) and
Windows' own text boxes are recognised; most games aren't.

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
- Mouse moves are `MOUSE_X_n+MOUSE_Y_n` (both axes in one request; separately if the firmware refuses that), clicks `MOUSE_BTN_1/2/3`, scrolling `MOUSE_WHEEL_n`, keys
  `KEY_…` with `LSHIFT+` / `RALT+` modifiers, all through `remote.send_cmd` on the Bluetooth entity.
- The remote only shows its own keyboard in the **full-screen** web view, which is why typing opens there.

## Development

`npm install && npm run build && npm test` runs the tests against a stand-in for the remote's Core API; the page
tests need Chrome. GitHub runs them for every pull request.

## Limitations

- The web view is single-touch (tested: one touch point, no motion sensors, no vibration or sound) – hence the
  scroll strip, CH-hold scrolling and Circle mode instead of two-finger gestures.
- Click-and-drag needs the PC helper: the remote's Bluetooth sends clicks, not button down/up. It can't drag
  windows that run as administrator (Windows blocks that).
- Characters that the selected keyboard layout can't produce are skipped (the page tells you how many).
- The remote won't pop its keyboard up by itself (a page can't open it without a tap or a button press):
  on firmware 2.15+ HOME opens it, otherwise one tap on the type bar does; with the helper it closes by
  itself when the PC leaves the text field.
- Physical buttons only reach the page in the full-screen view; in the small panel the activity's own
  button mapping applies.

## Troubleshooting

- **The log.** The *PC Trackpad log* sensor shows the newest 30 events (pages, keyboard focus and where it
  came from – `via tap`, `via HOME`, `via button/OK` – skipped characters with their code points, firmware,
  how often holding worked or was missed, battery level and chip temperature where the remote gives them)
  plus the last 3 PC focus changes (app and the label of the focused field; nothing you type is logged).
  The full history (last 300 lines) is at
  `http://<remote-ip>:10778/log` with the header `X-Agent-Token: <PC helper token>`, e.g.
  `curl.exe -H "X-Agent-Token: <token>" http://<remote-ip>:10778/log`. It survives restarts, except for the
  PC focus changes, which are only kept in memory.

- **The pad is red.** The page has lost its link to the integration (for example right after the remote
  woke up) or the PC isn't reachable over Bluetooth – the status line says which. It reconnects by itself;
  a tap on *Type* while it's red opens the keyboard as soon as the link is back.
- **The pointer jumps back or moves erratically.** Restart the remote – a stuck touch state on the remote
  once reported bogus touch positions. The trackpad also ignores touch reports that jump further than a
  finger can move between two events.
- **Updating the helper.** Replace `pc-focus-helper.ps1` with the new version (address and token filled in) and run
  the installer again. An older helper keeps working, without the right-button drag.
- **No type bar when clicking into a PC text field.** Check that the helper runs (Task Scheduler →
  "PC Trackpad focus helper", or a hidden `powershell.exe` running `pc-focus-helper.ps1`) and that the
  token matches the one from the setup screen.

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
