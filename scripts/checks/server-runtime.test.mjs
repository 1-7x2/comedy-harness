// Roadmap Step 19: the server runtime. Durable model replies (lib/runtime/streams.js), durable tool runs
// (lib/runtime/toolruns.js), the session runner's leases, adoption, Stop, inbox and hooks (lib/runtime/session-runner.js),
// and the same over HTTP on a real server with a stand-in Ollama: a reply the page stopped reading goes on and can be
// read again whole; a command whose page went away is joined, not run twice. Run: node --test scripts/checks.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createStreamStore } from '../../lib/runtime/streams.js';
import { createToolRuns } from '../../lib/runtime/toolruns.js';
import { createSessionRunner } from '../../lib/runtime/session-runner.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-srvrt-'));
const children = [];
after(() => { for (const c of children) { try { c.kill(); } catch { /* gone */ } } try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch { /* busy */ } });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test('streams: kept as they arrive, read again from any byte, live until they end; a lost server leaves them cut', async () => {
  const dir = path.join(tmp, 'streams');
  const events = [];
  const st = createStreamStore({ dir, onEvent: (t) => events.push(t) });
  const ac = new AbortController();
  const rec = st.open({ id: 's1:m1.0', sessionId: 's1', messageId: 'm1', ac });
  st.head(rec, 200, 'application/x-ndjson');
  st.write(rec, 'one\n'); st.write(rec, 'two\n');
  st.clientGone(rec);
  assert.equal(st.meta('s1:m1.0').clientGone, true);
  const got = []; let ended = '';
  const off = st.attach('s1:m1.0', { from: 4, chunk: (c) => got.push(String(c)), end: (s) => { ended = s; } });
  assert.deepEqual(got, ['two\n'], 'from byte 4: only what came after');
  st.write(rec, 'three\n');
  assert.deepEqual(got, ['two\n', 'three\n'], 'then live');
  st.finish(rec, 'done');
  assert.equal(ended, 'done'); off();
  assert.equal(st.text('s1:m1.0'), 'one\ntwo\nthree\n');
  assert.equal(st.latestFor('s1', 'm1').id, 's1:m1.0');
  const rec2 = st.open({ id: 's1:m1.1', sessionId: 's1', messageId: 'm1', ac: new AbortController() });
  st.write(rec2, 'half');
  assert.equal(st.latestFor('s1', 'm1').id, 's1:m1.1', 'a retry of the same message is the newest');
  assert.equal(st.stopSession('s1'), 1);
  assert.equal(st.meta('s1:m1.1').status, 'stopped');
  assert.ok(events.includes('stream.opened') && events.includes('stream.detached') && events.includes('stream.ended'));
  // A stream the server was still writing when it closed comes back as cut, with what arrived.
  const rec3 = st.open({ id: 's2:m9.0', sessionId: 's2', messageId: 'm9' });
  st.head(rec3, 200, 'text/event-stream'); st.write(rec3, 'data: {"x":1}\n\n');
  await sleep(50); // (the write stream flushes)
  const again = createStreamStore({ dir });
  assert.equal(again.meta('s2:m9.0').status, 'cut');
  assert.equal(again.text('s2:m9.0'), 'data: {"x":1}\n\n');
  st.stopAll(); again.stopAll();
});

test('streams: what a window has seen is on the disk already, and the same reply started again has a file of its own', () => {
  const dir = path.join(tmp, 'streams-disk'); const st = createStreamStore({ dir }); const file = path.join(dir, 'd1_m.0.bin'); const onDisk = () => fs.readFileSync(file, 'utf8');
  const rec = st.open({ id: 'd1:m.0', sessionId: 'd1', messageId: 'm' }); const seen = [];
  st.attach('d1:m.0', { chunk: (c) => seen.push([String(c), onDisk()]), end: () => {} });
  st.write(rec, 'one '); st.write(rec, Buffer.from('zwei – 二'));
  assert.deepEqual(seen, [['one ', 'one '], ['zwei – 二', 'one zwei – 二']], 'the file has it when the window gets it');
  const again = st.open({ id: 'd1:m.0', sessionId: 'd1', messageId: 'm' }); // the old one is stopped
  st.write(again, 'new'); assert.equal(onDisk(), 'new', 'nothing of the old one comes after it');
  st.finish(again); assert.equal(onDisk(), 'new'); st.write(again, 'late'); assert.equal(onDisk(), 'new', 'a finished reply gets no more');
  // No room or no rights on the disk: the reply goes on from memory.
  const blind = createStreamStore({ dir: path.join(file, 'not-a-folder') }); const b = blind.open({ id: 'd2:m.0' }); blind.write(b, 'still here'); assert.equal(blind.text('d2:m.0'), 'still here');
  st.stopAll(); blind.stopAll();
});

