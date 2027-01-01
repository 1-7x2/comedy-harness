// What a turn's steps ask the server for, moved out of server.js (roadmap Step 19, the split into lib/routes/). The
// steps themselves are the one turn loop's (public/turnloop.js); the app's window calls these, the CLI calls the same
// functions in its own process.
//   POST /api/work/check       changed code: a rename's leftovers, the project's check command, slow spots
//   POST /api/fs/ship          is the app the agent built ready to ship (update.bat, an installer), and what kind of app
//   POST /api/snapshots/turn   the whole folder at a turn's start and end, so /rewind also undoes what commands changed
//   POST /api/hooks/run        the user's hooks, through the session runner like every surface's
//   POST /api/recall           earlier chats the message refers to
//   POST /api/search           a web search (the harness's own: search first, a look-up for something the model did not know)
export function createTurnRoutes({ send, readBody, ID_RE, resolveIn, detectApp, shipState, workCheck, snapshotTurn, runtimeRunner, recallFromIndex, webSearch, searchReads }) {
  return async function handleTurnRoutes(req, res, url) {
    const p = url.pathname;
    const m = req.method;
    if (m !== 'POST' || !/^\/api\/(work\/check|fs\/ship|snapshots\/turn|hooks\/run|recall|search)$/.test(p)) return false;
    if (p === '/api/work/check') {
      const { workspace, files = [], renames = [] } = await readBody(req);
      if (!workspace) return send(res, 200, { verify: null, leftovers: [] }); // No project: no project to check
      try { return send(res, 200, workCheck(workspace, Array.isArray(files) ? files.map(String) : [], Array.isArray(renames) ? renames : [])); } catch (e) { return send(res, 200, { verify: null, leftovers: [], error: e.message }); }
    }
    if (p === '/api/fs/ship') {
      const { workspace, folder } = await readBody(req);
      const dir = resolveIn(workspace, folder || '.');
      try {
        const { pkg, ...app } = await detectApp(dir);
        return send(res, 200, { dir, platform: process.platform, ...(await shipState(dir)), app: { ...app, name: pkg?.productName || pkg?.name || '' } });
      } catch (e) { return send(res, 400, { error: e.message }); }
    }
    if (p === '/api/snapshots/turn') {
      const { sessionId, ws, turn, phase, wait, of } = await readBody(req);
      if (!ID_RE.test(String(sessionId || ''))) return send(res, 400, { error: 'bad id' });
      const taken = snapshotTurn(String(sessionId), String(ws || ''), String(turn || ''), phase === 'end' ? 'end' : 'start', String(of || ''));
      if (wait === false) { taken.catch(() => {}); return send(res, 200, { ok: true, started: true }); } // (it goes on: afterTurnStart in server.js)
      return send(res, 200, await taken);
    }
    if (p === '/api/hooks/run') {
      const { event, workspace, sessionId, payload, skills } = await readBody(req);
      // (through the session runner, like every surface's hooks: recorded with the turn, announced as hook.fired)
      try { return send(res, 200, await runtimeRunner.fireHook({ event: String(event || ''), workspace: workspace || '', sessionId: sessionId || '', payload, skills, source: 'app' })); }
      catch (e) { return send(res, 200, { decision: '', reason: '', context: [], ran: 0, errors: [e.message] }); }
    }
    if (p === '/api/recall') {
      const { query, queries, exclude, workspace, project, tag, archived, from, to } = await readBody(req);
      return send(res, 200, { results: await recallFromIndex(String(query || '').slice(0, 500), exclude, String(workspace || ''), { queries, project, tag, archived, from, to }) });
    }
    if (p === '/api/search') {
      const { query, queries, answer, workspace, preset } = await readBody(req); const what = Array.isArray(queries) && queries.length ? queries.slice(0, 4).map(String) : query;
      const gone = new AbortController(); res.on('close', () => { if (!res.writableFinished) gone.abort(); }); // (Stop was pressed)
      try { return send(res, 200, await webSearch(what, { turn: ID_RE.test(String(answer || '')) ? String(answer) : '', signal: gone.signal, mayRead: searchReads(String(workspace || ''), typeof preset === 'string' ? preset : undefined) })); }
      catch (e) { if (!gone.signal.aborted) throw e; return true; }
    }
    return false;
  };
}
