# [Integration] PC Trackpad – use the Remote 3 screen as a trackpad + keyboard for your PC

Hi all,

I wanted to stop reaching for a wireless keyboard when the PC is on the TV, so I built a small custom integration
that turns the Remote 3 into a **trackpad and keyboard for a PC** over the remote's Bluetooth keyboard/mouse
support – nothing to install on the PC.

**What it does**
- Trackpad page (web view): slide to move, tap = click, hold = right-click, scroll strip on the side
- Full-screen view with the **remote's own keyboard** (with haptics) – type and it appears on the PC live,
  while the trackpad stays usable above the keyboard
- Quick keys: Esc, Tab, Win, Alt+Tab, Copy, Paste
- UK / US / Swiss German layouts
- d-pad/OK send arrows/Enter, volume stays on your AVR

**Requirements**: Remote 3 on a firmware with web views (I'm on 2.14 beta), the remote paired to the PC as a
Bluetooth peripheral, and the web configurator PIN once during setup (it creates its own API key, the PIN isn't stored).

**How it works**: the page talks to the integration over a local WebSocket; the integration batches pointer
movement and sends it to the remote's Bluetooth HID entity through the Core API (`MOUSE_X_n`, `MOUSE_WHEEL_n`,
`KEY_…`). Details and limitations (single touch, no drag) are in the README.

GitHub + download: https://github.com/andysub/Unfolded-track-pad

Feedback very welcome – especially from people on other keyboard layouts or macOS/Linux.
