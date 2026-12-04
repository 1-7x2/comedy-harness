// Comedy Harness desktop app: runs the local server inside Electron and shows it in a window (or several).
// electron/desktop.js adds the tray, Quick Entry, comedy:// links, start at login, notifications, the badge,
// update checks, the screen capture and the comedy-art:// scheme.
import { app, BrowserWindow, WebContentsView, shell, Menu, dialog, nativeTheme, ipcMain, crashReporter, session } from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { registerSchemes, setupDesktop } from './desktop.js';

const here = path.dirname(fileURLToPath(import.meta.url));

// Crash reports stay on this PC (Settings → Save a support bundle lists them); nothing is uploaded.
try { crashReporter.start({ uploadToServer: false, compress: true }); process.env.COMEDY_CRASH_DUMPS = app.getPath('crashDumps'); } catch { /* not available */ }
registerSchemes();

// The browser the AI uses (web_interact, web_fetch's rendering): a WebContentsView in its own in-memory session.
// It lives in a hidden window, and moves into the app's Browser pane when you open the live view there, so you see
// (and can use) the same page the AI is on. Its console messages and network requests are kept for the AI.
let auxHost = null;
let auxView = null;
let liveIn = null; // the app window showing it live
let mainBase = ''; // the app's own address, which this browser never opens
const auxBrowserHistory = [];
let auxBrowserHistIdx = -1;
const consoleLog = []; const netLog = [];
const keep = (list, item, max = 300) => { list.push(item); if (list.length > max) list.splice(0, list.length - max); };

