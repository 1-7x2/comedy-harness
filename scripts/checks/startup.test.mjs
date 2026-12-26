// The loading screen's checks (lib/startup.js) and their route (GET /api/startup): every code each check can give,
// the 4-second limit, a check that throws, the order the page hears about them, and both answers (JSON and NDJSON) on
// a throwaway server. Stand-in deps throughout; the server started at the end never starts Ollama or a model server.
// Run: node --test scripts/checks/startup.test.mjs
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createStartupChecks, CHECK_MS } from '../../lib/startup.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-startup-'));
const closers = [];
after(async () => {
  for (const c of closers) { try { c(); } catch { /* gone */ } }
  try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch { /* busy */ }
});

let seq = 0;
// Stand-in deps: a fresh data folder and chat folder, and every outside answer quiet (no model, no key, no update).
function deps(over = {}) {
  const dir = path.join(tmp, `d${++seq}`);
  const sessionsDir = path.join(dir, 'sessions');
  fs.mkdirSync(sessionsDir, { recursive: true });
  return {
    dataDir: dir,
    sessionsDir,
    readSettings: () => ({ exists: false }),
    ollamaModels: async () => 0,
    localModels: async () => ({ models: 0, starting: false }),
    cloudProviders: () => 0,
    git: () => true,
    mcpCount: () => 0,
    internetPolicy: () => 'on',
    checkInternet: async () => ({ online: true }),
    updateState: () => null,
    ...over,
  };
}
const byId = (r) => Object.fromEntries(r.checks.map((c) => [c.id, c]));
const mb = (n) => ({ bavail: n * 256, bsize: 4096 }); // statfs numbers for n MB free

test('all seven checks run and every field is there', async () => {
  const d = deps({
    readSettings: () => ({ exists: true, parsed: true }),
    ollamaModels: async () => 2,
    localModels: async () => ({ models: 1, starting: false }),
    cloudProviders: () => 1,
    mcpCount: () => 3,
    updateState: () => ({ state: 'current' }),
  });
  fs.writeFileSync(path.join(d.sessionsDir, 'one.json'), '{}');
  const r = await createStartupChecks(d).run();
  assert.equal(r.ok, true);
  assert.ok(Number.isFinite(r.ms) && r.ms >= 0);
  assert.deepEqual(r.checks.map((c) => c.id).sort(), ['chats', 'data', 'internet', 'models', 'settings', 'tools', 'update']);
  for (const c of r.checks) {
    assert.ok(['ok', 'warn', 'fail', 'skip'].includes(c.state), `${c.id}: ${c.state}`);
    assert.equal(typeof c.code, 'string', c.id);
    assert.equal(typeof c.ms, 'number', c.id);
    assert.equal(typeof c.data, 'object', c.id);
  }
  const c = byId(r);
  assert.equal(c.data.code, 'ok');
  assert.equal(c.settings.code, 'ok');
  assert.deepEqual(c.chats.data, { count: 1 });
  assert.deepEqual(c.models.data, { ollama: 2, local: 1, cloud: 1 });
  assert.deepEqual(c.tools.data, { git: true, mcp: 3 });
  assert.equal(c.internet.code, 'ok');
  assert.equal(c.update.code, 'ok');
  assert.deepEqual(fs.readdirSync(d.dataDir), ['sessions'], 'the data probe file is deleted again');
});

test('data: ok, readonly (a fail) and lowspace under 500 MB', async () => {
  const ok = await createStartupChecks(deps()).run();
  assert.equal(byId(ok).data.state, 'ok');
  assert.equal(byId(ok).data.code, 'ok');
  // a data folder that cannot be made: its parent is a file
  const blocker = path.join(tmp, 'a-file');
  fs.writeFileSync(blocker, 'x');
  const bad = await createStartupChecks(deps({ dataDir: path.join(blocker, 'data') })).run();
  assert.equal(byId(bad).data.state, 'fail');
  assert.equal(byId(bad).data.code, 'readonly');
  assert.equal(bad.ok, false, 'only a fail makes the whole run not ok');
  const low = await createStartupChecks(deps({ statfs: async () => mb(499) })).run();
  assert.equal(byId(low).data.state, 'warn');
  assert.equal(byId(low).data.code, 'lowspace');
  assert.deepEqual(byId(low).data.data, { freeMb: 499 });
  assert.equal(low.ok, true, 'a warning does not stop the app');
  const room = await createStartupChecks(deps({ statfs: async () => mb(500) })).run();
  assert.equal(byId(room).data.code, 'ok', '500 MB is not "under 500"');
});

