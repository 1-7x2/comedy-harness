// sleep_timer: the wait plan (public/waitplan.js), the sleeper (lib/sleeper.js), the tool on a real server, the loop
// guard exceptions and the sleep-only command pointer. Run: node --test scripts/checks/sleeper.test.mjs
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readProgress, createWaitPlan, waitLabel } from '../../public/waitplan.js';
import { createSleeper, sleepOnlySeconds, sleepPointer } from '../../lib/sleeper.js';
import { guardedRun } from '../../public/turnloop.js';
import { newHeartbeat, heartbeatDue, heartbeatSlept } from '../../public/turnend.js';
import { TOOL_ALIASES, TOOL_TRIGGERS } from '../../public/toolrepair.js';
import { EXTRA_TOOL_DEFS } from '../../public/extra-tools.js';
import { READ_TOOLS, NO_ASK_TOOLS } from '../../public/approval.js';
import { checksResult } from '../../public/safety.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-sleeper-'));
const children = [];
after(() => { for (const c of children) { try { c.kill(); } catch { /* gone */ } } try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch { /* busy */ } });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ------------------------------------------------------------------ readProgress: real counters and traps
test('readProgress: reads the newest believable counter, not dates, versions, ratios, paths or coverage text', () => {
  const real = [
    ['Progress: 45%', 45], ['45%', 45], ['[12/80]', 15], ['12/80', 15], ['3 of 12', 25], ['step 4/9', 400 / 9],
    ['Downloading 12/80', 15], ['Tests: 5 passed, 2 failed, 20 total', 35], ['# pass 12\n# tests 80', 15],
    ['ok 12\n1..80', 15], ['12.3M/80.0M', 15.375], ['4.5 MiB of 12 MiB', 37.5], ['collected 80 items\n5 passed', 6.25],
    ['50%[=====>    ] 12.3M  1.2MB/s', 50], ['\x1b[32m45%\x1b[0m', 45], ['file 3/4 done', 75],
  ];
  for (const [text, pct] of real) {
    const r = readProgress(text);
    assert.ok(r, `should read progress from ${JSON.stringify(text)}`);
    assert.ok(Math.abs(r.pct - pct) < 0.01, `${JSON.stringify(text)}: ${r.pct} != ${pct}`);
    assert.ok(r.from, 'from says what matched');
  }
  const traps = [
    '2026-12-15', '12/15/2026', '15.12.2026', 'v1.2.3', 'node 20.11.0', '16/9', '4/3', '21/9', '1/2', '12/15',
    'src/lib/2/3', 'C:\\Users\\me\\proj\\4/9', '100% coverage', '100% test coverage', 'coverage: 100%', '50% off',
    '100% cotton', '80% juice', 'CPU 45%', 'battery 80%', 'accuracy 95%', 'aspect ratio 16/9', '16/9 aspect',
    'version 2/3', 'x45%', '80/12', '0/0', '101%',
  ];
  for (const text of traps) assert.equal(readProgress(text), null, `trap read as progress: ${JSON.stringify(text)}`);
  // The newest believable one wins; a newer trap does not hide an older counter.
  assert.equal(readProgress('45%\n100% coverage\n[12/80]').pct, 15);
  assert.equal(readProgress('16/9\nstep 4/9').done, 4);
  assert.equal(readProgress('no numbers here at all'), null);
  assert.equal(readProgress(''), null);
  // A counter with done/total keeps them; a bare percent does not invent them.
  const c = readProgress('[12/80]');
  assert.equal(c.done, 12); assert.equal(c.total, 80);
  const p = readProgress('45%');
  assert.equal(p.done, null); assert.equal(p.total, null);
});

test('waitLabel: 45s, 1m 30s, 12m, 1h 5m', () => {
  assert.equal(waitLabel(45000), '45s');
  assert.equal(waitLabel(90000), '1m 30s');
  assert.equal(waitLabel(720000), '12m');
  assert.equal(waitLabel(3900000), '1h 5m');
  assert.equal(waitLabel(7200000), '2h');
  assert.equal(waitLabel(0), '0s');
});

