// Settings → Your Browser → "Set Up in Chrome" (and `comedy browser setup chrome`): the browser really gets to its extensions
// page, in every browser based on Chromium (lib/extensionspage.js, lib/addressbar.cs). Before 2026-12-26 the address was
// handed over on the command line, which browsers ignore: they showed a new tab.
// Nothing here writes the registry or a real browser's folder. The try with real browsers opens windows, so it runs on
// GitHub's machines only, with throwaway profiles.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { allBrowsers, parseStartMenu, showExtensionsPage, typeAddress } from '../../lib/extensionspage.js';
import { findBrowsers, registerWindows, BRIDGE_HOST } from '../../lib/userbrowser.js';
import { compileCsharpHelper, findCsc } from '../../lib/csc.js';
import { ONE_PROCESS } from '../../lib/shot.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-extpage-'));
const started = [];
after(() => {
  for (const p of started) { if (p.exitCode !== null) continue; if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(p.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }); else p.kill('SIGKILL'); }
  try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { /* a browser still ends */ }
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const file = (...p) => { const f = path.join(tmp, ...p); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, ''); return f; };
const child = (code = 0) => ({ on(ev, fn) { if (ev === 'exit') setTimeout(() => fn(code), 5); return this; }, unref() {} });

// ---------------------------------------------------------------- which browsers
test('Opera and Opera GX are found on every system, with their own extensions page', () => {
  const win = findBrowsers({ platform: 'win32', env: { LOCALAPPDATA: 'C:\\L', PROGRAMFILES: 'C:\\PF' }, exists: (f) => ['C:\\L\\Programs\\Opera GX\\opera.exe', 'C:\\PF\\Opera\\opera.exe'].includes(f) });
  assert.deepEqual(win.map((b) => [b.name, b.exe, b.page]), [['Opera', 'C:\\PF\\Opera\\opera.exe', 'opera://extensions'], ['Opera GX', 'C:\\L\\Programs\\Opera GX\\opera.exe', 'opera://extensions']]);
  const mac = findBrowsers({ platform: 'darwin', env: { HOME: '/Users/a' }, exists: (f) => /^\/Applications\/Opera/.test(f) });
  assert.deepEqual(mac.map((b) => b.exe), ['/Applications/Opera.app/Contents/MacOS/Opera', '/Applications/Opera GX.app/Contents/MacOS/Opera GX']);
  assert.deepEqual(findBrowsers({ platform: 'linux', env: { HOME: '/home/a' }, which: (c) => (c === 'opera' ? '/usr/bin/opera' : '') }).map((b) => b.name), ['Opera']);
});

test('Windows: the list of browsers is read in any language, with and without quotes', () => {
  const root = 'HKEY_LOCAL_MACHINE\\SOFTWARE\\Clients\\StartMenuInternet';
  const text = [root, '', `${root}\\Thorium`, '    (Standard)    REG_SZ    Thorium', '', `${root}\\Thorium\\Capabilities`, '    ApplicationName    REG_SZ    Not this', '    (Standard)    REG_SZ    nor this', '',
    `${root}\\Thorium\\shell\\open\\command`, '    (Standard)    REG_SZ    "C:\\Thorium App\\thorium.exe" --x', '', `${root}\\IEXPLORE.EXE`, '    (Standard)    REG_SZ    Internet Explorer', '',
    `${root}\\IEXPLORE.EXE\\shell\\open\\command`, '    (Standard)    REG_SZ    C:\\Program Files\\Internet Explorer\\iexplore.exe', '', `${root}\\Half`, '    (Standard)    REG_SZ    No program', ''].join('\r\n');
  assert.deepEqual(parseStartMenu(text), [{ name: 'Thorium', exe: 'C:\\Thorium App\\thorium.exe' }, { name: 'Internet Explorer', exe: 'C:\\Program Files\\Internet Explorer\\iexplore.exe' }]);
});