test('settings: ok, fresh (no file yet) and broken (warn: the file is kept as it is)', async () => {
  const ok = await createStartupChecks(deps({ readSettings: () => ({ exists: true, parsed: true }) })).run();
  assert.equal(byId(ok).settings.state, 'ok');
  assert.equal(byId(ok).settings.code, 'ok');
  const fresh = await createStartupChecks(deps()).run();
  assert.equal(byId(fresh).settings.state, 'ok');
  assert.equal(byId(fresh).settings.code, 'fresh');
  const broken = await createStartupChecks(deps({ readSettings: () => ({ exists: true, parsed: false }) })).run();
  assert.equal(byId(broken).settings.state, 'warn');
  assert.equal(byId(broken).settings.code, 'broken');
  assert.deepEqual(byId(broken).settings.data, { kept: true });
});

test('chats: ok { count }, none, and unreadable { count }', async () => {
  const empty = await createStartupChecks(deps()).run();
  assert.equal(byId(empty).chats.state, 'ok');
  assert.equal(byId(empty).chats.code, 'none');
  assert.deepEqual(byId(empty).chats.data, { count: 0 });
  const d = deps();
  fs.writeFileSync(path.join(d.sessionsDir, 'a.json'), '{}');
  fs.writeFileSync(path.join(d.sessionsDir, 'b.json'), '{}');
  fs.writeFileSync(path.join(d.sessionsDir, 'not-a-chat.txt'), 'x');
  const ok = await createStartupChecks(d).run();
  assert.equal(byId(ok).chats.code, 'ok');
  assert.deepEqual(byId(ok).chats.data, { count: 2 });
  // one chat file that cannot be opened
  const bad = deps({ openChat: async (file) => { if (file.endsWith('bad.json')) throw new Error('locked'); return fsp.open(file, 'r'); } });
  fs.writeFileSync(path.join(bad.sessionsDir, 'good.json'), '{}');
  fs.writeFileSync(path.join(bad.sessionsDir, 'bad.json'), '{}');
  const un = await createStartupChecks(bad).run();
  assert.equal(byId(un).chats.state, 'warn');
  assert.equal(byId(un).chats.code, 'unreadable');
  assert.deepEqual(byId(un).chats.data, { count: 1 });
  // a chat the sidebar already parsed is not opened a second time
  let opens = 0;
  const known = deps({ knownChats: new Set(['good']), openChat: async (file) => { opens += 1; return fsp.open(file, 'r'); } });
  fs.writeFileSync(path.join(known.sessionsDir, 'good.json'), '{}');
  const k = await createStartupChecks(known).run();
  assert.equal(byId(k).chats.code, 'ok');
  assert.equal(opens, 0);
});

test('models: ok { ollama, local, cloud }, starting and nomodel', async () => {
  const none = await createStartupChecks(deps()).run();
  assert.equal(byId(none).models.state, 'warn');
  assert.equal(byId(none).models.code, 'nomodel');
  assert.deepEqual(byId(none).models.data, { ollama: 0, local: 0, cloud: 0 });
  const starting = await createStartupChecks(deps({ localModels: async () => ({ models: 0, starting: true }) })).run();
  assert.equal(byId(starting).models.state, 'warn');
  assert.equal(byId(starting).models.code, 'starting');
  const cloud = await createStartupChecks(deps({ cloudProviders: () => 2 })).run();
  assert.equal(byId(cloud).models.state, 'ok');
  assert.deepEqual(byId(cloud).models.data, { ollama: 0, local: 0, cloud: 2 });
  const local = await createStartupChecks(deps({ localModels: async () => ({ models: 3, starting: true }) })).run();
  assert.equal(byId(local).models.code, 'ok', 'a server that is starting does not hide the models that are there');
  assert.deepEqual(byId(local).models.data, { ollama: 0, local: 3, cloud: 0 });
  // a dead Ollama is 0 models, not a broken check
  const dead = await createStartupChecks(deps({ ollamaModels: async () => { throw new Error('ECONNREFUSED'); } })).run();
  assert.equal(byId(dead).models.code, 'nomodel');
});

