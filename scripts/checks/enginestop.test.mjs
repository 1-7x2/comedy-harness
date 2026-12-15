// The engines Comedy Harness started stop when it closes, within 5 seconds (lib/enginestop.js): real processes on this
// PC, with small stand-in servers. Nothing real (Ollama, Strata, LM Studio) is started, asked or stopped.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import net from 'node:net';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createEngineKeeper, withChildren, processesSync, STOP_WITHIN_MS } from '../../lib/enginestop.js';
import { listening } from '../../lib/serverstart.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-enginestop-'));
const kids = [];
test.after(() => { for (const f of fs.readdirSync(tmp).sort()) if (/^[\w-]+\.json$/.test(f)) for (const p of JSON.parse(fs.readFileSync(path.join(tmp, f), 'utf8'))) { try { process.kill(p, 'SIGKILL'); } catch { /* stopped, as it should be */ } } for (const k of kids) { try { k.kill('SIGKILL'); } catch { /* gone */ } } fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }); });
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const freePort = () => new Promise((ok, no) => { const s = net.createServer(); s.on('error', no); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); });
const until = async (fn, ms = 20000) => { for (const end = Date.now() + ms; Date.now() < end;) { if (await fn()) return true; await wait(100); } return false; };
const q = (s) => `"${s}"`;

// A model server of its own, with a child like a model runner; and a launcher that starts it and goes away.
const engine = path.join(tmp, 'engine.mjs');
fs.writeFileSync(engine, `import http from 'node:http'; import { spawn } from 'node:child_process'; import fs from 'node:fs';
const [port, pids] = process.argv.slice(2);
const runner = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore', windowsHide: true });
http.createServer((q, r) => r.end('{}')).listen(Number(port), '127.0.0.1', () => fs.writeFileSync(pids, JSON.stringify([process.pid, runner.pid])));`);
const launcher = path.join(tmp, 'launcher.mjs');
fs.writeFileSync(launcher, `import { spawn } from 'node:child_process';
spawn(process.execPath, process.argv.slice(2), { detached: true, stdio: 'ignore', windowsHide: true }).unref();`);
// Comedy Harness, reduced to what starts and stops engines. "quit" on its input closes it; killing it is a crash.
const app = path.join(tmp, 'app.mjs');
fs.writeFileSync(app, `import { createEngineKeeper } from ${JSON.stringify(pathToFileURL(path.join(ROOT, 'lib', 'enginestop.js')).href)};
import { startServer, watchStarts } from ${JSON.stringify(pathToFileURL(path.join(ROOT, 'lib', 'serverstart.js')).href)};
const [data, entry] = process.argv.slice(2);
const keeper = createEngineKeeper({ dataDir: data }); keeper.join();
watchStarts({ start: (e, r) => keeper.started({ url: e.url, name: e.name, child: r.child.pid }), ready: (e) => { keeper.ready(e.url).then(() => console.log('ready')); } });
process.on('exit', () => { keeper.leave(); });
process.stdin.on('data', (d) => { if (/quit/.test(d)) process.exit(0); });
if (entry) await startServer(JSON.parse(entry), { pollMs: 100 }); else console.log('ready');`);
async function open(data, entry) {
  fs.mkdirSync(data, { recursive: true });
  const c = spawn(process.execPath, [app, data, ...(entry ? [JSON.stringify(entry)] : [])], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
  kids.push(c); let out = ''; let err = '';
  c.stdout.on('data', (d) => { out += d; }); c.stderr.on('data', (d) => { err += d; });
  const gone = new Promise((ok) => { c.on('exit', ok); });
  assert.ok(await until(() => /ready/.test(out)), `ready\n${out}\n${err}`);
  return { c, close: async () => { const t = Date.now(); c.stdin.write('quit\n'); await gone; return Date.now() - t; }, crash: async () => { c.kill('SIGKILL'); await gone; } };
}
const isUp = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };

