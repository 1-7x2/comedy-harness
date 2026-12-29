// The user's own browser: the Comedy Harness Bridge extension (extension/) talks to a native messaging host
// (lib/bridgehost.mjs), which asks this server for work and posts the answers. createUserBrowser() is that meeting
// point: call(action, args) waits for the browser's answer; next() is the host's long request.
// setupBridge / removeBridge / bridgeInfo put the extension and the host where the browsers look for them:
// on Windows a registry key per browser (HKCU, no admin), on macOS and Linux a file per browser.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync, spawn } from 'node:child_process';
import { askAll } from './ask.js';

export const BRIDGE_HOST = 'com.comedy.harness';
export const EXTENSION_ID = 'oioomdoecjngjnkhknkednpkkbiihfhl'; // from the key in extension/manifest.json
const SEEN_MS = 90000; // the host asks again every 25 s while idle; a slow request must not look like a browser that left

const newer = (a, b) => String(a).localeCompare(String(b), 'en', { numeric: true }) > 0;

export function createUserBrowser() {
  const queue = [];
  const waiters = [];
  const pending = new Map();
  const seen = new Map(); // host (its id; one from before 2026-12-26 has none: the browser's name) -> { browser, version, at }
  const told = new Set(); // hosts whose extension was told that there is a newer one
  let current = ''; // the host the last call went to
  let seq = 0;
  // The connected ones: [host, name]. A second Chrome (another profile) is "Chrome 2".
  const here = () => {
    const now = Date.now(); const count = {};
    return [...seen].filter(([, b]) => now - b.at < SEEN_MS).map(([host, { browser }]) => { count[browser] = (count[browser] || 0) + 1; return [host, count[browser] > 1 ? `${browser} ${count[browser]}` : browser]; });
  };
  // The browser a call goes to: the one it names, or the one used last. It stays the same one, because the number of a
  // tab or of an element means nothing in another browser.
  const pick = (name) => {
    const list = here();
    if (!name) return list.some(([host]) => host === current) ? current : list[0]?.[0] || '';
    const hit = list.find(([, n]) => n.toLowerCase() === String(name).trim().toLowerCase());
    if (!hit) throw new Error(`${name} is not connected. Connected: ${list.map(([, n]) => n).join(', ') || 'none'}.`);
    return hit[0];
  };
  const isFor = (host) => (c) => !c.to || c.to === host;
  const take = (host) => {
    const mine = queue.filter(isFor(host));
    for (const c of mine) { queue.splice(queue.indexOf(c), 1); const p = pending.get(c.id); if (p) p.host = host; }
    if (mine.length) current = host;
    return mine.map(({ id, action, args }) => ({ id, action, args }));
  };
  const flush = () => { for (const w of [...waiters]) if (queue.some(isFor(w.host))) { waiters.splice(waiters.indexOf(w), 1); clearTimeout(w.timer); w.resolve(take(w.host)); } };
  // A host whose request ended while it waited is gone: the browser was closed, or the extension turned off. It isn't
  // connected any more, and what it was asked for never comes.
  const gone = (host) => {
    seen.delete(host);
    for (const [id, p] of pending) if (p.host === host) { pending.delete(id); clearTimeout(p.timer); const i = queue.findIndex((c) => c.id === id); if (i >= 0) queue.splice(i, 1); p.reject(new Error('The browser was closed, or its extension was turned off.')); }
  };
  return {
    status() {
      const now = Date.now();
      const browsers = [...seen.values()].filter((b) => now - b.at < SEEN_MS).map(({ browser, version }) => ({ browser, version }));
      return { connected: browsers.length > 0, browsers };
    },
    // Which one the last call went to, and the others that could be named.
    names() { const list = here(); return { used: list.find(([host]) => host === current)?.[1] || '', others: list.filter(([host]) => host !== current).map(([, n]) => n) }; },
    // The host's long request: the waiting requests at once, or [] after 25 s. onClose: the request went away.
    // who.latest: the extension's version on disk. A browser that stayed open while the app was updated runs the old one
    // until it hears of the new one: a host tells it only when it starts (lib/bridgehost.mjs), so this does, once.
    next(who = {}, onClose) {
      const name = String(who.browser || 'browser').slice(0, 30);
      const host = String(who.id || name).slice(0, 60);
      if (host !== 'browser') seen.delete('browser');
      if (who.latest && who.version && !told.has(host) && newer(who.latest, who.version)) { told.add(host); seen.delete(host); return Promise.resolve([{ type: 'reload', version: who.latest }]); }
      seen.set(host, { browser: name, version: String(who.version || '').slice(0, 20), at: Date.now() });
      if (queue.some(isFor(host))) return Promise.resolve(take(host));
      return new Promise((resolve) => {
        const w = { resolve, host, old: !who.id };
        w.timer = setTimeout(() => { const i = waiters.indexOf(w); if (i >= 0) waiters.splice(i, 1); resolve([]); }, 25000);
        w.timer.unref?.();
        waiters.push(w);
        onClose?.(() => { const i = waiters.indexOf(w); if (i < 0) return; waiters.splice(i, 1); clearTimeout(w.timer); if (!waiters.some((x) => x.host === host)) gone(host); });
      });
    },
    result(r) {
      const p = pending.get(r?.id);
      if (!p) return false;
      pending.delete(r.id); clearTimeout(p.timer);
      if (r.ok) p.resolve(r.value); else p.reject(new Error(String(r.error || 'The browser could not do it.')));
      return true;
    },
    async call(action, args = {}, ms = 60000, browser = '') {
      const id = `b${++seq}`;
      const to = pick(browser);
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          pending.delete(id);
          const i = queue.findIndex((c) => c.id === id); if (i >= 0) queue.splice(i, 1);
          reject(new Error('The browser did not answer in time. Is it open, with Comedy Harness Bridge on (not paused)?'));
        }, ms);
        pending.set(id, { resolve, reject, timer, host: to });
        queue.push({ id, action, args, to });
        flush();
      });
    },
    // Your Browser was removed: nobody counts as connected any more, and every host that waits for work is told to end.
    // A host sees by itself that its file is gone; one from before 2026-12-26 (old) doesn't, but it passes these commands
    // on, and the extension then starts anew (extension/background.js), which ends its host. wait: how long the extension's
    // folder has to stay for that. Deleted at once, the browser finds nothing to start and throws the extension out.
    leave() {
      const commands = [{ type: 'reload', version: `removed ${Date.now()}` }];
      const wait = waiters.some((w) => w.old) ? 1000 : 0;
      seen.clear(); queue.length = 0; current = '';
      for (const p of pending.values()) { clearTimeout(p.timer); p.reject(new Error('Your Browser was removed in Settings.')); }
      pending.clear();
      for (const w of waiters.splice(0)) { clearTimeout(w.timer); w.resolve(commands); }
      return { commands, wait };
    },
  };
}