test('every other browser based on Chromium is found too, and Firefox and programs that only contain Chromium are not', { skip: process.platform === 'win32' && 'the macOS and Linux lists need their kind of path' }, () => {
  // Linux: the menu entries that open web pages.
  const apps = path.join(tmp, 'apps'); fs.mkdirSync(apps, { recursive: true });
  const entry = (n, exec, mime = 'text/html;x-scheme-handler/https;') => fs.writeFileSync(path.join(apps, `${n}.desktop`), `[Desktop Entry]\nName=${n}\nExec=${exec} %U\nMimeType=${mime}\n`);
  const thorium = file('opt', 'thorium', 'thorium-browser'); file('opt', 'thorium', 'chrome_100_percent.pak');
  entry('Thorium Browser', thorium); entry('Firefox', file('opt', 'firefox', 'firefox'));
  file('opt', 'editor', 'chrome_100_percent.pak'); entry('Editor', file('opt', 'editor', 'editor'), 'text/plain;');
  const beta = file('opt', 'edge-beta', 'microsoft-edge-beta'); file('opt', 'edge-beta', 'resources.pak'); entry('Microsoft Edge Beta', `"${beta}"`);
  entry('Opera Developer', file('opt', 'opera-developer', 'opera-developer')); file('opt', 'opera-developer', 'opera_100_percent.pak'); // (its own name on Chromium's files)
  const chrome = { name: 'Chrome', exe: file('opt', 'chrome', 'google-chrome'), page: 'chrome://extensions' }; file('opt', 'chrome', 'chrome_100_percent.pak'); entry('Google Chrome', chrome.exe);
  const got = allBrowsers({ platform: 'linux', env: { PATH: '' }, home: tmp, known: [chrome], dirs: [apps] });
  assert.deepEqual(got.map((b) => [b.name, b.page]).sort(), [['Chrome', 'chrome://extensions'], ['Edge Beta', 'edge://extensions'], ['Opera Developer', 'chrome://extensions'], ['Thorium', 'chrome://extensions']]);
});

test('Opera and the others find the helper on Windows: they look where Chrome does, also on a PC without Chrome', () => {
  const run = (browsers, there) => { const added = []; const names = registerWindows({ manifestFile: 'M', browsers: browsers.map((name) => ({ name })), reg: (a) => (a[0] === 'query' ? there.includes(a[1]) : added.push(a[1]) > 0) }); return { names, added }; };
  const at = (k) => `HKCU\\Software\\${k}\\NativeMessagingHosts\\${BRIDGE_HOST}`; const CHROME = at('Google\\Chrome'); const EDGE = at('Microsoft\\Edge');
  const edge = 'HKCU\\Software\\Microsoft\\Edge'; const google = 'HKCU\\Software\\Google\\Chrome';
  assert.deepEqual(run(['Edge', 'Opera GX'], [edge]), { names: ['Opera GX', 'Edge'], added: [CHROME, EDGE] });
  assert.deepEqual(run(['Edge'], [edge]), { names: ['Edge'], added: [EDGE] }, 'only Edge: nothing is written for Chrome');
  assert.deepEqual(run(['Chrome', 'Opera', 'Thorium'], [google]), { names: ['Chrome', 'Opera', 'Thorium'], added: [CHROME] });
  assert.ok(run(['Vivaldi'], ['HKCU\\Software\\Vivaldi']).added.includes(CHROME), 'Vivaldi reads Chrome’s place, too');
  assert.deepEqual(run([], []), { names: [], added: [] });
});

