// Model servers on this PC that start with Comedy Harness, like Ollama (lib/serverstart.js), and Strata found as a
// model server of its own (lib/localengines.js). Every server and Strata's command line are stand-ins in a throwaway
// folder on 127.0.0.1: the user's own servers and Strata are never touched. Run: node --test scripts/checks.
import { test, after, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { strataCli, strataProfiles, findStart, cleanStart, startLine, launch, listening, startSavedServers, startServer, startStatus, clearStartStatus, commandOnPort } from '../../lib/serverstart.js';
import { detectLocalEngines, probeEngine, configuredLocalTargets } from '../../lib/localengines.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const WIN = process.platform === 'win32';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-serverstart-'));
const closers = [];
const ports = [];
const freePort = () => new Promise((resolve, reject) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); }); s.on('error', reject); });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const waitFor = async (fn, ms = 20000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(150)) if (await fn()) return true; return false; };
// Every stand-in server this file started is asked to quit at the end (they also quit by themselves after 60 s).
after(async () => {
  for (const c of closers) { try { c(); } catch { /* gone */ } }
  await Promise.all(ports.map((p) => fetch(`http://127.0.0.1:${p}/quit`).catch(() => {})));
  await sleep(300);
  try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch { /* busy */ }
});

// A stand-in model server: node srv.mjs <port> [marker] [strata] (OpenAI-style /v1/models; "strata" answers as Strata).
const SRV = path.join(tmp, 'srv.mjs');
fs.writeFileSync(SRV, `import http from 'node:http'; import fs from 'node:fs';
const [port, marker, kind] = process.argv.slice(2);
const s = http.createServer((req, res) => {
  if (req.url === '/quit') { res.end('bye'); setTimeout(() => process.exit(0), 50); return; }
  res.writeHead(200, { 'content-type': 'application/json' });
  if (req.url === '/v1/models') return res.end(JSON.stringify({ object: 'list', data: [kind === 'strata'
    ? { id: 'qwen4-test', object: 'model', owned_by: 'strata', status: { value: 'loaded' }, max_model_len: 65536, architecture: { input_modalities: ['text', 'image'] } }
    : { id: 'stand-in-model', object: 'model' }] }));
  if (req.url === '/props') return res.end(JSON.stringify({ default_generation_settings: { n_ctx: 65536 }, total_slots: 1, model_alias: 'qwen4-test' }));
  res.end('{}');
});
s.listen(Number(port), '127.0.0.1', () => { if (marker && marker !== '-') fs.writeFileSync(marker, String(process.pid)); });
setTimeout(() => process.exit(0), 60000).unref?.();
`);
const node = process.execPath;
const q = (a) => (WIN ? `"${a}"` : `'${a}'`);
const srvLine = (port, marker = '-', kind = '') => [node, SRV, String(port), marker, kind].filter(Boolean).map(q).join(' ');

