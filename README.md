<img src="art/icon.svg" width="72" align="right" alt="">

# PC Trackpad for the Unfolded Circle Remote 3

Turns the Remote 3's touchscreen into a **trackpad and keyboard for your PC**, over the remote's own Bluetooth.
Nothing to install on the PC; an optional Windows helper adds dragging, one-tap typing and [Wi-Fi as an alternative](#bluetooth-or-wi-fi).

[![Demo: moving the pointer, right-click, dragging a window, scrolling, typing with a spelling suggestion, and the settings](docs/demo.webp)](docs/demo.mp4)

![The trackpad on a page of the activity, what is behind the Start button, and the sideways keyboard](docs/screenshot.png)

## What it does

- **Trackpad:** slide to move, tap to click, hold for right-click. With the helper, hold and slide to drag.
- **Typing** with the remote's own on-screen keyboard, in 11 keyboard layouts. Typos get a one-tap suggestion
  (English); nothing is ever changed by itself.
- **Sideways keyboard**, if you prefer: turn the remote on its side for one with wide keys, symbols, Fn keys
  and Ctrl / Alt / Win shortcuts. With the helper it can open by itself when you click into a text field.
- **CH+ / CH− as mouse buttons:** press to click, hold to drag (with the helper). Or set them to scroll and zoom.
- **Opens your apps:** what is pinned to the taskbar shows up on the remote. **Sleep** and **wake** the PC too (all with the helper).
- **Scroll:** the strip on the right, or Circle mode.
- **Swipe mode** for arrow keys (Steam Big Picture, media centres) and **Circle mode** to scroll like a click wheel.
- **Fits on a normal page** of your activity, next to your own buttons and pages. Five buttons do the main thing with a tap and show the
  rest when held: keys, editing, browser, windows and typing.
- **Quick keys:** a row of six keys of your choice, if you want one (*Settings > Quick keys*).
- **Small things easier to hit:** a tap clicks where the pointer was, and with *Slow aiming* a slow finger moves it less. Try
  *Settings > Slow aiming > Normal* if *Enhance pointer precision* is off in Windows; with that on, leave it off or try *Light*.
- **Settings on the remote:** speeds, scroll direction, hold time, scroll strip left or right, Windows or Mac shortcuts,
  and four **themes**: Classic, Fire, Miami and Terminal.

![Themes: Classic, Fire, Miami and Terminal](docs/themes.png)

![The sideways keyboard, in Classic and Miami](docs/keyboard.png)

Everything else, how it works and its limits: **[docs/DETAILS.md](docs/DETAILS.md)**.

## You need

- A **Remote 3** with **beta firmware 2.14 or newer**. The trackpad is a web view, and those are only in the beta updates
  so far. HOME opens the keyboard from 2.15.
- A PC paired with the remote over **Bluetooth**: [how to pair it](#pair-the-pc-over-bluetooth). Or a Windows PC with the
  helper, over [Wi-Fi](#bluetooth-or-wi-fi).
- Developed and tested on Windows 11. Macs get their own shortcuts, but like other systems that accept a Bluetooth
  keyboard and mouse they are untested: reports are welcome.

## Pair the PC over Bluetooth

Do this first. The remote acts as a Bluetooth keyboard and mouse, so the **PC** connects to the **remote**, and you start in the
web configurator, not on the remote's screen. Your PC needs Bluetooth Low Energy (4.0 or newer).

1. In the remote's **web configurator**, open **Remotes** and click the **plus** under **Bluetooth**.
2. Give it a name, such as the PC's. Leave the device profile on **Default**: that one has all commands.
3. Click **Start pairing**, and note the *Advertisement name* it shows. Carry on within a minute or so, or it times out.
4. On Windows: **Settings → Bluetooth & devices → Add device → Bluetooth**, and pick that name.
5. Windows shows a **PIN**. Enter it where the remote asks for it and click **Confirm**. It takes a few seconds.
6. The PC should now show as connected. The setup below then has it in its list.

**If it doesn't work:**

- Try once more; the first attempt often fails. If not, switch Bluetooth on the PC off and on, or restart the PC.
- Remove a half-finished pairing on **both** sides before trying again: in Windows (*Remove device*) and in the web configurator.
- The remote only pairs with **one** device unless you allow more: web configurator, **Settings → Development → Preview
  features**, then restart the remote.
- Some PCs never show a PIN. The same page has an option to pair without one (*just works*).
- Some Bluetooth adapters can't do it: other users got it going with another adapter, or by removing an older remote.
  If yours is one of them, use Wi-Fi instead.

Unfolded Circle has a [guide with pictures](https://support.unfoldedcircle.com/hc/en-us/articles/14695799302940-How-to-pair-with-a-Bluetooth-LE-device).

## Install

1. Download `uc-intg-pc-trackpad-x.y.z.tar.gz` from [Releases](https://github.com/andysub/Unfolded-track-pad/releases).
2. In the web configurator: **Integrations → Add new / Install custom**, and upload it.
3. Run the setup. Enter the web configurator PIN ([why?](#security)), then pick your computer, Windows or Mac, and the
   keyboard layout from the lists. If nothing is paired yet, it tells you how, or lets you go on with Wi-Fi only. To change these later, run the setup
   again and leave the PIN empty.
4. **Let the setup build the page:** choose one of your activities, and it adds the trackpad as the first page, with four
   buttons under it (keyboard, switch app, desktop, task view). If you want, it also sets HOME and CH+ / CH− for it, and gives the
   buttons that do nothing in that activity a job on the computer: arrows, OK, BACK, MENU, volume and play. A button that
   already does something is left as it is. That's all.

<details><summary>Or build the page yourself</summary>

1. Add the entities **PC Trackpad**, **PC Keyboard** (full screen) and **PC Buttons** (commands for your own buttons).
2. Put a **web view** widget of *PC Trackpad* on a page of your activity. A good layout: a grid of 4 x 12, the widget over the
   top 11 rows, and your own buttons in the last row. Swipe on that row to get to the other pages of the activity.
3. For the icons in the pictures, upload the four of your theme from `pc-trackpad-icons.zip` (Releases) as custom icons and give them
   the commands `KEYBOARD`, `SWITCH_APP`, `DESKTOP` and `TASK_VIEW` of *PC Buttons*.
4. Give the activity's buttons commands of *PC Buttons*:

   | Button | Short press | Long press |
   |---|---|---|
   | HOME | `KEYBOARD` | `START_MENU` |
   | CH+ | `LEFT_CLICK` | `DRAG` |
   | CH− | `RIGHT_CLICK` | `MIDDLE_CLICK` |

   Set a long press too: without one, the remote repeats the click while CH is held. On a normal page the remote keeps its buttons
   to the activity, so the trackpad doesn't get them by itself.
5. For the other buttons, *PC Buttons* has `UP`, `DOWN`, `LEFT`, `RIGHT`, `ENTER`, `ESCAPE`, `CONTEXT_MENU`, `VOLUME_UP`,
   `VOLUME_DOWN`, `MUTE`, `PLAY_PAUSE`, `NEXT_TRACK`, `PREVIOUS_TRACK` and `STOP`. Arrows and volume go on while held.

</details>

The icons under the trackpad change colour with the theme, by themselves. The remote shows the new ones the next time you open
the page, so leave the activity's page once after changing the theme. *PC Scroll* is an entity for the touch slider.

**Updating** in place keeps your setup (curl asks for the PIN):

```
curl -u web-configurator -F "file=@uc-intg-pc-trackpad-x.y.z.tar.gz" "http://<remote-ip>/api/intg/install?update=true"
```

### Optional: PC helper (Windows)

Adds what Bluetooth can't do: **dragging**, **opening apps**, **sleep and wake**, a **ring round the mouse pointer** that shows what letting go or sliding
will do, and a **type bar that appears** when you click into a text field.

1. Download `pc-trackpad-helper.zip` from [Releases](https://github.com/andysub/Unfolded-track-pad/releases) and unzip it.
2. Open **`Install.cmd`**. It asks for your remote's address and the helper code (shown at the end of the setup),
   checks both, asks whether the trackpad may also work over Wi-Fi, and starts the helper at every sign-in. No administrator rights needed.

**Programs run as administrator** (Task Manager, installers, some games' launchers) take nothing from a normal program like
the helper: Windows protects them. While one is in front, the trackpad uses Bluetooth instead, by itself. If the PC isn't paired
over Bluetooth, the pointer stops there until another window is in front, so either pair it as well, or open
**`Install-Admin.cmd`** instead of `Install.cmd`: the helper then runs with administrator rights and works in those programs too.
Windows asks for permission, also at every update, and the helper's files go to `Program Files`, where only administrators can
change them. `Install.cmd -NoAdmin` goes back. Windows' own "Do you want to allow…" prompts and the sign-in screen stay out of
reach either way.

Windows may warn about it, because the scripts aren't signed. They are plain text, so you can read them first.
Open `Install.cmd` again to update (it keeps your settings) and `Uninstall.cmd` to remove it.
`Install.cmd -NoDrag` leaves dragging and apps out, `Install.cmd -NoRing` the ring, `Install.cmd -NoSleep` sleep and wake.

**Apps:** hold *Start* on the remote and choose *Apps*. It lists what is pinned to your taskbar. Apps from the Microsoft Store and anything
else: open **`Apps.cmd`**, which shows your folder and Windows' list of all apps, and drag what you want into the folder (16 in all).
An app that is already running comes to the front.

**Sleep and wake:** *Sleep* is in the same menu and asks once more; it doesn't check whether the PC is busy, for example streaming a film
to someone. When the PC sleeps, tap the red line on the trackpad to wake it. That needs a PC that lets its network card wake it:
in the Device Manager, open the card and tick *Allow this device to wake the computer*; some PCs also need *Wake on LAN* switched on in the
BIOS. A cable works best, waking over Wi-Fi often doesn't.

For the remote's own buttons and icons, *PC Buttons* has `APPS`, `SLEEP`, `WAKE` and a command for each app, such as `OPEN_SPOTIFY`.

## Bluetooth or Wi-Fi?

Bluetooth is the default. With the helper on a Windows PC you can switch to Wi-Fi: *Settings → Connection* on the remote.

| | Bluetooth | Wi-Fi |
|---|---|---|
| On the PC | Nothing to install | The helper has to run, and you have to allow it |
| Works with | Anything that takes a Bluetooth keyboard and mouse | Windows only |
| Setting it up | Pairing, which can be fiddly | No pairing: paste one code |
| Programs run as administrator (such as Task Manager) | Yes | Only if the helper has administrator rights (`Install-Admin.cmd`); else Bluetooth takes over, if it is connected |
| Sign-in screen, "Do you want to allow…" prompts | Yes | No, Windows blocks it: Bluetooth takes over, if it is connected |
| Characters | Those of your keyboard layout, which has to be set right | Any, including É and emoji, whatever the layout (a few programs, such as games and virtual machines, may ignore them) |
| Depends on | The PC being in Bluetooth range | Your home network: remote and PC on the same one, with good Wi-Fi |
| After the remote slept | A few seconds to reconnect | Usually quicker, once the remote's Wi-Fi is up |
| Privacy | Bluetooth's own encryption | Encrypted by the integration, no open port on the PC |
| What you trust | The remote's Bluetooth | A helper that may move the pointer and type on your PC |

**Which one?** Start with Bluetooth: it works everywhere and needs nothing on the PC. Choose Wi-Fi if pairing won't work or keeps
dropping, or if you type characters your layout doesn't have.

**Best is both:** pair Bluetooth and choose Wi-Fi. Whatever Wi-Fi can't do, or when it drops, then goes over Bluetooth by itself.
A key pressed in the very moment Wi-Fi drops can get lost.

To switch it on: install the current helper, paste the long code from the last page of the integration's setup (*Start setup*; not the
shorter token in the sensor, which has no Wi-Fi key), answer **y** to Wi-Fi, then
choose it on the remote. The status shows *PC ready • Wi-Fi*. No Bluetooth at all? Choose that in the setup, where it says no
computer is paired.

## Security

What you trust when you install this:

- **The PIN** is used once, to create an API key named "PC Trackpad". It isn't stored. The integration needs the key
  because mouse and key presses go through the remote's own API.
- **The API key has admin rights on the remote** and is stored on the remote. The integration uses it to send mouse and
  key commands, open the full-screen page, and read the Bluetooth state, firmware version and battery level.
  The setup also reads the names of the paired computers and the remote's country, to fill in its lists. Delete the
  key in the web configurator to cut it off.
- **Your pages** are changed in two cases only. When you ask the setup for the trackpad page, it adds that page, its entities and
  icons, and if you say so sets three buttons and those that did nothing. And when you change the theme, buttons that show one of this integration's own
  icons get the icon in the new colour.
- **The trackpad page** only answers with a random cookie that the remote's web view gets, so other devices on your
  network can't move your mouse.
- **The helper** sees which app and field has the focus and, after a click from the remote, whether the pointer is in it, and sends their names to the remote. It never sees what you
  type. The remote can ask it to hold or release the left or right mouse button and to show the ring, and it lets go by itself
  after 4 seconds without an answer.
- **Apps, sleep and wake:** the helper sends the remote the names of your apps and the address of the network card. The remote can only
  pick a name from that list: it can't send a path or a command, and apps never get the helper's administrator rights. These
  requests, like those for dragging, go over your home network unencrypted.
- **Wi-Fi control** is off until you allow it when installing the helper. It then moves the pointer and types what comes
  from your remote. The helper connects to the remote, so no port is open on the PC. Everything on that connection is
  encrypted and checked with a key that is part of the helper code and never sent. Whoever has the code could control the
  PC, so don't share it. `Install.cmd -NoWifi` stops it again.
- **With administrator rights** (`Install-Admin.cmd`, your choice) the helper can also control programs run as administrator, so
  whoever has the helper code could too. In return its script and settings are kept where only administrators can change them.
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

Want to change something? [CONTRIBUTING.md](CONTRIBUTING.md) says where things live.

**Built with AI:** the code is written with Claude (Claude Code), directed by me and tested on my own Remote 3 and PC.
Reviews, bug reports and pull requests are very welcome.

Built on the [Unfolded Circle integration API](https://github.com/unfoldedcircle/integration-node-library). Not affiliated
with Unfolded Circle. MIT licence; the word list has its [own notices](THIRD_PARTY.md).
