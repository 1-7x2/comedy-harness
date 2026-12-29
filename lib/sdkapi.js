// Local Programmatic SDK API (Step 33).
// Manages a per-instance bearer token file in DATA/sdk-token and exposes a documented local HTTP + SSE API
// backed by the headless CLI agent loop (`cli.js run --input-format stream-json --output-format stream-json`).
// Browser requests keep their existing x-comedy: 1 CSRF defense; bearer auth is rejected whenever an Origin header
// is present and is restricted to the documented SDK route subset.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import readline from 'node:readline';
import { NEW_CHAT } from '../public/chattitle.js';
import { spawn as nodeSpawn } from 'node:child_process';

const ID_RE = /^[A-Za-z0-9_-]{1,80}$/;
const MAX_BUFFER = 500;
const INIT_TIMEOUT_MS = 60_000;

export const SDK_ALLOWED_ROUTES = [
  'GET /api/info',
  'GET /api/sdk/info',
  'GET /api/sessions',
  'POST /api/sessions',
  'GET /api/sessions/:id',
  'PUT /api/sessions/:id',
  'DELETE /api/sessions/:id',
  'GET /api/export',
  'GET /api/checkpoints',
  'POST /api/checkpoints/restore',
  'GET /api/approvals',
  'POST /api/approvals',
  'GET /api/sdk/sessions',
  'POST /api/sdk/sessions',
  'GET /api/sdk/sessions/:id',
  'DELETE /api/sdk/sessions/:id',
  'POST /api/sdk/sessions/:id/prompt',
  'POST /api/sdk/sessions/:id/steer',
  'GET /api/sdk/sessions/:id/events',
  'POST /api/sdk/sessions/:id/approve',
  'POST /api/sdk/sessions/:id/cancel',
  'GET /api/sdk/sessions/:id/checkpoints',
  'POST /api/sdk/sessions/:id/rewind',
  'GET /api/sdk/sessions/:id/export',
];

export function isSdkRoute(pathname, method = 'GET') {
  const p = String(pathname || '');
  const m = String(method || 'GET').toUpperCase();
  if (p.startsWith('/api/sdk/')) return true;
  if (p === '/api/info' && m === 'GET') return true;
  if (p === '/api/sessions' && (m === 'GET' || m === 'POST')) return true;
  if (/^\/api\/sessions\/[^/]+$/.test(p) && ['GET', 'PUT', 'DELETE'].includes(m)) return true;
  if (p === '/api/export' && m === 'GET') return true;
  if (p === '/api/checkpoints' && m === 'GET') return true;
  if (p === '/api/checkpoints/restore' && m === 'POST') return true;
  if (p === '/api/approvals' && (m === 'GET' || m === 'POST')) return true;
  return false;
}