// ------------------------------------------------------------------ the plan: fast, slow, slow-start, stalled, no progress
const T0 = 1_000_000;
const runJob = (totalS, stepS, fn) => { const p = createWaitPlan({ startedAt: T0 }); const out = []; for (let s = stepS; s <= totalS; s += stepS) { p.sample({ at: T0 + s * 1000, pct: fn(s), bytes: s * 100 }); out.push({ s, ...p.next(T0 + s * 1000) }); } return out; };

test('plan: a fast job shortens the timers; the estimate stays close to the real remaining time', () => {
  const steps = runJob(60, 10, (s) => (s / 60) * 100); // 100% in 60 s
  for (let i = 1; i < steps.length - 1; i++) assert.ok(steps[i].ms < steps[i - 1].ms, `timer should shrink at ${steps[i].s}s`);
  const at50 = steps.find((x) => x.s === 50);
  assert.ok(Math.abs(at50.remainingMs - 10000) < 2000, `remaining at 50s: ${at50.remainingMs}`);
  assert.equal(at50.basis, 'progress');
  assert.ok(['medium', 'high'].includes(at50.confidence));
  assert.ok(steps.every((x) => x.ms >= 5000 && x.ms <= 1800000), 'always 5 s to 30 min');
});

test('plan: a slower job gets longer timers than a fast one at the same progress', () => {
  const slow = runJob(180, 20, (s) => (s / 180) * 100); // 100% in 180 s
  const fast = runJob(60, 10, (s) => (s / 60) * 100);
  const slowAt60 = slow.find((x) => x.s === 60); // 33%
  const fastAt20 = fast.find((x) => x.s === 20); // 33%
  assert.ok(slowAt60.ms > fastAt20.ms * 2, `slow ${slowAt60.ms} should be much longer than fast ${fastAt20.ms}`);
  assert.ok(Math.abs(slowAt60.remainingMs - 120000) < 20000, `remaining: ${slowAt60.remainingMs}`);
  const last = slow[slow.length - 2]; // 160 s, ~89%
  assert.ok(Math.abs(last.remainingMs - 20000) < 6000, `final estimate error small: ${last.remainingMs}`);
});

test('plan: a slow start does not drag the estimate once progress moves', () => {
  const p = createWaitPlan({ startedAt: T0, guessMs: 120000 });
  const at = (s) => { const pct = s <= 60 ? 0 : s - 60; p.sample({ at: T0 + s * 1000, pct, bytes: s * 10 }); return p.next(T0 + s * 1000); };
  assert.equal(at(0).ms, 120000); // first timer: the model's guess
  at(20);
  const flat = at(40);
  assert.equal(flat.basis, 'growth'); // stalled at 0%: half the time passed
  assert.equal(flat.ms, 20000);
  at(60); at(80);
  const moving = at(100); // 40%, real speed 1%/s since 60 s
  assert.equal(moving.basis, 'progress');
  assert.ok(Math.abs(moving.remainingMs - 60000) < 8000, `slow-start remaining: ${moving.remainingMs}`);
  assert.ok(at(120).ms < moving.ms, 'timer shrinks as the real speed becomes clear');
  assert.ok(Math.abs(at(140).remainingMs - 20000) < 5000);
});

test('plan: stalled progress and no progress numbers wait half the time passed, growing without doubling', () => {
  const stalled = createWaitPlan({ startedAt: T0 });
  for (let s = 10; s <= 60; s += 10) stalled.sample({ at: T0 + s * 1000, pct: 30, bytes: s * 500 });
  assert.equal(stalled.next(T0 + 60000).ms, 60000); // the first timer: no history, no guess: 60 s
  const n = stalled.next(T0 + 60000); // the next wait: half the time passed
  assert.equal(n.basis, 'growth');
  assert.equal(n.ms, 30000); // half of 60 s
  assert.equal(n.stuck, false); // output still grows
  // Output stops for much longer than its usual gaps: it may be stuck.
  const stuck = stalled.next(T0 + 200000);
  assert.equal(stuck.stuck, true);
  assert.match(stuck.why, /stuck/);
  // No numbers at all: first 60 s, then half the time passed each time.
  const blind = createWaitPlan({ startedAt: T0 });
  assert.equal(blind.next(T0).ms, 60000);
  const ms = [];
  for (let s = 60; s <= 240; s += 60) { blind.sample({ at: T0 + s * 1000, bytes: s * 500 }); ms.push(blind.next(T0 + s * 1000).ms); }
  assert.deepEqual(ms, [30000, 60000, 90000, 120000]);
});

