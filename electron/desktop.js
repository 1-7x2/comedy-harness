// Desktop extras for the app's windows (electron/main.js sets them up once the server is running):
//   tray icon and its menu; a global shortcut for Quick Entry (a small box to start a chat from anywhere);
//   more windows (a chat in its own window); comedy:// links (comedy://new?prompt=…, comedy://chat/<id>);
//   starting at login (hidden, in the tray: --hidden-start); notifications with an Open button and the taskbar
//   badge for chats that wait for you; an update check against a feed you set; find in page; a screenshot of the
//   screen for the AI (screen_capture, always asks first); the comedy-art:// scheme that shows artifacts and tool
//   pages inside the app with their own strict policy, without a network port.
// Every text the user sees comes in their language (server.js serverT).
import { app, BrowserWindow, dialog, Tray, Menu, globalShortcut, Notification, nativeImage, desktopCapturer, protocol, shell, screen } from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import { createDock } from './dock.js';
import { macMenu } from './macmenu.js';
import { setAutostart } from '../lib/autostart.js';

export const DESKTOP_DEFAULTS = { tray: true, closeToTray: false, hotkey: 'Ctrl+Alt+Space', openAtLogin: false, links: true, updateFeed: '' };
// Before the app is ready: the scheme for artifacts and tool pages.
export function registerSchemes() {
  protocol.registerSchemesAsPrivileged([{ scheme: 'comedy-art', privileges: { standard: true, secure: true, supportFetchAPI: false, corsEnabled: false, stream: true } }]);
}