test('tools: ok { git, mcp } and nogit', async () => {
  const ok = await createStartupChecks(deps({ mcpCount: () => 2 })).run();
  assert.equal(byId(ok).tools.state, 'ok');
  assert.equal(byId(ok).tools.code, 'ok');
  assert.deepEqual(byId(ok).tools.data, { git: true, mcp: 2 });
  const no = await createStartupChecks(deps({ git: () => false })).run();
  assert.equal(byId(no).tools.state, 'warn');
  assert.equal(byId(no).tools.code, 'nogit');
  assert.deepEqual(byId(no).tools.data, { git: false, mcp: 0 });
});

test('internet: ok, offline, and skip with the Internet policy off (no request)', async () => {
  const ok = await createStartupChecks(deps()).run();
  assert.equal(byId(ok).internet.state, 'ok');
  assert.equal(byId(ok).internet.code, 'ok');
  assert.deepEqual(byId(ok).internet.data, { policy: 'on' });
  const offline = await createStartupChecks(deps({ checkInternet: async () => ({ online: false }) })).run();
  assert.equal(byId(offline).internet.state, 'warn');
  assert.equal(byId(offline).internet.code, 'offline');
  let calls = 0;
  const off = await createStartupChecks(deps({ internetPolicy: () => 'off', checkInternet: async () => { calls += 1; return { online: true }; } })).run();
  assert.equal(byId(off).internet.state, 'skip');
  assert.equal(byId(off).internet.code, 'skip');
  assert.equal(calls, 0, 'nothing is asked with the internet off');
});

test('update: ok, available { version } and skip', async () => {
  const ok = await createStartupChecks(deps({ updateState: () => ({ state: 'current' }) })).run();
  assert.equal(byId(ok).update.code, 'ok');
  const avail = await createStartupChecks(deps({ updateState: () => ({ state: 'available', remote: { version: '2.3.4' } }) })).run();
  assert.equal(byId(avail).update.state, 'ok');
  assert.equal(byId(avail).update.code, 'available');
  assert.deepEqual(byId(avail).update.data, { version: '2.3.4' });
  for (const st of [null, { state: 'unknown' }, { state: 'off' }]) {
    const skip = await createStartupChecks(deps({ updateState: () => st })).run();
    assert.equal(byId(skip).update.state, 'skip', `update state ${st?.state}`);
    assert.equal(byId(skip).update.code, 'skip');
  }
});

test('a check that never ends is slow after 4 seconds and the others still answer', { timeout: 20000 }, async () => {
  const r = await createStartupChecks(deps({ checkInternet: () => new Promise(() => {}) })).run();
  const c = byId(r);
  assert.equal(c.internet.state, 'warn');
  assert.equal(c.internet.code, 'slow');
  assert.ok(c.internet.ms >= CHECK_MS - 50, `waited ${c.internet.ms} ms`);
  assert.equal(c.data.code, 'ok');
  assert.equal(r.ok, true);
  assert.equal(r.checks.length, 7);
});

test('a check that throws is a warning with code error, and the rest still answer', async () => {
  const d = deps();
  Object.defineProperty(d, 'sessionsDir', { get() { throw new Error('boom'); }, enumerable: true });
  const r = await createStartupChecks(d).run();
  const c = byId(r);
  assert.equal(c.chats.state, 'warn');
  assert.equal(c.chats.code, 'error');
  assert.deepEqual(c.chats.data, {});
  assert.equal(c.data.code, 'ok');
  assert.equal(r.ok, true);
});

test('onCheck hears the fast checks first, and a window that goes away stops the stream', async () => {
  const seen = [];
  const slow = deps({ checkInternet: async () => { await new Promise((r) => setTimeout(r, 300)); return { online: true }; } });
  const r = await createStartupChecks(slow).run({ onCheck: (c) => seen.push(c.id) });
  assert.deepEqual(seen, r.checks.map((c) => c.id), 'the stream and the result agree');
  assert.equal(seen.length, 7);
  assert.equal(seen.at(-1), 'internet', 'the slow check comes last');
  // abort after the first check: the rest still finish, but the page hears no more
  const early = [];
  const ac = new AbortController();
  const r2 = await createStartupChecks(deps({ checkInternet: async () => { await new Promise((r) => setTimeout(r, 150)); return { online: true }; } }))
    .run({ onCheck: (c) => { early.push(c.id); ac.abort(); }, signal: ac.signal });
  assert.equal(early.length, 1);
  assert.equal(r2.checks.length, 7);
});