async function ensureAuxBrowserWindow() {
  if (auxView && !auxView.webContents.isDestroyed()) return { webContents: auxView.webContents, loadURL: (u, o) => auxView.webContents.loadURL(u, o) };
  // Its own session, kept in memory only ("aux-browser", no "persist:"): the pages the AI opens get none of the
  // app's storage, and their cookies go when Comedy Harness closes.
  auxHost = new BrowserWindow({ width: 1280, height: 820, show: false, webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, partition: 'aux-browser-host' } });
  auxView = new WebContentsView({ webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, partition: 'aux-browser', webviewTag: false, backgroundThrottling: false } });
  auxHost.contentView.addChildView(auxView);
  auxView.setBounds({ x: 0, y: 0, width: 1280, height: 820 });
  const wc = auxView.webContents;
  // Only web pages, and never Comedy Harness's own address (server.js blockedAddress): checked for every page it
  // goes to, links and redirects included.
  const refused = (url) => !/^https?:\/\//i.test(url) || !!global.electronBrowserBlocked?.(url) || (mainBase && url.startsWith(mainBase));
  for (const ev of ['will-navigate', 'will-redirect']) wc.on(ev, (e, url) => { if (refused(url)) e.preventDefault(); });
  wc.setWindowOpenHandler(({ url }) => { if (!refused(url)) wc.loadURL(url).catch(() => {}); return { action: 'deny' }; });
  const ses = session.fromPartition('aux-browser');
  ses.setPermissionRequestHandler((_wc, _perm, cb) => cb(false)); // no camera, microphone, notifications… for pages the AI opens
  wc.on('console-message', (e) => keep(consoleLog, { at: Date.now(), level: e.level ?? 'info', text: String(e.message ?? '').slice(0, 2000), source: `${e.sourceId || ''}:${e.lineNumber || ''}` }));
  wc.on('did-start-navigation', (e) => { if (e.isMainFrame && !e.isSameDocument) { consoleLog.length = 0; netLog.length = 0; } });
  const started = new Map(); // request id -> when it started, for how long it took
  ses.webRequest.onBeforeRequest((d, cb) => { started.set(d.id, d.timestamp); if (started.size > 2000) started.delete(started.keys().next().value); cb({}); });
  ses.webRequest.onCompleted((d) => { const t0 = started.get(d.id); started.delete(d.id); keep(netLog, { at: Date.now(), method: d.method, url: d.url.slice(0, 500), status: d.statusCode, type: d.resourceType, ms: t0 ? Math.max(0, Math.round(d.timestamp - t0)) : null, cached: d.fromCache }); });
  ses.webRequest.onErrorOccurred((d) => keep(netLog, { at: Date.now(), method: d.method, url: d.url.slice(0, 500), status: 0, type: d.resourceType, error: d.error }));
  auxHost.on('closed', () => { auxHost = null; auxView = null; liveIn = null; });
  return { webContents: wc, loadURL: (u, o) => wc.loadURL(u, o) };
}
// Show the browser live in an app window's Browser pane (bounds: where the pane is), or put it back.
function showLive(win, bounds) {
  if (!auxView || !win || win.isDestroyed()) return false;
  if (bounds && bounds.width > 20 && bounds.height > 20) {
    if (liveIn !== win) { win.contentView.addChildView(auxView); liveIn = win; }
    auxView.setBounds({ x: Math.round(bounds.x), y: Math.round(bounds.y), width: Math.round(bounds.width), height: Math.round(bounds.height) });
    return true;
  }
  if (liveIn && auxHost && !auxHost.isDestroyed()) { auxHost.contentView.addChildView(auxView); auxView.setBounds({ x: 0, y: 0, width: 1280, height: 820 }); }
  liveIn = null;
  return false;
}
// What the page logged and loaded, for the AI (web_interact console / network).
global.electronBrowserLogs = (kind) => {
  const fmt = (t) => new Date(t).toISOString().slice(11, 19);
  if (kind === 'console') return consoleLog.slice(-150).map((m) => `${fmt(m.at)} ${['verbose', 'info', 'warning', 'error'][m.level] || m.level}: ${m.text}${m.source && m.source !== ':' ? `  (${m.source})` : ''}`);
  return netLog.slice(-150).map((r) => `${fmt(r.at)} ${r.method} ${r.status || 'failed'} ${r.type} ${r.url}${r.error ? ` (${r.error})` : `${r.ms != null ? ` ${r.ms} ms` : ''}${r.cached ? ' cached' : ''}`}`);
};
// Pick an element on the page with the mouse (the live view): its CSS selector and text, for the message box.
global.electronBrowserPick = async () => {
  if (!auxView) throw new Error('No page is open.');
  return auxView.webContents.executeJavaScript(`new Promise((resolve) => {
    const box = document.createElement('div');
    box.style.cssText = 'position:fixed;pointer-events:none;z-index:2147483647;border:2px solid #e84a5f;background:rgba(232,74,95,.12);border-radius:3px;transition:all .05s';
    document.documentElement.appendChild(box);
    const sel = (el) => { if (el.id) return '#' + CSS.escape(el.id); const parts = []; for (let e = el; e && e.nodeType === 1 && parts.length < 5; e = e.parentElement) { let p = e.tagName.toLowerCase(); if (e.id) { parts.unshift('#' + CSS.escape(e.id)); break; } const cls = [...e.classList].slice(0, 2).map((c) => '.' + CSS.escape(c)).join(''); const sib = e.parentElement ? [...e.parentElement.children].filter((x) => x.tagName === e.tagName) : []; p += cls + (sib.length > 1 ? ':nth-of-type(' + (sib.indexOf(e) + 1) + ')' : ''); parts.unshift(p); } return parts.join(' > '); };
    const move = (e) => { const r = e.target.getBoundingClientRect(); Object.assign(box.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' }); };
    const done = (v) => { removeEventListener('mousemove', move, true); removeEventListener('click', click, true); removeEventListener('keydown', key, true); box.remove(); resolve(v); };
    const click = (e) => { e.preventDefault(); e.stopPropagation(); const el = e.target; done({ selector: sel(el), tag: el.tagName.toLowerCase(), text: (el.innerText || el.value || el.getAttribute('aria-label') || '').trim().slice(0, 200), url: location.href }); };
    const key = (e) => { if (e.key === 'Escape') { e.preventDefault(); done(null); } };
    addEventListener('mousemove', move, true); addEventListener('click', click, true); addEventListener('keydown', key, true);
  })`, true);
};

