// Checks for the download bar's list and log (lib/downloads.js, 2026-12-07): each download's start, steps and end go
// in logs/downloads.log; one that never finished (the app closed or froze while it ran) shows as "Didn't finish last
// time" on the next start, once; the bar's long poll answers when something changes; a model pull through the Ollama
// proxy shows its progress. Every server here is a throwaway on its own data folder, with a fake Ollama.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-downloads-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));

// A fresh copy of the module each time (its list and log file are module state).
let n = 0;
const fresh = () => import(`${pathToFileURL(path.join(ROOT, 'lib/downloads.js')).href}?copy=${++n}`);
const logOf = (dir) => fs.readFileSync(path.join(dir, 'logs', 'downloads.log'), 'utf8').trim().split('\n').flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } });
// A process ID that was in use a moment ago and isn't any more.
const deadPid = () => spawnSync(process.execPath, ['-e', '0']).pid;

test('a download: start, progress, step and end, in the list and the log', async () => {
  const dl = await fresh();
  const dir = path.join(tmp, 'one');
  dl.initDownloads(dir);
  const d = dl.beginDownload({ name: 'Go 1.27.4', kind: 'code-tools', from: 'https://go.dev/dl/go1.27.4.windows-amd64.zip?x=1' });
  let st = dl.downloadsState();
  assert.equal(st.active.length, 1);
  assert.equal(st.active[0].from, 'go.dev', 'only the host of an address is kept');
  assert.equal(st.active[0].step, 'download');
  d.progress(1000, 4000);
  d.progress(2000);
  st = dl.downloadsState();
  assert.equal(st.active[0].received, 2000);
  assert.equal(st.active[0].total, 4000);
  d.step('unpack');
  d.step('nonsense'); // not a step: ignored
  assert.equal(dl.downloadsState().active[0].step, 'unpack');
  d.done();
  d.fail('late'); // ended already: ignored
  st = dl.downloadsState();
  assert.equal(st.active.length, 0);
  assert.equal(st.recent[0].state, 'done');
  assert.equal(st.recent[0].error, '');
  assert.deepEqual(logOf(dir).map((l) => [l.ev, l.step || '']), [['start', 'download'], ['step', 'unpack'], ['done', '']]);
  assert.ok(logOf(dir).every((l) => l.pid === process.pid && l.name === 'Go 1.27.4' && l.kind === 'code-tools'));
  assert.equal(logOf(dir)[2].bytes, 2000);
  // Unknown kinds and steps fall back instead of breaking the bar.
  const odd = dl.beginDownload({ name: 'x', kind: 'what', step: 'how' });
  assert.equal(dl.downloadsState().active[0].kind, 'code-tools');
  assert.equal(dl.downloadsState().active[0].step, 'download');
  odd.stop();
  assert.equal(dl.downloadsState().recent[0].state, 'stopped');
  assert.equal(logOf(dir).at(-1).ev, 'stopped');
});

test('withDownload: a throw fails it and goes on, a fail inside stays failed', async () => {
  const dl = await fresh();
  dl.initDownloads(path.join(tmp, 'with'));
  await assert.rejects(dl.withDownload({ name: 'a' }, async () => { throw new Error('HTTP 404'); }), /HTTP 404/);
  assert.equal(dl.downloadsState().recent[0].state, 'failed');
  assert.equal(dl.downloadsState().recent[0].error, 'HTTP 404');
  const r = await dl.withDownload({ name: 'b', kind: 'obsidian', step: 'install' }, async (d) => { d.fail('winget did not finish'); return { ok: false }; });
  assert.deepEqual(r, { ok: false });
  assert.equal(dl.downloadsState().recent[0].state, 'failed', 'the done after it is ignored');
  assert.equal(dl.downloadsState().recent[0].error, 'winget did not finish');
  assert.equal(await dl.withDownload({ name: 'c' }, async () => 7), 7);
  assert.equal(dl.downloadsState().recent[0].state, 'done');
  // ✕ on the bar.
  const id = dl.downloadsState().recent[1].id;
  assert.equal(dl.dismissDownload(id), true);
  assert.equal(dl.dismissDownload(id), false);
  assert.ok(!dl.downloadsState().recent.some((e) => e.id === id));
});

