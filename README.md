# PC Trackpad for the Unfolded Circle Remote 3

Turns the Remote 3's touchscreen into a **trackpad and keyboard for your PC**, over the remote's own Bluetooth.
Nothing to install on the PC; an optional Windows helper adds dragging and one-tap typing.

[![Demo: moving the pointer, right-click, dragging a window, scrolling, typing with a spelling suggestion, and the settings](docs/demo.webp)](docs/demo.mp4)

![The trackpad, dragging, and the settings](docs/screenshot.png)

## What it does

- **Trackpad:** slide to move, tap to click, hold for right-click. With the helper, hold and slide to drag.
- **Typing** with the remote's own on-screen keyboard, in 11 keyboard layouts. Typos get a one-tap suggestion
  (English); nothing is ever changed by itself.
- **Sideways keyboard**, if you prefer: turn the remote on its side for a full-screen one with wide keys, symbols, Fn keys
  and Ctrl / Alt / Win shortcuts.
- **CH+ / CH− as mouse buttons:** press to click, hold and slide to drag (with the helper). Or set them to scroll and zoom.
- **Scroll:** the strip on the right, or Circle mode.
- **Swipe mode** for arrow keys (Steam Big Picture, media centres) and **Circle mode** to scroll like a click wheel.
- **Quick keys** for Esc, Tab, Win, Alt+Tab, copy, paste and browser tabs; each one can be changed.
- **Settings on the remote:** speeds, scroll direction, hold time, scroll strip left or right, Windows or Mac shortcuts,
  and four **themes**: Classic, Fire, Miami and Terminal.

![Themes: Classic, Fire, Miami and Terminal](docs/themes.png)

![The sideways keyboard, in Classic and Miami](docs/keyboard.png)

Everything else, how it works and its limits: **[docs/DETAILS.md](docs/DETAILS.md)**.

## You need

- A **Remote 3** with **beta firmware 2.14 or newer**. The trackpad is a web view, and those are only in the beta updates
  so far. HOME opens the keyboard from 2.15.
- A PC paired with the remote over **Bluetooth**: on the remote, Settings → Bluetooth → add a device profile, then
  pair it from the PC. Developed and tested on Windows 11. Macs get their own shortcuts, but like other systems that
  accept a Bluetooth keyboard and mouse they are untested: reports are welcome.

## Install

1. Download `uc-intg-pc-trackpad-x.y.z.tar.gz` from [Releases](https://github.com/andysub/Unfolded-track-pad/releases).
2. In the web configurator: **Integrations → Add new / Install custom**, and upload it.
3. Run the setup. Enter the web configurator PIN ([why?](#security)), then pick your computer, Windows or Mac, and the
   keyboard layout from the lists. If nothing is paired yet, it tells you how. To change these later, run the setup
   again and leave the PIN empty.
4. Add the entities **PC Trackpad** and **PC Keyboard** (full screen, with typing). *PC Scroll* is for the touch slider.
5. Put a **web view** widget of *PC Trackpad* on a page of your PC activity, and a button with `webview.open` on
   *PC Keyboard*.

**Updating** in place keeps your setup (curl asks for the PIN):

```
curl -u web-configurator -F "file=@uc-intg-pc-trackpad-x.y.z.tar.gz" "http://<remote-ip>/api/intg/install?update=true"
```

### Optional: PC helper (Windows)

Adds what Bluetooth can't do: **dragging**, a **ring round the mouse pointer** that shows what letting go or sliding
will do, and a **type bar that appears** when you click into a text field.

1. Download `pc-trackpad-helper.zip` from [Releases](https://github.com/andysub/Unfolded-track-pad/releases) and unzip it.
2. Open **`Install.cmd`**. It asks for your remote's address and the helper code (shown at the end of the setup),
   checks both, asks whether the trackpad may also work over Wi-Fi, and starts the helper at every sign-in. No administrator rights needed.

Windows may warn about it, because the scripts aren't signed. They are plain text, so you can read them first.
Open `Install.cmd` again to update (it keeps your settings) and `Uninstall.cmd` to remove it.
`Install.cmd -NoDrag` leaves dragging out, `Install.cmd -NoRing` the ring.

## Security

What you trust when you install this:

- **The PIN** is used once, to create an API key named "PC Trackpad". It isn't stored. The integration needs the key
  because mouse and key presses go through the remote's own API.
- **The API key has admin rights on the remote** and is stored on the remote. The integration uses it to send mouse and
  key commands, open the full-screen page, and read the Bluetooth state, firmware version and battery level.
  The setup also reads the names of the paired computers and the remote's country, to fill in its lists. Delete the
  key in the web configurator to cut it off.
- **The trackpad page** only answers with a random cookie that the remote's web view gets, so other devices on your
  network can't move your mouse.
- **The helper** sees which app and field has the focus, and sends their names to the remote. It never sees what you
  type. The remote can ask it to hold or release the left or right mouse button and to show the ring, and it lets go by itself
  after 4 seconds without an answer.
- **Wi-Fi control** is off until you allow it when installing the helper. It then moves the pointer and types what comes
  from your remote. The helper connects to the remote, so no port is open on the PC. Everything on that connection is
  encrypted and checked with a key that is part of the helper code and never sent. Whoever has the code could control the
  PC, so don't share it. `Install.cmd -Wifi:$false` stops it again.
- **The helper token** also opens the integration's log, which includes those app and field names. Don't share the
  sensor that shows it.
- **The rest isn't encrypted.** Focus reports, dragging and the log are plain HTTP on your home network (port 10778), so someone on
  the same network could listen in, including to the token (not to the Wi-Fi key or what you type). Don't use the helper on a network you don't trust, and
  never open the port to the internet.
- **Spelling suggestions** are worked out on the remote. Words you wave away twice are remembered there, but only while
  the helper confirms that it isn't a password field, and never written to the log. The settings
  clear them.
- Nothing is sent to the internet.

## Help

[Troubleshooting](docs/DETAILS.md#troubleshooting) covers the common problems. Otherwise
[open an issue](https://github.com/andysub/Unfolded-track-pad/issues) with the lines from the *PC Trackpad log* sensor.
Remove app and field names you don't want to share. What changed in each version: [CHANGELOG.md](CHANGELOG.md).

## Development

```
npm install && npm run build && npm test
```

The tests drive the real page in Chrome against a stand-in for the remote. On GitHub, a Windows machine also checks every
character against Windows' own keyboard layouts, installs and removes the helper, and types into a real window over Wi-Fi.

**Built with AI:** the code is written with Claude (Claude Code), directed by me and tested on my own Remote 3 and PC.
Reviews, bug reports and pull requests are very welcome.

Built on the [Unfolded Circle integration API](https://github.com/unfoldedcircle/integration-node-library). Not affiliated
with Unfolded Circle. MIT licence; the word list has its [own notices](THIRD_PARTY.md).
