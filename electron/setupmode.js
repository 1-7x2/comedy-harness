// The setup and the uninstaller in a window of their own (electron/main.js starts this instead of the app with
// --setup or --uninstall). The page is public/setup.html, the work lib/setup/index.js. It runs on its own small local
// server, without the app's server (no Ollama start, no sweeps), and with a throwaway profile folder, so it never gets
// in the way of a Comedy Harness that is already open, and the uninstaller can delete the real one.
//   --setup       from the Windows setup program (scripts/installer/windows.mjs: it unpacked this app into a temporary
//                 folder and passes CH_SETUP_EXE and CH_SETUP_FILE), the Linux install.sh or archive (CH_SETUP_SH), or
//                 the macOS app opened from its disk image
//   --uninstall   from Installed apps (the setup's UninstallString), or Settings → Uninstall
//   --silent      with either, no window: the setup's /S (with --dir=<folder> and --desktop=0|1), or the Installed apps
//                 entry's quiet uninstall. Ends with 0 when every step was done, else 1.
import { app, BrowserWindow, Menu, dialog, nativeTheme, screen, shell } from 'electron';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(here, '..');
const PUBLIC = path.join(ROOT, 'public');

export async function runSetupMode(mode) {
  // The real data folder (the app's), before the profile folder is moved aside.
  const dataDir = process.env.COMEDY_DATA || path.join(app.getPath('appData'), 'Comedy Harness', 'data');
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), `comedy-${mode}-`));
  app.setPath('userData', profile);
  const appDir = app.isPackaged ? (process.platform === 'darwin' ? path.resolve(process.execPath, '..', '..', '..') : path.dirname(process.execPath)) : '';
  await app.whenReady();
  nativeTheme.themeSource = 'dark';
  Menu.setApplicationMenu(null);
  // The same number the app shows: its build's, or from source its Git release tag (lib/selfupdate.js).
  const version = (await import('../lib/selfupdate.js')).appVersion(ROOT);
  const { createSetup, uiText } = await import('../lib/setup/index.js');
  const { setupTemps } = await import('../lib/setup/apps.js');
  const { setToolsHome, offerOwnNode } = await import('../lib/toolhome.js');
  setToolsHome(dataDir);
  offerOwnNode();
  const { startFinish, startFinishSoon } = await import('../lib/setup/uninstall.js');
  // The page's files, and every module it imports: nothing else is served (lib/setup/page.js).
  const { pageFiles, servePageFile } = await import('../lib/setup/page.js');
  const files = pageFiles(PUBLIC);
  let cleaned = false; // cleanup() ran (it can run before this function has got to its end: a window closed while loading)
  let finishing = false; // the uninstaller's clean-up script, which deletes the profile folder too, has been started
  let win = null;
  let server = null;
  const token = crypto.randomBytes(18).toString('hex');
  const env = process.env;
  // Started by the Linux install.sh: a window closed before the app's files are in place ends with code 3, so the script
  // says nothing was installed instead of ending as if it was.
  const fromInstallSh = !!env.CH_SETUP_SH && mode !== 'uninstall';
  function quit() { if (fromInstallSh && !handle.filesDone()) { cleanup(); app.exit(3); } else app.quit(); }
  const handle = createSetup({
    dataDir, mode: mode === 'uninstall' ? 'uninstall' : (env.CH_SETUP_EXE || env.CH_SETUP_SH || (process.platform === 'darwin' && /^\/Volumes\//.test(appDir)) ? 'install' : 'app'),
    root: ROOT, version, appDir: mode === 'uninstall' ? appDir : '', userData: path.join(app.getPath('appData'), 'Comedy Harness'),
    // app: the app the Windows setup program unpacked, which is this one (lib/setup/place.js copies it into place).
    installer: { app: env.CH_SETUP_EXE && app.isPackaged ? path.dirname(process.execPath) : '', sh: env.CH_SETUP_SH || '', prefix: env.CH_SETUP_SH && env.CH_SETUP_PREFIX ? path.resolve(env.CH_SETUP_PREFIX) : '', setupFile: env.CH_SETUP_FILE || '' },
    alsoDelete: [profile],
    // COMEDY_SETUP_SYSTEM=0 (checks that run the real window): the registry, shortcuts, PATH and the rest stay as they are.
    system: env.COMEDY_SETUP_SYSTEM !== '0',
    // The code tools step runs in a process of its own (lib/setup/toolsapart.js): its checks wait for programs, and
    // waiting here kept this window from answering ("Not responding").
    ensureTools: (dir, o) => import('../lib/setup/toolsapart.js').then((m) => m.ensureToolsApart(dir, o)),
    toolsApart: true,
    startFinish: (paths, o) => { finishing = true; return startFinishSoon(paths, o); },
    // Start at login is the app's own login item on macOS: only the app can take it back (lib/setup/uninstall.js).
    loginItem: () => { const on = !!app.getLoginItemSettings().openAtLogin; if (on) app.setLoginItemSettings({ openAtLogin: false }); return on; },
    // Windows: the Start menu and Desktop shortcuts the setup makes.
    shortcut: (file, o) => shell.writeShortcutLink(file, 'create', o),
    folders: process.platform === 'win32' ? { startMenu: path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs'), desktop: app.getPath('desktop') } : {},
    pickFolder: async (start) => { const r = await dialog.showOpenDialog(win, { defaultPath: start || undefined, properties: ['openDirectory', 'createDirectory'] }); return r.canceled ? '' : r.filePaths[0] || ''; },
    sandbox: async (data) => (await import('../lib/sandbox.js')).uninstallSandbox(data),
    finish: ({ launch, record }) => {
      if (launch && record?.installDir) {
        // Linux: the launcher install.sh wrote, in <prefix>/bin beside <prefix>/opt/comedy-harness.
        const exe = process.platform === 'win32' ? path.join(record.installDir, 'Comedy Harness.exe') : process.platform === 'darwin' ? record.installDir : path.join(record.installDir, '..', '..', 'bin', 'comedy-harness');
        const cleanEnv = { ...process.env };
        for (const k of ['CH_SETUP_EXE', 'CH_SETUP_FILE', 'CH_SETUP_SH', 'CH_SETUP_PREFIX']) delete cleanEnv[k];
        const c = process.platform === 'darwin' ? spawn('open', ['-n', exe], { detached: true, stdio: 'ignore', env: cleanEnv }) : spawn(exe, [], { detached: true, stdio: 'ignore', cwd: path.dirname(exe), env: cleanEnv });
        c.on('error', () => {}); c.unref();
      }
      setTimeout(quit, 300);
    },
  });
  if (process.argv.includes('--silent')) {
    const arg = (name) => { const a = process.argv.find((x) => x.startsWith(`--${name}=`)); return a ? a.slice(name.length + 3) : ''; };
    const r = await handle.quietly({ dir: arg('dir'), desktop: arg('desktop') !== '0' }).catch((e) => ({ ok: false, errors: [e.message] }));
    for (const e of r.errors) console.error(e);
    cleanup();
    app.exit(r.ok ? 0 : 1);
    return;
  }
  server = http.createServer(async (req, res) => {
    try {
      let url;
      try { url = new URL(req.url, 'http://127.0.0.1'); } catch { res.writeHead(400); res.end(); return; }
      if (url.pathname.startsWith('/api/')) {
        if (req.headers['x-setup'] !== token) { res.writeHead(403); res.end(); return; }
        if (await handle(req, res, url) === false) { res.writeHead(404); res.end(); }
        return;
      }
      servePageFile(PUBLIC, files, req, res, url.pathname);
    } catch (e) { if (!res.headersSent) { res.writeHead(500); res.end(String(e.message)); } }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  app.on('window-all-closed', quit);
  app.on('will-quit', cleanup);
  win = new BrowserWindow({
    ...centredOn(980, 700), minWidth: 760, minHeight: 560, title: uiText(dataDir, mode === 'uninstall' ? 'Uninstall Comedy Harness' : 'Comedy Harness Setup'),
    icon: path.join(ROOT, 'build', 'icon.png'), backgroundColor: '#1f1f1f', autoHideMenuBar: true, show: false,
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  win.once('ready-to-show', () => win.show());
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//i.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => {
    let same = false;
    try { same = new URL(url).origin === base; } catch { /* bad url */ }
    if (!same) { e.preventDefault(); if (/^https:\/\//i.test(url)) shell.openExternal(url); }
  });
  win.on('closed', () => { win = null; quit(); });
  await win.loadURL(`${base}/setup.html?in=${mode === 'uninstall' ? 'uninstall' : 'setup'}#${token}`);
  // The profile folder, and what is left of a download the window was closed in the middle of: deleted now, or, while
  // something still holds their files, by a small script once this has ended. (The uninstaller's own script, once
  // started, takes the profile folder with it.)
  // In the middle of the screen the pointer is on (where the setup was opened), on every system.
  function centredOn(width, height) {
    try {
      const a = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
      const w = Math.min(width, a.width); const h = Math.min(height, a.height);
      return { width: w, height: h, x: Math.round(a.x + (a.width - w) / 2), y: Math.round(a.y + (a.height - h) / 2) };
    } catch { return { width, height, center: true }; }
  }
  function cleanup() {
    if (cleaned) return;
    cleaned = true;
    server?.close();
    const left = [...(finishing ? [] : [profile]), ...setupTemps];
    for (const p of left) { try { fs.rmSync(p, { recursive: true, force: true }); } catch { /* in use */ } }
    const still = left.filter((p) => fs.existsSync(p));
    if (still.length) { try { startFinish(still, { appDir: '' }); } catch { /* the temp folder */ } }
  }
}