test('one that never finished shows once on the next start, with the step it was at', async () => {
  const dir = path.join(tmp, 'crash');
  fs.mkdirSync(path.join(dir, 'logs'), { recursive: true });
  const dead = deadPid();
  const t = new Date(Date.now() - 60000).toISOString();
  const lines = [
    { t, pid: dead, id: 'a', ev: 'start', name: '.NET SDK 11.0.100', kind: 'code-tools', from: 'builds.dotnet.microsoft.com', step: 'download' },
    { t, pid: dead, id: 'a', ev: 'step', name: '.NET SDK 11.0.100', kind: 'code-tools', step: 'unpack' },
    { t, pid: dead, id: 'b', ev: 'start', name: 'gopls', kind: 'code-tools', step: 'build' },
    { t, pid: dead, id: 'b', ev: 'done', name: 'gopls', kind: 'code-tools' },
    { t, pid: dead, id: 'c', ev: 'start', name: 'gemma4:e4b', kind: 'model', step: 'download' },
    { t, pid: dead, id: 'c', ev: 'stopped', name: 'gemma4:e4b', kind: 'model' },
    { t, pid: process.pid, id: 'd', ev: 'start', name: 'still running here', kind: 'plugin', step: 'download' },
  ];
  fs.writeFileSync(path.join(dir, 'logs', 'downloads.log'), `${lines.map((l) => JSON.stringify(l)).join('\n')}\nnot json\n`);
  const dl = await fresh();
  dl.initDownloads(dir);
  const st = dl.downloadsState();
  assert.deepEqual(st.recent.map((e) => [e.name, e.state, e.wasStep]), [['.NET SDK 11.0.100', 'interrupted', 'unpack']]);
  assert.equal(st.active.length, 0);
  assert.equal(st.log, path.join(dir, 'logs', 'downloads.log'));
  const last = logOf(dir).at(-1);
  assert.equal(last.ev, 'interrupted');
  assert.equal(last.id, 'a');
  assert.equal(last.step, 'unpack');
  // The next start knows it was reported.
  const dl2 = await fresh();
  dl2.initDownloads(dir);
  assert.equal(dl2.downloadsState().recent.length, 0);
});

test('the long poll answers at once when behind, on a change, or when its time is up', async () => {
  const dl = await fresh();
  dl.initDownloads(path.join(tmp, 'poll'));
  const v = dl.downloadsState().version;
  assert.equal((await dl.waitDownloads(v - 1)).version, v, 'behind: at once');
  const t0 = Date.now();
  const waiting = dl.waitDownloads(v, 5000);
  setTimeout(() => dl.beginDownload({ name: 'late' }), 60);
  const r = await waiting;
  assert.ok(r.version > v);
  assert.equal(r.active[0].name, 'late');
  assert.ok(Date.now() - t0 < 2000, 'answered on the change, not at the end of the wait');
  const same = await dl.waitDownloads(r.version, 80);
  assert.equal(same.version, r.version, 'nothing changed: the same version when the time is up');
  // Progress many times a second reaches the page at most 4 times a second.
  const d = dl.beginDownload({ name: 'fast' });
  const before = dl.downloadsState().version;
  for (let i = 1; i <= 50; i++) d.progress(i * 100, 5000);
  await new Promise((resolve) => setTimeout(resolve, 300));
  assert.ok(dl.downloadsState().version - before <= 2, `progress bumps: ${dl.downloadsState().version - before}`);
  assert.equal(dl.downloadsState().active.find((e) => e.name === 'fast').received, 5000);
});