// The terminal (`comedy`) and the IDEs run in a process of their own, but the browser is connected to the running app: the
// call goes there. The yes it has already (every call asks) becomes the app's one-time approval for exactly this call
// (lib/approvals.js). null: the app isn't running, or no browser is connected to it.
export async function callInApp({ data, args = {} }) {
  const ask = async (p, body, ms) => (await fetch(`http://127.0.0.1:${port}${p}`, { method: body ? 'POST' : 'GET', headers: { 'x-comedy': '1', 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(ms) })).json();
  let port = 0;
  try {
    port = Number(JSON.parse(fs.readFileSync(path.join(data, 'browser-bridge.json'), 'utf8')).port) || 0;
    if (!port || !(await ask('/api/userbrowser/status', null, 3000)).connected) return null;
  } catch { return null; }
  const { id } = await ask('/api/approvals', { tool: 'user_browser', args, by: 'cli' }, 5000);
  const r = await ask('/api/tools/user_browser', { args, approval: id }, 65000);
  if (!r.ok) throw new Error(String(r.output || r.error || 'The app could not do it.').replace(/^Error: /, ''));
  return { text: r.output, meta: r.meta || null };
}

// Where each browser looks for native messaging hosts. Opera and every other one built from Chromium look where Chrome does
// (Chromium's launch_context_win.cc, Opera's help), Edge there too when its own place has nothing.
const WIN_KEYS = {
  Chrome: 'HKCU\\Software\\Google\\Chrome\\NativeMessagingHosts',
  Edge: 'HKCU\\Software\\Microsoft\\Edge\\NativeMessagingHosts',
  Brave: 'HKCU\\Software\\BraveSoftware\\Brave-Browser\\NativeMessagingHosts',
  Chromium: 'HKCU\\Software\\Chromium\\NativeMessagingHosts',
  Vivaldi: 'HKCU\\Software\\Vivaldi\\NativeMessagingHosts',
};
function unixPlaces() {
  const h = os.homedir(); const mac = process.platform === 'darwin';
  const base = mac ? path.join(h, 'Library', 'Application Support') : path.join(h, '.config');
  return Object.entries(mac
    ? { Chrome: 'Google/Chrome', Edge: 'Microsoft Edge', Brave: 'BraveSoftware/Brave-Browser', Chromium: 'Chromium', Vivaldi: 'Vivaldi', Opera: 'com.operasoftware.Opera', 'Opera GX': 'com.operasoftware.OperaGX' }
    : { Chrome: 'google-chrome', Edge: 'microsoft-edge', Brave: 'BraveSoftware/Brave-Browser', Chromium: 'chromium', Vivaldi: 'vivaldi', Opera: 'opera' })
    .map(([name, d]) => [name, path.join(base, d, 'NativeMessagingHosts')]);
}
const OWN_PLACE = Object.keys(WIN_KEYS); // (the others use Chrome's)
// macOS and Linux: the folder of a browser that isn't in the list above. On macOS the app names it (lib/extensionspage.js);
// on Linux it is a folder in ~/.config that looks like a Chromium browser's: "Local State" and a first profile.
function moreDirs(browsers) {
  const h = os.homedir();
  if (process.platform === 'darwin') return browsers.filter((b) => b.dir).map((b) => path.join(h, 'Library', 'Application Support', b.dir, 'NativeMessagingHosts'));
  const c = path.join(h, '.config'); const folders = (d) => { try { return fs.readdirSync(d, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => path.join(d, e.name)); } catch { return []; } };
  const profile = (d) => fs.existsSync(path.join(d, 'Local State')) && fs.existsSync(path.join(d, 'Default', 'Preferences'));
  return folders(c).flatMap((d) => [d, ...folders(d)]).filter(profile).map((d) => path.join(d, 'NativeMessagingHosts'));
}
const bridgeDir = (data) => path.join(data, 'browser-bridge');
const manifestOf = (data) => path.join(bridgeDir(data), `${BRIDGE_HOST}.json`);
export const extensionDir = (data) => path.join(data, 'browser-extension');
export function extensionVersion(data) { try { return String(JSON.parse(fs.readFileSync(path.join(extensionDir(data), 'manifest.json'), 'utf8')).version || ''); } catch { return ''; } }
// Set up and not removed since: a host that asks for work without this is one that outlived the removal.
export const bridgeThere = (data) => fs.existsSync(manifestOf(data));
// File by file (fs.cpSync cannot read from inside app.asar). The folder itself stays: Chrome loads the unpacked
// extension from it, and removing it under a running browser is how an extension "disappears". Unchanged files are
// left untouched.
function copyDir(from, to) {
  fs.mkdirSync(to, { recursive: true });
  const want = new Set(fs.readdirSync(from));
  for (const e of fs.readdirSync(to, { withFileTypes: true })) if (!want.has(e.name)) fs.rmSync(path.join(to, e.name), { recursive: true, force: true });
  for (const e of fs.readdirSync(from, { withFileTypes: true })) {
    const src = path.join(from, e.name);
    const dst = path.join(to, e.name);
    if (e.isDirectory()) { copyDir(src, dst); continue; }
    const data = fs.readFileSync(src);
    let same = false;
    try { same = Buffer.compare(fs.readFileSync(dst), data) === 0; } catch { /* new file */ }
    if (!same) fs.writeFileSync(dst, data);
  }
}

// Copies the extension and the host out of the app (an installed app keeps them inside app.asar, where a browser
// cannot load them) and registers the host. node: the Node.js that runs the host.
//
// Windows: the manifest's path must be a real executable. Chrome and Edge start a native host with CreateProcess,
// which cannot run a .bat (that was why "Set up, but no browser is connected yet" stayed after setup). host.exe is
// lib/bridge-launcher.exe (a tiny .NET program, source in lib/bridge-launcher.cs) and reads host.conf next to it.
function windowsHost(dir, root, node, data) {
  const exe = path.join(dir, 'host.exe');
  const bundled = path.join(root, 'lib', 'bridge-launcher.exe');
  let replaced = false;
  try {
    if (fs.existsSync(bundled)) { fs.copyFileSync(bundled, exe); replaced = true; }
  } catch { /* the launcher is running in the browser: the copy that is there is the same program */ }
  if (!replaced && !fs.existsSync(exe)) {
    // No bundled launcher (a source checkout without it): build it with the .NET compiler that comes with Windows.
    const source = path.join(root, 'lib', 'bridge-launcher.cs');
    const csc = [
      path.join(process.env.WINDIR || 'C:\\Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe'),
      path.join(process.env.WINDIR || 'C:\\Windows', 'Microsoft.NET', 'Framework', 'v4.0.30319', 'csc.exe'),
    ].find((f) => fs.existsSync(f));
    if (!csc) throw new Error('The browser bridge needs its small Windows program, which is missing (lib/bridge-launcher.exe).');
    execFileSync(csc, ['/nologo', '/target:winexe', '/optimize+', `/out:${exe}`, source], { stdio: 'ignore', windowsHide: true, timeout: 60000 });
  }
  // Three lines: the Node to run, the host script, the data folder (paths cannot contain a line break).
  fs.writeFileSync(path.join(dir, 'host.conf'), `${node}\n${path.join(dir, 'host.mjs')}\n${data}\n`, 'utf8');
  return exe;
}

// browsers: the ones on this PC (allBrowsers in lib/extensionspage.js knows more of them than findBrowsers here).
export function setupBridge({ data, root, node, browsers = findBrowsers() }) {
  if (!node) throw new Error('The bridge needs Node.js on this PC (nodejs.org) to run its small helper.');
  const dir = bridgeDir(data);
  fs.mkdirSync(dir, { recursive: true });
  copyDir(path.join(root, 'extension'), extensionDir(data));
  fs.copyFileSync(path.join(root, 'lib', 'bridgehost.mjs'), path.join(dir, 'host.mjs'));
  const win = process.platform === 'win32';
  // Old setups wrote a .bat, which Chrome and Edge cannot start. Remove the old launchers so only the working one stands.
  for (const name of ['host.bat', 'host.sh']) fs.rmSync(path.join(dir, name), { force: true });
  if (!win) fs.rmSync(path.join(dir, 'host.exe'), { force: true });
  let launcher;
  if (win) launcher = windowsHost(dir, root, node, data);
  else {
    const shQ = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;
    launcher = path.join(dir, 'host.sh');
    fs.rmSync(path.join(dir, 'host.conf'), { force: true });
    fs.writeFileSync(launcher, `#!/bin/sh\nexec ${shQ(node)} ${shQ(path.join(dir, 'host.mjs'))} ${shQ(data)} "$@"\n`);
    fs.chmodSync(launcher, 0o755);
  }
  const manifest = { name: BRIDGE_HOST, description: 'Comedy Harness Bridge', path: launcher, type: 'stdio', allowed_origins: [`chrome-extension://${EXTENSION_ID}/`] };
  const manifestFile = manifestOf(data);
  fs.writeFileSync(manifestFile, JSON.stringify(manifest, null, 2));
  const done = win ? registerWindows({ manifestFile, browsers }) : registerUnix({ data, manifest, browsers });
  if (!done.length) throw new Error('No browser based on Chromium was found (Chrome, Edge, Brave, Opera, Vivaldi or another one). Open the browser once, then set it up again.');
  return { extensionDir: extensionDir(data), registered: done, host: launcher };
}
const regExe = (args) => { try { execFileSync('reg', args, { stdio: 'ignore', windowsHide: true }); return true; } catch { return false; } };
// Only for browsers that have run for this user (their own key is there), and Chrome's as soon as there is one that looks
// there without being Chrome. Returns the names of the browsers that now find the helper.
export function registerWindows({ manifestFile, browsers = [], reg = regExe }) {
  const done = [];
  const others = browsers.map((b) => b.name).filter((n) => !OWN_PLACE.includes(n));
  const borrowed = browsers.some((b) => b.name !== 'Chrome' && b.name !== 'Edge');
  for (const [name, key] of Object.entries(WIN_KEYS)) {
    const own = reg(['query', key.replace(/\\NativeMessagingHosts$/, '')]);
    if (!own && !(name === 'Chrome' && borrowed)) continue;
    if (!reg(['add', `${key}\\${BRIDGE_HOST}`, '/ve', '/t', 'REG_SZ', '/d', manifestFile, '/f'])) continue; // that one failed; the others still count
    if (own) done.push(name);
    if (name === 'Chrome') done.push(...others);
  }
  return done;
}
// The same with a file per browser. Where they were put is written down beside the helper, so that Remove finds them all.
export function registerUnix({ data, manifest, browsers = [] }) {
  const done = []; const put = [];
  const others = browsers.map((b) => b.name).filter((n) => !OWN_PLACE.includes(n));
  const write = (d) => { try { fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, `${BRIDGE_HOST}.json`), JSON.stringify(manifest, null, 2)); put.push(d); return true; } catch { return false; } };
  for (const [name, d] of unixPlaces()) {
    const own = fs.existsSync(path.dirname(d));
    if (!own && !(name === 'Chrome' && others.length)) continue;
    if (!write(d)) continue; // that one failed; the others still count
    if (own) done.push(name);
    if (name === 'Chrome') done.push(...others);
  }
  for (const d of moreDirs(browsers)) if (!put.includes(d) && fs.existsSync(path.dirname(d))) write(d);
  try { fs.writeFileSync(path.join(bridgeDir(data), 'places.json'), JSON.stringify(put)); } catch { /* Remove then looks in the known ones */ }
  return [...new Set(done)];
}
const placesOf = (data) => { try { return JSON.parse(fs.readFileSync(path.join(bridgeDir(data), 'places.json'), 'utf8')).filter((d) => path.basename(d) === 'NativeMessagingHosts'); } catch { return []; } };

