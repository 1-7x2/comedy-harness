---
name: update-and-installer
description: Finish every app you build with update.bat (one double-click updates everything) and a setup installer, using package_app; how to fill it in for web, Node, Electron, Python, .NET, Go and Rust apps, test it, and keep it working.
autoinvoke: true
---

# update.bat and the installer

Every app built in Comedy Harness ships ready to use. When you finish building an app (a program, game, tool, website, desktop or command-line app), it gets two things in its folder:

1. **`update.bat`**, named exactly that. The user double-clicks it and everything is up to date:
   1. closes the app if it is running (when it has an .exe),
   2. gets the latest code with `git pull` (only when the folder is a git repository with a remote branch; otherwise it says "skipped"),
   3. updates the dependencies (`npm install` / `npm update`, `pip install --upgrade -r requirements.txt`, ...),
   4. rebuilds the app into `build\app`,
   5. rebuilds the installer, says where it is, and waits for a key press.
   `update.bat nopause` does the same without waiting at the end (use that from `run_command`).
2. **A setup installer**, `installer\<App>-Setup-<version>.exe`. It installs for the current user (no admin) into `%LOCALAPPDATA%\Programs\<App>`, adds a Start menu shortcut, a desktop shortcut, and an entry in Settings > Apps so it can be uninstalled. It is made with IExpress, which is part of Windows: nothing to download.

## How

1. Build the app and check it runs (skill `run-and-verify`).
2. Call `package_app`:
   - `name`: the app's name as the user sees it ("Tip Calculator"). Letters, numbers, spaces, `.`, `_` and `-` only.
   - `folder`: the app's folder, relative to the working folder.
   - `launch`: what the Start menu shortcut opens, as a path inside what gets installed. `launch`, `output` and `files` are all paths inside the app folder: for an app in `pomo`, write `index.html`, not `pomo/index.html`.
   - `update` / `build`: the commands that update the dependencies and build the app (see below). Put `call` before `npm` and `npx`, or the batch file stops after them.
   - `output`: the build output folder to install, when the app has one. Without it the app folder itself is installed (without `.git`, `build`, `dist`, `installer`, virtual environments, logs and `.env` files). If the folder holds other things that are not part of the app, list the app's files in `files` instead, or build the app in its own folder.
   - `exe`: the app's .exe, so update.bat and the installer can close it first.
   - `version`: defaults to package.json's version, or 1.0.0.
3. Run `update.bat nopause` in that folder with `run_command`. Commands that download (npm install, pip install, git pull) ask the user first; never get around that.
4. Check that `installer\<App>-Setup-<version>.exe` is there. `package_app` only writes the scripts; the setup file exists once update.bat has run, so never tell the user about it before that. If update.bat failed, read its output, fix the cause, and run it again. To change the commands, call `package_app` again with `overwrite: true` (read the current update.bat first, in case the user changed it by hand).
5. In your summary, tell the user: double-click `update.bat` to update everything, and where the setup file is. Windows may show "Windows protected your PC" for a new unsigned setup file: More info > Run anyway.

## What to pass, by kind of app

| App | update | build | launch / output |
|---|---|---|---|
| HTML, CSS and JavaScript | (none) | (none) | launch `index.html` |
| Node.js script, CLI or server | default from package.json (npm install + npm update) | default: `call npm run build` if package.json has it | launch the main file, e.g. `index.js` (the PC needs Node.js; the installer warns if it is missing) |
| Electron | default from package.json | a packager, e.g. `call npx @electron/packager . "My App" --out=dist --overwrite` (downloads Electron: ask the user first) | output `dist/My App-win32-x64`, launch `My App.exe`, exe `My App.exe` |
| Python | `python -m pip install --upgrade -r requirements.txt` | (none), or PyInstaller: `pyinstaller --noconfirm --windowed --name "My App" main.py` (a download: ask first) | launch `main.py` (pythonw for windowed apps: `main.pyw`), or output `dist/My App` with launch and exe `My App.exe` |
| .NET | (none) | `dotnet publish -c Release -r win-x64 --self-contained -o publish` | output `publish`, launch and exe `MyApp.exe` |
| Go | (none) | `go build -o myapp.exe` | files `["myapp.exe"]`, launch and exe `myapp.exe` |
| Rust | (none) | `cargo build --release` | files `["target/release/myapp.exe"]`, launch `target/release/myapp.exe`, exe `myapp.exe` (not the whole `target/release` folder: it holds the build cache) |

## When the app changes later

Keep update.bat and the installer working. A new dependency file, a new build step or a renamed main file means calling `package_app` again with `overwrite: true`. A new version: pass `version`. Run `update.bat nopause` again after the change.

In a git repository, add `build/` and `installer/*.exe` to `.gitignore`: the setup file is made by update.bat, it does not belong in the repository.

## Writing update.bat by hand

Only when `package_app` cannot describe the app (several apps in one repository, an unusual build tool). Keep the same steps and messages, and:
- Windows line endings (the file tools do this for .bat and .cmd files).
- `@echo off`, `setlocal`, `cd /d "%~dp0"` at the top.
- `call` before npm, npx, yarn and other .cmd tools; `if errorlevel 1 goto :fail` after each step that can fail.
- `pause` at the end unless the first argument is `nopause`: `if "%~1"=="" pause`.
- No `%`, `!`, `^`, `&`, `|`, `<`, `>` or quotes in names and paths.

## Skip it

For small edits to something that is not an app, one-off scripts, libraries and packages that other code imports, or when the user says no installer. On macOS and Linux, write `update.sh` instead (same steps, `#!/usr/bin/env bash`, `set -e`, `chmod +x update.sh`); there is no setup .exe there.
