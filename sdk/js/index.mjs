// Comedy Harness JavaScript / TypeScript SDK (ESM, zero dependencies).
// Connects to a local Comedy Harness server using the per-instance bearer token file in DATA/sdk-token.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export class ComedyError extends Error {
  constructor(message, status = 0, body = null) {
    super(message);
    this.name = 'ComedyError';
    this.status = status;
    this.body = body;
  }
}

export function defaultDataDir() {
  if (process.env.COMEDY_DATA) return path.resolve(process.env.COMEDY_DATA);
  if (process.platform === 'win32') {
    const appData = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
    return path.join(appData, 'Comedy Harness');
  }
  if (process.platform === 'darwin') {
    return path.join(os.homedir(), 'Library', 'Application Support', 'Comedy Harness');
  }
  return path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'Comedy Harness');
}

export function readSdkToken({ token = '', tokenFile = '', dataDir = '' } = {}) {
  if (token) return String(token).trim();
  const explicit = [];
  if (tokenFile) explicit.push(path.resolve(tokenFile));
  if (dataDir) explicit.push(path.join(path.resolve(dataDir), 'sdk-token'));
  for (const file of explicit) {
    try {
      const raw = fs.readFileSync(file, 'utf8').trim();
      if (raw) return raw;
    } catch { /* try next */ }
  }
  if (process.env.COMEDY_SDK_TOKEN) return String(process.env.COMEDY_SDK_TOKEN).trim();
  try {
    const raw = fs.readFileSync(path.join(defaultDataDir(), 'sdk-token'), 'utf8').trim();
    if (raw) return raw;
  } catch { /* not found */ }
  return '';
}

async function* parseSseStream(res) {
  if (!res.body) return;
  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let eventName = '';
  let eventId = '';
  let dataLines = [];

  const flush = () => {
    if (!dataLines.length) {
      eventName = '';
      eventId = '';
      return null;
    }
    const raw = dataLines.join('\n');
    const evType = eventName;
    const id = eventId;
    eventName = '';
    eventId = '';
    dataLines = [];
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        if (!parsed.type && evType) parsed.type = evType;
        if (parsed.seq === undefined && id && /^\d+$/.test(id)) parsed.seq = Number(id);
        return parsed;
      }
      return { type: evType || 'message', data: parsed };
    } catch {
      return { type: evType || 'message', data: raw };
    }
  };

  const feedLine = (line) => {
    if (line.startsWith(':')) return;
    const colon = line.indexOf(':');
    const field = colon >= 0 ? line.slice(0, colon) : line;
    let val = colon >= 0 ? line.slice(colon + 1) : '';
    if (val.startsWith(' ')) val = val.slice(1);
    if (field === 'event') eventName = val;
    else if (field === 'id') eventId = val;
    else if (field === 'data') dataLines.push(val);
  };

  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      for (;;) {
        const idx = buffer.indexOf('\n');
        if (idx < 0) break;
        const line = buffer.slice(0, idx).replace(/\r$/, '');
        buffer = buffer.slice(idx + 1);
        if (line === '') {
          const ev = flush();
          if (ev !== null) yield ev;
          continue;
        }
        feedLine(line);
      }
    }
    buffer += decoder.decode();
    if (buffer) {
      for (const rawLine of buffer.split(/\r?\n/)) {
        if (rawLine === '') {
          const ev = flush();
          if (ev !== null) yield ev;
        } else {
          feedLine(rawLine);
        }
      }
    }
    const tail = flush();
    if (tail !== null) yield tail;
  } finally {
    try { reader.releaseLock(); } catch { /* ignore */ }
  }
}

export class ComedyClient {
  constructor({
    baseUrl = `http://127.0.0.1:${process.env.COMEDY_PORT || 7777}`,
    token = '',
    tokenFile = '',
    dataDir = '',
    fetchImpl = globalThis.fetch,
  } = {}) {
    this.baseUrl = String(baseUrl || 'http://127.0.0.1:7777').replace(/\/+$/, '');
    this.token = readSdkToken({ token, tokenFile, dataDir });
    this.fetchImpl = fetchImpl;
    if (!this.token) {
      throw new ComedyError('No Comedy Harness SDK token found. Pass `token`, `tokenFile`, or `dataDir`, or set COMEDY_SDK_TOKEN.');
    }
  }

  _headers(extra = {}) {
    return {
      authorization: `Bearer ${this.token}`,
      accept: 'application/json',
      ...extra,
    };
  }

