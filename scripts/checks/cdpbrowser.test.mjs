// Checks for the headless browser engine (Step 30.1): the launch command, the CDP WebSocket client against a
// mock DevTools endpoint (a real WebSocket server speaking the protocol: targets, sessions, navigation, captures,
// input), the pane's frame/input contract, URL refusal, and (when this PC has Edge/Chrome) one real headless
// smoke on a throwaway profile. Run: node --test scripts/checks/cdpbrowser.test.mjs
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import net from 'node:net';
import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { addressIn, buildLaunchArgs, connectCdp, createCdpBrowser } from '../../lib/cdpbrowser.js';
import { findBrowser, ONE_PROCESS, portIn } from '../../lib/shot.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-cdp-'));
const cleanup = [];
async function waitFor(fn, timeout = 5000, interval = 25) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const v = await fn();
    if (v) return v;
    await new Promise((r) => setTimeout(r, interval));
  }
  throw new Error('timed out waiting for a condition');
}
after(async () => {
  for (const fn of cleanup) { try { await fn(); } catch { /* gone */ } }
  try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch { /* later */ }
});

// A 1×1 JPEG, the mock's "screenshot".
const JPEG_B64 = '/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==';
const JPEG_BUF = Buffer.from(JPEG_B64, 'base64');

function wsFrame(payload, opcode = 1) {
  const data = Buffer.isBuffer(payload) ? payload : Buffer.from(String(payload));
  const len = data.length;
  let header;
  if (len < 126) header = Buffer.from([0x80 | opcode, len]);
  else if (len < 65536) { header = Buffer.alloc(4); header[0] = 0x80 | opcode; header[1] = 126; header.writeUInt16BE(len, 2); }
  else { header = Buffer.alloc(10); header[0] = 0x80 | opcode; header[1] = 127; header.writeBigUInt64BE(BigInt(len), 2); }
  return Buffer.concat([header, data]);
}

