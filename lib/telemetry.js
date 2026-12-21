// Local turn telemetry spans, timing waterfall, optional OTLP/HTTP JSON export,
// and deterministic HTTP model record/replay (Step 40).
//
// Zero runtime dependencies.
// Spans are stored bounded per session under <data>/telemetry/<sessionId>.json.
// OTLP export is strictly opt-in (setting `otlpEndpoint`, default off).
// Record/replay activates only when COMEDY_RECORD_TRACE or COMEDY_REPLAY_TRACE is set.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

export const SPAN_KINDS = ['turn', 'model_load', 'ttft', 'generation', 'tool', 'hook', 'compaction', 'other'];

const SAFE_ID_RE = /^[A-Za-z0-9_-]{1,80}$/;
const MAX_SPANS_DEFAULT = 500;
const MAX_SESSIONS_CACHED = 100;
const SENSITIVE_HEADER_RE = /^(?:authorization|proxy-authorization|x-api-key|api-key|x-goog-api-key|x-auth-token|cookie|set-cookie|anthropic-api-key|openai-api-key)$/i;
const SENSITIVE_QUERY_RE = /^(?:key|api_key|apikey|token|access_token|secret|auth)$/i;
const SECRET_VALUE_RE = /\b(?:sk-[A-Za-z0-9_-]{8,}|sk-ant-[\w-]{8,}|gh[pousr]_[A-Za-z0-9]{16,}|github_pat_[\w]{16,}|xox[abprs]-[\w-]{8,}|AIza[\w-]{20,}|AKIA[0-9A-Z]{16}|eyJ[\w-]{10,}\.[\w-]{10,}\.[\w-]+)\b/g;
const BEARER_RE = /\b(Bearer\s+)[A-Za-z0-9._~+/=-]{8,}/gi;

export const makeTraceId = () => crypto.randomBytes(16).toString('hex');
export const makeSpanId = () => crypto.randomBytes(8).toString('hex');

export function redactTraceText(input) {
  return String(input ?? '')
    .replace(BEARER_RE, '$1[REDACTED]')
    .replace(SECRET_VALUE_RE, '[REDACTED]');
}

export function redactTraceUrl(rawUrl) {
  const s = String(rawUrl || '');
  try {
    const u = new URL(s);
    for (const key of [...u.searchParams.keys()]) {
      if (SENSITIVE_QUERY_RE.test(key)) u.searchParams.set(key, '[REDACTED]');
    }
    if (u.password) u.password = '[REDACTED]';
    return redactTraceText(u.toString());
  } catch {
    return redactTraceText(s);
  }
}

export function redactTraceHeaders(headers) {
  const out = {};
  if (!headers) return out;
  const pairs = typeof headers.entries === 'function'
    ? [...headers.entries()]
    : Array.isArray(headers)
      ? headers
      : Object.entries(headers);
  for (const [rawK, rawV] of pairs) {
    const k = String(rawK || '').toLowerCase();
    if (!k) continue;
    if (SENSITIVE_HEADER_RE.test(k) || /secret|token|key|password|cookie/i.test(k)) {
      out[k] = '[REDACTED]';
    } else {
      out[k] = redactTraceText(String(rawV ?? ''));
    }
  }
  return out;
}

function scrubAttrValue(v) {
  if (typeof v === 'string') return redactTraceText(v).slice(0, 500);
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  if (typeof v === 'boolean') return v;
  return undefined;
}

function scrubAttributes(attrs) {
  const out = {};
  if (!attrs || typeof attrs !== 'object') return out;
  let count = 0;
  for (const [k, v] of Object.entries(attrs)) {
    if (count >= 32) break;
    const key = String(k || '').slice(0, 80);
    if (!key || /secret|token|password|apikey|api_key/i.test(key)) continue;
    const clean = scrubAttrValue(v);
    if (clean !== undefined) {
      out[key] = clean;
      count++;
    }
  }
  return out;
}

