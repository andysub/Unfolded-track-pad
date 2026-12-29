# Setting up, in detail

The short version is in the [README](../README.md#install).

## Pair the PC over Bluetooth

Do this first. The remote acts as a Bluetooth keyboard and mouse, so the **PC** connects to the **remote**, and you start in the
web configurator, not on the remote's screen. Your PC needs Bluetooth Low Energy (4.0 or newer).

1. In the remote's **web configurator**, open **Remotes** and click the **plus** under **Bluetooth**.
2. Give it a name, such as the PC's. Leave the device profile on **Default**: that one has all commands.
3. Click **Start pairing**, and note the *Advertisement name* it shows. Carry on within a minute or so, or it times out.
4. On Windows: **Settings → Bluetooth & devices → Add device → Bluetooth**, and pick that name.
5. Windows shows a **PIN**. Enter it where the remote asks for it and click **Confirm**. It takes a few seconds.
6. The PC should now show as connected. The integration's setup then has it in its list.

**If it doesn't work:**

- Try once more; the first attempt often fails. If not, switch Bluetooth on the PC off and on, or restart the PC.
- Remove a half-finished pairing on **both** sides before trying again: in Windows (*Remove device*) and in the web configurator.
- The remote only pairs with **one** device unless you allow more: web configurator, **Settings → Development → Preview
  features**, then restart the remote.
- Some PCs never show a PIN. The same page has an option to pair without one (*just works*).
- Some Bluetooth adapters can't do it: other users got it going with another adapter, or by removing an older remote.
  If yours is one of them, use Wi-Fi instead.

Unfolded Circle has a [guide with pictures](https://support.unfoldedcircle.com/hc/en-us/articles/14695799302940-How-to-pair-with-a-Bluetooth-LE-device).

## What the setup asks

- **The PIN** of the web configurator, the first time only. Leave it empty to change something later.
- **Your computer**, Windows or Mac, and the **keyboard layout**. The layout has to be the one the computer uses. If nothing is paired yet,
  it tells you how, or lets you go on with Wi-Fi only.
- **An activity for the page.** It gets a new first page with the trackpad and four buttons under it: keyboard, switch app, desktop and task view.
- **Buttons**, each on its own, with *None* for any you don't want:

  | Question | Choices | Held down |
  |---|---|---|
  | Open and close the keyboard | HOME, the round (record) button, MENU, CH+, CH−, stop, previous, play, next | Start menu |
  | Left click | CH+, CH−, OK, the round button, MENU, stop, previous, play, next | Drag |
  | Right click | The same as for the left click | Middle click |

  They work on the activity's page and in full screen. The list says which buttons have another job now, which yours would replace. To change
  them later, run the setup again and choose the same activity: it shows how it is, and buttons you no longer use are let go.
- **Buttons without a job** in that activity can work on the computer too: arrows, OK, BACK, MENU, volume and play. Any that already do something stay
  as they are.
- **The last page** shows the helper code for the PC.

## Build the page yourself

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

   Any other buttons work just as well. In full screen they are the ones chosen in the setup.

   Set a long press too: without one, the remote repeats the click while CH is held. On a normal page the remote keeps its buttons
   to the activity, so the trackpad doesn't get them by itself.
5. For the other buttons, *PC Buttons* has `UP`, `DOWN`, `LEFT`, `RIGHT`, `ENTER`, `ESCAPE`, `CONTEXT_MENU`, `VOLUME_UP`,
   `VOLUME_DOWN`, `MUTE`, `PLAY_PAUSE`, `NEXT_TRACK`, `PREVIOUS_TRACK` and `STOP`. Arrows and volume go on while held.

The icons under the trackpad change colour with the theme, by themselves. The remote shows the new ones the next time you open
the page, so leave the activity's page once after changing the theme. *PC Scroll* is an entity for the touch slider.

## The PC helper (Windows)

Adds what Bluetooth can't do: **dragging**, **opening apps**, **sleep and wake**, a **ring round the mouse pointer** that shows what letting go or sliding
will do, and a **type bar that appears** when you click into a text field.

1. Download `pc-trackpad-helper.zip` from [Releases](https://github.com/andysub/Unfolded-track-pad/releases) and unzip it.
2. Open **`Install.cmd`**. It asks for your remote's address and the helper code (the long one with a dash in it, shown at the end of
   the setup), checks both, asks whether the trackpad may also work over Wi-Fi, and starts the helper at every sign-in. No administrator
   rights needed.

**Updating to 1.24:** update the integration first, then the helper. If you never allowed Wi-Fi, the helper asks for the helper code once more:
it is the key that now encrypts everything. To see it again, run the integration's setup and go to its last page.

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

### The PC doesn't wake up

The remote tries for 40 seconds, then says so. The message is sent to the PC's network card, so the rest is up to the PC:

1. **Is the network port still alive while the PC sleeps?** Look at the small lights next to the cable, or at the switch or router. If they are
   dark, the card has no link and can't hear anything.
2. In the BIOS, switch on waking by PCI-E or LAN, and switch off *ErP* or deep sleep, which cuts the card's power.
3. In the Device Manager, the card needs *Wake on Magic Packet* and *Allow this device to wake the computer*.
4. Dark port, and all of that is set? Some network chips drop the link in sleep, the Intel I226-V for one on some boards. A BIOS update may
   help, or another switch or router port that also takes 10 or 100 Mbps.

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

To switch it on: install the current helper, paste the long code from the last page of the integration's setup (*Start setup*), answer **y** to Wi-Fi, then
choose it on the remote. The status shows *PC ready • Wi-Fi*. No Bluetooth at all? Choose that in the setup, where it says no
computer is paired.