// A stand-in for Strata's command line: profile list/show answer as Strata's do, runtime start writes down what it got
// and starts a stand-in Strata server on the profile's port.
const STRATA_DIR = path.join(tmp, 'strata-bin');
fs.mkdirSync(STRATA_DIR);
const STRATA_JS = path.join(STRATA_DIR, 'strata-cli.mjs');
const STRATA_LOG = path.join(tmp, 'strata-calls.txt');
let strataPort = 0;
before(async () => {
  strataPort = await freePort(); ports.push(strataPort);
  fs.writeFileSync(STRATA_JS, `import fs from 'node:fs'; import { spawn } from 'node:child_process';
const a = process.argv.slice(2); const port = ${strataPort};
fs.appendFileSync(${JSON.stringify(STRATA_LOG)}, a.join(' ') + '\\n');
const out = (o) => process.stdout.write(JSON.stringify(o));
if (a[0] === 'profile' && a[1] === 'list') out({ schema_version: 1, ok: true, profiles: [{ id: 'launch-test' }, { id: 'broken' }, { id: 'bad id;x' }] });
else if (a[0] === 'profile' && a[1] === 'show' && a[2] === 'launch-test') out({ ok: true, profile: { id: 'launch-test', overrides: { port } }, plan: { model_name: 'qwen4-test', effective: { host: '127.0.0.1', port } } });
else if (a[0] === 'profile' && a[1] === 'show') out({ ok: false, error: { code: 5, message: 'cannot read run config (FileNotFoundError)' } });
else if (a[0] === 'runtime' && a[1] === 'start') { const c = spawn(${JSON.stringify(node)}, [${JSON.stringify(SRV)}, String(port), '-', 'strata'], { detached: true, stdio: 'ignore', windowsHide: true }); c.unref(); }
`);
  if (WIN) fs.writeFileSync(path.join(STRATA_DIR, 'strata.cmd'), `@"${node}" "${STRATA_JS}" %*\r\n`);
  else { fs.writeFileSync(path.join(STRATA_DIR, 'strata'), `#!/bin/sh\nexec "${node}" "${STRATA_JS}" "$@"\n`); fs.chmodSync(path.join(STRATA_DIR, 'strata'), 0o755); }
});
const strataEnv = () => ({ COMEDY_STRATA_CLI: path.join(STRATA_DIR, WIN ? 'strata.cmd' : 'strata') });

test('a saved start is kept clean: a Strata profile or one command line, nothing else', () => {
  assert.deepEqual(cleanStart({ strata: 'launch-qwen4-35b-iq3xxs-256k' }), { strata: 'launch-qwen4-35b-iq3xxs-256k' });
  assert.equal(cleanStart({ strata: 'bad id; rm -rf /' }), null, 'a profile name is one word');
  assert.deepEqual(cleanStart({ command: 'llama-server -m a.gguf\r\n--port 8080' }), { command: 'llama-server -m a.gguf --port 8080' }, 'one line');
  assert.deepEqual(cleanStart({ command: 'x', cwd: 'relative/dir' }), { command: 'x' }, 'only a full folder path is kept');
  assert.equal(cleanStart({}), null); assert.equal(cleanStart('llama-server'), null);
  const t = configuredLocalTargets({ localEngines: [{ id: 'llamacpp', name: 'Strata', url: 'http://127.0.0.1:8080', kind: 'strata', start: { strata: 'p' }, autoStart: false }], builtIns: [{ id: 'llamacpp', kind: 'llamacpp', name: 'llama.cpp', url: 'http://127.0.0.1:8080' }] });
  assert.deepEqual(t.map((x) => [x.id, x.kind, x.autoStart]), [['llamacpp', 'strata', false]], 'a saved server keeps the id it was found under and replaces the built-in one');
});

test('Strata is found as Strata (not a llama.cpp router): its models, no load or unload, its own name', { timeout: 20000 }, async () => {
  const port = await freePort(); ports.push(port);
  const c = spawn(node, [SRV, String(port), '-', 'strata'], { stdio: 'ignore', windowsHide: true }); closers.push(() => c.kill());
  assert.ok(await waitFor(() => listening(`http://127.0.0.1:${port}`)));
  const r = await detectLocalEngines({ localEngines: [], builtIns: [{ id: 'llamacpp', kind: 'llamacpp', name: 'llama.cpp', url: `http://127.0.0.1:${port}` }], timeoutMs: 2000 });
  const e = r.engines[0];
  assert.equal(e.kind, 'strata'); assert.equal(e.name, 'Strata', 'a server found on a usual port says it is Strata');
  assert.equal(e.routerMode, false); assert.equal(e.supportsLoadUnload, false);
  assert.deepEqual(r.models.map((m) => [m.name, m.ctx, m.vision, m.supportsLoadUnload]), [['qwen4-test', 65536, true, false]]);
});