// Takes the host away from the browsers, then the files. A browser that is open still runs the host: it ends when its
// file is gone, and letGo tells the ones that wait for work (createUserBrowser's leave), so they notice at once.
// Only this data folder's entries go (or ones that lead nowhere): a copy of the app with a folder of its own, like the
// checks', must not take the browser away from the app the user has.
// The extension sees by itself that both are gone and uninstalls itself (extension/background.js leaveIfRemoved).
export async function removeBridge({ data, letGo = () => {} }) {
  const win = process.platform === 'win32';
  const same = (a, b) => { const [x, y] = [path.resolve(a), path.resolve(b)]; return win ? x.toLowerCase() === y.toLowerCase() : x === y; };
  if (win) {
    for (const key of Object.values(WIN_KEYS)) {
      try {
        const file = /REG_SZ\s+(.+?)\s*$/m.exec(execFileSync('reg', ['query', `${key}\\${BRIDGE_HOST}`, '/ve'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true }))?.[1] || '';
        if (!file || same(file, manifestOf(data)) || !fs.existsSync(file)) execFileSync('reg', ['delete', `${key}\\${BRIDGE_HOST}`, '/f'], { stdio: 'ignore', windowsHide: true });
      } catch { /* was not there */ }
    }
  } else {
    for (const d of new Set([...unixPlaces().map(([, p]) => p), ...placesOf(data)])) {
      const file = path.join(d, `${BRIDGE_HOST}.json`);
      let host = ''; try { host = String(JSON.parse(fs.readFileSync(file, 'utf8')).path || ''); } catch { /* not there, or not readable */ }
      if (!host || same(path.dirname(host), bridgeDir(data)) || !fs.existsSync(host)) fs.rmSync(file, { force: true });
    }
  }
  // These two first: without them it isn't set up any more, whatever happens to the rest.
  for (const file of [manifestOf(data), path.join(bridgeDir(data), 'host.mjs')]) fs.rmSync(file, { force: true });
  const wait = letGo()?.wait || 0;
  // Windows doesn't delete host.exe while it runs: tried again for about four seconds. One that a browser still holds
  // after that stays behind, does nothing, and is used again by the next setup.
  const rm = (dir) => fs.promises.rm(dir, { recursive: true, force: true, maxRetries: 8, retryDelay: 100 }).catch(() => {});
  await rm(bridgeDir(data));
  if (wait) await new Promise((r) => setTimeout(r, wait));
  await rm(extensionDir(data));
}

