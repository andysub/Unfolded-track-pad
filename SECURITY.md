# Security

What you trust when you install this, and what it can do.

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
- **The PC helper opens one connection to the remote**, and nothing listens on the PC. Everything on it is encrypted (AES-256) and signed,
  with a key that is part of the helper code and never sent. So nobody else on your network can read it, change it or pretend to be the
  remote. Whoever has the helper code could, so don't share it.
- **What the helper tells the remote:** which app and field has the focus (never what you type), whether the pointer is in that field after
  a click from the remote, the names of the apps you can open, and the address of the network card, to wake the PC.
- **What the remote can ask of it:** hold or release the left or right mouse button, show the ring, open an app from that list, and put the PC
  to sleep. It can't send a path or a command, and apps never get the helper's administrator rights. The helper lets go of the button
  by itself after 4 seconds without word from the remote.
- **Moving the pointer and typing over Wi-Fi** is off until you allow it when installing the helper. `Install.cmd -NoWifi` stops it again.
- **With administrator rights** (`Install-Admin.cmd`, your choice) the helper can also control programs run as administrator, so whoever has the
  helper code could too. In return its script and settings are kept where only administrators can change them.
- **Helpers from before 1.24** sent focus reports, dragging and app requests unencrypted, with a token. The integration still answers them,
  so that an update doesn't break anything, but only until a new helper has connected once. So update the helper too.
- **The log** (*PC Trackpad log* sensor) includes names of apps and fields. Look through it before you share it.
- **Port 10778** on the remote serves the trackpad page and that connection. Never open it to the internet.
- **Spelling suggestions** are worked out on the remote. Words you wave away twice are remembered there, but only while
  the helper confirms that it isn't a password field, and never written to the log. The settings
  clear them.
- Nothing is sent to the internet.

## Reporting a problem

Please open an [issue](https://github.com/andysub/Unfolded-track-pad/issues). If it could harm others, only say that you found something and how to
reach you, without the details.
