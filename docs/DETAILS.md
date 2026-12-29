# PC Trackpad in detail

The short version is in the [README](../README.md), setting up in [SETUP.md](SETUP.md).

- [Features](#features): [the trackpad](#the-trackpad), [the buttons on the screen](#the-buttons-on-the-screen),
  [the remote's own buttons](#the-remotes-own-buttons), [typing](#typing), [spelling suggestions](#spelling-suggestions),
  [settings](#settings), [Wi-Fi](#wi-fi), [Macs](#macs)
- [Limitations](#limitations)
- [Troubleshooting](#troubleshooting)
- [How it works](#how-it-works)

## Features

"With the helper" means: needs the [PC helper](SETUP.md#the-pc-helper-windows) on a Windows PC.

### The trackpad

There are three modes, at the top of the trackpad:

| Mode | Slide | Tap | Hold |
|---|---|---|---|
| **Pointer** | Moves the pointer | Click | Right-click, or drag (below) |
| **Swipe**, for media centres and menus | Arrow keys; keep sliding to repeat | Enter; twice is Esc | Menu key |
| **Circle** | Draw circles to scroll; clockwise is down | | |

**Dragging** (with the helper), in Pointer mode:

1. Hold until the ring turns amber, then slide. The ring turns green: you are dragging.
2. To drag further, lift your finger and carry on with another stroke within a moment.
3. Tap to drop at once, or just wait.

To drag with the right button, keep holding about a second longer, until the ring turns violet. If you let go without sliding, it's a
right-click.

**After dragging over text,** a menu offers Copy, Cut, Paste, Search and History (Windows + V). It only presses the shortcuts and never reads
your clipboard. *Search* needs a browser in front.

**Scrolling:** use the strip at the side, or Circle mode. The remote's touch slider scrolls too, if you give it the entity *PC Scroll*.

**Small targets:** the pointer goes further the faster you slide. If small things are hard to hit, try *Slow aiming*. It is off at first,
because Windows' *Enhance pointer precision* does the same, and both together feel too slow.

### The buttons on the screen

- **Tap** a button for what it says.
- **Hold it, or press and slide up,** for more of the kind. *Start*, for example, has apps, windows and sleep behind it.
- **Close app and Close tab** are only in those menus, so you don't hit them by accident.
- **Quick keys** are six more buttons of your choice, such as Undo, Find or Play. Switch them on in the settings.

### The remote's own buttons

You choose them in the [setup](SETUP.md#what-the-setup-asks): one for the keyboard, one for the left and one for the right click.

- **Click buttons:** press to click. In full screen, hold one and slide to drag (with the helper).
- **On a normal page,** holding a click button takes hold of what is under the pointer. Slide, then tap to drop it.
- **Click buttons that scroll instead:** set *Click buttons* to *Scroll*. In full screen, hold one and slide up or down to scroll, or sideways
  to zoom.
- **HOME for the keyboard** needs firmware 2.15 in full screen. Holding HOME still goes to the home screen.
- **Other buttons and icons:** the entity *PC Buttons* has around 40 commands to put on them.

### Typing

There are two keyboards. Choose one in *Settings > Keyboard*:

| | Remote's own | Sideways |
|---|---|---|
| Where | Full screen only | On the page and in full screen |
| Hold the remote | Upright | On its side; *Turn* swaps the side |
| Extras | Word suggestions of the remote | Ctrl, Alt, Win, F keys, arrows, shortcuts |
| Opens by itself when you click into text | No, but a bar appears: one tap opens it (with the helper) | Yes, if you switch it on (with the helper) |

- **What you type goes to the PC at once,** corrections included.
- **The trackpad keeps working** in full screen while the remote's own keyboard is open.
- **Sideways: Ctrl, Alt, Win and Shift** apply to the next key. Tap one twice to lock it.
- **Sideways: not wanted right now?** Slide on the pad before you type, and it closes.
- **Layouts:** US, US International, UK, German, Swiss German, French, Spanish, Italian, Swedish / Finnish, Norwegian and Danish. Pick the
  one your computer uses, or some characters come out wrong.

### Spelling suggestions

English only, and on at first with the UK and US layouts.

- After a word that looks mistyped, the likely one appears next to the text box. Tap it to correct the word. Nothing changes by itself.
- Backspace straight after puts your word back.
- Wave a suggestion away twice, and that word isn't questioned again. *Forget* in the settings clears these words.
- It stays quiet for names, numbers and other languages. With the helper, also in password fields, terminals and code editors.
- It can't notice a mistake that is a word itself, such as "form" for "from".

### Settings

Hold *Type* and choose *Settings*. They are kept when you update.

| Setting | What it does |
|---|---|
| Theme, touch effects | How it looks. The remote's own keyboard keeps its look |
| Pointer speed | Five steps. Also there when you hold *Pointer* |
| Slow aiming | Slows the pointer down for small targets |
| Hold gestures | How long to hold: short 0.4 s, normal 0.55 s, long 0.8 s. *Off* switches right-click and drag by holding off |
| Click buttons | Click, click with left and right swapped, or scroll and zoom. In full screen |
| Start in mode | The mode it opens with |
| Scrolling | Speed, direction, gliding on after a flick, and where the strip is |
| Connection | Bluetooth or Wi-Fi |
| Keyboard | Which one, the layout, spelling suggestions |
| Shortcuts for | Windows or Mac |
| Quick keys | The extra row of keys, and the copy menu |

*Reset* puts everything back, except the computer and the keyboard layout.

### Wi-Fi

With the helper, the pointer, clicks, scrolling and typing can go over Wi-Fi instead of Bluetooth. The status then says
*PC ready • Wi-Fi*. When Wi-Fi can't do something, Bluetooth takes over, if the PC is paired.
[Bluetooth or Wi-Fi?](SETUP.md#bluetooth-or-wi-fi) compares the two.

### Macs

Untested, so reports are welcome. Choose Mac in the setup for ⌘ shortcuts. The keyboard layouts are the Windows ones: if symbols come out wrong
with a UK layout, pick *British – PC* as the input source on the Mac.

## Limitations

- **One finger at a time.** The remote's screen reports no more, so there is no pinching or two-finger scrolling. Typing very fast with two
  thumbs may lose a letter.
- **Dragging needs the helper.** The remote's Bluetooth can click, but not hold a mouse button.
- **Programs run as administrator,** such as Task Manager, don't accept anything from a normal helper. Bluetooth takes over there, but can't
  drag. [What to do](SETUP.md#programs-run-as-administrator)
- **Over Bluetooth, only characters on your keyboard layout** can be typed. Others are skipped, and the page says how many.
- **The remote's own keyboard can't open by itself.** It needs a tap or a button.

## Troubleshooting

### Setting up

- **"Pair your computer first":** the remote knows no Bluetooth computer yet. [Pair it](SETUP.md#pair-the-pc-over-bluetooth), or go on
  with Wi-Fi only.
- **"API key not accepted":** run the setup again and enter the PIN.

### Connection

- **The pad is red.** The line at the top says what is missing. It reconnects by itself, usually within a second or two after the remote wakes up.
- **"No Wi-Fi link, using Bluetooth".** Run the helper's `Install.cmd` again and allow Wi-Fi. Enter the helper code from the last page of the
  setup if it asks. On a guest network, the PC and the remote may not see each other.
- **"Windows blocks this over Wi-Fi",** or the pointer stops when Task Manager is in front: a program run as administrator.
  [What to do](SETUP.md#programs-run-as-administrator)
- **The PC doesn't wake up.** [What to check](SETUP.md#the-pc-doesnt-wake-up)

### Pointer and dragging

- **Small things are hard to hit.** Set *Slow aiming* to *Normal*. If the pointer then feels slow, use *Light*, or switch off
  *Enhance pointer precision* in Windows.
- **The pointer jumps about.** Restart the remote.
- **Dragging doesn't work.** Check at the bottom of the settings that the PC helper is connected. If not, run `Install.cmd` again.

### Typing

- **Wrong characters.** Pick the layout your computer uses: *Settings > Keyboard*.
- **No type bar or keyboard after clicking into text.** Check that the PC helper is connected, as above. For the sideways keyboard, also switch on
  *Open by itself when I click into text*.

### The log

The entity *PC Trackpad log* shows the newest events. It helps a lot in a report. It never holds what you type, but it does name apps and
text fields, so look through it before you share it.

## How it works

```
finger on the web view ──WebSocket──▶ integration (on the remote) ──Core REST API──▶ Bluetooth ──▶ PC
                                                                  └──encrypted, over Wi-Fi──▶ PC helper
```

- **The page** runs in the remote's web view and talks to the integration on port 10778. Every request needs a random cookie, so other devices
  on your network can't use it.
- **Movement** is added up and sent one request at a time, so a slow one never causes a queue.
- **Over Bluetooth,** the integration sends commands such as `MOUSE_X_5+MOUSE_Y_2`, `MOUSE_BTN_1` or `LSHIFT+KEY_A` with `remote.send_cmd`.
  These are key positions, which is why the keyboard layout matters.
- **Over Wi-Fi,** the helper types the characters themselves, and scrolls in finer steps than a mouse wheel's.
