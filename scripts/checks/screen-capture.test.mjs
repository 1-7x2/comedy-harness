// screen_capture: a plain look at the screen whenever the model wants one, outside computer use, in every mode and on
// every surface that can see the screen (lib/computer/look.js, server.js, public/app.js, cli.js, lib/acp.js), asking
// the user every time. Everything here uses stand-ins: pretend helpers and connections, and COMEDY_SCREEN_CAPTURE=stub
// (a made-up picture) for the server and the CLI. The real screen is never captured and the real computer-use helper
// never runs. Run: node --test scripts/checks.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import http from 'node:http';
import readline from 'node:readline';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { screenCaptureWhere, takeScreenCapture, lookAtScreen } from '../../lib/computer/look.js';
import { startMacLook } from '../../lib/computer/backends/darwin.js';
import { startLinuxLook, createWaylandLook } from '../../lib/computer/backends/linux.js';
import { encodePng, decodePng, blank } from '../../lib/computer/imaging.js';
import { needsApproval, approvalDecision, asksEachTime } from '../../public/approval.js';
import { EXTRA_TOOL_DEFS, EXTRA_PLAN_TOOLS } from '../../public/extra-tools.js';
import { createAcpAgent, toolKind, toolTitle } from '../../lib/acp.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-screencap-'));
const children = [];
after(() => { for (const c of children) { try { c.kill(); } catch { /* gone */ } } try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { /* busy */ } });
const pngSize = (dataUrl) => { const img = decodePng(Buffer.from(String(dataUrl).replace(/^data:image\/png;base64,/, ''), 'base64')); return [img.width, img.height]; };
// The stand-ins every throwaway server or CLI here gets: nothing of the user's is touched or started.
const quietEnv = (home, data) => ({ ...process.env, USERPROFILE: home, HOME: home, COMEDY_DATA: data, COMEDY_LEGACY_DATA: '', COMEDY_EMBEDDED: '', COMEDY_PORT: '', COMEDY_SCREEN_CAPTURE: 'stub', COMEDY_ENGINE_AUTO: '0', COMEDY_CODETOOLS_AUTO: '0', COMEDY_LSP_AUTO: '0', COMEDY_NO_OLLAMA_START: '1', COMEDY_IDE_AUTO: '0', COMEDY_OBSIDIAN_DATA_BASE: path.join(tmp, 'obsidian'), COMEDY_OUTPUT_DIR: path.join(tmp, 'out') });

test('where a picture is taken: Windows by the helper, the desktop app by Electron, macOS and Linux by themselves', () => {
  const at = (platform, env = {}, electron = false) => screenCaptureWhere({ platform, env, electron }).how;
  assert.equal(at('win32'), 'helper');
  assert.equal(at('win32', {}, true), 'helper', 'Windows: the helper first, in the desktop app too');
  assert.equal(at('darwin', {}, true), 'electron');
  assert.equal(at('linux', { DISPLAY: ':0' }, true), 'electron');
  assert.equal(at('darwin'), 'mac', 'the browser version, the terminal and IDE sessions on a Mac');
  assert.equal(at('linux', { DISPLAY: ':0' }), 'x11');
  assert.equal(at('linux', { XDG_SESSION_TYPE: 'wayland', WAYLAND_DISPLAY: 'wayland-0' }), 'wayland');
  assert.equal(at('linux', { XDG_SESSION_TYPE: 'x11', DISPLAY: ':1' }), 'x11');
  assert.equal(at('linux', {}), '', 'a Linux server with no display has no screen to see');
  assert.match(screenCaptureWhere({ platform: 'linux', env: {}, electron: false }).why, /no display/);
  assert.equal(at('freebsd'), '');
  assert.match(screenCaptureWhere({ platform: 'freebsd', env: {}, electron: false }).why, /Windows, macOS and Linux/);
  assert.equal(at('linux', { COMEDY_SCREEN_CAPTURE: 'stub' }), 'stub', 'the checks never see the real screen');
});