test("Strata's saved profiles come from its own command line, and one starts with strata runtime start --profile", { timeout: 40000 }, async () => {
  const env = strataEnv();
  assert.equal(strataCli({ env }), env.COMEDY_STRATA_CLI);
  assert.equal(strataCli({ env: { COMEDY_STRATA_CLI: path.join(tmp, 'nothing-here') } }), '', 'no Strata, no command line');
  const profiles = await strataProfiles({ cli: env.COMEDY_STRATA_CLI });
  assert.deepEqual(profiles, [{ id: 'launch-test', model: 'qwen4-test', url: `http://127.0.0.1:${strataPort}` }], 'a profile whose run config is gone is left out, and so is a bad name');
  const found = await findStart({ kind: 'strata', url: `http://127.0.0.1:${strataPort}` }, { env });
  assert.deepEqual(found, { start: { strata: 'launch-test' } });
  const none = await findStart({ kind: 'strata', url: 'http://127.0.0.1:1' }, { env });
  assert.equal(none.code, 'no-profile');
  assert.equal((await findStart({ kind: 'strata', url: `http://127.0.0.1:${strataPort}` }, { env: { COMEDY_STRATA_CLI: path.join(tmp, 'nothing-here') } })).code, 'no-strata');
  assert.match(startLine(found.start, { env }), /runtime start --profile launch-test --quiet$/);
  // started with no window, not tied to this process, and it comes up
  assert.equal(await listening(`http://127.0.0.1:${strataPort}`), false);
  launch(found.start, { env });
  assert.ok(await waitFor(() => listening(`http://127.0.0.1:${strataPort}`)), 'the stand-in Strata server answers');
  assert.match(fs.readFileSync(STRATA_LOG, 'utf8'), /^runtime start --profile launch-test --quiet$/m);
});

test('saved servers start when nothing listens on their port, once, and only the ones that should', { timeout: 20000 }, async () => {
  const [p1, p2, p3] = [await freePort(), await freePort(), await freePort()]; ports.push(p1, p2, p3);
  const up = http.createServer((q2, s) => s.end('{}')); await new Promise((r) => up.listen(p3, '127.0.0.1', r)); closers.push(() => up.close());
  const started = [];
  const entries = [
    { name: 'One', url: `http://127.0.0.1:${p1}`, start: { command: 'one' } },
    { name: 'Off', url: `http://127.0.0.1:${p2}`, start: { command: 'two' }, autoStart: false },
    { name: 'Up', url: `http://127.0.0.1:${p3}`, start: { command: 'three' } },
    { name: 'No start', url: 'http://127.0.0.1:9' },
  ];
  const r = await startSavedServers(entries, { start: (s) => { started.push(s.command); return { line: s.command }; } });
  assert.deepEqual(started, ['one'], 'not one that is off, already running or has no start');
  assert.deepEqual(r.map((x) => x.name), ['One']);
  await startSavedServers(entries, { start: (s) => { started.push(s.command); return { line: s.command }; } });
  assert.deepEqual(started, ['one'], 'never twice in one run');
});

test('the command of a running server is found from its port, to start it again later', { timeout: 30000 }, async () => {
  const port = await freePort(); ports.push(port);
  const c = spawn(node, [SRV, String(port)], { stdio: 'ignore', windowsHide: true }); closers.push(() => c.kill());
  assert.ok(await waitFor(() => listening(`http://127.0.0.1:${port}`)));
  const found = await commandOnPort(port);
  if (!found) { if (!WIN && process.platform === 'darwin') return; assert.fail('no command found'); } // (macOS without lsof)
  assert.match(found.command, /srv\.mjs/);
  assert.match(found.command, new RegExp(String(port)));
});

