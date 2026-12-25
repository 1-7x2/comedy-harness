// The browser bridge's host (lib/bridgehost.mjs) and the extension around it: the toolbar's Open app (a running app
// shows itself, the browser version's page opens, a closed desktop app is started where it last ran), an extension
// older than the copy on disk told to reload, and the few-clicks setup's browser finder (lib/userbrowser.js). The
// chat from the browser that was here (PR #73) was taken out again; Open app took its place. Nothing here touches
// the real registry, the real browsers or the user's data folder.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { findBrowsers, openExtensionsPage, writeBridgePort } from '../../lib/userbrowser.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-bridgeopen-'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// A stand-in app: /api/userbrowser/show answers what the test says; the host's long request for work waits a little.
async function standIn(show) {
  const seen = [];
  const srv = http.createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x');
    seen.push(`${req.method} ${u.pathname} ${req.headers['x-comedy'] || ''}`);
    if (u.pathname === '/api/userbrowser/next') { await sleep(300); res.end('{"commands":[]}'); return; }
    for await (const _ of req) { /* the body */ }
    res.writeHead(u.pathname === '/api/userbrowser/show' ? 200 : 404, { 'content-type': 'application/json' });
    res.end(JSON.stringify(u.pathname === '/api/userbrowser/show' ? show : { error: 'no' }));
  }).listen(0, '127.0.0.1');
  await new Promise((r) => srv.on('listening', r));
  return { srv, seen, port: srv.address().port };
}

function startHost(data, env = process.env) {
  const host = spawn(process.execPath, [path.join(ROOT, 'lib', 'bridgehost.mjs'), data], { stdio: ['pipe', 'pipe', 'ignore'], env });
  const frame = (o) => { const b = Buffer.from(JSON.stringify(o)); const h = Buffer.alloc(4); h.writeUInt32LE(b.length); return Buffer.concat([h, b]); };
  const got = [];
  const waiters = [];
  let buf = Buffer.alloc(0);
  host.stdout.on('data', (d) => {
    buf = Buffer.concat([buf, d]);
    while (buf.length >= 4 && buf.length >= 4 + buf.readUInt32LE(0)) {
      const n = buf.readUInt32LE(0); got.push(JSON.parse(buf.subarray(4, 4 + n))); buf = buf.subarray(4 + n);
      for (const w of waiters.splice(0)) w();
    }
  });
  const until = async (fn, ms = 10000) => {
    const end = Date.now() + ms;
    for (;;) {
      const m = got.find(fn);
      if (m) return m;
      if (Date.now() > end) throw new Error('the host did not answer');
      await new Promise((r) => { waiters.push(r); setTimeout(r, 200); });
    }
  };
  return { host, send: (o) => host.stdin.write(frame(o)), until };
}

test('bridge host: Open app brings a running app up, or opens the browser version’s page', async () => {
  const data = tmp();
  const desk = await standIn({ desktop: true, shown: true });
  fs.writeFileSync(path.join(data, 'browser-bridge.json'), JSON.stringify({ port: desk.port, app: { exe: path.join(data, 'never.exe'), args: [] } }));
  let h = startHost(data);
  try {
    h.send({ type: 'hello', version: '1.2.0', browser: 'Mozilla/5.0 Chrome/150' });
    h.send({ type: 'open', rid: 'o1' });
    assert.deepEqual(await h.until((m) => m.rid === 'o1'), { type: 'open', rid: 'o1', ok: true });
    assert.ok(desk.seen.includes('POST /api/userbrowser/show 1'), 'the app was asked, with its header');
    assert.ok(desk.seen.every((x) => /^(GET \/api\/userbrowser\/next|POST \/api\/userbrowser\/(show|result)) /.test(x)), desk.seen.join('\n'));
  } finally { h.host.kill(); desk.srv.close(); }
  // The browser version has no window: its page, on the port it listens on.
  const web = await standIn({ desktop: false, shown: false });
  fs.writeFileSync(path.join(data, 'browser-bridge.json'), JSON.stringify({ port: web.port }));
  h = startHost(data);
  try {
    h.send({ type: 'open', rid: 'o2' });
    assert.deepEqual(await h.until((m) => m.rid === 'o2'), { type: 'open', rid: 'o2', ok: true, url: `http://127.0.0.1:${web.port}/` });
  } finally { h.host.kill(); web.srv.close(); }
});

