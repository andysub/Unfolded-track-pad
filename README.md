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
2. Download `uc-intg-pc-trackpad-x.y.z.tar.gz` from [Releases](https://github.com/andysub/Unfolded-track-pad/releases). In the remote's web
   configurator: **Integrations → Add new / Install custom**, and upload it.
3. Run the setup: the web configurator PIN ([why?](SECURITY.md)), your computer, and the keyboard layout.
4. Pick an activity, and the setup adds the trackpad as its first page. Then choose the buttons for the keyboard, the left and
   the right click, or none. Your other buttons and pages stay as they are.
5. **On Windows, if you like:** download `pc-trackpad-helper.zip`, unzip it and open `Install.cmd`. It asks for the remote's address and the
   helper code from the last page of the setup. Windows may warn you, because the scripts aren't signed; they are plain text, so you can
   read them first.

[Everything in detail](docs/SETUP.md): pairing problems, building the page yourself, apps, sleep and wake, administrator rights, Bluetooth or
Wi-Fi.

**To change something later,** use the settings on the remote (hold *Type* > *Settings*), or run the setup again and leave the PIN empty.

**Small targets hard to hit?** Try *Settings > Slow aiming* on *Normal* if *Enhance pointer precision* is off in Windows. With that on, leave
it off or try *Light*.

**Updating** keeps your setup. Update the integration first, then the helper by opening its `Install.cmd` (curl asks for the PIN):

```
curl -u web-configurator -F "file=@uc-intg-pc-trackpad-x.y.z.tar.gz" "http://<remote-ip>/api/intg/install?update=true"
```

**Removing it:** open the helper's `Uninstall.cmd`, delete the integration in the web configurator, and there also the API key *PC Trackpad*.

**Good to know:** the remote's screen reports one finger, so there is no pinching or two-finger scrolling (there are other ways to
[scroll and zoom](docs/DETAILS.md#features)). Dragging needs the helper. The rest is under [limitations](docs/DETAILS.md#limitations).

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