const DOM_SNAPSHOT_JS = `(() => {
  const title = document.title || '';
  const url = location.href;
  const bodyText = (document.body?.innerText || '').trim();
  const captcha = /cf-turnstile|g-recaptcha|h-captcha|verify you are human|are you a robot/i.test(document.documentElement?.innerHTML || '');
  const links = [...document.querySelectorAll('a[href]')].slice(0, 80).map((a, i) => ({
    index: i + 1,
    text: (a.innerText || a.getAttribute('aria-label') || a.title || a.href || '').replace(/\\s+/g, ' ').trim().slice(0, 120),
    href: a.href,
  }));
  const buttons = [...document.querySelectorAll('button, input[type="submit"], input[type="button"], [role="button"]')].slice(0, 50).map((b, i) => ({
    index: i + 1,
    text: (b.innerText || b.value || b.getAttribute('aria-label') || b.id || 'button').replace(/\\s+/g, ' ').trim().slice(0, 80),
    type: b.tagName.toLowerCase(),
  }));
  const inputs = [...document.querySelectorAll('input:not([type="hidden"]), textarea, select')].slice(0, 40).map((el, i) => ({
    index: i + 1,
    tag: el.tagName.toLowerCase(),
    type: el.getAttribute('type') || el.tagName.toLowerCase(),
    name: el.getAttribute('name') || '',
    id: el.id || '',
    placeholder: el.getAttribute('placeholder') || '',
    value: (el.value || '').slice(0, 120),
  }));
  return { url, title, text: bodyText.slice(0, 35000), links, buttons, inputs, captchaBlocked: captcha };
})()`;

// The page's main text for Extract: its longest <article> or <main> when that has real text, otherwise the page
// without its menus, header, footer and sidebars (their text is taken out of the page's own text, so lines stay).
const MAIN_TEXT_JS = `(() => {
  const pick = [...document.querySelectorAll('article, main, [role="main"]')].sort((a, b) => (b.innerText || '').length - (a.innerText || '').length)[0];
  if (pick && (pick.innerText || '').trim().length > 200) return pick.innerText.trim().slice(0, 200000);
  let t = document.body?.innerText || '';
  for (const e of document.querySelectorAll('nav, header, footer, aside, [role="navigation"], [role="banner"], [role="contentinfo"]')) { const x = (e.innerText || '').trim(); if (x) t = t.replace(x, ''); }
  return t.replace(/\\n{3,}/g, '\\n\\n').trim().slice(0, 200000);
})()`;