test('readBody: the bytes, progress from content-length, checksums as it comes, and a size limit', async () => {
  const dl = await fresh();
  const data = crypto.randomBytes(300000);
  const res = () => new Response(new Blob([data]).stream(), { headers: { 'content-length': String(data.length) } });
  const d = dl.beginDownload({ name: 'file' });
  const buf = await dl.readBody(res(), d, { hashes: ['sha256', 'sha512'] });
  assert.ok(buf.equals(data));
  assert.equal(buf.digests.sha256, crypto.createHash('sha256').update(data).digest('hex'));
  assert.equal(buf.digests.sha512, crypto.createHash('sha512').update(data).digest('hex'));
  const e = dl.downloadsState().active.find((x) => x.id === d.id);
  assert.equal(e.total, data.length);
  assert.equal(e.received, data.length);
  await assert.rejects(dl.readBody(res(), null, { max: 100000 }), /larger than/);
});

test('a model pull through Ollama: layers add up, its steps, success, error, and a cancel', async () => {
  const dl = await fresh();
  const w = dl.watchOllamaPull('gemma4:e4b');
  const send = (o) => w.chunk(new TextEncoder().encode(`${JSON.stringify(o)}\n`));
  send({ status: 'pulling manifest' });
  send({ status: 'pulling aaa', digest: 'sha256:aaa', total: 1000, completed: 500 });
  // A line split across two chunks.
  const half = JSON.stringify({ status: 'pulling bbb', digest: 'sha256:bbb', total: 3000, completed: 1000 });
  w.chunk(new TextEncoder().encode(half.slice(0, 20)));
  w.chunk(new TextEncoder().encode(`${half.slice(20)}\n`));
  let e = dl.downloadsState().active[0];
  assert.equal(e.kind, 'model');
  assert.equal(e.from, 'Ollama');
  assert.deepEqual([e.received, e.total], [1500, 4000]);
  send({ status: 'verifying sha256 digest' });
  assert.equal(dl.downloadsState().active[0].step, 'verify');
  send({ status: 'writing manifest' });
  assert.equal(dl.downloadsState().active[0].step, 'install');
  w.chunk(new TextEncoder().encode(JSON.stringify({ status: 'success' }))); // the last line, without its line break
  w.end(null, 200);
  e = dl.downloadsState().recent[0];
  assert.equal(e.state, 'done');

  const bad = dl.watchOllamaPull('nope:1b');
  bad.chunk(new TextEncoder().encode(`${JSON.stringify({ error: 'pull model manifest: file does not exist' })}\n`));
  bad.end(null, 500);
  assert.equal(dl.downloadsState().recent[0].state, 'failed');
  assert.match(dl.downloadsState().recent[0].error, /does not exist/);

  const cancel = dl.watchOllamaPull('big:70b');
  cancel.end('stopped');
  assert.equal(dl.downloadsState().recent[0].state, 'stopped');

  const cut = dl.watchOllamaPull('cut:1b');
  cut.end(new Error('socket hang up'));
  assert.equal(dl.downloadsState().recent[0].error, 'socket hang up');
});

test('stall watch: a held event loop is logged with what was downloading', async () => {
  const dl = await fresh();
  const said = [];
  dl.watchStalls((t) => said.push(t), { every: 20, limit: 150 });
  dl.beginDownload({ name: 'Go 1.27.4', step: 'unpack' });
  await new Promise((resolve) => setTimeout(resolve, 60));
  const until = Date.now() + 300;
  while (Date.now() < until) { /* hold the loop, like the old synchronous unpacking */ }
  await new Promise((resolve) => setTimeout(resolve, 80));
  assert.equal(said.length, 1, said.join(' | '));
  assert.match(said[0], /^The event loop was held for 0\.\d s; downloading: Go 1\.27\.4 \(unpack\)\.$/);
});