test('Comedy Harness starts a saved server when it opens, and the dialog can save, show and start one', { timeout: 60000 }, async () => {
  const [pBoot, pOff, pApp, pRun] = [await freePort(), await freePort(), await freePort(), await freePort()]; ports.push(pBoot, pOff, pApp, pRun);
  const data = path.join(tmp, 'data'); fs.mkdirSync(data, { recursive: true });
  const home = path.join(tmp, 'home'); fs.mkdirSync(home, { recursive: true });
  const marker = path.join(tmp, 'boot.pid');
  fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({
    projectsSeeded: true, localEngineScan: false, ollamaUrl: `http://127.0.0.1:${await freePort()}`, // not Ollama's own port: Ollama is never started here
    localEngines: [
      { name: 'Boot', url: `http://127.0.0.1:${pBoot}`, start: { command: srvLine(pBoot, marker) }, autoStart: true },
      { name: 'Off', url: `http://127.0.0.1:${pOff}`, start: { command: srvLine(pOff) }, autoStart: false },
    ],
  }));
  const port = await freePort();
  const env = { ...process.env, COMEDY_DATA: data, COMEDY_PORT: String(port), COMEDY_LSP_AUTO: '0', COMEDY_CODETOOLS_AUTO: '0', COMEDY_PLAIN_KEYS: '1', COMEDY_NO_REVEAL: '1',
    COMEDY_OBSIDIAN_DATA_BASE: path.join(tmp, 'obs'), COMEDY_IDE_AUTO: '0', USERPROFILE: home, HOME: home, ...strataEnv() };
  delete env.COMEDY_NO_OLLAMA_START; delete env.COMEDY_ENGINE_AUTO;
  const child = spawn(node, [path.join(ROOT, 'server.js')], { cwd: ROOT, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env });
  let errText = ''; child.stderr.on('data', (d) => { errText += d; });
  closers.push(() => child.kill());
  const base = `http://127.0.0.1:${port}`;
  const H = { 'x-comedy': '1', 'content-type': 'application/json' };
  assert.ok(await waitFor(async () => { try { return (await fetch(`${base}/api/info`, { headers: H })).ok; } catch { return false; } }), `server did not start: ${errText.slice(-600)}`);
  // started by itself, like Ollama; the one that is off stays off
  assert.ok(await waitFor(() => fs.existsSync(marker)), 'the saved server was started when Comedy Harness opened');
  assert.ok(await waitFor(() => listening(`http://127.0.0.1:${pBoot}`)));
  assert.equal(await listening(`http://127.0.0.1:${pOff}`), false);
  // the dialog shows how each one starts
  const list = await (await fetch(`${base}/api/local-engines?force=1`, { headers: H })).json();
  const boot = list.configured.find((t) => t.name === 'Boot');
  assert.equal(boot.autoStart, true); assert.match(boot.line, /srv\.mjs/);
  assert.equal(list.configured.find((t) => t.name === 'Off').autoStart, false);
  // Start now
  const off = list.configured.find((t) => t.name === 'Off');
  const st = await fetch(`${base}/api/local-engines/start`, { method: 'POST', headers: H, body: JSON.stringify({ engine: off.id }) });
  assert.equal(st.status, 200);
  assert.ok(await waitFor(() => listening(`http://127.0.0.1:${pOff}`)));
  // a server added by hand with its start command keeps it (and an unsafe start is dropped)
  const put = await fetch(`${base}/api/settings`, { method: 'PUT', headers: H, body: JSON.stringify({ localEngines: [...JSON.parse(fs.readFileSync(path.join(data, 'settings.json'), 'utf8')).localEngines,
    { name: 'App', url: `http://127.0.0.1:${pApp}`, start: { command: srvLine(pApp) }, autoStart: true, kind: 'evil' }, { name: 'Bad', url: `http://127.0.0.1:${pRun}`, start: { strata: 'x; y' } }] }) });
  const saved = (await put.json()).localEngines;
  assert.deepEqual(saved.find((e) => e.name === 'App'), { name: 'App', url: `http://127.0.0.1:${pApp}`, start: { command: srvLine(pApp) }, autoStart: true });
  assert.deepEqual(saved.find((e) => e.name === 'Bad'), { name: 'Bad', url: `http://127.0.0.1:${pRun}` });
  // ticking "Start it when Comedy Harness opens" on a running server that isn't saved yet saves how it starts
  const c = spawn(node, [SRV, String(pRun), '-', 'strata'], { stdio: 'ignore', windowsHide: true }); closers.push(() => c.kill());
  assert.ok(await waitFor(() => listening(`http://127.0.0.1:${pRun}`)));
  // (a stand-in Strata on a spare port, found through a saved entry without a start, as the user would have it)
  const withRun = saved.filter((e) => e.name !== 'Bad').concat({ name: 'Strata here', url: `http://127.0.0.1:${pRun}` });
  await fetch(`${base}/api/settings`, { method: 'PUT', headers: H, body: JSON.stringify({ localEngines: withRun }) });
  const eng = (await (await fetch(`${base}/api/local-engines?force=1`, { headers: H })).json()).engines.find((e) => e.url.endsWith(`:${pRun}`));
  assert.equal(eng.kind, 'strata');
  const auto = await fetch(`${base}/api/local-engines/autostart`, { method: 'POST', headers: H, body: JSON.stringify({ engine: eng.id, on: true }) });
  const autoBody = await auto.json();
  assert.equal(auto.status, 400, 'no Strata profile serves that spare port');
  assert.equal(autoBody.error, 'No saved Strata profile serves this port. Save one in Strata first.', 'in words the page translates');
  // Strata's profiles for the dialog
  const sp = await (await fetch(`${base}/api/local-engines/strata`, { headers: H })).json();
  assert.equal(sp.installed, true); assert.deepEqual(sp.profiles.map((p) => p.id), ['launch-test']);
});