test('the picture: helper, then the desktop app, then a look of its own; a clear error where there is no screen', async () => {
  const calls = [];
  const shot = (tag) => ({ image: `data:image/png;base64,${tag}`, width: 10, height: 5, displays: 1 });
  const helper = async () => ({ screenshotOnly: async (a) => { calls.push(['helper', a]); return shot('h'); } });
  const brokenHelper = async () => ({ screenshotOnly: async () => { throw new Error('csc.exe is missing'); } });
  const electron = async (a) => { calls.push(['electron', a]); return shot('e'); };
  const look = async (a) => { calls.push(['look', a]); return shot('l'); };
  const r1 = await takeScreenCapture({ display: 1, chatId: 'c1', platform: 'win32', env: {}, electron: null, helper, look });
  assert.equal(r1.how, 'helper');
  assert.deepEqual(calls.shift(), ['helper', { display: 1, chatId: 'c1' }]);
  const r2 = await takeScreenCapture({ platform: 'win32', env: {}, electron, helper: brokenHelper, look });
  assert.equal(r2.how, 'electron', 'the desktop app captures when the helper cannot start');
  assert.deepEqual(calls.shift(), ['electron', { display: 0, hideApp: true }]);
  await assert.rejects(takeScreenCapture({ platform: 'win32', env: {}, electron: null, helper: brokenHelper, look }), /csc\.exe is missing/, 'the browser version on Windows says what went wrong');
  assert.equal((await takeScreenCapture({ platform: 'darwin', env: {}, electron, helper, look })).how, 'electron');
  calls.length = 0;
  const r3 = await takeScreenCapture({ display: 2, platform: 'darwin', env: {}, electron: null, helper, look });
  assert.equal(r3.how, 'mac');
  assert.deepEqual(calls.shift(), ['look', { display: 2, how: 'mac', env: {} }]);
  assert.equal((await takeScreenCapture({ platform: 'linux', env: { WAYLAND_DISPLAY: 'w-0' }, electron: null, helper, look })).how, 'wayland');
  await assert.rejects(takeScreenCapture({ platform: 'linux', env: {}, electron: null, helper, look }), /no display/);
  assert.equal(calls.filter((c) => c[0] === 'helper').length, 0, 'the helper is only for Windows');
  const stub = await takeScreenCapture({ platform: 'linux', env: { COMEDY_SCREEN_CAPTURE: 'stub' }, electron: null, helper, look });
  assert.equal(stub.how, 'stub');
  assert.deepEqual(pngSize(stub.image), [64, 40]);
});

test('a look of its own: the chosen screen at most 1280×800, the pointer drawn in, the native part closed', async () => {
  let closed = 0;
  const grabs = [];
  const native = {
    id: 'pretend',
    screens: async () => [{ x: 0, y: 0, width: 1920, height: 1080 }, { x: 1920, y: 0, width: 2560, height: 1600 }],
    grab: async (box) => { grabs.push(box); return blank(box.width, box.height, [30, 60, 90]); },
    cursor: async () => ({ x: 100, y: 100 }),
    close: async () => { closed++; },
  };
  const start = async () => native;
  const a = await lookAtScreen({ how: 'x11', start });
  assert.deepEqual([a.width, a.height, a.displays], [1280, 720, 2]);
  assert.deepEqual(pngSize(a.image), [1280, 720]);
  assert.deepEqual(grabs.pop(), { x: 0, y: 0, width: 1920, height: 1080 });
  const b = await lookAtScreen({ how: 'x11', display: 1, start });
  assert.deepEqual([b.width, b.height], [1280, 800]);
  assert.deepEqual(grabs.pop(), { x: 1920, y: 0, width: 2560, height: 1600 });
  await lookAtScreen({ how: 'x11', display: 9, start });
  assert.equal(grabs.pop().x, 1920, 'a screen past the last is the last');
  assert.equal(closed, 3, 'closed after every picture');
  native.grab = async () => { throw new Error('grab failed'); };
  await assert.rejects(lookAtScreen({ how: 'x11', start }), /grab failed/);
  assert.equal(closed, 4, 'closed after a failure too');
  native.screens = async () => [];
  await assert.rejects(lookAtScreen({ how: 'x11', start }), /No display found/);
});

