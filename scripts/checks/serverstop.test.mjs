// The Stop button of Model Servers on This PC (2026-12-22, lib/serverstop.js and POST /api/local-engines/stop): small
// stand-in servers started and stopped for real, and what must never be ended (Docker, WSL, LM Studio's window,
// Comedy Harness itself) with stand-in programs. Nothing on this PC is asked about but the stand-ins.
// Run: node --test scripts/checks/serverstop.test.mjs
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { stopServer, pidsAt, holdsForOthers, STOP_ERRORS } from '../../lib/serverstop.js';
import { listening, startServer, startStatus, clearStartStatus, watchStarts } from '../../lib/serverstart.js';
import { createModelRoutes } from '../../lib/routes/models.js';
import { createEngineKeeper } from '../../lib/enginestop.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-serverstop-'));
const started = [];
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
after(() => { for (const p of started) if (alive(p)) { try { process.kill(p, 'SIGKILL'); } catch { /* gone */ } } try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* busy */ } });
const freePort = () => new Promise((ok) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); }); });
const until = async (fn, ms = 15000) => { for (const end = Date.now() + ms; Date.now() < end;) { const v = await fn(); if (v) return v; await new Promise((r) => setTimeout(r, 100)); } return false; };

// A server with a runner of its own, as llama.cpp and vLLM have one: "server.mjs <port> <file for the pids> [delay]".
const script = path.join(tmp, 'server.mjs');
fs.writeFileSync(script, `import http from 'node:http'; import fs from 'node:fs'; import { spawn } from 'node:child_process';
const [port, file, delay = 0] = process.argv.slice(2);
const runner = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
fs.writeFileSync(file, JSON.stringify([process.pid, runner.pid]));
setTimeout(() => http.createServer((q, s) => s.end('{}')).listen(Number(port), '127.0.0.1'), Number(delay));
`);
const pidsIn = (file) => { try { const p = JSON.parse(fs.readFileSync(file, 'utf8')); started.push(...p); return p; } catch { return null; } };

test('Stop ends the server that answers there, and the runner it started', async () => {
  const port = await freePort(); const file = path.join(tmp, 'a.json'); const url = `http://127.0.0.1:${port}/v1`;
  spawn(process.execPath, [script, String(port), file], { stdio: 'ignore', windowsHide: true, detached: process.platform !== 'win32' }).unref();
  assert.ok(await until(() => listening(url)));
  const pids = pidsIn(file);
  assert.deepEqual(await pidsAt(url), [pids[0]]);
  assert.deepEqual(await stopServer({ url, name: 'a', kind: 'llamacpp' }), { ok: true });
  assert.equal(await listening(url), false);
  assert.ok(await until(() => !pids.some(alive), 5000), 'the runner holds the memory: it goes too');
  assert.deepEqual(await stopServer({ url, name: 'a', kind: 'llamacpp' }), { ok: true }, 'it ended by itself: nothing to do');
});

test('Stop while it is still starting: the start command’s process and what it opened end, and no error is shown', async () => {
  const port = await freePort(); const file = path.join(tmp, 'b.json'); const url = `http://127.0.0.1:${port}`;
  let child = null; watchStarts({ start: (_e, r) => { child = r.child; } });
  const quoted = [process.execPath, script, String(port), file, '60000'].map((a) => `"${a}"`).join(' ');
  await startServer({ name: 'b', url, start: { command: quoted } }, { pollMs: 200 });
  const pids = await until(() => pidsIn(file));
  assert.equal(startStatus(url)?.starting, true);
  assert.deepEqual(await stopServer({ url, name: 'b', kind: 'auto', start: { command: quoted } }, { child: child.pid }), { ok: true });
  clearStartStatus(url);
  assert.ok(await until(() => !pids.some(alive), 5000));
  await new Promise((r) => setTimeout(r, 500));
  assert.equal(startStatus(url), null, 'stopped on purpose is not a start that failed');
});

// Stand-in programs: what was run, and what it printed.
function fake(table = {}) {
  const ran = [];
  return { ran, run: async (exe, args) => { ran.push([path.basename(exe), ...args].join(' ')); const hit = Object.entries(table).find(([k]) => ran.at(-1).startsWith(k)); return { ok: true, out: hit ? hit[1] : '' }; } };
}
const NETSTAT = ['  TCP    0.0.0.0:8080     0.0.0.0:0    LISTENING    300', '  TCP    127.0.0.1:8080   0.0.0.0:0    LISTENING    200', '  TCP    127.0.0.1:18080  0.0.0.0:0    LISTENING    400', '  TCP    127.0.0.1:51000  127.0.0.1:8080  ESTABLISHED  500', '  TCP    192.168.1.5:9000 0.0.0.0:0    LISTENING    600', '  TCP    [::]:9001        [::]:0       LISTENING    700'].join('\r\n');

