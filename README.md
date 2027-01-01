<img src="art/icon.svg" width="72" align="right" alt="">

# PC Trackpad for the Unfolded Circle Remote 3

Turns the Remote 3's touchscreen into a **trackpad and keyboard for your PC**, over the remote's own Bluetooth.
Nothing to install on the PC; an optional Windows helper adds dragging, one-tap typing and [Wi-Fi as an alternative](docs/SETUP.md#bluetooth-or-wi-fi).

[![Demo: moving the pointer, right-click, dragging a window, scrolling, typing with a spelling suggestion, and the settings](docs/demo.webp)](docs/demo.mp4)

![The trackpad on a page of the activity, what is behind the Start button, and the sideways keyboard](docs/screenshot.png)

## What it does

- **Trackpad:** slide to move, tap to click, hold for right-click. A strip for scrolling, a **Swipe mode** for arrow keys and a **Circle mode**
  that scrolls like a click wheel.
- **Keyboard:** the remote's own, or a sideways one with wide keys and shortcuts. 11 layouts, and one-tap spelling suggestions (English).
- **Sits on a normal page** of your activity, next to your own buttons. The setup builds that page for you.
- **The remote's buttons too:** one for the keyboard, one for each click (HOME, CH+ and CH− unless you choose others). Around 40 commands for your own buttons and icons.
- **With the PC helper** (optional, Windows): drag windows, open your apps, sleep and wake the PC, and a keyboard that opens by itself when
  you click into a text field. Also works over Wi-Fi if Bluetooth won't pair.
- **Settings on the remote**, and four themes.

![Themes: Classic, Fire, Miami and Terminal](docs/themes.png)

![The sideways keyboard, in Classic and Miami](docs/keyboard.png)

## You need

- A **Remote 3** with **beta firmware 2.14 or newer**. The trackpad is a web view, and those are only in the beta updates
  so far. HOME opens the keyboard from 2.15.
- A PC paired with the remote over **Bluetooth**: [how to pair it](docs/SETUP.md#pair-the-pc-over-bluetooth). Or a Windows PC with the
  helper, over [Wi-Fi](docs/SETUP.md#bluetooth-or-wi-fi).
- Developed and tested on Windows 11. Macs get their own shortcuts, but like other systems that accept a Bluetooth
  keyboard and mouse they are untested: reports are welcome.

## Install

1. **Pair the PC** with the remote over Bluetooth: [how to](docs/SETUP.md#pair-the-pc-over-bluetooth). If it won't pair, go on: the setup
   also works with Wi-Fi only, on Windows with the helper.
2. If you have the community's [Integration Manager](https://github.com/JackJPowell/uc-intg-manager), install it from there: look for
   **PC Trackpad**. If not, download `uc-intg-pc-trackpad-x.y.z.tar.gz` from [Releases](https://github.com/andysub/Unfolded-track-pad/releases).
   In the remote's web configurator: **Integrations → Add new / Install custom**, and upload it.
3. Run the setup. It asks for the web configurator PIN ([why?](SECURITY.md)), your computer and its keyboard layout.
4. Pick an activity. It gets a new first page with the trackpad. Then choose the buttons for the keyboard, the left click and the right click,
   or none. Your other pages stay as they are.
5. **On Windows, if you like:** install the [PC helper](docs/SETUP.md#the-pc-helper-windows). It adds dragging, your apps, sleep and wake, and Wi-Fi.

More help: [setting up in detail](docs/SETUP.md).

**To change something later,** use the settings on the remote (hold *Type* and choose *Settings*), or run the setup again without a PIN.

**To update,** install the new version of the integration first, then open `Install.cmd` of the new PC helper. Your settings are kept. This command
updates the integration; it asks for the PIN:

```
curl -u web-configurator -F "file=@uc-intg-pc-trackpad-x.y.z.tar.gz" "http://<remote-ip>/api/intg/install?update=true"
```

**To remove it,** open the helper's `Uninstall.cmd`. Then delete the integration and the API key *PC Trackpad* in the web configurator.

**Small targets hard to hit?** Try [Slow aiming](docs/DETAILS.md#the-trackpad) in the settings.

**Good to know:** the remote's screen reports one finger at a time, so there is no pinching or two-finger scrolling. More
[limitations](docs/DETAILS.md#limitations).

## Security

The integration needs an admin key for the remote, because mouse and key presses go through the remote's own API. The connection to the PC
helper is encrypted, nothing listens on the PC, and nothing is sent to the internet. [What it can and can't do](SECURITY.md).

## Help

[Troubleshooting](docs/DETAILS.md#troubleshooting) covers the common problems, and [docs/DETAILS.md](docs/DETAILS.md) describes everything it does. Otherwise
[open an issue](https://github.com/andysub/Unfolded-track-pad/issues) with the lines from the *PC Trackpad log* sensor.
Remove app and field names you don't want to share. What changed in each version: [CHANGELOG.md](CHANGELOG.md).

## Development

```
npm install && npm run build && npm test
```

The tests drive the real page in Chrome against a stand-in for the remote. On GitHub, a Windows machine also checks every
character against Windows' own keyboard layouts, installs and removes the helper, and types into a real window over Wi-Fi.

Want to change something? [CONTRIBUTING.md](CONTRIBUTING.md) says where things live.

**Built with AI:** the code is written with Claude (Claude Code), directed by me and tested on my own Remote 3 and PC.
Reviews, bug reports and pull requests are very welcome.

Built on the [Unfolded Circle integration API](https://github.com/unfoldedcircle/integration-node-library). Not affiliated
with Unfolded Circle. MIT licence; the word list has its [own notices](THIRD_PARTY.md).
