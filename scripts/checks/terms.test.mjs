// Checks for the Terms pane backend (Step 28): ANSI stripping and clean line tails, the server-side scrollback
// ring buffers (through a fake node-pty the module discovers in DATA/pty, and through the real pipe fallback),
// read-only recent() targeting, reload re-attach replay, the detached background PTY host (lib/ptyhost.mjs) on
// loopback with its token, and the server routes (/api/terms, /api/terms/recent, the read_terminal tool).
// Run: node --test scripts/checks/terms.test.mjs
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  stripAnsi, cleanTerminalLines, createInProcessTerms, createTerms,
  ensurePtyHost, probePtyHost, stopPtyHost, createPtyHostClient,
} from '../../lib/terms.js';
import { EXTRA_TOOL_DEFS, EXTRA_PLAN_TOOLS } from '../../public/extra-tools.js';
import { approvalDecision } from '../../public/approval.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-terms-'));
const servers = [];
after(async () => {
  for (const s of servers) { try { s.kill(); } catch { /* gone */ } }
  for (const d of ['ptyhost-data', 'srv-data']) { try { await stopPtyHost(path.join(tmp, d)); } catch { /* gone */ } }
  try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch { /* later */ }
});

async function waitFor(fn, timeout = 15000, interval = 100) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const v = await fn();
    if (v) return v;
    await new Promise((r) => setTimeout(r, interval));
  }
  throw new Error('timed out waiting for a condition');
}

// A fake node-pty the module finds through its own DATA/pty discovery (no download, no real ConPTY): the test
// feeds output and exits by hand, so the ring buffers and targeting are checked deterministically.
function installFakePty(dataDir) {
  const mod = path.join(dataDir, 'pty', 'node_modules', 'node-pty');
  fs.mkdirSync(mod, { recursive: true });
  fs.writeFileSync(path.join(mod, 'package.json'), JSON.stringify({ name: 'node-pty', version: '1.1.0', main: 'index.cjs' }));
  fs.writeFileSync(path.join(mod, 'index.cjs'), `
class FakePty {
  constructor(file, args, opts) {
    this.file = file; this.args = args; this.opts = opts;
    this.dataCbs = []; this.exitCbs = []; this.written = []; this.killed = false;
    this.cols = opts.cols; this.rows = opts.rows;
    (globalThis.__fakePtys ||= []).push(this);
  }
  onData(cb) { this.dataCbs.push(cb); }
  onExit(cb) { this.exitCbs.push(cb); }
  write(d) { this.written.push(String(d)); }
  resize(c, r) { this.cols = c; this.rows = r; }
  kill() { if (!this.killed) { this.killed = true; for (const cb of this.exitCbs) cb({ exitCode: 0 }); } }
  feed(d) { for (const cb of this.dataCbs) cb(d); }
  exit(code) { for (const cb of this.exitCbs) cb({ exitCode: code }); }
}
exports.spawn = (file, args, opts) => new FakePty(file, args, opts);
`);
}

// A tiny echo program for the pipe fallback and the PTY host: every stdin chunk comes back prefixed.
const ECHO_RUN = {
  file: process.execPath,
  args: ['-e', 'process.stdin.on("data", (d) => process.stdout.write("ECHO:" + d))'],
  name: 'Echo',
};

test('terms: stripAnsi removes CSI/OSC/DCS/charset noise, cleanTerminalLines handles \\r, \\b and caps', () => {
  assert.equal(stripAnsi('\x1b[32mgreen\x1b[0m plain'), 'green plain');
  assert.equal(stripAnsi('\x1b]0;window title\x07after'), 'after');
  assert.equal(stripAnsi('\x1b]8;;https://x\x1b\\link\x1b]8;;\x1b\\'), 'link');
  assert.equal(stripAnsi('\x1bPdevice\x1b\\rest'), 'rest');
  assert.equal(stripAnsi('\x1b(Btext'), 'text');
  assert.equal(stripAnsi('a\x07b\x00c'), 'abc');
  assert.equal(stripAnsi('keep\nlines\tand tabs'), 'keep\nlines\tand tabs');

  const r = cleanTerminalLines('progress 10%\rprogress 90%\r\ndone\n');
  assert.deepEqual(r.lines, ['progress 90%', 'done']);
  assert.equal(cleanTerminalLines('abc\b\bX\n').text, 'aX');
  assert.equal(cleanTerminalLines('one\r\ntwo\r\n').text, 'one\ntwo');
  assert.equal(cleanTerminalLines('a\n\n\n').text, 'a'); // trailing blanks dropped
  assert.equal(cleanTerminalLines('a\n\nb\n').text, 'a\n\nb'); // inner blank kept

  const many = Array.from({ length: 600 }, (_, i) => `line ${i}`).join('\n');
  const tail = cleanTerminalLines(many, { maxLines: 10 });
  assert.equal(tail.returnedLines, 10);
  assert.equal(tail.totalLines, 600);
  assert.equal(tail.truncated, true);
  assert.equal(tail.lines[9], 'line 599');
  const capped = cleanTerminalLines(many, { maxLines: 500, maxChars: 300 });
  assert.ok(capped.text.length <= 300);
  assert.equal(capped.truncated, true);
  assert.match(capped.text, /earlier output clipped/);
});