// ---- on a real server: the routes, a model pull through the proxy, and the support bundle's logs
test('server: /api/downloads follows a model pull through the Ollama proxy', { timeout: 60000 }, async () => {
  // A fake Ollama whose /api/pull sends three progress lines and success.
  const fake = http.createServer((req, res) => {
    if (req.url !== '/api/pull') { res.writeHead(404); return res.end(); }
    req.resume();
    res.writeHead(200, { 'content-type': 'application/x-ndjson' });
    const out = [{ status: 'pulling manifest' }, { status: 'pulling x', digest: 'sha256:x', total: 2048, completed: 1024 },
      { status: 'pulling x', digest: 'sha256:x', total: 2048, completed: 2048 }, { status: 'verifying sha256 digest' }, { status: 'success' }];
    let i = 0;
    const tick = () => { if (i < out.length) { res.write(`${JSON.stringify(out[i++])}\n`); setTimeout(tick, 120); } else res.end(); };
    tick();
  });
  await new Promise((resolve) => fake.listen(0, '127.0.0.1', resolve));
  const data = path.join(tmp, 'srv');
  fs.mkdirSync(data, { recursive: true });
  fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ ollamaUrl: `http://127.0.0.1:${fake.address().port}` }));
  const port = 7990 + Math.floor(Math.random() * 9);
  const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
    env: { ...process.env, COMEDY_PORT: String(port), COMEDY_DATA: data, COMEDY_NO_REVEAL: '1', COMEDY_LSP_AUTO: '0', COMEDY_CODETOOLS_AUTO: '0', COMEDY_NO_OLLAMA_START: '1',
      COMEDY_OBSIDIAN_DATA_BASE: path.join(tmp, 'obs'), COMEDY_POLICY_FILE: path.join(tmp, 'nopolicy.json'), COMEDY_MANAGED_DIR: path.join(tmp, 'nomanaged') },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const base = `http://127.0.0.1:${port}`;
  const H = { 'x-comedy': '1', 'content-type': 'application/json' };
  try {
    await new Promise((resolve, reject) => { const t = setTimeout(() => reject(new Error('server did not start')), 20000); child.stdout.on('data', (d) => { if (/127\.0\.0\.1/.test(String(d))) { clearTimeout(t); resolve(); } }); child.on('exit', () => reject(new Error('server exited'))); });
    let st = await (await fetch(`${base}/api/downloads`, { headers: H })).json();
    assert.deepEqual([st.active.length, st.recent.length], [0, 0]);
    assert.equal(st.log, path.join(data, 'logs', 'downloads.log'));
    // The pull, as the page sends it; the bar's long poll sees it start and finish.
    const pulling = fetch(`${base}/api/llm/ollama`, { method: 'POST', headers: H, body: JSON.stringify({ path: '/api/pull', payload: { model: 'tiny:1b', stream: true } }) }).then((r) => r.text());
    st = await (await fetch(`${base}/api/downloads?since=${st.version}`, { headers: H })).json();
    assert.equal(st.active[0]?.name, 'tiny:1b');
    assert.equal(st.active[0].kind, 'model');
    const reply = await pulling;
    assert.match(reply, /"success"/, 'the page still gets the whole reply');
    for (let i = 0; i < 20 && !st.recent.length; i++) st = await (await fetch(`${base}/api/downloads?since=${st.version}`, { headers: H })).json();
    assert.equal(st.recent[0].state, 'done');
    assert.equal(st.recent[0].total, 2048);
    const log = logOf(data);
    assert.deepEqual(log.map((l) => l.ev), ['start', 'step', 'done']);
    // ✕, and a dismiss of something that isn't there.
    assert.deepEqual(await (await fetch(`${base}/api/downloads/dismiss`, { method: 'POST', headers: H, body: JSON.stringify({ id: st.recent[0].id }) })).json(), { ok: true });
    assert.deepEqual(await (await fetch(`${base}/api/downloads/dismiss`, { method: 'POST', headers: H, body: JSON.stringify({ id: 'nope' }) })).json(), { ok: false });
  } finally {
    child.kill();
    fake.close();
  }
});
