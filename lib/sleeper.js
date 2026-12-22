// sleep_timer: the model goes to sleep while something finishes, instead of polling or running a sleep command.
// It wakes on the FIRST of: the timer is up, the watched task ended, "until" matched the task's output, the user
// wrote a message (POST /api/sleep/wake), or Stop (ctx.signal). The wait plan (public/waitplan.js) estimates the
// time from the task's progress and from how long the same command took before (<data>/waits.json), so the first
// timer is about right and later ones follow the real speed. The plan lives per chat + task across several sleeps.
//
// The sleeper never keeps the process alive by itself: its tick is unref'd, so the CLI exits when nothing else is
// pending. It works as a durable tool run (lib/runtime/toolruns.js): the page can reload, and GET /api/sleep still
// shows the timer with its progress.
import fs from 'node:fs';
import path from 'node:path';
import { createWaitPlan, readProgress, waitLabel } from '../public/waitplan.js';

const MIN_MS = 5000, MAX_MS = 30 * 60 * 1000;
const clampMs = (ms) => Math.min(MAX_MS, Math.max(MIN_MS, Math.round(ms)));

// An estimate as a timer people read: whole 5 seconds under two minutes, 15 under ten, whole minutes above (never shorter).
const tidy = (ms) => { const to = ms < 120000 ? 5000 : ms < 600000 ? 15000 : 60000; return clampMs(Math.ceil(ms / to) * to); };

// A command that ONLY sleeps ("sleep 60", "Start-Sleep 60", "timeout /t 60"): its seconds, or null. run_command
// answers these with a pointer to sleep_timer instead of blocking the turn.
export function sleepOnlySeconds(command) {
  const c = String(command || '').trim().replace(/;+\s*$/, '');
  let m = /^sleep\s+(\d+(?:\.\d+)?)\s*([smhd]?)$/i.exec(c);
  if (m) return Number(m[1]) * ({ s: 1, m: 60, h: 3600, d: 86400 }[(m[2] || 's').toLowerCase()] || 1);
  m = /^(?:start-sleep|sleep)(?:\s+-(?:seconds|s))?\s+(\d+(?:\.\d+)?)$/i.exec(c);
  if (m) return Number(m[1]);
  m = /^start-sleep\s+-(?:milliseconds|ms)\s+(\d+)$/i.exec(c);
  if (m) return Number(m[1]) / 1000;
  m = /^timeout(?:\s+\/t)?\s+(\d+)(?:\s+\/nobreak)?$/i.exec(c);
  if (m) return Number(m[1]);
  return null;
}

// What run_command answers a sleep-only command with (the model reads it; the card shows it).
export const sleepPointer = (s) => `This command only sleeps (${Math.round(s)}s). Use sleep_timer instead of blocking: sleep_timer {"seconds": ${Math.round(s)}, "reason": "what you wait for"}. It wakes when the time is up, when a watched task finishes, or when the user writes. For a long job, start it with manage_task start, then sleep_timer with its task_id (leave seconds out to let Comedy Harness estimate).`;

// The same command in the same folder is one history key: whitespace folded, Windows case-insensitive.
const historyKey = (command, cwd) => {
  const lower = process.platform === 'win32' ? (s) => s.toLowerCase() : (s) => s;
  return `${lower(String(command || '').replace(/\s+/g, ' ').trim())}\n${lower(String(cwd || '').replace(/\\/g, '/').replace(/\/+$/, ''))}`;
};

