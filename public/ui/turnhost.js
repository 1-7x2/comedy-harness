// The page's side of the server runtime (roadmap Step 19, lib/runtime/ and lib/routes/runtime.js).
//
// This window drives a turn (runTurn in app.js), and the server keeps everything the turn has in flight: the model's
// reply (each request marked durable with x-comedy-stream), the tool calls (each with its run id), and what the user
// sent while it worked (the inbox). This window holds a lease on the turn (begin, then a beat every few seconds) and
// gives it up when it goes away (detach on pagehide). The next window, or this one after a reload, adopts the turn:
// it reads the reply again from the start with the same parser, joins the tool calls still running, and drives the
// rest. Stop goes to the server, so it stops the reply and the commands wherever they run.
//
// Every call here fails soft: an older server without the runtime, or a network hiccup, leaves the turn running in
// the page as before.
export const RUNNER = `w${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
const H = { 'x-comedy': '1', 'content-type': 'application/json' };
const ID_RE = /^[A-Za-z0-9_.:-]+$/;

async function post(path, body, { keepalive = false } = {}) {
  try {
    const r = await fetch(path, { method: 'POST', headers: H, body: JSON.stringify(body), keepalive });
    const j = await r.json().catch(() => ({}));
    return { status: r.status, ...j };
  } catch { return null; }
}
async function get(path) {
  try { const r = await fetch(path, { headers: H }); return r.ok ? r.json() : null; } catch { return null; }
}

// ---- the lease
export const runtimeBegin = (b) => post('/api/runtime/turns/begin', { runner: RUNNER, ...b });
export const runtimeBeat = (b) => post('/api/runtime/turns/beat', { runner: RUNNER, ...b });
export const runtimeEnd = (sessionId, status) => post('/api/runtime/turns/end', { runner: RUNNER, sessionId, status });
export const runtimeStop = (sessionId) => post('/api/runtime/turns/stop', { sessionId });
export const runtimeDetach = () => post('/api/runtime/turns/detach', { runner: RUNNER }, { keepalive: true });
export const runtimeStatus = async (sessionId) => ((await get('/api/runtime/turns?all=1'))?.turns || []).find((t) => t.sessionId === sessionId) || null;
export const runtimeAdoptable = async () => (await get(`/api/runtime/turns?runner=${encodeURIComponent(RUNNER)}`))?.adoptable || [];
export const runtimeAdopt = (sessionId) => post('/api/runtime/turns/adopt', { runner: RUNNER, sessionId });

// ---- the inbox (steer and inject while a turn works)
export const inboxAdd = (sessionId, payload) => post('/api/runtime/inbox', { sessionId, kind: 'steer', payload });
export const inboxTake = async (sessionId) => (await post('/api/runtime/inbox/take', { sessionId, runner: RUNNER }))?.items || [];

// ---- durable replies and tool runs
// The headers that keep one model request's reply on the server. Each request of a message (a retry, a network
// resume) gets its own stream id; the newest is the one a window that comes back reads again.
export function durableHeaders(sessionId, m) {
  if (!sessionId || !m?.id || !ID_RE.test(sessionId) || !ID_RE.test(m.id)) return { id: '', headers: {} };
  m.streamSeq = (m.streamSeq || 0) + 1;
  const id = `${sessionId}:${m.id}.${m.streamSeq}`;
  return { id, headers: { 'x-comedy-stream': id, 'x-comedy-message': m.id } };
}
// One tool call's run id: the chat, the reply that made the call, and the call (unique even when a model reuses ids).
export const runIdFor = (sessionId, messageId, toolCallId) => ([sessionId, messageId, toolCallId].every((x) => x && ID_RE.test(String(x))) ? `${sessionId}:${messageId}.${toolCallId}` : '');

// A kept reply again, from byte 0 and then live, as a Response the stream readers read like the first time. A reply
// that was cut off ends in a network error, so the reader's network retry goes on from where it stopped.
export async function replayStream(id, signal) {
  const res = await fetch(`/api/runtime/streams/${encodeURIComponent(id)}?from=0`, { headers: H, signal });
  if (!res.ok) {
    let msg = `${res.status}`;
    try { const t = await res.text(); try { const j = JSON.parse(t); msg = j.error?.message || j.error || t; } catch { msg = t || msg; } } catch { /* ignore */ }
    const err = new Error(typeof msg === 'string' ? msg : JSON.stringify(msg));
    err.status = res.status;
    throw err;
  }
  return res;
}

// A window reloaded mid-turn opens the same chat again (this tab's own note, not kept past the tab).
const RELOAD_KEY = 'comedy.reloadChat';
export function rememberChat(id) { try { if (id) sessionStorage.setItem(RELOAD_KEY, id); else sessionStorage.removeItem(RELOAD_KEY); } catch { /* storage off */ } }
export function reloadedChat() { try { const id = sessionStorage.getItem(RELOAD_KEY) || ''; sessionStorage.removeItem(RELOAD_KEY); return /^[\w-]{1,80}$/.test(id) ? id : ''; } catch { return ''; } }