test('bridge host: Open app starts a closed desktop app where it last ran, without the app’s own settings', async () => {
  const data = tmp();
  const out = path.join(data, 'started.json');
  // The stand-in "desktop app": it notes how it was started, listens, writes its port as the app does, and waits to be
  // asked to show itself.
  const app = path.join(data, 'app.mjs');
  fs.writeFileSync(app, `import fs from 'node:fs'; import http from 'node:http'; import path from 'node:path';
const [data, out] = process.argv.slice(2);
const seen = { argv: process.argv.slice(2), env: Object.keys(process.env).filter((k) => /^COMEDY_|^ELECTRON_RUN_AS_NODE$/i.test(k)) };
const was = JSON.parse(fs.readFileSync(path.join(data, 'browser-bridge.json'), 'utf8'));
const srv = http.createServer((req, res) => {
  if (req.url !== '/api/userbrowser/show') { setTimeout(() => res.end('{"commands":[]}'), 300); return; }
  seen.show = req.method + ' ' + req.headers['x-comedy'];
  res.setHeader('content-type', 'application/json'); res.end('{"desktop":true,"shown":true}');
  fs.writeFileSync(out, JSON.stringify(seen)); setTimeout(() => process.exit(0), 50);
}).listen(0, '127.0.0.1', () => fs.writeFileSync(path.join(data, 'browser-bridge.json'), JSON.stringify({ ...was, port: srv.address().port })));
setTimeout(() => process.exit(1), 20000);
`);
  // Where it last ran: a port nothing listens on any more.
  const gone = http.createServer().listen(0, '127.0.0.1');
  await new Promise((r) => gone.on('listening', r));
  const deadPort = gone.address().port;
  await new Promise((r) => gone.close(r));
  fs.writeFileSync(path.join(data, 'browser-bridge.json'), JSON.stringify({ port: deadPort, app: { exe: process.execPath, args: [app, data, out] } }));
  const h = startHost(data, { ...process.env, COMEDY_DATA: 'the-app-s-own', COMEDY_EMBEDDED: '1', ELECTRON_RUN_AS_NODE: '1' });
  try {
    h.send({ type: 'open', rid: 's1' });
    assert.deepEqual(await h.until((m) => m.rid === 's1'), { type: 'open', rid: 's1', ok: true, started: true });
    for (let i = 0; i < 100 && !fs.existsSync(out); i++) await sleep(150);
    const seen = JSON.parse(fs.readFileSync(out, 'utf8'));
    assert.deepEqual(seen.argv, [data, out], 'started with its own arguments');
    assert.deepEqual(seen.env, [], 'none of the app’s settings went along');
    assert.equal(seen.show, 'POST 1', 'then brought to the front once it answered');
  } finally { h.host.kill(); }
});

test('bridge host: Open app with nothing running and nothing to start says so', async () => {
  const data = tmp();
  let h = startHost(data);
  try {
    h.send({ type: 'open', rid: 'n1' });
    assert.deepEqual(await h.until((m) => m.rid === 'n1'), { type: 'open', rid: 'n1', ok: false, error: 'not running' });
  } finally { h.host.kill(); }
  // The app that ran last is gone from where it was (uninstalled, moved).
  fs.writeFileSync(path.join(data, 'browser-bridge.json'), JSON.stringify({ app: { exe: path.join(data, 'moved', 'Comedy Harness.exe'), args: [] } }));
  h = startHost(data);
  try {
    h.send({ type: 'open', rid: 'n2' });
    assert.deepEqual(await h.until((m) => m.rid === 'n2'), { type: 'open', rid: 'n2', ok: false, error: 'not running' });
  } finally { h.host.kill(); }
});

test('bridge port file: the desktop app writes how to start it again, the browser version only its port', () => {
  const data = tmp();
  writeBridgePort(data, 7778, { exe: 'C:\\Apps\\Comedy Harness.exe', args: [] });
  assert.equal(fs.existsSync(path.join(data, 'browser-bridge.json')), false, 'nothing before the bridge is set up');
  fs.mkdirSync(path.join(data, 'browser-bridge'));
  writeBridgePort(data, 7778, { exe: 'C:\\Apps\\Comedy Harness.exe', args: [] });
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(data, 'browser-bridge.json'), 'utf8')), { port: 7778, app: { exe: 'C:\\Apps\\Comedy Harness.exe', args: [] } });
  writeBridgePort(data, 7790, { exe: '/opt/electron/electron', args: ['/src/comedy-harness'] });
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(data, 'browser-bridge.json'), 'utf8')).app.args, ['/src/comedy-harness']);
  writeBridgePort(data, 7777);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(data, 'browser-bridge.json'), 'utf8')), { port: 7777 });
});

