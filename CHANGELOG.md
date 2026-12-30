# Changelog

## 1.24.1

- **Circle mode scrolls as smoothly as the strip** over Wi-Fi with the PC helper. Until now it went in whole wheel clicks. Over Bluetooth it still does.
- Slow circles count too, and turning round no longer makes the page jump.
- **Fast strokes count in full:** at scroll speeds 4 and 5 over Wi-Fi, a fast stroke scrolled only about half as far as it should.

## 1.24

What is there got safer and tidier, and you choose which buttons it uses.

- **Everything between the PC and the remote is now encrypted.** Until now that was only the pointer and typing over Wi-Fi. Dragging, opening
  apps, sleep and the reports about text fields went over your home network in the clear. The token that went with them is never sent any more.
- **Update the integration first, then the PC helper.** If you never allowed Wi-Fi, the helper asks for the helper code once more. An older helper
  keeps working until the new one has connected.
- **You choose the buttons:** the setup asks separately which button opens the keyboard, which one is the left click and which the right click, with
  *None* for each. They work the same in full screen. Run the setup again to change them.
- **Waking the PC** is tried for 40 seconds, and the trackpad says so if the PC doesn't wake up. The setup guide has
  [what to check](docs/SETUP.md#the-pc-doesnt-wake-up).
- Dragging, apps and the keyboard that opens by itself notice sooner that the PC is there after it slept or the connection dropped.
- The *PC helper token* sensor is gone: nothing needs it now. The helper code is on the last page of the setup.
- **Clearer words** in the setup, the settings, the messages and the PC helper's installer. The guides are shorter and sorted by topic.
- A shorter README, with [the details](docs/SETUP.md) and [security](SECURITY.md) on their own pages.
- For people who work on the code: the 1,264 lines of `driver.js` are now parts of at most 300.

## 1.23

- **Open apps from the remote:** what is pinned to your taskbar shows up under *Start* (hold it) > *Apps*. Others, such as apps from the
  Microsoft Store: open `Apps.cmd` and drag them into the folder. An app that is running comes to the front instead of starting twice.
- **Sleep and wake:** *Sleep* is in the same menu and asks once more. While the PC sleeps, tap the red line to wake it. There is no
  address to look up: the helper tells the remote. The PC has to allow being woken over the network.
- **PC Buttons** has new commands: `APPS`, `SLEEP`, `WAKE`, and one for each app, such as `OPEN_SPOTIFY`.
- All of this needs the new PC helper. `Install.cmd -NoSleep` leaves sleep and wake out.

## 1.22

- **PC helper with administrator rights, if you want:** open `Install-Admin.cmd` instead of `Install.cmd`, and the trackpad also works over
  Wi-Fi in programs run as administrator, such as Task Manager. For PCs without Bluetooth, where nothing else can take over there.
  Its files then live in `Program Files`, where only administrators can change them.
- The README says what happens in such programs, and what to do about it.

## 1.21

- **Easier to hit small things:** a new setting, *Slow aiming* (also behind the *Pointer* button: hold it). With it, a slow finger moves
  the pointer much less, so there is room to aim; fast movement stays as it is. It is off to begin with, because Windows does the
  same by default (*Enhance pointer precision*) and the two together are too slow. If that is off on your PC, try *Normal*.
- **A tap clicks where the pointer was.** Until now the pointer moved a little as the finger landed and rolled, and clicked there.

## 1.20

- Fixed, in the PC helper: with a program in front that runs as administrator, such as Task Manager, the pointer stopped moving over
  Wi-Fi. It now goes over Bluetooth until another window is in front. **Install the new helper to get this.**
- After setting the buttons, the setup names only the ones that did nothing before and now work on the computer.
- For people who want to work on the code: the gestures, the setup and the page builder are split into small steps with names.
  Nothing changes in how the trackpad behaves.

## 1.19

- **No dead buttons after the setup.** When you let the setup set the buttons, it now also gives those that do nothing in that
  activity a job on the computer: the D-pad moves, OK is Enter, BACK is Esc, MENU the right-click menu, and volume, mute, play,
  next, previous and stop do what they say. A button that already does anything is left as it is.
- *PC Buttons* has these as commands for your own buttons and pages too. Arrows and volume go on while held.
- Volume and media keys also go over Wi-Fi.
- The icons change colour the next time the page is opened; the README now says so.
- For people who want to work on the code: the integration and the page's script are split into parts by what they do, there is
  a guide (`CONTRIBUTING.md`), and a check for names that don't exist. Nothing changes in how it works.

## 1.18

- **The setup can build the page:** pick an activity and it adds the trackpad page with its four buttons, the entities and, if
  you want, HOME and CH+ / CH−. Run the setup again to use it; no PIN needed.
- **The icons under the trackpad follow the theme.** Only buttons that show one of this integration's own icons are touched.
- **One interface:** full screen has the same mode buttons and the same five buttons as the page. The two rows of quick keys
  are now one row of six, in both, and off until you switch it on (*Settings > Quick keys*). It still shows while you type with
  the remote's own keyboard.
- The sideways keyboard no longer opens by itself unless you switch that on. If you had it on, it stays on.
- Fixed: a malformed message could stop the integration; it now also survives and logs anything unexpected.
- Fixed: the first press of HOME after the screen woke could open the full-screen keyboard instead of the one in the page.
- The page's style and script are files of their own now, and all code is formatted the same way (checked by the tests).

## 1.17

- **Everything on a normal page of the activity.** The small panel now has big Pointer, Swipe and Circle buttons and five buttons
  with more behind them: Esc, Copy, Back, Start and Type. A tap does what they say; hold them, or press and slide, for the rest,
  such as Close app, New tab, Undo or snapping a window. The full screen is still there, but no longer needed.
- **The sideways keyboard is part of the panel**, with everything it does in full screen. *Type > Bigger keyboard* uses the whole screen.
- For typing with the remote's own keyboard and for the settings, the full screen opens and then closes itself again.
- **PC Buttons**, a new entity: keyboard, clicks, Close app and more as commands for the remote's own buttons and pages.
- **Drag with CH+ on a normal page:** `DRAG` on a long press takes hold, a tap or another press drops.
- Icons for the row under the trackpad, in the colours of the four themes (`pc-trackpad-icons.zip`).
- The copy menu after a drag also shows in the panel.

## 1.16

- **Lock Ctrl, Alt, Win or Shift** with two quick taps on the sideways keyboard; another tap lets go. The lock stays for clicks when
  the keyboard is closed, so you can pick several files with Ctrl. A label on the trackpad shows it and ends it. Clicks with a key
  held need Wi-Fi and the new helper.
- **Copy menu:** after a drag, buttons for Copy, Cut, Paste, Search (in a browser) and the clipboard history. Settings > Quick keys.
- **The sideways keyboard gets out of the way:** when it came up by itself, a slide closes it and moves the pointer on, and nothing is
  typed. A CH button closes it too.
- **Smoother scrolling over Wi-Fi:** in small steps instead of whole notches of a mouse wheel (new helper).
- **Glide on after a flick** (Settings > Scrolling, off by default). A touch or a key on the remote ends it at once.

## 1.15

- **Wi-Fi as an alternative to Bluetooth** for Windows PCs (Settings > Connection): needs the new helper and your yes when
  installing it. Types any character whatever the keyboard layout, and works without pairing. Encrypted, no open port on the PC.
  Bluetooth stays the default and takes over whenever Wi-Fi can't. The README [compares them](docs/SETUP.md#bluetooth-or-wi-fi).
- The **sideways keyboard opens by itself** when you click into a text field, also one that has the cursor already (new helper).
  It can be switched off in Settings > Keyboard.
- A logo.
- The setup can be finished without a Bluetooth pairing, for Wi-Fi only.
- **Ctrl, Alt, Win and Shift together** on the sideways keyboard, such as Ctrl + Shift + T.
- The README and the setup explain the [Bluetooth pairing](docs/SETUP.md#pair-the-pc-over-bluetooth) step by step.

## 1.14

- **Themes:** Classic, Fire, Miami and Terminal, in the settings. The finger's trail goes with them: sparks, neon lines or blocks.
- **Sideways keyboard** (off by default: Settings > Keyboard > Typing with > Sideways): a full-screen keyboard for a remote
  turned on its side, with wide keys, symbols, Fn keys and Ctrl / Alt / Win shortcuts. With the PC helper it can open by
  itself when you click into a text field. It is new, so reports are welcome.
- The keyboard settings have a page of their own.

## 1.12

- **CH+ / CH− are mouse buttons** in full screen: press to click, hold and slide to drag. They can be swapped or set back to
  scrolling in the settings.
- **Better spelling suggestions:** more everyday slips, joined words ("ofthe"), and two buttons when it could be either word.
- The small panel's *Type* button is now called *Type / full screen* (1.12.2).
- Fixed: the space after a tapped suggestion disappeared when typing went on.

## 1.11

- **Settings screen** on the remote: speeds, scroll direction, hold gestures (or none), scroll strip, start mode, touch effects, quick keys.
- **Mac shortcuts** (⌘ instead of Ctrl). Untested on a real Mac so far.
- **Easier setup:** pick the computer from a list, a wrong PIN is asked again, help if nothing is paired yet, and no PIN to
  change the computer or layout later.

## 1.10

- **Spelling suggestions** (English): one word on a button, never changed by itself. A tapped word leaves a space, and
  going back to a word offers it again.

## 1.9.0

- Eight more keyboard layouts, 11 in all, checked against Windows' own.
- The PC helper has an installer that asks for what it needs, and draws a ring round the pointer while holding and dragging.
- A hold may drift further before it counts as a slide.

## 1.8

- Dragging with the PC helper, with the left and right button. Pointer speed, browser shortcuts, smoother pointer.

## 1.7

- HOME opens the keyboard (firmware 2.15), zoom without pinching, real Bluetooth status, a log that survives restarts.