test('plan: history sets the first timer (robust median minus elapsed); guesses and clamps', () => {
  const h = createWaitPlan({ startedAt: T0, history: [50000, 60000, 70000, 500000] });
  const first = h.next(T0 + 10000);
  assert.equal(first.basis, 'history');
  assert.equal(first.ms, 55000); // median 65 s minus 10 s, the outlier ignored
  assert.equal(first.remainingMs, 55000);
  assert.match(first.why, /past runs/);
  assert.equal(createWaitPlan({ startedAt: T0, history: [100] }).next(T0).ms, 5000); // floor
  const tiny = createWaitPlan({ startedAt: 0 });
  tiny.sample({ at: 1000, pct: 0.01 });
  assert.equal(tiny.next(1000).ms, 1800000); // ceiling
  assert.equal(createWaitPlan({ startedAt: T0 }).next(T0).basis, 'default');
});

// ------------------------------------------------------------------ the sleeper unit: history file, usual exit code
test('sleeper: waits.json keeps the last 10 runs per command, usual exit codes, not one-off crashes', () => {
  const dir = path.join(tmp, 'waits');
  const sl = createSleeper({ dataDir: dir });
  const entry = (id, command, code, ms) => ({ id, command, cwd: tmp, createdAt: 1000, completedAt: 1000 + ms, exitCode: code, status: code === 0 ? 'done' : 'error' });
  for (let i = 0; i < 12; i++) sl.recordTask(entry(`ok${i}`, 'npm run build', 0, 1000 + i));
  for (let i = 0; i < 3; i++) sl.recordTask(entry(`fail${i}`, 'npm test', 1, 2000 + i)); // always 1: that is its usual
  sl.recordTask(entry('crash', 'npm test', 137, 500)); // one-off crash: not learned
  sl.recordTask(entry('killed', 'npm run build', null, 9000)); // killed: no exit code, not learned
  const w = JSON.parse(fs.readFileSync(path.join(dir, 'waits.json'), 'utf8'));
  const keys = Object.keys(w.keys);
  assert.equal(keys.length, 2);
  const build = w.keys[keys.find((k) => k.includes('npm run build'))];
  const testKey = w.keys[keys.find((k) => k.includes('npm test'))];
  assert.equal(build.runs.length, 10, 'last 10 only');
  assert.equal(build.runs[0].ms, 1002, 'newest 10 kept');
  assert.equal(testKey.runs.length, 3, 'the usual failure code is learned');
  assert.ok(testKey.runs.every((r) => r.code === 1), 'the crash is not in the history');
  // Normalized: extra whitespace and (on Windows) case are the same command.
  sl.recordTask(entry('spacey', '  npm   run   build  ', 0, 1500));
  const w2 = JSON.parse(fs.readFileSync(path.join(dir, 'waits.json'), 'utf8'));
  assert.equal(Object.keys(w2.keys).length, 2, 'whitespace folds into the same key');
});

test('sleepOnlySeconds: pure sleeps are recognized, anything else is not', () => {
  assert.equal(sleepOnlySeconds('sleep 60'), 60);
  assert.equal(sleepOnlySeconds('sleep 2m'), 120);
  assert.equal(sleepOnlySeconds('sleep 0.5'), 0.5);
  assert.equal(sleepOnlySeconds('Start-Sleep 60'), 60);
  assert.equal(sleepOnlySeconds('Start-Sleep -Seconds 60'), 60);
  assert.equal(sleepOnlySeconds('Start-Sleep -Milliseconds 60000'), 60);
  assert.equal(sleepOnlySeconds('timeout /t 60'), 60);
  assert.equal(sleepOnlySeconds('timeout /t 60 /NOBREAK'), 60);
  assert.equal(sleepOnlySeconds('timeout 60'), 60);
  assert.equal(sleepOnlySeconds('sleep 60;'), 60);
  assert.equal(sleepOnlySeconds('sleep 60 && echo hi'), null);
  assert.equal(sleepOnlySeconds('echo sleep 60'), null);
  assert.equal(sleepOnlySeconds('npm test'), null);
  assert.match(sleepPointer(60), /sleep_timer/);
});

