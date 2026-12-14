// Chat from the browser (lib/browserchat.js, lib/routes/browserchat.js): the meeting point between the extension's
// side panel and the app's page; the bridge host passing on the panel's requests (only the chat's own routes) and
// telling an old extension to reload; and the few-clicks setup's browser finder (lib/userbrowser.js). Nothing here
// touches the real registry, the real browsers or the user's data folder.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createBrowserChat, cleanPage } from '../../lib/browserchat.js';
import { createBrowserChatRoutes } from '../../lib/routes/browserchat.js';
import { findBrowsers, openExtensionsPage } from '../../lib/userbrowser.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-browserchat-'));

test('browser chat: a message waits for the page, which posts back what the panel shows', async () => {
  let t = 1000;
  const chat = createBrowserChat({ now: () => t, wait: 50 });
  assert.throws(() => chat.send({ text: '   ' }), /Write a message/);
  assert.equal(chat.status().page, false, 'no page has asked for work yet');
  const waiting = chat.next();
  assert.equal(chat.status().page, true);
  const sent = chat.send({ text: 'What is on this page?', page: { url: 'https://example.com/a', title: 'Example', text: 'Hello' } });
  assert.match(sent.chatId, /^[\w-]+$/);
  const got = await waiting;
  assert.equal(got.items.length, 1);
  assert.equal(got.items[0].fresh, true, 'no chat id: a new chat');
  assert.equal(got.items[0].chatId, sent.chatId);
  assert.deepEqual(got.items[0].page, { url: 'https://example.com/a', title: 'Example', text: 'Hello' });
  assert.deepEqual(got.wanted, [sent.chatId], 'the page follows the chat the panel wrote in');
  assert.equal(chat.view(sent.chatId), null, 'nothing posted yet');
  assert.ok(chat.setView({ chatId: sent.chatId, title: 'Example', running: true, messages: [{ id: 'm1', role: 'user', text: 'What is on this page?', pages: ['Example'] }, { id: 'm2', role: 'assistant', text: 'A greeting.', tools: ['read_file'], streaming: true }, { id: 'x', role: 'system', text: 'secret' }], asks: [{ id: `${sent.chatId}:t1`, tool: 'run_command', summary: 'npm test' }] }));
  const v = chat.view(sent.chatId);
  assert.equal(v.running, true);
  assert.deepEqual(v.messages.map((m) => m.role), ['user', 'assistant', 'note'], 'only known roles');
  assert.deepEqual(v.messages[1].tools, ['read_file']);
  assert.equal(v.asks[0].tool, 'run_command');
  // The next message in the same chat, and the panel's answer to an approval (taken once).
  chat.send({ chatId: sent.chatId, text: 'again' });
  const again = await chat.next();
  assert.equal(again.items[0].fresh, false);
  assert.equal(again.items[0].chatId, sent.chatId);
  assert.throws(() => chat.answer({ askId: 'a', answer: 'always' }), /once or deny/);
  chat.answer({ askId: `${sent.chatId}:t1`, answer: 'once' });
  assert.equal(chat.takeAnswer(`${sent.chatId}:t1`), 'once');
  assert.equal(chat.takeAnswer(`${sent.chatId}:t1`), '');
  // A quiet page: the long request ends empty, and the page counts as closed after a while.
  assert.deepEqual((await chat.next()).items, []);
  t += 60000;
  assert.equal(chat.status().page, false);
  // The chats list from the page.
  chat.setChats([{ id: 'c1', title: 'One', updated: 5 }, { title: 'no id' }]);
  assert.deepEqual(chat.chats(), [{ id: 'c1', title: 'One', updated: 5 }]);
});

test('browser chat: only web pages and files go along, cut to size', () => {
  assert.equal(cleanPage({ url: 'chrome://settings', title: 'Settings', text: 'x' }), null);
  assert.equal(cleanPage({ url: 'javascript:alert(1)', text: 'x' }), null);
  assert.equal(cleanPage(null), null);
  const p = cleanPage({ url: 'https://example.com', title: ' T ', text: 'a'.repeat(100000) });
  assert.equal(p.title, 'T');
  assert.equal(p.text.length, 60000);
});

test('browser chat routes: the panel’s requests and the page’s, on the app’s port', async () => {
  const chat = createBrowserChat({ wait: 50 });
  const send = (res, code, body) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
  const readBody = async (req) => { const c = []; for await (const x of req) c.push(x); return c.length ? JSON.parse(Buffer.concat(c).toString('utf8')) : {}; };
  const handle = createBrowserChatRoutes({ chat, send, readBody, port: () => 4321 });
  const srv = http.createServer(async (req, res) => { if (await handle(req, res, new URL(req.url, 'http://x')) === false) send(res, 404, { error: 'not here' }); }).listen(0, '127.0.0.1');
  await new Promise((r) => srv.on('listening', r));
  const base = `http://127.0.0.1:${srv.address().port}`;
  const j = async (p, body) => { const r = await fetch(base + p, body ? { method: 'POST', body: JSON.stringify(body) } : {}); return { status: r.status, body: await r.json() }; };
  try {
    assert.equal((await j('/api/browserchat/send', { text: '' })).status, 400);
    const s = await j('/api/browserchat/send', { text: 'hi' });
    assert.equal(s.status, 200);
    const inbox = await j('/api/browserchat/inbox');
    assert.equal(inbox.body.items[0].text, 'hi');
    assert.deepEqual((await j('/api/browserchat/view', { chatId: s.body.chatId, title: 'Hi', messages: [{ id: '1', role: 'user', text: 'hi' }] })).body, { ok: true });
    const c = await j(`/api/browserchat/chat?id=${encodeURIComponent(s.body.chatId)}`);
    assert.equal(c.body.view.title, 'Hi');
    assert.equal(c.body.page, true);
    assert.equal(c.body.port, 4321);
    await j('/api/browserchat/list', { chats: [{ id: 'a', title: 'A' }] });
    assert.deepEqual((await j('/api/browserchat/chats')).body.chats, [{ id: 'a', title: 'A', updated: 0 }]);
    await j('/api/browserchat/answer', { askId: 'a:1', answer: 'deny' });
    assert.deepEqual((await j('/api/browserchat/answer/a%3A1')).body, { answer: 'deny' });
    assert.equal((await j('/api/browserchat/nope')).status, 404);
  } finally { srv.close(); }
});