test('Open app on a real server: the browser version answers with its page, and a desktop app would show itself', async () => {
  const dir = tmp();
  const data = path.join(dir, 'data');
  fs.mkdirSync(path.join(data, 'browser-bridge'), { recursive: true }); // (set up, but no manifest: the server never registers anything)
  fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ ollamaUrl: 'http://127.0.0.1:9' }));
  const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
    env: { ...process.env, COMEDY_PORT: '0', COMEDY_DATA: data, COMEDY_NO_REVEAL: '1', COMEDY_LSP_AUTO: '0', COMEDY_CODETOOLS_AUTO: '0', COMEDY_NO_OLLAMA_START: '1', COMEDY_IDE_AUTO: '0',
      COMEDY_OBSIDIAN_DATA_BASE: path.join(dir, 'obs'), COMEDY_POLICY_FILE: path.join(dir, 'nopolicy.json'), COMEDY_MANAGED_DIR: path.join(dir, 'nomanaged') },
    stdio: ['ignore', 'ignore', 'ignore'],
  });
  let h = null;
  try {
    const file = path.join(data, 'browser-bridge.json');
    for (let i = 0; i < 150 && !fs.existsSync(file); i++) await sleep(200);
    const written = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.ok(written.port > 0);
    assert.equal(written.app, undefined, 'the browser version writes no app to start');
    const r = await (await fetch(`http://127.0.0.1:${written.port}/api/userbrowser/show`, { method: 'POST', headers: { 'x-comedy': '1', 'content-type': 'application/json' }, body: '{}' })).json();
    assert.deepEqual(r, { desktop: false, shown: false });
    h = startHost(data);
    h.send({ type: 'open', rid: 'w1' });
    assert.deepEqual(await h.until((m) => m.rid === 'w1'), { type: 'open', rid: 'w1', ok: true, url: `http://127.0.0.1:${written.port}/` });
    // The desktop app's side (electron/desktop.js): its window, lifted above the browser.
    const desk = fs.readFileSync(path.join(ROOT, 'electron', 'desktop.js'), 'utf8');
    assert.match(desk, /global\.electronShowApp = \(\) => \{/);
    assert.match(desk, /setAlwaysOnTop\(true\)[^\n]*setAlwaysOnTop\(false\)/);
  } finally { h?.host.kill(); child.kill(); }
});

