// Settings → Your Browser. Remove while a browser is connected: until 2026-12-26 the helper the browser had started
// (lib/bridgehost.mjs) went on, so the window said "Connected" and had no Remove button any more; on Windows its running
// host.exe also stopped the removal halfway, before the setting was saved, and the next start set everything up again.
// Then what else was wrong that day: two browsers took turns, a closed one stayed "Connected", the terminal never reached
// the browser, and the extension said "typed" where nothing was (extension/background.js).
// Everything is in throwaway folders. The helper is started the way a browser starts it, with this check as the browser,
// and the entries of the real browsers on this PC are read before and after: they have to stay.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import vm from 'node:vm';
import http from 'node:http';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createCdpBrowser } from '../../lib/cdpbrowser.js';
import { findBrowser, ONE_PROCESS } from '../../lib/shot.js';
import { createUserBrowser, bridgeInfo, removeBridge, BRIDGE_HOST } from '../../lib/userbrowser.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const WIN = process.platform === 'win32';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-ubremove-'));
const closers = [];
after(async () => {
  for (const c of closers) { try { await c(); } catch { /* gone */ } }
  try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { /* busy */ }
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, what, ms = 20000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) throw new Error(`waited too long: ${what}`); await sleep(100); } };
const ends = (b, what, ms = 10000) => { let timer; return Promise.race([b.ended, new Promise((_, no) => { timer = setTimeout(() => no(new Error(`${what} still runs`)), ms); })]).finally(() => clearTimeout(timer)); };
const freePort = () => new Promise((resolve, reject) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); }); s.on('error', reject); });

// What setupBridge writes, without telling any real browser about it.
function setUp(name, hostFile = path.join(ROOT, 'lib', 'bridgehost.mjs')) {
  const data = path.join(tmp, name); const dir = path.join(data, 'browser-bridge'); const ext = path.join(data, 'browser-extension');
  fs.mkdirSync(dir, { recursive: true }); fs.mkdirSync(ext, { recursive: true });
  fs.copyFileSync(path.join(ROOT, 'extension', 'manifest.json'), path.join(ext, 'manifest.json'));
  fs.copyFileSync(hostFile, path.join(dir, 'host.mjs'));
  const launcher = path.join(dir, WIN ? 'host.exe' : 'host.sh');
  if (WIN) {
    fs.copyFileSync(path.join(ROOT, 'lib', 'bridge-launcher.exe'), launcher);
    fs.writeFileSync(path.join(dir, 'host.conf'), `${process.execPath}\n${path.join(dir, 'host.mjs')}\n${data}\n`);
  } else fs.writeFileSync(launcher, `#!/bin/sh\nexec "${process.execPath}" "${path.join(dir, 'host.mjs')}" "${data}" "$@"\n`, { mode: 0o755 });
  fs.writeFileSync(path.join(dir, `${BRIDGE_HOST}.json`), JSON.stringify({ name: BRIDGE_HOST, path: launcher }));
  return { data, dir, ext, launcher };
}
const VERSION = JSON.parse(fs.readFileSync(path.join(ROOT, 'extension', 'manifest.json'), 'utf8')).version; // (an older one is told to reload)
// The browser's side: it starts the helper in the helper's own folder, says who it is, and ends it when told to reload.
function browser(launcher, agent) {
  const child = spawn(launcher, [], { cwd: path.dirname(launcher), stdio: ['pipe', 'pipe', 'ignore'] });
  child.stdin.on('error', () => { /* the helper ended */ });
  const b = { child, got: [], answer: () => [], ended: new Promise((r) => { child.on('exit', () => r(true)); }) };
  const say = (o) => { const x = Buffer.from(JSON.stringify(o)); const h = Buffer.alloc(4); h.writeUInt32LE(x.length); child.stdin.write(Buffer.concat([h, x])); };
  let buf = Buffer.alloc(0);
  child.stdout.on('data', (d) => {
    buf = Buffer.concat([buf, d]);
    while (buf.length >= 4 && buf.length >= 4 + buf.readUInt32LE(0)) {
      const n = buf.readUInt32LE(0); const m = JSON.parse(buf.subarray(4, 4 + n)); buf = buf.subarray(4 + n); b.got.push(m);
      if (m.action) { say({ id: m.id, ok: true, value: b.answer(m) }); continue; }
      if (m.type === 'reload') child.stdin.end(); // extension/background.js: chrome.runtime.reload() closes the port
    }
  });
  say({ type: 'hello', version: VERSION, browser: agent });
  closers.push(() => child.kill());
  return b;
}
const CHROME = 'Mozilla/5.0 Chrome/158 Safari/537.36'; const EDGE = 'Mozilla/5.0 Chrome/159 Safari/537.36 Edg/159';