const freePort = () => new Promise((resolve, reject) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); }); s.on('error', reject); });
const listening = (port) => new Promise((resolve) => {
  const s = net.connect({ host: '127.0.0.1', port });
  const done = (v) => { s.destroy(); resolve(v); };
  s.setTimeout(600, () => done(false));
  s.once('connect', () => done(true));
  s.once('error', () => done(false));
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const waitFor = async (fn, ms = 30000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(150)) if (await fn()) return true; return false; };

test('GET /api/startup answers as JSON and as NDJSON, and starts nothing', { timeout: 90000 }, async () => {
  const data = path.join(tmp, 'server-data');
  const sessions = path.join(data, 'sessions');
  fs.mkdirSync(sessions, { recursive: true });
  fs.writeFileSync(path.join(sessions, 'chat.json'), JSON.stringify({ id: 'chat', title: 'x', messages: [] }));
  const home = path.join(tmp, 'home');
  fs.mkdirSync(home, { recursive: true });
  const marker = path.join(tmp, 'engine-was-started.txt');
  const ollamaPort = await freePort();
  const enginePort = await freePort();
  fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({
    projectsSeeded: true, localEngineScan: false, updateCheck: false,
    ollamaUrl: `http://127.0.0.1:${ollamaPort}`,
    localEngines: [{ name: 'Stand-in', url: `http://127.0.0.1:${enginePort}`, start: { command: `echo started>"${marker}"` }, autoStart: true }],
  }));
  const port = 7785; // the port the checks use for throwaway servers
  const env = {
    ...process.env, COMEDY_DATA: data, COMEDY_PORT: String(port), COMEDY_OUTPUT_DIR: path.join(tmp, 'out'),
    COMEDY_OBSIDIAN_DATA_BASE: path.join(tmp, 'obs'), COMEDY_CODETOOLS_AUTO: '0', COMEDY_LSP_AUTO: '0',
    COMEDY_ENGINE_AUTO: '0', COMEDY_NO_OLLAMA_START: '1', COMEDY_IDE_AUTO: '0', COMEDY_PLAIN_KEYS: '1',
    COMEDY_NO_REVEAL: '1', USERPROFILE: home, HOME: home,
  };
  const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], { cwd: ROOT, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env });
  let err = '';
  child.stderr.on('data', (d) => { err += d; });
  closers.push(() => child.kill());
  const base = `http://127.0.0.1:${port}`;
  const H = { 'x-comedy': '1' };
  assert.ok(await waitFor(async () => { try { return (await fetch(`${base}/api/info`, { headers: H })).ok; } catch { return false; } }), `server did not start: ${err.slice(-800)}`);
  const a = await (await fetch(`${base}/api/startup`, { headers: H })).json();
  assert.equal(typeof a.ok, 'boolean');
  assert.equal(a.checks.length, 7);
  assert.deepEqual(a.checks.map((c) => c.id).sort(), ['chats', 'data', 'internet', 'models', 'settings', 'tools', 'update']);
  for (const c of a.checks) {
    assert.ok(['ok', 'warn', 'fail', 'skip'].includes(c.state), c.id);
    assert.equal(typeof c.code, 'string', c.id);
    assert.equal(typeof c.ms, 'number', c.id);
  }
  assert.equal(byId(a).chats.data.count, 1, 'the chat on disk is counted');
  assert.equal(byId(a).settings.code, 'ok');
  assert.equal(byId(a).update.code, 'skip', 'updateCheck is off');
  // the second window within 5 s gets the same run, not a second one
  const b = await (await fetch(`${base}/api/startup`, { headers: H })).json();
  assert.deepEqual(b, a);
  // NDJSON: every check as it ends, then done
  const res = await fetch(`${base}/api/startup?stream=1`, { headers: H });
  assert.match(res.headers.get('content-type') || '', /application\/x-ndjson/);
  const lines = (await res.text()).trim().split(/\r?\n/).map((l) => JSON.parse(l));
  const done = lines.at(-1);
  assert.equal(done.type, 'done');
  assert.equal(done.ok, a.ok);
  assert.equal(typeof done.ms, 'number');
  const streamed = lines.filter((l) => l.type === 'check');
  assert.deepEqual(streamed.map((c) => c.id).sort(), a.checks.map((c) => c.id).sort());
  // nothing was started by the checks: no Ollama, no saved model server
  assert.equal(fs.existsSync(marker), false, 'the saved model server was not started');
  assert.equal(await listening(ollamaPort), false, 'Ollama was not started');
  assert.equal(await listening(enginePort), false);
  assert.equal(child.exitCode, null);
});
