// Spawns and talks JSON-lines over stdio with comedy-computer.exe (or, with args, another helper such as macOS's
// osascript running lib/computer/mac-helper.jxa).
import { spawn } from 'node:child_process';
import { buildHelper } from './build.js';

export async function startHelper({ exe, args = [], spawnImpl = spawn } = {}) {
  const exePath = exe || await buildHelper();
  const child = spawnImpl(exePath, args, {
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true,
  });

  await new Promise((resolve, reject) => {
    const onSpawn = () => { child.off('error', onErr); resolve(); };
    const onErr = (err) => { child.off('spawn', onSpawn); reject(err); };
    child.once('spawn', onSpawn);
    child.once('error', onErr);
  });

  let alive = true;
  let nextId = 1;
  let closing = null;
  const pending = new Map();
  const listeners = new Map();
  let stderrTail = '';

  const onProcessExit = () => {
    if (alive) {
      try { child.kill(); } catch { /* ignore */ }
    }
  };
  process.once('exit', onProcessExit);

  let exitResolve;
  const exitPromise = new Promise((r) => { exitResolve = r; });

  function rejectAll(reason) {
    for (const [id, entry] of pending) {
      clearTimeout(entry.timer);
      entry.reject(reason);
      pending.delete(id);
    }
  }

  function dispatchLine(rawLine) {
    const line = rawLine.endsWith('\r') ? rawLine.slice(0, -1) : rawLine;
    if (!line) return;
    let msg;
    try {
      msg = JSON.parse(line);
    } catch {
      return;
    }
    if (!msg || typeof msg !== 'object') return;

    if (msg.id !== undefined && msg.id !== null) {
      const entry = pending.get(msg.id);
      if (!entry) return;
      pending.delete(msg.id);
      clearTimeout(entry.timer);
      if (msg.ok) {
        const { id: _id, ok: _ok, ...payload } = msg;
        entry.resolve(payload);
      } else {
        entry.reject(new Error(msg.error || 'Helper command failed'));
      }
      return;
    }

    if (typeof msg.event === 'string') {
      const set = listeners.get(msg.event);
      if (set) {
        for (const fn of [...set]) {
          try { fn(msg); } catch { /* keep reader alive if a listener throws */ }
        }
      }
      const anySet = listeners.get('*');
      if (anySet) {
        for (const fn of [...anySet]) {
          try { fn(msg); } catch { /* ignore */ }
        }
      }
    }
  }

  // Accumulate chunks in an array until a newline arrives so multi-MB base64 screenshots stay O(n).
  let chunks = [];
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (chunk) => {
    let start = 0;
    let nl = chunk.indexOf('\n');
    if (nl === -1) {
      chunks.push(chunk);
      return;
    }
    while (nl !== -1) {
      const piece = chunk.slice(start, nl);
      const line = chunks.length ? chunks.join('') + piece : piece;
      chunks = [];
      dispatchLine(line);
      start = nl + 1;
      nl = chunk.indexOf('\n', start);
    }
    if (start < chunk.length) {
      chunks.push(chunk.slice(start));
    }
  });

  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (chunk) => {
    stderrTail = (stderrTail + chunk).slice(-2000);
  });

  // Ignore EPIPE on stdin writes that race with child exit; exit handler rejects pending calls cleanly.
  child.stdin.on('error', () => {});

  child.once('exit', (code, signal) => {
    alive = false;
    process.off('exit', onProcessExit);
    if (chunks.length) {
      const tail = chunks.join('');
      chunks = [];
      dispatchLine(tail);
    }
    const extra = stderrTail.trim() ? `: ${stderrTail.trim()}` : '';
    const err = new Error(`Computer helper exited (code=${code}, signal=${signal})${extra}`);
    rejectAll(err);
    exitResolve({ code, signal });
  });

  child.once('error', (err) => {
    alive = false;
    process.off('exit', onProcessExit);
    rejectAll(err);
    exitResolve({ code: null, signal: null, error: err });
  });

  function call(cmd, args = {}, timeoutMs = 20000) {
    if (!alive) {
      return Promise.reject(new Error('Computer helper is not running'));
    }
    const id = nextId++;
    const payload = JSON.stringify({ ...args, id, cmd }) + '\n';

    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        if (!pending.has(id)) return;
        pending.delete(id);
        reject(new Error(`Computer helper command "${cmd}" timed out after ${timeoutMs}ms`));
      }, timeoutMs);
      if (typeof timer.unref === 'function') timer.unref();

      pending.set(id, { resolve, reject, timer });
      try {
        child.stdin.write(payload, 'utf8');
      } catch (err) {
        clearTimeout(timer);
        pending.delete(id);
        reject(err);
      }
    });
  }

  function on(event, fn) {
    let set = listeners.get(event);
    if (!set) {
      set = new Set();
      listeners.set(event, set);
    }
    set.add(fn);
    return () => {
      set.delete(fn);
      if (set.size === 0) listeners.delete(event);
    };
  }

  async function close() {
    if (closing) return closing;
    closing = (async () => {
      if (!alive) {
        await exitPromise;
        return;
      }
      try {
        await call('quit', {}, 1500);
      } catch {
        // Proceed to close stdin and wait/kill.
      }
      try { child.stdin.end(); } catch { /* ignore */ }

      const killTimer = setTimeout(() => {
        if (alive) {
          try { child.kill(); } catch { /* ignore */ }
        }
      }, 2000);
      if (typeof killTimer.unref === 'function') killTimer.unref();

      await exitPromise;
      clearTimeout(killTimer);
    })();
    return closing;
  }

  return {
    call,
    on,
    close,
    pid: child.pid,
    get alive() { return alive; },
  };
}
