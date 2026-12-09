// Durable tool runs (roadmap Step 19). A tool call the page asked for runs on the server under the call's own run id
// (`<chat>:<tool call id>`), and keeps running when the window that asked goes away (a reload, a crash): only Stop
// stops it. The window that picks the turn up again asks for the same run id and gets the same run: waited for when
// it still runs, its result when it is done. So a command is never started twice for one tool call.
const ID_RE = /^[A-Za-z0-9_.:-]{1,200}$/;
export const isRunId = (id) => typeof id === 'string' && ID_RE.test(id);

export function createToolRuns({ keepMs = 30 * 60 * 1000, tailMax = 16000, now = () => Date.now(), onEvent = () => {} } = {}) {
  const runs = new Map(); // id -> run

  const metaOf = (r) => ({ id: r.id, sessionId: r.sessionId, turnId: r.turnId, tool: r.tool, toolCallId: r.toolCallId, status: r.status, startedAt: r.startedAt, endedAt: r.endedAt || 0, ok: r.result ? r.result.ok !== false : null });

  // exec(signal, run) runs the tool; a second start with the same id joins the first (fresh: false).
  function start(id, { sessionId = '', turnId = '', tool = '', toolCallId = '' } = {}, exec) {
    if (!isRunId(id)) throw new Error('bad run id');
    const had = runs.get(id);
    if (had && had.status !== 'stopped') return { run: had, promise: had.promise, fresh: false };
    const ac = new AbortController();
    const run = { id, sessionId: String(sessionId), turnId: String(turnId), tool: String(tool), toolCallId: String(toolCallId), status: 'running', startedAt: now(), endedAt: 0, ac, result: null, tail: '', listeners: new Set(), nested: [] };
    runs.set(id, run);
    onEvent('toolrun.started', metaOf(run));
    run.promise = (async () => {
      let result;
      try { result = await exec(ac.signal, run); }
      catch (e) { result = { ok: false, output: `Error: ${e?.message || e}` }; }
      run.result = result;
      run.status = ac.signal.aborted ? 'stopped' : 'done';
      run.endedAt = now();
      for (const l of [...run.listeners]) { try { l.end?.(result); } catch { /* gone */ } }
      run.listeners.clear();
      onEvent('toolrun.ended', metaOf(run));
      return result;
    })();
    return { run, promise: run.promise, fresh: true };
  }

  // What a streamed tool prints while it runs (run_command): kept (the last tailMax characters) for a window that
  // joins later, and passed to the windows reading it now.
  function chunk(run, text) {
    if (!run) return;
    run.tail = (run.tail + text).slice(-tailMax);
    for (const l of [...run.listeners]) { try { l.chunk?.(text); } catch { run.listeners.delete(l); } }
  }
  function nested(run, call) {
    if (!run) return;
    run.nested.push(call); if (run.nested.length > 200) run.nested.shift();
    for (const l of [...run.listeners]) { try { l.nested?.(call); } catch { run.listeners.delete(l); } }
  }
  function listen(id, l) {
    const run = runs.get(id);
    if (!run) return () => {};
    run.listeners.add(l);
    return () => run.listeners.delete(l);
  }

  // The result, waiting up to ms for a run that still goes; null when it is still running then (or unknown).
  async function wait(id, ms = 0) {
    const run = runs.get(id);
    if (!run) return null;
    if (run.result) return run.result;
    if (!ms) return null;
    let t;
    const timeout = new Promise((r) => { t = setTimeout(() => r(null), ms); t.unref?.(); });
    const r = await Promise.race([run.promise, timeout]);
    clearTimeout(t);
    return r;
  }

  function stop(id) {
    const run = runs.get(id);
    if (!run || run.status !== 'running') return false;
    try { run.ac.abort(); } catch { /* gone */ }
    return true;
  }
  function stopSession(sessionId) {
    let n = 0;
    for (const r of runs.values()) if (r.sessionId === sessionId && r.status === 'running' && stop(r.id)) n++;
    return n;
  }
  const get = (id) => runs.get(id) || null;
  const meta = (id) => (runs.has(id) ? metaOf(runs.get(id)) : null);
  const list = (sessionId = '') => [...runs.values()].filter((r) => !sessionId || r.sessionId === sessionId).map(metaOf);

  function sweep() {
    const t = now();
    for (const r of [...runs.values()]) if (r.status !== 'running' && t - r.endedAt > keepMs) runs.delete(r.id);
  }
  const sweepTimer = setInterval(sweep, Math.min(keepMs, 5 * 60 * 1000));
  sweepTimer.unref?.();
  function stopAll() { clearInterval(sweepTimer); for (const r of runs.values()) if (r.status === 'running') stop(r.id); }

  return { start, chunk, nested, listen, wait, stop, stopSession, get, meta, list, sweep, stopAll };
}