test('macOS and Linux: Opera and an unknown one get the helper, and Remove takes every copy away', { skip: process.platform === 'win32' && 'Windows has the registry' }, () => {
  const home = path.join(tmp, 'home'); const data = path.join(tmp, 'data'); const mac = process.platform === 'darwin';
  const base = mac ? path.join(home, 'Library', 'Application Support') : path.join(home, '.config');
  const opera = path.join(base, mac ? 'com.operasoftware.Opera' : 'opera'); const other = path.join(base, 'Maker', 'Thorium'); const app = path.join(base, 'Some Editor');
  for (const d of [opera, path.join(other, 'Default'), app, path.join(data, 'browser-bridge')]) fs.mkdirSync(d, { recursive: true });
  for (const f of [path.join(other, 'Local State'), path.join(other, 'Default', 'Preferences'), path.join(app, 'Local State')]) fs.writeFileSync(f, '{}');
  const url = JSON.stringify(new URL('../../lib/userbrowser.js', import.meta.url).href); const helper = path.join(data, 'browser-bridge', 'host.sh'); fs.writeFileSync(helper, '');
  const go = (code) => { const r = spawnSync(process.execPath, ['--input-type=module', '-e', `const m = await import(${url}); ${code}`], { env: { ...process.env, HOME: home }, encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); return r.stdout; };
  const names = JSON.parse(go(`console.log(JSON.stringify(m.registerUnix({ data: ${JSON.stringify(data)}, manifest: { path: ${JSON.stringify(helper)} }, browsers: [{ name: 'Opera' }, { name: 'Thorium', dir: 'Maker/Thorium' }] })))`));
  assert.deepEqual(names.sort(), ['Opera', 'Thorium']);
  const at = (d) => path.join(d, 'NativeMessagingHosts', `${BRIDGE_HOST}.json`); const chrome = path.join(base, mac ? 'Google/Chrome' : 'google-chrome');
  assert.deepEqual([opera, other, chrome, app].map((d) => fs.existsSync(at(d))), [true, true, true, false], 'Chrome’s place as well (Opera looks there); a program that is no browser gets nothing');
  go(`await m.removeBridge({ data: ${JSON.stringify(data)} })`);
  assert.deepEqual([opera, other, chrome].map((d) => fs.existsSync(at(d))), [false, false, false]);
});

test('a connected browser goes by its own name, not by the Chrome it says it is', async () => {
  const CH = 'Mozilla/5.0 Chrome/159.0.0.0 Safari/537.36'; const no = 'Not)A;Brand';
  const cases = [[CH, ['Brave', 'Chromium', no], 'Brave'], [`${CH} OPR/125.0.0.0`, ['Chromium', 'Not_A Brand', 'Opera GX'], 'Opera GX'], [`${CH} Edg/159.0.0.0`, ['Microsoft Edge', no, 'Chromium'], 'Edge'],
    [CH, ['Google Chrome', no, 'Chromium'], 'Chrome'], [CH, ['Chromium', 'Not A(Brand'], 'Chromium'], [`${CH} OPR/125.0.0.0`, undefined, 'Opera'], [CH, undefined, 'Chrome']]; // (undefined: an extension from before 1.2.3)
  await Promise.all(cases.map(async ([browser, brands, want], i) => {
    const data = path.join(tmp, `host-${i}`); fs.mkdirSync(data); let said = null; let heard; const asked = new Promise((r) => { heard = r; });
    const app = http.createServer((req, res) => { const u = new URL(req.url, 'http://x'); if (u.pathname === '/api/userbrowser/next' && said == null) { said = u.searchParams.get('browser'); heard(); } setTimeout(() => res.end('{"commands":[]}'), 200); });
    await new Promise((r) => app.listen(0, '127.0.0.1', r)); fs.writeFileSync(path.join(data, 'browser-bridge.json'), JSON.stringify({ port: app.address().port }));
    const host = spawn(process.execPath, [path.join(ROOT, 'lib', 'bridgehost.mjs'), data], { stdio: ['pipe', 'ignore', 'ignore'] }); started.push(host);
    const b = Buffer.from(JSON.stringify({ type: 'hello', version: '1.2.3', browser, brands })); const h = Buffer.alloc(4); h.writeUInt32LE(b.length); host.stdin.write(Buffer.concat([h, b]));
    try { await Promise.race([asked, sleep(20000)]); assert.equal(said, want, `${brands}`); } finally { host.kill(); app.closeAllConnections(); app.close(); }
  }));
  assert.match(fs.readFileSync(path.join(ROOT, 'extension', 'background.js'), 'utf8'), /brands: \(navigator\.userAgentData\?\.brands \|\| \[\]\)\.map\(\(b\) => b\.brand\)/);
});

// ---------------------------------------------------------------- the page
const LIST = [{ name: 'Opera GX', exe: '/opt/opera/opera', page: 'opera://extensions' }];
test('the browser opens an empty tab first and the address is put into it; without hands it says so', async () => {
  const runs = []; const run = (exe, args) => { runs.push([exe, args]); return child(); }; const went = [];
  const hands = async () => async (b) => { went.push(b.page); return true; };
  assert.deepEqual(await showExtensionsPage('opera gx', { browsers: LIST, platform: 'win32', run, hands }), { ok: true, browser: 'Opera GX', page: 'opera://extensions', shown: true });
  assert.deepEqual(runs, [['/opt/opera/opera', ['about:blank']]]); assert.deepEqual(went, ['opera://extensions']);
  // No compiler, Wayland, or the address bar didn't take it: the browser is open, and the answer says the page isn't.
  for (const none of [async () => null, async () => { throw new Error('no compiler'); }, async () => async () => false, async () => async () => { throw new Error('gone'); }]) assert.equal((await showExtensionsPage('Opera GX', { browsers: LIST, platform: 'linux', run, hands: none })).shown, false);
  await assert.rejects(showExtensionsPage('Firefox', { browsers: LIST, platform: 'win32', run: () => { throw new Error('never'); }, hands }), /Firefox wasn’t found/);
});

test('macOS: the app gets the address the way a link does, and a failure is not called shown', async () => {
  const mac = [{ name: 'Brave', exe: '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser', page: 'brave://extensions' }, { name: 'Edge', exe: '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', page: 'edge://extensions' }];
  const runs = []; const go = (n, code) => showExtensionsPage(n, { browsers: mac, platform: 'darwin', run: (exe, args) => { runs.push([exe, ...args]); return child(code); } });
  assert.equal((await go('Brave', 0)).shown, true); assert.equal((await go('Edge', 1)).shown, false);
  assert.deepEqual(runs, [['/usr/bin/open', '-a', '/Applications/Brave Browser.app', 'chrome://extensions'], ['/usr/bin/open', '-a', '/Applications/Microsoft Edge.app', 'edge://extensions']]);
});

test('Linux with X11: keys go only to the empty tab in front, and stop when the user goes elsewhere', async () => {
  const desk = (leaveAfter = 99) => {
    const w = { hwnd: 7, title: 'Mail' }; const did = []; let asked = 0;
    const step = (s) => { did.push(s); if (did.length >= leaveAfter) w.title = 'Mail'; };
    return { did, foreground: async () => { if (++asked === 3) w.title = 'about:blank - Chromium'; return { ...w }; }, windows: async () => [{ ...w }], window: async () => {},
      key: async ({ keys }) => { step(keys.join(' ')); if (keys.includes('enter')) w.title = 'Extensions - Chromium'; }, type: async ({ text }) => step(text) };
  };
  const ok = desk(); assert.equal(await typeAddress(ok, 'chrome://extensions', async () => {}), true);
  assert.deepEqual(ok.did, ['ctrl+l', 'chrome://extensions', 'delete enter']);
  const left = desk(1); assert.equal(await typeAddress(left, 'chrome://extensions', async () => {}), false);
  assert.deepEqual(left.did, ['ctrl+l'], 'nothing is typed into another window');
  const never = { ...desk(), foreground: async () => ({ hwnd: 1, title: 'Mail' }), windows: async () => [] }; assert.equal(await typeAddress(never, 'x', async () => {}), false);
});

test('Windows: the address bar helper builds, and says so when there is no such window', { skip: !findCsc() && 'Windows with .NET only' }, async () => {
  const src = fs.readFileSync(path.join(ROOT, 'lib', 'extensionspage.js'), 'utf8'); const wpf = path.join(path.dirname(findCsc()), 'WPF');
  const flags = ['/nologo', '/target:winexe', '/optimize+', ...['UIAutomationClient.dll', 'UIAutomationTypes.dll', 'WindowsBase.dll'].map((n) => { assert.ok(src.includes(n)); return `/r:${path.join(wpf, n)}`; })];
  const exe = await compileCsharpHelper({ prefix: 'comedy-addressbar', sources: [path.join(ROOT, 'lib', 'addressbar.cs')], flags, outDir: path.join(tmp, 'bin') });
  const r = spawnSync(exe, [path.join(tmp, 'no browser here'), 'chrome://extensions', '300'], { encoding: 'utf8', windowsHide: true, timeout: 20000 });
  assert.equal(r.status, 1); assert.match(r.stdout, /^no window/);
  // Tried by hand in Opera 142, which GitHub's machines don't have: it refuses a whole text (E_FAIL) and gets the letters one
  // by one, each step only after the one before, or Chromium loses them.
  const cs = fs.readFileSync(path.join(ROOT, 'lib', 'addressbar.cs'), 'utf8');
  assert.match(cs, /catch \(COMException\)[\s\S]*Letters\(win, text, page\);/); assert.match(cs, /if \(!Until\(text, v => v\.Length == 0\)\) return;\s*foreach/);
  assert.doesNotMatch(fs.readFileSync(path.join(ROOT, 'lib', 'addressbar.cs'), 'utf8'), /SendInput|keybd_event/, 'no key is pressed for the whole desktop');
});

// A browser's first start can take 40 seconds on a slow PC (GitHub's Windows, 2027-01-02), and the app gave up after 12: it said that the page
// doesn't open by itself while the browser was still on its way. Now the time counts from the browser's first window.
test('a browser that starts slowly still gets there, and one that doesn’t start isn’t waited for', async () => {
  const desk = (after) => { let n = 0; const w = { hwnd: 7, pid: 42, title: 'about:blank - Chromium' }; const open = () => n >= after; return { rounds: () => n, foreground: async () => { n++; return open() ? { ...w } : { hwnd: 1, pid: 1, title: 'Mail' }; }, windows: async () => (open() ? [{ hwnd: 1, pid: 1, title: 'Mail' }, { ...w }] : [{ hwnd: 1, pid: 1, title: 'Mail' }]), window: async () => {}, key: async ({ keys }) => { if (keys.includes('enter')) w.title = 'Extensions - Chromium'; }, type: async () => {} }; };
  const starting = (open) => !open.some((w) => w.pid === 42); const slow = desk(400); assert.equal(await typeAddress(slow, 'chrome://extensions', async () => {}, starting), true, '40 seconds until its window'); const never = desk(1e9); assert.equal(await typeAddress(never, 'x', async () => {}, starting), false); assert.ok(never.rounds() > 590 && never.rounds() < 730, `after a minute it is enough: ${never.rounds()}`); const gone = desk(1e9); assert.equal(await typeAddress(gone, 'x', async () => {}, () => false), false); assert.equal(gone.rounds(), 100, 'nothing starts: 10 seconds, as before');
  // What counts as starting: the program that was opened runs, and no window is its own yet.
  let asked = null; const kid = { pid: 42, exitCode: null, signalCode: null, on: () => kid, unref() {} }; await showExtensionsPage('Opera GX', { browsers: LIST, platform: 'linux', run: () => kid, hands: async () => async (b, still) => { asked = still; return true; } });
  assert.equal(asked([{ pid: 1 }]), true); assert.equal(asked([{ pid: 1 }, { pid: 42 }]), false); kid.exitCode = 0; assert.equal(asked([{ pid: 1 }]), false, 'the browser was open already and took the tab');
});

test('Windows: the same with the real helper, on a desktop nobody sees', { skip: !findCsc() && 'Windows with .NET only', timeout: 90000 }, async (t) => {
  const wpf = path.join(path.dirname(findCsc()), 'WPF'); const build = (name, file, flags) => compileCsharpHelper({ prefix: name, sources: [file], flags: ['/nologo', '/target:winexe', ...flags], outDir: path.join(tmp, name) });
  const [helper, played] = await Promise.all([build('comedy-addressbar', path.join(ROOT, 'lib', 'addressbar.cs'), ['UIAutomationClient.dll', 'UIAutomationTypes.dll', 'WindowsBase.dll'].map((n) => `/r:${path.join(wpf, n)}`)), build('slow-browser', path.join(ROOT, 'scripts', 'checks', 'fixtures', 'slowbrowser.cs'), [])]);
  const place = (name) => { const dir = path.join(tmp, name); fs.mkdirSync(dir); const exe = path.join(dir, 'slow.exe'); fs.copyFileSync(played, exe); return { dir, exe }; };
  const go = ({ exe }, folder, after, ...times) => new Promise((done) => { const t0 = Date.now(); const p = spawn(played, ['on', exe, String(after), helper, folder, 'chrome://extensions', ...times.map(String)], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }); let out = ''; p.stdout.on('data', (d) => { out += d; }); p.on('exit', (code) => done({ code, out: out.trim(), ms: Date.now() - t0 })); });
  // The folder also in Windows' short form, as a temp folder often is (C:\Users\RUNNER~1). Windows names a running program as it was started, so the
  // same browser can be both: GitHub's PC has such a folder, and there the helper didn't know its own browser (2027-01-02).
  const [slow, other, third] = [place('Slow Browser'), place('Another Browser'), place('No Browser')]; const short = spawnSync('cmd.exe', ['/d', '/s', '/c', `"for %I in ("${other.dir}") do @echo %~sI"`], { encoding: 'utf8', windowsHide: true, windowsVerbatimArguments: true }).stdout.trim(); assert.ok(fs.existsSync(short), short);
  const [late, brief, none] = await Promise.all([go(slow, fs.realpathSync.native(slow.dir), 4000, 2500, 30000), go(other, short, 2500, 1500, 30000), go(third, third.dir, 'never', 700, 30000)]); t.diagnostic(`started as ${slow.exe}, short ${short}: ${JSON.stringify({ late, brief, none })}`);
  assert.deepEqual([late.code, late.out], [0, 'shown'], 'its window comes after 4 seconds, and the helper has 2.5 once it is there'); assert.deepEqual([brief.code, brief.out], [0, 'shown'], short); assert.equal(none.code, 1); assert.match(none.out, /^no window/); assert.ok(none.ms < 15000, `nothing starts, so it doesn't wait half a minute: ${none.ms} ms`);
});

