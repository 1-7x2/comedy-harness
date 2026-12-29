// HTTP routes of the server runtime (roadmap Step 19, lib/runtime/):
//   GET  /api/runtime                       what the runtime holds (turns, open replies, running tool calls)
//   GET  /api/runtime/turns[?runner=]       running turns; with runner: the ones that window may adopt
//   POST /api/runtime/turns/begin|beat|end|detach|adopt|stop
//   GET  /api/runtime/streams/:id?from=N    a model reply again from byte N, then live until it ends
//   POST /api/runtime/streams/:id/stop
//   GET  /api/runtime/tools/:runId[?wait=ms]  a tool run's state, or its result (waited for up to ms)
//   POST /api/runtime/inbox                 { sessionId, kind, payload }: kept for whoever drives the turn
//   POST /api/runtime/inbox/take            { sessionId, runner, kinds }
//   POST /api/runtime/hooks                 { sessionId, event, workspace, payload, skills }: the user's hooks
import { isStreamId } from '../runtime/streams.js';
import { isRunId } from '../runtime/toolruns.js';
import { isSessionId, isRunnerId } from '../runtime/session-runner.js';

export function createRuntimeRoutes({ runner, streams, toolRuns, send, readBody }) {
  const body = (req) => readBody(req).catch(() => ({}));
  return async function handleRuntimeRoutes(req, res, url) {
    const p = url.pathname;
    if (!p.startsWith('/api/runtime')) return false;
    const m = req.method;

    if (p === '/api/runtime' && m === 'GET') {
      return send(res, 200, { turns: runner.list({ all: url.searchParams.get('all') === '1' }), streams: streams.list().filter((s) => s.status === 'open'), toolRuns: toolRuns.list().filter((r) => r.status === 'running'), leaseMs: runner.leaseMs });
    }
    if (p === '/api/runtime/turns' && m === 'GET') {
      const who = url.searchParams.get('runner') || '';
      return send(res, 200, who ? { adoptable: runner.adoptable({ runner: who }), turns: runner.list() } : { turns: runner.list({ all: url.searchParams.get('all') === '1' }) });
    }
    const tm = p.match(/^\/api\/runtime\/turns\/(begin|beat|end|detach|adopt|stop)$/);
    if (tm && m === 'POST') {
      const b = await body(req);
      const op = tm[1];
      if (op !== 'detach' && !isSessionId(b.sessionId)) return send(res, 400, { error: 'sessionId is required' });
      if (op !== 'stop' && !isRunnerId(b.runner)) return send(res, 400, { error: 'runner is required' });
      if (op === 'begin') { const r = runner.begin(b); return send(res, r.ok ? 200 : (r.conflict ? 409 : 400), r); }
      if (op === 'beat') return send(res, 200, runner.beat(b));
      if (op === 'end') return send(res, 200, runner.end(b));
      if (op === 'detach') return send(res, 200, runner.detach(b));
      if (op === 'adopt') { const r = runner.adopt(b); return send(res, r.ok ? 200 : 409, r); }
      return send(res, 200, runner.stop(b));
    }

    const sm = p.match(/^\/api\/runtime\/streams\/([^/]+)(\/stop)?$/);
    if (sm) {
      let id;
      try { id = decodeURIComponent(sm[1]); } catch { return send(res, 400, { error: 'bad stream id' }); }
      if (!isStreamId(id)) return send(res, 400, { error: 'bad stream id' });
      if (sm[2] && m === 'POST') return send(res, 200, { ok: streams.stop(id) });
      if (sm[2] || m !== 'GET') return send(res, 405, { error: 'method not allowed' });
      const rec = streams.get(id);
      if (!rec) return send(res, 404, { error: 'This reply isn’t kept on the server anymore.' });
      res.writeHead(rec.statusCode || 200, { 'content-type': rec.contentType || 'application/octet-stream', 'cache-control': 'no-store', 'x-comedy-stream-status': rec.status });
      let done = false;
      const finish = (status) => {
        if (done) return; done = true;
        // A reply the provider (or the server's close) cut off reads like a dropped connection, so the page's network
        // retry goes on from where it stopped, as it does for a live reply.
        if (status === 'cut' || status === 'error') res.destroy(new Error('The reply was cut off.'));
        else res.end();
      };
      const off = streams.attach(id, { from: url.searchParams.get('from') || 0, chunk: (c) => { if (!res.destroyed) res.write(c); }, end: finish });
      res.on('close', () => { off?.(); });
      return;
    }

    const rm = p.match(/^\/api\/runtime\/tools\/([^/]+)$/);
    if (rm && m === 'GET') {
      let id;
      try { id = decodeURIComponent(rm[1]); } catch { return send(res, 400, { error: 'bad run id' }); }
      if (!isRunId(id)) return send(res, 400, { error: 'bad run id' });
      const meta = toolRuns.meta(id);
      if (!meta) return send(res, 404, { error: 'unknown run' });
      const wait = Math.min(120000, Math.max(0, Number(url.searchParams.get('wait')) || 0));
      const result = await toolRuns.wait(id, wait);
      return send(res, 200, { ...toolRuns.meta(id), result, tail: toolRuns.get(id)?.tail || '' });
    }

    if (p === '/api/runtime/inbox' && m === 'POST') {
      const b = await body(req);
      if (!isSessionId(b.sessionId)) return send(res, 400, { error: 'sessionId is required' });
      return send(res, 200, runner.addInbox(b));
    }
    if (p === '/api/runtime/inbox/take' && m === 'POST') {
      const b = await body(req);
      if (!isSessionId(b.sessionId)) return send(res, 400, { error: 'sessionId is required' });
      return send(res, 200, { items: runner.takeInbox(b) });
    }
    if (p === '/api/runtime/hooks' && m === 'POST') {
      const b = await body(req);
      if (!b.event) return send(res, 400, { error: 'event is required' });
      try { return send(res, 200, (await runner.fireHook({ ...b, source: b.source || 'app' })) || { ran: 0 }); }
      catch (e) { return send(res, 200, { ran: 0, errors: [e.message] }); }
    }

    return false;
  };
}