test('startServer tracks slow-starting engines, deduplicates clicks, captures stderr errors, and supports compound commands', { timeout: 30000 }, async () => {
  const slowPort = await freePort();
  const failPort = await freePort();
  const compPort = await freePort();
  ports.push(slowPort, compPort);

  const countFile = path.join(tmp, 'slow-count.txt');
  const slowScript = path.join(tmp, 'slow-srv.mjs');
  fs.writeFileSync(slowScript, `import http from 'node:http'; import fs from 'node:fs';
fs.appendFileSync(${JSON.stringify(countFile)}, '1\\n');
setTimeout(() => {
  const s = http.createServer((req, res) => {
    if (req.url === '/quit') { res.end('bye'); setTimeout(() => process.exit(0), 50); return; }
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ object: 'list', data: [{ id: 'slow-model', object: 'model' }] }));
  });
  s.listen(${slowPort}, '127.0.0.1');
}, 1200);
setTimeout(() => process.exit(0), 60000).unref?.();
`);

  let readyCount = 0;
  const slowUrl = `http://127.0.0.1:${slowPort}`;
  const slowCmd = `${q(node)} ${q(slowScript)}`;
  const r1 = await startServer({ name: 'Slow', url: slowUrl, start: { command: slowCmd } }, {
    pollMs: 120,
    readyProbe: (u) => probeEngine({ id: 'slow', name: 'Slow', url: u, custom: true }, { timeoutMs: 800 }).then((x) => Boolean(x.ok)),
    onReady: () => { readyCount += 1; },
  });
  assert.equal(r1.ok, true);
  assert.equal(r1.starting, true);
  assert.equal(r1.already, false);
  assert.equal(startStatus(slowUrl)?.starting, true, 'status reports starting while weights load');

  // Repeated click (even with localhost instead of 127.0.0.1) must not double-spawn.
  const r2 = await startServer({ name: 'Slow', url: `http://localhost:${slowPort}`, start: { command: slowCmd } }, { pollMs: 120 });
  assert.equal(r2.ok, true);
  assert.equal(r2.starting, true);
  assert.equal(r2.already, true);

  assert.ok(await waitFor(() => readyCount === 1 && startStatus(slowUrl) === null, 15000), 'ready callback fires and starting state clears');
  assert.equal(fs.readFileSync(countFile, 'utf8').trim().split(/\r?\n/).length, 1, 'spawned exactly once');

  // Failing launch command: non-zero exit captures the real stderr message.
  const failScript = path.join(tmp, 'fail-srv.mjs');
  fs.writeFileSync(failScript, `console.error('CUDA error: out of memory while loading model'); process.exit(6);\n`);
  const failUrl = `http://127.0.0.1:${failPort}`;
  let capturedErr = '';
  await startServer({ name: 'Fail', url: failUrl, start: { command: `${q(node)} ${q(failScript)}` } }, {
    pollMs: 100,
    onError: (msg) => { capturedErr = msg; },
  });
  assert.ok(await waitFor(() => Boolean(capturedErr) && startStatus(failUrl)?.starting === false, 10000), 'exit error is captured');
  assert.match(capturedErr, /out of memory/i);
  assert.match(startStatus(failUrl)?.error || '', /out of memory/i);
  clearStartStatus(failUrl);

  // Compound shell command works on Windows (cmd.exe /d /s /c) and POSIX (/bin/sh -c).
  launch({ command: `echo boot && ${srvLine(compPort)}` });
  assert.ok(await waitFor(() => listening(`http://127.0.0.1:${compPort}`), 15000), 'compound start command brings server up');
});