function timingSafeMatch(a, b) {
  if (!a || !b) return false;
  const ba = Buffer.from(String(a), 'utf8');
  const bb = Buffer.from(String(b), 'utf8');
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

export function writeSdkToken(dataDir, existing = '') {
  const token = String(existing || process.env.COMEDY_SDK_TOKEN || '').trim() || crypto.randomBytes(32).toString('hex');
  const file = path.join(dataDir, 'sdk-token');
  fs.mkdirSync(dataDir, { recursive: true });
  fs.writeFileSync(file, `${token}\n`, { encoding: 'utf8', mode: 0o600 });
  try { fs.chmodSync(file, 0o600); } catch { /* windows */ }
  return { token, file };
}

export function sessionToMarkdown(s) {
  const lines = [`# ${s?.title || 'Conversation'}`, ''];
  if (s?.workspace) lines.push(`- **Workspace:** \`${s.workspace}\``);
  if (s?.model?.name) lines.push(`- **Model:** \`${s.model.provider}:${s.model.name}\``);
  if (s?.created) {
    const d = new Date(s.created);
    if (!Number.isNaN(d.getTime())) lines.push(`- **Created:** ${d.toISOString()}`);
  }
  lines.push('');
  for (const m of Array.isArray(s?.messages) ? s.messages : []) {
    if (m.hidden) continue;
    if (m.role === 'user') {
      lines.push('## User', '', String(m.content || ''), '');
    } else if (m.role === 'assistant') {
      lines.push('## Assistant', '');
      if (m.content) lines.push(String(m.content), '');
      for (const tc of m.toolCalls || []) {
        lines.push(`> Tool Call: \`${tc.name}\` \`${JSON.stringify(tc.args || {}).slice(0, 400)}\``, '');
      }
    } else if (m.role === 'tool') {
      lines.push(`> Tool result (\`${m.toolName || 'tool'}\`, ${m.ok === false ? 'error' : 'ok'}):`, '', '```', String(m.content || '').slice(0, 4000), '```', '');
    }
  }
  return lines.join('\n');
}

function writeSse(res, ev) {
  if (res.writableEnded || res.destroyed) return;
  const type = String(ev?.type || 'message').replace(/[\r\n]/g, '');
  if (ev?.seq !== undefined) res.write(`id: ${ev.seq}\n`);
  res.write(`event: ${type}\n`);
  res.write(`data: ${JSON.stringify(ev)}\n\n`);
}

export function createSdkApi({
  dataDir,
  cliPath,
  nodePath = process.execPath,
  launch = () => ({ nodePath, script: cliPath }), // what runs cli.js (server.js ownProgram)
  appVersion = '1.0.0',
  exportFormat = 'comedy-harness-export',
  getSettings,
  allSessions,
  readSession,
  writeSession,
  deleteSession,
  summarize,
  newId,
  approvals,
  listCheckpoints,
  restoreCheckpoint,
  cliEnv,
  spawnImpl = nodeSpawn,
  send,
  readBody,
  sanitizeSession = null,
  writeToken = true,
  log = (msg) => console.error(`[sdk] ${msg}`),
} = {}) {
  const tokenFile = path.join(dataDir, 'sdk-token');
  let token = '';
  if (writeToken) {
    token = writeSdkToken(dataDir).token;
  } else {
    try { token = fs.readFileSync(tokenFile, 'utf8').trim(); } catch { /* not created yet */ }
    if (!token) token = String(process.env.COMEDY_SDK_TOKEN || '').trim() || crypto.randomBytes(32).toString('hex');
  }
  const runners = new Map(); // sessionId -> runner state

  function isAuthorized(req, pathname) {
    // Reject bearer auth whenever a browser Origin header is present so cross-site browser pages cannot use it.
    if (req.headers.origin) return false;
    const auth = String(req.headers.authorization || '');
    const m = /^Bearer\s+(\S+)$/i.exec(auth);
    if (!m || !timingSafeMatch(m[1], token)) return false;
    return isSdkRoute(pathname, req.method);
  }

  function getOrCreateRunner(sessionId, sessionDoc) {
    let r = runners.get(sessionId);
    if (!r) {
      r = {
        id: sessionId,
        workspace: sessionDoc?.workspace || '',
        model: sessionDoc?.model?.name ? `${sessionDoc.model.provider}:${sessionDoc.model.name}` : '',
        mode: sessionDoc?.mode || 'agent',
        permission: sessionDoc?.permission || 'reads',
        effort: sessionDoc?.think || '',
        child: null,
        readyPromise: null,
        runningTurn: null, // { listeners: Set, resolve, reject, events: [] }
        seq: 0,
        buffer: [],
        subscribers: new Set(),
        pendingPerms: new Map(), // permId -> { id, tool_name, input, reason, at }
        alwaysAllowed: new Set(),
        lastError: '',
      };
      runners.set(sessionId, r);
    }
    return r;
  }

  function pushEvent(r, ev) {
    const wrapped = { ...ev, seq: ++r.seq, session_id: ev.session_id || r.id, ts: Date.now() };
    r.buffer.push(wrapped);
    if (r.buffer.length > MAX_BUFFER) r.buffer.splice(0, r.buffer.length - MAX_BUFFER);
    for (const sub of r.subscribers) writeSse(sub, wrapped);
    if (r.runningTurn) {
      r.runningTurn.events.push(wrapped);
      for (const listener of r.runningTurn.listeners) listener(wrapped);
    }
    return wrapped;
  }

  function writeToChild(r, obj) {
    if (!r.child || !r.child.stdin || r.child.stdin.destroyed) return false;
    try {
      r.child.stdin.write(`${JSON.stringify(obj)}\n`);
      return true;
    } catch { return false; }
  }

  function finishActiveTurn(r, reasonEv) {
    const t = r.runningTurn;
    if (!t) return;
    r.runningTurn = null;
    for (const [pid] of r.pendingPerms) {
      writeToChild(r, { type: 'permission_response', id: pid, behavior: 'deny' });
    }
    r.pendingPerms.clear();
    t.resolve(reasonEv);
  }

  function ensureChild(r, overrides = {}) {
    if (r.child && r.child.exitCode === null && r.child.signalCode === null) {
      return r.readyPromise || Promise.resolve(r.id);
    }
    const settings = getSettings?.() || {};
    const wsCandidate = overrides.workspace || r.workspace || settings.defaultWorkspace || os.tmpdir();
    const cwd = fs.existsSync(wsCandidate) ? path.resolve(wsCandidate) : os.tmpdir();
    r.workspace = cwd;
    const mode = overrides.mode || r.mode || 'agent';
    const permRaw = overrides.permission || r.permission || 'reads';
    const perm = permRaw === 'all' ? 'turbo' : permRaw;
    const model = overrides.model || r.model || '';
    const effort = overrides.effort || r.effort || '';

    const { nodePath: node, script } = launch();
    if (!node || !script) return Promise.reject(new Error('The SDK needs Node.js on this PC (nodejs.org).'));
    const args = [
      script, 'run',
      '--input-format', 'stream-json',
      '--output-format', 'stream-json',
      '--include-partial-messages',
      '--permission-prompt-tool', 'stdio',
      '--session-id', r.id,
      '-C', cwd,
      '--mode', mode,
      '--perm', perm,
    ];
    if (model) args.push('--model', model);
    if (effort) args.push('--effort', effort);

    const env = {
      ...(typeof cliEnv === 'function' ? cliEnv() : process.env),
      COMEDY_DATA: dataDir,
      COMEDY_NO_OLLAMA_START: '1',
      COMEDY_SDK: '1',
    };
    const child = spawnImpl(node, args, {
      cwd,
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
      env,
    });
    r.child = child;
    r.mode = mode;
    child.stdin?.on('error', () => { /* it stopped: the exit handler says so */ });
    r.permission = permRaw;
    if (model) r.model = model;
    if (effort) r.effort = effort;

    let stderrBuf = '';
    child.stderr?.on('data', (d) => { stderrBuf = (stderrBuf + String(d)).slice(-4000); });

    let initSettled = false;
    let resolveInit, rejectInit;
    const readyPromise = new Promise((res, rej) => { resolveInit = res; rejectInit = rej; });
    const timer = setTimeout(() => {
      if (!initSettled) {
        initSettled = true;
        try { child.kill(); } catch { /* gone */ }
        rejectInit(new Error('Headless CLI session timed out while starting.'));
      }
    }, INIT_TIMEOUT_MS);
    timer.unref?.();

    const rl = readline.createInterface({ input: child.stdout });
    rl.on('line', (line) => {
      let ev;
      try { ev = JSON.parse(line); } catch { return; }
      if (ev.type === 'system' && ev.subtype === 'init') {
        if (!initSettled) {
          initSettled = true;
          clearTimeout(timer);
          resolveInit(ev.session_id || r.id);
        }
        if (ev.model) r.model = ev.model;
        pushEvent(r, ev);
        return;
      }
      if (ev.type === 'system' && ev.subtype === 'error') {
        r.lastError = String(ev.error || '');
      }
      if (ev.type === 'permission_request') {
        if (r.alwaysAllowed.has(ev.tool_name)) {
          writeToChild(r, { type: 'permission_response', id: ev.id, behavior: 'allow' });
          pushEvent(r, { type: 'permission_resolved', id: ev.id, tool_name: ev.tool_name, behavior: 'allow', by: 'always' });
          return;
        }
        r.pendingPerms.set(ev.id, {
          id: ev.id,
          tool_name: String(ev.tool_name || ''),
          input: ev.input || {},
          reason: String(ev.reason || ''),
          at: Date.now(),
        });
        pushEvent(r, ev);
        return;
      }
      const outEv = (ev.type === 'result' && ev.subtype === 'turn' && !ev.is_error && r.lastError)
        ? { ...ev, is_error: true, error: r.lastError }
        : ev;
      const wrapped = pushEvent(r, outEv);
      if (ev.type === 'result' && (ev.subtype === 'turn' || ev.subtype === 'end')) {
        r.lastError = '';
        finishActiveTurn(r, wrapped);
      }
    });

    child.on('error', (err) => {
      if (!initSettled) { initSettled = true; clearTimeout(timer); rejectInit(err); }
      if (r.child === child) r.child = null;
      const errEv = pushEvent(r, { type: 'result', subtype: 'error', is_error: true, error: err.message });
      finishActiveTurn(r, errEv);
    });

    child.on('exit', (code) => {
      clearTimeout(timer);
      if (!initSettled) {
        initSettled = true;
        const msg = stderrBuf.trim().split(/\r?\n/).pop() || `CLI exited with code ${code}`;
        rejectInit(new Error(msg));
      }
      if (r.child === child) {
        r.child = null;
        r.readyPromise = null;
      }
      if (r.runningTurn) {
        const msg = r.lastError || stderrBuf.trim().split(/\r?\n/).pop() || (code ? `CLI exited with code ${code}` : '');
        const endEv = pushEvent(r, { type: 'result', subtype: 'turn', is_error: !!code, error: msg || undefined, result: '' });
        finishActiveTurn(r, endEv);
      }
    });

    r.readyPromise = readyPromise;
    return readyPromise;
  }

  function stopRunner(sessionId) {
    const r = runners.get(sessionId);
    if (!r) return;
    if (r.child) {
      const ch = r.child;
      r.child = null;
      try { ch.stdin?.end(); } catch { /* gone */ }
      try { ch.kill(); } catch { /* gone */ }
    }
    if (r.runningTurn) {
      const endEv = pushEvent(r, { type: 'result', subtype: 'turn', is_error: true, error: 'Session stopped', result: '' });
      finishActiveTurn(r, endEv);
    }
    for (const sub of r.subscribers) { try { sub.end(); } catch { /* gone */ } }
    r.subscribers.clear();
    runners.delete(sessionId);
  }

  function stopAll() {
    for (const id of [...runners.keys()]) stopRunner(id);
  }

  async function createSessionDoc(body = {}) {
    const settings = getSettings?.() || {};
    const id = (body.id && ID_RE.test(String(body.id))) ? String(body.id) : newId();
    const ws = body.workspace ? path.resolve(String(body.workspace)) : (settings.defaultWorkspace || '');
    if (body.workspace && !fs.existsSync(ws)) throw new Error(`Workspace folder does not exist: ${ws}`);
    let model = null;
    if (typeof body.model === 'string' && body.model.trim()) {
      const idx = body.model.indexOf(':');
      model = idx > 0 ? { provider: body.model.slice(0, idx), name: body.model.slice(idx + 1) } : { provider: 'ollama', name: body.model.trim() };
    } else if (body.model && typeof body.model === 'object' && body.model.name) {
      model = { provider: String(body.model.provider || 'ollama'), name: String(body.model.name) };
    }
    const mode = ['agent', 'plan', 'goal', 'boost', 'chat'].includes(body.mode) ? body.mode : 'agent';
    const permission = ['ask', 'reads', 'workspace', 'sandbox', 'all', 'dontask', 'auto'].includes(body.permission)
      ? body.permission
      : (body.permission === 'turbo' ? 'all' : (settings.permissionPreset || 'reads'));
    const now = Date.now();
    const doc = {
      id,
      title: String(body.title || NEW_CHAT).slice(0, 120),
      created: now,
      updated: now,
      source: 'sdk',
      model,
      mode,
      think: String(body.effort || settings.think || 'on'),
      permission,
      checkoutMode: 'local',
      workspace: ws,
      messages: [],
      todos: [],
      artifacts: [],
      fileChanges: [],
      subagentLogs: [],
      allowedTools: [],
      pinned: false,
      ...(ws ? {} : { noFolder: true, noProject: true }),
    };
    await writeSession(doc);
    return doc;
  }

  async function handleRequest(req, res, url) {
    const p = url.pathname;
    const m = req.method;

    // Also allow POST /api/sessions for convenient session creation
    if (p === '/api/sessions' && m === 'POST') {
      try {
        const body = await readBody(req);
        const doc = await createSessionDoc(body);
        return send(res, 201, { ...summarize(doc), session: doc });
      } catch (e) { return send(res, 400, { error: e.message }); }
    }

    if (!p.startsWith('/api/sdk/')) return false;

    if (p === '/api/sdk/info' && m === 'GET') {
      return send(res, 200, { version: appVersion, routes: SDK_ALLOWED_ROUTES, activeSessions: runners.size });
    }

    if (p === '/api/sdk/sessions' && m === 'GET') {
      const list = (await allSessions()).map((s) => {
        const r = runners.get(s.id);
        return {
          ...summarize(s),
          active: !!r?.child,
          running: !!r?.runningTurn,
          pendingApprovals: r ? r.pendingPerms.size : 0,
        };
      }).sort((a, b) => b.updated - a.updated);
      return send(res, 200, { sessions: list });
    }

    if (p === '/api/sdk/sessions' && m === 'POST') {
      try {
        const body = await readBody(req);
        const doc = await createSessionDoc(body);
        return send(res, 201, { ...summarize(doc), session: doc });
      } catch (e) { return send(res, 400, { error: e.message }); }
    }

    const sm = p.match(/^\/api\/sdk\/sessions\/([^/]+)(?:\/([a-z-]+))?$/);
    if (!sm) return send(res, 404, { error: 'unknown sdk endpoint' });

    let id;
    try { id = decodeURIComponent(sm[1]); } catch { return send(res, 400, { error: 'bad session id' }); }
    const sub = sm[2] || '';
    if (!ID_RE.test(id)) return send(res, 400, { error: 'bad session id' });

    if (!sub) {
      if (m === 'GET') {
        const doc = await readSession(id);
        if (!doc) return send(res, 404, { error: 'session not found' });
        const r = runners.get(id);
        return send(res, 200, {
          ...doc,
          active: !!r?.child,
          running: !!r?.runningTurn,
          pendingApprovals: r ? [...r.pendingPerms.values()] : [],
        });
      }
      if (m === 'DELETE') {
        stopRunner(id);
        await deleteSession(id);
        return send(res, 200, { ok: true, id });
      }
      return send(res, 405, { error: 'method not allowed' });
    }

    if (sub === 'export' && m === 'GET') {
      const rawDoc = await readSession(id);
      if (!rawDoc) return send(res, 404, { error: 'session not found' });
      const wantSanitize = url.searchParams.get('sanitize') === '1' || url.searchParams.get('sanitize') === 'true';
      const doc = wantSanitize && typeof sanitizeSession === 'function' ? sanitizeSession(rawDoc) : rawDoc;
      const fmt = String(url.searchParams.get('format') || 'json').toLowerCase();
      if (fmt === 'md' || fmt === 'markdown') {
        return send(res, 200, sessionToMarkdown(doc), { 'content-type': 'text/markdown; charset=utf-8' });
      }
      return send(res, 200, {
        format: exportFormat,
        version: 1,
        app: `Comedy Harness ${appVersion}`,
        exportedAt: new Date().toISOString(),
        sessionCount: 1,
        sessions: [doc],
      });
    }

    if (sub === 'checkpoints' && m === 'GET') {
      return send(res, 200, { checkpoints: await listCheckpoints(id) });
    }

    if (sub === 'rewind' && m === 'POST') {
      const body = await readBody(req);
      try {
        const r = await restoreCheckpoint(id, {
          turn: body.turn ? String(body.turn) : undefined,
          file: body.file ? String(body.file) : undefined,
          dryRun: !!body.dryRun,
          force: !!body.force,
        });
        return send(res, 200, r);
      } catch (e) { return send(res, 400, { error: e.message }); }
    }

    if (sub === 'events' && m === 'GET') {
      const doc = await readSession(id);
      if (!doc && !runners.has(id)) return send(res, 404, { error: 'session not found' });
      const r = getOrCreateRunner(id, doc);
      const since = Number(url.searchParams.get('since') || req.headers['last-event-id'] || 0) || 0;
      res.writeHead(200, {
        'content-type': 'text/event-stream; charset=utf-8',
        'cache-control': 'no-store',
        connection: 'keep-alive',
      });
      res.write(': connected\n\n');
      for (const ev of r.buffer) {
        if (ev.seq > since) writeSse(res, ev);
      }
      r.subscribers.add(res);
      const beat = setInterval(() => {
        if (!res.writableEnded && !res.destroyed) res.write(': keepalive\n\n');
      }, 20_000);
      beat.unref?.();
      res.on('close', () => {
        clearInterval(beat);
        r.subscribers.delete(res);
      });
      return true;
    }

    if (sub === 'approve' && m === 'POST') {
      const body = await readBody(req);
      const r = runners.get(id);
      const permId = String(body.id || body.requestId || '');
      if (r && permId && r.pendingPerms.has(permId)) {
        const perm = r.pendingPerms.get(permId);
        r.pendingPerms.delete(permId);
        const allow = body.behavior !== undefined
          ? String(body.behavior).toLowerCase() === 'allow'
          : body.decision !== undefined
            ? ['allow', 'once', 'always', 'approve'].includes(String(body.decision).toLowerCase())
            : body.allow !== false;
        const always = !!body.always || String(body.decision || '').toLowerCase() === 'always';
        if (always && allow && perm.tool_name) r.alwaysAllowed.add(perm.tool_name);
        writeToChild(r, { type: 'permission_response', id: permId, behavior: allow ? 'allow' : 'deny' });
        if (allow && approvals) {
          approvals.issue({ sessionId: id, tool: perm.tool_name || 'tool', args: perm.input || {}, decision: always ? 'always' : 'once', by: 'user' });
        }
        pushEvent(r, { type: 'permission_resolved', id: permId, tool_name: perm.tool_name, behavior: allow ? 'allow' : 'deny', always });
        return send(res, 200, { ok: true, id: permId, tool_name: perm.tool_name, behavior: allow ? 'allow' : 'deny', always });
      }
      if (body.tool && approvals) {
        const decision = ['once', 'always', 'auto', 'hook'].includes(body.decision) ? body.decision : 'once';
        const approvalId = approvals.issue({ sessionId: id, tool: String(body.tool), args: body.args || {}, decision, by: 'user' });
        return send(res, 200, { ok: true, id: approvalId, approvalId });
      }
      return send(res, 404, { error: 'No pending permission request with that id.' });
    }

    if (sub === 'cancel' && m === 'POST') {
      const r = runners.get(id);
      if (!r || !r.child) return send(res, 200, { ok: true, cancelled: false });
      writeToChild(r, { type: 'control', subtype: 'interrupt' });
      pushEvent(r, { type: 'system', subtype: 'cancelled' });
      return send(res, 200, { ok: true, cancelled: true });
    }

    if (sub === 'steer' && m === 'POST') {
      const body = await readBody(req);
      const message = String(body.message ?? body.content ?? body.prompt ?? '').trim();
      if (!message) return send(res, 400, { error: 'message is required' });
      const mode = ['steer', 'queue', 'interrupt'].includes(body.mode) ? body.mode : 'steer';
      const doc = await readSession(id);
      if (!doc && !runners.has(id)) return send(res, 404, { error: 'session not found' });
      const r = getOrCreateRunner(id, doc);
      try {
        await ensureChild(r);
        if (mode === 'interrupt') {
          writeToChild(r, { type: 'control', subtype: 'interrupt' });
          writeToChild(r, { type: 'user', content: message });
        } else if (mode === 'steer' && r.runningTurn) {
          writeToChild(r, { type: 'control', subtype: 'steer', content: message });
        } else {
          writeToChild(r, { type: 'user', content: message });
        }
        pushEvent(r, { type: 'system', subtype: 'steer_queued', mode, content: message });
        return send(res, 200, { ok: true, mode });
      } catch (e) {
        return send(res, 500, { error: e.message });
      }
    }

    if (sub === 'prompt' && m === 'POST') {
      const body = await readBody(req);
      const text = String(body.prompt ?? body.content ?? body.message ?? '').trim();
      if (!text) return send(res, 400, { error: 'prompt is required' });
      let doc = await readSession(id);
      if (!doc) return send(res, 404, { error: 'session not found' });
      const r = getOrCreateRunner(id, doc);
      if (r.runningTurn) return send(res, 409, { error: 'A prompt is already running in this session; use /steer or /cancel.' });

      r.lastError = '';
      let resolveTurn, rejectTurn;
      const turnDone = new Promise((res2, rej2) => { resolveTurn = res2; rejectTurn = rej2; });
      const turn = { listeners: new Set(), resolve: resolveTurn, reject: rejectTurn, events: [] };
      r.runningTurn = turn;

      try {
        await ensureChild(r, {
          workspace: body.workspace || doc.workspace,
          model: body.model || '',
          mode: body.mode || '',
          effort: body.effort || '',
          permission: body.permission || '',
        });
      } catch (e) {
        if (r.runningTurn === turn) r.runningTurn = null;
        return send(res, 500, { error: e.message });
      }
      if (r.runningTurn !== turn) return send(res, 409, { error: 'Session was stopped while starting.' });

      if (body.model && body.model !== r.model) {
        r.model = String(body.model);
        writeToChild(r, { type: 'control', subtype: 'set_model', model: r.model });
      }
      if (body.effort && body.effort !== r.effort) {
        r.effort = String(body.effort);
        writeToChild(r, { type: 'control', subtype: 'set_effort', effort: r.effort });
      }
      if (body.mode && body.mode !== r.mode) {
        r.mode = String(body.mode);
        writeToChild(r, { type: 'control', subtype: 'set_mode', mode: r.mode });
      }

      const wantStream = body.stream !== false;
      if (wantStream) {
        res.writeHead(200, {
          'content-type': 'text/event-stream; charset=utf-8',
          'cache-control': 'no-store',
          connection: 'keep-alive',
        });
        const onEv = (ev) => writeSse(res, ev);
        turn.listeners.add(onEv);
        res.on('close', () => {
          turn.listeners.delete(onEv);
          if (!res.writableFinished && r.runningTurn === turn) {
            writeToChild(r, { type: 'control', subtype: 'interrupt' });
          }
        });
        writeToChild(r, { type: 'user', content: text });
        await turnDone;
        turn.listeners.delete(onEv);
        if (!res.writableEnded) res.end();
        return true;
      }

      writeToChild(r, { type: 'user', content: text });
      const endEv = await turnDone;
      return send(res, 200, {
        sessionId: id,
        result: endEv?.result || '',
        is_error: !!endEv?.is_error,
        error: endEv?.error || undefined,
        usage: endEv?.usage || null,
        events: turn.events,
      });
    }

    return send(res, 404, { error: 'unknown sdk endpoint' });
  }

  return {
    token,
    tokenFile,
    isAuthorized,
    handleRequest,
    stopRunner,
    stopAll,
    log,
  };
}
