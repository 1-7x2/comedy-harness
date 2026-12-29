// Network outages (roadmap step 4), kept apart from a busy provider (429/529/503, waited out by the loops themselves):
// Wi-Fi gone, a VPN reconnecting, DNS that does not answer, a socket reset. They get their own longer budget (10
// minutes by default) on a jittered schedule, the wait ends early once the computer is online again, and a reply cut
// off in the middle continues from where it stopped instead of starting over. No tool call of that step has run yet
// (tools run after the reply is complete), so nothing runs twice. Shared by the page (public/app.js) and the CLI.

// What Node, undici, Chromium and Comedy Harness's own proxy (server.js netError) say when the network is the problem.
export const NET_CODES = ['ENOTFOUND', 'EAI_AGAIN', 'ECONNRESET', 'ECONNREFUSED', 'ETIMEDOUT', 'ENETUNREACH', 'ENETDOWN', 'EHOSTUNREACH', 'EPIPE', 'ECONNABORTED',
  'UND_ERR_SOCKET', 'UND_ERR_CONNECT_TIMEOUT', 'UND_ERR_HEADERS_TIMEOUT', 'UND_ERR_BODY_TIMEOUT', 'UND_ERR_CLOSED'];
const NET_MSG = /\b(ENOTFOUND|EAI_AGAIN|ECONNRESET|ETIMEDOUT|ENETUNREACH|ENETDOWN|EHOSTUNREACH|EPIPE|ECONNABORTED|UND_ERR_[A-Z_]+)\b|fetch failed|failed to fetch|network ?error|load failed|socket hang up|other side closed|^terminated$|connection (?:was )?(?:reset|closed|lost|cut)|premature close|ERR_(?:INTERNET_DISCONNECTED|NETWORK_CHANGED|NAME_NOT_RESOLVED|TIMED_OUT|CONNECTION_(?:RESET|CLOSED|TIMED_OUT|ABORTED))|Could not reach \S+ \((?:that address does not exist|it timed out|the connection was cut|no internet or DNS)\)/i;
const REFUSED = /\bECONNREFUSED\b|ERR_CONNECTION_REFUSED|Could not reach \S+ \(nothing is listening there\)/i;
// An answer from the server is not an outage: a key, a request or a model that is wrong stays wrong when retried.
const ANSWERED = new Set([400, 401, 402, 403, 404, 405, 409, 413, 415, 422, 429, 529]);

// local: the model runs on this computer (Ollama, llama.cpp…): "connection refused" there means it is not running,
// which waiting for the network does not fix; to a cloud host it is a VPN or a network coming back.
export function isNetworkError(e, { local = false } = {}) {
  if (!e || e.name === 'AbortError') return false;
  if (ANSWERED.has(Number(e.status))) return false;
  const codes = [e.code, e.cause?.code, e.cause?.cause?.code, ...(e.cause?.errors || []).map((x) => x?.code)].filter(Boolean).map(String);
  const msg = [e.message, e.cause?.message].filter(Boolean).join(' ');
  if (codes.includes('ECONNREFUSED') || REFUSED.test(msg)) return !local;
  if (codes.some((c) => NET_CODES.includes(c))) return true;
  if (e.name === 'TypeError' && /fetch|network|load failed/i.test(msg)) return true;
  return NET_MSG.test(String(e.message || '').trim()) || NET_MSG.test(String(e.cause?.message || '').trim());
}

export const NET_BUDGET_MS = 10 * 60 * 1000;
// The wait before try n (from 0): 2 s doubling up to a minute, with "equal jitter" (half fixed, half random), so many
// clients coming back at once do not all knock at the same moment.
export function netDelay(attempt, { base = 2000, cap = 60000, rand = Math.random } = {}) {
  const n = Number.isFinite(attempt) ? Math.min(Math.max(0, attempt), 10) : 0;
  const exp = Math.min(cap, base * 2 ** n);
  return Math.round(exp / 2 + rand() * (exp / 2));
}
// One budget per turn: next(e) is how long to wait before trying again, or null when it is not a network error or
// the budget is spent.
export function createNetRetry({ budgetMs = NET_BUDGET_MS, local = false, rand } = {}) {
  let spent = 0; let attempt = 0;
  return {
    next(e) {
      if (!isNetworkError(e, { local }) || spent >= budgetMs) return null;
      const ms = Math.max(250, Math.min(netDelay(attempt++, { rand }), budgetMs - spent));
      spent += ms;
      return ms;
    },
    get attempts() { return attempt; },
    get spentMs() { return spent; },
  };
}
// Waits ms, or less: online() (async, true when the computer is back) is asked every pollMs. Stop (signal) ends it
// with an AbortError.
export function waitForNet(ms, { signal, online = null, pollMs = 3000 } = {}) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) { reject(Object.assign(new Error('Stopped'), { name: 'AbortError' })); return; }
    let done = false; let poll = null;
    const finish = (err) => { if (done) return; done = true; clearTimeout(t); clearInterval(poll); signal?.removeEventListener?.('abort', onAbort); if (err) reject(err); else resolve(); };
    const onAbort = () => finish(Object.assign(new Error('Stopped'), { name: 'AbortError' }));
    const t = setTimeout(() => finish(), ms);
    signal?.addEventListener?.('abort', onAbort, { once: true });
    if (online && ms > pollMs) {
      let checking = false;
      poll = setInterval(async () => {
        if (checking || done) return;
        checking = true;
        try { if (await online()) finish(); } catch { /* still offline */ } finally { checking = false; }
      }, pollMs);
    }
  });
}

// A reply cut off mid-stream goes on from where it stopped: the words so far as the assistant's turn, then a note.
// Half-made tool calls are dropped (they never ran); the model makes them again in the continuation.
export const RESUME_NOTE = '[Comedy Harness: the connection dropped in the middle of your reply. Continue exactly where you stopped, without repeating anything already said. If you were about to call a tool, call it now.]';
export function resumeMessages(messages, partialText) {
  const said = String(partialText || '');
  if (!said.trim()) return messages;
  return [...messages, { role: 'assistant', content: said }, { role: 'user', content: RESUME_NOTE }];
}
// The continuation is joined to what was already said; a model that starts by repeating the last words is trimmed.
export function joinResumed(before, after) {
  const a = String(before || ''); const b = String(after || '');
  if (!a || !b) return a + b;
  const tail = a.slice(-200);
  for (let n = Math.min(tail.length, b.length); n >= 12; n--) if (tail.endsWith(b.slice(0, n))) return a + b.slice(n);
  return a + b;
}