// A pretend macOS helper: perms says what is allowed; request_screen may switch Screen Recording on.
function macHelper({ screen = true, grantsOnRequest = false, accessibility = false } = {}) {
  const h = { calls: [], closed: false, pid: 4242 };
  h.call = async (cmd) => {
    h.calls.push(cmd);
    if (cmd === 'perms') return { accessibility, screen };
    if (cmd === 'request_screen') { if (grantsOnRequest) screen = true; return { accessibility, screen }; }
    if (cmd === 'request_perms') throw new Error('a picture must not ask for Accessibility');
    if (cmd === 'screens') return { screens: [{ index: 0, name: 'Built-in', primary: true, x: 0, y: 0, width: 1440, height: 900, workArea: { x: 0, y: 25, width: 1440, height: 875 }, scale: 2 }] };
    if (cmd === 'cursor') return { x: 20, y: 30 };
    throw new Error(`unexpected ${cmd}`);
  };
  h.close = async () => { h.closed = true; };
  return h;
}

test('macOS without the desktop app: Screen Recording only (not Accessibility), and a clear way to switch it on', async () => {
  const panes = [];
  const runs = [];
  // screencapture stand-in: writes a Retina-sized picture where it was told to
  const run = async (cmd, args) => { runs.push([cmd, args]); fs.writeFileSync(args[args.length - 1], encodePng(blank(2880, 1800, [200, 200, 200]))); return ''; };
  const ok = macHelper({ screen: true, accessibility: false });
  const native = await startMacLook({ start: async () => ok, run, openPane: (u) => panes.push(u) });
  assert.deepEqual(ok.calls, ['perms'], 'nothing asked for when Screen Recording is on, even without Accessibility');
  const pic = await lookAtScreen({ how: 'mac', start: async () => native });
  assert.deepEqual([pic.width, pic.height], [1280, 800]);
  assert.equal(runs[0][0], '/usr/sbin/screencapture');
  assert.ok(runs[0][1].includes('-x'), 'no camera sound');
  assert.ok(ok.closed, 'the helper is closed after the picture');
  assert.equal(panes.length, 0);

  const granted = macHelper({ screen: false, grantsOnRequest: true });
  await startMacLook({ start: async () => granted, run, openPane: (u) => panes.push(u) });
  assert.deepEqual(granted.calls, ['perms', 'request_screen']);
  assert.equal(panes.length, 0);

  const no = macHelper({ screen: false });
  await assert.rejects(startMacLook({ start: async () => no, run, openPane: (u) => panes.push(u) }), (e) => {
    assert.match(e.message, /Screen Recording/);
    assert.doesNotMatch(e.message, /Accessibility/);
    assert.equal(e.code, 'COMPUTER_PERMISSION');
    return true;
  });
  assert.ok(no.closed, 'the helper is closed when the picture cannot be taken');
  assert.match(panes[0], /Privacy_ScreenCapture/, 'System Settings opens at Screen Recording');
  const jxa = fs.readFileSync(path.join(ROOT, 'lib', 'computer', 'mac-helper.jxa'), 'utf8');
  assert.match(jxa, /case 'request_screen'/, 'the macOS helper answers request_screen');
});