test('probeEngine and detectLocalEngines mark HTTP 503 as loading and report ready once 200', { timeout: 15000 }, async () => {
  const port = await freePort();
  let loading = true;
  const srv = http.createServer((req, res) => {
    if (req.url === '/api/v0/models') { res.writeHead(404); res.end('not lmstudio'); return; }
    if (loading) {
      res.writeHead(503, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: { message: 'Loading model', code: 503 } }));
      return;
    }
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ object: 'list', data: [{ id: 'llama-loading-test', object: 'model' }] }));
  });
  await new Promise((r) => srv.listen(port, '127.0.0.1', r));
  closers.push(() => srv.close());

  const url = `http://127.0.0.1:${port}`;
  const p1 = await probeEngine({ id: 'local-load', name: 'LoadTest', url, custom: true }, { timeoutMs: 1500 });
  assert.equal(p1.ok, false);
  assert.equal(p1.loading, true);

  const d1 = await detectLocalEngines({ localEngines: [{ name: 'LoadTest', url }], builtIns: [], timeoutMs: 1500 });
  assert.equal(d1.engines.length, 0);
  assert.equal(d1.loading?.['local-loadtest'], true);

  loading = false;
  const d2 = await detectLocalEngines({ localEngines: [{ name: 'LoadTest', url }], builtIns: [], timeoutMs: 1500 });
  assert.equal(d2.engines.length, 1);
  assert.equal(d2.models[0].name, 'llama-loading-test');
  assert.equal(d2.loading, undefined);
});