test('two programs on one port: the one that has this address; a program on another address or port never', async () => {
  const { run } = fake({ netstat: NETSTAT }); const o = { platform: 'win32', run };
  assert.deepEqual(await pidsAt('http://127.0.0.1:8080/v1', o), [200]);
  assert.deepEqual(await pidsAt('http://localhost:9001', o), [700]);
  assert.deepEqual(await pidsAt('http://127.0.0.1:9000', o), []);
});

test('never ended: what holds the port for a server somewhere else, and Comedy Harness itself', async () => {
  for (const n of ['com.docker.backend.exe', 'wslrelay.exe', 'svchost.exe', 'ssh.exe', 'ssh', '/usr/bin/docker-proxy', 'System', 'vpnkit-bridge', 'com.docker.backend']) assert.equal(holdsForOthers(n), true, n);
  for (const n of ['llama-server.exe', 'python.exe', 'node', 'vllm', 'jan.exe', 'koboldcpp.exe', 'sshfs-llm']) assert.equal(holdsForOthers(n), n === 'sshfs-llm', n);
  const f = fake({ netstat: NETSTAT, tasklist: '"com.docker.backend.exe","200","Services","0","1 K"' });
  const r = await stopServer({ url: 'http://127.0.0.1:8080', name: 'vLLM', kind: 'vllm' }, { platform: 'win32', run: f.run, on: async () => true });
  assert.deepEqual(r, { ok: false, code: 'elsewhere', error: STOP_ERRORS.elsewhere, by: 'com.docker.backend.exe' });
  assert.equal(f.ran.some((x) => x.startsWith('taskkill')), false);
  const own = fake({ netstat: NETSTAT });
  assert.equal((await stopServer({ url: 'http://127.0.0.1:8080', kind: 'auto' }, { platform: 'win32', run: own.run, on: async () => true, self: 200 })).by, 'Comedy Harness');
  assert.equal(own.ran.some((x) => x.startsWith('taskkill')), false);
});

test('Strata and LM Studio are asked first; LM Studio’s window is never closed', async () => {
  let up = true; const f = fake(); const run = async (...a) => { up = false; return f.run(...a); };
  assert.deepEqual(await stopServer({ url: 'http://127.0.0.1:8080', kind: 'strata', start: { strata: 'qwen' } }, { platform: 'win32', run, on: async () => up, cli: () => 'C:/s/strata.cmd' }), { ok: true });
  assert.deepEqual(f.ran, ['strata.cmd runtime stop --profile qwen --quiet']);
  // Not saved here: the profile that serves this port.
  up = true; f.ran.length = 0;
  await stopServer({ url: 'http://127.0.0.1:8080', kind: 'strata' }, { platform: 'win32', run, on: async () => up, cli: () => 'C:/s/strata.cmd', profiles: async () => [{ id: 'other', url: 'http://127.0.0.1:9' }, { id: 'mine', url: 'http://127.0.0.1:8080' }] });
  assert.deepEqual(f.ran, ['strata.cmd runtime stop --profile mine --quiet']);
  up = true; f.ran.length = 0;
  assert.deepEqual(await stopServer({ url: 'http://127.0.0.1:1234', kind: 'lmstudio' }, { platform: 'win32', run, on: async () => up, lms: () => 'C:/u/lms.exe' }), { ok: true });
  assert.deepEqual(f.ran, ['lms.exe server stop']);
  const none = fake({ netstat: NETSTAT });
  assert.deepEqual(await stopServer({ url: 'http://127.0.0.1:8080', kind: 'lmstudio' }, { platform: 'win32', run: none.run, on: async () => true, lms: () => '' }), { ok: false, code: 'elsewhere', error: STOP_ERRORS.elsewhere, by: 'LM Studio' });
  assert.deepEqual(none.ran, []);
});