// A mock DevTools endpoint: one browser WebSocket, Target.* multiplexing, per-session page commands.
function startMockCdp() {
  const targets = new Map(); // targetId -> { url, title, history, currentIndex }
  const sessions = new Map(); // sessionId -> targetId
  const inputs = [];
  const commands = [];
  const sockets = new Set();
  let nextT = 1; let nextS = 1;
  const broadcast = (obj) => { for (const s of sockets) { try { s.write(wsFrame(JSON.stringify(obj))); } catch { /* gone */ } } };
  const emit = (method, params, sessionId = '') => broadcast({ method, params, ...(sessionId ? { sessionId } : {}) });

  function handle(m, send) {
    commands.push({ method: m.method, params: m.params || {}, sessionId: m.sessionId || '' });
    const reply = (result) => send({ id: m.id, result });
    const p = m.params || {};
    const t = m.sessionId ? targets.get(sessions.get(m.sessionId)) : null;
    switch (m.method) {
      case 'Target.setDiscoverTargets': return reply({});
      case 'Target.createTarget': {
        const targetId = `tgt-${nextT++}`;
        targets.set(targetId, { url: p.url || 'about:blank', title: '', history: [], currentIndex: -1 });
        emit('Target.targetCreated', { targetInfo: { targetId, type: 'page', url: p.url || 'about:blank', title: '' } });
        return reply({ targetId });
      }
      case 'Target.attachToTarget': {
        const sessionId = `ses-${nextS++}`;
        sessions.set(sessionId, p.targetId);
        return reply({ sessionId });
      }
      case 'Target.closeTarget': {
        targets.delete(p.targetId);
        emit('Target.targetDestroyed', { targetId: p.targetId });
        return reply({});
      }
      case 'Page.navigate': {
        t.url = p.url;
        t.history.push({ id: t.history.length, url: p.url, title: 'Mock Page' });
        t.currentIndex = t.history.length - 1;
        emit('Page.frameNavigated', { frame: { url: p.url } }, m.sessionId);
        emit('Page.loadEventFired', {}, m.sessionId);
        return reply({ frameId: 'f1' });
      }
      case 'Page.getNavigationHistory': return reply({ currentIndex: t.currentIndex, entries: t.history });
      case 'Page.navigateToHistoryEntry': {
        const idx = t.history.findIndex((e) => e.id === p.entryId);
        if (idx >= 0) { t.currentIndex = idx; t.url = t.history[idx].url; }
        emit('Page.frameNavigated', { frame: { url: t.url } }, m.sessionId);
        emit('Page.loadEventFired', {}, m.sessionId);
        return reply({});
      }
      case 'Page.reload': emit('Page.loadEventFired', {}, m.sessionId); return reply({});
      case 'Page.getLayoutMetrics': return reply({ cssVisualViewport: { clientWidth: 1280, clientHeight: 820 }, cssContentSize: { width: 1280, height: 820 } });
      case 'Page.captureScreenshot': return reply({ data: JPEG_B64 });
      case 'Accessibility.getFullAXTree': return reply({ nodes: [
        { nodeId: '1', ignored: false, role: { value: 'RootWebArea' }, name: { value: 'Mock Page' }, childIds: ['2'] },
        { nodeId: '2', ignored: false, role: { value: 'button' }, name: { value: 'Go' }, backendDOMNodeId: 2, childIds: [], properties: [{ name: 'focusable', value: { value: true } }] },
      ] });
      case 'DOM.getContentQuads': return reply({ quads: [[10, 10, 50, 10, 50, 30, 10, 30]] });
      case 'DOM.getBoxModel': return reply({ model: { content: [10, 10, 50, 10, 50, 30, 10, 30] } });
      case 'DOM.resolveNode': return reply({ object: { objectId: 'obj-1' } });
      case 'Runtime.callFunctionOn': return reply({ result: { value: null } });
      case 'Runtime.evaluate': {
        const js = String(p.expression || '');
        if (/document\.title/.test(js)) return reply({ result: { value: 'Mock Page' } });
        if (/innerText/.test(js)) return reply({ result: { value: { text: 'mock page text', links: [], buttons: [], inputs: [], captchaBlocked: false } } });
        return reply({ result: { value: 42 } });
      }
      case 'Input.dispatchMouseEvent': case 'Input.dispatchKeyEvent': case 'Input.insertText': {
        inputs.push({ method: m.method, params: p });
        return reply({});
      }
      default: return reply({});
    }
  }

  const server = http.createServer((req, res) => { res.writeHead(404); res.end(); });
  server.on('upgrade', (req, socket) => {
    const accept = crypto.createHash('sha1').update(String(req.headers['sec-websocket-key']) + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
    socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + accept + '\r\n\r\n');
    socket.on('error', () => {});
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
    const send = (obj) => { try { socket.write(wsFrame(JSON.stringify(obj))); } catch { /* gone */ } };
    let buf = Buffer.alloc(0);
    socket.on('data', (d) => {
      buf = Buffer.concat([buf, d]);
      for (;;) {
        if (buf.length < 2) return;
        const op = buf[0] & 0x0f;
        const masked = (buf[1] & 0x80) !== 0;
        let len = buf[1] & 0x7f; let off = 2;
        if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); off = 4; }
        else if (len === 127) { if (buf.length < 10) return; len = Number(buf.readBigUInt64BE(2)); off = 10; }
        const maskLen = masked ? 4 : 0;
        if (buf.length < off + maskLen + len) return;
        const mask = masked ? buf.subarray(off, off + 4) : null;
        let payload = buf.subarray(off + maskLen, off + maskLen + len);
        if (mask) { payload = Buffer.from(payload); for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i % 4]; }
        buf = buf.subarray(off + maskLen + len);
        if (op === 8) { try { socket.end(); } catch { /* gone */ } return; }
        if (op === 9) { try { socket.write(wsFrame(payload, 10)); } catch { /* gone */ } continue; }
        if (op === 1) { try { handle(JSON.parse(payload.toString('utf8')), send); } catch { /* a bad frame must not kill the mock */ } }
      }
    });
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const port = server.address().port;
      cleanup.push(() => new Promise((r) => { for (const s of sockets) { try { s.destroy(); } catch { /* gone */ } } server.close(r); }));
      resolve({ port, targets, sessions, inputs, commands });
    });
  });
}

