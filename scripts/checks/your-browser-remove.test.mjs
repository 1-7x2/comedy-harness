// Settings → Your Browser → Remove while a browser is connected. Until 2026-12-26 the helper the browser had started
// (lib/bridgehost.mjs) went on, so the window said "Connected" and had no Remove button any more; on Windows its running
// host.exe also stopped the removal halfway, before the setting was saved, and the next start set everything up again.
// Everything is in throwaway folders. The helper is started the way a browser starts it, with this check as the browser,
// and the entries of the real browsers on this PC are read before and after: they have to stay.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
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
// The browser's side: it starts the helper in the helper's own folder, says who it is, and ends it when told to reload.
function browser(launcher, agent) {
  const child = spawn(launcher, [], { cwd: path.dirname(launcher), stdio: ['pipe', 'pipe', 'ignore'] });
  child.stdin.on('error', () => { /* the helper ended */ });
  const b = { child, got: [], ended: new Promise((r) => { child.on('exit', () => r(true)); }) };
  const say = (o) => { const x = Buffer.from(JSON.stringify(o)); const h = Buffer.alloc(4); h.writeUInt32LE(x.length); child.stdin.write(Buffer.concat([h, x])); };
  let buf = Buffer.alloc(0);
  child.stdout.on('data', (d) => {
    buf = Buffer.concat([buf, d]);
    while (buf.length >= 4 && buf.length >= 4 + buf.readUInt32LE(0)) {
      const n = buf.readUInt32LE(0); const m = JSON.parse(buf.subarray(4, 4 + n)); buf = buf.subarray(4 + n); b.got.push(m);
      if (m.type === 'reload') child.stdin.end(); // extension/background.js: chrome.runtime.reload() closes the port
    }
  });
  say({ type: 'hello', version: '1.2.0', browser: agent });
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
  const old = now.replace(/const removed = \(\) => .*/, 'const removed = () => false;').replace('&ends=1', '');
  assert.ok(!old.includes('&ends') && !old.includes('import.meta.url))'), 'the two lines are the ones this check knows');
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