test('something that starts it again, or a program nobody can name: said, not called stopped', async () => {
  const f = fake({ netstat: NETSTAT, tasklist: '"llama-server.exe","200","Console","1","1 K"' });
  const stop = (run) => stopServer({ url: 'http://127.0.0.1:8080', kind: 'llamacpp' }, { platform: 'win32', run, on: async () => true, within: 300 });
  assert.equal((await stop(f.run)).code, 'refused', 'the same program is still there (it runs as an administrator)');
  assert.ok(f.ran.includes('taskkill /PID 200 /T /F'));
  let killed = false;
  assert.equal((await stop(async (exe, args) => { if (exe === 'taskkill') killed = true; const r = await f.run(exe, args); return killed && exe === 'netstat' ? { ...r, out: NETSTAT.replace('LISTENING    200', 'LISTENING    201') } : r; })).code, 'again');
  assert.equal((await stopServer({ url: 'http://127.0.0.1:7', kind: 'auto' }, { platform: 'win32', run: f.run, on: async () => true })).code, 'unknown');
});

test('the start command’s process is known while it runs, and not by its number afterwards', () => {
  const k = createEngineKeeper({ dataDir: path.join(tmp, 'keeper') }); const url = 'http://127.0.0.1:8080';
  const proc = { pid: 4242, exitCode: null, signalCode: null };
  k.started({ url, child: 4242, proc });
  assert.equal(k.childOf('http://localhost:8080/v1'), 4242);
  assert.equal(k.list()[0].child, 4242); assert.equal('proc' in k.list()[0], false);
  proc.exitCode = 0; assert.equal(k.childOf(url), 0);
  proc.exitCode = null; k.forget(url); assert.equal(k.childOf(url), 0); assert.deepEqual(k.list(), []);
});

test('the route: a running server, one that is starting, one that is not there; the list is read again after it', async () => {
  const calls = []; const running = [{ id: 'llamacpp', name: 'llama.cpp', url: 'http://127.0.0.1:8080', kind: 'llamacpp' }];
  const saved = [{ id: 'mine', name: 'Mine', url: 'http://localhost:9100', kind: 'auto', custom: true, start: { command: 'serve' } }];
  let answer = { ok: true };
  const handle = createModelRoutes({
    getSettings: () => ({ localEngines: saved }), resetEngineCache: () => calls.push('reset'), engineTargets: () => saved, localEngines: async () => ({ engines: running }),
    readBody: async (req) => req.body, send: (res, status, body) => { Object.assign(res, { status, body }); return true; }, probeEngine: null, durableOf: () => null, saveSettings: async () => {},
    serverStart: { strataCli: () => '', startStatus: () => null, childOf: () => 77, clearStartStatus: (u) => calls.push(`clear ${u}`), forget: (u) => calls.push(`forget ${u}`), stopServer: async (e, o) => { calls.push([e.name, e.url, e.start?.command || '', o.child]); return answer; } },
  });
  const post = async (body) => { const res = {}; await handle({ method: 'POST', body, headers: {} }, res, new URL('http://x/api/local-engines/stop')); return res; };
  assert.deepEqual((await post({ engine: 'llamacpp', url: 'http://127.0.0.1:8080' })).body, { ok: true, name: 'llama.cpp' });
  assert.deepEqual(calls, [['llama.cpp', 'http://127.0.0.1:8080', '', 77], 'clear http://127.0.0.1:8080', 'forget http://127.0.0.1:8080', 'reset']);
  calls.length = 0;
  assert.equal((await post({ engine: 'mine' })).body.name, 'Mine'); assert.deepEqual(calls[0], ['Mine', 'http://localhost:9100', 'serve', 77]);
  answer = { ok: false, code: 'elsewhere', error: STOP_ERRORS.elsewhere, by: 'ssh' }; calls.length = 0;
  assert.deepEqual((await post({ engine: 'mine' })).body, { ...answer, name: 'Mine' });
  assert.deepEqual(calls.slice(1), ['reset'], 'it still runs: it stays on the list of what stops with Comedy Harness');
  assert.equal((await post({ engine: 'gone', url: 'http://127.0.0.1:1' })).status, 404);
});

test('the window: Stop on a running and on a starting server, asked first only when it can’t be started again', () => {
  const src = fs.readFileSync(new URL('../../public/modelsources.js', import.meta.url), 'utf8');
  assert.equal(src.split('data-le-stop="').length - 1, 2);
  assert.match(src, /if \(!conf\?\.line && !\(await ctx\.confirmDialog\(T\('Stop \{0\}\?', name\)/);
  const en = fs.readFileSync(new URL('../i18n/en.txt', import.meta.url), 'utf8');
  for (const text of Object.values(STOP_ERRORS)) assert.ok(en.includes(`\t${text}`), text);
});