const quiet = (data) => ({ ...process.env, COMEDY_DATA: data, COMEDY_BRIDGE_AUTO: '0', COMEDY_ENGINE_AUTO: '0', COMEDY_NO_OLLAMA_START: '1', COMEDY_ENGINE_APPS: '0', COMEDY_CODETOOLS_AUTO: '0', COMEDY_LSP_AUTO: '0', COMEDY_IDE_AUTO: '0', COMEDY_WAKE_TASK: '0', COMEDY_PLAIN_KEYS: '1', COMEDY_NO_REVEAL: '1', COMEDY_OUTPUT_DIR: path.join(tmp, 'out'), COMEDY_OBSIDIAN_DATA_BASE: path.join(tmp, 'obsidian') });
async function startServer(data) {
  const port = await freePort();
  fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ userBrowser: true }));
  const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...quiet(data), COMEDY_PORT: String(port) } });
  let out = ''; child.stdout.on('data', (d) => { out += d; }); child.stderr.on('data', (d) => { out += d; });
  closers.push(() => new Promise((r) => { child.on('exit', r); child.kill(); }));
  const call = async (p, method = 'GET') => { const r = await fetch(`http://127.0.0.1:${port}${p}`, { method, headers: { 'x-comedy': '1', 'content-type': 'application/json' }, body: method === 'POST' ? '{}' : undefined, signal: AbortSignal.timeout(40000) }); return { http: r.status, ...(await r.json()) }; };
  await until(() => call('/api/userbrowser/status').then((s) => s.http === 200, () => false), `the server: ${out}`, 40000);
  return call;
}
// Where the real browsers of this PC find their helper.
const KEYS = ['Google\\Chrome', 'Microsoft\\Edge', 'BraveSoftware\\Brave-Browser', 'Chromium', 'Vivaldi'];
const realEntries = () => (WIN ? KEYS.map((k) => spawnSync('reg', ['query', `HKCU\\Software\\${k}\\NativeMessagingHosts\\${BRIDGE_HOST}`, '/ve'], { encoding: 'utf8', windowsHide: true }).stdout) : []);

test('Remove with two browsers connected: nobody is connected any more, the helpers end, and it stays removed', async () => {
  const before = realEntries();
  const { data, dir, ext, launcher } = setUp('two');
  const call = await startServer(data);
  const both = [browser(launcher, CHROME), browser(launcher, EDGE)];
  await until(async () => (await call('/api/userbrowser/status')).browsers.length === 2, 'both browsers connected');
  const r = await call('/api/userbrowser/remove', 'POST');
  assert.deepEqual(r, { http: 200, ok: true });
  const st = await call('/api/userbrowser/status');
  assert.deepEqual([st.connected, st.setup, st.manifest], [false, false, false], 'the window says "Not set up"');
  await Promise.all(both.map((b) => ends(b, 'a helper')));
  assert.equal(fs.existsSync(dir), false, 'the helper’s folder is gone, host.exe too');
  assert.equal(fs.existsSync(ext), false, 'the extension’s folder is gone');
  assert.equal(JSON.parse(fs.readFileSync(path.join(data, 'settings.json'), 'utf8')).userBrowser, false, 'the next start doesn’t set it up again');
  assert.deepEqual(realEntries(), before, 'the entries of another data folder stay');
});