function fakeSpawnFor(mock, { onArgs } = {}) {
  return (exe, args) => {
    onArgs?.(exe, args);
    const child = new EventEmitter();
    child.stderr = new EventEmitter();
    child.stdout = new EventEmitter();
    child.exitCode = null;
    child.killed = false;
    child.pid = 4242;
    child.kill = () => { child.killed = true; child.exitCode = 0; };
    setImmediate(() => child.stderr.emit('data', Buffer.from(`DevTools listening on ws://127.0.0.1:${mock.port}/devtools/browser/mock\n`)));
    return child;
  };
}

test('cdpbrowser: the headless launch command uses a throwaway profile and a random debugging port', () => {
  const profile = path.join(tmp, 'profile-x');
  const args = buildLaunchArgs({ profileDir: profile });
  assert.ok(args.includes('--headless=new'));
  assert.ok(args.includes('--remote-debugging-port=0'));
  assert.ok(args.includes(`--user-data-dir=${profile}`));
  assert.ok(args.includes('--no-first-run'));
  assert.ok(args.includes('--no-default-browser-check'));
  assert.ok(args.includes('--disable-extensions'));
  assert.ok(args.includes('--disable-sync'));
  assert.ok(args.includes('--disable-background-networking'));
  assert.ok(args.includes('--mute-audio'));
  assert.equal(args.at(-1), 'about:blank');
  assert.throws(() => buildLaunchArgs({}), /profile folder is required/);
  const fixed = buildLaunchArgs({ profileDir: profile, port: 9222, width: 800, height: 600 });
  assert.ok(fixed.includes('--remote-debugging-port=9222'));
  assert.ok(fixed.includes('--window-size=800,600'));
});

// "every screen" on Linux, GitHub 2027-01-02: "The browser didn’t start in time", 1.3 seconds after the start. Its address had come in two pieces.
test('the browser’s address counts once its line is complete, however it arrives', async () => {
  const line = 'DevTools listening on ws://127.0.0.1:43127/devtools/browser/0c5a-9\n'; for (let i = 0; i < line.length; i++) assert.equal(addressIn(line.slice(0, i)), '', JSON.stringify(line.slice(0, i))); assert.equal(addressIn(`[1:2:ERROR] no bus\n\n${line}`), 'ws://127.0.0.1:43127/devtools/browser/0c5a-9'); assert.equal(addressIn(line.replace('\n', '\r\n')), 'ws://127.0.0.1:43127/devtools/browser/0c5a-9');
  assert.deepEqual(['', '431', '43127', '43127\n', '43127\n/devtools/browser/0c5a-9', '43127\r\n/devtools'].map(portIn), [0, 0, 0, 43127, 43127, 43127], 'the same for the port in its profile');
  const mock = await startMockCdp(); const asked = []; class Socket extends globalThis.WebSocket { constructor(url) { super(url); asked.push(String(url)); } }
  const inPieces = (exe, args) => { const child = fakeSpawnFor(mock)(exe, args); child.stderr.removeAllListeners(); const emit = child.stderr.emit.bind(child.stderr); child.stderr.emit = (what, d) => { const t = String(d); const cut = t.indexOf('devtools') + 5; emit(what, Buffer.from(t.slice(0, cut))); setTimeout(() => emit(what, Buffer.from(t.slice(cut))), 60); return true; }; return child; };
  const engine = createCdpBrowser({ findExe: () => 'C:/fake/edge.exe', spawnImpl: inPieces, WebSocketImpl: Socket, profileRoot: path.join(tmp, 'pieces') }); try { await engine.op('a', 'open', { url: 'https://example.com/' }).catch(() => {}); assert.deepEqual(asked, [`ws://127.0.0.1:${mock.port}/devtools/browser/mock`]); } finally { await Promise.resolve(engine.destroy()).catch(() => {}); }
});