test('Linux without the desktop app: X11 needs no XTEST; Wayland uses the Screenshot portal alone; no display says so', async () => {
  await assert.rejects(startLinuxLook({ env: {} }), /No desktop session found/);
  let xClosed = false;
  const fakeX = { root: 1, screen: { width: 1600, height: 900 }, xineramaScreens: async () => [], getProperty: async () => null, cardinals: () => [], getImage: async (x, y, w, h) => blank(w, h, [1, 2, 3]), queryPointer: async () => ({ x: 4, y: 5 }), queryExtension: async () => { throw new Error('a picture must not need XTEST'); }, close: () => { xClosed = true; } };
  let display = '';
  const x = await lookAtScreen({ how: 'x11', env: { DISPLAY: ':7' }, start: () => startLinuxLook({ env: { DISPLAY: ':7' }, connectX: async (o) => { display = o.display; return fakeX; } }) });
  assert.equal(display, ':7');
  assert.deepEqual([x.width, x.height, x.displays], [1280, 720, 1]);
  assert.ok(xClosed);

  let shots = 0; let portalClosed = false; let busAt = '';
  const portal = { desktop: async () => { shots++; return blank(3840, 1080, [9, 9, 9]); }, close: () => { portalClosed = true; } };
  const env = { XDG_SESSION_TYPE: 'wayland', WAYLAND_DISPLAY: 'wayland-0', DBUS_SESSION_BUS_ADDRESS: 'unix:path=/run/user/1000/bus' };
  const w = await lookAtScreen({ how: 'wayland', env, start: () => startLinuxLook({ env, connectDbus: async (o) => { busAt = o.address; return {}; }, portalFor: () => portal }) });
  assert.equal(busAt, env.DBUS_SESSION_BUS_ADDRESS);
  assert.equal(shots, 1, 'the portal is asked once for the picture');
  assert.equal(w.whole, true, 'Wayland gives the whole desktop as one picture');
  assert.deepEqual([w.width, w.height, w.displays], [1280, 360, 1]);
  assert.ok(portalClosed);
  const look = createWaylandLook({ desktop: async () => blank(100, 50), close() {} });
  assert.deepEqual((await look.grab({ x: 10, y: 10, width: 20, height: 5 })).width, 20);
  await assert.rejects(look.cursor(), /pointer/);
});

test('one definition for the app and the CLI; Plan mode may use it; every capture asks, Turbo once per chat', () => {
  const def = EXTRA_TOOL_DEFS.find((t) => t.name === 'screen_capture');
  assert.ok(def, 'screen_capture is in EXTRA_TOOL_DEFS (the app and the CLI)');
  assert.doesNotMatch(def.description, /desktop app only/);
  assert.match(def.description, /asked every time/);
  assert.equal(def.parameters.properties.display.type, 'number');
  assert.ok(EXTRA_PLAN_TOOLS.has('screen_capture'), 'it only looks, so Plan mode has it');
  const ctx = (preset, grants = []) => ({ preset, grants, inside: () => true });
  for (const p of ['ask', 'reads', 'workspace', 'sandbox', 'auto']) {
    assert.equal(needsApproval({ name: 'screen_capture', args: {} }, ctx(p)), true, p);
    assert.equal(needsApproval({ name: 'screen_capture', args: {} }, ctx(p, ['screen_capture'])), true, `${p}: "Always allow" does not cover it`);
    assert.equal(asksEachTime('screen_capture', p), true, p);
  }
  assert.equal(needsApproval({ name: 'screen_capture', args: {} }, ctx('all')), true, 'Turbo asks the first time');
  assert.equal(needsApproval({ name: 'screen_capture', args: {} }, ctx('all', ['screen_capture'])), false, 'then "Always allow in this chat" covers the chat');
  assert.equal(asksEachTime('screen_capture', 'all'), false);
  assert.equal(asksEachTime('computer', 'ask'), false);
  assert.equal(approvalDecision({ name: 'screen_capture', args: {} }, ctx('auto')), 'ask', 'the user decides, not the safety check');
  assert.equal(approvalDecision({ name: 'screen_capture', args: {} }, ctx('dontask')), 'deny');
});