test('streams: nobody reading a detached reply for long enough stops it', async () => {
  const st = createStreamStore({ orphanMs: 40 });
  const ac = new AbortController();
  const rec = st.open({ id: 'o1:m.0', sessionId: 'o1', ac });
  st.clientGone(rec);
  await sleep(90);
  assert.equal(ac.signal.aborted, true);
  assert.equal(st.meta('o1:m.0').status, 'stopped');
  st.stopAll();
});

test('tool runs: the same run id joins the run; Stop reaches it; the output tail is kept', async () => {
  const runs = createToolRuns();
  let started = 0;
  const exec = async (signal, run) => { started++; runs.chunk(run, 'working…'); await sleep(60); return { ok: !signal.aborted, output: 'done' }; };
  const a = runs.start('s1:call_1', { sessionId: 's1', tool: 'run_command' }, exec);
  const b = runs.start('s1:call_1', { sessionId: 's1', tool: 'run_command' }, exec);
  assert.equal(a.fresh, true); assert.equal(b.fresh, false);
  assert.equal(await runs.wait('s1:call_1', 0), null, 'still running');
  assert.deepEqual(await b.promise, { ok: true, output: 'done' });
  assert.equal(started, 1, 'run once');
  assert.equal(runs.get('s1:call_1').tail, 'working…');
  assert.deepEqual(await runs.wait('s1:call_1', 0), { ok: true, output: 'done' });
  const c = runs.start('s1:call_2', { sessionId: 's1' }, async (signal) => { await new Promise((r) => signal.addEventListener('abort', r)); return { ok: false, output: 'stopped' }; });
  assert.equal(runs.stopSession('s1'), 1);
  assert.deepEqual(await c.promise, { ok: false, output: 'stopped' });
  assert.equal(runs.meta('s1:call_2').status, 'stopped');
  assert.throws(() => runs.start('bad id with spaces', {}, exec));
  runs.stopAll();
});

