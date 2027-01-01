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

How to install and start Comedy Harness (desktop app, browser version or terminal), what the setup and the uninstaller do, and how to move your chats to another device.

**Contents:** [Install it](#install-it) · [Start it](#start-it) · [The setup and the uninstaller](#the-setup-and-the-uninstaller) · [Building and using the installers](#building-and-using-the-installers) · [Comedy Chat, the Android app](#comedy-chat-the-android-app) · [Moving to another device](#moving-to-another-device) · [Where things live](#where-things-live)

<a id="install-it"></a>

## Install it

**Windows**, in PowerShell:

```powershell
irm https://raw.githubusercontent.com/1-7x2/comedy-harness/main/install.ps1 | iex
```

**macOS** and **Linux**, in a terminal:

```bash
curl -fsSL https://raw.githubusercontent.com/1-7x2/comedy-harness/main/install.sh | sh
```

It downloads the setup of the newest release, checks it against its SHA-256 and opens it. Run it again any time to get the newest version: your chats and settings stay. The files of each release, portable ones too, are also on [Releases](https://github.com/1-7x2/comedy-harness/releases/latest).

<a id="start-it"></a>

## Start it

**Desktop app:** open **Comedy Harness** from the Start menu or the desktop (Windows), from Applications (macOS) or from your apps (Linux). The portable zip needs no setup: unpack it anywhere, or onto a USB stick, and open `Comedy Harness.exe` in it.

**Browser version:** type `comedy serve` in a terminal and open http://127.0.0.1:7777. It works on the same chats and settings as the app. If Windows keeps that port for itself, it takes a free one, and the terminal shows the address.

**Terminal CLI (built in):** click the `>_` button at the bottom of the sidebar or type `/cli` to open it in its own window, working on the same chats and settings as the app. From a terminal: `comedy` for the interactive chat, or any CLI command such as `comedy run "prompt"`, `projects`, `skills`, `fetch <url>`, `rea <file>`, `serve`, `--help`.

**Links in prompts:** paste a link with your question (`https://site.org What is this?`) and the agent opens it first and answers from the page, with any model. Links you type turn red, like links in answers, once they're confirmed to point at a real site.

**Updating:** when GitHub has a newer release than your copy and every check on it is green, an **Update** button shows left of Focus mode (and the CLI's banner says `Update Now (run 'comedy upgrade' to update version)`). Changes on the `main` branch that aren't in a release yet show nothing.

**After an update** Comedy Harness opens again by itself, on Windows, macOS and Linux. A small window shows what it is doing until the app is open again. If the update fails, the version you had opens instead. An installed copy downloads the new release, checks it, puts it in place and opens again; a copy it can't write to (a system package, an AppImage), or one in a folder that also holds other files, tells you where the file is.

**From the source folder:** on Windows, `update.bat` closes Comedy Harness and builds the app from the code in the folder. Run `git pull` first, or use `update.bat pull` to do both. If Comedy Harness is installed on your PC too, the installed copy gets the new build as well, so the Start menu opens the same version. The installed copy stays as it is when it is newer, when it is open, or when the folder is on a branch other than `main`. On macOS and Linux, build the app with `npm run package:mac` or `npm run package:linux`, then run `node scripts/installer/installed.mjs` to update the installed copy.

**Loading screen:** while the app opens, it checks that your settings, chats, models, tools and internet connection are there and work. **Skip** (or Esc) closes it at once; turn it off in **Settings → General**.

The app, the terminal and the browser version share one folder for chats and settings (see below), so a chat made in one shows up in the others. Chats are saved while a reply is still streaming and again when the window closes, so a crash or sudden close loses at most a couple of seconds. A chat that was closed in the middle of a reply says so when you open it again ("This reply stopped when Comedy Harness closed. Send “continue” to let it go on.").

<a id="the-setup-and-the-uninstaller"></a>

## The setup and the uninstaller

The Windows setup, the macOS app opened from its disk image and on Linux the archive's **Comedy Harness Setup** (or its `install.sh`) open the same setup window (`electron/setupmode.js`, `lib/setup/`). It asks for your language and the folder, then shows a checklist: **Ollama**, **Obsidian**, **Git** and **GitHub CLI**. Each comes from its maker's own release and is checked against the SHA-256 that GitHub lists for it (on Windows also its publisher's signature) before it runs; one that is already on the PC is marked so. Comedy Harness's own tools always come too, into its data folder, so nothing is missing later: Node.js when the PC has none new enough, CodeGraph, RTK, and the language servers and formatters. REA is not in it: the app installs REA by itself when it first starts.

Then come guides for Ollama (starting it, downloading a model, talking to it in a terminal), Obsidian (a vault, folders, notes, Markdown) and GitHub (an account, `gh auth login`, `gh auth setup-git`, your name and email), with the steps for Windows, macOS and Linux. **Settings → General → Setup Guide…** opens a different guide, inside the app: how to use Ollama, Obsidian and GitHub in Comedy Harness (where to click, and questions to try that go straight into the message box), with an **Install** button for a program that isn’t on the PC yet. A copy that had no setup (a portable zip, the `.deb`) shows that guide on its first start. The setup can also put the `comedy` and `gh` commands in your terminal, and an installed app keeps a plain copy of its code in its data folder, so the terminal CLI and the IDE connections work without the source folder.

**Uninstalling** (Installed apps, or **Settings → General → Uninstall Comedy Harness…**) opens the uninstaller window. It removes everything Comedy Harness put on the PC: the app's folder, the setup file it was installed from, the programs it downloaded, its caches, shortcuts and Installed apps entry, start at login, `comedy://` links, its IDE and browser connections and the `comedy` command. What can't be got back once it is deleted is kept unless you untick it: your chats, your settings and keys, the files the AI made for you, your own skills and rules in `~/.comedy`, and unfinished work in its Git worktree copies. Programs the setup installed (Ollama with its models, Obsidian, Git) go only when you tick them; your Obsidian vaults and your projects are never touched. The app's own folder goes a moment after the window closes. A quiet uninstall keeps everything that can't be got back: `"<dir>\Comedy Harness.exe" --uninstall --silent` (an older install also has `"<dir>\uninstall.cmd" /S`).

<a id="building-and-using-the-installers"></a>

## Building and using the installers

Each OS has an optional standalone installer script under `scripts/installer/` that uses only tools the OS already ships (no NSIS, WiX, Inno Setup or `appimagetool` download). They take an already-packaged app folder (`--app <dir>`, `--out <dir>`) and never run `electron-packager` themselves.

- **Windows:** `npm run installer` builds `dist/comedy-harness-<version>-windows-x64.exe`: a small setup program with the app's icon and version, compiled with the C# compiler that comes with Windows (.NET Framework 4), with the packaged app as one zip after it. Opened, it unpacks the app into a temporary folder behind a small window with the app's icon and opens the setup window from there. The setup window puts the app in `%LOCALAPPDATA%\Programs\Comedy Harness` itself (`lib/setup/place.js`, no script, no administrator prompt), with a Start menu shortcut (optional Desktop shortcut) and an **Installed apps** entry. Running a newer setup over an install updates it in place, and every start of the app keeps the version in Installed apps current, also after **Update Now**. For silent or scripted runs: `"comedy-harness-<version>-windows-x64.exe" /S` (where it was installed before, else the default folder), with `/D=<dir>` and `/DESKTOP` or `/NODESKTOP`; `/Q` works too. The quiet uninstall is `"<dir>\Comedy Harness.exe" --uninstall --silent`.
- **macOS:** `npm run installer:mac` (run on macOS) builds `dist/comedy-harness-<version>-macos-x64.dmg` and `dist/comedy-harness-<version>-macos-arm64.dmg` with `hdiutil`, containing `Comedy Harness.app` and an `/Applications` link. Open the `.dmg` and drag the app into Applications. The app and the disk image show the app's icon (`build/icon.icns`, made by `npm run icon`); before, the Mac app had Electron's own.
- **Linux:** `npm run installer:linux` (run on Linux) builds a Debian/Ubuntu `.deb` (`dpkg-deb`: installs to `/opt/comedy-harness/`, `/usr/bin/comedy-harness` launcher with core dumps disabled via `ulimit`, `.desktop` entry, hicolor icon, and a `postinst` script setting `chrome-sandbox` to `root:4755`) and a per-user `.tar.gz` with `install.sh` / `uninstall.sh` (`~/.local/opt/comedy-harness`, `~/.local/bin`, `~/.local/share/applications`, icons; no root needed; on Ubuntu 24.04+ see the `chrome-sandbox` note printed by `install.sh`). In the `.tar.gz`, double-click **Comedy Harness Setup** for the setup window, no terminal needed. The `.deb` carries AppStream data (`/usr/share/metainfo`), so the software installer it opens in shows the app with its name and icon. AppImage is not built because it needs a downloaded `appimagetool`.
- **Updates:** GitHub Releases publish both the portable `.zip` archives (which the built-in self-updater prefers) and the installers above, along with `SHA256SUMS`.

<a id="comedy-chat-the-android-app"></a>

## Comedy Chat, the Android app

Comedy Chat is Comedy Harness on a phone, for chats only (`android/`). `android/README.md` says how it is built and how it works.

- **Get it:** on the phone, open [Releases](https://github.com/1-7x2/comedy-harness/releases/latest), download `comedy-chat-<version>-android.apk` and open the file. Android asks once whether your browser may install apps, because this one doesn’t come from the Play Store. It needs Android 8 or newer. When there is a new version, **Update** shows at the top of the app (`lib/phoneupdate.js`): the app gets it and checks it, Android asks you, and it goes over the old one. The first time, Android also asks whether Comedy Chat may install apps. Your chats stay.
- **What it has:** Chat Mode with a web search that runs on the phone itself, pictures from the web, photos, videos (frame by frame) and files you attach, the Word, Excel and PowerPoint files, pictures and sounds the AI makes, Personalization, Memory, chess and the other commands for chats, in the same ten languages. What needs a PC is left out: folders, commands, computer use, the browser, the other modes, and making videos and 3D.
- **Models:** cloud models work with an API key. Android locks the key on the phone, and it is sent only to that provider. The models on your PC work over the same Wi-Fi, without a key.
- **Connect your PC:** on the PC, turn on Settings → Permissions → **Comedy Chat on Your Phone** (off by default, `lib/phonemodels.js`). On the phone, open Settings → **Your PC**, tap **Find My PC** and enter the 6-digit code, or scan the QR code with the camera. The phone can then use the models on the PC and nothing else: no files, no chats, no commands, and it can’t download or delete a model.
- **Easy on a phone** (`public/phoneways.js`): tap a chat’s name for its menu, with **Find in This Chat** and **Share…**, or **⋮** beside a chat in the sidebar. A swipe opens and closes the sidebar. The camera is beside the **+**, and **Share** in any other app puts text, links, pictures and files into the message box. What the AI makes has **Open**, **Save As…** and **Share…** on its card.
- **While you use it:** the PC has to be on, with Comedy Harness open. The connection is plain HTTP: use it at home, not on public Wi-Fi. An answer goes on while you are in another app, and a notification says when it is done.
- **Your data stays apart:** chats, memory and settings are only on the phone, and removing the app deletes them. **Export All** saves them into one file first. **Import All** opens that file on another phone or in Comedy Harness on a PC, and a file from the PC opens on the phone. The files your chats show come along both ways.

<a id="moving-to-another-device"></a>

## Moving to another device

**Everything at once:** **Export All** in the bar at the top saves one file, `comedy-harness-everything-YYYY-MM-DD.zip`, with your settings and Personalization, memory, chats and their pictures, `Documents\Comedy Harness`, plugins, and your own agents and hooks. If you like, it takes along notes from an Obsidian vault (you pick which) and your API keys, locked with a password. On the other device, whatever system it has, open the file with **Import All**.

Nothing you have there is replaced: a file with the same name is put beside yours as “name (imported)”. Only the settings take the values from the file, and a copy of the ones before stays in the data folder as `settings-before-import.json`. Downloaded tools and models, logs, copies for undo, trusted folders and paired phones are not in the file. Only import a file you made yourself, because it can bring things that run programs (hooks, automations, MCP servers).

**Only chats:**

1. **⇅ Import / Export → Export → All Chats** saves `comedy-harness-export-YYYY-MM-DD.json`.
2. Copy that file to the other device (USB, email, cloud drive…).
3. On the other device: **⇅ Import / Export → Import**, then drop the file in.

Importing never deletes anything. If a chat exists on both devices, the newer copy wins. If a chat's working folder doesn't exist on the new device, the folder chip turns yellow; click it to choose another folder. A chat saved as HTML or Markdown can be imported the same way.

<a id="where-things-live"></a>

## Where things live

- **Windows:** `%APPDATA%\Comedy Harness\data\`
- **macOS:** `~/Library/Application Support/Comedy Harness/data/`
- **Linux:** `~/.config/Comedy Harness/data/`

Each data folder holds:

- `sessions/*.json`: one file per chat (the app's and the terminal CLI's)
- `checkpoints/<chat>/`: copies of files before the AI changed them (for Revert and `/rewind`)
- `settings.json`: settings, including your API keys (stored locally, encrypted with your Windows account). Older single DeepSeek keys are moved into the new key list automatically
- `logs/crash.log`: what stopped the app, the terminal or the browser version, with the time, the version, the system and the place in the code. It comes with the first crash, keys are taken out, and nothing is sent. **Settings → General → Show Crash Log** opens its folder. Comedy Agent has its own in `~/.comedy-agent/logs/`

The desktop app's window keeps working on another port if 7778 is busy. Its developer tools open with F12, and Ctrl+R reloads it.

Set `COMEDY_DATA` to keep data elsewhere, or `COMEDY_PORT` to change the port.

---

[All pages](README.md) · [Features](features.md) →