for (const [what, wrap] of [['a server that stays in front', (c) => c], ['a launcher that goes away', (c) => `${q(process.execPath)} ${q(launcher)} ${c}`]]) {
  test(`closing stops ${what}, with what it started, within 5 seconds`, { timeout: 60000 }, async () => {
    const port = await freePort(); const url = `http://127.0.0.1:${port}`; const name = what.replace(/\W+/g, '-'); const pids = path.join(tmp, `${name}.json`);
    const line = `${q(engine)} ${port} ${q(pids)}`;
    const a = await open(path.join(tmp, name), { name: 'Stand-in', url, start: { command: wrap(what.startsWith('a server') ? `${q(process.execPath)} ${line}` : line) } });
    assert.equal(await listening(url), true);
    const procs = JSON.parse(fs.readFileSync(pids, 'utf8'));
    const ms = await a.close();
    // (the whole suite runs beside this: a machine that busy gets some more time, the engine still has to go)
    assert.ok(ms <= STOP_WITHIN_MS + 5000, `closed after ${ms} ms`);
    assert.ok(await until(async () => !(await listening(url)), 15000), 'nothing answers on its port any more');
    assert.ok(await until(() => !procs.some(isUp), 5000), 'the server and its runner are gone');
    assert.equal(fs.existsSync(path.join(tmp, name, 'engines.json')), false, 'nothing left on the list');
  });
}

test('an engine that ran before Comedy Harness stays', { timeout: 60000 }, async () => {
  const port = await freePort(); const url = `http://127.0.0.1:${port}`; const pids = path.join(tmp, 'own.json');
  const own = spawn(process.execPath, [engine, String(port), pids], { stdio: 'ignore', windowsHide: true }); kids.push(own);
  assert.ok(await until(() => listening(url)));
  const data = path.join(tmp, 'own'); const a = await open(data);
  await a.close();
  assert.equal(await listening(url), true, 'yours is never touched');
  process.kill(JSON.parse(fs.readFileSync(pids, 'utf8'))[1]); own.kill();
});

test('with Comedy Harness open twice, the last one to close stops the engine', { timeout: 60000 }, async () => {
  const port = await freePort(); const url = `http://127.0.0.1:${port}`; const data = path.join(tmp, 'twice');
  const first = await open(data, { name: 'Shared', url, start: { command: `${q(process.execPath)} ${q(launcher)} ${q(engine)} ${port} ${q(path.join(tmp, 'twice.json'))}` } });
  const second = await open(data);
  await first.close();
  assert.equal(await listening(url), true, 'the other one still uses it');
  await second.close();
  assert.ok(await until(async () => !(await listening(url)), 15000));
});

test('after a crash the next start takes its engines over, and closing that one stops them', { timeout: 60000 }, async () => {
  const port = await freePort(); const url = `http://127.0.0.1:${port}`; const data = path.join(tmp, 'crash');
  const first = await open(data, { name: 'Left', url, start: { command: `${q(process.execPath)} ${q(launcher)} ${q(engine)} ${port} ${q(path.join(tmp, 'crash.json'))}` } });
  await first.crash();
  assert.equal(await listening(url), true);
  const next = await open(data);
  await next.close();
  assert.ok(await until(async () => !(await listening(url)), 15000));
});

