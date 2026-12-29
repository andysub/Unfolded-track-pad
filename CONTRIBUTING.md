# Working on PC Trackpad

Bug reports, ideas and pull requests are welcome. This page is the map: how to run it, where things live, and the few rules
the code keeps.

## Run it

```
npm install
npm run build     # makes uc-intg-pc-trackpad-<version>.tar.gz, the file the remote installs
npm install       # again: the build removes the tools that the tests need
npm test          # about 9 minutes; needs Chrome (set CHROME=/path/to/chrome if it isn't found)
npm run lint      # names that don't exist, things that are never used
npm run format    # Prettier; "npm run format:check" is what GitHub runs
```

You don't need a remote for most work. The tests start the integration against a stand-in for the remote (`test/helpers.js`)
and drive the real page in Chrome. To look at the page by hand, start `node src/driver.js` with `UC_CONFIG_HOME` set to an
empty folder and open `http://localhost:10778/` (the panel) or `/type` (full screen); the tests show how to get the cookie.

What no test can tell you is how it feels on the remote's screen. If you change gestures or timings, say in the pull request
whether you tried it on a real remote.

## Where things live

The integration (Node, runs on the remote):

| File | What it does |
|---|---|
| `src/driver.js` | Start-up: puts the parts together |
| `src/page-server.js` | Serves the trackpad page, and does what it asks for |
| `src/hid.js` | Sends movement, clicks and keys, over Bluetooth or through the PC helper |
| `src/input.js` | Key combinations, text, clicks with keys held, the web search |
| `src/helper.js`, `src/wifi.js` | The PC helper: what is said between the two, and the encrypted connection |
| `src/drag.js` | Holding a mouse button, and the ring round the pointer |
| `src/setup.js` | The setup screens in the web configurator |
| `src/pages.js` | Everything that changes the user's activities: the trackpad page, its icons, the buttons |
| `src/buttons.js` | The *PC Buttons* entity, and how a press reaches the open page exactly once |
| `src/actions.js` | The list of things a button can do, and their keys on Windows, Mac and Linux |
| `src/pc.js` | Opening apps, sleep and wake |
| `src/keymap.js` | Which keys make which character, per keyboard layout |
| `src/views.js`, `src/slider.js` | The web views and the log sensor; the touch slider as a scroll wheel |
| `src/remote-api.js` | Calls to the remote's own API |
| `src/options.js` | Every setting and its choices; the first choice is the default |
| `src/config.js`, `src/log.js` | What is saved, and the log |
| `src/spelling.js`, `src/suggest.js` | Spelling suggestions: when to offer them, and which |
| `src/health.js` | Battery and temperature, for the log |
| `src/clients.js`, `src/api.js` | The open pages; the connection to the remote |

The page (runs in the remote's web view):

| File | What it does |
|---|---|
| `src/public/index.html`, `style.css` | Markup and looks, themes included |
| `src/public/app/01-link.js` … `13-keylog.js` | The script, in chapters. Each starts with a line saying what it is for |
| `src/page-script.js` | Joins the chapters into the one script the page loads |

The rest: `tools/` is the helper for the PC (PowerShell), `art/` draws the icons, `icons/` holds them, `test/` the tests,
`docs/DETAILS.md` the long description.

## Things to know before changing something

- **The page's chapters share one scope.** They are joined in the order of their numbers and wrapped in one function, so a
  chapter can use what an earlier one defined, and nothing leaks to `window`. A new chapter is a new numbered file; no list to
  update. `npm run lint` checks the joined script, so a name that doesn't exist anywhere is caught.
- **Two pages, one script.** `/` is the panel on a normal page of an activity, `/type` is full screen (`FULL` in the script,
  `body.full` in the style). The remote only shows its own keyboard in full screen.
- **The web view is WPE WebKit, 480 px wide, and old.** No vibration, no sound, and a field focused by script doesn't open the
  keyboard. Labels may only use characters the remote's font has; a test checks that.
- **On a normal page the remote keeps its buttons.** The page isn't told about them, and not when one is let go. That is why
  *PC Buttons* exists, and why a command is first offered to the open page (`offer` / `take` in `src/buttons.js`).
- **Only `src/pages.js` changes the user's activities,** and only what it was asked for: a page it adds itself, icons that are
  its own, buttons the user said yes to. Keep it that way; people's remotes are theirs.
- **Settings:** add one to `src/options.js` and it is saved, sent to the page and shown in the setup. The page's settings
  screen is `11-settings.js`.
- **A new action** for the menus or *PC Buttons* goes in `src/actions.js`, with its keys for all three systems.
- **The helper is versioned separately.** If you change `tools/pc-focus-helper.ps1`, raise its number, so that the page can say
  that the helper needs updating.

## Pull requests

- One subject per pull request, with a test for what changed. `test/page.test.js` has many examples of driving the page;
  `test/setup.test.js` of the setup against the stand-in remote.
- GitHub runs the tests, the format check and the lint, and on Windows checks every character against the real keyboard
  layouts and types into a real window.
- Add a line to `CHANGELOG.md`, in plain words, for anything a user would notice.
- No addresses, keys, codes or names of real devices in code, tests, logs or pictures.
- Versions: `driver.json` holds the number. A release is a tag `v<number>` on `main`; GitHub then builds and attaches the files.
