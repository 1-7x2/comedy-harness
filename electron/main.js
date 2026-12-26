// Comedy Harness desktop app: runs the local server inside Electron and shows it in a window (or several).
// electron/desktop.js adds the tray, Quick Entry, comedy:// links, start at login, notifications, the badge,
// update checks, the screen capture and the comedy-art:// scheme.
import { app, BrowserWindow, shell, Menu, dialog, nativeTheme, ipcMain, crashReporter, powerMonitor } from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { registerSchemes, setupDesktop } from './desktop.js';
import { macMenu } from './macmenu.js';
import { setupBrowser } from './browser.js';
import { pagePdf } from './pagepdf.js';
import { markRunning, noteCrash, noteDumps, watchCrashes } from '../lib/crashlog.js';
import { spawn } from 'node:child_process';

const here = path.dirname(fileURLToPath(import.meta.url));

// Crash reports stay on this PC (Settings → Save a Support Bundle lists them); nothing is uploaded.
try { crashReporter.start({ uploadToServer: false, compress: true }); process.env.COMEDY_CRASH_DUMPS = app.getPath('crashDumps'); } catch { /* not available */ }
registerSchemes();

// A link the server wants opened in the user's own browser (an MCP server's OAuth sign-in page).
global.electronOpenExternal = (u) => shell.openExternal(u);
// A file the AI deletes goes to the Recycle Bin or the Trash (lib/recyclebin.js).
global.electronTrashItem = (p) => shell.trashItem(p);
// A page as a PDF, for create_pdf (lib/pagepdf.js).
global.electronPagePdf = pagePdf;

app.setAppUserModelId('Comedy Harness'); // Windows shows the app's notifications under this name
// The setup and the uninstaller (electron/setupmode.js): --setup / --uninstall, and the macOS app's first start from its
// disk image (it has no setup program of its own: the window puts it in Applications).
const firstFromDisk = process.platform === 'darwin' && app.isPackaged && /^\/Volumes\//.test(process.execPath)
  && !fs.existsSync(path.join(app.getPath('appData'), 'Comedy Harness', 'data', 'setup.json'));
// Linux: started from inside the per-user setup archive (its "Comedy Harness Setup" link, or app/comedy-harness, with
// install.sh beside the app folder): the setup window, which installs it with that install.sh.
const archiveSh = process.platform === 'linux' && app.isPackaged && path.basename(path.dirname(process.execPath)) === 'app'
  ? path.resolve(path.dirname(process.execPath), '..', 'install.sh') : '';
