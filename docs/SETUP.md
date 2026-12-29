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

1. **The PIN** of the web configurator. Only the first time: leave it empty when you run the setup again.
2. **Your computer,** its system and its **keyboard layout**.
3. **An activity.** It gets a new first page with the trackpad and four buttons under it: keyboard, switch app, desktop and task view.
4. **The buttons.** Choose one for each, or *None*. They work on the page and in full screen.

   | | Choices | At first | Held down |
   |---|---|---|---|
   | **Open and close the keyboard** | HOME, round button, CH+, CH−, MENU, stop, previous, play, next | HOME | Start menu |
   | **Left click** | The same, with OK instead of HOME | CH+ | Drag (with the helper) |
   | **Right click** | The same, with OK instead of HOME | CH− | Middle click; in full screen, drag with the right button |

   A button that is in use says so, and yours replaces it.
5. **Buttons that do nothing yet** in that activity can work on the computer: arrows, OK, BACK, MENU, volume and play.
6. **The last page** shows the helper code, for the PC helper below.

**To change something later,** run the setup again and choose the same activity. It shows your current buttons, and the ones you stop using are
freed.

## Build the page yourself

Only if you don't want the page the setup makes.

1. Add the entities **PC Trackpad**, **PC Keyboard** (full screen) and **PC Buttons** (commands).
2. On a page of your activity with a grid of 4 x 12, put a **web view** widget with *PC Trackpad* over the top 11 rows.
3. Put your own buttons in the last row. Swiping on that row takes you to the other pages.
4. Give the remote's buttons these commands of *PC Buttons*, or put them on others:

   | Button | Short press | Long press |
   |---|---|---|
   | HOME | `KEYBOARD` | `START_MENU` |
   | CH+ | `LEFT_CLICK` | `DRAG` |
   | CH− | `RIGHT_CLICK` | `MIDDLE_CLICK` |

   Set the long press too: without one, the remote repeats the click while you hold the button.

**More commands:** `UP`, `DOWN`, `LEFT`, `RIGHT`, `ENTER`, `ESCAPE`, `CONTEXT_MENU`, `VOLUME_UP`, `VOLUME_DOWN`, `MUTE`, `PLAY_PAUSE`,
`NEXT_TRACK`, `PREVIOUS_TRACK`, `STOP`, and with the helper `APPS`, `SLEEP`, `WAKE` and one for each app, such as `OPEN_SPOTIFY`.

**The icons in the pictures** are in `pc-trackpad-icons.zip` ([Releases](https://github.com/andysub/Unfolded-track-pad/releases)). Upload the
four of your theme as custom icons, with the commands `KEYBOARD`, `SWITCH_APP`, `DESKTOP` and `TASK_VIEW`. When you change the theme, they
change colour too, the next time you open the page.

## The PC helper (Windows)

A small program for your PC. It adds:

- **dragging**, with a ring round the mouse pointer that shows when you can drag
- **your apps**, and **sleep and wake**
- a **type bar or keyboard** that appears when you click into text
- **Wi-Fi** instead of Bluetooth, if you like

### Install, update and remove

1. Download `pc-trackpad-helper.zip` from [Releases](https://github.com/andysub/Unfolded-track-pad/releases) and unzip it.
2. Open **`Install.cmd`**. Windows may warn you, because the scripts aren't signed. They are plain text, so you can read them first.
3. Enter your remote's address and the **helper code**: the long one with a dash in it, on the last page of the setup.
4. Say whether you want the ring and Wi-Fi. That's it: the helper now starts whenever you sign in. It needs no administrator rights.

**To update,** do the same with the new download. It keeps your settings. Always update the integration first.

**Updating to 1.24:** if you never allowed Wi-Fi, it asks for the helper code once more, because the code now encrypts everything.

**To remove it,** open `Uninstall.cmd`.

**To leave something out,** run `Install.cmd` with `-NoDrag` (dragging and apps), `-NoRing` or `-NoSleep`.

### Your apps

Hold *Start* on the remote and choose *Apps*. It lists what is pinned to your taskbar.

To add others, open **`Apps.cmd`**. It shows two windows: your folder, and all apps in Windows. Drag what you want into your folder. There is room
for 16 in all.

### Sleep and wake

- **Sleep:** hold *Start* and choose *Sleep*, then tap *Sleep now?*. It doesn't check whether the PC is busy.
- **Wake:** tap the red line on the trackpad.

Waking works best with a network cable, and your PC has to allow it: in the Device Manager, open the network card and tick
*Allow this device to wake the computer*. Some PCs also need *Wake on LAN* switched on in the BIOS.

### The PC doesn't wake up

The remote tries for 40 seconds, then says so. Check these in order:

1. **The lights at the network port,** while the PC sleeps. If they are dark, the card can't hear the remote.
2. **The BIOS.** Switch on waking by PCI-E or LAN, and switch off *ErP* or deep sleep.
3. **The Device Manager.** The card needs *Wake on Magic Packet* and *Allow this device to wake the computer*.
4. **Still dark?** Some network cards, such as the Intel I226-V on some boards, lose the connection in sleep. A BIOS update may help, or another port
   on the switch or router.

### Programs run as administrator

Windows doesn't let normal programs control ones run as administrator, such as Task Manager or installers. So the helper can't work there.

- **Paired over Bluetooth too?** Then Bluetooth takes over by itself. Only dragging doesn't work there.
- **Wi-Fi only?** The pointer stops until another window is in front. To avoid that, open **`Install-Admin.cmd`** instead of `Install.cmd`. The helper
  then has administrator rights too, and Windows asks for permission at every update. `Install.cmd -NoAdmin` goes back.

The sign-in screen and Windows' "Do you want to allow…" prompts always need Bluetooth.

## Bluetooth or Wi-Fi?

**Best is both:** pair Bluetooth, and choose Wi-Fi. When Wi-Fi can't do something or drops, Bluetooth takes over by itself.

**Only one?** Start with Bluetooth: it needs nothing on the PC. Take Wi-Fi if pairing won't work or keeps dropping.

| | Bluetooth | Wi-Fi |
|---|---|---|
| Computer | Any that takes a Bluetooth keyboard and mouse | Windows only |
| On the PC | Nothing to install | The PC helper |
| Setting up | Pairing, which can be fiddly | Paste one code |
| Characters | Those on your keyboard layout | Any, including emoji, in nearly all programs |
| Programs run as administrator | Yes | Only with `Install-Admin.cmd` |
| Sign-in screen and Windows' permission prompts | Yes | No |
| Needs | The PC close by | Both on the same home network |
| Encryption | Bluetooth's own | Yes, by the integration |

**To switch to Wi-Fi:**

1. Install the [PC helper](#the-pc-helper-windows) and answer **y** when it asks about Wi-Fi.
2. On the remote, hold *Type* and choose *Settings > Connection > Wi-Fi*. The status now says *PC ready • Wi-Fi*.

**No Bluetooth at all?** Choose Wi-Fi in the setup, where it says that no computer is paired.