// The real thing: every Chromium browser that GitHub's machine has, closed and with a page open that must stay as it is.
const real = process.env.GITHUB_ACTIONS === 'true' && process.platform !== 'linux';
test('real browsers land on their extensions page, and the tab that was open stays', { skip: !real && 'opens real browser windows: on GitHub only (Windows and macOS)', timeout: 180000 }, async (t) => {
  const browsers = allBrowsers(); t.diagnostic(`found: ${browsers.map((b) => b.name).join(', ')}`); assert.ok(browsers.length);
  for (const b of browsers.filter((x) => ['Chrome', 'Edge'].includes(x.name))) {
    const prof = path.join(tmp, `prof-${b.name}`); fs.mkdirSync(prof);
    const start = (exe, args) => { const p = spawn(exe, [ONE_PROCESS, '--remote-debugging-port=0', `--user-data-dir=${prof}`, '--no-first-run', '--no-default-browser-check', '--disable-sync', ...args], { stdio: 'ignore' }); started.push(p); return p; };
    const tabs = async () => { const port = fs.readFileSync(path.join(prof, 'DevToolsActivePort'), 'utf8').split('\n')[0]; return (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).filter((x) => x.type === 'page').map((x) => x.url); };
    start(b.exe, ['data:text/html,<title>mine</title>reading']);
    for (let i = 0; i < 100 && !(await tabs().catch(() => [])).length; i++) await sleep(200);
    const r = await showExtensionsPage(b.name, { browsers, run: process.platform === 'darwin' ? spawn : start }); // (macOS hands it to the app that runs)
    let now = []; for (let i = 0; i < 40 && !now.some((u) => /^(?:chrome|edge):\/\/extensions/.test(u)); i++) { await sleep(250); now = await tabs(); }
    t.diagnostic(`${b.name}: ${JSON.stringify(r)} ${JSON.stringify(now)}`);
    assert.equal(r.shown, true, b.name); assert.ok(now.some((u) => /^(?:chrome|edge):\/\/extensions/.test(u)), `${b.name}: ${now}`); assert.ok(now.some((u) => u.startsWith('data:')), `${b.name}: the open tab is still there`);
  }
});

// ---------------------------------------------------------------- what the user reads
test('the window and the terminal say that only browsers based on Chromium work', () => {
  const app = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
  assert.match(app, /T\('It works only in browsers based on Chromium: Chrome, Edge, Brave, Opera, Vivaldi and others\. Firefox and Safari can’t use it\.'\)/);
  assert.match(app, /miss = !r\.error && !r\.shown \? \{ browser: b\.dataset\.open, page: r\.page \} : null;/, 'a page that didn’t open is not reported as open');
  assert.match(fs.readFileSync(path.join(ROOT, 'lib', 'cli', 'subcommands.js'), 'utf8'), /Only browsers based on Chromium can use it, not Firefox or Safari\./);
});
