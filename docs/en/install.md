<p align="center">
  <a href="../zh-CN/install.md">中文（简体）</a> |
  <a href="../en/install.md">English</a> |
  <a href="../fr/install.md">Français</a> |
  <a href="../de/install.md">Deutsch</a> |
  <a href="../id/install.md">Bahasa Indonesia</a> |
  <a href="../ja/install.md">日本語</a> |
  <a href="../ko/install.md">한국어</a> |
  <a href="../pt/install.md">Português</a> |
  <a href="../ru/install.md">Русский</a> |
  <a href="../es/install.md">Español</a>
</p>

[← Comedy Harness](../../README.md) · [All pages](README.md)

# Install and start

How to start Comedy Harness (desktop app, browser version or terminal), build it yourself, use the installers, and move your chats to another device.

**On this page:** [Start it](#start-it) · [Rebuilding the desktop app](#rebuilding-the-desktop-app) · [Building and using the installers](#building-and-using-the-installers) · [Moving to another device](#moving-to-another-device) · [Where things live](#where-things-live)

<a id="start-it"></a>

## Start it

**Desktop app (Windows):** open `dist/Comedy Harness-win32-x64/Comedy Harness.exe`. The whole `Comedy Harness-win32-x64` folder is portable: copy it anywhere, or onto a USB stick, and pin the `.exe` to Start or the taskbar. It doesn't need Node.js.

**One launcher:** double-click **`Comedy Harness.cmd`**. It opens the desktop app when it's built, otherwise the browser version (`node server.js` on http://127.0.0.1:7777, needs only Node.js 20+).

**Terminal CLI (built in):** click the `>_` button at the bottom of the sidebar or type `/cli` to open it in its own window, working on the same chats and settings as the app. From a terminal: `"Comedy Harness.cmd" cli` for the interactive chat, or any CLI command such as `"Comedy Harness.cmd" run "prompt"`, `projects`, `skills`, `fetch <url>`, `rea <file>`, `serve`, `--help`.

**Links in prompts:** paste a link with your question (`https://site.org What is this?`) and the agent opens it first and answers from the page, with any model. Links you type turn red, like links in answers, once they're confirmed to point at a real site.

**Updating:** when GitHub has a newer release than your copy and every check on it is green, an **Update** button shows left of Focus mode (and the CLI's banner says `Update Now (run 'comedy upgrade' to update version)`). Changes on the `main` branch that aren't in a release yet show nothing. The button brings the source folder to that release, rebuilds the desktop app and opens it again. `update.bat` alone refreshes packages and rebuilds without pulling; `update.bat pull` gets the end of `main` first.

**After an update** Comedy Harness opens again by itself, on Windows, macOS and Linux. If the update fails, the version you had opens instead. An installed copy downloads the new release, checks it, puts it in place and opens again; a copy it can't write to (a system package, an AppImage) tells you where the file is.

**Loading screen:** while the app opens, it checks that your settings, chats, models, tools and internet connection are there and work. **Skip** (or Esc) closes it at once; turn it off in **Settings → General**.

The desktop and browser apps keep separate chat folders (see below). When the desktop app starts, it merges in chats from the browser version's `data/` folder (newer copies win), so chats made in either one show up in the app. Chats are saved while a reply is still streaming and again when the window closes, so a crash or sudden close loses at most a couple of seconds. A chat that was closed in the middle of a reply says so when you open it again ("This reply stopped when Comedy Harness closed. Send “continue” to let it go on.").

<a id="rebuilding-the-desktop-app"></a>

## Rebuilding the desktop app

```bash
npm install
npm run icon
npm run package
```

`npm install` downloads Electron (about 110 MB) and Electron Packager. The browser version needs neither. Run `npm run app` to start the desktop app from source without packaging it.

`npm run package` also sets the app's Electron fuses (`scripts/fuses.mjs`: no running as plain Node, no `NODE_OPTIONS` or inspector flags, cookies encrypted, the app only from its `app.asar`). `npm run package:linux` builds the Linux app on any PC. `npm run package:mac` needs a Mac, or Windows with Developer Mode or administrator rights (the macOS app contains symbolic links, which Windows only lets those make).

<a id="building-and-using-the-installers"></a>

## Building and using the installers

Each OS has an optional standalone installer script under `scripts/installer/` that uses only tools the OS already ships (no NSIS, WiX, Inno Setup or `appimagetool` download). They take an already-packaged app folder (`--app <dir>`, `--out <dir>`) and never run `electron-packager` themselves.

- **Windows:** `npm run installer` builds `dist/Comedy Harness Setup <version>.exe` with Windows' built-in IExpress. It installs per-user into `%LOCALAPPDATA%\Programs\Comedy Harness` (no administrator prompt), adds a Start Menu shortcut (optional Desktop shortcut) and an **Apps & Features** entry, and writes `uninstall.cmd`. Running setup again over an existing install updates it in place. Uninstalling removes the app, shortcuts and registry entry while keeping your chats and settings (`%APPDATA%\Comedy Harness`) unless you type `YES` interactively. For silent or scripted runs: `"Comedy Harness Setup <version>.exe" /Q` (default folder) or `/Q /C:"cmd /c .\install.cmd /S '/D=<dir>' '/NAME=<name>'"` (also supports `/DESKTOP`, `/NODESKTOP`, `/NOSHORTCUTS`, `/NOREGISTRY`), and `"<dir>\uninstall.cmd" /S`.
- **macOS:** `npm run installer:mac` (run on macOS) builds `dist/Comedy Harness-<version>-x64.dmg` and `dist/Comedy Harness-<version>-arm64.dmg` with `hdiutil`, containing `Comedy Harness.app` and an `/Applications` link. Open the `.dmg` and drag the app into Applications.
- **Linux:** `npm run installer:linux` (run on Linux) builds a Debian/Ubuntu `.deb` (`dpkg-deb`: installs to `/opt/comedy-harness/`, `/usr/bin/comedy-harness` launcher with core dumps disabled via `ulimit`, `.desktop` entry, hicolor icon, and a `postinst` script setting `chrome-sandbox` to `root:4755`) and a per-user `.tar.gz` with `install.sh` / `uninstall.sh` (`~/.local/opt/comedy-harness`, `~/.local/bin`, `~/.local/share/applications`, icons — no root needed; on Ubuntu 24.04+ see the `chrome-sandbox` note printed by `install.sh`). AppImage is not built because it needs a downloaded `appimagetool`.
- **Updates:** GitHub Releases publish both the portable `.zip` archives (which the built-in self-updater prefers) and the installers above, along with `SHA256SUMS`.

<a id="moving-to-another-device"></a>

## Moving to another device

1. **⇅ Import / Export → Export → All chats** saves `comedy-harness-export-YYYY-MM-DD.json`.
2. Copy that file to the other device (USB, email, cloud drive…).
3. On the other device: **⇅ Import / Export → Import**, then drop the file in.

Importing never deletes anything. If a chat exists on both devices, the newer copy wins. If a chat's working folder doesn't exist on the new device, the folder chip turns yellow; click it to choose another folder.

<a id="where-things-live"></a>

## Where things live

- **Desktop app:** `%APPDATA%\Comedy Harness\data\`
- **Browser version:** `data/` next to `server.js`

Each data folder holds:

- `sessions/*.json`: one file per chat (the app's and the terminal CLI's)
- `checkpoints/<chat>/`: copies of files before the AI changed them (for Revert and `/rewind`)
- `settings.json`: settings, including your API keys (they stay on this computer, encrypted with your Windows account). Older single DeepSeek keys are moved into the new key list automatically

The desktop app's window keeps working on another port if 7778 is busy. Its developer tools open with F12, and Ctrl+R reloads it.

Set `COMEDY_DATA` to keep data elsewhere, or `COMEDY_PORT` to change the port.

---

[All pages](README.md) · [Features](features.md) →