test('terms: ring buffers, recent() targeting, replay re-attach, write/resize/kill through a fake node-pty', async () => {
  const data = path.join(tmp, 'fake-pty-data');
  installFakePty(data);
  globalThis.__fakePtys = [];
  const terms = createInProcessTerms(data);

  const st = terms.status();
  assert.equal(st.pty, true);
  assert.equal(st.installed, true);
  assert.equal(st.version, '1.1.0');

  const proj = path.join(tmp, 'proj');
  fs.mkdirSync(proj, { recursive: true });
  const meta = terms.create({ cwd: proj, cols: 120, rows: 40, name: 'Build' });
  assert.equal(meta.kind, 'pty');
  assert.equal(meta.name, 'Build');
  assert.equal(meta.cols, 120);
  const pty = globalThis.__fakePtys.at(-1);
  assert.ok(pty);
  assert.equal(pty.opts.cwd, proj);

  // ANSI output lands in the ring cleaned; recent() is the read-only tail.
  pty.feed('\x1b[32mhello\x1b[0m\r\nworld\r\n');
  const r1 = terms.recent(meta.id);
  assert.equal(r1.ok, true);
  assert.equal(r1.text, 'hello\nworld');
  assert.equal(r1.totalLines, 2);
  const r2 = terms.recent(meta.id, { lines: 1 });
  assert.equal(r2.text, 'world');
  assert.equal(r2.truncated, true);
  const r3 = terms.recent(meta.id, { maxChars: 250 });
  assert.ok(r3.text.length <= 250);

  // The ring keeps at most 4000 cleaned lines.
  pty.feed(Array.from({ length: 4500 }, (_, i) => `l${i}`).join('\n') + '\n');
  const r4 = terms.recent(meta.id, { lines: 500 });
  assert.ok(r4.totalLines <= 4001, `ring overflowed: ${r4.totalLines}`);
  assert.equal(r4.lines.at(-1), 'l4499');
  assert.equal(r4.returnedLines, 500);

  // Targeting: by id, by name, by substring, and "latest" = most recently active running terminal.
  const meta2 = terms.create({ cwd: proj, name: 'Deploy' });
  const pty2 = globalThis.__fakePtys.at(-1);
  pty2.feed('deploy output\n');
  assert.equal(terms.recent('Deploy').id, meta2.id);
  assert.equal(terms.recent('dep').id, meta2.id);
  assert.equal(terms.recent(meta.id).id, meta.id);
  pty.feed('fresh activity\n');
  assert.equal(terms.recent('latest').id, meta.id);
  assert.equal(terms.recent('').id, meta.id);

  // Reload re-attach: subscribe replays the kept raw buffer first, then live data; unsubscribing stops it.
  const seen = [];
  const stop = terms.subscribe(meta.id, (m) => seen.push(m));
  assert.equal(seen[0].replay, true);
  assert.match(seen[0].data, /hello/);
  pty.feed('live chunk\n');
  assert.ok(seen.some((m) => m.type === 'data' && m.data === 'live chunk\n' && !m.replay));
  stop();
  pty.feed('after stop\n');
  assert.ok(!seen.some((m) => m.data === 'after stop\n'));

  // Writes and resizes reach the pty; kill stops it and removes it from the list.
  assert.equal(terms.write(meta.id, 'ls\r'), true);
  assert.ok(pty.written.includes('ls\r'));
  assert.equal(terms.resize(meta.id, 90, 25), true);
  assert.equal(pty.cols, 90);
  assert.equal(terms.kill(meta.id), true);
  assert.equal(pty.killed, true);
  assert.ok(!terms.list().some((t) => t.id === meta.id));
  assert.equal(terms.write(meta.id, 'x'), false);

  // An exited terminal keeps its scrollback readable, and reports its code.
  pty2.exit(3);
  const r5 = terms.recent(meta2.id);
  assert.equal(r5.exited, true);
  assert.equal(r5.code, 3);
  assert.match(r5.text, /deploy output/);

  // Empty and unknown targets are honest, never a throw.
  const fresh = createInProcessTerms(path.join(tmp, 'fake-pty-empty'));
  installFakePty(path.join(tmp, 'fake-pty-empty'));
  const empty = fresh.recent('');
  assert.equal(empty.empty, true);
  assert.equal(empty.ok, false);
  const missing = terms.recent('no-such-term');
  assert.equal(missing.notFound, true);
  assert.match(missing.error, /No terminal matches/);
  terms.stopAll();
  fresh.stopAll();
});