const fromArchive = !!archiveSh && !process.argv.includes('--uninstall') && fs.existsSync(archiveSh);
if (fromArchive) process.env.CH_SETUP_SH ||= archiveSh;
const setupMode = process.argv.includes('--uninstall') ? 'uninstall' : process.argv.includes('--setup') || firstFromDisk || fromArchive ? 'setup' : '';
// The window of an update on macOS and Linux (electron/updatewindow.js): shown while the app is replaced.
const updateStatus = process.argv.find((a) => a.startsWith('--update-window='))?.slice(16) || '';
// The crash log (lib/crashlog.js), the same on Windows, macOS and Linux, from here on: the server is loaded later.
watchCrashes({ dir: path.join(process.env.COMEDY_DATA || path.join(app.getPath('userData'), 'data'), 'logs'), part: updateStatus ? 'update window' : setupMode === 'uninstall' ? 'uninstaller' : setupMode ? 'setup' : 'desktop app', version: app.getVersion() });
if (updateStatus) {
  import('./updatewindow.js').then((m) => m.runUpdateWindow(updateStatus)).catch((e) => { noteCrash('it couldn’t start', e); console.error(e); app.exit(1); });
} else if (setupMode) {
  import('./setupmode.js').then((m) => m.runSetupMode(setupMode)).catch(async (e) => {
    noteCrash('it couldn’t start', e);
    // In the language the setup was set to; code 1 tells the setup that started it (install.sh, the setup program) it failed.
    let lead = 'The setup couldn’t start';
    try { lead = (await import('../lib/setup/index.js')).uiText(process.env.COMEDY_DATA || path.join(app.getPath('appData'), 'Comedy Harness', 'data'), lead); } catch { /* English */ }
    dialog.showErrorBox('Comedy Harness', `${lead}\n\n${String(e?.stack || e)}`);
    app.exit(1);
  });
} else if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  // Configure the embedded server before loading it.
  process.env.COMEDY_EMBEDDED = '1';
  process.env.COMEDY_PORT ||= '7778';
  // COMEDY_DATA_DEFAULT: this is the app's own data folder (not one a test or a second copy was started with), so it
  // may make, tidy and sweep the shared folders in Documents\Comedy Harness (server.js: sharedFoldersMine).
  if (!process.env.COMEDY_DATA) { process.env.COMEDY_DATA = path.join(app.getPath('userData'), 'data'); process.env.COMEDY_DATA_DEFAULT = '1'; }
  // Chats from the browser version (data/ in the project folder) are merged in at start.
  // Packaged: <project>/dist/Comedy Harness-win32-x64/Comedy Harness.exe -> <project>/data. From source: <project>/data.
  process.env.COMEDY_LEGACY_DATA ||= app.isPackaged
    ? path.resolve(path.dirname(process.execPath), '..', '..', 'data')
    : path.join(here, '..', 'data');

  // The saved keys are unlocked while the window comes up and server.js is read.
  import('../lib/secrets.js').then((m) => m.unsealAhead(path.join(process.env.COMEDY_DATA, 'settings.json'))).catch(() => {});

  const closed = markRunning(); app.on('will-quit', closed); // (still marked at the next start: this run ended without closing)
  let win = null; // the main window
  const appWindows = new Set(); // every window that shows the app (main, more chats, Quick Entry)
  // The browser the AI and the user share: tabs per chat in a persistent partition, driven over CDP. It installs
  // global.electronBrowser (and the old electronBrowserInteract/Logs/Pick shims) and pushes ch:browser-state here.
  const browser = setupBrowser({ appWindows });
  const quitting = { value: false };
  // A helper process of the window that crashed (the graphics one, sound, the network): Electron starts it again by itself.
  app.on('child-process-gone', (_e, d) => { if (!quitting.value && d.reason !== 'clean-exit' && (d.reason !== 'killed' || d.type === 'GPU')) noteCrash(`its ${[d.type, d.name].filter(Boolean).join(' ')} process`, `${d.reason}, exit code ${d.exitCode}`); });
  // The page writes every unsaved chat and its message boxes' drafts (public/chatkeeping.js flushSaves), for at most 2.5 s.
  const flushWindow = (w) => (w && !w.isDestroyed()
    ? Promise.race([w.webContents.executeJavaScript('window.__flushSaves ? window.__flushSaves() : null', true).catch(() => {}), new Promise((r) => setTimeout(r, 2500))])
    : Promise.resolve());
  let desk = null;
  let pendingLink = '';
  // Self-update asks the desktop app to quit cleanly (flushing chats & drafts, even when Close-to-tray is on).
  global.electronQuit = ({ delayMs = 0 } = {}) => {
    quitting.value = true;
    if (delayMs > 0) setTimeout(() => app.quit(), delayMs);
    else app.quit();
  };

  app.on('second-instance', (_e, argv) => {
    const link = desk?.linkIn(argv) || argv.find((a) => /^comedy:\/\//i.test(String(a)));
    if (link) { if (desk) desk.openLink(link); else pendingLink = link; return; }
    if (!win) return;
    if (win.isMinimized()) win.restore();
    if (!win.isVisible()) win.show();
    win.focus();
  });
  app.on('open-url', (e, url) => { e.preventDefault(); if (desk) desk.openLink(url); else pendingLink = url; }); // macOS

  app.whenReady().then(async () => {
    let server;
    let base = ''; // the app's own address, once its server answers

    const MAC = process.platform === 'darwin';
    Menu.setApplicationMenu(MAC ? Menu.buildFromTemplate(macMenu()) : null); // (in your language once the server is up: desktop.js)
    // The page's own top bar doubles as the title bar, and the page also draws the three window buttons
    // (#win-ctl). Windows' own buttons can't be moved, and at 125% scaling their symbols sat 1–2 pixels high.
    const BAR = { dark: { color: '#1f1f1f' }, light: { color: '#f4f4f4' } };
    nativeTheme.themeSource = 'dark'; // dark scrollbars, form controls and dialogs even when Windows is in light mode
    // The page talks to the window through electron/preload.cjs (window.comedyDesktop). Each call is checked: it
    // must come from one of the app's own windows, in its top frame (not an artifact or a page inside it).
    const senderWin = (e) => BrowserWindow.fromWebContents(e.sender);
    const fromApp = (e) => { const w = senderWin(e); return !!base && !!w && appWindows.has(w) && !w.isDestroyed() && e.senderFrame === e.sender.mainFrame && String(e.senderFrame?.url || '').startsWith(base); };

    // One app window: the main one, or a chat on its own (query: "?chat=<id>").
    // loading: it opens on loading.html, before there is a server (the main window at the start).
    const makeWindow = ({ query = '', main = false, loading = false } = {}) => {
      const w = new BrowserWindow({
        width: main ? 1280 : 1100, height: main ? 840 : 780, minWidth: 420, minHeight: 520,
        title: 'Comedy Harness',
        titleBarStyle: 'hidden', ...(MAC ? { trafficLightPosition: { x: 16, y: 17 } } : {}), // a Mac's own three buttons stay, in the 48px bar
        icon: path.join(here, '..', 'build', 'icon.png'),
        backgroundColor: BAR.dark.color,
        show: false,
        webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: true, preload: path.join(here, 'preload.cjs'), webviewTag: false },
      });
      appWindows.add(w);
      // The main window opens maximized (unless it starts hidden in the tray); others open next to it.
      // (Before the settings are read, --hidden-start alone decides; it is shown below when there is no tray to start in.)
      w.once('ready-to-show', () => { if (main && (desk ? desk.hiddenStart : process.argv.includes('--hidden-start'))) return; if (main) w.maximize(); w.show(); });
      // Opened by an update: its window closes now that this one is on screen.
      if (main) w.once('show', () => { import('../lib/updatewindow.js').then((m) => m.updateIsOver(process.env.COMEDY_DATA)).catch((e) => console.error(`The update window was not told to close (it does so by itself): ${e.message}`)); });
      // The window buttons show restore or maximize depending on the window state.
      const sendWinState = () => { if (!w.isDestroyed()) w.webContents.send('ch:win-state', w.isMaximized()); };
      for (const ev of ['maximize', 'unmaximize', 'restore', 'enter-full-screen', 'leave-full-screen']) w.on(ev, sendWinState);
      w.webContents.on('did-finish-load', sendWinState);
      // Links to websites open in the user's normal browser, never inside the app.
      w.webContents.setWindowOpenHandler(({ url }) => {
        if (/^https?:\/\//i.test(url)) shell.openExternal(url);
        return { action: 'deny' };
      });
      w.webContents.on('will-navigate', (e, url) => {
        if (base && url.startsWith(base)) return;
        e.preventDefault();
        if (/^https?:\/\//i.test(url)) shell.openExternal(url);
      });
      w.webContents.on('will-attach-webview', (e) => e.preventDefault());
      // Find in page: the results go back to the page's find bar.
      w.webContents.on('found-in-page', (_e, r) => { if (!w.isDestroyed()) w.webContents.send('ch:found', { matches: r.matches, active: r.activeMatchOrdinal, final: r.finalUpdate }); });
      // Before a window closes, the page writes every unsaved chat (including a reply still streaming). The main
      // window goes to the tray instead when that is set (Settings → Desktop).
      let flushed = false;
      w.on('close', (e) => {
        if (main && !quitting.value && desk?.keepInTray()) { e.preventDefault(); w.hide(); return; }
        if (flushed) return;
        e.preventDefault();
        const timeout = new Promise((r) => setTimeout(r, 3000));
        Promise.race([w.webContents.executeJavaScript('window.__flushSaves ? window.__flushSaves() : null', true).catch(() => {}), timeout])
          .finally(() => { flushed = true; if (!w.isDestroyed()) w.close(); setTimeout(() => { flushed = false; }, 1500); }); // reset if closing was cancelled
      });
      // Windows shutting down, restarting or signing out: no close event comes, so the page writes its chats and
      // what is in each message box (drafts, lib/drafts.js) now. (macOS and Linux: powerMonitor's shutdown, below.)
      w.on('query-session-end', () => { flushWindow(w); });
      w.on('session-end', () => { flushWindow(w); closed(); });
      // If the page crashes, reload it; chats were saved as they went.
      w.webContents.on('render-process-gone', (_e, details) => {
        if (details.reason === 'clean-exit') return;
        if (!quitting.value) noteCrash('its window', `${details.reason}, exit code ${details.exitCode}`);
        if (!w.isDestroyed()) w.webContents.reload();
      });
      // The page blocks closing while the agent is working; ask instead of silently refusing.
      w.webContents.on('will-prevent-unload', (e) => {
        const choice = dialog.showMessageBoxSync(w, {
          type: 'question', buttons: [server.serverT('Close Anyway'), server.serverT('Keep Working')], defaultId: 1, cancelId: 1,
          title: 'Comedy Harness', message: server.serverT('The agent is still working.'), detail: server.serverT('Closing now stops it mid-act. Close anyway?'),
        });
        if (choice === 0) e.preventDefault();
      });
      // Developer tools on F12 / Ctrl+Shift+I, reload on Ctrl+R (there is no menu bar; a Mac has them in its menu).
      w.webContents.on('before-input-event', (e, input) => {
        if (input.type !== 'keyDown' || MAC) return;
        if (input.key === 'F12' || (input.control && input.shift && input.key.toLowerCase() === 'i')) w.webContents.toggleDevTools();
        if (input.control && !input.shift && input.key.toLowerCase() === 'r') w.webContents.reload();
      });
      w.on('closed', () => {
        appWindows.delete(w);
        browser.releaseWindow(w); // put any live browser view back into the hidden host
        if (w === win) {
          win = null;
          if (!desk?.keepInTray?.()) app.quit(); // a hidden Quick Entry window must not keep the app running
        }
      });
      if (loading) w.loadFile(path.join(here, 'loading.html')).catch(() => {}); // (replaced by the page before it was drawn)
      else w.loadURL(`${base}/${query}`);
      return w;
    };

    win = makeWindow({ main: true, loading: true });
    // Reading server.js keeps this process busy for a moment, so the window gets on screen first.
    await new Promise((r) => { win.once('ready-to-show', () => setTimeout(r, 30)); setTimeout(r, 1500); });
    try {
      server = await import('../server.js');
      base = `http://127.0.0.1:${await server.portOpen}`; // (the page loads while the saved keys are read)
    } catch (e) {
      noteCrash('it couldn’t start', e);
      dialog.showErrorBox('Comedy Harness couldn’t start', String(e?.stack || e));
      app.quit();
      return;
    }
    noteDumps(process.env.COMEDY_CRASH_DUMPS); // a crash too hard to write anything down left a dump the last time
    browser.setAppBase(base); // the browser never opens Comedy Harness's own address
    // An installed copy: its entry in Installed apps says this version (Update now replaces only the app's files).
    if (app.isPackaged && process.platform === 'win32') import('../lib/setup/place.js').then((m) => m.syncWindowsEntry({ appDir: path.dirname(process.execPath), version: server.APP_VERSION })).catch(() => {});
    if (!win) return; // closed while it was loading: the app is quitting
    win.loadURL(`${base}/`);
    // The app's own page may show notifications (a reply done while it is in the background) and use the clipboard
    // (Copy and Paste in its right-click menu); nothing else is granted (no camera, microphone or location).
    const APP_PERMS = new Set(['notifications', 'clipboard-read', 'clipboard-sanitized-write', 'fullscreen']);
    win.webContents.session.setPermissionRequestHandler((wc, perm, cb) => cb(APP_PERMS.has(perm) && appWindows.has(BrowserWindow.fromWebContents(wc))));
    win.webContents.session.setPermissionCheckHandler((wc, perm) => APP_PERMS.has(perm) && !!wc && appWindows.has(BrowserWindow.fromWebContents(wc)));
    // A file the app's own page saves (public/savefile.js): once the system's save window is closed, that page hears how it
    // ended, and under which name.
    win.webContents.session.on('will-download', (_e, item, wc) => {
      const url = item.getURL(); const w = wc && BrowserWindow.fromWebContents(wc);
      if (!/^(?:blob:|http:\/\/127\.0\.0\.1:\d+\/export-all\/)/.test(url) || !w || !appWindows.has(w)) return; // (export-all: what Export All saves, written by the server)
      item.once('done', (_ev, state) => {
        const file = state === 'completed' ? item.getSavePath() : '';
        if (!w.isDestroyed()) w.webContents.send('ch:saved', { url, state, path: file, name: path.basename(file) });
      });
    });

    desk = setupDesktop({ here, base, server, makeWindow, mainWindow: () => win, appWindows, quitting });
    if (process.argv.includes('--hidden-start') && !desk.hiddenStart) { win.maximize(); win.show(); } // (the tray is off: nowhere to hide)
    if (pendingLink || desk.linkIn(process.argv)) setTimeout(() => desk.openLink(pendingLink || desk.linkIn(process.argv)), 1500);

    ipcMain.handle('ch:win', (e, action) => {
      if (!fromApp(e)) return false;
      const w = senderWin(e);
      if (action === 'min') w.minimize();
      else if (action === 'max') { if (w.isMaximized()) w.unmaximize(); else w.maximize(); }
      else if (action === 'close') w.close();
      return true;
    });
    // Windows' own folder picker (the browser version runs a PowerShell one: server.js pickFolder).
    ipcMain.handle('ch:pick-folder', async (e, { start, title } = {}) => {
      if (!fromApp(e)) return '';
      const r = await dialog.showOpenDialog(senderWin(e), { title: String(title || 'Choose a Folder'), defaultPath: start || undefined, properties: ['openDirectory', 'createDirectory', 'dontAddToRecent'] });
      return r.canceled ? '' : (r.filePaths[0] || '');
    });
    // And a file's (an SSH key). ~/.ssh is where they are, when nothing is picked yet.
    ipcMain.handle('ch:pick-file', async (e, { start, title } = {}) => {
      if (!fromApp(e)) return '';
      const r = await dialog.showOpenDialog(senderWin(e), { title: String(title || 'Choose a File'), defaultPath: start && !String(start).startsWith('~') ? start : path.join(app.getPath('home'), '.ssh'), properties: ['openFile', 'showHiddenFiles', 'dontAddToRecent'] });
      return r.canceled ? '' : (r.filePaths[0] || '');
    });
    // A chat in a window of its own.
    ipcMain.handle('ch:new-window', (e, { chat } = {}) => {
      if (!fromApp(e)) return false;
      const id = String(chat || '').replace(/[^\w-]/g, '').slice(0, 80);
      makeWindow({ query: id ? `?chat=${encodeURIComponent(id)}` : '?new=1' });
      return true;
    });
    // Find in page.
    ipcMain.handle('ch:find', (e, { text, forward = true, findNext = false } = {}) => {
      if (!fromApp(e) || !String(text || '')) return false;
      e.sender.findInPage(String(text).slice(0, 200), { forward: !!forward, findNext: !!findNext });
      return true;
    });
    ipcMain.handle('ch:find-stop', (e) => { if (fromApp(e)) e.sender.stopFindInPage('clearSelection'); return true; });
    // Quick Entry.
    ipcMain.handle('ch:quick-submit', (e, text) => { if (!fromApp(e)) return false; desk.quickSubmit(String(text || '')); return true; });
    ipcMain.handle('ch:quick-close', (e) => { if (!fromApp(e)) return false; const w = senderWin(e); if (w && w !== win) w.hide(); return true; });
    // Notifications and the badge.
    ipcMain.handle('ch:notify', (e, n = {}) => (fromApp(e) ? desk.notify(n) : false));
    ipcMain.handle('ch:badge', (e, count) => { if (fromApp(e)) desk.setBadge(count); return true; });
    // Settings → Desktop saved: apply them now (tray, shortcut, start at login, links).
    ipcMain.handle('ch:desktop-apply', (e) => (fromApp(e) ? desk.apply() || '' : ''));
    ipcMain.handle('ch:check-updates', async (e) => (fromApp(e) ? desk.checkUpdates({ quiet: false }) : null));
    // The live browser in the Browser pane: that chat's active tab over bounds, or hidden again.
    ipcMain.handle('ch:browser-view', async (e, { bounds, chatId } = {}) => {
      if (!fromApp(e)) return false;
      return browser.placeView(senderWin(e), String(chatId || 'default'), bounds || null);
    });
    // Picking an element on the page shown in this window (the live view).
    ipcMain.handle('ch:browser-pick', async (e, { chatId } = {}) => (fromApp(e) ? global.electronBrowserPick(String(chatId || '') || browser.chatInWindow(senderWin(e)) || 'default').catch(() => null) : null));

    // Artifacts: a page in a window of its own ("Open as App"; slides full screen with Present), or printed to a PDF
    // file you choose. Only the app's own artifact addresses.
    const artifactUrl = (u) => /^comedy-art:\/\/[0-9a-f]{20}\/$/.test(String(u)) || new RegExp(`^http://127\\.0\\.0\\.1:\\d+/~artifact/[0-9a-f]{20}$`).test(String(u));
    ipcMain.handle('ch:open-app', (e, { url, title, full } = {}) => {
      if (!fromApp(e) || !artifactUrl(url)) return false;
      const w = new BrowserWindow({ width: 1100, height: 760, title: String(title || 'Comedy Harness').slice(0, 100), icon: path.join(here, '..', 'build', 'icon.png'), backgroundColor: '#1b1b1b', autoHideMenuBar: true, fullscreen: !!full, webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false } });
      w.setMenu(null);
      w.webContents.setWindowOpenHandler(({ url: u }) => { if (/^https?:\/\//i.test(u)) shell.openExternal(u); return { action: 'deny' }; });
      w.webContents.on('will-navigate', (ev, u) => { if (u !== url) { ev.preventDefault(); if (/^https?:\/\//i.test(u)) shell.openExternal(u); } });
      w.webContents.on('before-input-event', (ev, input) => { if (input.type === 'keyDown' && input.key === 'Escape' && w.isFullScreen()) w.setFullScreen(false); });
      w.on('page-title-updated', (ev) => ev.preventDefault());
      w.loadURL(url);
      return true;
    });
    ipcMain.handle('ch:print-pdf', async (e, { url, name } = {}) => {
      if (!fromApp(e) || !artifactUrl(url)) return '';
      const w = new BrowserWindow({ show: false, width: 1000, height: 1300, webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false } });
      try {
        await w.loadURL(url);
        await new Promise((r) => setTimeout(r, 900)); // charts and diagrams draw after loading
        const pdf = await w.webContents.printToPDF({ printBackground: true, preferCSSPageSize: true, pageSize: 'A4', margins: { marginType: 'default' } });
        const r = await dialog.showSaveDialog(senderWin(e), { defaultPath: path.join(app.getPath('documents'), `${String(name || 'document').replace(/[\\/:*?"<>|]+/g, ' ').slice(0, 80)}.pdf`), filters: [{ name: 'PDF', extensions: ['pdf'] }] });
        if (r.canceled || !r.filePath) return '';
        fs.writeFileSync(r.filePath, pdf);
        return r.filePath;
      } finally { w.destroy(); }
    });

    // Settings → Uninstall: the uninstaller in its own window, and this app closes (writing its chats first) so its
    // files can go. Only once the uninstaller has really started: if it can't, the app stays and says why.
    global.electronStartUninstall = () => new Promise((resolve) => {
      let c;
      try { c = spawn(process.execPath, app.isPackaged ? ['--uninstall'] : [path.resolve(process.argv[1] || '.'), '--uninstall'], { detached: true, stdio: 'ignore' }); } catch (e) { resolve({ ok: false, error: `The uninstaller couldn’t start: ${e.message}` }); return; }
      c.once('error', (e) => resolve({ ok: false, error: `The uninstaller couldn’t start: ${e.message}` }));
      c.once('spawn', () => { c.unref(); setTimeout(() => { quitting.value = true; app.quit(); }, 500); resolve({ ok: true }); });
    });
    app.on('before-quit', () => { quitting.value = true; });
    // macOS and Linux shutting down or restarting: hold it a moment while every window writes its chats and drafts.
    try {
      powerMonitor.on('shutdown', (e) => {
        e.preventDefault();
        quitting.value = true;
        Promise.all([...appWindows].map(flushWindow)).finally(() => app.quit());
      });
    } catch { /* not on this system */ }
  });

  // With the tray on, closing the last window keeps the app running there (Quit in its menu ends it).
  // (quitting: saving the chats first cancelled that quit, so it goes on here, also when the tray would keep the app)
  app.on('window-all-closed', () => { if (quitting.value || !desk?.keepInTray?.()) app.quit(); });
  // (The engines Comedy Harness started, Ollama and the saved model servers, stop with it within 5 seconds: server.js
  // engineKeeper. Closed to the tray it is still open, and they stay.)
}