// The host as the browser starts it: 4-byte framed JSON on stdin and stdout.
function startHost(data) {
  const host = spawn(process.execPath, [path.join(ROOT, 'lib', 'bridgehost.mjs'), data], { stdio: ['pipe', 'pipe', 'ignore'] });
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

test('bridge host: passes on the side panel’s chat requests, and nothing else', async () => {
  const data = tmp();
  const seen = [];
  const srv = http.createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x');
    seen.push(`${req.method} ${u.pathname}${u.search} ${req.headers['x-comedy'] || ''}`);
    if (u.pathname === '/api/userbrowser/next') { await new Promise((r) => setTimeout(r, 300)); res.end('{"commands":[]}'); return; }
    const c = []; for await (const x of req) c.push(x);
    res.writeHead(u.pathname === '/api/browserchat/send' ? 200 : 404, { 'content-type': 'application/json' });
    res.end(JSON.stringify(u.pathname === '/api/browserchat/send' ? { ok: true, chatId: 'c1', got: JSON.parse(Buffer.concat(c).toString('utf8') || '{}') } : { error: 'no' }));
  }).listen(0, '127.0.0.1');
  await new Promise((r) => srv.on('listening', r));
  fs.writeFileSync(path.join(data, 'browser-bridge.json'), JSON.stringify({ port: srv.address().port }));
  const h = startHost(data);
  try {
    h.send({ type: 'hello', version: '1.1.0', browser: 'Mozilla/5.0 Chrome/150' });
    h.send({ type: 'api', rid: 'r1', method: 'POST', path: '/api/browserchat/send', body: { text: 'hi' } });
    const ok = await h.until((m) => m.rid === 'r1');
    assert.equal(ok.type, 'api');
    assert.equal(ok.ok, true);
    assert.deepEqual(ok.body, { ok: true, chatId: 'c1', got: { text: 'hi' } });
    assert.ok(seen.includes('POST /api/browserchat/send 1'), 'with the app’s header');
    for (const [rid, p] of [['r2', '/api/sessions'], ['r3', '/api/browserchat/inbox'], ['r4', '/api/browserchat/../settings'], ['r5', 'http://evil.example/api/browserchat/send']]) {
      h.send({ type: 'api', rid, method: 'POST', path: p, body: {} });
      const no = await h.until((m) => m.rid === rid);
      assert.equal(no.ok, false, p);
      assert.equal(no.status, 400, p);
    }
    assert.ok(!seen.some((s) => /sessions|inbox|settings/.test(s)), 'nothing else reached the app');
  } finally { h.host.kill(); srv.close(); }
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
    h2.send({ type: 'api', rid: 'z', method: 'GET', path: '/api/browserchat/chats' });
    const z = await h2.until((m) => m.rid === 'z');
    assert.equal(z.ok, false, 'the app is not running');
    assert.equal(z.status, 0);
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
  assert.throws(() => openExtensionsPage('Brave', { browsers: win, run: () => { throw new Error('never'); } }), /not found/);
});

test('extension: the side panel, its chat in every language, and a version bump for the reload', () => {
  const ext = path.join(ROOT, 'extension');
  const manifest = JSON.parse(fs.readFileSync(path.join(ext, 'manifest.json'), 'utf8'));
  assert.ok(manifest.permissions.includes('sidePanel'));
  assert.equal(manifest.side_panel.default_path, 'panel.html');
  assert.notEqual(manifest.version, '1.0.0');
  for (const f of ['panel.html', 'panel.js', 'panel.css']) assert.ok(fs.existsSync(path.join(ext, f)), f);
  const en = JSON.parse(fs.readFileSync(path.join(ext, '_locales', 'en', 'messages.json'), 'utf8'));
  const used = new Set([...fs.readFileSync(path.join(ext, 'panel.js'), 'utf8').matchAll(/\bt\('(\w+)'/g), ...fs.readFileSync(path.join(ext, 'popup.js'), 'utf8').matchAll(/\bt\('(\w+)'/g)].map((m) => m[1]));
  for (const k of used) assert.ok(en[k], `en has ${k}`);
  for (const loc of fs.readdirSync(path.join(ext, '_locales'))) {
    const m = JSON.parse(fs.readFileSync(path.join(ext, '_locales', loc, 'messages.json'), 'utf8'));
    assert.deepEqual(Object.keys(m).sort(), Object.keys(en).sort(), `${loc} has every message`);
    for (const [k, v] of Object.entries(en)) assert.equal(!!m[k].placeholders, !!v.placeholders, `${loc} ${k} placeholders`);
  }
});