test('the app offers it in every mode wherever the server can see the screen, the browser version too', () => {
  const app = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
  const cat = app.slice(app.indexOf('function toolCatalog('), app.indexOf('// What an agent turn starts with'));
  const chat = cat.slice(cat.indexOf("s.mode === 'chat' ? ["), cat.indexOf(": s.mode === 'plan'"));
  assert.match(chat, /'computer', 'screen_capture'/, 'Chat mode has it next to computer');
  assert.match(cat, /\.\.\.EXTRA_PLAN_NAMES/, 'Plan mode gets it with the tools that only look');
  assert.match(cat, /\.\.\.EXTRA_TOOL_NAMES/, 'Agent, Goal and Boost get it with the shared tools');
  assert.doesNotMatch(app, /window\.comedyDesktop \? \['screen_capture'\]/, 'no longer the desktop app only');
  assert.match(cat, /if \(!screenVisible\(\)\) names = names\.filter\(\(n\) => n !== 'screen_capture'\)/);
  assert.match(app, /const screenVisible = \(\) => !!window\.comedyDesktop \|\| !!state\.info\?\.screenCapture;/, 'the browser version asks the server (/api/info)');
  const guard = app.slice(app.indexOf("(s.mode === 'chat' && !WEB_TOOLS.includes(tc.name)"));
  assert.match(guard.slice(0, 400), /'computer', 'screen_capture'/, 'a call in Chat mode is not refused');
  assert.equal((app.match(/screen_capture: \{ description:/g) || []).length, 0, 'the definition lives in public/extra-tools.js');
});

test('IDE sessions over ACP: a look is a read, and a capture outside Turbo has no "Always allow"', async () => {
  assert.equal(toolKind('screen_capture'), 'read');
  assert.equal(toolTitle('screen_capture', {}), 'Look at the screen');
  assert.equal(toolTitle('screen_capture', { display: 1 }), 'Look at screen 2');
  const answers = [];
  const spawnImpl = (cmd, args) => {
    const child = new EventEmitter();
    child.stdin = new PassThrough(); child.stdout = new PassThrough(); child.stderr = new PassThrough();
    child.kill = () => child.emit('exit', 0);
    const out = (ev) => child.stdout.write(`${JSON.stringify(ev)}\n`);
    setImmediate(() => out({ type: 'system', subtype: 'init', session_id: 'chat-sc' }));
    let n = 0;
    readline.createInterface({ input: child.stdin }).on('line', (l) => {
      const msg = JSON.parse(l);
      if (msg.type === 'user') {
        out({ type: 'tool_use', id: 't1', name: 'screen_capture', input: {} });
        out({ type: 'permission_request', id: 'p1', tool_name: 'screen_capture', input: {}, reason: 'SEES YOUR SCREEN', each_time: true });
      }
      if (msg.type === 'permission_response') {
        answers.push(msg.behavior);
        if (++n === 1) { out({ type: 'tool_use', id: 't2', name: 'screen_capture', input: {} }); out({ type: 'permission_request', id: 'p2', tool_name: 'screen_capture', input: {}, each_time: true }); return; }
        out({ type: 'tool_result', id: 't2', name: 'screen_capture', ok: true, output: 'Screenshot of the screen' });
        out({ type: 'assistant', text: 'Seen.' });
        out({ type: 'result', subtype: 'turn', result: 'Seen.' });
      }
    });
    return child;
  };
  const sent = []; const waiters = [];
  const agent = createAcpAgent({ cliPath: 'cli.js', nodePath: 'node', log: () => {}, dataDir: '', listModels: async () => ({ models: [] }), spawnImpl, send: (m) => { sent.push(m); for (const w of [...waiters]) if (w.test(m)) { waiters.splice(waiters.indexOf(w), 1); w.resolve(m); } } });
  let id = 0;
  const waitFor = (fn) => { const hit = sent.find(fn); return hit ? Promise.resolve(hit) : new Promise((resolve) => waiters.push({ test: fn, resolve })); };
  const call = (method, params) => { const i = ++id; agent.handle(JSON.stringify({ jsonrpc: '2.0', id: i, method, params })); return waitFor((m) => m.id === i && !m.method); };
  await call('initialize', { protocolVersion: 1 });
  await call('session/new', { cwd: tmp, mcpServers: [] });
  agent.sessions.get('chat-sc').always.add('screen_capture'); // an "Always allow" from a Turbo turn before
  const done = call('session/prompt', { sessionId: 'chat-sc', prompt: [{ type: 'text', text: 'look at my screen' }] });
  const ask1 = await waitFor((m) => m.method === 'session/request_permission');
  assert.equal(ask1.params.toolCall.kind, 'read');
  assert.deepEqual(ask1.params.options.map((o) => o.kind), ['allow_once', 'reject_once'], 'no "Always allow" for a capture that asks every time');
  agent.handle(JSON.stringify({ jsonrpc: '2.0', id: ask1.id, result: { outcome: { outcome: 'selected', optionId: 'allow-always' } } })); // a client that sends it anyway
  const ask2 = await waitFor((m) => m.method === 'session/request_permission' && m.id !== ask1.id);
  assert.ok(ask2, 'the next capture asks again, an earlier "Always allow" notwithstanding');
  agent.handle(JSON.stringify({ jsonrpc: '2.0', id: ask2.id, result: { outcome: { outcome: 'selected', optionId: 'reject-once' } } }));
  assert.deepEqual((await done).result, { stopReason: 'end_turn' });
  assert.deepEqual(answers, ['allow', 'deny']);
});

const freePort = () => new Promise((resolve, reject) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); }); s.on('error', reject); });