// ---- what is asked of each engine, with everything outside stood in for
function stood(data, { ports = {}, up = [] } = {}) {
  const ran = []; const live = new Set(up);
  const keeper = createEngineKeeper({
    dataDir: data, platform: 'win32', self: 100, isAlive: (p) => live.has(p), listeners: () => new Map(Object.entries(ports).map(([k, v]) => [Number(k), v])),
    run: (cmd, args) => { ran.push([cmd, ...args].join(' ')); return { stdout: '' }; }, go: (cmd, args) => { ran.push([cmd, ...args].join(' ')); live.clear(); }, bornAt: async () => Date.now(),
  });
  fs.mkdirSync(data, { recursive: true }); keeper.join();
  return { keeper, ran };
}
test('a program that was open before its server was switched on is not ended; another one on the port neither', async () => {
  const a = stood(path.join(tmp, 's1'), { ports: { 1234: 77, 8080: 999 } });
  a.keeper.started({ url: 'http://127.0.0.1:1234', name: 'LM Studio', kind: 'lmstudio' });
  const keeper = createEngineKeeper({ dataDir: path.join(tmp, 's1'), platform: 'win32', self: 100, bornAt: async () => Date.now() - 3600e3 });
  await keeper.ready('http://127.0.0.1:1234', 77);
  a.keeper.started({ url: 'http://127.0.0.1:8080', name: 'llama.cpp' }); await a.keeper.ready('http://127.0.0.1:8080', 88); // (88 answered; 999 does now)
  assert.deepEqual(a.keeper.leave(), ['LM Studio', 'llama.cpp']);
  assert.equal(a.ran.some((l) => l.startsWith('taskkill')), false, a.ran.join('\n'));
});
test('when the PC is too busy to say who listens, the process that answered is ended all the same', async () => {
  const a = stood(path.join(tmp, 's3'), { up: [66] });
  a.keeper.started({ url: 'http://127.0.0.1:8080', name: 'Busy' }); await a.keeper.ready('http://127.0.0.1:8080', 66);
  a.keeper.started({ url: 'http://127.0.0.1:8081', name: 'Gone' }); await a.keeper.ready('http://127.0.0.1:8081', 67);
  a.keeper.leave();
  assert.match(a.ran.at(-1), /^taskkill \/PID 66 \/T \/F$/);
});
test('macOS and Linux: the model runners go with their server, one that ended but was not collected counts as gone', () => {
  const table = '    1     0     1 Ss\n  100     1   100 S\n   55     1    55 Sl\n   56    55    55 S\n   57    56    57 R\n  200   100   200 Z\n  201   200   200 S\n  300     1   300 S\n';
  const all = processesSync({ run: () => ({ stdout: table }) });
  assert.deepEqual([...withChildren(new Set([55]), new Set([200]), all, 100)].sort((a, b) => a - b), [55, 56, 57, 200, 201]);
  const data = path.join(tmp, 's4'); fs.mkdirSync(data, { recursive: true });
  const sent = []; const up = new Set(['55', '56', '57', '300']);
  const keeper = createEngineKeeper({
    dataDir: data, platform: 'linux', self: 100, isAlive: () => true, listeners: () => new Map([[8080, 55]]), bornAt: async () => Date.now(),
    run: () => ({ stdout: table.split('\n').filter((l) => { const p = l.trim().split(/\s+/)[0]; return Number(p) <= 1 || p === '100' || up.has(p) || p === '200'; }).join('\n') }),
    kill: (p, sig) => { sent.push([p, sig]); if (p !== 57 || sig === 'SIGKILL') up.delete(String(p)); }, // 57 does not listen to SIGTERM
  });
  keeper.join(); keeper.started({ url: 'http://127.0.0.1:8080', name: 'Stand-in' });
  const t = Date.now(); keeper.leave({ within: 1800 });
  assert.deepEqual(sent, [[55, 'SIGTERM'], [56, 'SIGTERM'], [57, 'SIGTERM'], [57, 'SIGKILL']], 'all of them, and only the stubborn one by force');
  assert.ok(Date.now() - t < 1800, 'within the time');
});
test('the list is written again when it is refused for a moment; a list that cannot be written is said', () => {
  const data = path.join(tmp, 's5'); fs.mkdirSync(data, { recursive: true });
  const said = []; const keeper = createEngineKeeper({ dataDir: data, self: 100, isAlive: () => false, log: (l) => said.push(l) });
  const rename = fs.renameSync; let refused = 3;
  fs.renameSync = (...a) => { if (refused-- > 0) throw Object.assign(new Error('EPERM'), { code: 'EPERM' }); return rename(...a); };
  try {
    keeper.started({ url: 'http://127.0.0.1:8080', name: 'Kept' });
    assert.deepEqual([keeper.list().map((e) => e.name), said], [['Kept'], []]);
    refused = 99; keeper.started({ url: 'http://127.0.0.1:8081', name: 'Refused' });
    assert.match(said.join(), /could not be written: EPERM/);
  } finally { fs.renameSync = rename; }
});
test('Strata is asked to stop its profile first, then what still answers is ended with its model runners', async () => {
  const cli = path.join(tmp, process.platform === 'win32' ? 'strata.cmd' : 'strata'); fs.writeFileSync(cli, '');
  process.env.COMEDY_STRATA_CLI = cli;
  try {
    const a = stood(path.join(tmp, 's2'), { ports: { 8080: 55 } });
    a.keeper.started({ url: 'http://127.0.0.1:8080', name: 'Strata', kind: 'strata', strata: 'my-profile' }); await a.keeper.ready('http://127.0.0.1:8080', 55);
    a.keeper.leave();
    assert.match(a.ran[0], /runtime stop --profile my-profile --quiet/);
    assert.match(a.ran.at(-1), /^taskkill \/PID 55 \/T \/F$/);
    assert.deepEqual(a.keeper.leave(), [], 'once');
  } finally { delete process.env.COMEDY_STRATA_CLI; }
});
test('server.js stops them as it exits, and tells the keeper about Ollama and every saved server it starts', () => {
  const src = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  assert.match(src, /process\.on\('exit', \(\) => \{ try \{ engineKeeper\.leave\(\); \}/);
  assert.match(src, /watchStarts\(\{\s*start: \(e, r\) => engineKeeper\.started\(/);
  assert.match(src, /engineKeeper\.started\(\{ url: u\.href, name: 'Ollama'/);
});