test('session runner: one driver per turn, detach and adopt, a lost lease, Stop, the inbox, restart = interrupted', async () => {
  const file = path.join(tmp, 'rt', 'turns.json');
  const bus = [];
  let t = 1000;
  const now = () => t;
  const streams = createStreamStore({ now });
  const toolRuns = createToolRuns({ now });
  const hooks = [];
  const r = createSessionRunner({ file, publish: (type, d) => bus.push([type, d]), streams, toolRuns, now, leaseMs: 1000, runHooks: async (x) => { hooks.push(x.event); return { ran: 1, decision: x.event === 'PreToolUse' ? 'allow' : '' }; } });
  assert.equal(r.begin({ sessionId: 's1', runner: 'w1', turnId: 'u1', model: { provider: 'ollama', name: 'gemma4:e4b' } }).ok, true);
  assert.ok(fs.existsSync(file), 'written before it is announced');
  assert.equal(bus.at(-1)[0], 'turn.started');
  const clash = r.begin({ sessionId: 's1', runner: 'w2' });
  assert.equal(clash.conflict, true, 'another window cannot take a live turn');
  assert.deepEqual(r.adoptable({ runner: 'w2' }), [], 'nothing to adopt while w1 holds it');
  assert.equal(r.beat({ sessionId: 's1', runner: 'w1', step: 1, messageId: 'a1', streamId: 's1:a1.0' }).ok, true);
  assert.equal(bus.at(-1)[0], 'turn.step');
  // The window reloads: its turns are detached at once, and the new window adopts them.
  assert.equal(r.detach({ runner: 'w1' }).detached, 1);
  assert.equal(r.adoptable({ runner: 'w2' }).length, 1);
  const rec = streams.open({ id: 's1:a1.0', sessionId: 's1', messageId: 'a1' }); streams.write(rec, 'partial');
  const ad = r.adopt({ sessionId: 's1', runner: 'w2' });
  assert.equal(ad.ok, true); assert.equal(ad.turn.runner, 'w2'); assert.equal(ad.stream.id, 's1:a1.0');
  assert.equal(r.adopt({ sessionId: 's1', runner: 'w3' }).ok, false, 'one adopter wins');
  assert.equal(r.beat({ sessionId: 's1', runner: 'w1' }).lost, true, 'the old window lets go');
  // A crashed window (no detach): its lease runs out, then the turn can be adopted.
  t += 2000;
  assert.equal(r.adoptable({ runner: 'w4' }).length, 1);
  // The inbox: kept for whoever drives the turn, handed over once.
  r.addInbox({ sessionId: 's1', kind: 'steer', payload: { text: 'use tabs' } });
  assert.equal(r.adopt({ sessionId: 's1', runner: 'w4' }).ok, true);
  assert.deepEqual(r.takeInbox({ sessionId: 's1', runner: 'w4' }).map((x) => x.payload.text), ['use tabs']);
  assert.deepEqual(r.takeInbox({ sessionId: 's1', runner: 'w4' }), []);
  // Stop from any window stops the reply on the server.
  const st = r.stop({ sessionId: 's1' });
  assert.equal(st.streams, 1); assert.equal(streams.meta('s1:a1.0').status, 'stopped');
  assert.equal(r.status('s1').state, 'stopping');
  assert.equal(r.end({ sessionId: 's1', runner: 'w4', status: 'stopped' }).ok, true);
  assert.equal(r.status('s1').state, 'ended');
  // Hooks for every surface: recorded with the turn and announced.
  r.begin({ sessionId: 's2', runner: 'cli', workspace: tmp });
  const hr = await r.fireHook({ sessionId: 's2', event: 'PreToolUse', payload: { tool_name: 'run_command' }, source: 'cli' });
  assert.equal(hr.decision, 'allow');
  assert.deepEqual(hooks, ['PreToolUse']);
  assert.equal(r.status('s2').hooks[0].source, 'cli');
  assert.ok(bus.some(([type, d]) => type === 'hook.fired' && d.event === 'PreToolUse'));
  // A new server: what was running counts as interrupted.
  const r2 = createSessionRunner({ file, now });
  assert.equal(r2.status('s2').state, 'interrupted');
  assert.equal(r2.status('s1').state, 'ended');
  streams.stopAll(); toolRuns.stopAll();
});

const freePort = () => new Promise((resolve, reject) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); }); s.on('error', reject); });