test('the browser version: /api/info says the screen can be seen, and the server asks before every capture', { timeout: 60000 }, async () => {
  const port = await freePort();
  const home = path.join(tmp, 'srv-home'); const data = path.join(tmp, 'srv-data');
  fs.mkdirSync(home, { recursive: true });
  const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], { cwd: ROOT, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...quietEnv(home, data), COMEDY_PORT: String(port), COMEDY_PLAIN_KEYS: '1' } });
  children.push(child);
  const base = `http://127.0.0.1:${port}`;
  const H = { 'x-comedy': '1', 'content-type': 'application/json' };
  let info = null;
  for (const end = Date.now() + 30000; Date.now() < end && !info;) {
    try { const r = await fetch(`${base}/api/info`, { headers: H }); if (r.ok) info = await r.json(); } catch { /* not yet */ }
    if (!info) await new Promise((r) => setTimeout(r, 150));
  }
  assert.ok(info, 'the server started');
  assert.equal(info.screenCapture, true);
  const ws = path.join(tmp, 'srv-ws'); fs.mkdirSync(ws, { recursive: true });
  const tool = async (body) => (await fetch(`${base}/api/tools/screen_capture`, { method: 'POST', headers: H, body: JSON.stringify({ args: {}, workspace: ws, sessionId: 'shotchat', ...body }) })).json();
  for (const preset of ['ask', 'workspace', 'all']) {
    const r = await tool({ preset, mode: 'chat' });
    assert.equal(r.needsConfirmation, true, `${preset}: asked first`);
  }
  assert.equal((await tool({ preset: 'workspace', mode: 'plan', grants: ['screen_capture'] })).needsConfirmation, true, 'outside Turbo a grant does not cover it');
  const shot = await tool({ preset: 'all', mode: 'chat', grants: ['screen_capture'] }); // Turbo, after "Always allow in this chat"
  assert.equal(shot.ok, true, shot.output);
  assert.match(shot.output, /^Screenshot of the screen \(64×40\)/);
  assert.match(shot.output, /runs in a browser or a terminal here/, 'the browser version says its page may be in the picture');
  assert.match(shot.meta.image, /^data:image\/png;base64,/);
  assert.equal(shot.meta.media[0].kind, 'image');
  assert.ok(fs.readdirSync(path.join(data, 'screenshots', 'shotchat')).some((f) => f.endsWith('.png')), 'kept for the picture card in Comedy Harness\'s own data');
});