// ------------------------------------------------------------------ the loop guards let sleep_timer repeat
test('guardedRun: the same sleep_timer call again is its normal loop, not a doom loop', async () => {
  const holder = {};
  let runs = 0;
  const tc = { id: 'c1', name: 'sleep_timer', args: { seconds: 60, task_id: 't1' } };
  const exec = async () => { runs++; return { ok: true, output: 'slept', meta: { sleep: { why: 'timer', sleptMs: 1000 } } }; };
  for (let i = 0; i < 4; i++) {
    const r = await guardedRun(holder, tc, exec);
    assert.equal(r.ok, true);
    assert.equal(r.output, 'slept', 'no repeat reminder on a normal wait loop');
  }
  assert.equal(runs, 4, 'every sleep ran');
  // A failing sleep_timer is not blocked on the same arguments either.
  let fails = 0;
  const bad = { id: 'c2', name: 'sleep_timer', args: { seconds: 60 } };
  for (let i = 0; i < 3; i++) await guardedRun(holder, bad, async () => { fails++; return { ok: false, output: 'Error: no task' }; });
  assert.equal(fails, 3);
  // Other tools keep the guard: the same successful read a third time is skipped (DeepSeek Harness).
  let readRuns = 0;
  const read = { id: 'c3', name: 'read_file', args: { path: 'x.js' } };
  for (let i = 0; i < 3; i++) await guardedRun(holder, read, async () => { readRuns++; return { ok: true, output: 'content' }; }, { readOnly: true });
  assert.ok(readRuns < 3, 'the repeat guard still applies to other tools');
});

test('heartbeat: time asleep is not silence', () => {
  const now = 1_000_000;
  const hb = newHeartbeat(now);
  hb.since = now;
  assert.equal(heartbeatDue(hb, now + 150000), true); // 2.5 min of quiet would nudge
  heartbeatSlept(hb, 150000, now + 150000); // ...but it was asleep
  assert.equal(heartbeatDue(hb, now + 150000 + 60000), false, 'a minute after waking is not quiet enough');
  assert.equal(heartbeatDue(hb, now + 150000 + 130000), true, 'real silence still nudges');
  heartbeatSlept(null, 1000); // no heartbeat (a helper): nothing to do
});

test('registrations: sleep_timer is defined, aliased, triggered, allowed without asking, and own', () => {
  assert.ok(EXTRA_TOOL_DEFS.some((t) => t.name === 'sleep_timer'), 'in EXTRA_TOOL_DEFS (page and CLI)');
  for (const a of ['sleep', 'wait', 'timer', 'set_timer']) assert.equal(TOOL_ALIASES[a], 'sleep_timer');
  const trig = TOOL_TRIGGERS.find(([n]) => n === 'sleep_timer');
  assert.ok(trig, 'in TOOL_TRIGGERS');
  assert.ok(trig[1].test('wait for the build to finish'));
  assert.ok(trig[1].test('set a timer'));
  assert.ok(trig[1].test('go to sleep while it runs'));
  assert.ok(READ_TOOLS.has('sleep_timer'));
  assert.ok(NO_ASK_TOOLS.has('sleep_timer'));
  assert.equal(checksResult('sleep_timer'), false, 'its result is the harness own, not outside data');
});