test('HTTP /api/local-engines/start exposes live starting state, deduplicates localhost, and surfaces start errors', { timeout: 60000 }, async () => {
  const [pSlow, pFail, pLoad] = [await freePort(), await freePort(), await freePort()];
  ports.push(pSlow);

  const slowScript = path.join(tmp, 'http-slow.mjs');
  fs.writeFileSync(slowScript, `import http from 'node:http';
setTimeout(() => {
  const s = http.createServer((req, res) => {
    if (req.url === '/quit') { res.end('bye'); setTimeout(() => process.exit(0), 50); return; }
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ object: 'list', data: [{ id: 'delayed-model', object: 'model' }] }));
  });
  s.listen(${pSlow}, '127.0.0.1');
}, 1800);
setTimeout(() => process.exit(0), 60000).unref?.();
`);
  const failScript = path.join(tmp, 'http-fail.mjs');
  fs.writeFileSync(failScript, `console.error('Error: failed to open model weights'); process.exit(2);\n`);

  let is503 = true;
  const loadSrv = http.createServer((req, res) => {
    if (is503) { res.writeHead(503); res.end('{"error":"Loading model"}'); return; }
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ object: 'list', data: [{ id: 'ready-after-503', object: 'model' }] }));
  });
  await new Promise((r) => loadSrv.listen(pLoad, '127.0.0.1', r));
  closers.push(() => loadSrv.close());

  const data = path.join(tmp, 'data-start-flow'); fs.mkdirSync(data, { recursive: true });
  const home = path.join(tmp, 'home-start-flow'); fs.mkdirSync(home, { recursive: true });
  fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({
    projectsSeeded: true, localEngineScan: false, ollamaUrl: `http://127.0.0.1:${await freePort()}`,
    localEngines: [
      { name: 'SlowSrv', url: `http://127.0.0.1:${pSlow}`, start: { command: `${q(node)} ${q(slowScript)}` }, autoStart: false },
      { name: 'FailSrv', url: `http://127.0.0.1:${pFail}`, start: { command: `${q(node)} ${q(failScript)}` }, autoStart: false },
      { name: 'LoadingSrv', url: `http://127.0.0.1:${pLoad}`, start: { command: 'echo noop' }, autoStart: false },
    ],
  }));

  const port = await freePort();
  const env = { ...process.env, COMEDY_DATA: data, COMEDY_PORT: String(port), COMEDY_LSP_AUTO: '0', COMEDY_CODETOOLS_AUTO: '0', COMEDY_PLAIN_KEYS: '1', COMEDY_NO_REVEAL: '1',
    COMEDY_OBSIDIAN_DATA_BASE: path.join(tmp, 'obs2'), COMEDY_IDE_AUTO: '0', COMEDY_ENGINE_AUTO: '0', COMEDY_NO_OLLAMA_START: '1', USERPROFILE: home, HOME: home };
  const child = spawn(node, [path.join(ROOT, 'server.js')], { cwd: ROOT, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env });
  let errText = ''; child.stderr.on('data', (d) => { errText += d; });
  closers.push(() => child.kill());
  const base = `http://127.0.0.1:${port}`;
  const H = { 'x-comedy': '1', 'content-type': 'application/json' };
  assert.ok(await waitFor(async () => { try { return (await fetch(`${base}/api/info`, { headers: H })).ok; } catch { return false; } }), `server did not start: ${errText.slice(-600)}`);

  // 1. Slow server: pressing Start returns starting:true, GET reports starting:true, second click via localhost deduplicates.
  const s1 = await (await fetch(`${base}/api/local-engines/start`, { method: 'POST', headers: H, body: JSON.stringify({ url: `http://localhost:${pSlow}` }) })).json();
  assert.equal(s1.ok, true);
  assert.equal(s1.starting, true);
  assert.equal(s1.already, false);

  const s2 = await (await fetch(`${base}/api/local-engines/start`, { method: 'POST', headers: H, body: JSON.stringify({ url: `http://127.0.0.1:${pSlow}` }) })).json();
  assert.equal(s2.ok, true);
  assert.equal(s2.starting, true);
  assert.equal(s2.already, true);

  const mid = await (await fetch(`${base}/api/local-engines?force=1&fast=1`, { headers: H })).json();
  assert.equal(mid.configured.find((t) => t.name === 'SlowSrv')?.starting, true);
  assert.equal(mid.configured.find((t) => t.name === 'LoadingSrv')?.starting, true, 'HTTP 503 server shows as starting');

  assert.ok(await waitFor(async () => {
    const j = await (await fetch(`${base}/api/local-engines?force=1&fast=1`, { headers: H })).json();
    return j.engines.some((e) => e.name === 'SlowSrv' && e.models.some((m) => m.id === 'delayed-model'));
  }, 15000), 'slow server appears in engines once booted');

  // 2. Failing server: pressing Start surfaces the stderr error in GET /api/local-engines.
  await fetch(`${base}/api/local-engines/start`, { method: 'POST', headers: H, body: JSON.stringify({ url: `http://127.0.0.1:${pFail}` }) });
  let failRow = null;
  assert.ok(await waitFor(async () => {
    const j = await (await fetch(`${base}/api/local-engines?force=1&fast=1`, { headers: H })).json();
    failRow = j.configured.find((t) => t.name === 'FailSrv');
    return Boolean(failRow?.startError);
  }, 10000), 'failing server surfaces startError');
  assert.match(failRow.startError, /failed to open model weights/i);

  // 3. Loading server flips from 503 -> 200 and appears in engines.
  is503 = false;
  const done = await (await fetch(`${base}/api/local-engines?force=1&fast=1`, { headers: H })).json();
  assert.ok(done.engines.some((e) => e.name === 'LoadingSrv' && e.models.some((m) => m.id === 'ready-after-503')));
});

