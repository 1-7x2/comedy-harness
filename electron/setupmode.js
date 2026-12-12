// The setup and the uninstaller in a window of their own (electron/main.js starts this instead of the app with
// --setup or --uninstall). The page is public/setup.html, the work lib/setup/index.js. It runs on its own small local
// server, without the app's server (no Ollama start, no sweeps), and with a throwaway profile folder, so it never gets
// in the way of a Comedy Harness that is already open, and the uninstaller can delete the real one.
//   --setup       from the Windows setup (install.ps1 passes CH_SETUP_PS1, CH_SETUP_ZIP, CH_SETUP_FILE), the Linux
//                 install.sh (CH_SETUP_SH), or the macOS app opened from its disk image
//   --uninstall   from Installed apps (the setup's UninstallString), or Settings → Uninstall
import { app, BrowserWindow, Menu, dialog, nativeTheme, shell } from 'electron';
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
// The page's files: nothing else is served.
const FILES = /^\/(setup\.html|setup\.css|setup\.js|setupguides\.js|i18n\.js|icon\.png|i18n\/[a-zA-Z-]+\.json)$/;
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.png': 'image/png' };

export async function runSetupMode(mode) {
  // The real data folder (the app's), before the profile folder is moved aside.
  const dataDir = process.env.COMEDY_DATA || path.join(app.getPath('appData'), 'Comedy Harness', 'data');
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), `comedy-${mode}-`));
  app.setPath('userData', profile);
  const appDir = app.isPackaged ? (process.platform === 'darwin' ? path.resolve(process.execPath, '..', '..', '..') : path.dirname(process.execPath)) : '';
  await app.whenReady();
  nativeTheme.themeSource = 'dark';
  Menu.setApplicationMenu(null);
  let stamp = {}; try { stamp = JSON.parse(fs.readFileSync(path.join(ROOT, 'build', 'version.json'), 'utf8')); } catch { /* from source */ }
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const { createSetup, uiText } = await import('../lib/setup/index.js');
  const { setupTemps } = await import('../lib/setup/apps.js');
  const { setToolsHome, offerOwnNode } = await import('../lib/toolhome.js');
  setToolsHome(dataDir);
  offerOwnNode();
  const { startFinish, startFinishSoon } = await import('../lib/setup/uninstall.js');
  let cleaned = false; // cleanup() ran (it can run before this function has got to its end: a window closed while loading)
  let finishing = false; // the uninstaller's clean-up script, which deletes the profile folder too, has been started
  let win = null;
  const token = crypto.randomBytes(18).toString('hex');
  const env = process.env;
  // Started by the Linux install.sh: a window closed before the app's files are in place ends with code 3, so the script
  // says nothing was installed instead of ending as if it was.
  const fromInstallSh = !!env.CH_SETUP_SH && mode !== 'uninstall';
  function quit() { if (fromInstallSh && !handle.filesDone()) { cleanup(); app.exit(3); } else app.quit(); }
  const handle = createSetup({
    dataDir, mode: mode === 'uninstall' ? 'uninstall' : (env.CH_SETUP_PS1 || env.CH_SETUP_SH || (process.platform === 'darwin' && /^\/Volumes\//.test(appDir)) ? 'install' : 'app'),
    root: ROOT, version: stamp.version || pkg.version, appDir: mode === 'uninstall' ? appDir : '', userData: path.join(app.getPath('appData'), 'Comedy Harness'),
    installer: { ps1: env.CH_SETUP_PS1 || '', zip: env.CH_SETUP_ZIP || '', sh: env.CH_SETUP_SH || '', prefix: env.CH_SETUP_SH && env.CH_SETUP_PREFIX ? path.resolve(env.CH_SETUP_PREFIX) : '', setupFile: env.CH_SETUP_FILE || '' },
    alsoDelete: [profile],
    startFinish: (paths, o) => { finishing = true; return startFinishSoon(paths, o); },
    // Start at login is the app's own login item on macOS: only the app can take it back (lib/setup/uninstall.js).
    loginItem: () => { const on = !!app.getLoginItemSettings().openAtLogin; if (on) app.setLoginItemSettings({ openAtLogin: false }); return on; },
    pickFolder: async (start) => { const r = await dialog.showOpenDialog(win, { defaultPath: start || undefined, properties: ['openDirectory', 'createDirectory'] }); return r.canceled ? '' : r.filePaths[0] || ''; },
    sandbox: async (data) => (await import('../lib/sandbox.js')).uninstallSandbox(data),
    finish: ({ launch, record }) => {
      if (launch && record?.installDir) {
        // Linux: the launcher install.sh wrote, in <prefix>/bin beside <prefix>/opt/comedy-harness.
        const exe = process.platform === 'win32' ? path.join(record.installDir, 'Comedy Harness.exe') : process.platform === 'darwin' ? record.installDir : path.join(record.installDir, '..', '..', 'bin', 'comedy-harness');
        const c = process.platform === 'darwin' ? spawn('open', ['-n', exe], { detached: true, stdio: 'ignore' }) : spawn(exe, [], { detached: true, stdio: 'ignore', cwd: path.dirname(exe) });
        c.on('error', () => {}); c.unref();
      }
      setTimeout(quit, 300);
    },
  });
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    try {
      if (url.pathname.startsWith('/api/')) {
        if (req.headers['x-setup'] !== token) { res.writeHead(403); res.end(); return; }
        if (await handle(req, res, url) === false) { res.writeHead(404); res.end(); }
        return;
      }
      const rel = url.pathname === '/' ? '/setup.html' : url.pathname;
      if (!FILES.test(rel) || req.method !== 'GET') { res.writeHead(404); res.end(); return; }
      const data = fs.readFileSync(path.join(PUBLIC, rel));
      res.writeHead(200, { 'content-type': TYPES[path.extname(rel)] || 'application/octet-stream', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff',
        ...(rel.endsWith('.html') ? { 'content-security-policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'" } : {}) });
      res.end(data);
    } catch (e) { if (!res.headersSent) { res.writeHead(500); res.end(String(e.message)); } }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  app.on('window-all-closed', quit);
  app.on('will-quit', cleanup);
  win = new BrowserWindow({
    width: 980, height: 700, minWidth: 760, minHeight: 560, title: uiText(dataDir, mode === 'uninstall' ? 'Uninstall Comedy Harness' : 'Comedy Harness Setup'),
    icon: path.join(ROOT, 'build', 'icon.png'), backgroundColor: '#1f1f1f', autoHideMenuBar: true, show: false,
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  win.once('ready-to-show', () => win.show());
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//i.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith(base)) { e.preventDefault(); if (/^https:\/\//i.test(url)) shell.openExternal(url); } });
  win.on('closed', () => { win = null; quit(); });
  await win.loadURL(`${base}/setup.html?in=${mode === 'uninstall' ? 'uninstall' : 'setup'}#${token}`);
  // The profile folder, and what is left of a download the window was closed in the middle of: deleted now, or, while
  // something still holds their files, by a small script once this has ended. (The uninstaller's own script, once
  // started, takes the profile folder with it.)
  function cleanup() {
    if (cleaned) return;
    cleaned = true;
    server.close();
    const left = [...(finishing ? [] : [profile]), ...setupTemps];
    for (const p of left) { try { fs.rmSync(p, { recursive: true, force: true }); } catch { /* in use */ } }
    const still = left.filter((p) => fs.existsSync(p));
    if (still.length) { try { startFinish(still, { appDir: '' }); } catch { /* the temp folder */ } }
  }
}
