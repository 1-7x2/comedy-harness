// The update window on macOS and Linux (lib/updatewindow.js opens it before the app closes): this app started a second time,
// with --update-window=<status file>. It shows the steps that file names until the new version is open. A running program's
// files can be replaced there, so it goes on while its own folder is swapped; it loads everything it needs at the start.
// On Windows a small program of its own does this (lib/smallwindow.js).
import { app, BrowserWindow, Menu, nativeTheme, screen, shell } from 'electron';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

// Where the bar is, secs after a step began: towards the step's end, and never quite there.
export const barAt = ([, from, to, secs], after) => from + (to - from) * (1 - Math.exp(-Math.max(0, after) / secs));
// The last step in the status file: '' before the first one, null when the file is gone (the app is open again).
export function lastStep(file) {
  try { return fs.readFileSync(file, 'utf8').split('\n').map((l) => l.trim()).filter(Boolean).at(-1) || ''; } catch (e) { return e.code === 'ENOENT' ? null : ''; }
}

export async function runUpdateWindow(statusFile) {
  const info = JSON.parse(fs.readFileSync(statusFile.replace(/\.status$/, '.json'), 'utf8'));
  // A profile of its own: the app that opens next takes the real one.
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-update-'));
  app.setPath('userData', profile);
  if (process.platform === 'darwin') app.setActivationPolicy('accessory'); // no second icon in the Dock
  app.on('will-quit', () => { try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* the temp folder */ } });
  await app.whenReady();
  nativeTheme.themeSource = 'dark';
  Menu.setApplicationMenu(null);
  const size = { width: 420, height: 112 };
  const area = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
  const win = new BrowserWindow({
    ...size, useContentSize: true, x: Math.round(area.x + (area.width - size.width) / 2), y: Math.round(area.y + (area.height - size.height) / 2),
    title: info.title, icon: path.join(here, '..', 'build', 'icon.png'), backgroundColor: '#1f1f1f', show: false,
    resizable: false, maximizable: false, fullscreenable: false, closable: false, autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false },
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.on('page-title-updated', (e) => e.preventDefault());
  app.on('window-all-closed', () => app.quit());
  const run = (js) => (win.isDestroyed() ? Promise.resolve() : win.webContents.executeJavaScript(js, true).catch(() => {}));
  const put = (id, text) => `document.getElementById(${JSON.stringify(id)}).textContent = ${JSON.stringify(String(text))};`;
  const label = (id, text) => `document.querySelector(${JSON.stringify(`#${id} b`)}).textContent = ${JSON.stringify(String(text))};`;
  await win.loadFile(path.join(here, 'update.html'));
  await run(`for (const [k, n] of [['--dp', 1], ['--dp2', 2]]) document.documentElement.style.setProperty(k, n / devicePixelRatio + 'px');${put('head', info.head)}${put('line', info.steps.close[0])}${label('log', info.log)}${label('close', info.close)}`);
  win.show();

  const begun = Date.now();
  let step = 'close'; let since = Date.now();
  const timer = setInterval(() => {
    if (win.isDestroyed()) { clearInterval(timer); return; }
    const now = lastStep(statusFile);
    if (now === null || Date.now() - begun > 3600000 || (step === 'open' && Date.now() - since > 40000)) { clearInterval(timer); if (!win.isDestroyed()) win.destroy(); app.quit(); return; }
    if (now === 'fail') {
      clearInterval(timer);
      win.setClosable(true);
      run(`document.body.classList.add('failed');${put('head', info.failed)}${put('line', info.failedWhy)}
        document.getElementById('close').focus();
        new Promise((r) => { document.getElementById('log').onclick = () => r('log'); document.getElementById('close').onclick = () => r('close'); addEventListener('keydown', (e) => { if (e.key === 'Escape') r('close'); }); })`)
        .then((what) => { if (what === 'log' && info.logFile) shell.showItemInFolder(info.logFile); if (what && !win.isDestroyed()) win.close(); });
      return;
    }
    if (now && now !== step && info.steps?.[now]) { step = now; since = Date.now(); run(put('line', info.steps[step][0])); }
    if (info.steps?.[step]) run(`document.getElementById('fill').style.width = '${(barAt(info.steps[step], (Date.now() - since) / 1000) / 10).toFixed(2)}%'`);
  }, 250);
  win.on('closed', () => clearInterval(timer));
}