// Edge 159 on Windows started itself a second time, and the process we started ended with 0 before its page was there.
test('a browser we start stays the process we started, and everything that starts one sees to that', { timeout: 60000 }, async (t) => {
  assert.ok(buildLaunchArgs({ profileDir: path.join(tmp, 'p') }).includes(ONE_PROCESS));
  const starters = []; const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory()) walk(f); else if (/\.js$/.test(f) && /'--headless=new'/.test(fs.readFileSync(f, 'utf8'))) starters.push(f); } };
  walk(path.join(ROOT, 'lib')); assert.ok(starters.length >= 4);
  for (const f of starters) assert.equal(fs.readFileSync(f, 'utf8').split(/\bONE_PROCESS\b/).length - 1, 2, `${path.relative(ROOT, f)} passes the switch (its import or definition, and its arguments)`);
  const exe = findBrowser(); if (!exe) return t.diagnostic('no Edge, Chrome or Chromium here');
  const profileDir = path.join(tmp, 'one-process'); fs.mkdirSync(profileDir);
  const child = spawn(exe, buildLaunchArgs({ profileDir }), { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true }); const ended = new Promise((r) => { child.on('exit', () => r('')); });
  let said = ''; const url = new Promise((r) => { child.stderr.on('data', (d) => { said += d; const at = addressIn(said); if (at) r(at); }); });
  try {
    const at = await Promise.race([url, ended]);
    if (!at && process.platform !== 'win32') return t.diagnostic(`the browser would not start here: ${said.slice(-300)}`);
    assert.ok(at, `it ended (${child.exitCode}) before it said its address: ${said.slice(-300)}`); assert.equal(child.exitCode, null, 'and it still runs');
    child.kill(); await ended; await assert.rejects(connectCdp(at).ready, undefined, 'stopping it stopped the browser');
  } finally { child.kill(); }
});

test('cdpbrowser: the WebSocket client fails cleanly when nothing listens', async () => {
  const conn = connectCdp('ws://127.0.0.1:1/devtools/browser/nope');
  await assert.rejects(() => conn.ready);
  await assert.rejects(() => conn.send('Page.enable'));
  conn.close();
});