// ------------------------------------------------------------------ the real tool on a real server
test('over HTTP: sleep_timer wakes on task end, until, message, Stop; history is used the second time', async () => {
  const ws = path.join(tmp, 'ws'); fs.mkdirSync(ws, { recursive: true });
  const data = path.join(tmp, 'data'); fs.mkdirSync(data, { recursive: true });
  fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ projectsSeeded: true, projects: [], defaultWorkspace: ws, autoStartOllama: false }));
  const port = 7783;
  const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
    env: { ...process.env, COMEDY_PORT: String(port), COMEDY_DATA: data, COMEDY_OUTPUT_DIR: path.join(tmp, 'out'), COMEDY_OBSIDIAN_DATA_BASE: path.join(tmp, 'obs'), COMEDY_CODETOOLS_AUTO: '0', COMEDY_LSP_AUTO: '0', COMEDY_ENGINE_AUTO: '0', COMEDY_NO_OLLAMA_START: '1', COMEDY_IDE_AUTO: '0', COMEDY_NO_REVEAL: '1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  children.push(child);
  let stderr = '';
  child.stderr.on('data', (d) => { stderr += d; });
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`server did not start: ${stderr.slice(-800)}`)), 30000);
    child.stdout.on('data', (d) => { if (/127\.0\.0\.1/.test(String(d))) { clearTimeout(t); resolve(); } });
    child.on('exit', (c) => reject(new Error(`server exited ${c}: ${stderr.slice(-800)}`)));
  });
  const base = `http://127.0.0.1:${port}`;
  const H = { 'x-comedy': '1', 'content-type': 'application/json' };
  const post = async (p, b) => (await fetch(`${base}${p}`, { method: 'POST', headers: H, body: JSON.stringify(b) })).json();
  const get = async (p) => (await fetch(`${base}${p}`, { headers: H })).json();
  const tool = (name, args, extra = {}) => post(`/api/tools/${name}`, { args, workspace: ws, sessionId: 'slp', preset: 'all', ...extra });
  const startTask = async (command, sessionId = 'slp') => {
    const r = await tool('manage_task', { action: 'start', command }, { sessionId });
    assert.equal(r.ok, true, r.output);
    return r.meta.task.id;
  };
  const waitTask = async (id, ms = 8000) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      const r = await tool('manage_task', { action: 'status', task_id: id });
      if (r.meta?.task?.status && r.meta.task.status !== 'running') return r;
      await sleep(150);
    }
    throw new Error(`task ${id} did not finish in ${ms} ms`);
  };
  // A durable streamed call: the result promise, and a way to walk away (a page reload).
  const streamTool = async (name, args, { sessionId, runId }) => {
    const res = await fetch(`${base}/api/tools/${name}`, { method: 'POST', headers: H, body: JSON.stringify({ args, workspace: ws, sessionId, preset: 'all', runId, stream: true }) });
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = '';
    const result = (async () => {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) return null;
        buf += dec.decode(value, { stream: true });
        let i;
        while ((i = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, i); buf = buf.slice(i + 1);
          if (!line.trim()) continue;
          const j = JSON.parse(line);
          if (j.type === 'result') return j;
        }
      }
    })();
    return { result, cancel: () => reader.cancel().catch(() => {}) };
  };

  try {
    // 1. Wakes when the task ends early (the model asked for 60 s; the job takes ~1 s).
    const progCmd = `node -e "let i=0;const t=setInterval(()=>{i+=10;console.log('Progress: '+i+'%');if(i>=100){clearInterval(t);process.exit(0)}},100)"`;
    const tid = await startTask(progCmd);
    const r1 = await tool('sleep_timer', { seconds: 60, task_id: tid, reason: 'the progress job' });
    assert.equal(r1.ok, true, r1.output);
    assert.equal(r1.meta.sleep.why, 'task');
    assert.ok(r1.meta.sleep.sleptMs < 45000, `slept ${r1.meta.sleep.sleptMs}`); // (well before the 60 s; starting the job alone can take 10 s on a busy PC)
    assert.match(r1.output, /exit code 0/);
    assert.match(r1.output, /manage_task status/);
    assert.match(r1.output, /Progress: 100%/);

    // 2. A task that is already done: looked at before sleeping, no wait at all.
    const doneId = await startTask(`node -e "console.log('already done')"`);
    await waitTask(doneId);
    assert.equal((await tool('sleep_timer', { task_id: doneId.replace(/^task_/, ''), seconds: 60 })).meta.sleep.why, 'task', 'the id without "task_" is the same job');
    const r2 = await tool('sleep_timer', { task_id: doneId, seconds: 60 });
    assert.equal(r2.meta.sleep.why, 'task');
    assert.ok(r2.meta.sleep.sleptMs < 1000, 'checked right away');

    // 3. until: wakes when the regex matches, while the task keeps running.
    const untilId = await startTask(`node -e "setTimeout(()=>console.log('READY'),300);setTimeout(()=>{},8000)"`);
    const r3 = await tool('sleep_timer', { task_id: untilId, until: 'READY', seconds: 60, reason: 'the ready line' });
    assert.equal(r3.meta.sleep.why, 'matched');
    assert.ok(r3.meta.sleep.sleptMs < 6000);
    assert.match(r3.output, /READY/);
    await tool('manage_task', { action: 'kill', task_id: untilId });

    // 4. The user writes: GET /api/sleep shows the timer (also after a reload), wake ends it, events announce both.
    const evRes = await fetch(`${base}/api/events?sessionId=slpmsg`, { headers: H });
    const events = [];
    const evReader = evRes.body.getReader();
    const evDone = (async () => {
      const dec = new TextDecoder(); let buf = '';
      try {
        for (;;) {
          const { done, value } = await evReader.read();
          if (done) break;
          buf += dec.decode(value, { stream: true });
          let i;
          while ((i = buf.indexOf('\n\n')) >= 0) {
            const block = buf.slice(0, i); buf = buf.slice(i + 2);
            const line = block.split('\n').find((l) => l.startsWith('data: '));
            if (line) events.push(JSON.parse(line.slice(6)));
          }
        }
      } catch { /* closed */ }
    })();
    const msgCall = await streamTool('sleep_timer', { seconds: 60, reason: 'the user may write' }, { sessionId: 'slpmsg', runId: 'slpmsg:call_1' });
    await sleep(400);
    const list = await get('/api/sleep?sessionId=slpmsg');
    assert.equal(list.timers.length, 1);
    assert.equal(list.timers[0].ms, 60000);
    assert.equal(list.timers[0].label, '1m');
    assert.equal(list.timers[0].reason, 'the user may write');
    assert.ok(list.timers[0].until > Date.now());
    const woken = await post('/api/sleep/wake', { sessionId: 'slpmsg', why: 'message' });
    assert.equal(woken.woken, 1);
    const r4 = await msgCall.result;
    assert.equal(r4.ok, true);
    assert.equal(r4.meta.sleep.why, 'message');
    assert.match(r4.output, /Read the user's message now/);
    assert.deepEqual((await get('/api/sleep?sessionId=slpmsg')).timers, []);
    // Several timers at once in one chat are all woken.
    const twoA = await streamTool('sleep_timer', { seconds: 60 }, { sessionId: 'slptwo', runId: 'slptwo:call_a' });
    const twoB = await streamTool('sleep_timer', { seconds: 60 }, { sessionId: 'slptwo', runId: 'slptwo:call_b' });
    await sleep(300);
    assert.equal((await get('/api/sleep?sessionId=slptwo')).timers.length, 2);
    assert.equal((await post('/api/sleep/wake', { sessionId: 'slptwo', why: 'user' })).woken, 2);
    assert.equal((await twoA.result).meta.sleep.why, 'user');
    assert.equal((await twoB.result).meta.sleep.why, 'user');
    await sleep(200);
    const started = events.filter((e) => e.type === 'sleep.started' && e.data.sessionId === 'slpmsg');
    const ended = events.filter((e) => e.type === 'sleep.ended' && e.data.sessionId === 'slpmsg');
    assert.equal(started.length, 1);
    assert.equal(started[0].data.label, '1m');
    assert.equal(started[0].data.ms, 60000);
    assert.equal(ended.length, 1);
    assert.equal(ended[0].data.why, 'message');
    evReader.cancel().catch(() => {});
    await evDone;

    // 5. Stop ends it at once: a durable run stopped from another window, and a plain request walked away from.
    const stopCall = await streamTool('sleep_timer', { seconds: 60, reason: 'stop me' }, { sessionId: 'slpstop', runId: 'slpstop:call_1' });
    await sleep(300);
    await stopCall.cancel(); // the page reloads; the run goes on
    assert.equal((await get('/api/sleep?sessionId=slpstop')).timers.length, 1, 'still sleeping after the reload');
    const stopped = await post('/api/runtime/turns/stop', { sessionId: 'slpstop' });
    assert.ok(stopped.toolRuns >= 1);
    const st = await get('/api/runtime/tools/slpstop:call_1?wait=4000');
    assert.equal(st.status, 'stopped');
    assert.match(st.result.output, /Stopped/);
    assert.equal(st.result.meta.sleep.why, 'stop');
    assert.deepEqual((await get('/api/sleep?sessionId=slpstop')).timers, []);
    // A non-durable call whose request goes away (Stop on a live page): the timer is gone too.
    const ac = new AbortController();
    const live = fetch(`${base}/api/tools/sleep_timer`, { method: 'POST', headers: H, body: JSON.stringify({ args: { seconds: 60 }, workspace: ws, sessionId: 'slplive', preset: 'all' }), signal: ac.signal }).catch(() => null);
    await sleep(300);
    ac.abort();
    await live;
    await sleep(300);
    assert.deepEqual((await get('/api/sleep?sessionId=slplive')).timers, []);

    // 6. History: the same command a second time gets its first timer from the remembered duration, and a wild
    //    model guess is corrected by the estimate.
    //    The job takes 2 s, so it still runs when the timer is set, also on a busy machine.
    const histCmd = `node -e "setTimeout(()=>console.log('history probe'),2000)"`;
    const h1 = await startTask(histCmd);
    await waitTask(h1);
    const waits = JSON.parse(fs.readFileSync(path.join(data, 'waits.json'), 'utf8'));
    const histKey = Object.keys(waits.keys).find((k) => k.includes('history probe'));
    assert.ok(histKey, 'the finished task was remembered');
    assert.ok(waits.keys[histKey].runs.length >= 1);
    const h2 = await startTask(histCmd);
    const r6 = await tool('sleep_timer', { task_id: h2, seconds: 600, reason: 'the same command again' });
    assert.equal(r6.meta.sleep.why, 'task');
    assert.match(r6.output, /used the estimate/, 'the 600 s guess was corrected');
    assert.match(r6.output, /past runs/, 'from history');
    await waitTask(h2);

    // 7. A run_command that only sleeps is answered with the pointer, not run.
    for (const command of ['sleep 60', 'Start-Sleep 60', 'timeout /t 60']) {
      const p = await tool('run_command', { command });
      assert.equal(p.ok, true);
      assert.match(p.output, /sleep_timer/, command);
      assert.equal(p.meta.sleepPointer, true, command);
    }
    const shortSleep = await tool('run_command', { command: 'sleep 1', timeout_seconds: 10 }); // 5 s or less still runs
    assert.equal(shortSleep.meta?.sleepPointer, undefined);
    assert.match(shortSleep.output, /exit code 0/);

    // 8. Nothing to wait for and no seconds: an error that says what to give; bad arguments are plain errors.
    const e1 = await tool('sleep_timer', {});
    assert.equal(e1.ok, false);
    assert.match(e1.output, /seconds/);
    assert.match(e1.output, /task_id/);
    const e2 = await tool('sleep_timer', { until: 'x' });
    assert.match(e2.output, /until needs task_id/);
    const e3 = await tool('sleep_timer', { task_id: 'task_nope' });
    assert.match(e3.output, /no background task/);
    const e4 = await tool('sleep_timer', { task_id: h2, until: '(' });
    assert.match(e4.output, /not a regular expression/);
  } finally {
    child.kill();
  }
});
// Looked at every second, the way the sleeper does, for jobs whose numbers change slowly, start again or stand still.
test('plan: a job at 1% a minute, a second bar, a job that stands still, and a known command that is slower today', () => {
  const run = (pct, { history = [], upTo }) => { const p = createWaitPlan({ startedAt: T0, history }); p.next(T0); for (let s = 0; s <= upTo; s++) p.sample({ at: T0 + s * 1000, pct: pct(s), bytes: s * 50 }); return p.next(T0 + upTo * 1000); };
  const slow = run((s) => Math.floor(s / 60), { upTo: 600 }); // 10% after 10 minutes: 90 minutes left
  assert.equal(slow.basis, 'progress', 'the same number for a minute is not standing still');
  assert.ok(Math.abs(slow.remainingMs - 90 * 60000) < 5 * 60000, `slow job: ${slow.remainingMs}`);
  const second = run((s) => (s < 200 ? Math.floor(s / 2) : Math.floor((s - 200) / 2)), { upTo: 260 }); // the second bar at 30%
  assert.ok(Math.abs(second.remainingMs - 140000) < 15000, `second bar: ${second.remainingMs}`);
  const still = run((s) => (s < 120 ? Math.floor(s / 3) : 40), { upTo: 600 });
  assert.equal(still.basis, 'growth', 'eight minutes at 40% say nothing about the rest');
  const known = [470000, 485000, 500000];
  assert.equal(run(() => null, { history: known, upTo: 240 }).basis, 'history', 'woken half-way: what usually is left');
  const late = run(() => null, { history: known, upTo: 600 });
  assert.equal(late.basis, 'growth'); assert.ok(late.ms < 485000, 'longer than ever before: not the whole usual time again');
});