// 2026-12-25: the pixel audit's server runs on copied settings, and with "Your Browser" on in them it registered itself
// in the user's real browsers in place of their app. Read from the files: a real try would write the registry.
test('a test server on copied settings never registers itself in the user’s real browsers', () => {
  const server = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  const starts = server.split('\n').filter((l, i, all) => /^\s*setupBridge\(/.test(l) && /COMEDY_BRIDGE_AUTO !== '0'/.test(all[i - 1]));
  assert.equal(starts.length, 1, 'the start of the server asks COMEDY_BRIDGE_AUTO first');
  assert.match(fs.readFileSync(path.join(ROOT, 'scripts', 'pixel-audit', 'test-server.mjs'), 'utf8'), /process\.env\.COMEDY_BRIDGE_AUTO = '0';/);
});

test('bridge host: an extension older than the copy on disk is told to reload', async () => {
  const data = tmp();
  fs.mkdirSync(path.join(data, 'browser-extension'), { recursive: true });
  fs.writeFileSync(path.join(data, 'browser-extension', 'manifest.json'), JSON.stringify({ version: '1.1.0' }));
  const h = startHost(data); // (no port file: the host waits for the app; the hello is answered anyway)
  try {
    h.send({ type: 'hello', version: '1.0.0', browser: 'Mozilla/5.0 Chrome/150' });
    assert.deepEqual(await h.until((m) => m.type === 'reload'), { type: 'reload', version: '1.1.0' });
  } finally { h.host.kill(); }
  const h2 = startHost(data);
  try {
    h2.send({ type: 'hello', version: '1.1.0', browser: 'Mozilla/5.0 Chrome/150' });
    h2.send({ type: 'open', rid: 'z' });
    const z = await h2.until((m) => m.rid === 'z');
    assert.equal(z.ok, false, 'the app is not running');
    assert.equal(z.error, 'not running');
    await new Promise((r) => setTimeout(r, 300));
    // (the same version, or a newer one in the browser: no reload)
  } finally { h2.host.kill(); }
});

test('setup in a few clicks: the browsers found on each system, and the extensions page opened', () => {
  const win = findBrowsers({ platform: 'win32', env: { PROGRAMFILES: 'C:\\PF', 'PROGRAMFILES(X86)': 'C:\\PF86', LOCALAPPDATA: 'C:\\L' }, exists: (f) => ['C:\\PF\\Google\\Chrome\\Application\\chrome.exe', 'C:\\PF86\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\L\\Vivaldi\\Application\\vivaldi.exe'].includes(f) });
  assert.deepEqual(win.map((b) => [b.name, b.page]), [['Chrome', 'chrome://extensions'], ['Edge', 'edge://extensions'], ['Vivaldi', 'vivaldi://extensions']]);
  const mac = findBrowsers({ platform: 'darwin', env: { HOME: '/Users/a' }, exists: (f) => f === '/Users/a/Applications/Brave Browser.app/Contents/MacOS/Brave Browser' });
  assert.deepEqual(mac.map((b) => [b.name, b.exe]), [['Brave', '/Users/a/Applications/Brave Browser.app/Contents/MacOS/Brave Browser']]);
  const linux = findBrowsers({ platform: 'linux', env: { HOME: '/home/a' }, which: (c) => (c === 'chromium-browser' ? '/usr/bin/chromium-browser' : c === 'microsoft-edge' ? '/usr/bin/microsoft-edge' : '') });
  assert.deepEqual(linux.map((b) => b.name), ['Edge', 'Chromium']);
  const runs = [];
  const r = openExtensionsPage('Edge', { browsers: win, run: (exe, args) => { runs.push([exe, args]); return { on() {}, unref() {} }; } });
  assert.deepEqual(r, { ok: true, browser: 'Edge', page: 'edge://extensions' });
  assert.deepEqual(runs, [['C:\\PF86\\Microsoft\\Edge\\Application\\msedge.exe', ['edge://extensions']]]);
  assert.throws(() => openExtensionsPage('Brave', { browsers: win, run: () => { throw new Error('never'); } }), /wasn’t found/);
});

test('extension: Open app in the popup, every message in every language, and no side panel left', () => {
  const ext = path.join(ROOT, 'extension');
  const manifest = JSON.parse(fs.readFileSync(path.join(ext, 'manifest.json'), 'utf8'));
  assert.ok(!manifest.permissions.includes('sidePanel'));
  assert.equal(manifest.side_panel, undefined);
  for (const f of ['panel.html', 'panel.js', 'panel.css']) assert.ok(!fs.existsSync(path.join(ext, f)), f);
  const [a, b, c] = manifest.version.split('.').map(Number);
  assert.ok(a > 1 || (a === 1 && (b > 1 || (b === 1 && c > 0))), 'newer than 1.1.0, so the copy with the chat reloads into this one');
  const popup = fs.readFileSync(path.join(ext, 'popup.js'), 'utf8');
  assert.match(fs.readFileSync(path.join(ext, 'popup.html'), 'utf8'), /<button id="open" class="primary">/);
  assert.match(popup, /t\('openApp'\)/);
  assert.match(popup, /sendMessage\(\{ type: 'open' \}\)/);
  assert.match(fs.readFileSync(path.join(ext, 'background.js'), 'utf8'), /m\?\.type === 'open'/);
  const en = JSON.parse(fs.readFileSync(path.join(ext, '_locales', 'en', 'messages.json'), 'utf8'));
  assert.equal(en.openApp.message, 'Open App');
  for (const k of ['openChat', 'newChat', 'includePage', 'placeholder', 'askUse', 'cantRead']) assert.equal(en[k], undefined, `no ${k}`);
  const used = new Set([...popup.matchAll(/\bt\('(\w+)'/g)].map((m) => m[1]));
  for (const k of used) assert.ok(en[k], `en has ${k}`);
  for (const loc of fs.readdirSync(path.join(ext, '_locales'))) {
    const m = JSON.parse(fs.readFileSync(path.join(ext, '_locales', loc, 'messages.json'), 'utf8'));
    assert.deepEqual(Object.keys(m).sort(), Object.keys(en).sort(), `${loc} has every message`);
    for (const [k, v] of Object.entries(en)) assert.equal(!!m[k].placeholders, !!v.placeholders, `${loc} ${k} placeholders`);
    if (loc !== 'en') assert.notEqual(m.openApp.message, en.openApp.message, `${loc} translates Open app`);
  }
});

test('bridge host: Open app says so when what last ran cannot be started (not a program)', async () => {
  const data = tmp();
  const notApp = path.join(data, 'Comedy Harness.txt');
  fs.writeFileSync(notApp, 'not a program');
  fs.writeFileSync(path.join(data, 'browser-bridge.json'), JSON.stringify({ app: { exe: notApp, args: [] } }));
  const h = startHost(data);
  try {
    h.send({ type: 'open', rid: 'x1' });
    const r = await h.until((m) => m.rid === 'x1');
    assert.equal(r.ok, false, 'not "started"');
    assert.match(r.error, /spawn/);
  } finally { h.host.kill(); }
});