test('cdpbrowser: tabs, navigation, frame, input and ops over a mock DevTools endpoint', async () => {
  const mock = await startMockCdp();
  let launchedArgs = null;
  let launchedChild = null;
  const profileRoot = path.join(tmp, 'profiles');
  const engine = createCdpBrowser({
    findExe: () => path.join(tmp, 'fake-chrome.exe'),
    spawnImpl: (exe, args) => { launchedChild = fakeSpawnFor(mock, { onArgs: (e, a) => { launchedArgs = a; } })(exe, args); return launchedChild; },
    profileRoot,
  });
  cleanup.push(() => engine.destroy());
  assert.equal(engine.available(), true);
  assert.deepEqual(engine.state('c1'), { chatId: 'c1', active: '', tabs: [] });

  // open: a target is created, attached, and navigated; the snapshot names the page's button with a ref.
  const opened = await engine.op('c1', 'open', { url: 'http://127.0.0.1:9/page' });
  assert.equal(opened.ok, true);
  assert.match(opened.text, /Opened a new tab at http:\/\/127\.0\.0\.1:9\/page/);
  assert.match(opened.snapshot, /button "Go" \[ref=e1\]/);
  assert.ok(launchedArgs.includes('--headless=new'));
  assert.ok(launchedArgs.some((a) => a.startsWith(`--user-data-dir=${profileRoot}`)));
  const st = engine.state('c1');
  assert.equal(st.tabs.length, 1);
  assert.equal(st.active, 't1');
  assert.equal(st.tabs[0].url, 'http://127.0.0.1:9/page');

  // frame: the pane's live picture is JPEG bytes, like the desktop engine's capturePage().toJPEG().
  const jpeg = await engine.frame('c1', '', { width: 640 });
  assert.ok(Buffer.isBuffer(jpeg));
  assert.deepEqual(jpeg.subarray(0, 2), Buffer.from([0xff, 0xd8]));
  const shotCmd = mock.commands.find((c) => c.method === 'Page.captureScreenshot');
  assert.ok(shotCmd);
  assert.equal(shotCmd.params.format, 'jpeg');
  assert.ok(shotCmd.params.clip.scale <= 0.5, 'the width bound reaches the capture clip');

  // input: click, move, wheel, key and text become the right Input.* commands.
  assert.deepEqual(await engine.input('c1', '', { type: 'click', x: 5, y: 6 }), { ok: true });
  await engine.input('c1', '', { type: 'move', x: 7, y: 8 });
  await engine.input('c1', '', { type: 'wheel', x: 1, y: 2, deltaX: 0, deltaY: 120 });
  await engine.input('c1', '', { type: 'key', key: 'Enter' });
  await engine.input('c1', '', { type: 'text', text: 'hi' });
  const pressed = mock.inputs.find((i) => i.method === 'Input.dispatchMouseEvent' && i.params.type === 'mousePressed');
  assert.equal(pressed.params.x, 5);
  assert.equal(pressed.params.y, 6);
  assert.equal(pressed.params.button, 'left');
  const wheel = mock.inputs.find((i) => i.params.type === 'mouseWheel');
  assert.equal(wheel.params.deltaY, 120);
  const keyDown = mock.inputs.find((i) => i.method === 'Input.dispatchKeyEvent' && i.params.type === 'keyDown');
  assert.equal(keyDown.params.windowsVirtualKeyCode, 13);
  assert.equal(keyDown.params.text, '\r');
  const typed = mock.inputs.find((i) => i.method === 'Input.insertText');
  assert.equal(typed.params.text, 'hi');
  await assert.rejects(() => engine.input('c1', '', { type: 'nope' }), /Unknown input type/);

  // Acting by ref clicks the element's centre (the shared browserops logic).
  const clicked = await engine.op('c1', 'click', { ref: 'e1' });
  assert.match(clicked.text, /Clicked ref e1 \(mouse\)/);
  const refClick = mock.inputs.filter((i) => i.params.type === 'mousePressed').at(-1);
  assert.equal(refClick.params.x, 30);
  assert.equal(refClick.params.y, 20);

  // evaluate, extract and the legacy summary the pane's old view reads.
  const ev = await engine.op('c1', 'evaluate', { js: '1+1' });
  assert.match(ev.text, /42/);
  const legacy = await engine.legacyState('c1');
  assert.equal(legacy.engine, 'cdp');
  assert.equal(legacy.text, 'mock page text');
  assert.equal(legacy.tab, 't1');

  // navigate + back/forward through the navigation history.
  await engine.op('c1', 'navigate', { url: 'http://127.0.0.1:9/second' });
  assert.equal(engine.state('c1').tabs[0].url, 'http://127.0.0.1:9/second');
  const back = await engine.op('c1', 'back', {});
  assert.match(back.text, /Went back/);
  assert.equal(engine.state('c1').tabs[0].url, 'http://127.0.0.1:9/page');
  const fwd = await engine.op('c1', 'forward', {});
  assert.match(fwd.text, /Went forward/);

  // A second tab, focus and close.
  const second = await engine.op('c1', 'open', { url: 'http://127.0.0.1:9/other' });
  assert.equal(second.tab, 't2');
  assert.equal(engine.state('c1').tabs.length, 2);
  await engine.op('c1', 'focus', { tab: 't1' });
  assert.equal(engine.state('c1').active, 't1');
  await engine.op('c1', 'close', { tab: 't2' });
  assert.equal(engine.state('c1').tabs.length, 1);
  await waitFor(() => mock.commands.some((c) => c.method === 'Target.closeTarget'));

  // Refusals: non-http URLs and the app's own address never open.
  await assert.rejects(() => engine.op('c1', 'open', { url: 'file:///etc/passwd' }), /Only http/);
  engine.setAppBase('http://127.0.0.1:7777');
  await assert.rejects(() => engine.op('c1', 'open', { url: 'http://127.0.0.1:7777/api' }), /Comedy Harness itself/);
  await assert.rejects(() => engine.op('c1', 'pick', {}), /desktop app/);

  // dropChat closes its tabs; destroy kills the browser and removes the throwaway profile.
  engine.dropChat('c1');
  assert.deepEqual(engine.state('c1').tabs, []);
  engine.destroy();
  assert.equal(launchedChild.killed, true);
  assert.equal(engine.available(), false);
  const profileArg = launchedArgs.find((a) => a.startsWith('--user-data-dir='));
  assert.equal(fs.existsSync(profileArg.slice('--user-data-dir='.length)), false);
});