test('a helper from before this fix, which only passes on what it gets, is ended through its extension', async () => {
  const { data, launcher, dir, ext } = setUp('old');
  // As lib/bridgehost.mjs was: it doesn't look whether it was removed.
  const now = fs.readFileSync(path.join(dir, 'host.mjs'), 'utf8');
  const old = now.replace(/const removed = \(\) => .*/, 'const removed = () => false;').replace('&id=${ID}', '');
  assert.ok(!old.includes('&id=') && !old.includes('import.meta.url))'), 'the two lines are the ones this check knows');
  fs.writeFileSync(path.join(dir, 'host.mjs'), old);
  const call = await startServer(data);
  const b = browser(launcher, CHROME);
  await until(async () => (await call('/api/userbrowser/status')).connected, 'the browser connected');
  // A browser that finds no folder when the extension starts anew throws it out (seen in Edge), so it stays that long.
  let folder = null; b.ended.then(() => setTimeout(() => { folder = fs.existsSync(ext); }, 400));
  assert.equal((await call('/api/userbrowser/remove', 'POST')).ok, true);
  assert.deepEqual([folder, fs.existsSync(ext)], [true, false]);
  assert.equal((await call('/api/userbrowser/status')).connected, false);
  await ends(b, 'the old helper');
  assert.deepEqual(b.got.map((m) => m.type), ['reload']);
  assert.equal(fs.existsSync(dir), false);
  // One that asks again later (its browser slept meanwhile) hears the same and isn't counted as connected.
  const late = await call('/api/userbrowser/next?browser=Chrome&version=1.2.0');
  assert.equal(late.commands[0].type, 'reload');
  assert.equal((await call('/api/userbrowser/status')).connected, false);
});

test('a helper ends by itself when it was removed while the app was closed (the terminal, the uninstaller)', async () => {
  const { data, launcher, dir } = setUp('closed');
  const b = browser(launcher, CHROME);
  await sleep(1500);
  await removeBridge({ data });
  assert.equal(bridgeInfo({ data }).manifest, false);
  await ends(b, 'the helper');
  assert.deepEqual(b.got, []);
  await until(() => !fs.existsSync(dir), 'the helper’s folder', 5000);
});

test('comedy browser remove: the running app does it, and without the app the terminal does', async () => {
  const cli = (data) => new Promise((r) => { const c = spawn(process.execPath, [path.join(ROOT, 'cli.js'), 'browser', 'remove'], { env: quiet(data), stdio: ['ignore', 'pipe', 'pipe'] }); let out = ''; c.stdout.on('data', (d) => { out += d; }); c.stderr.on('data', (d) => { out += d; }); c.on('close', (code) => r({ code, out })); });
  const saved = (data) => JSON.parse(fs.readFileSync(path.join(data, 'settings.json'), 'utf8')).userBrowser;
  const on = setUp('term-on'); const off = setUp('term-off');
  const call = await startServer(on.data); const b = browser(on.launcher, CHROME);
  await until(async () => (await call('/api/userbrowser/status')).connected, 'the browser connected');
  fs.writeFileSync(path.join(off.data, 'settings.json'), JSON.stringify({ userBrowser: true }));
  const [x, y] = await Promise.all([cli(on.data), cli(off.data)]);
  for (const r of [x, y]) { assert.equal(r.code, 0, r.out); assert.match(r.out, /Removed\. Remove the extension/); }
  assert.equal((await call('/api/userbrowser/status')).connected, false);
  await ends(b, 'the helper');
  for (const { data, dir, ext } of [on, off]) assert.deepEqual([fs.existsSync(dir), fs.existsSync(ext), saved(data)], [false, false, false]);
});