export function bridgeInfo({ data }) {
  let manifest = null;
  try { manifest = JSON.parse(fs.readFileSync(manifestOf(data), 'utf8')); } catch { /* not set up */ }
  const hostPath = String(manifest?.path || '');
  // On Windows only .exe is startable by a browser; an old host.bat stays on disk but is not a working setup.
  const hostReady = !!hostPath && fs.existsSync(hostPath) && (process.platform !== 'win32' || /\.exe$/i.test(hostPath));
  const extensionReady = fs.existsSync(extensionDir(data));
  return { setup: !!manifest && hostReady && extensionReady, manifest: !!manifest, extensionReady, extensionDir: extensionDir(data), extensionId: EXTENSION_ID, host: hostPath, hostReady };
}

// The browsers on this PC that can load the extension, and the page in each where it is loaded (Settings → Your
// browser → "Set up in Chrome" opens it). Windows and macOS: where each installs itself; Linux: what is on the PATH.
const EXT_PAGE = { Chrome: 'chrome://extensions', Edge: 'edge://extensions', Brave: 'brave://extensions', Opera: 'opera://extensions', 'Opera GX': 'opera://extensions', Vivaldi: 'vivaldi://extensions', Chromium: 'chrome://extensions' };
export function findBrowsers({ env = process.env, platform = process.platform, exists = fs.existsSync, which = whichOf } = {}) {
  const home = env.HOME || env.USERPROFILE || os.homedir();
  const places = platform === 'win32' ? {
    Chrome: [env.PROGRAMFILES, env['PROGRAMFILES(X86)'], env.LOCALAPPDATA].map((b) => b && path.win32.join(b, 'Google', 'Chrome', 'Application', 'chrome.exe')),
    Edge: [env['PROGRAMFILES(X86)'], env.PROGRAMFILES].map((b) => b && path.win32.join(b, 'Microsoft', 'Edge', 'Application', 'msedge.exe')),
    Brave: [env.PROGRAMFILES, env['PROGRAMFILES(X86)'], env.LOCALAPPDATA].map((b) => b && path.win32.join(b, 'BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe')),
    ...Object.fromEntries(['Opera', 'Opera GX'].map((n) => [n, [env.LOCALAPPDATA && path.win32.join(env.LOCALAPPDATA, 'Programs'), env.PROGRAMFILES, env['PROGRAMFILES(X86)']].map((b) => b && path.win32.join(b, n, 'opera.exe'))])),
    Vivaldi: [env.LOCALAPPDATA, env.PROGRAMFILES].map((b) => b && path.win32.join(b, 'Vivaldi', 'Application', 'vivaldi.exe')),
    Chromium: [env.LOCALAPPDATA].map((b) => b && path.win32.join(b, 'Chromium', 'Application', 'chrome.exe')),
  } : platform === 'darwin' ? Object.fromEntries([['Chrome', 'Google Chrome'], ['Edge', 'Microsoft Edge'], ['Brave', 'Brave Browser'], ['Opera', 'Opera'], ['Opera GX', 'Opera GX'], ['Vivaldi', 'Vivaldi'], ['Chromium', 'Chromium']]
    .map(([name, app]) => [name, ['/Applications', path.posix.join(home, 'Applications')].map((d) => path.posix.join(d, `${app}.app`, 'Contents', 'MacOS', app))])) : {
    Chrome: ['google-chrome', 'google-chrome-stable'].map(which), Edge: ['microsoft-edge', 'microsoft-edge-stable'].map(which), Brave: ['brave-browser', 'brave'].map(which), Opera: ['opera', 'opera-stable'].map(which),
    Vivaldi: ['vivaldi', 'vivaldi-stable'].map(which), Chromium: ['chromium', 'chromium-browser'].map(which),
  };
  const there = platform === 'win32' || platform === 'darwin' ? exists : Boolean; // (on Linux, which already found it)
  const out = [];
  for (const [name, list] of Object.entries(places)) { const exe = list.find((f) => f && there(f)); if (exe) out.push({ name, exe, page: EXT_PAGE[name] }); }
  return out;
}
function whichOf(cmd) { const r = askAll([{ file: 'which', args: [cmd], timeout: 3000 }])[0]; return r.status === 0 ? r.stdout.trim().split('\n')[0] : ''; }
// That browser, started with that page (a running browser opens a new tab). The page itself doesn't come up this way any
// more: lib/extensionspage.js showExtensionsPage gets there, from the empty tab it asks for here.
export function openExtensionsPage(name, { browsers = findBrowsers(), run = spawn, address = '' } = {}) {
  const b = browsers.find((x) => x.name === name);
  if (!b) throw new Error(name ? `${name} wasn’t found on this PC.` : 'That browser wasn’t found on this PC.');
  const child = run(b.exe, [address || b.page], { detached: true, stdio: 'ignore', windowsHide: false });
  child.on?.('error', () => { /* the browser went away meanwhile */ });
  child.unref?.();
  return { ok: true, browser: b.name, page: b.page };
}

// The server says where it listens, so the host finds it after a restart, and (the desktop app) how to start it again:
// the extension's Open app starts it from there while it is closed.
export function writeBridgePort(data, port, app = null) {
  try { if (fs.existsSync(bridgeDir(data))) fs.writeFileSync(path.join(data, 'browser-bridge.json'), JSON.stringify(app?.exe ? { port, app: { exe: String(app.exe), args: (app.args || []).map(String) } } : { port })); } catch { /* the bridge then waits */ }
}
export const _forTests = { windowsHost, bridgeDir };