test('cdpbrowser: a real headless Edge/Chrome serves a frame and takes input (throwaway profile)', async (t) => {
  const exe = findBrowser();
  if (!exe) return t.skip('No Edge/Chrome/Chromium on this PC.');
  const page = http.createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end('<!doctype html><title>CDP Smoke</title><body style="margin:0"><button id="b" style="width:200px;height:60px" onclick="document.title=\'Clicked\'">Go</button></body>');
  });
  await new Promise((r) => page.listen(0, '127.0.0.1', r));
  cleanup.push(() => new Promise((r) => page.close(r)));
  const url = `http://127.0.0.1:${page.address().port}/`;
  const engine = createCdpBrowser({ profileRoot: path.join(tmp, 'real-profiles'), launchTimeoutMs: 30000 });
  cleanup.push(() => engine.destroy());
  try {
    await engine.op('smoke', 'open', { url });
  } catch (e) {
    return t.skip(`The headless browser would not start here: ${e.message}`);
  }
  try {
    const shot = await engine.frame('smoke', '', { width: 640 });
    assert.ok(shot.length > 500, 'a real JPEG of the page');
    assert.deepEqual(shot.subarray(0, 2), Buffer.from([0xff, 0xd8]));
    const title = await engine.op('smoke', 'evaluate', { js: 'document.title' });
    assert.match(title.text, /CDP Smoke/);
    await engine.input('smoke', '', { type: 'click', x: 50, y: 30 });
    await new Promise((r) => setTimeout(r, 400));
    const after = await engine.op('smoke', 'evaluate', { js: 'document.title' });
    assert.match(after.text, /Clicked/);
    const snap = await engine.op('smoke', 'snapshot', {});
    assert.match(snap.snapshot, /button "Go"/);
  } finally {
    engine.destroy();
  }
});