global.electronBrowserInteract = async function electronBrowserInteract(action, params = {}) {
  const bw = await ensureAuxBrowserWindow();
  const settle = (ms = 450) => new Promise((r) => setTimeout(r, ms));
  const waitLoad = (p) => Promise.race([
    p,
    new Promise((r) => setTimeout(r, 15000)),
  ]);

  if (action === 'navigate') {
    const u = String(params.url || '').trim();
    if (!/^https?:\/\//i.test(u)) throw new Error('Only http:// or https:// URLs are allowed.');
    const blocked = global.electronBrowserBlocked?.(u);
    if (blocked || (mainBase && u.startsWith(mainBase))) throw new Error(blocked || 'That is Comedy Harness itself.');
    await waitLoad(bw.loadURL(u).catch((e) => { throw new Error(`Navigation failed: ${e.message}`); }));
    await settle(600);
    if (auxBrowserHistory[auxBrowserHistIdx] !== u) {
      auxBrowserHistory.splice(auxBrowserHistIdx + 1);
      auxBrowserHistory.push(u);
      auxBrowserHistIdx = auxBrowserHistory.length - 1;
    }
  } else if (action === 'back') {
    if (bw.webContents.navigationHistory?.canGoBack()) {
      bw.webContents.navigationHistory.goBack();
      await settle(700);
    } else if (auxBrowserHistIdx > 0) {
      auxBrowserHistIdx--;
      await waitLoad(bw.loadURL(auxBrowserHistory[auxBrowserHistIdx]).catch(() => {}));
      await settle(500);
    } else {
      throw new Error('No previous page in browser history.');
    }
  } else if (action === 'click') {
    const target = String(params.target ?? params.selector ?? '').trim();
    if (!target) throw new Error('target is required for click');
    const res = await bw.webContents.executeJavaScript(`(() => {
      const t = ${JSON.stringify(target)};
      const numMatch = t.match(/^\\[?(\\d+)\\]?$/);
      if (numMatch) {
        const idx = Number(numMatch[1]) - 1;
        const a = document.querySelectorAll('a[href]')[idx];
        if (a) { a.click(); return { ok: true, kind: 'link', text: (a.innerText || a.href).trim() }; }
        const b = document.querySelectorAll('button, input[type="submit"], input[type="button"], [role="button"]')[idx];
        if (b) { b.click(); return { ok: true, kind: 'button', text: (b.innerText || b.value || 'button').trim() }; }
      }
      try {
        const direct = document.querySelector(t);
        if (direct) { direct.click(); return { ok: true, kind: direct.tagName.toLowerCase(), text: (direct.innerText || direct.value || t).trim() }; }
      } catch {}
      const lower = t.toLowerCase();
      for (const el of document.querySelectorAll('a[href], button, input[type="submit"], [role="button"]')) {
        const txt = (el.innerText || el.value || el.getAttribute('aria-label') || '').trim();
        if (txt.toLowerCase().includes(lower)) { el.click(); return { ok: true, kind: el.tagName.toLowerCase(), text: txt }; }
      }
      return { ok: false };
    })()`, true);
    if (!res?.ok) throw new Error(`Could not find clickable element matching "${target}"`);
    await settle(900);
  } else if (action === 'fill') {
    const target = String(params.target ?? params.selector ?? '').trim();
    const val = String(params.value ?? '');
    const submit = !!params.submit;
    const res = await bw.webContents.executeJavaScript(`(() => {
      const t = ${JSON.stringify(target)};
      const val = ${JSON.stringify(val)};
      const submit = ${JSON.stringify(submit)};
      const els = [...document.querySelectorAll('input:not([type="hidden"]), textarea, select')];
      let el = null;
      const numMatch = t.match(/^\\[?(\\d+)\\]?$/);
      if (numMatch) el = els[Number(numMatch[1]) - 1] || null;
      if (!el) { try { el = document.querySelector(t); } catch {} }
      if (!el) {
        const low = t.toLowerCase();
        el = els.find((x) => [x.name, x.id, x.placeholder, x.getAttribute('aria-label')].some((v) => String(v || '').toLowerCase().includes(low))) || null;
      }
      if (!el) return { ok: false };
      el.focus();
      el.value = val;
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      if (submit && el.form) {
        if (typeof el.form.requestSubmit === 'function') el.form.requestSubmit();
        else el.form.submit();
      }
      return { ok: true, name: el.name || el.id || el.tagName };
    })()`, true);
    if (!res?.ok) throw new Error(`Could not find input matching "${target}"`);
    await settle(submit ? 900 : 250);
  }

  let snap = await bw.webContents.executeJavaScript(DOM_SNAPSHOT_JS, true).catch(() => ({
    url: bw.webContents.getURL(), title: bw.webContents.getTitle(), text: '', links: [], buttons: [], inputs: [], captchaBlocked: false,
  }));
  if (params.selector && action === 'extract') {
    const selText = await bw.webContents.executeJavaScript(`(() => {
      const el = document.querySelector(${JSON.stringify(String(params.selector))});
      return el ? el.innerText : '';
    })()`, true).catch(() => '');
    if (selText) snap.selectedText = selText;
  }
  if (action === 'extract') snap.mainText = await bw.webContents.executeJavaScript(MAIN_TEXT_JS, true).catch(() => '');
  let screenshot = null;
  if (action === 'screenshot' || action === 'navigate' || action === 'click') {
    try {
      const img = await bw.webContents.capturePage();
      screenshot = img.resize({ width: 960 }).toDataURL();
    } catch { /* ignore capture errors */ }
  }
  return { ...snap, screenshot, engine: 'electron' };
};

app.setAppUserModelId('Comedy Harness'); // Windows shows the app's notifications under this name
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  // Configure the embedded server before loading it.
  process.env.COMEDY_EMBEDDED = '1';
  process.env.COMEDY_PORT ||= '7778';
  process.env.COMEDY_DATA ||= path.join(app.getPath('userData'), 'data');
  // Chats from the browser version (data/ in the project folder) are merged in at start.
  // Packaged: <project>/dist/Comedy Harness-win32-x64/Comedy Harness.exe -> <project>/data. From source: <project>/data.
  process.env.COMEDY_LEGACY_DATA ||= app.isPackaged
    ? path.resolve(path.dirname(process.execPath), '..', '..', 'data')
    : path.join(here, '..', 'data');

  let win = null; // the main window
  const appWindows = new Set(); // every window that shows the app (main, more chats, Quick Entry)
  const quitting = { value: false };
  let desk = null;
  let pendingLink = '';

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
    let port;
    let server;
    try {
      server = await import('../server.js');
      port = await server.ready;
    } catch (e) {
      dialog.showErrorBox('Comedy Harness could not start', String(e?.stack || e));
      app.quit();
      return;
    }
    const base = `http://127.0.0.1:${port}`;
    mainBase = base;

    Menu.setApplicationMenu(null);
    // The page's own top bar doubles as the title bar, and the page also draws the three window buttons
    // (#win-ctl). Windows' own buttons can't be moved, and at 125% scaling their symbols sat 1–2 pixels high.
    const BAR = { dark: { color: '#1f1f1f' }, light: { color: '#f4f4f4' } };
    nativeTheme.themeSource = 'dark'; // dark scrollbars, form controls and dialogs even when Windows is in light mode
    // The page talks to the window through electron/preload.cjs (window.comedyDesktop). Each call is checked: it
    // must come from one of the app's own windows, in its top frame (not an artifact or a page inside it).
    const senderWin = (e) => BrowserWindow.fromWebContents(e.sender);
    const fromApp = (e) => { const w = senderWin(e); return !!w && appWindows.has(w) && !w.isDestroyed() && e.senderFrame === e.sender.mainFrame && String(e.senderFrame?.url || '').startsWith(base); };

    // One app window: the main one, or a chat on its own (query: "?chat=<id>").
    const makeWindow = ({ query = '', main = false } = {}) => {
      const w = new BrowserWindow({
        width: main ? 1280 : 1100, height: main ? 840 : 780, minWidth: 420, minHeight: 520,
        title: 'Comedy Harness',
        titleBarStyle: 'hidden',
        icon: path.join(here, '..', 'build', 'icon.png'),
        backgroundColor: BAR.dark.color,
        show: false,
        webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: true, preload: path.join(here, 'preload.cjs'), webviewTag: false },
      });
      appWindows.add(w);
      // The main window opens maximized (unless it starts hidden in the tray); others open next to it.
      w.once('ready-to-show', () => { if (main && desk?.hiddenStart) return; if (main) w.maximize(); w.show(); });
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
        if (url.startsWith(base)) return;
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
      // If the page crashes, reload it; chats were saved as they went.
      w.webContents.on('render-process-gone', (_e, details) => { if (details.reason !== 'clean-exit' && !w.isDestroyed()) w.webContents.reload(); });
      // The page blocks closing while the agent is working; ask instead of silently refusing.
      w.webContents.on('will-prevent-unload', (e) => {
        const choice = dialog.showMessageBoxSync(w, {
          type: 'question', buttons: [server.serverT('Close anyway'), server.serverT('Keep working')], defaultId: 1, cancelId: 1,
          title: 'Comedy Harness', message: server.serverT('The agent is still working.'), detail: server.serverT('Closing now stops it mid-act. Close anyway?'),
        });
        if (choice === 0) e.preventDefault();
      });
      // Developer tools on F12 / Ctrl+Shift+I, reload on Ctrl+R (there is no menu bar).
      w.webContents.on('before-input-event', (e, input) => {
        if (input.type !== 'keyDown') return;
        if (input.key === 'F12' || (input.control && input.shift && input.key.toLowerCase() === 'i')) w.webContents.toggleDevTools();
        if (input.control && !input.shift && input.key.toLowerCase() === 'r') w.webContents.reload();
      });
      w.on('closed', () => {
        appWindows.delete(w);
        if (liveIn === w) showLive(w, null);
        if (w === win) {
          if (auxHost && !auxHost.isDestroyed()) { try { auxHost.destroy(); } catch { /* gone */ } }
          auxHost = null; auxView = null; win = null;
          if (!desk?.keepInTray?.()) app.quit(); // a hidden Quick Entry window must not keep the app running
        }
      });
      w.loadURL(`${base}/${query}`);
      return w;
    };

    win = makeWindow({ main: true });
    // The app's own page may show notifications (a reply done while it is in the background) and use the clipboard
    // (Copy and Paste in its right-click menu); nothing else is granted (no camera, microphone or location).
    const APP_PERMS = new Set(['notifications', 'clipboard-read', 'clipboard-sanitized-write', 'fullscreen']);
    win.webContents.session.setPermissionRequestHandler((wc, perm, cb) => cb(APP_PERMS.has(perm) && appWindows.has(BrowserWindow.fromWebContents(wc))));
    win.webContents.session.setPermissionCheckHandler((wc, perm) => APP_PERMS.has(perm) && !!wc && appWindows.has(BrowserWindow.fromWebContents(wc)));

    desk = setupDesktop({ here, base, server, makeWindow, mainWindow: () => win, appWindows, quitting });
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
      const r = await dialog.showOpenDialog(senderWin(e), { title: String(title || 'Choose a folder'), defaultPath: start || undefined, properties: ['openDirectory', 'createDirectory', 'dontAddToRecent'] });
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
    // The live browser in the Browser pane, and picking an element on its page.
    ipcMain.handle('ch:browser-view', async (e, { bounds } = {}) => {
      if (!fromApp(e)) return false;
      if (bounds) await ensureAuxBrowserWindow();
      return showLive(senderWin(e), bounds || null);
    });
    ipcMain.handle('ch:browser-pick', async (e) => (fromApp(e) ? global.electronBrowserPick().catch(() => null) : null));

    // Artifacts: a page in a window of its own ("Open as app"; slides full screen with Present), or printed to a PDF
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
        const pdf = await w.webContents.printToPDF({ printBackground: true, pageSize: 'A4', margins: { marginType: 'default' } });
        const r = await dialog.showSaveDialog(senderWin(e), { defaultPath: path.join(app.getPath('documents'), `${String(name || 'document').replace(/[\\/:*?"<>|]+/g, ' ').slice(0, 80)}.pdf`), filters: [{ name: 'PDF', extensions: ['pdf'] }] });
        if (r.canceled || !r.filePath) return '';
        fs.writeFileSync(r.filePath, pdf);
        return r.filePath;
      } finally { w.destroy(); }
    });

    app.on('before-quit', () => { quitting.value = true; });
  });

  // With the tray on, closing the last window keeps the app running there (Quit in its menu ends it).
  app.on('window-all-closed', () => { if (!desk?.keepInTray?.()) app.quit(); });
  // (An Ollama that Comedy Harness started keeps running after it closes, so the next start finds the model loaded:
  // server.js startOllama.)
}