test('terms: the pipe fallback runs a real program and its output is readable (no node-pty needed)', async () => {
  const data = path.join(tmp, 'pipe-data');
  const terms = createInProcessTerms(data);
  assert.equal(terms.status().pty, false);
  const meta = terms.create({ cwd: tmp, run: ECHO_RUN });
  assert.equal(meta.kind, 'pipe');
  assert.equal(terms.write(meta.id, 'hello\r'), true);
  const r = await waitFor(() => {
    const x = terms.recent(meta.id);
    return x.text.includes('ECHO:hello') ? x : null;
  });
  assert.match(r.text, /ECHO:hello/);
  assert.match(r.text, /without a real terminal/); // the honest banner
  terms.kill(meta.id);
  terms.stopAll();
});

test('terms: the detached PTY host starts on loopback with a token, serves terminals, and shuts down cleanly', async () => {
  const data = path.join(tmp, 'ptyhost-data');
  const info = await ensurePtyHost(data);
  assert.ok(info.pid > 0);
  assert.ok(info.port > 0);
  assert.ok(info.token);
  assert.ok(await probePtyHost(data));

  // No token (or a wrong one) is refused; the right one is accepted.
  const raw = (path_, token) => new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: info.port, path: path_, headers: token ? { 'x-pty-token': token } : {} }, (res) => {
      let b = ''; res.on('data', (c) => { b += c; }); res.on('end', () => resolve({ status: res.statusCode, body: b }));
    });
    req.on('error', reject); req.end();
  });
  assert.equal((await raw('/health')).status, 403);
  assert.equal((await raw('/health', 'wrong')).status, 403);
  assert.equal((await raw('/health', info.token)).status, 200);

  const client = createPtyHostClient(info);
  assert.equal((await client.status()).pty, false);
  const meta = await client.create({ cwd: tmp, run: ECHO_RUN });
  assert.equal(meta.kind, 'pipe');
  assert.equal(await client.write(meta.id, 'ping\r'), true);
  const r = await waitFor(async () => {
    const x = await client.recent(meta.id, { lines: 50 });
    return x.text?.includes('ECHO:ping') ? x : null;
  });
  assert.match(r.text, /ECHO:ping/);
  assert.equal((await client.list()).length, 1);
  assert.equal((await client.recent('no-such')).notFound, true);
  assert.equal(await client.kill(meta.id), true);

  // The createTerms wrapper routes through the host when persistentHost is on, and back when off.
  const wrapped = createTerms(data, { persistentHost: true });
  assert.equal((await wrapped.status()).persistentHost, true);
  const m2 = await wrapped.create({ cwd: tmp, run: ECHO_RUN });
  await wrapped.write(m2.id, 'wrap\r');
  const r2 = await waitFor(async () => {
    const x = await wrapped.recent(m2.id);
    return x.text?.includes('ECHO:wrap') ? x : null;
  });
  assert.match(r2.text, /ECHO:wrap/);
  await wrapped.kill(m2.id);
  wrapped.setPersistentHost(false);
  assert.equal((await wrapped.status()).persistentHost, false);

  assert.equal(await stopPtyHost(data), true);
  await waitFor(async () => !(await probePtyHost(data)));
  assert.equal(fs.existsSync(path.join(data, 'pty-host.json')), false);
});

