# PC Trackpad in detail

The [README](../README.md) has the short version.

## Features

- **Three trackpad modes**, switched at the top right and remembered:
  - **Pointer** – slide to move, tap to click, hold for right-click. The faster the finger, the further the pointer goes for the same
    distance; slowly, it moves little, for small targets with *Slow aiming* in the settings (off, light or normal). It starts off: Windows' *Enhance pointer precision*,
    on by default, does the same, and both together are too slow. If you have that off, *Normal* makes small things easier to hit. A tap clicks where the pointer was, even if the finger rolls.
    With the [PC helper](../README.md#optional-pc-helper-windows): hold and let go = right-click, **hold and slide = drag**. Lift your finger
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
- **Settings** – the last button at the top of the full-screen view: theme (Classic, Fire, Miami or Terminal; the remote's own
  keyboard keeps its look), pointer and scroll speed, scroll direction (for the
  strip and CH-hold), hold gestures (short 0.4 s, normal 0.55 s, long 0.8 s, or off:
  then holding never right-clicks, drags or opens the menu, and right-click can be a quick key), the mode it starts in, touch effects, the
  scroll strip left, right or off, the keyboard, its layout and spelling suggestions, and Windows or Mac shortcuts. *Reset* puts everything back
  except the layout and the computer. They are kept by the integration and survive updates.
- **CH+ / CH−** in the full-screen view are the left and right mouse button: press to click, or hold one and slide to drag
  (needs the PC helper; the finger may lift and carry on while the button is held). *Settings* can swap them or give them
  back their old job: hold one while sliding to scroll or zoom, as below.
- **Scroll strip** on the right edge, and with CH set to *Scroll*, **hold CH+ or CH− while sliding** to scroll in any mode
  (full-screen view); a short press scrolls three notches.
- **Zoom without pinching** – with CH set to *Scroll*, hold CH+ or CH− and slide **sideways**: right zooms in, left zooms out
  (Ctrl + / Ctrl − on the PC). Each slide picks scroll or zoom by its first movement.
- **HOME opens the keyboard** (firmware 2.15 or later, full-screen view) – a short press opens the
  remote's keyboard on the type bar, a second press closes it. Press and hold HOME still goes to the
  home screen. The integration checks the firmware and only takes HOME over on 2.15+.
- **Sideways keyboard** (off by default, *Settings > Keyboard > Typing with > Sideways*) – HOME or a tap on the type bar opens a keyboard of
  the integration's own, for a remote turned on its side. *Turn* swaps the side, *Close* or HOME closes it. Letters follow
  the keyboard layout, *&123* has the symbols that layout can type, *Fn* has F1–F12, arrows, Home / End and shortcuts. Ctrl,
  Alt, Win and Shift apply to the next key, also several together; two
  quick taps lock them until the next tap, also for clicks and the d-pad once the keyboard is closed (clicks only over Wi-Fi); Shift twice is caps lock. Backspace and the arrows repeat when
  held. The d-pad turns with it. Suggestions also use where the finger landed. The screen reports one finger at a time, so
  very fast typing with two thumbs may lose a letter; the log counts keys and never holds the text.
  With the PC helper it opens by itself when a click from the trackpad goes into a text field, and closes when you leave the
  field. That is off until you switch it on (*Settings > Keyboard > Open when I click into text*, or hold *Type*). If you close it, it stays closed until you click into a field again.
  Not wanted? Just slide: until you have typed something, that closes it and moves the pointer on.
- **The same on a page and in full screen** – three modes at the top (hold *Pointer* for its speed) and five buttons at the foot. A tap does what the button says.
  Hold it, or press and slide up, and related things appear above it: slide on to one and let go, or let go first and tap one. Things
  one often does twice (Next tab, Undo, Zoom) keep the menu open. A touch beside it closes it and clicks nothing on the PC. *Close app*
  and *Close tab* are only in there, so that a stray thumb can't do it.
- **Which keyboard where** – the sideways keyboard is drawn by the page, so it also works in the panel. The remote's own keyboard only
  comes up in full screen: *Type* goes there, and it closes itself when you press HOME or the PC leaves the text field.
- **Copy menu** – after dragging with the left button, for example over text: Copy, Cut, Paste, Search and History
  (Windows + V, which Windows offers to switch on the first time). It presses shortcuts and never reads the clipboard. *Search*
  copies, opens a tab, pastes and presses Enter; it only shows with a browser in front, and stops if the new tab doesn't take the
  cursor. The menu can't tell a selection from a window that was moved. *Settings > Quick keys* switches it off.
- **Scrolling** – over Wi-Fi in 120ths of a wheel notch, over Bluetooth in whole notches. A few older programs only understand whole
  notches and may scroll oddly. *Glide on after a flick* lets the page run on; the next touch or key on the remote ends it.
- **Wi-Fi** (*Settings > Connection*) – movement, clicks, scrolling and typing go to the PC helper instead of through
  Bluetooth. Characters are typed as themselves, so the layout setting only matters for shortcuts. The status shows
  *PC ready • Wi-Fi* while it is in use. Windows doesn't let the helper type or click on the sign-in screen, in
  administrator prompts and in programs run as administrator. While such a program is in front (Task Manager, say), that goes for
  everything, the pointer too: it all goes over Bluetooth, if the PC is connected, and otherwise the page says so. [Bluetooth or Wi-Fi?](../README.md#bluetooth-or-wi-fi) compares the two. The log has
  the times of both; Bluetooth's end when the remote has accepted the command, Wi-Fi's when the PC has carried it out.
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
- **Quick keys** – a row of six keys of your choice above the buttons, off until you switch it on. *Settings → Quick keys* shows it and changes any of them,
  for example to Undo, Cut, Select all, Find, Save, Play / pause or Task view.
- **Keyboard layouts** – US, US International, UK, German, Swiss German, French (AZERTY), Spanish, Italian,
  Swedish / Finnish, Norwegian and Danish. The Bluetooth link sends key *positions*, so pick the layout Windows
  uses (the button next to Enter in full screen). Every character is checked against Windows' own layouts.
- **Spelling suggestions (English)** – after a word that looks mistyped, the likely one (or two) appears on a button beside the
  text box. Tap it to correct the word; a space is
  added if there is none yet. Backspace straight after puts yours back, and going back to a word offers it again. It stays quiet when two words are
  about as likely, for capitals in the middle of a sentence, for anything with digits, dots or @, when several words
  in a row aren't English, and – with the PC helper – in password fields, terminals and code editors. A word you wave
  away twice isn't questioned again (slips of very common words, like "teh", only if you put yours back and carry on).
  On by default with the UK and US layouts; the switch, and a button to forget
  the learned words, are in the settings. It can't notice a typo that is a word itself
  ("form" for "from").
- **Physical buttons** – the d-pad and OK send arrow keys and Enter to the PC; volume buttons stay with
  your AV receiver.
- **Connection at a glance** – the pad turns red with "Reconnecting…" while it isn't connected, and
  reconnects within a second after the remote wakes up.
- **Macs** (untested) – choose Mac in the setup or settings for ⌘ shortcuts. The layouts are the Windows ones, so on a UK
  Mac pick *British – PC* as the input source if symbols come out wrong.
- Works with any OS that accepts a Bluetooth keyboard/mouse (developed on Windows 11).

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
  button mapping applies. Commands of *PC Buttons* can be put there. `DRAG` takes hold of what is under the pointer;
  slide, then tap or press again to drop it. (A page isn't told when a button is let go, so it can't be hold-to-drag as in full screen.)

## Troubleshooting

- **Setup says "Pair your computer first".** The remote has no Bluetooth device profile yet:
  [pair the PC](../README.md#pair-the-pc-over-bluetooth), then continue the setup. Or go on with Wi-Fi only.
- **It says "No Wi-Fi link, using Bluetooth".** Check that the helper runs and was allowed to use Wi-Fi: run `Install.cmd` again
  with the code from the end of the setup. The log says "another key was refused" when the code is an old one. Guest networks and
  "client isolation" keep the PC and the remote apart.
- **Small things are hard to hit.** Set *Slow aiming* to *Normal* (in the settings, or hold *Pointer*). If the pointer then
  feels slow, Windows' *Enhance pointer precision* is on as well: switch that off, or use *Light*. A lower pointer speed helps too.
- **The pointer stops over Wi-Fi with Task Manager in front.** Windows keeps normal programs out of those run as administrator.
  Update the PC helper: since 1.20 Bluetooth takes over there. Without Bluetooth, install the helper with `Install-Admin.cmd`.
- **"Not possible here over Wi-Fi".** Windows keeps the helper out of this program or screen, and Bluetooth isn't connected.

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
- **Wrong characters on the PC.** Pick the keyboard layout that Windows uses: the button next to Enter in full screen.
- **Dragging doesn't work, or only with the left button.** Download the current helper and open `Install.cmd`
  again; it keeps your settings.
- **No type bar when clicking into a PC text field.** Check that the helper runs (Task Scheduler →
  "PC Trackpad focus helper", or a hidden `powershell.exe` running `pc-focus-helper.ps1`) and that the
  settings are right: run `Install.cmd` again, it checks them.