export function setupDesktop({ here, base, server, makeWindow, mainWindow, appWindows, quitting }) {
  const T = (text, ...args) => { try { return server.serverT(text, ...args); } catch { return text.replace(/\{(\d+)\}/g, (_, i) => String(args[Number(i)] ?? '')); } };
  const conf = () => ({ ...DESKTOP_DEFAULTS, ...(server.settings.desktop || {}) });
  const icon = nativeImage.createFromPath(path.join(here, '..', 'build', 'icon.png'));
  const sendTo = (w, ch, data) => { if (w && !w.isDestroyed()) w.webContents.send(ch, data); };
  const showMain = () => { const w = mainWindow(); if (!w) return null; if (w.isMinimized()) w.restore(); if (!w.isVisible()) w.show(); w.focus(); return w; };
  // The browser extension's Open app (server.js /api/userbrowser/show): the request comes from the background, so the
  // window is lifted above the browser on purpose: macOS by taking the focus, Windows by putting it on top for a moment
  // (Windows lets only the app in front take the focus), Linux as it is.
  global.electronShowApp = () => {
    if (process.platform === 'darwin') app.focus({ steal: true });
    const w = showMain();
    if (!w) return false;
    if (process.platform === 'win32') { w.setAlwaysOnTop(true); w.moveTop(); w.focus(); w.setAlwaysOnTop(false); }
    return true;
  };

  // ---- comedy-art://<key>/: an artifact or tool page from the server's store, with its own policy
  protocol.handle('comedy-art', (req) => {
    let key = '';
    try { key = new URL(req.url).hostname; } catch { /* bad address */ }
    const v = server.artifactView(key);
    if (!v) return new Response('Not Found', { status: 404, headers: { 'content-type': 'text/plain' } });
    return new Response(v.html, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...(v.csp ? { 'content-security-policy': v.csp } : {}) } });
  });
  process.env.COMEDY_ART_SCHEME = '1'; // server.js artifactUrl answers comedy-art:// addresses from now on

  // ---- Quick Entry: a small box on top of everything; Enter starts a chat in the main window
  let quick = null;
  // It opens on the screen the mouse is on, every time (it used to stay on the one it was first opened on).
  const quickPlace = () => { const d = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea; return { width: 640, height: 132, x: Math.round(d.x + (d.width - 640) / 2), y: Math.round(d.y + d.height * 0.25) }; };
  const toggleQuick = () => {
    if (quick && !quick.isDestroyed() && quick.isVisible()) { quick.hide(); return; }
    if (!quick || quick.isDestroyed()) {
      quick = new BrowserWindow({ ...quickPlace(), frame: false, resizable: false, alwaysOnTop: true, skipTaskbar: true, show: false, transparent: false, backgroundColor: '#1f1f1f', icon,
        webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, preload: path.join(here, 'preload.cjs') } });
      appWindows.add(quick);
      quick.on('blur', () => { if (quick && !quick.isDestroyed()) quick.hide(); });
      quick.on('closed', () => { appWindows.delete(quick); quick = null; });
      quick.loadURL(`${base}/quick.html`);
      quick.once('ready-to-show', () => { quick.show(); quick.focus(); });
      return;
    }
    quick.setBounds(quickPlace());
    quick.webContents.send('ch:quick-open'); // (the page checks the language again: public/quick.js)
    quick.show(); quick.focus();
  };
  const quickSubmit = (text) => {
    if (quick && !quick.isDestroyed()) quick.hide();
    const w = showMain();
    if (w && String(text || '').trim()) sendTo(w, 'ch:quick', String(text).slice(0, 20000));
  };

  // The same question as in the app's pages (public/suretoggle.js).
  const sure = async (on, about) => (await dialog.showMessageBox({ type: 'question', title: 'Comedy Harness', message: T(on ? 'Are you sure you want to check this?' : 'Are you sure you want to uncheck this?'), detail: about, buttons: [T('Yes'), T('No')], defaultId: 0, cancelId: 1, noLink: true })).response === 0;

  // ---- the tray
  let tray = null;
  const trayMenu = () => Menu.buildFromTemplate([
    { label: T('Open Comedy Harness'), click: showMain },
    { label: T('New Chat'), click: () => { const w = showMain(); sendTo(w, 'ch:link', { kind: 'new' }); } },
    { label: T('Quick Entry'), accelerator: conf().hotkey || undefined, click: toggleQuick },
    { type: 'separator' },
    { label: T('Start at Login'), type: 'checkbox', checked: conf().openAtLogin, click: async (it) => { const on = it.checked; it.checked = !on; if (!await sure(on, it.label)) return; it.checked = on; server.settings.desktop = { ...conf(), openAtLogin: it.checked }; server.saveSettings?.().catch?.(() => {}); applyLogin(); } },
    { type: 'separator' },
    { label: T('Quit'), click: () => { quitting.value = true; app.quit(); } },
  ]);
  const applyTray = () => {
    if (conf().tray && !tray) {
      tray = new Tray(icon.resize({ width: 16, height: 16 }));
      tray.setToolTip('Comedy Harness');
      tray.on('click', () => { const w = mainWindow(); if (w?.isVisible() && w.isFocused()) w.hide(); else showMain(); });
    }
    if (!conf().tray && tray) { tray.destroy(); tray = null; }
    tray?.setContextMenu(trayMenu());
  };
  const applyMenu = () => { if (process.platform === 'darwin') Menu.setApplicationMenu(Menu.buildFromTemplate(macMenu({ T, openSettings: () => sendTo(showMain(), 'ch:link', { kind: 'settings' }) }))); };
  applyMenu();
  if (process.platform === 'darwin') app.on('activate', showMain); // the Dock icon, while the window waits in the menu bar
  global.electronLanguageChanged = () => { applyTray(); applyMenu(); }; // their menus in the language picked just now (server.js saveSettings)
  // ---- the shortcut
  let hotkey = '';
  const applyHotkey = () => {
    const want = conf().hotkey || '';
    if (hotkey === want) return '';
    if (hotkey) globalShortcut.unregister(hotkey);
    hotkey = '';
    if (!want) return '';
    try { if (globalShortcut.register(want, toggleQuick)) { hotkey = want; return ''; } } catch { /* an invalid accelerator */ }
    return T('The shortcut {0} couldn’t be used (another app may have it).', want);
  };
  // ---- start at login (in the tray, without a window)
  const applyLogin = () => {
    const args = ['--hidden-start'];
    if (!app.isPackaged) args.unshift(path.resolve(process.argv[1] || '.'));
    if (process.platform === 'linux') { try { setAutostart(!!conf().openAtLogin, { exec: process.execPath, args }); } catch (e) { console.error(`Start at Login: ${e.message}`); } return; }
    try { app.setLoginItemSettings({ openAtLogin: !!conf().openAtLogin, path: process.execPath, args }); } catch { /* not allowed here */ }
  };
  // ---- comedy:// links
  const applyLinks = () => {
    try {
      if (conf().links) {
        if (app.isPackaged) app.setAsDefaultProtocolClient('comedy');
        else app.setAsDefaultProtocolClient('comedy', process.execPath, [path.resolve(process.argv[1] || '.')]);
      } else if (app.isDefaultProtocolClient('comedy')) app.removeAsDefaultProtocolClient('comedy');
    } catch { /* not allowed here */ }
  };
  // comedy://new?prompt=…&folder=…  (the prompt goes in the box; it is never sent by a link)
  // comedy://chat/<id>               (opens that chat)
  const openLink = (url) => {
    let u; try { u = new URL(url); } catch { return; }
    if (u.protocol !== 'comedy:') return;
    const kind = u.hostname || u.pathname.replace(/^\/+/, '').split('/')[0];
    const w = showMain();
    if (kind === 'chat') sendTo(w, 'ch:link', { kind: 'chat', chat: u.pathname.replace(/^\/+/, '').split('/').pop().replace(/[^\w-]/g, '').slice(0, 80) });
    else if (kind === 'new') sendTo(w, 'ch:link', { kind: 'new', prompt: String(u.searchParams.get('prompt') || '').slice(0, 20000), folder: String(u.searchParams.get('folder') || '').slice(0, 500) });
  };
  const linkIn = (argv) => argv.find((a) => /^comedy:\/\//i.test(String(a)));

  // ---- notifications with an Open button, and the badge
  const esc = (t) => String(t).replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[c]));
  const notify = ({ title, body, chat }) => {
    if (!Notification.isSupported()) return false;
    const id = String(chat || '').replace(/[^\w-]/g, '');
    const link = id ? `comedy://chat/${id}` : 'comedy://new';
    const opts = { title: String(title || 'Comedy Harness').slice(0, 120), body: String(body || '').slice(0, 300), icon, silent: false };
    // Windows: buttons through a toast that opens the comedy:// link (only when the links are set up).
    if (process.platform === 'win32' && app.isDefaultProtocolClient('comedy')) {
      opts.toastXml = `<toast launch="${esc(link)}" activationType="protocol"><visual><binding template="ToastGeneric"><text>${esc(opts.title)}</text><text>${esc(opts.body)}</text></binding></visual><actions><action content="${esc(T('Open'))}" arguments="${esc(link)}" activationType="protocol"/><action content="${esc(T('Dismiss'))}" arguments="dismiss" activationType="system"/></actions></toast>`;
    }
    // A Mac: its own buttons (macOS shows them under Options, or on the notification when its style is Alerts).
    if (process.platform === 'darwin') Object.assign(opts, { actions: [{ type: 'button', text: T('Open') }], closeButtonText: T('Dismiss') });
    const n = new Notification(opts);
    const openIt = () => { const w = showMain(); if (id) sendTo(w, 'ch:link', { kind: 'chat', chat: id }); };
    n.on('click', openIt); n.on('action', openIt);
    n.show();
    return true;
  };
  // What the server tells the user: a tool's notification, a pull request, a webhook, "The AI needs your help", a reminder. It was called
  // from there and never existed here until 2027-01-02, so none of them ever showed. Not while a window is being looked at, which says it
  // itself, unless it is a reminder (always).
  global.electronNotify = (title, body, chat = '', { always = false } = {}) => (!always && [...appWindows].some((w) => !w.isDestroyed() && w.isFocused()) ? false : notify({ title, body, chat }));
  // The badge: a red dot drawn here (16x16, BGRA).
  const dot = (() => { const n = 16; const px = Buffer.alloc(n * n * 4); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const d = Math.hypot(x - 7.5, y - 7.5); const a = Math.max(0, Math.min(1, 7.5 - d)); const o = (y * n + x) * 4; px[o] = 0x3a; px[o + 1] = 0x3a; px[o + 2] = 0xe8; px[o + 3] = Math.round(a * 255); } return nativeImage.createFromBitmap(px, { width: n, height: n }); })();
  const waiting = (n) => (n === 1 ? T('1 chat waits for you') : T('{0} chats wait for you', n));
  const setBadge = (n) => {
    const w = mainWindow(); n = Math.max(0, Number(n) || 0);
    try { app.setBadgeCount(n); } catch { /* not here */ }
    if (w && process.platform === 'win32') w.setOverlayIcon(n ? dot : null, n ? waiting(n) : '');
    if (w && n && !w.isFocused()) w.flashFrame(true);
    if (w && !n) w.flashFrame(false);
    tray?.setToolTip(n ? `Comedy Harness · ${waiting(n)}` : 'Comedy Harness');
  };

  // ---- updates: a feed you set ({ "version": "1.2.0", "url": "https://…", "notes": "…" }); nothing else is fetched
  const newer = (a, b) => { const x = String(a).split('.').map(Number); const y = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) { if ((x[i] || 0) > (y[i] || 0)) return true; if ((x[i] || 0) < (y[i] || 0)) return false; } return false; };
  let lastUpdate = null;
  const checkUpdates = async ({ quiet = true } = {}) => {
    const feed = conf().updateFeed;
    if (!/^https:\/\//i.test(feed || '')) return { ok: false, reason: 'no-feed' };
    try {
      const r = await fetch(feed, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(15000) });
      const j = await r.json();
      const current = app.getVersion();
      lastUpdate = { current, latest: String(j.version || ''), url: /^https:\/\//i.test(j.url || '') ? j.url : '', notes: String(j.notes || '').slice(0, 2000), newer: newer(j.version, current) };
      if (lastUpdate.newer && quiet && Notification.isSupported()) {
        const n = new Notification({ title: T('Comedy Harness {0} is available', lastUpdate.latest), body: T('You have {0}. Click to open the download page.', current), icon });
        n.on('click', () => { if (lastUpdate.url) shell.openExternal(lastUpdate.url); });
        n.show();
      }
      return { ok: true, ...lastUpdate };
    } catch (e) { return { ok: false, reason: e.message }; }
  };
  setTimeout(() => checkUpdates(), 20000).unref?.();
  setInterval(() => checkUpdates(), 6 * 3600 * 1000).unref?.();

  // ---- the screen, for the AI (lib/tools/running.js screen_capture; the app asks the user before every capture)
  global.electronScreenCapture = async ({ display = 0, hideApp = false } = {}) => {
    const all = screen.getAllDisplays();
    const d = all[Math.min(Math.max(0, Number(display) || 0), all.length - 1)] || screen.getPrimaryDisplay();
    const hidden = [];
    if (hideApp) for (const w of BrowserWindow.getAllWindows()) if (w.isVisible()) { w.hide(); hidden.push(w); }
    try {
      if (hidden.length) await new Promise((r) => setTimeout(r, 350));
      const size = { width: Math.round(d.size.width * d.scaleFactor), height: Math.round(d.size.height * d.scaleFactor) };
      const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: size });
      const src = sources.find((s) => String(s.display_id) === String(d.id)) || sources[Math.min(Number(display) || 0, sources.length - 1)];
      if (!src) throw new Error('No screen to capture.');
      let img = src.thumbnail;
      if (img.getSize().width > 1920) img = img.resize({ width: 1920 });
      return { image: img.toDataURL(), width: img.getSize().width, height: img.getSize().height, displays: all.length };
    } finally { for (const w of hidden) w.showInactive(); }
  };

  // ---- the corner window while the AI uses the computer (electron/dock.js; server.js hands it to lib/computer)
  const hwndOf = (w) => { try { const b = w.getNativeWindowHandle(); return Number(b.length >= 8 ? b.readBigUInt64LE(0) : b.readUInt32LE(0)); } catch { return 0; } };
  global.electronDock = createDock({ screen, windows: () => [...appWindows], hwndOf, canDock: (w) => w !== quick });

  // ---- the settings, applied now and whenever the page saves them
  const apply = () => { applyTray(); const warn = applyHotkey(); applyLogin(); applyLinks(); return warn; };
  const warn = apply();

  app.on('will-quit', () => { globalShortcut.unregisterAll(); });
  return {
    apply, toggleQuick, quickSubmit, openLink, linkIn, notify, setBadge, checkUpdates, warn,
    hiddenStart: process.argv.includes('--hidden-start') && conf().tray,
    keepInTray: () => conf().tray && conf().closeToTray,
  };
}