test('non-listening CLI commands (COMEDY_NO_LISTEN=1, like comedy models --json) never auto-start saved local engines', { timeout: 60000 }, async () => {
  const [pCmd, pStrata] = [await freePort(), await freePort()]; ports.push(pCmd, pStrata);
  const data = path.join(tmp, 'data-cli-no-start'); fs.mkdirSync(data, { recursive: true });
  const home = path.join(tmp, 'home-cli-no-start'); fs.mkdirSync(home, { recursive: true });
  const marker = path.join(tmp, 'cli-should-not-start.pid');
  const strataCallsBefore = fs.existsSync(STRATA_LOG) ? fs.readFileSync(STRATA_LOG, 'utf8').split('\n').filter((l) => l.startsWith('runtime start')).length : 0;
  fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({
    projectsSeeded: true, localEngineScan: false, ollamaUrl: `http://127.0.0.1:${await freePort()}`,
    localEngines: [
      { name: 'SavedCmd', url: `http://127.0.0.1:${pCmd}`, start: { command: srvLine(pCmd, marker) }, autoStart: true },
      { name: 'SavedStrata', url: `http://127.0.0.1:${pStrata}`, kind: 'strata', start: { strata: 'launch-test' }, autoStart: true },
    ],
  }));
  const env = { ...process.env, COMEDY_DATA: data, COMEDY_LSP_AUTO: '0', COMEDY_CODETOOLS_AUTO: '0', COMEDY_PLAIN_KEYS: '1', COMEDY_IDE_AUTO: '0',
    COMEDY_OBSIDIAN_DATA_BASE: path.join(tmp, 'obs-cli'), USERPROFILE: home, HOME: home, ...strataEnv() };
  delete env.COMEDY_NO_OLLAMA_START; delete env.COMEDY_ENGINE_AUTO;
  const out = await new Promise((resolve) => {
    const child = spawn(node, [path.join(ROOT, 'cli.js'), 'models', '--json'], { cwd: ROOT, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env });
    let stdout = ''; let stderr = '';
    child.stdout.on('data', (d) => { stdout += d; }); child.stderr.on('data', (d) => { stderr += d; });
    const t = setTimeout(() => { child.kill(); resolve({ code: -1, stdout, stderr }); }, 30000);
    child.on('exit', (code) => { clearTimeout(t); resolve({ code, stdout, stderr }); });
  });
  assert.equal(out.code, 0, out.stderr);
  await sleep(600);
  assert.equal(fs.existsSync(marker), false, 'saved command server was not started by CLI models');
  assert.equal(await listening(`http://127.0.0.1:${pCmd}`), false);
  const strataCallsAfter = fs.existsSync(STRATA_LOG) ? fs.readFileSync(STRATA_LOG, 'utf8').split('\n').filter((l) => l.startsWith('runtime start')).length : 0;
  assert.equal(strataCallsAfter, strataCallsBefore, 'saved Strata server was not started by CLI models');
  assert.equal(fs.existsSync(path.join(data, 'engines.json')), false, 'CLI did not join/write engines.json');
});