test('the terminal and IDE sessions: Chat mode offers it, Plan mode takes it by name, every capture asks', { timeout: 120000 }, async () => {
  const home = path.join(tmp, 'cli-home'); const data = path.join(tmp, 'cli-data'); const ws = path.join(tmp, 'cli-ws');
  for (const d of [home, data, ws]) fs.mkdirSync(d, { recursive: true });
  const requests = [];
  // A model that looks at the screen when asked to, then says it is done.
  const mock = http.createServer((req, res) => {
    let body = '';
    req.on('data', (d) => { body += d; });
    req.on('end', () => {
      if (req.url === '/api/tags') { res.end(JSON.stringify({ models: [{ name: 'mock-model' }] })); return; }
      if (req.url === '/api/show') { res.end(JSON.stringify({ capabilities: ['completion', 'tools'] })); return; }
      if (req.url !== '/api/chat') { res.statusCode = 404; res.end('{}'); return; }
      const j = JSON.parse(body || '{}');
      requests.push(j);
      const last = (j.messages || [])[j.messages.length - 1] || {};
      const text = typeof last.content === 'string' ? last.content : JSON.stringify(last.content || '');
      const msg = last.role !== 'tool' && /look at the screen please/.test(text)
        ? { role: 'assistant', content: '', tool_calls: [{ function: { name: 'screen_capture', arguments: {} } }] }
        : { role: 'assistant', content: 'Done.' };
      res.setHeader('content-type', 'application/x-ndjson');
      res.end(`${JSON.stringify({ message: msg, done: false })}\n${JSON.stringify({ done: true, prompt_eval_count: 10, eval_count: 10 })}\n`);
    });
  });
  await new Promise((r) => mock.listen(0, '127.0.0.1', r));
  fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ ollamaUrl: `http://127.0.0.1:${mock.address().port}` }));
  try {
    const child = spawn(process.execPath, [path.join(ROOT, 'cli.js'), 'run', '--input-format', 'stream-json', '--output-format', 'stream-json', '--permission-prompt-tool', 'stdio', '--mode', 'chat', '--model', 'ollama:mock-model', '--perm', 'workspace', '--no-save', '--max-turns', '4', '-C', ws], { env: quietEnv(home, data), stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    children.push(child);
    const events = []; const waiters = [];
    readline.createInterface({ input: child.stdout }).on('line', (l) => {
      let ev; try { ev = JSON.parse(l); } catch { return; }
      events.push(ev);
      for (const w of [...waiters]) if (w.test(ev)) { waiters.splice(waiters.indexOf(w), 1); w.resolve(ev); }
    });
    let err = ''; child.stderr.on('data', (d) => { err += d; });
    const waitFor = (fn, ms = 60000) => { const hit = events.find(fn); if (hit) return Promise.resolve(hit); return new Promise((resolve, reject) => { const t = setTimeout(() => reject(new Error(`timed out; stderr:\n${err.slice(-1500)}\nevents:\n${events.map((e) => e.type + (e.subtype ? `/${e.subtype}` : '')).join(' ')}`)), ms); waiters.push({ test: fn, resolve: (v) => { clearTimeout(t); resolve(v); } }); }); };
    const send = (o) => child.stdin.write(`${JSON.stringify(o)}\n`);
    await waitFor((e) => e.type === 'system' && e.subtype === 'init');

    // Chat mode: offered in the request, asked (with no "Always allow" for an IDE), allowed, seen.
    send({ type: 'user', message: { role: 'user', content: 'look at the screen please' } });
    const ask = await waitFor((e) => e.type === 'permission_request' && e.tool_name === 'screen_capture');
    assert.equal(ask.each_time, true, 'outside Turbo the yes covers this capture only');
    assert.equal(ask.reason, 'SEES YOUR SCREEN');
    assert.ok((requests[0].tools || []).some((t) => t.function?.name === 'screen_capture'), 'Chat mode offers screen_capture');
    send({ type: 'permission_response', id: ask.id, behavior: 'allow' });
    const res = await waitFor((e) => e.type === 'tool_result' && e.name === 'screen_capture');
    assert.equal(res.ok, true, res.output);
    assert.match(res.output, /^Screenshot of the screen \(64×40\)/);
    await waitFor((e) => e.type === 'result' && e.subtype === 'turn');
    const shots = path.join(data, 'screenshots');
    assert.ok(fs.existsSync(shots) && fs.readdirSync(shots).some((c) => fs.readdirSync(path.join(shots, c)).some((f) => f.endsWith('.png'))), 'the picture is kept for the chat');

    // Plan mode: called by name, asked again, refused: nothing is taken.
    send({ type: 'control', subtype: 'set_mode', mode: 'plan' });
    await waitFor((e) => e.type === 'system' && e.subtype === 'mode' && e.mode === 'plan');
    send({ type: 'user', message: { role: 'user', content: 'look at the screen please' } });
    const ask2 = await waitFor((e) => e.type === 'permission_request' && e.tool_name === 'screen_capture' && e.id !== ask.id);
    send({ type: 'permission_response', id: ask2.id, behavior: 'deny' });
    const res2 = await waitFor((e) => e.type === 'tool_result' && e.name === 'screen_capture' && e !== res);
    assert.equal(res2.ok, false);
    assert.match(res2.output, /Denied by user/);
    assert.doesNotMatch(res2.output, /not available in plan mode/);
    await waitFor((e) => e.type === 'result' && e.subtype === 'turn' && events.indexOf(e) > events.indexOf(res2));
    child.stdin.end();
  } finally {
    mock.close();
  }
});
