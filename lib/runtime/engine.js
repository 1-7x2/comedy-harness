// Engine sessions (roadmap Steps 19 and 21): agent sessions that run inside one Comedy Harness process.
//
// The terminal's agent (cli.js run --input-format stream-json) is what ACP sessions, and any other caller that wants a
// headless chat, talk to: one line of JSON in, events out. Each session used to be its own Node process. Here each
// one runs on its own worker thread of the same process instead: the same agent and tools, its own module state (one
// session's chat, tools and settings never leak into another's), and one process for every session an IDE opens.
//
// spawn() looks like child_process.spawn (stdin, stdout, stderr, 'spawn', 'exit', kill()), so a caller swaps it in
// for spawn without changing how it talks to the session. A thread that cannot start (an older runtime, a packaged
// app that cannot load the worker file) falls back to a process for that session, with the same streams.
import { Worker } from 'node:worker_threads';
import { PassThrough } from 'node:stream';
import { EventEmitter } from 'node:events';
import { spawn as nodeSpawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const WORKER_FILE = fileURLToPath(new URL('./engine-worker.js', import.meta.url));

export function createEngine({ fallbackSpawn = nodeSpawn, onEvent = () => {}, workerFile = WORKER_FILE, forceProcess = false } = {}) {
  const sessions = new Map(); // id -> record
  let seq = 0;

  // command: the Node to use for a fallback process; args[0]: cli.js; the rest: its arguments.
  function spawn(command, args = [], opts = {}) {
    const [cliPath, ...cliArgs] = args;
    const proc = new EventEmitter();
    proc.stdin = new PassThrough();
    proc.stdout = new PassThrough();
    proc.stderr = new PassThrough();
    proc.pid = process.pid;
    proc.exitCode = null;
    proc.killed = false;
    const id = `engine-${++seq}`;
    const rec = { id, mode: 'thread', threadId: 0, pid: process.pid, cwd: String(opts.cwd || ''), args: cliArgs.slice(0, 40), startedAt: Date.now(), alive: true };
    sessions.set(id, rec);
    proc.engineId = id;
    let worker = null; let child = null; let online = false; let done = false;

    const finish = (code, signal = null) => {
      if (done) return;
      done = true;
      rec.alive = false;
      proc.exitCode = code;
      sessions.delete(id);
      onEvent('engine.exit', { id, mode: rec.mode, code });
      proc.stdout.end(); proc.stderr.end();
      proc.emit('exit', code, signal);
      proc.emit('close', code, signal);
    };
    if (Array.isArray(opts.stdio) && opts.stdio[0] === 'ignore') proc.stdin.end();

    const useProcess = (why) => {
      rec.mode = 'process';
      rec.why = String(why?.message || why || '').slice(0, 300);
      try { child = fallbackSpawn(command, args, { ...opts, stdio: ['pipe', 'pipe', 'pipe'] }); }
      catch (e) { setImmediate(() => { proc.emit('error', e); finish(1); }); return; }
      proc.pid = child.pid; rec.pid = child.pid;
      child.stdin?.on('error', () => { /* it stopped: exit says so */ });
      proc.stdin.pipe(child.stdin);
      child.stdout?.pipe(proc.stdout, { end: false });
      child.stderr?.pipe(proc.stderr, { end: false });
      child.on('spawn', () => { onEvent('engine.started', { id, mode: 'process', pid: child.pid, why: rec.why }); proc.emit('spawn'); });
      child.on('error', (e) => proc.emit('error', e));
      child.on('exit', (code, signal) => setImmediate(() => finish(code, signal)));
    };
    proc.kill = (signal) => {
      proc.killed = true;
      if (child) { try { child.kill(signal); } catch { /* gone */ } }
      else if (worker) worker.terminate().catch(() => {});
      return true;
    };

    if (forceProcess) { useProcess('processes asked for'); return proc; }
    try {
      worker = new Worker(workerFile, {
        argv: cliArgs.map(String),
        env: { ...(opts.env || process.env), COMEDY_ENGINE_SESSION: '1' },
        workerData: { cliPath, cwd: rec.cwd },
        stdin: true, stdout: true, stderr: true,
      });
    } catch (e) { useProcess(e); return proc; }
    rec.threadId = worker.threadId;
    worker.stdout.pipe(proc.stdout, { end: false });
    worker.stderr.pipe(proc.stderr, { end: false });
    // Started = cli.js loaded on the thread ('online' comes before the module loads, so a missing or broken file would
    // still look started).
    worker.on('message', (msg) => {
      if (msg !== 'loaded' || online) return;
      online = true;
      proc.stdin.pipe(worker.stdin); // (only now: what was written before waits in proc.stdin, so a fallback still gets it)
      onEvent('engine.started', { id, mode: 'thread', threadId: worker.threadId });
      proc.emit('spawn');
    });
    worker.on('error', (e) => {
      if (!online) { const w = worker; worker = null; w.terminate().catch(() => {}); useProcess(e); return; }
      proc.stderr.write(`${e?.stack || e}\n`);
    });
    worker.on('exit', (code) => { if (!child && worker) setImmediate(() => finish(code)); });
    return proc;
  }

  const list = () => [...sessions.values()].map((r) => ({ ...r }));
  function stopAll() { for (const r of sessions.values()) r.alive = false; }
  return { spawn, list, stopAll };
}
