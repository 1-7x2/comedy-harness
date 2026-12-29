// Ready-to-ship files for an app the AI built: update.bat (one double-click updates everything) and a Windows
// installer made with IExpress, which is part of Windows, so nothing has to be downloaded.
// The batch and IExpress details are what small models get wrong, so the harness writes them from a tested template
// and the model only says what the app is called, what to update, what to build and what to install.
// Tested on Windows 11 (2026-11-18): built from a folder with spaces, installed, reinstalled and uninstalled cleanly.
// Gotchas the template handles:
//   - IExpress fails on a quoted .sed path, so it is run from inside the folder with a plain file name;
//   - the .sed needs absolute paths, so update.bat writes it fresh on every run;
//   - IExpress packs single files only, so the app goes in as one app.zip that install.cmd unpacks;
//   - the install script is started as .\install.cmd, which works even where Windows doesn't run programs from the
//     current folder by bare name (NoDefaultCurrentDirectoryInExePath);
//   - batch files are written with CRLF line endings and plain ASCII;
//   - uninstall.cmd lives in the folder it deletes, so it hands the deleting to a short-lived copy of cmd.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';

const CRLF = (s) => s.replace(/\r?\n/g, '\r\n');
// Names go into batch files, PowerShell strings and the IExpress file: keep them to plain characters.
const cleanName = (s) => String(s || '').replace(/[^A-Za-z0-9 ._-]/g, '').replace(/\s+/g, ' ').trim().replace(/^[.\s-]+|[.\s]+$/g, '');
const cleanVersion = (s) => String(s || '').replace(/[^0-9A-Za-z.-]/g, '').slice(0, 24);
const winPath = (p) => String(p || '').replace(/\//g, '\\').replace(/^\.\\/, '').replace(/\\+$/, '');
const RUNTIMES = { '.js': 'node', '.mjs': 'node', '.cjs': 'node', '.py': 'python', '.pyw': 'pythonw', '.ps1': 'powershell' };
// Left out of the installer when no output folder or file list is given.
const SKIP_DIRS = ['.git', '.github', '.vscode', '.idea', 'installer', 'build', 'dist', '__pycache__', '.venv', 'venv', 'env', '.pytest_cache', '.next', '.cache', 'coverage'];
const SKIP_FILES = ['update.bat', 'update.sh', '.env', '.env.*', '*.log', '*.pyc', 'Thumbs.db', '.DS_Store', '.gitignore'];

async function readJson(file) {
  try { return JSON.parse((await fsp.readFile(file, 'utf8')).replace(/^\uFEFF/, '')); } catch { return null; }
}
const exists = (p) => { try { fs.accessSync(p); return true; } catch { return false; } };

// What kind of app a folder holds, and the commands that usually update and build it.
export async function detectApp(dir) {
  const pkg = await readJson(path.join(dir, 'package.json'));
  const deps = { ...(pkg?.dependencies || {}), ...(pkg?.devDependencies || {}) };
  const files = (() => { try { return fs.readdirSync(dir); } catch { return []; } })();
  const has = (n) => files.some((f) => f.toLowerCase() === n.toLowerCase());
  const out = { stack: 'files', update: [], build: [], launch: '', runtimeDeps: false, pkg };
  if (pkg) {
    out.stack = deps.electron ? 'electron' : 'node';
    if (Object.keys(deps).length) out.update.push('call npm install --no-audit --no-fund', 'call npm update --no-audit --no-fund');
    if (pkg.scripts?.build) out.build.push('call npm run build');
    out.runtimeDeps = Object.keys(pkg.dependencies || {}).length > 0;
    out.launch = has('index.html') && !pkg.main ? 'index.html' : pkg.main || (has('index.js') ? 'index.js' : '');
  } else if (has('requirements.txt') || has('pyproject.toml') || files.some((f) => /\.pyw?$/i.test(f))) {
    out.stack = 'python';
    if (has('requirements.txt')) out.update.push('python -m pip install --upgrade -r requirements.txt');
    out.launch = ['main.py', 'app.py', 'run.py'].find(has) || files.find((f) => /\.pyw?$/i.test(f)) || '';
  } else if (files.some((f) => /\.(csproj|sln)$/i.test(f))) {
    out.stack = 'dotnet';
  } else if (has('go.mod')) {
    out.stack = 'go';
  } else if (has('Cargo.toml')) {
    out.stack = 'rust';
  } else if (has('index.html')) {
    out.stack = 'web';
    out.launch = 'index.html';
  }
  if (!out.launch) out.launch = files.find((f) => /\.exe$/i.test(f)) || '';
  return out;
}

// Is the app already set up to ship? (update.bat or update.sh, and an installer of some kind)
export async function shipState(dir) {
  const files = (() => { try { return fs.readdirSync(dir); } catch { return []; } })();
  const has = (n) => files.some((f) => f.toLowerCase() === n.toLowerCase());
  const pkg = await readJson(path.join(dir, 'package.json'));
  const installerDir = path.join(dir, 'installer');
  const inInstaller = (() => { try { return fs.readdirSync(installerDir); } catch { return []; } })();
  const hasInstaller = inInstaller.some((f) => /\.(cmd|iss|nsi|sed|wxs|exe|msi)$/i.test(f)) || files.some((f) => /\.(iss|nsi|wxs)$/i.test(f))
    || !!pkg?.build || has('electron-builder.yml') || has('electron-builder.json') || exists(path.join(dir, 'src-tauri', 'tauri.conf.json'));
  // setup: the setup files update.bat has built so far (none until it has been run).
  return { update: has('update.bat') || has('update.sh'), installer: hasInstaller, setup: inInstaller.filter((f) => /\.(exe|msi)$/i.test(f)), files: files.slice(0, 80) };
}

const UPDATE_BAT = String.raw`@echo off
setlocal
title {{APP}} - Update
cd /d "%~dp0"
set "APP={{APP}}"
set "VERSION={{VERSION}}"

echo ==============================================
echo   %APP% - updating everything
echo ==============================================
echo.
{{CLOSE}}
echo [1/4] Getting the latest version...
if not exist ".git" (echo       Not a git repository, skipped.& goto :deps)
where git >nul 2>nul || (echo       Git is not installed, skipped.& goto :deps)
git rev-parse --abbrev-ref --symbolic-full-name "@{u}" >nul 2>nul || (echo       No remote branch to pull from, skipped.& goto :deps)
git pull --ff-only
if errorlevel 1 goto :fail
:deps

echo.
echo [2/4] Updating dependencies...
{{UPDATE}}

echo.
echo [3/4] Building the app...
{{BUILD}}
if exist "build\app" rmdir /s /q "build\app"
mkdir "build\app"
{{COPY}}
copy /y "installer\uninstall.cmd" "build\app\" >nul
if errorlevel 1 goto :fail
{{LAUNCHER}}
echo.
echo [4/4] Building the installer...
call :installer
if errorlevel 1 goto :fail

echo.
echo ==============================================
echo   Done. Everything is up to date.
echo   Installer: installer\%APP%-Setup-%VERSION%.exe
echo ==============================================
if "%~1"=="" pause
exit /b 0

:installer
rem Windows' own IExpress packs app.zip and install.cmd into one setup .exe: nothing to download.
set "STAGE=%~dp0build\setup"
if exist "%STAGE%" rmdir /s /q "%STAGE%"
mkdir "%STAGE%"
set "APP_SRC=%~dp0build\app"
set "APP_ZIP=%STAGE%\app.zip"
powershell -NoProfile -ExecutionPolicy Bypass -Command "Add-Type -AssemblyName System.IO.Compression.FileSystem; [System.IO.Compression.ZipFile]::CreateFromDirectory($env:APP_SRC, $env:APP_ZIP)"
if errorlevel 1 exit /b 1
copy /y "%~dp0installer\install.cmd" "%STAGE%\" >nul
set "OUT=%~dp0installer\%APP%-Setup-%VERSION%.exe"
if exist "%OUT%" del "%OUT%"
> "%STAGE%\setup.sed" (
  echo [Version]
  echo Class=IEXPRESS
  echo SEDVersion=3
  echo [Options]
  echo PackagePurpose=InstallApp
  echo ShowInstallProgramWindow=0
  echo HideExtractAnimation=1
  echo UseLongFileName=1
  echo InsideCompressed=0
  echo CAB_FixedSize=0
  echo CAB_ResvCodeSigning=0
  echo RebootMode=N
  echo InstallPrompt=%%InstallPrompt%%
  echo DisplayLicense=%%DisplayLicense%%
  echo FinishMessage=%%FinishMessage%%
  echo TargetName=%%TargetName%%
  echo FriendlyName=%%FriendlyName%%
  echo AppLaunched=%%AppLaunched%%
  echo PostInstallCmd=%%PostInstallCmd%%
  echo AdminQuietInstCmd=%%AdminQuietInstCmd%%
  echo UserQuietInstCmd=%%UserQuietInstCmd%%
  echo SourceFiles=SourceFiles
  echo [Strings]
  echo InstallPrompt=
  echo DisplayLicense=
  echo FinishMessage=%APP% is installed. Open it from the Start menu.
  echo TargetName=%OUT%
  echo FriendlyName=%APP% Setup
  echo AppLaunched=cmd /c .\install.cmd
  echo PostInstallCmd=^<None^>
  echo AdminQuietInstCmd=cmd /c .\install.cmd
  echo UserQuietInstCmd=cmd /c .\install.cmd
  echo FILE0="app.zip"
  echo FILE1="install.cmd"
  echo [SourceFiles]
  echo SourceFiles0=%STAGE%\
  echo [SourceFiles0]
  echo %%FILE0%%=
  echo %%FILE1%%=
)
rem IExpress cannot read a quoted path, so it runs from inside the folder with a plain file name.
pushd "%STAGE%"
iexpress /N /Q setup.sed
popd
if not exist "%OUT%" exit /b 1
exit /b 0

:fail
echo.
echo *** Update failed. Read the messages above. ***
if "%~1"=="" pause
exit /b 1
`;

const INSTALL_CMD = String.raw`@echo off
setlocal
rem Installs {{APP}} for this Windows user: no admin rights needed.
set "APP={{APP}}"
set "VERSION={{VERSION}}"
set "LAUNCH={{LAUNCH}}"
set "EXE={{EXE}}"
set "RUNTIME={{RUNTIME}}"
set "DESKTOP={{DESKTOP}}"
set "DEST=%LOCALAPPDATA%\Programs\%APP%"

echo Installing %APP% %VERSION%...
if defined EXE taskkill /im "%EXE%" /f >nul 2>&1
if exist "%DEST%" rmdir /s /q "%DEST%"
mkdir "%DEST%" 2>nul
set "APP_ZIP=%~dp0app.zip"
powershell -NoProfile -ExecutionPolicy Bypass -Command "Add-Type -AssemblyName System.IO.Compression.FileSystem; [System.IO.Compression.ZipFile]::ExtractToDirectory($env:APP_ZIP, $env:DEST)"
if errorlevel 1 goto :fail

rem Start menu shortcut, and a desktop one when DESKTOP=1
powershell -NoProfile -ExecutionPolicy Bypass -Command "$w = New-Object -ComObject WScript.Shell; $dirs = @([Environment]::GetFolderPath('Programs')); if ($env:DESKTOP -eq '1') { $dirs += [Environment]::GetFolderPath('Desktop') }; foreach ($d in $dirs) { $l = $w.CreateShortcut((Join-Path $d ($env:APP + '.lnk'))); $l.TargetPath = Join-Path $env:DEST $env:LAUNCH; $l.WorkingDirectory = $env:DEST; $l.Save() }"
if errorlevel 1 goto :fail

rem Listed in Settings, Apps, with an Uninstall button
set "KEY=HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\%APP%"
reg add "%KEY%" /v DisplayName /d "%APP%" /f >nul
reg add "%KEY%" /v DisplayVersion /d "%VERSION%" /f >nul
reg add "%KEY%" /v InstallLocation /d "%DEST%" /f >nul
reg add "%KEY%" /v UninstallString /d "\"%DEST%\uninstall.cmd\"" /f >nul
reg add "%KEY%" /v NoModify /t REG_DWORD /d 1 /f >nul
reg add "%KEY%" /v NoRepair /t REG_DWORD /d 1 /f >nul
if defined EXE reg add "%KEY%" /v DisplayIcon /d "%DEST%\%EXE%" /f >nul
if defined RUNTIME (
  where %RUNTIME% >nul 2>nul || echo Note: %APP% needs %RUNTIME% to run. Install it, then open %APP% from the Start menu.
)
echo %APP% is installed in %DEST%
exit /b 0

:fail
echo Installing %APP% failed.
pause
exit /b 1
`;

const UNINSTALL_CMD = String.raw`@echo off
setlocal
rem Removes {{APP}}: its shortcuts, its entry in Settings, then this folder.
set "APP={{APP}}"
set "EXE={{EXE}}"
if defined EXE taskkill /im "%EXE%" /f >nul 2>&1
powershell -NoProfile -ExecutionPolicy Bypass -Command "foreach ($d in @([Environment]::GetFolderPath('Programs'), [Environment]::GetFolderPath('Desktop'))) { Remove-Item -LiteralPath (Join-Path $d ($env:APP + '.lnk')) -ErrorAction SilentlyContinue }"
reg delete "HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\%APP%" /f >nul 2>&1
echo %APP% was removed.
rem This script lives in the folder it deletes, so the folder goes a moment after the script ends.
cd /d "%TEMP%"
start "" /min cmd /c "ping -n 3 127.0.0.1 >nul & rmdir /s /q "%~dp0""
exit /b 0
`;

const fill = (tpl, vals) => tpl.replace(/\{\{(\w+)\}\}/g, (m, k) => (k in vals ? vals[k] : m));
const step = (cmd) => `${cmd}\r\nif errorlevel 1 goto :fail`;
// Commands the way a batch file needs them. Comment and placeholder lines go ("# install deps here" stops update.bat
// with "'#' is not recognized"), and npm, npx, yarn, pnpm and bun get "call" in front: they are batch files
// themselves, and without "call" update.bat would stop after the first one.
const BATCH_TOOLS = /^(npm|npx|yarn|pnpm|bun|ng|tsc)(\.cmd)?(\s|$)/i;
const cleanCommands = (list) => list.map((c) => String(c).trim())
  .filter((c) => c && !/^(#|\/\/|;|rem\b|::)/i.test(c) && !/^echo\b(?![^\r\n]*[>|])/i.test(c))
  .map((c) => (BATCH_TOOLS.test(c) ? `call ${c}` : c));
const ROBO = '/E /NFL /NDL /NJH /NJS /NP /R:1 /W:1 >nul\r\nif errorlevel 8 goto :fail';

// Writes update.bat, installer\install.cmd and installer\uninstall.cmd for the app in `dir`.
// opts: { name, version, launch, exe, update: [cmd], build: [cmd], output: 'folder', files: ['file or folder'], desktop, overwrite }
// Returns { text, files: [written paths] }.
export async function writeShipFiles(dir, opts = {}) {
  if (process.platform !== 'win32' && !opts.anyPlatform) throw new Error('package_app makes Windows files (update.bat and a setup .exe). On macOS or Linux, write update.sh by hand and use that system\'s packaging (see the update-and-installer skill).');
  let st;
  try { st = await fsp.stat(dir); } catch { throw new Error(`The app folder ${dir} does not exist.`); }
  if (!st.isDirectory()) throw new Error(`${dir} is a file. Give the app's folder.`);
  // No folder given, and what the shortcut opens is not here but in exactly one folder below: that is the app
  // folder (small models often leave out "folder" for an app they just made in "my-app").
  let moved = '';
  const launchName = String(opts.launch || '').replace(/^\.[\\/]/, '');
  if (!opts.folder && launchName && !exists(path.join(dir, launchName))) {
    const subs = (() => { try { return fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory() && !e.name.startsWith('.') && e.name !== 'node_modules'); } catch { return []; } })();
    const hits = subs.filter((e) => exists(path.join(dir, e.name, launchName)));
    if (hits.length === 1) { dir = path.join(dir, hits[0].name); moved = hits[0].name; opts = { ...opts, folder: moved }; }
  }
  const updatePath = path.join(dir, 'update.bat');
  if (exists(updatePath) && !opts.overwrite) {
    throw new Error(`${updatePath} already exists. Read it first. Edit it to keep its own steps, or call package_app again with overwrite: true to replace it and the installer scripts.`);
  }
  const found = await detectApp(dir);
  const app = cleanName(opts.name || found.pkg?.productName || found.pkg?.name || path.basename(dir)) || 'My App';
  const version = cleanVersion(opts.version || found.pkg?.version) || '1.0.0';
  const updates = cleanCommands(Array.isArray(opts.update) ? opts.update : found.update);
  const builds = cleanCommands(Array.isArray(opts.build) ? opts.build : found.build);
  // launch, output and files are inside the app folder. Models often give them from the working folder instead
  // ("pomo/index.html" for the app in "pomo") or as full paths: both become paths inside the app folder.
  const prefix = winPath(opts.folder || '').toLowerCase();
  const inApp = (p) => {
    let f = winPath(p);
    if (f && path.isAbsolute(f)) {
      const rel = path.relative(dir, f);
      if (rel && !rel.startsWith('..') && !path.isAbsolute(rel)) f = rel;
    }
    if (f && prefix && prefix !== '.' && f.toLowerCase().startsWith(`${prefix}\\`) && !exists(path.join(dir, f))) f = f.slice(prefix.length + 1);
    return f;
  };
  let output = opts.output ? inApp(opts.output) : '';
  const files = Array.isArray(opts.files) ? opts.files.map(inApp).filter(Boolean) : [];
  // output is a folder a build makes (dist, publish). Pointing it at the app folder itself means "install the app
  // folder", and an output that is not there and no build to make it, next to a files list, means the files list.
  if (output && (output === '.' || path.resolve(dir, output) === path.resolve(dir) || output.toLowerCase() === prefix)) output = '';
  if (output && !builds.length && files.length && !exists(path.join(dir, output))) output = '';
  const list = output ? [] : files;
  let launch = inApp(opts.launch || found.launch);
  if (!launch) throw new Error('Say what the Start menu shortcut should open: launch, for example "index.html", "My App.exe" or "main.py".');
  if (/[%!^&|<>"]/.test(launch + output + list.join(''))) throw new Error('Paths with % ! ^ & | < > or quotes cannot go in a batch file. Rename the file or folder first.');
  // With no build step to make them, everything named has to be there already, or update.bat fails.
  if (!builds.length) {
    const problems = [];
    if (output && !exists(path.join(dir, output))) problems.push(`output "${output}" is not there (output is the folder a build command makes, like "dist"; leave it out when the app needs no build)`);
    const gone = list.filter((f) => !exists(path.join(dir, f)));
    if (gone.length) problems.push(`files not found: ${gone.join(', ')}`);
    if (!problems.length && !exists(path.join(dir, output, launch))) problems.push(`launch "${launch}" is not in ${output ? `"${output}"` : 'the app folder'}`);
    if (problems.length) throw new Error(`package_app could not use this: ${problems.join('; ')}. The app folder is ${dir}, and launch, files and output are paths inside it (for an app in "pomo": "index.html", not "pomo/index.html"). Fix that and call package_app again (list_dir shows the names). Do not write update.bat by hand.`);
  }

  // What goes into build\app (what the user gets installed)
  let copy;
  if (output) copy = `robocopy "${output}" "build\\app" ${ROBO}`;
  else if (list.length) {
    copy = list.map((f) => {
      let isDir = false;
      try { isDir = fs.statSync(path.join(dir, f)).isDirectory(); } catch { /* checked when update.bat runs */ }
      if (isDir) return `robocopy "${f}" "build\\app\\${f}" ${ROBO}`;
      const parent = path.dirname(f);
      return `${parent !== '.' ? `if not exist "build\\app\\${parent}" mkdir "build\\app\\${parent}"\r\n` : ''}${step(`copy /y "${f}" "build\\app\\${f}" >nul`)}`;
    }).join('\r\n');
  } else {
    const skipDirs = SKIP_DIRS.concat(found.runtimeDeps ? [] : ['node_modules']).map((d) => `"${d}"`).join(' ');
    copy = `robocopy "." "build\\app" /XD ${skipDirs} /XF ${SKIP_FILES.map((f) => `"${f}"`).join(' ')} ${ROBO}`;
  }
  // Scripts get a small launcher, so the shortcut opens something Windows can run.
  const ext = path.extname(launch).toLowerCase();
  const runtime = RUNTIMES[ext] || '';
  let launcher = '';
  let shortcut = launch;
  if (runtime) {
    const run = runtime === 'powershell' ? `powershell -NoProfile -ExecutionPolicy Bypass -File "${launch}" %%*` : `${runtime} "${launch}" %%*`;
    launcher = `> "build\\app\\${app}.cmd" (\r\n  echo @echo off\r\n  echo cd /d "%%~dp0"\r\n  echo ${run}\r\n)\r\n`;
    shortcut = `${app}.cmd`;
  }
  const exe = cleanName(opts.exe || (ext === '.exe' ? path.basename(launch) : '')).replace(/ \.exe$/i, '.exe');
  const close = exe ? [
    `tasklist /fi "imagename eq ${exe}" 2>nul | find /i "${exe}" >nul`,
    'if not errorlevel 1 (',
    '  echo Closing the running %APP%...',
    `  taskkill /im "${exe}" >nul 2>nul`,
    '  ping -n 4 127.0.0.1 >nul',
    `  taskkill /f /im "${exe}" >nul 2>nul`,
    ')',
    '',
  ].join('\r\n') : '';
  const vals = {
    APP: app, VERSION: version, CLOSE: close, LAUNCHER: launcher, COPY: copy, LAUNCH: shortcut, EXE: exe,
    UPDATE: updates.length ? updates.map(step).join('\r\n') : 'echo       Nothing to update.',
    BUILD: builds.length ? builds.map(step).join('\r\n') : 'echo       Nothing to compile.',
    RUNTIME: runtime === 'pythonw' ? 'python' : runtime === 'powershell' ? '' : runtime,
    DESKTOP: opts.desktop === false ? '0' : '1',
  };
  await fsp.mkdir(path.join(dir, 'installer'), { recursive: true });
  const written = [];
  // (beforeWrite: the server keeps a copy of a file it replaces, for rewind.)
  const put = async (file, text) => { if (typeof opts.beforeWrite === 'function') await opts.beforeWrite(file); await fsp.writeFile(file, CRLF(text), 'latin1'); written.push(file); };
  await put(updatePath, fill(UPDATE_BAT, vals));
  await put(path.join(dir, 'installer', 'install.cmd'), fill(INSTALL_CMD, vals));
  await put(path.join(dir, 'installer', 'uninstall.cmd'), fill(UNINSTALL_CMD, vals));

  const downloads = updates.some((c) => /\b(npm|pnpm|yarn|bun)\s+(install|i|add|update|upgrade)\b|\bpip3?\s+install\b|-m\s+pip\s+install\b|\bnpx\s|\b(cargo|go)\s+(get|install|update)\b|\bdotnet\s+restore\b/i.test(c))
    || builds.some((c) => /\bnpx\s|\bnpm\s+(install|i)\b|\bpip3?\s+install\b/i.test(c));
  const what = output ? `everything in ${output}` : list.length ? list.join(', ') : 'the app folder (without .git, build, installer, dist, virtual environments, logs and .env files)';
  const lines = [
    `Wrote update.bat, installer\\install.cmd and installer\\uninstall.cmd in ${dir} for "${app}" ${version}.${moved ? ` (No folder was given; ${launchName} is in "${moved}", so that is the app folder: run update.bat there.)` : ''}`,
    `update.bat (one double-click updates everything): [1] git pull when it is a git repository with a remote; [2] ${updates.length ? updates.join(' && ') : 'no dependencies to update'}; [3] ${builds.length ? `${builds.join(' && ')}, then ` : ''}copies ${what} into build\\app${runtime ? ` and adds "${app}.cmd", which runs ${launch} with ${runtime}` : ''}; [4] builds installer\\${app}-Setup-${version}.exe with Windows' own IExpress (nothing to download). "update.bat nopause" skips the pause at the end.`,
    `The installer puts the app in %LOCALAPPDATA%\\Programs\\${app} (no admin rights), adds a Start menu shortcut${vals.DESKTOP === '1' ? ' and a desktop shortcut' : ''} that opens ${shortcut}, and an Uninstall entry in Settings > Apps.${runtime && runtime !== 'powershell' ? ` The PC it is installed on needs ${runtime === 'node' ? 'Node.js' : 'Python'}; say so to the user, or bundle the app into an .exe first.` : ''}`,
    `Next: build the installer by running exactly this with run_command (it works from any folder): & "${path.join(dir, 'update.bat')}" nopause\nThen check that installer\\${app}-Setup-${version}.exe was made.${downloads ? ' It installs or updates packages, so the user is asked first.' : ''} If it fails, read the output, fix update.bat (or call package_app again with overwrite: true and better commands), and run it again.`,
    'Then tell the user: double-click update.bat any time to update everything, and run the Setup .exe in the installer folder to install the app (Windows may warn that the publisher is unknown, because it is not code-signed). If the project uses git, add build/ and installer/*.exe to .gitignore.',
  ];
  return { text: lines.join('\n'), files: written, app, version };
}