test('over HTTP: a reply keeps going when the page stops reading, is read again whole, and Stop ends it; a command is joined, not run twice', async () => {
  // A stand-in Ollama that writes ten lines, 60 ms apart.
  let closedEarly = 0;
  const fake = http.createServer((req, res) => {
    if (req.url === '/api/version') { res.writeHead(200, { 'content-type': 'application/json' }); res.end('{"version":"0.0.0"}'); return; }
    if (req.url === '/api/tags') { res.writeHead(200, { 'content-type': 'application/json' }); res.end('{"models":[]}'); return; }
    if (req.url !== '/api/chat') { res.writeHead(404); res.end(); return; }
    let body = ''; req.on('data', (d) => { body += d; });
    req.on('end', async () => {
      res.writeHead(200, { 'content-type': 'application/x-ndjson' });
      const slow = /slow/.test(body);
      let gone = false; res.on('close', () => { if (!res.writableFinished) { gone = true; closedEarly++; } });
      for (let i = 0; i < (slow ? 200 : 10) && !gone; i++) { res.write(`${JSON.stringify({ message: { role: 'assistant', content: `w${i} ` }, done: false })}\n`); await sleep(60); }
      if (!gone) res.end(`${JSON.stringify({ message: { role: 'assistant', content: '' }, done: true, done_reason: 'stop' })}\n`);
    });
  });
  const fakePort = await freePort();
  await new Promise((r) => fake.listen(fakePort, '127.0.0.1', r));
  const port = await freePort();
  const ws = path.join(tmp, 'ws'); fs.mkdirSync(ws, { recursive: true });
  const data = path.join(tmp, 'srvdata'); fs.mkdirSync(data, { recursive: true });
  fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ ollamaUrl: `http://127.0.0.1:${fakePort}`, projectsSeeded: true, projects: [], defaultWorkspace: ws, autoStartOllama: false }));
  const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], { env: { ...process.env, COMEDY_PORT: String(port), COMEDY_DATA: data, COMEDY_NO_REVEAL: '1', COMEDY_LSP_AUTO: '0', COMEDY_CODETOOLS_AUTO: '0', COMEDY_NO_LISTEN: '', COMEDY_OBSIDIAN_DATA_BASE: path.join(tmp, 'obs') }, stdio: ['ignore', 'pipe', 'pipe'] });
  children.push(child);
  try {
    await new Promise((resolve, reject) => { const t = setTimeout(() => reject(new Error('server did not start')), 30000); child.stdout.on('data', (d) => { if (/127\.0\.0\.1/.test(String(d))) { clearTimeout(t); resolve(); } }); child.on('exit', (c) => reject(new Error(`server exited ${c}`))); });
    const base = `http://127.0.0.1:${port}`;
    const H = { 'x-comedy': '1', 'content-type': 'application/json' };
    const post = async (p, b) => (await fetch(`${base}${p}`, { method: 'POST', headers: H, body: JSON.stringify(b) })).json();
    const chat = (id, extra = '') => fetch(`${base}/api/llm/ollama`, { method: 'POST', headers: { ...H, 'x-comedy-session': 'chat1', 'x-comedy-message': 'msg1', 'x-comedy-stream': id }, body: JSON.stringify({ path: '/api/chat', payload: { model: 'x', messages: [{ role: 'user', content: `hi ${extra}` }], stream: true } }) });

    // 1. The page reads two lines, then goes away (a reload).
    const r1 = await chat('chat1:msg1.0');
    const reader = r1.body.getReader();
    await reader.read();
    await reader.cancel();
    await sleep(900); // the stand-in finishes its ten lines meanwhile
    assert.equal(closedEarly, 0, 'the reply was not stopped when the page went away');
    const again = await fetch(`${base}/api/runtime/streams/${encodeURIComponent('chat1:msg1.0')}?from=0`, { headers: H });
    assert.equal(again.headers.get('x-comedy-stream-status'), 'done');
    const lines = (await again.text()).trim().split('\n').map((l) => JSON.parse(l));
    assert.equal(lines.filter((l) => !l.done).length, 10, 'every word is there');
    assert.equal(lines.at(-1).done, true);

    // 2. Stop from another window stops a reply that nobody reads any more, on the server.
    const r2 = await chat('chat1:msg1.1', 'slow');
    const rd2 = r2.body.getReader(); await rd2.read(); await rd2.cancel();
    await sleep(150);
    const turns = await post('/api/runtime/turns/stop', { sessionId: 'chat1' });
    assert.equal(turns.streams, 1);
    await sleep(200);
    assert.equal(closedEarly, 1, 'the provider request was stopped');

    // 3. Leases over HTTP: one window drives, a detached turn is adopted by the next.
    assert.equal((await post('/api/runtime/turns/begin', { sessionId: 'chat2', runner: 'winA', turnId: 'u1' })).ok, true);
    const clash = await fetch(`${base}/api/runtime/turns/begin`, { method: 'POST', headers: H, body: JSON.stringify({ sessionId: 'chat2', runner: 'winB' }) });
    assert.equal(clash.status, 409);
    await post('/api/runtime/turns/detach', { runner: 'winA' });
    const list = await (await fetch(`${base}/api/runtime/turns?runner=winB`, { headers: H })).json();
    assert.deepEqual(list.adoptable.map((x) => x.sessionId), ['chat2']);
    assert.equal((await post('/api/runtime/turns/adopt', { sessionId: 'chat2', runner: 'winB' })).ok, true);
    assert.equal((await post('/api/runtime/turns/beat', { sessionId: 'chat2', runner: 'winA' })).lost, true);

    // 4. A command whose page went away is joined by the page that asks again with the same run id.
    const cmd = `node -e "require('fs').appendFileSync('count.txt','x'); setTimeout(()=>console.log('finished'),1200)"`;
    const call = () => fetch(`${base}/api/tools/run_command`, { method: 'POST', headers: H, body: JSON.stringify({ args: { command: cmd }, workspace: ws, sessionId: 'chat3', preset: 'all', runId: 'chat3:call_77', stream: true }) });
    const t1 = await call();
    const tr = t1.body.getReader();
    await sleep(300); await tr.cancel(); // the page reloads while it runs
    const t2 = await call();
    const out = (await t2.text()).trim().split('\n').map((l) => JSON.parse(l)).at(-1);
    assert.equal(out.type, 'result'); assert.equal(out.ok, true); assert.match(out.output, /finished/);
    assert.equal(fs.readFileSync(path.join(ws, 'count.txt'), 'utf8'), 'x', 'the command ran once');
    const st = await (await fetch(`${base}/api/runtime/tools/${encodeURIComponent('chat3:call_77')}`, { headers: H })).json();
    assert.equal(st.status, 'done'); assert.match(st.result.output, /finished/);
  } finally {
    child.kill();
    fake.close();
  }
});