test('what the AI asked the browser for is answered at once when Your Browser is removed', async () => {
  const ub = createUserBrowser();
  const work = ub.next({ browser: 'Edge' });
  const call = ub.call('read', {}, 30000);
  assert.equal((await work)[0].action, 'read');
  const waiting = ub.next({ browser: 'Chrome' });
  ub.leave();
  await assert.rejects(call, /removed/);
  assert.equal((await waiting)[0].type, 'reload');
  assert.deepEqual(ub.status(), { connected: false, browsers: [] });
  // Set up again: the same object works again.
  const again = ub.next({ browser: 'Edge' });
  assert.equal(ub.status().connected, true);
  const tabs = ub.call('tabs', {}, 5000); const [c] = await again;
  ub.result({ id: c.id, ok: true, value: [] });
  assert.deepEqual(await tabs, []);
});

test('macOS and Linux: only the entries of this data folder go, and ones whose helper is gone', { skip: WIN }, async () => {
  const home = path.join(tmp, 'home'); const { data, launcher } = setUp('unix');
  const base = process.platform === 'darwin' ? path.join(home, 'Library', 'Application Support') : path.join(home, '.config');
  const [chrome, edge, brave] = (process.platform === 'darwin' ? ['Google/Chrome', 'Microsoft Edge', 'BraveSoftware/Brave-Browser'] : ['google-chrome', 'microsoft-edge', 'BraveSoftware/Brave-Browser']).map((d) => path.join(base, d, 'NativeMessagingHosts', `${BRIDGE_HOST}.json`));
  const other = setUp('unix-other').launcher;
  for (const [f, p] of [[chrome, launcher], [edge, other], [brave, path.join(tmp, 'nobody', 'host.sh')]]) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify({ name: BRIDGE_HOST, path: p })); }
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', `const { removeBridge } = await import(${JSON.stringify(new URL('../../lib/userbrowser.js', import.meta.url).href)}); await removeBridge({ data: ${JSON.stringify(data)} });`], { env: { ...process.env, HOME: home }, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual([chrome, edge, brave].map((f) => fs.existsSync(f)), [false, true, false]);
});

// ---------------------------------------------------------------- two browsers, a closed one, the terminal
test('two connected browsers: every call goes to the one used last, and the other one by its name', async () => {
  const ub = createUserBrowser(); const went = [];
  const host = (id, browser) => { const h = { on: true }; (async () => { while (h.on) for (const c of await ub.next({ id, browser, version: '1.2.1' }, (fn) => { h.close = () => { h.on = false; fn(); }; })) { went.push(`${id} ${c.action}`); if (c.action !== 'read slowly') ub.result({ id: c.id, ok: true, value: c.args }); } })(); return h; };
  host('c', 'Chrome'); const edge = host('e', 'Edge'); host('c2', 'Chrome'); await sleep(20);
  const go = async (action, browser) => { const r = await ub.call(action, { tab: 1 }, 2000, browser); await sleep(5); return r; };
  for (const x of ['tabs', 'read', 'click']) await go(x);
  await go('tabs', 'edge'); await go('read'); await go('tabs', 'Chrome 2'); await go('read');
  assert.deepEqual(went, ['c tabs', 'c read', 'c click', 'e tabs', 'e read', 'c2 tabs', 'c2 read']);
  assert.deepEqual(ub.names(), { used: 'Chrome 2', others: ['Chrome', 'Edge'] });
  await assert.rejects(ub.call('tabs', {}, 2000, 'Brave'), /Brave is not connected\. Connected: Chrome, Edge, Chrome 2\./);
  // Closed: not connected any more at once, and what it was asked for is answered instead of waited for.
  await go('tabs', 'Edge'); const t0 = Date.now(); const slow = ub.call('read slowly', {}, 20000); slow.catch(() => {}); await sleep(20);
  edge.close();
  await assert.rejects(slow, /was closed/); assert.ok(Date.now() - t0 < 5000);
  assert.deepEqual(ub.status().browsers.map((b) => b.browser), ['Chrome', 'Chrome']);
  went.length = 0; await go('read'); assert.deepEqual(went, ['c read'], 'the next call goes to one that is there');
});

