// The Chromium-based browsers on this PC, and one of them opened on its extensions page (Settings → Your Browser → "Set Up
// in Chrome", `comedy browser setup chrome`).
//
// The page can't just be opened. A browser that a program starts with chrome://extensions shows a new tab instead: Chromium
// lets only web addresses, files and about:blank in that way (startup_tab_provider.cc), so that no program can put a user on
// a page where things can be switched on. The address has to come from the address bar:
//   Windows: the browser opens an empty tab, and a small helper writes the address into that tab's address bar and sends
//            Enter to that window (addressbar.cs). No key is pressed, and no other tab is touched.
//   macOS:   `open -a` hands the address over the way a click on a link does, and there the browser takes it.
//   Linux:   X11: an empty tab again, and the address typed into it while that window is in front (lib/computer/x11.js).
//            Wayland lets no program type into another one: the browser opens, and Settings shows the address to paste.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { ask, askAll } from './ask.js';
import { compileCsharpHelper, findCsc } from './csc.js';
import { findBrowsers, openExtensionsPage } from './userbrowser.js';
import { connectX11 } from './computer/x11.js';
import { createX11Native, linuxSession } from './computer/backends/linux.js';

const EMPTY = 'about:blank';
// How long a browser that isn't open yet may take until its first window is there. On a slow PC the first start after the PC's own took 40
// seconds, and the app had given up after 12: it said that the page doesn't open by itself while the browser was still starting.
const START_MS = 60000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const list = (dir) => { try { return fs.readdirSync(dir); } catch { return []; } };
const read = (file) => { try { return fs.readFileSync(file, 'utf8'); } catch { return ''; } };
const real = (file) => { try { return fs.realpathSync(file); } catch { return file; } };

// ---- the browsers
// What every program built from Chromium has beside it (in its folder, or in the one named after its version), some under a
// name of its own: opera_100_percent.pak, msedge_elf.dll. Firefox and the others have none of it.
const PARTS = /^(?:\w+_100_percent\.pak|\w+_elf\.dll|resources\.pak)$/i;
const isChromium = (dir) => list(dir).some((n) => PARTS.test(n) || (/^\d+(?:\.\d+)+$/.test(n) && list(path.join(dir, n)).some((m) => PARTS.test(m))));
const shortName = (s) => String(s).replace(/^(?:Google|Microsoft) (?=Chrome|Edge)/, '').replace(/ (?:Stable|Browser)$/, '').trim();
const pageOf = (name) => (/^Edge\b/.test(name) ? 'edge://extensions' : 'chrome://extensions'); // (every other one takes chrome:// as its own)

// Windows: every browser says there where it is, so that it can be chosen as the default one.
export function parseStartMenu(text) {
  const out = new Map(); let id = ''; let command = false;
  for (const line of String(text).split(/\r?\n/)) {
    const key = /^HKEY_\S.*?\\StartMenuInternet\\([^\\]+)(.*)$/i.exec(line);
    if (key) { id = key[1]; command = /^\\shell\\open\\command$/i.test(key[2]); if (key[2] && !command) id = ''; continue; }
    const value = /^\s+\(.+?\)\s+REG_(?:EXPAND_)?SZ\s+(.+?)\s*$/.exec(line)?.[1]; // the key's own value, "(Default)" in the PC's language
    if (!id || !value) continue;
    const b = out.get(id) || out.set(id, { name: id, exe: '' }).get(id);
    if (command) b.exe = /^"([^"]+)"/.exec(value)?.[1] || value; else b.name = value;
  }
  return [...out.values()].filter((b) => b.exe);
}
function windowsOthers() {
  return askAll(['HKLM', 'HKCU'].map((root) => ({ file: 'reg', args: ['query', `${root}\\SOFTWARE\\Clients\\StartMenuInternet`, '/s'] })))
    .flatMap((r) => (r.status === 0 ? parseStartMenu(r.stdout) : [])).filter((b) => fs.existsSync(b.exe) && isChromium(path.dirname(b.exe)));
}
// macOS: the apps that open web pages and bring a Chromium of their own (Electron apps bring one, too, but aren't browsers).
function macOthers({ home, dirs = ['/Applications', path.join(home, 'Applications')] }) {
  return dirs.flatMap((dir) => list(dir).filter((n) => n.endsWith('.app')).map((n) => path.join(dir, n, 'Contents'))).filter((c) => list(path.join(c, 'Frameworks')).some((f) => / Framework\.framework$/.test(f) && !/^(?:Electron|Chromium Embedded) /.test(f)
    && fs.existsSync(path.join(c, 'Frameworks', f, 'Resources', 'chrome_100_percent.pak')))).map((c) => {
    const r = ask({ file: '/usr/bin/plutil', args: ['-convert', 'json', '-o', '-', path.join(c, 'Info.plist')] });
    let i = null; try { i = JSON.parse(r.stdout); } catch { return null; }
    const web = (i.CFBundleURLTypes || []).some((t) => (t.CFBundleURLSchemes || []).includes('https'));
    return web && i.CFBundleExecutable ? { name: path.basename(path.dirname(c), '.app'), exe: path.join(c, 'MacOS', i.CFBundleExecutable), dir: String(i.CrProductDirName || '') } : null;
  }).filter(Boolean);
}
// Linux: the menu entries that open web pages.
function linuxOthers({ home, env, dirs = ['/usr/share/applications', '/usr/local/share/applications', path.join(home, '.local', 'share', 'applications')] }) {
  return dirs.flatMap((dir) => list(dir).filter((n) => n.endsWith('.desktop')).map((n) => read(path.join(dir, n)))).filter((t) => /^MimeType=.*x-scheme-handler\/https/m.test(t)).map((t) => {
    const cmd = /^Exec=(?:"([^"]+)"|(\S+))/m.exec(t); const run = cmd?.[1] || cmd?.[2] || '';
    const exe = path.isAbsolute(run) ? run : String(env.PATH || '').split(':').map((d) => path.join(d, run)).find((f) => run && fs.existsSync(f)) || '';
    return { name: /^Name=(.+)$/m.exec(t)?.[1].trim() || path.basename(run), exe };
  }).filter((b) => b.exe && fs.existsSync(b.exe) && isChromium(path.dirname(real(b.exe))));
}