  async _request(pathname, { method = 'GET', body, signal, expectText = false, accept } = {}) {
    const headers = this._headers({
      ...(accept ? { accept } : {}),
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
    });
    const res = await this.fetchImpl(`${this.baseUrl}${pathname}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal,
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      let parsed = null;
      try { parsed = JSON.parse(txt); } catch { /* plain text */ }
      const msg = parsed?.error || parsed?.message || txt || `HTTP ${res.status}`;
      throw new ComedyError(String(msg), res.status, parsed ?? txt);
    }
    if (expectText) return res.text();
    const ct = res.headers.get('content-type') || '';
    if (ct.includes('application/json')) {
      const raw = await res.text();
      return raw ? JSON.parse(raw) : {};
    }
    return res.text();
  }

  info({ signal } = {}) {
    return this._request('/api/sdk/info', { signal });
  }

  async listSessions({ signal } = {}) {
    const r = await this._request('/api/sdk/sessions', { signal });
    return Array.isArray(r?.sessions) ? r.sessions : [];
  }

  getSession(sessionId, { signal } = {}) {
    return this._request(`/api/sdk/sessions/${encodeURIComponent(sessionId)}`, { signal });
  }

  createSession({ id, title, workspace, model, mode, effort, permission } = {}, { signal } = {}) {
    return this._request('/api/sdk/sessions', {
      method: 'POST',
      body: { id, title, workspace, model, mode, effort, permission },
      signal,
    });
  }

  deleteSession(sessionId, { signal } = {}) {
    return this._request(`/api/sdk/sessions/${encodeURIComponent(sessionId)}`, {
      method: 'DELETE',
      signal,
    });
  }

  // Stream events for one prompt turn as an AsyncGenerator.
  async *prompt(sessionId, promptText, { model, mode, effort, permission, workspace, signal } = {}) {
    const res = await this.fetchImpl(`${this.baseUrl}/api/sdk/sessions/${encodeURIComponent(sessionId)}/prompt`, {
      method: 'POST',
      headers: this._headers({
        'content-type': 'application/json',
        accept: 'text/event-stream',
      }),
      body: JSON.stringify({
        prompt: String(promptText ?? ''),
        stream: true,
        ...(model ? { model } : {}),
        ...(mode ? { mode } : {}),
        ...(effort ? { effort } : {}),
        ...(permission ? { permission } : {}),
        ...(workspace ? { workspace } : {}),
      }),
      signal,
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      let parsed = null;
      try { parsed = JSON.parse(txt); } catch { /* ignore */ }
      throw new ComedyError(String(parsed?.error || txt || `HTTP ${res.status}`), res.status, parsed ?? txt);
    }
    yield* parseSseStream(res);
  }

  // Non-streaming convenience helper returning the final result + full event list.
  promptSync(sessionId, promptText, { model, mode, effort, permission, workspace, signal } = {}) {
    return this._request(`/api/sdk/sessions/${encodeURIComponent(sessionId)}/prompt`, {
      method: 'POST',
      body: {
        prompt: String(promptText ?? ''),
        stream: false,
        ...(model ? { model } : {}),
        ...(mode ? { mode } : {}),
        ...(effort ? { effort } : {}),
        ...(permission ? { permission } : {}),
        ...(workspace ? { workspace } : {}),
      },
      signal,
    });
  }

  steer(sessionId, message, { mode = 'steer', signal } = {}) {
    return this._request(`/api/sdk/sessions/${encodeURIComponent(sessionId)}/steer`, {
      method: 'POST',
      body: { message: String(message ?? ''), mode },
      signal,
    });
  }

  cancel(sessionId, { signal } = {}) {
    return this._request(`/api/sdk/sessions/${encodeURIComponent(sessionId)}/cancel`, {
      method: 'POST',
      body: {},
      signal,
    });
  }

  // Subscribe to a session's SSE event stream (replays buffered events after `since`).
  async *streamEvents(sessionId, { since = 0, signal } = {}) {
    const qs = since ? `?since=${encodeURIComponent(String(since))}` : '';
    const res = await this.fetchImpl(`${this.baseUrl}/api/sdk/sessions/${encodeURIComponent(sessionId)}/events${qs}`, {
      method: 'GET',
      headers: this._headers({ accept: 'text/event-stream' }),
      signal,
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      let parsed = null;
      try { parsed = JSON.parse(txt); } catch { /* ignore */ }
      throw new ComedyError(String(parsed?.error || txt || `HTTP ${res.status}`), res.status, parsed ?? txt);
    }
    yield* parseSseStream(res);
  }

  // Approve or deny a pending permission_request event.
  approve(sessionId, requestIdOrBody, opts = {}) {
    let body;
    let signal = opts?.signal;
    if (requestIdOrBody && typeof requestIdOrBody === 'object') {
      body = { ...requestIdOrBody };
      signal = requestIdOrBody.signal || signal;
      delete body.signal;
    } else if (typeof opts === 'string') {
      const lower = opts.toLowerCase();
      body = {
        id: String(requestIdOrBody),
        behavior: lower === 'deny' ? 'deny' : 'allow',
        always: lower === 'always',
      };
    } else {
      body = {
        id: String(requestIdOrBody),
        ...(opts.behavior !== undefined ? { behavior: opts.behavior } : {}),
        ...(opts.decision !== undefined ? { decision: opts.decision } : {}),
        ...(opts.allow !== undefined ? { allow: opts.allow } : {}),
        ...(opts.always !== undefined ? { always: opts.always } : {}),
      };
    }
    return this._request(`/api/sdk/sessions/${encodeURIComponent(sessionId)}/approve`, {
      method: 'POST',
      body,
      signal,
    });
  }

  async listCheckpoints(sessionId, { signal } = {}) {
    const r = await this._request(`/api/sdk/sessions/${encodeURIComponent(sessionId)}/checkpoints`, { signal });
    return Array.isArray(r?.checkpoints) ? r.checkpoints : [];
  }

  rewind(sessionId, { turn, file, dryRun = false, force = false, signal } = {}) {
    return this._request(`/api/sdk/sessions/${encodeURIComponent(sessionId)}/rewind`, {
      method: 'POST',
      body: {
        ...(turn !== undefined ? { turn } : {}),
        ...(file !== undefined ? { file } : {}),
        dryRun: !!dryRun,
        force: !!force,
      },
      signal,
    });
  }

  exportSession(sessionId, { format = 'json', sanitize = false, signal } = {}) {
    const fmt = String(format || 'json').toLowerCase();
    const qs = new URLSearchParams({ format: String(format || 'json') });
    if (sanitize) qs.set('sanitize', '1');
    const isMd = fmt === 'md' || fmt === 'markdown';
    return this._request(`/api/sdk/sessions/${encodeURIComponent(sessionId)}/export?${qs.toString()}`, {
      expectText: isMd,
      accept: isMd ? 'text/markdown' : 'application/json',
      signal,
    });
  }
}

export default ComedyClient;
