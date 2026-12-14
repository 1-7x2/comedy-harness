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
import { strataCli, strataProfiles, findStart, cleanStart, startLine, launch, listening, startSavedServers, commandOnPort } from '../../lib/serverstart.js';
import { detectLocalEngines, configuredLocalTargets } from '../../lib/localengines.js';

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
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* busy */ }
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