test('terms: server routes — /api/terms, /api/terms/recent, read_terminal approvals, and the persistentTerminals setting', async () => {
  const port = 7940 + Math.floor(Math.random() * 60);
  const data = path.join(tmp, 'srv-data');
  const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
    env: {
      ...process.env, COMEDY_PORT: String(port), COMEDY_DATA: data, COMEDY_NO_REVEAL: '1', COMEDY_LSP_AUTO: '0',
      COMEDY_NO_OLLAMA_START: '1', COMEDY_OBSIDIAN_DATA_BASE: path.join(tmp, 'obs'),
      COMEDY_POLICY_FILE: path.join(tmp, 'nopolicy.json'), COMEDY_MANAGED_DIR: path.join(tmp, 'nomanaged'),
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  servers.push(child);
  const base = `http://127.0.0.1:${port}`;
  const api = async (p, opts = {}) => {
    const res = await fetch(base + p, { ...opts, headers: { 'x-comedy': '1', 'content-type': 'application/json', ...(opts.headers || {}) } });
    const text = await res.text();
    let body = null; try { body = JSON.parse(text); } catch { body = text; }
    return { status: res.status, body };
  };
  try {
    await waitFor(async () => {
      try { return (await fetch(`${base}/api/info`, { headers: { 'x-comedy': '1' } })).status === 200; } catch { return false; }
    }, 25000);

    // Reads need the app header like every other route.
    assert.equal((await fetch(`${base}/api/terms`)).status, 403);
    const list0 = await api('/api/terms');
    assert.equal(list0.status, 200);
    assert.equal(list0.body.status.pty, false); // node-pty is not installed here; the pipe fallback serves
    assert.deepEqual(list0.body.terms, []);

    // recent() of nothing: an honest "no terminals" answer (404 is for a name that matches none of the open ones).
    const empty = await api('/api/terms/recent');
    assert.equal(empty.status, 200);
    assert.equal(empty.body.empty, true);
    assert.equal((await api('/api/terms/recent?id=nope')).body.empty, true);

    // read_terminal with no terminals: a friendly model-facing answer, no approval needed under reads.
    const rt0 = await api('/api/tools/read_terminal', { method: 'POST', body: JSON.stringify({ args: {}, preset: 'reads' }) });
    assert.equal(rt0.body.ok, true);
    assert.match(rt0.body.output, /No user terminals/);
    // Under the ask preset it asks first (it is a read like list_dir).
    const rtAsk = await api('/api/tools/read_terminal', { method: 'POST', body: JSON.stringify({ args: {}, preset: 'ask' }) });
    assert.equal(rtAsk.body.needsConfirmation, true);

    // A real pipe terminal through the routes: create, type a command, read its output back.
    const created = await api('/api/terms', { method: 'POST', body: JSON.stringify({ workspace: tmp }) });
    assert.equal(created.status, 200);
    const id = created.body.id;
    assert.equal(created.body.kind, 'pipe');
    const typed = await api('/api/terms/input', { method: 'POST', body: JSON.stringify({ id, data: "Write-Output 'ring-route-ok'\r" }) });
    assert.equal(typed.body.ok, true);
    const recent = await waitFor(async () => {
      const x = await api(`/api/terms/recent?id=${id}&lines=50`);
      return x.body?.text?.includes('ring-route-ok') ? x.body : null;
    }, 30000);
    assert.match(recent.text, /ring-route-ok/);

    const rt = await api('/api/tools/read_terminal', { method: 'POST', body: JSON.stringify({ args: { terminal: id, lines: 50 }, workspace: tmp, preset: 'reads' }) });
    assert.equal(rt.body.ok, true);
    assert.match(rt.body.output, /ring-route-ok/);
    assert.match(rt.body.output, new RegExp(`Terminal ${id}`));
    // With a terminal open, a name that matches none of them is a 404.
    assert.equal((await api('/api/terms/recent?id=nope')).status, 404);

    // The persistentTerminals setting starts the background host; turning it off stops it again.
    const on = await api('/api/settings', { method: 'PUT', body: JSON.stringify({ persistentTerminals: true }) });
    assert.equal(on.body.persistentTerminals, true);
    const stOn = await waitFor(async () => {
      const x = await api('/api/terms');
      return x.body?.status?.persistentHost ? x.body.status : null;
    }, 15000);
    assert.equal(stOn.persistentHost, true);
    assert.ok(await probePtyHost(data));
    const off = await api('/api/settings', { method: 'PUT', body: JSON.stringify({ persistentTerminals: false }) });
    assert.equal(off.body.persistentTerminals, false);
    await waitFor(async () => !(await probePtyHost(data)), 10000);
    const stOff = await api('/api/terms');
    assert.equal(stOff.body.status.persistentHost, false);

    assert.equal((await api('/api/terms/kill', { method: 'POST', body: JSON.stringify({ id }) })).body.ok, true);
  } finally {
    child.kill();
    try { await stopPtyHost(data); } catch { /* gone */ }
  }
});

test('terms: read_terminal is in the shared catalog, plan-safe, and read-only in the approval rules', () => {
  const def = EXTRA_TOOL_DEFS.find((t) => t.name === 'read_terminal');
  assert.ok(def, 'read_terminal definition exists for the app and the CLI');
  assert.match(def.description, /Read-only/);
  assert.ok(def.parameters.properties.terminal);
  assert.ok(def.parameters.properties.lines);
  assert.ok(EXTRA_PLAN_TOOLS.has('read_terminal'));
  const ctx = { preset: 'reads', externalFiles: 'ask', grants: [], inside: () => true };
  assert.equal(approvalDecision({ name: 'read_terminal', args: {} }, ctx), 'run');
  assert.equal(approvalDecision({ name: 'read_terminal', args: {} }, { ...ctx, preset: 'ask' }), 'ask');
  assert.equal(approvalDecision({ name: 'read_terminal', args: {} }, { ...ctx, preset: 'all' }), 'run');
});