// The ones known by name (lib/userbrowser.js findBrowsers), then every other Chromium-based one that is found. It asks other
// programs (lib/ask.js): `await answered(() => allBrowsers())` where the window must not wait.
export function allBrowsers({ platform = process.platform, env = process.env, home = env.HOME || env.USERPROFILE || os.homedir(), known = findBrowsers({ env, platform }), dirs } = {}) {
  const others = platform === 'win32' ? windowsOthers() : platform === 'darwin' ? macOthers({ home, dirs }) : linuxOthers({ home, env, dirs });
  const out = [...known]; const same = (f) => (platform === 'win32' ? real(f).toLowerCase() : real(f));
  for (const b of others) {
    const name = shortName(b.name);
    if (!out.some((k) => same(k.exe) === same(b.exe) || k.name.toLowerCase() === name.toLowerCase())) out.push({ ...b, name, page: pageOf(name) });
  }
  return out;
}

// ---- the page
// Windows. The helper is built once by the compiler that is part of Windows (lib/csc.js), like the other small ones.
async function onWindows() {
  const wpf = path.join(path.dirname(findCsc() || ''), 'WPF');
  const exe = await compileCsharpHelper({
    prefix: 'comedy-addressbar', label: 'the address bar helper', sources: [fileURLToPath(new URL('./addressbar.cs', import.meta.url))],
    flags: ['/nologo', '/target:winexe', '/optimize+', ...['UIAutomationClient.dll', 'UIAutomationTypes.dll', 'WindowsBase.dll'].map((n) => `/r:${path.join(wpf, n)}`)],
  });
  return (b) => new Promise((resolve) => { execFile(exe, [path.dirname(b.exe), b.page, '12000', String(START_MS)], { windowsHide: true, timeout: START_MS + 25000 }, (e, out) => resolve(!e && /^shown/.test(out))); });
}
// Linux with X11. The keys go to the window in front, so it is asked before each step whether that is still the empty tab.
async function onX11({ env = process.env, connect = () => connectX11({ display: env.DISPLAY }), wait = sleep } = {}) {
  if (linuxSession(env) !== 'x11') return null;
  const x = await connect();
  if (!(await x.queryExtension('XTEST'))) { x.close(); return null; }
  return async (b, starting) => { try { return await typeAddress(createX11Native(x), b.page, wait, starting); } finally { x.close(); } };
}
// starting: (the windows that are open) -> true while the browser is still on its way. The 10 seconds for the empty tab count from its first window.
export async function typeAddress(hands, page, wait = sleep, starting = () => false) {
  const empty = (w) => String(w?.title || '').startsWith(EMPTY);
  let win = null;
  for (let i = 0, all = 0; i < 100 && !win; i++, all++) {
    const front = await hands.foreground();
    if (empty(front)) win = front;
    else {
      if (i % 20 === 19) { const open = await hands.windows(); const w = open.find(empty); if (w) await hands.window({ hwnd: w.hwnd, op: 'focus' }); else if (all < START_MS / 100 && starting(open)) i = -1; }
      await wait(100);
    }
  }
  if (!win) return false;
  // (Delete: the rest that the address bar adds by itself, like the /shortcuts of a page that was open before)
  for (const step of [() => hands.key({ keys: ['ctrl+l'] }), () => hands.type({ text: page }), () => hands.key({ keys: ['delete', 'enter'] })]) {
    const front = await hands.foreground();
    if (front.hwnd !== win.hwnd || !empty(front)) return false;
    await step(); await wait(100);
  }
  for (let i = 0; i < 30; i++) { const w = (await hands.windows()).find((q) => q.hwnd === win.hwnd); if (w && !empty(w)) return true; await wait(100); }
  return false;
}
// macOS. (chrome:// for every one but Edge: an address that comes this way isn't rewritten from brave:// or opera://.)
const onMac = (b, run) => new Promise((resolve) => {
  const app = /^.*?\.app(?=\/)/.exec(b.exe)?.[0] || b.exe;
  const child = run('/usr/bin/open', ['-a', app, pageOf(b.name)], { stdio: 'ignore' });
  child.on('error', () => resolve(false)); child.on('exit', (code) => resolve(code === 0));
});

// That browser on its extensions page: { ok, browser, page, shown }. shown false: the browser is open, but the user has to
// paste the page's address (Settings and the terminal show it then).
export async function showExtensionsPage(name, { browsers = allBrowsers(), platform = process.platform, run = spawn, hands = platform === 'win32' ? onWindows : onX11 } = {}) {
  const b = browsers.find((x) => x.name.toLowerCase() === String(name || '').trim().toLowerCase());
  if (b && platform === 'darwin') return { ok: true, browser: b.name, page: b.page, shown: await onMac(b, run) };
  const go = b ? await Promise.resolve().then(() => hands()).catch(() => null) : null;
  let child = null; const r = openExtensionsPage(b ? b.name : name, { browsers, run: (...a) => (child = run(...a)), ...(go ? { address: EMPTY } : {}) }); // (says so when that browser isn't there)
  const starting = (open) => child?.exitCode === null && !child.signalCode && !open.some((w) => w.pid === child.pid); // (one that was open already takes the tab, and the program that was started ends)
  return { ...r, shown: go ? await go(b, starting).catch(() => false) : false };
}