test('cdpbrowser: the server wires the engine into /api/browser/state, /cmd, /frame and /input', async (t) => {
  const exe = findBrowser();
  if (!exe) return t.skip('No Edge/Chrome/Chromium on this PC.');
  const page = http.createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end('<!doctype html><title>Route Smoke</title><body style="margin:0"><h1>hello</h1></body>');
  });
  await new Promise((r) => page.listen(0, '127.0.0.1', r));
  cleanup.push(() => new Promise((r) => page.close(r)));
  const pageUrl = `http://127.0.0.1:${page.address().port}/`;

  const port = await new Promise((resolve) => {
    const s = net.createServer();
    s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
  });
  const data = path.join(tmp, `srv-${port}`);
  const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
    env: {
      ...process.env, COMEDY_PORT: String(port), COMEDY_DATA: data, COMEDY_NO_REVEAL: '1', COMEDY_LSP_AUTO: '0',
      COMEDY_CODETOOLS_AUTO: '0', COMEDY_ENGINE_AUTO: '0', COMEDY_IDE_AUTO: '0', COMEDY_BRIDGE_AUTO: '0',
      COMEDY_WAKE_TASK: '0', COMEDY_PLAIN_KEYS: '1', COMEDY_SEARCH_SOURCES: 'off',
      COMEDY_NO_OLLAMA_START: '1', COMEDY_OBSIDIAN_DATA_BASE: path.join(tmp, 'obs'),
      COMEDY_POLICY_FILE: path.join(tmp, 'nopolicy.json'), COMEDY_MANAGED_DIR: path.join(tmp, 'nomanaged'),
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  cleanup.push(() => child.kill());
  // Killing the server on Windows does not kill its headless browser child: stop exactly the one it launched
  // (its throwaway profile carries the server's pid), never any other browser on this PC.
  cleanup.push(() => new Promise((resolve) => {
    const marker = `comedy-cdp-browser.*profile-${child.pid}-`;
    const ps = process.platform === 'win32'
      ? spawn('powershell.exe', ['-NoProfile', '-Command',
        `Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*comedy-cdp-browser*profile-${child.pid}-*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`],
      { windowsHide: true, stdio: 'ignore' })
      : spawn('pkill', ['-f', marker], { stdio: 'ignore' });
    ps.on('exit', resolve);
    ps.on('error', resolve);
  }));
  const base = `http://127.0.0.1:${port}`;
  const api = async (p, opts = {}) => {
    const res = await fetch(base + p, { ...opts, headers: { 'x-comedy': '1', 'content-type': 'application/json', ...(opts.headers || {}) } });
    const buf = Buffer.from(await res.arrayBuffer());
    let body = null; try { body = JSON.parse(buf.toString('utf8')); } catch { body = buf; }
    return { status: res.status, body, buf, type: res.headers.get('content-type') || '' };
  };
  await waitFor(async () => {
    if (child.exitCode !== null) throw new Error(`server exited early (${child.exitCode})`);
    try { return (await fetch(`${base}/api/info`, { headers: { 'x-comedy': '1' } })).status === 200; } catch { return false; }
  }, 40000);

  // The pane's state reports the engine available without the desktop app.
  const st = await api(`/api/browser/state?chat=smoke`);
  assert.equal(st.status, 200);
  assert.equal(st.body.available, true);
  assert.deepEqual(st.body.tabs, []);

  // open through the pane's command route, then the live picture and live input.
  const opened = await api('/api/browser/cmd', { method: 'POST', body: JSON.stringify({ chat: 'smoke', op: 'open', args: { url: pageUrl } }) });
  if (opened.status !== 200) return t.skip(`The headless browser would not start here: ${opened.body?.error || opened.status}`);
  assert.equal(opened.body.ok, true);
  const st2 = await api(`/api/browser/state?chat=smoke`);
  assert.equal(st2.body.tabs.length, 1);
  const tab = st2.body.active;

  const frame = await api(`/api/browser/frame?chat=smoke&tab=${tab}&w=640`);
  assert.equal(frame.status, 200);
  assert.match(frame.type, /image\/jpeg/);
  assert.deepEqual(frame.buf.subarray(0, 2), Buffer.from([0xff, 0xd8]));

  const input = await api('/api/browser/input', { method: 'POST', body: JSON.stringify({ chat: 'smoke', tab, type: 'move', x: 10, y: 10 }) });
  assert.equal(input.status, 200);
  assert.equal(input.body.ok, true);

  // The app's own address is still refused through the engine.
  const self = await api('/api/browser/cmd', { method: 'POST', body: JSON.stringify({ chat: 'smoke', op: 'open', args: { url: `${base}/` } }) });
  assert.equal(self.status, 400);
  assert.match(self.body.error, /Comedy Harness itself/);
});