export function createSleeper({ getTask = () => null, publish = () => {}, dataDir = '', now = () => Date.now() } = {}) {
  const active = new Map(); // sleep id -> the timer while it runs
  const plans = new Map(); // `${sessionId}:${taskId}` -> the wait plan, kept across sleeps
  const recorded = new Set(); // task ids already remembered in waits.json
  let seq = 0;
  const file = dataDir ? path.join(dataDir, 'waits.json') : '';
  const loadWaits = () => { try { return JSON.parse(fs.readFileSync(file, 'utf8')) || {}; } catch { return {}; } };
  const saveWaits = (w) => { try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(w)); } catch { /* a read-only data folder never breaks a sleep */ } };

  // How long the same command took before, newest last (the plan takes a robust median of these).
  function historyFor(command, cwd) {
    const runs = loadWaits().keys?.[historyKey(command, cwd)]?.runs;
    return Array.isArray(runs) ? runs.map((r) => Number(r?.ms)).filter((x) => Number.isFinite(x) && x > 0) : [];
  }

  // A finished task's duration is remembered per normalized command + folder: the last 10 runs of each, the newest
  // 300 commands. Only exit code 0, or the same exit code this command usually ends with (a test runner that always
  // exits 1 on failures is still "usual"; a one-off crash is not a duration worth learning).
  function recordTask(entry) {
    if (!entry || recorded.has(entry.id) || !file) return;
    recorded.add(entry.id);
    const code = entry.exitCode;
    if (!Number.isFinite(code) || !(entry.completedAt > entry.createdAt)) return;
    const key = historyKey(entry.command, entry.cwd);
    const w = loadWaits();
    w.keys ||= {};
    const slot = w.keys[key] ||= { runs: [], codes: {} };
    slot.codes[code] = (slot.codes[code] || 0) + 1; // every ending counts towards the usual code, even one not remembered
    const usual = Number(Object.entries(slot.codes).sort((a, b) => b[1] - a[1] || Number(a[0]) - Number(b[0]))[0][0]);
    if (code !== 0 && code !== usual) return; // a one-off crash is not a duration worth learning
    slot.runs.push({ ms: entry.completedAt - entry.createdAt, code, at: entry.completedAt });
    slot.runs = slot.runs.slice(-10);
    const keys = Object.entries(w.keys).sort((a, b) => (b[1].runs.at(-1)?.at || 0) - (a[1].runs.at(-1)?.at || 0)).slice(0, 300);
    w.keys = Object.fromEntries(keys);
    saveWaits(w);
  }

  const samplePlan = (plan, task, t) => {
    const out = task.output || '';
    const prog = readProgress(out);
    plan.sample({ at: t, pct: prog?.pct, done: prog?.done, total: prog?.total, bytes: out.length });
    return prog;
  };

  // The tool itself. args: { seconds?, reason?, task_id?, until? }; ctx: { sessionId, signal }. Returns when the
  // first wake condition happens; the result says why, how long it slept, the progress, the new output and the next step.
  async function sleep(args = {}, ctx = {}) {
    const sessionId = String(ctx.sessionId || 'default');
    const seconds = Number(args.seconds);
    const hasSeconds = Number.isFinite(seconds) && seconds > 0;
    let taskId = args.task_id ? String(args.task_id).trim() : '';
    if (taskId && !getTask(taskId) && getTask(`task_${taskId}`)) taskId = `task_${taskId}`; // (small models leave the "task_" out)
    const reason = String(args.reason || '').slice(0, 200);
    const untilSrc = args.until ? String(args.until) : '';
    let untilRe = null;
    if (untilSrc) { try { untilRe = new RegExp(untilSrc, 'im'); } catch (e) { throw new Error(`until is not a regular expression: ${e.message}`); } }
    const task = taskId ? getTask(taskId) : null;
    if (taskId && !task) throw new Error(`no background task ${taskId} (manage_task list shows them)`);
    if (untilRe && !task) throw new Error('until needs task_id: the background task whose output is watched');
    if (!task && !hasSeconds) throw new Error('give seconds (how long to wait) or task_id (a background task to wait for, from manage_task start); reason says what you wait for');

    const modelMs = hasSeconds ? seconds * 1000 : 0;
    let plan = null, est = null, usedEstimate = false;
    if (task) {
      const key = `${sessionId}:${taskId}`;
      plan = plans.get(key);
      if (!plan) { plan = createWaitPlan({ startedAt: task.createdAt, history: historyFor(task.command, task.cwd), guessMs: modelMs }); plans.set(key, plan); }
      samplePlan(plan, task, now());
      est = plan.next(now());
    }
    // The estimate wins over the model's seconds only when it stands on history or progress and the model is off by
    // more than half; otherwise the model's own value is used (nothing better is known).
    let ms;
    if (task && est && (est.basis === 'history' || est.basis === 'progress') && hasSeconds && Math.abs(modelMs - est.ms) > est.ms / 2) { ms = tidy(est.ms); usedEstimate = true; }
    else if (hasSeconds) ms = Math.min(MAX_MS, Math.max(1000, modelMs));
    else ms = est ? tidy(est.ms) : 60000;

    const startLen = task ? (task.output || '').length : 0;
    const result = (why, sleptMs) => {
      const t = now();
      let prog = null, nextEst = null;
      if (task) {
        prog = samplePlan(plan, task, t);
        if (task.status !== 'running') { recordTask(task); plans.delete(`${sessionId}:${taskId}`); } // the plan lives while the task does
        if (task.status === 'running') nextEst = plan.next(t);
      }
      const parts = [];
      if (why === 'timer') parts.push(`Timer up after ${waitLabel(sleptMs)}.`);
      else if (why === 'task') parts.push(`Task ${taskId} finished (exit code ${task.exitCode ?? '?'}) after ${waitLabel(sleptMs)}.`);
      else if (why === 'matched') parts.push(`Matched /${untilSrc}/ after ${waitLabel(sleptMs)}.`);
      else if (why === 'message') parts.push(`The user wrote a message after ${waitLabel(sleptMs)}.`);
      else if (why === 'user') parts.push(`Woken by the user after ${waitLabel(sleptMs)}.`);
      else parts.push(`Stopped after ${waitLabel(sleptMs)}.`);
      if (usedEstimate) parts.push(`Your ${Math.round(seconds)}s was off: used the estimate (${waitLabel(ms)}) from ${est.basis === 'history' ? 'past runs of this command' : 'the task progress'}.`);
      if (prog?.pct != null) parts.push(`${Math.round(prog.pct)}% after ${waitLabel(t - task.createdAt)}${nextEst?.remainingMs != null ? `, about ${waitLabel(nextEst.remainingMs)} left` : ''}.`);
      if (nextEst?.stuck) parts.push('Output stopped growing: the task may be stuck.');
      const tail = task ? (task.output || '').slice(startLen).split(/\r?\n/).filter((l) => l.trim()).slice(-15).join('\n') : '';
      if (tail) parts.push(`New output:\n${tail}`);
      if (why === 'message') parts.push("Read the user's message now.");
      else if (why === 'stop') parts.push('Stopped by the user.');
      else if (task && task.status !== 'running') parts.push('Read its output with manage_task status.');
      else if (task && nextEst) parts.push(`Not done yet: call sleep_timer again with task_id "${taskId}" and seconds ${Math.round(tidy(nextEst.ms) / 1000)}.`);
      else if (why === 'timer') parts.push('If you still wait for something, call sleep_timer again (or check it with manage_task status).');
      return { text: parts.join('\n'), meta: { sleep: { why, sleptMs, progress: prog ? { pct: prog.pct, done: prog.done, total: prog.total } : null, nextMs: nextEst?.ms ?? null } } };
    };

    // It may already be over: look before sleeping.
    if (task && task.status !== 'running') return result('task', 0);
    if (untilRe && untilRe.test(task.output || '')) return result('matched', 0);

    const id = `slp_${(++seq).toString(36)}_${now().toString(36)}`;
    const startedSleep = now();
    const entry = { id, sessionId, taskId, reason, ms, until: startedSleep + ms, startedAt: startedSleep, progress: null, wake: null, woken: '' };
    active.set(id, entry);
    publish('sleep.started', { sessionId, id, ms, until: entry.until, reason, taskId, label: waitLabel(ms) });
    const signal = ctx.signal;
    const why = await new Promise((resolve) => {
      let done = false; let timer = null;
      const settle = (w) => { if (done) return; done = true; if (timer) clearInterval(timer); signal?.removeEventListener('abort', onAbort); resolve(w); };
      const onAbort = () => settle('stop');
      const check = () => {
        if (signal?.aborted) return settle('stop');
        if (entry.woken) return settle(entry.woken);
        if (task) {
          entry.progress = samplePlan(plan, task, now());
          if (task.status !== 'running') return settle('task');
          if (untilRe && untilRe.test(task.output || '')) return settle('matched');
        }
        if (now() >= entry.until) return settle('timer');
      };
      timer = setInterval(check, 1000); timer.unref?.(); // about every second; never keeps the CLI alive by itself
      entry.wake = (w) => { entry.woken = w === 'message' || w === 'stop' ? w : 'user'; settle(entry.woken); };
      if (signal) { if (signal.aborted) return settle('stop'); signal.addEventListener('abort', onAbort, { once: true }); }
      check();
    });
    active.delete(id);
    publish('sleep.ended', { sessionId, id, why });
    return result(why, now() - startedSleep);
  }

  // Another tool that waits (lib/ciwait.js) shows in the same row and is woken the same way: hold() opens it, sleep(ms)
  // rests until then or until something woke it ('message', 'user' or 'stop'), close() ends it.
  function hold({ sessionId = 'default', kind = '', reason = '', signal } = {}) {
    const id = `slp_${(++seq).toString(36)}_${now().toString(36)}`;
    const entry = { id, sessionId: String(sessionId), kind, taskId: '', reason: String(reason).slice(0, 200), ms: 0, until: now(), startedAt: now(), progress: null, wake: null, woken: '' };
    let rest = null;
    const wakeUp = (w) => { entry.woken ||= w === 'message' || w === 'stop' ? w : 'user'; rest?.(); };
    const onAbort = () => wakeUp('stop');
    entry.wake = wakeUp;
    if (signal?.aborted) onAbort(); else signal?.addEventListener('abort', onAbort, { once: true });
    active.set(id, entry);
    publish('sleep.started', { sessionId: entry.sessionId, id, kind, reason: entry.reason, ms: 0, until: entry.until, taskId: '', label: '' });
    return {
      progress(p) { entry.progress = p; },
      sleep: (ms) => new Promise((resolve) => {
        if (entry.woken) return resolve(entry.woken);
        const t = setTimeout(() => rest?.(), ms);
        rest = () => { clearTimeout(t); rest = null; resolve(entry.woken); };
      }),
      close() {
        signal?.removeEventListener('abort', onAbort);
        if (active.delete(id)) publish('sleep.ended', { sessionId: entry.sessionId, id, why: entry.woken || 'done' });
      },
    };
  }

  // The page calls this when the user sends a message (why 'message') or presses Wake now (why 'user'). Several
  // timers at once in one chat are all woken; with an id, only that one.
  function wake(sessionId, id = '', why = 'user') {
    let n = 0;
    for (const e of active.values()) {
      if (e.sessionId !== String(sessionId || '')) continue;
      if (id && e.id !== id) continue;
      e.wake?.(why === 'message' ? 'message' : 'user');
      n++;
    }
    return n;
  }

  // The sleeping timers of a chat (GET /api/sleep): the same fields as sleep.started, plus progress, so the page can
  // draw a countdown also after a reload.
  function list(sessionId = '') {
    return [...active.values()].filter((e) => !sessionId || e.sessionId === String(sessionId)).map((e) => ({
      id: e.id, sessionId: e.sessionId, ...(e.kind ? { kind: e.kind } : {}), ms: e.ms, until: e.until, reason: e.reason, taskId: e.taskId, label: waitLabel(e.ms), startedAt: e.startedAt, progress: e.progress || null, remainingMs: Math.max(0, e.until - now()),
    }));
  }

  function stopAll() { for (const e of [...active.values()]) e.wake?.('stop'); }

  return { sleep, hold, wake, list, recordTask, stopAll };
}