async function atomicWrite(file, content) {
  await fsp.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${crypto.randomBytes(3).toString('hex')}.tmp`;
  await fsp.writeFile(tmp, content, 'utf8');
  for (let i = 0; ; i++) {
    try {
      await fsp.rename(tmp, file);
      return;
    } catch (e) {
      if (!['EPERM', 'EBUSY', 'EACCES'].includes(e.code) || i >= 8) {
        await fsp.rm(tmp, { force: true }).catch(() => {});
        throw e;
      }
      await new Promise((r) => setTimeout(r, 25 + i * 20));
    }
  }
}

function normalizeSpan(sessionId, raw) {
  const now = Date.now();
  const startMs = Number.isFinite(Number(raw?.startMs)) ? Number(raw.startMs) : now;
  const endMsRaw = Number.isFinite(Number(raw?.endMs)) ? Number(raw.endMs) : startMs;
  const endMs = Math.max(startMs, endMsRaw);
  const durationMs = Number.isFinite(Number(raw?.durationMs))
    ? Math.max(0, Number(raw.durationMs))
    : Math.max(0, endMs - startMs);
  const kind = SPAN_KINDS.includes(raw?.kind) ? raw.kind : 'other';
  return {
    traceId: typeof raw?.traceId === 'string' && /^[0-9a-f]{16,32}$/i.test(raw.traceId) ? raw.traceId.padStart(32, '0').slice(0, 32) : makeTraceId(),
    spanId: typeof raw?.spanId === 'string' && /^[0-9a-f]{8,16}$/i.test(raw.spanId) ? raw.spanId.padStart(16, '0').slice(0, 16) : makeSpanId(),
    parentSpanId: typeof raw?.parentSpanId === 'string' && /^[0-9a-f]{8,16}$/i.test(raw.parentSpanId) ? raw.parentSpanId.padStart(16, '0').slice(0, 16) : '',
    sessionId: String(sessionId || raw?.sessionId || 'unknown').slice(0, 80),
    turnId: String(raw?.turnId || '').slice(0, 80),
    name: String(raw?.name || kind).slice(0, 120),
    kind,
    startMs,
    endMs,
    durationMs: Math.round(durationMs * 100) / 100,
    status: raw?.status === 'error' ? 'error' : 'ok',
    attributes: scrubAttributes(raw?.attributes),
  };
}

// ------------------------------------------------------------------ OTLP/HTTP JSON export
function toOtlpAttr(key, value) {
  if (typeof value === 'boolean') return { key, value: { boolValue: value } };
  if (typeof value === 'number') {
    return Number.isInteger(value)
      ? { key, value: { intValue: String(value) } }
      : { key, value: { doubleValue: value } };
  }
  return { key, value: { stringValue: String(value) } };
}

function msToUnixNanoString(ms) {
  const big = BigInt(Math.max(0, Math.round(Number(ms) || 0))) * 1_000_000n;
  return big.toString();
}

export function buildOtlpPayload(spans = [], {
  serviceName = 'comedy-harness',
  serviceVersion = '1.0.0',
} = {}) {
  const list = (Array.isArray(spans) ? spans : []).map((s) => ({
    traceId: s.traceId,
    spanId: s.spanId,
    ...(s.parentSpanId ? { parentSpanId: s.parentSpanId } : {}),
    name: s.name,
    kind: 1, // SPAN_KIND_INTERNAL
    startTimeUnixNano: msToUnixNanoString(s.startMs),
    endTimeUnixNano: msToUnixNanoString(s.endMs),
    attributes: [
      toOtlpAttr('comedy.span.kind', s.kind || 'other'),
      ...(s.sessionId ? [toOtlpAttr('comedy.session.id', s.sessionId)] : []),
      ...(s.turnId ? [toOtlpAttr('comedy.turn.id', s.turnId)] : []),
      ...Object.entries(s.attributes || {}).map(([k, v]) => toOtlpAttr(k, v)),
    ],
    status: { code: s.status === 'error' ? 2 : 1 },
  }));

  return {
    resourceSpans: [
      {
        resource: {
          attributes: [
            toOtlpAttr('service.name', serviceName),
            toOtlpAttr('service.version', serviceVersion),
          ],
        },
        scopeSpans: [
          {
            scope: { name: serviceName, version: serviceVersion },
            spans: list,
          },
        ],
      },
    ],
  };
}

export async function exportOtlp(endpoint, spans, {
  fetchImpl = globalThis.fetch,
  timeoutMs = 5000,
  headers = {},
  serviceName = 'comedy-harness',
  serviceVersion = '1.0.0',
} = {}) {
  const url = String(endpoint || '').trim();
  if (!url) return { ok: false, skipped: 'disabled', exported: 0 };
  if (!/^https?:\/\//i.test(url)) return { ok: false, error: 'otlpEndpoint must start with http:// or https://', exported: 0 };
  if (!Array.isArray(spans) || !spans.length) return { ok: true, exported: 0 };

  const payload = buildOtlpPayload(spans, { serviceName, serviceVersion });
  try {
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(timeoutMs),
    });
    return { ok: res.ok, status: res.status, exported: res.ok ? spans.length : 0 };
  } catch (e) {
    return { ok: false, error: e?.message || 'OTLP export failed', exported: 0 };
  }
}

// ------------------------------------------------------------------ waterfall builder & text formatter
export function buildTelemetryWaterfall(spans = []) {
  const list = Array.isArray(spans) ? spans : [];
  if (!list.length) return [];

  const groups = new Map();
  for (const s of list) {
    const key = s.turnId || s.traceId || s.spanId;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(s);
  }

  const turns = [];
  for (const [key, gSpans] of groups.entries()) {
    const sorted = gSpans.slice().sort((a, b) => (a.startMs - b.startMs) || (a.kind === 'turn' ? -1 : b.kind === 'turn' ? 1 : 0));
    const minStart = sorted.reduce((mn, s) => Math.min(mn, s.startMs), sorted[0].startMs);
    const maxEnd = sorted.reduce((mx, s) => Math.max(mx, s.endMs), sorted[0].endMs);
    const totalMs = Math.max(1, Math.round((maxEnd - minStart) * 100) / 100);
    const turnSpan = sorted.find((s) => s.kind === 'turn');
    turns.push({
      id: key,
      traceId: sorted[0].traceId,
      turnId: turnSpan?.turnId || sorted[0].turnId || key,
      startMs: minStart,
      endMs: maxEnd,
      totalMs: turnSpan ? Math.max(turnSpan.durationMs, totalMs) : totalMs,
      status: sorted.some((s) => s.status === 'error') ? 'error' : 'ok',
      rows: sorted.map((s) => ({
        spanId: s.spanId,
        parentSpanId: s.parentSpanId || '',
        name: s.name,
        kind: s.kind,
        offsetMs: Math.max(0, Math.round((s.startMs - minStart) * 100) / 100),
        durationMs: s.durationMs,
        status: s.status,
        attributes: s.attributes || {},
      })),
    });
  }
  return turns.sort((a, b) => a.startMs - b.startMs);
}

export function summarizeSpans(spans = []) {
  const list = Array.isArray(spans) ? spans : [];
  const avg = (arr) => (arr.length ? Math.round((arr.reduce((a, b) => a + b, 0) / arr.length) * 10) / 10 : 0);
  const byKind = (k) => list.filter((s) => s.kind === k).map((s) => s.durationMs);
  const turns = buildTelemetryWaterfall(list);
  return {
    totalSpans: list.length,
    turnsCount: turns.length,
    avgTurnMs: avg(turns.map((t) => t.totalMs)),
    avgLoadMs: avg(byKind('model_load')),
    avgTtftMs: avg(byKind('ttft')),
    avgGenerationMs: avg(byKind('generation')),
    toolCount: list.filter((s) => s.kind === 'tool').length,
    toolErrorCount: list.filter((s) => s.kind === 'tool' && s.status === 'error').length,
    hookCount: list.filter((s) => s.kind === 'hook').length,
    compactionCount: list.filter((s) => s.kind === 'compaction').length,
  };
}

export function formatTelemetryWaterfall(sessionData, { maxTurns = 3, width = 28 } = {}) {
  const turns = Array.isArray(sessionData?.waterfall)
    ? sessionData.waterfall
    : buildTelemetryWaterfall(Array.isArray(sessionData) ? sessionData : sessionData?.spans || []);
  if (!turns.length) return 'No turn timing spans recorded yet.';

  const shown = turns.slice(-Math.max(1, maxTurns));
  const lines = [];
  for (let idx = 0; idx < shown.length; idx++) {
    const t = shown[idx];
    const total = Math.max(1, t.totalMs || 1);
    const labelNum = turns.length - shown.length + idx + 1;
    lines.push(`Turn ${labelNum} (${Math.round(t.totalMs)}ms${t.status === 'error' ? ', error' : ''}):`);
    for (let i = 0; i < t.rows.length; i++) {
      const r = t.rows[i];
      const prefix = r.kind === 'turn' ? '  ' : (i === t.rows.length - 1 ? '  └─ ' : '  ├─ ');
      const rawName = `${prefix}${r.name}`;
      const colName = rawName.length > 24 ? `${rawName.slice(0, 23)}…` : rawName.padEnd(24);
      const startCol = Math.min(width - 1, Math.max(0, Math.floor((r.offsetMs / total) * width)));
      const spanCols = Math.max(1, Math.min(width - startCol, Math.round((r.durationMs / total) * width)));
      const bar = ' '.repeat(startCol) + '█'.repeat(spanCols) + ' '.repeat(Math.max(0, width - startCol - spanCols));
      const dur = `${Math.round(r.durationMs)}ms`.padStart(7);
      const flag = r.status === 'error' ? ' [err]' : '';
      lines.push(`${colName} |${bar}| ${dur}${flag}`);
    }
  }
  return lines.join('\n');
}

// ------------------------------------------------------------------ bounded per-session telemetry store
export function createTelemetryStore(dataDir, {
  getOtlpEndpoint = () => '',
  serviceName = 'comedy-harness',
  serviceVersion = '1.0.0',
  maxSpansPerSession = MAX_SPANS_DEFAULT,
  fetchImpl = globalThis.fetch,
} = {}) {
  const dir = path.join(dataDir, 'telemetry');
  const cache = new Map(); // sessionId -> { updated, spans: [] }
  const pendingWrites = new Map();
  const inflightExports = new Set();

  const safeSessionId = (id) => {
    const s = String(id || '').trim();
    return SAFE_ID_RE.test(s) ? s : '';
  };
  const fileFor = (id) => path.join(dir, `${id}.json`);

  function trimCache() {
    while (cache.size > MAX_SESSIONS_CACHED) {
      const oldest = cache.keys().next().value;
      cache.delete(oldest);
    }
  }

  function loadSessionSync(id) {
    const sid = safeSessionId(id);
    if (!sid) return { sessionId: '', updated: 0, spans: [] };
    if (cache.has(sid)) return cache.get(sid);
    try {
      const parsed = JSON.parse(fs.readFileSync(fileFor(sid), 'utf8'));
      const rec = {
        sessionId: sid,
        updated: Number(parsed?.updated) || 0,
        spans: Array.isArray(parsed?.spans) ? parsed.spans.slice(-maxSpansPerSession) : [],
      };
      cache.set(sid, rec);
      trimCache();
      return rec;
    } catch {
      const rec = { sessionId: sid, updated: 0, spans: [] };
      cache.set(sid, rec);
      trimCache();
      return rec;
    }
  }

  function schedulePersist(sid, rec) {
    const prev = pendingWrites.get(sid) || Promise.resolve();
    const next = prev
      .catch(() => {})
      .then(() => atomicWrite(fileFor(sid), JSON.stringify({ version: 1, sessionId: sid, updated: rec.updated, spans: rec.spans })))
      .catch(() => {});
    pendingWrites.set(sid, next);
    next.finally(() => { if (pendingWrites.get(sid) === next) pendingWrites.delete(sid); });
    return next;
  }

  function maybeExportOtlp(spans) {
    const endpoint = typeof getOtlpEndpoint === 'function' ? String(getOtlpEndpoint() || '').trim() : '';
    if (!endpoint || !spans.length) return;
    const p = exportOtlp(endpoint, spans, { fetchImpl, serviceName, serviceVersion }).catch(() => ({ ok: false }));
    inflightExports.add(p);
    p.finally(() => inflightExports.delete(p));
  }

  function recordSpans(sessionId, spans = []) {
    const sid = safeSessionId(sessionId);
    if (!sid || !Array.isArray(spans) || !spans.length) return [];
    const rec = loadSessionSync(sid);
    const added = spans.slice(0, 100).map((s) => normalizeSpan(sid, s));
    rec.spans.push(...added);
    if (rec.spans.length > maxSpansPerSession) {
      rec.spans.splice(0, rec.spans.length - maxSpansPerSession);
    }
    rec.updated = Date.now();
    schedulePersist(sid, rec);
    maybeExportOtlp(added);
    return added;
  }

  function recordSpan(sessionId, span) {
    return recordSpans(sessionId, [span])[0] || null;
  }

  function startSpan(sessionId, { name, kind = 'other', turnId = '', traceId = '', parentSpanId = '', attributes = {}, startMs = Date.now() } = {}) {
    const sid = safeSessionId(sessionId);
    const tid = traceId || makeTraceId();
    const spanId = makeSpanId();
    let ended = false;
    return {
      traceId: tid,
      spanId,
      startMs,
      end({ status = 'ok', attributes: endAttrs = {}, endMs = Date.now() } = {}) {
        if (ended) return null;
        ended = true;
        if (!sid) return null;
        return recordSpan(sid, {
          traceId: tid,
          spanId,
          parentSpanId,
          turnId,
          name,
          kind,
          startMs,
          endMs,
          status,
          attributes: { ...attributes, ...endAttrs },
        });
      },
    };
  }

  function recordModelTiming(sessionId, {
    traceId = makeTraceId(),
    parentSpanId = '',
    turnId = '',
    model = '',
    provider = '',
    startMs = Date.now(),
    firstTokenMs = 0,
    endMs = Date.now(),
    loadDurationNs = 0,
    promptEvalDurationNs = 0,
    evalDurationNs = 0,
    promptTokens = 0,
    completionTokens = 0,
    status = 'ok',
    error = '',
  } = {}) {
    const spans = [];
    const baseAttrs = {
      ...(provider ? { provider } : {}),
      ...(model ? { model } : {}),
      ...(promptTokens ? { promptTokens } : {}),
      ...(completionTokens ? { completionTokens } : {}),
      ...(error ? { error: String(error).slice(0, 200) } : {}),
    };
    const loadMs = loadDurationNs > 0 ? loadDurationNs / 1e6 : 0;
    let cursor = startMs;
    if (loadMs > 0) {
      spans.push({
        traceId, parentSpanId, turnId, name: 'model.load', kind: 'model_load',
        startMs: cursor, endMs: cursor + loadMs, durationMs: loadMs, status, attributes: baseAttrs,
      });
      cursor += loadMs;
    }
    // The server's own reading time, when it gave one, beats the clock around the stream (it leaves out the
    // queue and the network); without it the time to the first token is used, as before.
    const ttftEnd = promptEvalDurationNs > 0
      ? cursor + promptEvalDurationNs / 1e6
      : firstTokenMs && firstTokenMs >= startMs
        ? firstTokenMs
        : 0;
    if (ttftEnd > startMs) {
      const ttftStart = Math.min(cursor, ttftEnd);
      spans.push({
        traceId, parentSpanId, turnId, name: 'model.ttft', kind: 'ttft',
        startMs: ttftStart, endMs: ttftEnd, durationMs: ttftEnd - ttftStart, status, attributes: baseAttrs,
      });
      cursor = ttftEnd;
    }
    const genStart = Math.min(cursor, endMs);
    const genDur = evalDurationNs > 0 ? evalDurationNs / 1e6 : Math.max(0, endMs - genStart);
    spans.push({
      traceId, parentSpanId, turnId, name: 'model.generate', kind: 'generation',
      startMs: genStart, endMs: Math.max(endMs, genStart + genDur), durationMs: genDur, status, attributes: baseAttrs,
    });
    return recordSpans(sessionId, spans);
  }

  function getSession(sessionId, { limit = 200 } = {}) {
    const sid = safeSessionId(sessionId);
    if (!sid) {
      return { sessionId: '', spans: [], waterfall: [], summary: summarizeSpans([]), textWaterfall: formatTelemetryWaterfall([]) };
    }
    const rec = loadSessionSync(sid);
    const spans = rec.spans.slice(-Math.max(1, Math.min(maxSpansPerSession, Number(limit) || 200)));
    const waterfall = buildTelemetryWaterfall(spans);
    return {
      sessionId: sid,
      updated: rec.updated,
      spans,
      waterfall,
      summary: summarizeSpans(spans),
      textWaterfall: formatTelemetryWaterfall({ waterfall }),
    };
  }

  async function getSummary({ days = 30, maxSessions = 30 } = {}) {
    const since = Date.now() - Math.max(1, Number(days) || 30) * 86400000;
    let names = [];
    try { names = (await fsp.readdir(dir)).filter((n) => n.endsWith('.json')); } catch { names = []; }
    const allSpans = [];
    const sessions = [];
    for (const f of names) {
      const sid = f.slice(0, -5);
      if (!SAFE_ID_RE.test(sid)) continue;
      const rec = loadSessionSync(sid);
      if (!rec.spans.length) continue;
      const latest = rec.updated || rec.spans.at(-1)?.endMs || 0;
      if (latest < since) continue;
      sessions.push({ sessionId: sid, updated: latest, spans: rec.spans });
    }
    sessions.sort((a, b) => b.updated - a.updated);
    const picked = sessions.slice(0, maxSessions);
    for (const s of picked) allSpans.push(...s.spans);
    const latest = picked[0] ? getSession(picked[0].sessionId) : null;
    return {
      days,
      sessions: picked.length,
      summary: summarizeSpans(allSpans),
      latestSessionId: latest?.sessionId || '',
      latestWaterfall: latest?.waterfall?.slice(-3) || [],
      textWaterfall: latest ? latest.textWaterfall : 'No turn timing spans recorded yet.',
    };
  }

  async function deleteSession(sessionId) {
    const sid = safeSessionId(sessionId);
    if (!sid) return;
    cache.delete(sid);
    await (pendingWrites.get(sid) || Promise.resolve()).catch(() => {});
    await fsp.rm(fileFor(sid), { force: true }).catch(() => {});
  }

  async function flush() {
    await Promise.all([...pendingWrites.values(), ...inflightExports]);
  }

  return {
    dir,
    recordSpan,
    recordSpans,
    startSpan,
    recordModelTiming,
    getSession,
    getSummary,
    deleteSession,
    flush,
    flushOtlp: () => Promise.all([...inflightExports]),
  };
}

// ------------------------------------------------------------------ HTTP record / replay harness
function normalizeReqBody(body) {
  if (body == null) return null;
  const text = typeof body === 'string'
    ? body
    : Buffer.isBuffer(body) || body instanceof Uint8Array
      ? Buffer.from(body).toString('utf8')
      : String(body);
  const scrubbed = redactTraceText(text);
  try {
    return JSON.parse(scrubbed);
  } catch {
    return scrubbed;
  }
}

function requestFingerprint(method, rawUrl, parsedBody) {
  let pathname = rawUrl;
  try { pathname = new URL(rawUrl).pathname; } catch { /* keep raw */ }
  const model = parsedBody && typeof parsedBody === 'object' ? String(parsedBody.model || '') : '';
  const msgCount = parsedBody && typeof parsedBody === 'object' && Array.isArray(parsedBody.messages)
    ? parsedBody.messages.length
    : parsedBody && typeof parsedBody === 'object' && Array.isArray(parsedBody.input)
      ? parsedBody.input.length
      : -1;
  return {
    method: String(method || 'GET').toUpperCase(),
    pathname,
    model,
    msgCount,
  };
}

export function createTraceRecorder(filePath, { fetchImpl = globalThis.fetch } = {}) {
  const resolved = path.resolve(String(filePath));
  let seq = 0;
  let writeChain = Promise.resolve();

  function enqueueWrite(entry) {
    const line = `${JSON.stringify(entry)}\n`;
    writeChain = writeChain
      .catch(() => {})
      .then(async () => {
        await fsp.mkdir(path.dirname(resolved), { recursive: true });
        await fsp.appendFile(resolved, line, 'utf8');
      });
    return writeChain;
  }

  async function recordFetch(url, init = {}) {
    const rawUrl = String(url);
    const method = String(init?.method || 'GET').toUpperCase();
    const reqHeaders = redactTraceHeaders(init?.headers);
    const reqBody = normalizeReqBody(init?.body);
    const fp = requestFingerprint(method, rawUrl, reqBody);
    const startedAt = Date.now();
    const res = await fetchImpl(url, init);
    const resHeaders = redactTraceHeaders(res.headers);
    const status = res.status;
    const statusText = res.statusText || '';
    const entrySeq = ++seq;

    if (!res.body) {
      await enqueueWrite({
        version: 1,
        seq: entrySeq,
        ts: startedAt,
        durationMs: Date.now() - startedAt,
        request: { method, url: redactTraceUrl(rawUrl), pathname: fp.pathname, headers: reqHeaders, body: reqBody },
        response: { status, statusText, headers: resHeaders, encoding: 'utf8', chunks: [] },
      });
      return res;
    }

    const chunks = [];
    const reader = res.body.getReader();
    const decoder = new TextDecoder('utf-8', { fatal: false });
    let finished = false;
    const commit = () => {
      if (finished) return;
      finished = true;
      const tail = decoder.decode();
      if (tail) chunks.push(redactTraceText(tail));
      enqueueWrite({
        version: 1,
        seq: entrySeq,
        ts: startedAt,
        durationMs: Date.now() - startedAt,
        request: { method, url: redactTraceUrl(rawUrl), pathname: fp.pathname, headers: reqHeaders, body: reqBody },
        response: { status, statusText, headers: resHeaders, encoding: 'utf8', chunks },
      });
    };

    const passthrough = new ReadableStream({
      async pull(controller) {
        try {
          const { value, done } = await reader.read();
          if (done) {
            commit();
            controller.close();
            return;
          }
          chunks.push(redactTraceText(decoder.decode(value, { stream: true })));
          controller.enqueue(value);
        } catch (err) {
          commit();
          controller.error(err);
        }
      },
      cancel(reason) {
        commit();
        return reader.cancel(reason).catch(() => {});
      },
    });

    const outHeaders = new Headers();
    for (const [k, v] of res.headers.entries()) {
      if (k.toLowerCase() === 'content-encoding' || k.toLowerCase() === 'content-length') continue;
      outHeaders.set(k, v);
    }
    return new Response(passthrough, { status, statusText, headers: outHeaders });
  }

  return {
    filePath: resolved,
    fetch: recordFetch,
    flush: () => writeChain,
  };
}

export function createTraceReplayer(filePath) {
  const resolved = path.resolve(String(filePath));
  const raw = fs.readFileSync(resolved, 'utf8');
  const entries = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => JSON.parse(l));
  const used = new Set();

  function pickEntry(url, init = {}) {
    const method = String(init?.method || 'GET').toUpperCase();
    const body = normalizeReqBody(init?.body);
    const fp = requestFingerprint(method, String(url), body);

    const matchesPath = (e) => {
      const em = String(e.request?.method || 'GET').toUpperCase();
      const ep = e.request?.pathname || (() => { try { return new URL(e.request?.url || '').pathname; } catch { return ''; } })();
      return em === fp.method && ep === fp.pathname;
    };

    // 1. Exact match on method + pathname + model + message count among unused entries (in order).
    for (let i = 0; i < entries.length; i++) {
      if (used.has(i)) continue;
      const e = entries[i];
      if (!matchesPath(e)) continue;
      const efp = requestFingerprint(e.request?.method, e.request?.url || e.request?.pathname || '', e.request?.body);
      if ((!fp.model || efp.model === fp.model) && (fp.msgCount < 0 || efp.msgCount === fp.msgCount)) {
        used.add(i);
        return e;
      }
    }

    // 2. Fallback: next unused entry with matching method + pathname.
    for (let i = 0; i < entries.length; i++) {
      if (used.has(i)) continue;
      if (matchesPath(entries[i])) {
        used.add(i);
        return entries[i];
      }
    }

    throw new Error(`Replay trace has no remaining matching entry for ${fp.method} ${fp.pathname} (${resolved})`);
  }

  async function replayFetch(url, init = {}) {
    if (init?.signal?.aborted) {
      throw Object.assign(new Error('Aborted'), { name: 'AbortError' });
    }
    const entry = pickEntry(url, init);
    const resp = entry.response || {};
    const status = Number(resp.status) || 200;
    const statusText = resp.statusText || '';
    const headers = new Headers();
    for (const [k, v] of Object.entries(resp.headers || {})) {
      if (k.toLowerCase() === 'content-encoding' || k.toLowerCase() === 'content-length') continue;
      headers.set(k, String(v));
    }
    const rawChunks = Array.isArray(resp.chunks) ? resp.chunks : [];
    const enc = resp.encoding || 'utf8';
    let idx = 0;
    const stream = new ReadableStream({
      pull(controller) {
        if (init?.signal?.aborted) {
          controller.error(Object.assign(new Error('Aborted'), { name: 'AbortError' }));
          return;
        }
        if (idx >= rawChunks.length) {
          controller.close();
          return;
        }
        const chunk = rawChunks[idx++];
        const bytes = enc === 'base64' ? Buffer.from(String(chunk), 'base64') : Buffer.from(String(chunk), 'utf8');
        controller.enqueue(new Uint8Array(bytes));
      },
    });
    return new Response(stream, { status, statusText, headers });
  }

  return {
    filePath: resolved,
    total: entries.length,
    fetch: replayFetch,
    consumed: () => used.size,
    remaining: () => entries.length - used.size,
    reset: () => used.clear(),
  };
}

const recorderCache = new Map();
const replayerCache = new Map();

export function resetTraceCache() {
  recorderCache.clear();
  replayerCache.clear();
}

export async function flushTraceRecorders() {
  await Promise.all([...recorderCache.values()].map((r) => r.flush().catch(() => {})));
}

export async function traceFetch(url, init = {}, {
  fetchImpl = globalThis.fetch,
  recordFile = process.env.COMEDY_RECORD_TRACE,
  replayFile = process.env.COMEDY_REPLAY_TRACE,
} = {}) {
  const replay = String(replayFile || '').trim();
  if (replay) {
    const key = path.resolve(replay);
    let rep = replayerCache.get(key);
    if (!rep) {
      rep = createTraceReplayer(key);
      replayerCache.set(key, rep);
    }
    return rep.fetch(url, init);
  }

  const record = String(recordFile || '').trim();
  if (record) {
    const key = path.resolve(record);
    let rec = recorderCache.get(key);
    if (!rec) {
      rec = createTraceRecorder(key, { fetchImpl });
      recorderCache.set(key, rec);
    }
    return rec.fetch(url, init);
  }

  return fetchImpl(url, init);
}