test('hooks: the app and the CLI fire the same events, every event is fired somewhere, and both go through the session runner', async () => {
  const { HOOK_EVENTS } = await import('../../lib/hooks.js');
  const app = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
  const cli = fs.readFileSync(path.join(ROOT, 'cli.js'), 'utf8');
  const srv = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  // Events named where a hook fires: runHooksFor / cliHooks / cliHookBg / runHooks calls, and the
  // "for (const ev of [...])" lists that fire SessionStart and UserPromptSubmit.
  const fired = (src, callers) => {
    const out = new Set();
    for (const c of callers) for (const m of src.matchAll(new RegExp(`\\b${c}\\([^'\\n]*?'([A-Za-z]+)'`, 'g'))) if (HOOK_EVENTS.includes(m[1])) out.add(m[1]);
    for (const m of src.matchAll(/for \(const ev of ([^\n]*)\n[^\n]*(?:runHooksFor|cliHooks)\(/g)) for (const e of m[1].matchAll(/'([A-Za-z]+)'/g)) if (HOOK_EVENTS.includes(e[1])) out.add(e[1]);
    return out;
  };
  // The steps' own hooks (Stop, PostToolBatch) fire in the one turn loop both surfaces run (public/turnloop.js).
  const loopEvents = fired(fs.readFileSync(path.join(ROOT, 'public', 'turnloop.js'), 'utf8'), ['host\\.runHooks']);
  assert.ok(loopEvents.has('Stop') && loopEvents.has('PostToolBatch'), 'the loop fires Stop and PostToolBatch');
  const appEvents = new Set([...fired(app, ['runHooksFor']), ...loopEvents]);
  const cliEvents = new Set([...fired(cli, ['cliHooks', 'cliHookBg']), ...loopEvents]);
  const serverEvents = fired(srv, ['runHooks']);
  assert.deepEqual([...appEvents].sort(), [...cliEvents].sort(), 'the app and the CLI fire the same hook events');
  const missing = HOOK_EVENTS.filter((e) => !appEvents.has(e) && !serverEvents.has(e));
  assert.deepEqual(missing, [], 'every hook event is fired by the loops or by the server');
  const turnRoutes = fs.readFileSync(path.join(ROOT, 'lib', 'routes', 'turn.js'), 'utf8');
  assert.match(turnRoutes, /p === '\/api\/hooks\/run'[\s\S]{0,400}runtimeRunner\.fireHook/, "the app's hooks run through the session runner (lib/routes/turn.js)");
  assert.match(srv, /createTurnRoutes\(\{[^}]*runtimeRunner/, 'server.js gives the turn routes its session runner');
  assert.match(cli, /const cliHooks = async[\s\S]{0,400}srv\.runtimeRunner\.fireHook/, "the CLI's hooks run through the session runner");
});