test('a browser that was closed isn’t "Connected" any more, on the real server with the real helper', async () => {
  const { data, launcher } = setUp('closing'); const call = await startServer(data);
  const b = browser(launcher, CHROME); const names = async () => (await call('/api/userbrowser/status')).browsers.map((x) => x.browser).join();
  await until(async () => (await names()) === 'Chrome', 'the browser connected');
  await sleep(300); b.child.stdin.end(); await b.ended;
  await until(async () => (await names()) === '', 'the closed browser', 5000);
});

test('the terminal and the IDEs reach the browser that is connected to the running app, with a yes for that one call', async () => {
  const { data, launcher } = setUp('terminal'); const call = await startServer(data);
  const run = () => new Promise((r) => { const c = spawn(process.execPath, ['--input-type=module', '-e', `const srv = await import(${JSON.stringify(pathToFileURL(path.join(ROOT, 'server.js')).href)}); try { const x = await srv.toolFor('user_browser')({ action: 'tabs' }, '', {}); console.log('GOT ' + (x.text || x)); } catch (e) { console.log('ERR ' + e.message); } process.exit(0);`], { env: { ...quiet(data), COMEDY_NO_LISTEN: '1' }, stdio: ['ignore', 'pipe', 'pipe'] }); let out = ''; c.stdout.on('data', (d) => { out += d; }); c.stderr.on('data', (d) => { out += d; }); c.on('close', () => r(out)); });
  assert.match(await run(), /ERR The user's browser is not connected/, 'the app runs, but no browser is there');
  const b = browser(launcher, CHROME); b.answer = (m) => [{ tab: 7, title: `asked for ${m.action}` }];
  await until(async () => (await call('/api/userbrowser/status')).connected, 'the browser connected');
  const out = await run(); assert.match(out, /GOT /); assert.match(out, /asked for tabs/);
  const log = fs.readFileSync(path.join(data, 'approvals.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.deepEqual(log.map((x) => [x.tool, x.by, x.decision]), [['user_browser', 'cli', 'once']]);
  // Without it the app refuses, as before.
  const r = await call('/api/tools/user_browser', 'POST'); assert.equal(r.ok, false); assert.equal(r.needsConfirmation, true);
});

// ---------------------------------------------------------------- what the extension does in a page
const EXTENSION = fs.readFileSync(path.join(ROOT, 'extension', 'background.js'), 'utf8').replace(/\r\n/g, '\n');
test('the extension types where it says, picks what a list shows, and never a password', { timeout: 90000 }, async (t) => {
  if (!findBrowser()) { t.skip('No Edge/Chrome/Chromium on this PC.'); return; }
  const page = `<!doctype html><title>Form</title><label for=e>Email</label><input id=e><label for=c>Country</label><select id=c><option value=de>Germany<option value=jp>Japan</select><label for=p>Password</label><input id=p type=password><input id=shown type=text name=password aria-label="Shown"><input id=new type=text autocomplete="new-password" aria-label="Fresh"><input id=ck type=checkbox aria-label="Agree"><input id=f type=file aria-label="Photo"><input id=full value="abc" placeholder="Nickname"><div id=ed contenteditable=true aria-label="Editor"></div><button>Send</button>`;
  const srv = http.createServer((_q, r) => { r.setHeader('content-type', 'text/html'); r.end(page); }).listen(0, '127.0.0.1'); await new Promise((r) => srv.on('listening', r)); closers.push(() => { srv.closeAllConnections?.(); srv.close(); });
  const engine = createCdpBrowser({ profileRoot: path.join(tmp, 'profiles'), launchTimeoutMs: 40000 }); closers.push(() => engine.destroy());
  await engine.op('ext', 'open', { url: `http://127.0.0.1:${srv.address().port}/` });
  const inPage = EXTENSION.slice(EXTENSION.indexOf('function readPage(max)')); assert.match(inPage, /^function readPage[\s\S]*\nfunction actOn\(/);
  const type = async (t2, text) => { const r = await engine.op('ext', 'evaluate', { js: `(() => { ${inPage}; let r; try { r = actOn('type', ${JSON.stringify(t2)}, ${JSON.stringify(text)}, false); } catch (e) { r = { threw: String(e) }; } const v = (id) => document.getElementById(id).value; return 'B64 ' + btoa(JSON.stringify({ ...r, now: [v('e'), v('c'), v('p') + v('shown') + v('new'), v('full'), document.getElementById('ed').textContent] })) + ' END'; })()` }); const s = typeof r === 'string' ? r : JSON.stringify(r); const m = /B64 (\S+) END/.exec(s); assert.ok(m, s); return JSON.parse(Buffer.from(m[1], 'base64').toString()); };
  let r = await type({ index: null, text: 'Email' }, 'a@b.c'); assert.match(r.done || '', /typed into input/, JSON.stringify(r)); assert.equal(r.now[0], 'a@b.c', 'the label’s field');
  r = await type({ index: null, selector: 'label[for=e]' }, 'x@y.z'); assert.equal(r.now[0], 'x@y.z');
  r = await type({ index: null, text: 'Nickname' }, 'Ada'); assert.equal(r.now[3], 'Ada', 'found by its hint although something is in it');
  r = await type({ index: null, text: 'Editor' }, 'hello'); assert.equal(r.now[4], 'hello');
  r = await type({ index: null, selector: '#c' }, 'Japan'); assert.equal(r.now[1], 'jp', 'what the list shows');
  r = await type({ index: null, selector: '#c' }, 'de'); assert.equal(r.now[1], 'de', 'or its value');
  r = await type({ index: null, selector: '#c' }, 'Mars'); assert.match(r.error, /no such choice.*Germany, Japan/); assert.equal(r.now[1], 'de', 'the choice stays');
  for (const x of [{ selector: '#p' }, { text: 'Password' }, { selector: '#shown' }, { selector: '#new' }]) { r = await type({ index: null, ...x }, 'secret'); assert.match(r.error || '', /Passwords are typed by the user/, JSON.stringify(x)); assert.equal(r.now[2], ''); }
  for (const x of ['button', '#ck', '#f']) { r = await type({ index: null, selector: x }, 'x'); assert.match(r.error || '', /is not a field to type into/, x); }
});

test('back: the page goes back itself, the browser’s own button only where scripts can’t reach', async () => {
  const load = (page) => {
    const did = []; const nothing = { addListener() {}, removeListener() {} };
    const chrome = { runtime: { connectNative() { throw new Error('none'); }, getManifest: () => ({ version: '1' }), onStartup: nothing, onInstalled: nothing, onMessage: nothing }, alarms: { create() {}, onAlarm: nothing }, action: { setBadgeText() {}, setBadgeBackgroundColor() {} },
      storage: { local: { get: async () => ({}), set: async () => {} }, session: { set: async () => {} } },
      tabs: { get: async (id) => ({ id, title: 'T', url: 'u', active: true }), goBack: async () => { did.push('goBack'); }, onUpdated: { addListener(fn) { setTimeout(() => fn(5, { status: 'complete' }), 30); }, removeListener() {} } },
      scripting: { async executeScript({ func }) { if (!page) throw new Error('Cannot access a chrome:// URL'); return [{ result: vm.runInNewContext(`(${func})()`, { history: { length: page.length, back() { did.push('history.back'); } } }) }]; } } };
    const box = vm.createContext({ chrome, navigator: { userAgent: 'x' }, console, setTimeout: (fn, ms) => setTimeout(fn, ms).unref(), clearTimeout }); vm.runInContext(EXTENSION, box); return { did, back: () => box.handle({ id: 1, action: 'back', args: { tab: 5 } }) };
  };
  let x = load({ length: 3 }); assert.equal((await x.back()).ok, true); assert.deepEqual(x.did, ['history.back']);
  x = load({ length: 1 }); const r = await x.back(); assert.equal(r.ok, false); assert.match(r.error, /no page to go back to/); assert.deepEqual(x.did, []);
  x = load(null); assert.equal((await x.back()).ok, true); assert.deepEqual(x.did, ['goBack']);
});

// ---------------------------------------------------------------- removed: the extension goes, too
// Until 1.2.2 a browser that was open kept the extension in its list after Remove, on and doing nothing, until it was
// restarted: its helper and its folder were gone, but nobody had uninstalled it.
test('the extension uninstalls itself only when its helper isn’t registered and its folder is gone', async () => {
  const after = async (why, folder) => {
    const did = []; let drop = null; const nothing = { addListener() {}, removeListener() {} };
    const chrome = { runtime: { lastError: null, connectNative: () => ({ onMessage: nothing, onDisconnect: { addListener(fn) { drop = fn; } }, postMessage() {} }), getURL: (f) => `chrome-extension://me/${f}`, getManifest: () => ({ version: '1' }), onStartup: nothing, onInstalled: nothing, onMessage: nothing }, alarms: { create() {}, onAlarm: nothing }, action: { setBadgeText() {}, setBadgeBackgroundColor() {} },
      storage: { local: { get: async () => ({}), set: async () => {} }, session: { set: async () => {} } }, management: { async uninstallSelf() { did.push('uninstalled'); } } };
    const box = vm.createContext({ chrome, navigator: { userAgent: 'x' }, console, fetch: async (u) => { assert.equal(u, 'chrome-extension://me/manifest.json'); if (!folder) throw new TypeError('Failed to fetch'); return { ok: true }; }, setTimeout: (fn, ms) => setTimeout(fn, ms).unref(), clearTimeout }); vm.runInContext(EXTENSION, box);
    chrome.runtime.lastError = { message: why }; drop(); await sleep(20); return did;
  };
  const NONE = 'Specified native messaging host not found.';
  assert.deepEqual(await after(NONE, false), ['uninstalled'], 'removed');
  assert.deepEqual(await after(NONE, true), [], 'loaded before it was set up');
  assert.deepEqual(await after('Native host has exited.', false), [], 'the helper only ended');
});

test('Remove with the browser open: a real browser has the extension in its list until its folder goes', { timeout: 120000 }, async (t) => {
  const exe = findBrowser(); if (!exe) { t.skip('No Edge/Chrome/Chromium on this PC.'); return; }
  // Loaded the way "Load unpacked" does it. This copy asks for a helper nobody has, so it never reaches an app on this PC.
  const ext = path.join(tmp, 'loaded'); fs.cpSync(path.join(ROOT, 'extension'), ext, { recursive: true });
  const mine = EXTENSION.replace("'com.comedy.harness'", "'com.comedy.nobody'"); assert.notEqual(mine, EXTENSION); fs.writeFileSync(path.join(ext, 'background.js'), mine);
  const child = spawn(exe, ['--headless=new', ONE_PROCESS, '--remote-debugging-pipe', '--enable-unsafe-extension-debugging', '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--disable-sync', '--disable-background-networking', `--user-data-dir=${path.join(tmp, 'list-profile')}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'], windowsHide: true });
  const ended = new Promise((r) => { child.on('exit', r); child.on('error', r); }); let n = 0; let buf = ''; const wait = new Map();
  for (const s of [child.stdio[3], child.stdio[4]]) s.on('error', () => { /* the browser ended */ });
  child.stdio[4].on('data', (d) => { buf += d; for (let i; (i = buf.indexOf('\0')) >= 0; buf = buf.slice(i + 1)) { const m = JSON.parse(buf.slice(0, i)); wait.get(m.id)?.(m); wait.delete(m.id); } });
  const cdp = async (method, params = {}, sessionId = undefined) => { let timer; const m = await Promise.race([new Promise((r) => { wait.set(++n, r); child.stdio[3].write(`${JSON.stringify({ id: n, method, params, sessionId })}\0`); }), new Promise((_, no) => { timer = setTimeout(() => no(new Error(`no answer to ${method}`)), 40000); })]).finally(() => clearTimeout(timer)); if (m.error) throw new Error(`${method}: ${m.error.message}`); return m.result; };
  closers.push(async () => { const kill = setTimeout(() => child.kill(), 5000); cdp('Browser.close').catch(() => {}); await ended; clearTimeout(kill); });
  const { id } = await cdp('Extensions.loadUnpacked', { path: ext });
  const { targetId } = await cdp('Target.createTarget', { url: /edge/i.test(exe) ? 'edge://extensions/' : 'chrome://extensions/' }); const { sessionId } = await cdp('Target.attachToTarget', { targetId, flatten: true });
  const listed = async () => (await cdp('Runtime.evaluate', { awaitPromise: true, returnByValue: true, expression: `new Promise((r) => { const go = () => (globalThis.chrome?.developerPrivate ? chrome.developerPrivate.getExtensionsInfo({ includeDisabled: true, includeTerminated: true }, (l) => r(l.map((e) => e.id).includes('${id}'))) : setTimeout(go, 100)); go(); })` }, sessionId)).result.value;
  await until(async () => (await listed().catch(() => false)) === true, 'the extension in the list'); await sleep(4000); // (asked while the list’s page is still opening, the question is lost with the empty page before it)
  assert.equal(await listed(), true, 'not set up yet: it waits');
  fs.rmSync(ext, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  await until(async () => (await listed()) === false, 'the extension to leave the list', 40000);
});

test('a browser that stayed open during an update of the app hears of the new extension, once', async () => {
  const ub = createUserBrowser(); const who = { id: 'h', browser: 'Chrome', version: '1.2.9', latest: '1.2.10' };
  assert.deepEqual(await ub.next(who), [{ type: 'reload', version: '1.2.10' }]);
  assert.equal(ub.status().connected, false, 'it starts anew: the old one isn’t counted beside the new one');
  const again = ub.next(who); assert.equal(ub.status().connected, true, 'one that can’t load it still works');
  const call = ub.call('tabs', {}, 5000); const [c] = await again; assert.equal(c.action, 'tabs'); ub.result({ id: c.id, ok: true, value: [] }); await call;
  for (const version of ['1.2.10', '1.3.0', '']) { const x = createUserBrowser(); let got = null; x.next({ ...who, version }).then((v) => { got = v; }); await sleep(10); assert.equal(got, null, `${version || 'no version'}: nothing to load`); }
  // The app itself: its folder has this version, the browser still runs an older one.
  const { data } = setUp('updated'); const server = await startServer(data);
  assert.deepEqual((await server('/api/userbrowser/next?browser=Chrome&version=1.2.0&id=one')).commands, [{ type: 'reload', version: VERSION }]);
});

test('a helper whose drive was unplugged goes on, one that was removed ends', async () => {
  const start = (name, there) => {
    const dir = path.join(tmp, name); const data = path.join(dir, 'drive', 'app', 'data'); fs.mkdirSync(there ? data : dir, { recursive: true });
    const file = path.join(dir, 'host.mjs'); fs.copyFileSync(path.join(ROOT, 'lib', 'bridgehost.mjs'), file);
    const child = spawn(process.execPath, [file, data], { cwd: tmp, stdio: ['pipe', 'ignore', 'ignore'] }); closers.push(() => child.kill());
    const b = { file, over: false }; b.ended = new Promise((r) => { child.on('exit', () => { b.over = true; r(true); }); }); return b;
  };
  const removed = start('was-removed', true); const away = start('is-away', false); await sleep(1200);
  for (const b of [removed, away]) fs.rmSync(b.file);
  await ends(removed, 'the removed helper'); await sleep(3500);
  assert.equal(away.over, false);
});
