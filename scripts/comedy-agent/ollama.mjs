// The client for the main model server on this PC (Ollama's API): model discovery (/api/tags, /api/ps, /api/show), smart context sizing,
// structured JSON schema outputs, tool calling with small-model text-call rescue, and clean abort/timeout handling.
// Strata's models are listed beside Ollama's as "strata/<model>" and asked through Strata's OpenAI-style API; cloud
// models ("cloud/<provider>/<model>") are asked by cloud.mjs.
// Node built-ins only (no external packages).
import { DEFAULT_OLLAMA_URL, DEFAULT_STRATA_URL, STRATA_PREFIX, normalizeOllamaUrl, isExplicitOpenAICompatUrl, isStrataModel, isCloudModel, modelForName } from './config.mjs';

const DEFAULT_AUTO_CTX_CAP = 16384;

export function makeTimeoutSignal(timeoutMs, externalSignal, label = 'Ollama') {
  const effectiveMs = Number.isFinite(Number(timeoutMs)) && Number(timeoutMs) > 0 ? Number(timeoutMs) : 300000;
  const ac = new AbortController();
  let timedOut = false;
  let timer = setTimeout(() => {
    timedOut = true;
    ac.abort(new Error(`${label} request timed out after ${Math.round(effectiveMs / 1000)}s`));
  }, effectiveMs);
  const bump = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      timedOut = true;
      ac.abort(new Error(`${label} request timed out after ${Math.round(effectiveMs / 1000)}s`));
    }, effectiveMs);
  };
  const onAbort = () => ac.abort(externalSignal.reason || new Error('Aborted'));
  if (externalSignal) {
    if (externalSignal.aborted) onAbort();
    else externalSignal.addEventListener('abort', onAbort, { once: true });
  }
  const cleanup = () => {
    clearTimeout(timer);
    if (externalSignal) externalSignal.removeEventListener('abort', onAbort);
  };
  return { signal: ac.signal, isTimedOut: () => timedOut, bump, cleanup };
}

async function fetchOllamaChat(url, { body, timeoutMs = 300000, signal, fetchImpl = fetch } = {}) {
  const { signal: combined, bump, cleanup } = makeTimeoutSignal(timeoutMs, signal);
  try {
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: combined,
    });
    if (!res.ok) {
      const text = await res.text();
      let json = null;
      try { json = text ? JSON.parse(text) : null; } catch { /* non-JSON body */ }
      const detail = json?.error || text.slice(0, 400) || `HTTP ${res.status}`;
      const err = new Error(`HTTP ${res.status} from ${url}: ${detail}`);
      err.status = res.status;
      err.body = text;
      err.json = json;
      throw err;
    }
    // Streaming NDJSON (real Ollama with stream: true) avoids silent headersTimeout and bumps inactivity timer per chunk.
    if (body?.stream && res.body && typeof res.body.getReader === 'function') {
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = '';
      let content = '';
      let thinking = '';
      const toolCalls = [];
      let lastChunk = null;
      const consume = (line) => {
        const trimmed = line.trim();
        if (!trimmed) return;
        let obj;
        try { obj = JSON.parse(trimmed); } catch { return; }
        lastChunk = obj;
        if (obj?.error) throw new Error(`Ollama stream error: ${obj.error}`);
        const msg = obj?.message || {};
        if (typeof msg.content === 'string') content += msg.content;
        if (typeof msg.thinking === 'string') thinking += msg.thinking;
        if (Array.isArray(msg.tool_calls) && msg.tool_calls.length) toolCalls.push(...msg.tool_calls);
      };
      try {
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          bump();
          buf += dec.decode(value, { stream: true });
          let nl;
          while ((nl = buf.indexOf('\n')) !== -1) {
            consume(buf.slice(0, nl));
            buf = buf.slice(nl + 1);
          }
        }
        buf += dec.decode();
        if (buf.trim()) consume(buf);
      } finally {
        try { reader.releaseLock(); } catch { /* ignore */ }
      }
      return {
        ...(lastChunk || {}),
        message: { role: 'assistant', content, thinking, ...(toolCalls.length ? { tool_calls: toolCalls } : {}) },
      };
    }
    const text = await res.text();
    return text ? JSON.parse(text) : null;
  } finally {
    cleanup();
  }
}

async function fetchJson(url, { method = 'GET', body, headers = {}, timeoutMs = 10000, signal, fetchImpl = fetch } = {}) {
  const { signal: combined, cleanup } = makeTimeoutSignal(timeoutMs, signal);
  try {
    const reqHeaders = { ...headers };
    if (body !== undefined && !reqHeaders['content-type'] && !reqHeaders['Content-Type']) {
      reqHeaders['content-type'] = 'application/json';
    }
    const res = await fetchImpl(url, {
      method,
      headers: reqHeaders,
      body: body !== undefined ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined,
      signal: combined,
    });
    const text = await res.text();
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch { /* non-JSON body */ }
    if (!res.ok) {
      const detail = json?.error || text.slice(0, 400) || `HTTP ${res.status}`;
      const err = new Error(`HTTP ${res.status} from ${url}: ${detail}`);
      err.status = res.status;
      err.body = text;
      err.json = json;
      throw err;
    }
    return json;
  } finally {
    cleanup();
  }
}

// Why a server gave no answer, for a person ("fetch failed" says nothing).
function whyNot(err) {
  if ((err?.cause?.code || err?.code) === 'ECONNREFUSED') return 'nothing answers there';
  return /Timeout|Abort/.test(err?.name || '') || /timed? ?out|aborted/i.test(err?.message || '') ? 'it took too long' : err?.message || String(err);
}

export async function checkHealth(baseUrl = DEFAULT_OLLAMA_URL, { timeoutMs = 4000, fetchImpl = fetch } = {}) {
  const clean = normalizeOllamaUrl(baseUrl);
  try {
    const data = await fetchJson(`${clean}/api/version`, { timeoutMs, fetchImpl });
    return { ok: true, version: String(data?.version || ''), baseUrl: clean, error: '' };
  } catch (err) {
    return { ok: false, version: '', baseUrl: clean, error: whyNot(err) };
  }
}

// Strata's models (a model server of its own, OpenAI-style), as "strata/<model>". Only a server that says it is Strata
// (its models are owned_by "strata", or /health says service "strata"); [] when it isn't running.
export async function listStrataModels(strataUrl = DEFAULT_STRATA_URL, { timeoutMs = 2500, fetchImpl = fetch } = {}) {
  if (!strataUrl) return [];
  let clean;
  try { clean = normalizeOllamaUrl(strataUrl); } catch { return []; }
  let data;
  try { data = await fetchJson(`${clean}/v1/models`, { timeoutMs, fetchImpl }); } catch { return []; }
  const rows = Array.isArray(data?.data) ? data.data : [];
  let strata = rows.some((m) => m?.owned_by === 'strata');
  if (!strata && rows.length) {
    try { strata = (await fetchJson(`${clean}/health`, { timeoutMs, fetchImpl }))?.service === 'strata'; } catch { /* not Strata */ }
  }
  if (!strata) return [];
  return rows.map((m) => {
    const id = String(m?.id || '').trim();
    if (!id) return null;
    const mods = Array.isArray(m?.architecture?.input_modalities) ? m.architecture.input_modalities : [];
    const status = m?.status && typeof m.status === 'object' ? m.status.value : m?.status;
    return {
      name: `${STRATA_PREFIX}${id}`, server: 'strata', serverUrl: clean, remoteName: id,
      size: 0, modifiedAt: '', digest: '', family: '', families: [], parameterSize: '', quantization: '',
      contextLength: Number(m?.max_model_len || m?.context_length || m?.meta?.n_ctx) || 0,
      capabilities: ['completion', 'tools', ...(mods.includes('image') ? ['vision'] : [])].sort(),
      loaded: !status || status === 'loaded', sizeVram: 0, expiresAt: '',
    };
  }).filter(Boolean);
}

// Ollama's models, and Strata's after them when strataUrl is given. With Ollama down, Strata's alone (Ollama's error
// when there are none).
export async function listModels(baseUrl = DEFAULT_OLLAMA_URL, { timeoutMs = 8000, fetchImpl = fetch, strataUrl = '' } = {}) {
  if (strataUrl) {
    const [own, strata] = await Promise.all([
      listModels(baseUrl, { timeoutMs, fetchImpl }).then((list) => ({ list }), (err) => ({ err })),
      listStrataModels(strataUrl, { fetchImpl }),
    ]);
    if (own.err) { if (strata.length) return strata; throw own.err; }
    return [...own.list, ...strata];
  }
  const clean = normalizeOllamaUrl(baseUrl);
  const [tags, ps] = await Promise.all([
    fetchJson(`${clean}/api/tags`, { timeoutMs, fetchImpl }),
    fetchJson(`${clean}/api/ps`, { timeoutMs: Math.min(timeoutMs, 3000), fetchImpl }).catch(() => ({ models: [] })),
  ]);
  const running = new Map();
  for (const m of Array.isArray(ps?.models) ? ps.models : []) {
    const key = String(m?.name || m?.model || '');
    if (key) running.set(key, m);
  }
  const list = (Array.isArray(tags?.models) ? tags.models : []).map((m) => {
    const name = String(m?.name || m?.model || '');
    const details = m?.details && typeof m.details === 'object' ? m.details : {};
    const live = running.get(name) || null;
    const capabilities = Array.isArray(m?.capabilities) ? [...m.capabilities].sort() : [];
    return {
      name,
      size: Number(m?.size) || 0,
      modifiedAt: String(m?.modified_at || ''),
      digest: String(m?.digest || ''),
      family: String(details.family || ''),
      families: Array.isArray(details.families) ? details.families : [],
      parameterSize: String(details.parameter_size || ''),
      quantization: String(details.quantization_level || ''),
      contextLength: Number(details.context_length) || 0,
      capabilities,
      loaded: Boolean(live),
      sizeVram: Number(live?.size_vram) || 0,
      expiresAt: String(live?.expires_at || ''),
    };
  }).filter((m) => m.name);
  list.sort((a, b) => a.name.localeCompare(b.name));
  return list;
}

export async function showModel(baseUrl = DEFAULT_OLLAMA_URL, model, { timeoutMs = 8000, fetchImpl = fetch } = {}) {
  const clean = normalizeOllamaUrl(baseUrl);
  const data = await fetchJson(`${clean}/api/show`, {
    method: 'POST',
    body: { model },
    timeoutMs,
    fetchImpl,
  });
  let contextLength = 0;
  const info = data?.model_info && typeof data.model_info === 'object' ? data.model_info : {};
  for (const [k, v] of Object.entries(info)) {
    if (k.endsWith('.context_length') && Number(v) > 0) {
      contextLength = Number(v);
      break;
    }
  }
  const capabilities = Array.isArray(data?.capabilities) ? [...data.capabilities].sort() : [];
  const details = data?.details && typeof data.details === 'object' ? data.details : {};
  return {
    name: model,
    contextLength: contextLength || Number(details.context_length) || 0,
    capabilities,
    family: String(details.family || ''),
    parameterSize: String(details.parameter_size || ''),
    quantization: String(details.quantization_level || ''),
  };
}

export function matchInstalledModel(wanted, models = []) {
  const target = String(wanted || '').trim();
  if (!target) return null;
  const exact = models.find((m) => m.name === target);
  if (exact) return exact;
  if (!target.includes(':')) {
    const withLatest = models.find((m) => m.name === `${target}:latest`);
    if (withLatest) return withLatest;
  }
  return null;
}

function scoreModel(m, { preferTools = false } = {}) {
  const name = m.name.toLowerCase();
  let score = 0;
  // Penalize pure embedding or vision-only models for code review / fixes
  if (/embed|bge|nomic-embed|mxbai/.test(name)) score -= 1000;
  if (m.capabilities.length && !m.capabilities.includes('completion')) score -= 500;
  if (preferTools && m.capabilities.includes('tools')) score += 45;
  else if (m.capabilities.includes('tools')) score += 20;
  if (/coder|code/.test(name)) score += 35;
  if (/gemma4|qwen3\.5|qwen4|deepseek|llama3/.test(name)) score += 20;
  // Favor responsive sizes (3 GB - 10 GB) so default auto-pick doesn't stall a 6-8 GB GPU
  const gb = (m.size || 0) / (1024 ** 3);
  if (gb > 0 && gb <= 10) score += 25;
  else if (gb > 10 && gb <= 20) score += 10;
  else if (gb > 20) score -= 5;
  if (m.loaded) score += 15;
  return score;
}

// A cloud model is only ever the one a role is set to: never an automatic pick or a fallback (it costs money).
export function pickModel({ config, role = 'reviewer', models: all = [], preferTools = false } = {}) {
  const models = all.filter((m) => m.server !== 'cloud');
  const roleModel = String(config?.models?.[role] || '').trim();
  const defaultModel = String(config?.models?.default || '').trim();
  const requested = modelForName(config, roleModel || defaultModel); // a model's username stands for the model

  if (requested) {
    const matched = matchInstalledModel(requested, all);
    if (matched) {
      return { model: matched.name, exists: true, fallbackUsed: false, warning: '', info: matched };
    }
    if (!models.length) {
      return { model: requested, exists: false, fallbackUsed: false, warning: `The model server on this PC listed no models; trying "${requested}" all the same.`, info: null };
    }
    const ranked = [...models].sort((a, b) => scoreModel(b, { preferTools }) - scoreModel(a, { preferTools }) || a.name.localeCompare(b.name));
    const best = ranked[0];
    return {
      model: best.name,
      exists: true,
      fallbackUsed: true,
      warning: isCloudModel(requested)
        ? `"${requested}" needs an API key saved on this PC; using "${best.name}" until then.`
        : `Configured model "${requested}" is not on this PC; falling back to "${best.name}".`,
      info: best,
    };
  }

  if (!models.length) {
    return { model: '', exists: false, fallbackUsed: false, warning: 'There is no model on this PC yet. Download one, or save an API key and pick a model in the Comedy Agent app.', info: null };
  }
  const ranked = [...models].sort((a, b) => scoreModel(b, { preferTools }) - scoreModel(a, { preferTools }) || a.name.localeCompare(b.name));
  return { model: ranked[0].name, exists: true, fallbackUsed: false, warning: '', info: ranked[0] };
}

export function stripThinking(text) {
  return String(text || '').replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
}

// How big a model is, from Ollama's parameter_size ("4.2B", "500M") or else its name's tag (":4b", ":e4b", "-3B-").
// small (up to ~5.5B, and any :1.5b/:2b/:3b/:4b/:e2b/:e4b tag) gets the tighter prompts and batches; unknown is medium.
const sizeToB = (num, unit) => {
  const n = Number(num);
  if (!Number.isFinite(n) || n <= 0) return 0;
  const u = String(unit || 'b').toLowerCase();
  return u === 'k' ? n / 1e6 : u === 'm' ? n / 1000 : u === 't' ? n * 1000 : n;
};
export function detectModelTier(modelInfo, modelName = '') {
  const name = String(modelName || modelInfo?.name || '').trim().toLowerCase();
  const ps = /(\d+(?:\.\d+)?)\s*([kmbt])\b/i.exec(String(modelInfo?.parameterSize ?? modelInfo?.parameter_size ?? ''));
  const fromInfo = ps ? sizeToB(ps[1], ps[2]) : 0;
  const tag = name.includes(':') ? name.slice(name.lastIndexOf(':') + 1) : '';
  const t = /^e?(\d+(?:\.\d+)?)([mb])(?![a-z0-9])/i.exec(tag) || /(?:^|[^a-z0-9.])e?(\d+(?:\.\d+)?)([mb])(?![a-z0-9])/i.exec(name);
  const fromName = t ? sizeToB(t[1], t[2]) : 0;
  const paramsB = Math.round((fromInfo || fromName) * 100) / 100;
  const isSmall = (paramsB > 0 && paramsB <= 5.5) || (fromName > 0 && fromName <= 5.5);
  return { paramsB, tier: isSmall ? 'small' : paramsB <= 14 && !(isCloudModel(name) && !paramsB) ? 'medium' : 'large', isSmall };
}

// The index of the bracket that closes the one at `start` (strings skipped), or -1.
function balancedEnd(s, start, open, close) {
  let depth = 0; let inStr = false; let esc = false;
  for (let i = start; i < s.length; i++) {
    const ch = s[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === '\\') esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === open) depth++;
    else if (ch === close) { depth--; if (depth === 0) return i; }
  }
  return -1;
}

export function extractJson(text) {
  const cleaned = stripThinking(text);
  if (!cleaned) return null;
  try { return JSON.parse(cleaned); } catch { /* continue */ }
  // Try fenced JSON blocks first
  for (const m of cleaned.matchAll(/```(?:json)?\s*\n([\s\S]*?)```/gi)) {
    try { return JSON.parse(m[1].trim()); } catch { /* keep searching */ }
  }
  // Balanced brace scan for first valid JSON object
  let obj = null;
  for (let start = cleaned.indexOf('{'); start !== -1; start = cleaned.indexOf('{', start + 1)) {
    const end = balancedEnd(cleaned, start, '{', '}');
    if (end === -1) continue;
    try { obj = { value: JSON.parse(cleaned.slice(start, end + 1)), start, end }; break; } catch { /* try the next one */ }
  }
  // A bare array a small model wrote instead of an object ("Here: [{...}, {...}]"): only when it holds that first object
  // (the object is one of its items), or when there is no object at all. An object of its own still wins.
  let tries = 0;
  for (let start = cleaned.indexOf('['); start !== -1 && (!obj || start < obj.start) && tries < 200; start = cleaned.indexOf('[', start + 1)) {
    tries++;
    const end = balancedEnd(cleaned, start, '[', ']');
    if (end === -1 || (obj && end < obj.end)) continue;
    try {
      const arr = JSON.parse(cleaned.slice(start, end + 1));
      if (Array.isArray(arr) && arr.length) return arr;
    } catch { /* not JSON: keep looking */ }
  }
  return obj ? obj.value : null;
}

// A forgiving reader for the call syntaxes small models write instead of JSON: Gemma's call:name{key:<escape>v<escape>},
// Python-ish name(key="v", n=3) and JS-ish {key: 'v'}. Returns { value, end } or null; never evaluates anything.
const QUOTE_TOKENS = ['<escape>', '<|"|>'];
const skipWs = (s, i) => { while (i < s.length && /\s/.test(s[i])) i++; return i; };
const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
function parseLooseValue(s, i, stops = ',}', depth = 0) {
  if (depth > 20) return null;
  i = skipWs(s, i);
  if (i >= s.length) return null;
  for (const q of QUOTE_TOKENS) {
    if (s.startsWith(q, i)) { const end = s.indexOf(q, i + q.length); return end === -1 ? null : { value: s.slice(i + q.length, end), end: end + q.length }; }
  }
  for (const q of ['"""', "'''"]) {
    if (s.startsWith(q, i)) { const end = s.indexOf(q, i + 3); return end === -1 ? null : { value: s.slice(i + 3, end).replace(/^\r?\n/, ''), end: end + 3 }; }
  }
  const c = s[i];
  if (c === '"' || c === "'" || c === '`') {
    const map = { n: '\n', t: '\t', r: '\r', b: '\b', f: '\f', 0: '\0' };
    let j = i + 1; let out = '';
    while (j < s.length && s[j] !== c) {
      if (s[j] === '\\' && j + 1 < s.length) {
        const n = s[j + 1];
        if (n === 'u' && /^[0-9a-fA-F]{4}$/.test(s.slice(j + 2, j + 6))) { out += String.fromCharCode(parseInt(s.slice(j + 2, j + 6), 16)); j += 6; continue; }
        out += Object.hasOwn(map, n) ? map[n] : n; j += 2; continue;
      }
      out += s[j]; j++;
    }
    return j >= s.length ? null : { value: out, end: j + 1 };
  }
  if (c === '{' || c === '[') {
    const isObj = c === '{'; const close = isObj ? '}' : ']';
    const value = isObj ? {} : [];
    let j = skipWs(s, i + 1);
    if (s[j] === close) return { value, end: j + 1 };
    for (;;) {
      j = skipWs(s, j);
      if (isObj) {
        let key;
        if (s[j] === '"' || s[j] === "'" || QUOTE_TOKENS.some((q) => s.startsWith(q, j))) { const k = parseLooseValue(s, j, ':', depth + 1); if (!k) return null; key = String(k.value); j = k.end; }
        else { const m = /^[A-Za-z_$][\w$.-]*/.exec(s.slice(j, j + 200)); if (!m) return null; key = m[0]; j += m[0].length; }
        j = skipWs(s, j);
        if (s[j] !== ':' && s[j] !== '=') return null;
        const v = parseLooseValue(s, j + 1, `,${close}`, depth + 1);
        if (!v) return null;
        if (!UNSAFE_KEYS.has(key)) value[key] = v.value;
        j = v.end;
      } else {
        const v = parseLooseValue(s, j, `,${close}`, depth + 1);
        if (!v) return null;
        value.push(v.value); j = v.end;
      }
      j = skipWs(s, j);
      if (s[j] === ',') { j = skipWs(s, j + 1); if (s[j] === close) return { value, end: j + 1 }; continue; }
      if (s[j] === close) return { value, end: j + 1 };
      return null;
    }
  }
  const num = /^-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?(?![\w.])/.exec(s.slice(i, i + 40));
  if (num) return { value: Number(num[0]), end: i + num[0].length };
  for (const [w, v] of [['true', true], ['false', false], ['null', null], ['True', true], ['False', false], ['None', null]]) {
    if (s.startsWith(w, i) && !/[\w$]/.test(s[i + w.length] || '')) return { value: v, end: i + w.length };
  }
  // A bare word (a path without quotes): up to the next stop character or the end of the line.
  let j = i;
  while (j < s.length && !stops.includes(s[j]) && s[j] !== '\n') j++;
  const word = s.slice(i, j).trim();
  return word ? { value: word, end: j } : null;
}
// name(key="v", n=3) or name({"key": "v"}) from just after the "(": { value, end } or null.
function parseCallArgs(s, i) {
  let j = skipWs(s, i);
  if (s[j] === ')') return { value: {}, end: j + 1 };
  if (s[j] === '{') {
    const v = parseLooseValue(s, j, ',)');
    if (!v || !v.value || typeof v.value !== 'object' || Array.isArray(v.value)) return null;
    const k = skipWs(s, v.end);
    return s[k] === ')' ? { value: v.value, end: k + 1 } : null;
  }
  const value = {};
  for (;;) {
    j = skipWs(s, j);
    const m = /^[A-Za-z_$][\w$]*/.exec(s.slice(j, j + 200));
    if (!m) return null;
    j = skipWs(s, j + m[0].length);
    if (s[j] !== '=' && s[j] !== ':') return null;
    const v = parseLooseValue(s, j + 1, ',)');
    if (!v) return null;
    if (!UNSAFE_KEYS.has(m[0])) value[m[0]] = v.value;
    j = skipWs(s, v.end);
    if (s[j] === ',') { j++; continue; }
    if (s[j] === ')') return { value, end: j + 1 };
    return null;
  }
}
const escapeRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
const isPlainObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

export function rescueTextToolCalls(text, allowedNames = []) {
  const cleaned = stripThinking(text);
  if (!cleaned) return [];
  const allow = new Set(allowedNames);
  const found = [];
  const accept = (obj) => {
    if (!obj || typeof obj !== 'object') return;
    const list = Array.isArray(obj) ? obj : Array.isArray(obj.tool_calls) ? obj.tool_calls : [obj];
    for (const item of list) {
      const fn = item?.function && typeof item.function === 'object' ? item.function : item;
      const name = String(fn?.name || fn?.tool || fn?.tool_name || fn?.function_name || (typeof fn?.function === 'string' ? fn.function : '') || '').trim();
      if (!name || (allow.size && !allow.has(name))) continue;
      let args = fn?.arguments ?? fn?.args ?? fn?.parameters ?? fn?.input ?? fn?.tool_input ?? fn?.params ?? {};
      if (typeof args === 'string') {
        try { args = JSON.parse(args); } catch { args = {}; }
      }
      if (!args || typeof args !== 'object') args = {};
      found.push({ name, arguments: args });
    }
  };
  for (const m of cleaned.matchAll(/```(?:json|tool_call|tool_code)?\s*\n([\s\S]*?)```/gi)) {
    const parsed = extractJson(m[1]);
    if (parsed) accept(parsed);
  }
  if (!found.length) {
    const parsed = extractJson(cleaned);
    if (parsed) accept(parsed);
  }
  // Text that is a JSON answer (a review's findings, say) is never read as a call: only plain text gets the looser forms.
  if (found.length || /^(?:```[\w-]*\s*)?[{[]/.test(cleaned)) return found;
  const calls = [];
  const seen = new Set();
  const push = (at, name, args) => {
    const key = `${name}:${JSON.stringify(args)}`;
    if (seen.has(key)) return;
    seen.add(key); calls.push({ at, name, arguments: args });
  };
  // Gemma's call:edit_file{path:<escape>lib/a.js<escape>, ...} (also inside <start_function_call> or a tool_code block).
  for (const m of cleaned.matchAll(/\bcall:\s*([A-Za-z_][\w.-]*)\s*(?=\{)/g)) {
    const name = m[1].replace(/^(?:default_api|functions|tools)\./, '');
    if (allow.size && !allow.has(name)) continue;
    const v = parseLooseValue(cleaned, m.index + m[0].length, ',}');
    if (v && isPlainObject(v.value)) push(m.index, name, v.value);
  }
  // edit_file({"path": "..."}) or read_file(path="...") at the start of a line, also as print(default_api.read_file(...)).
  if (allow.size) {
    const names = [...allow].map(escapeRe).join('|');
    const re = new RegExp(`^[ \\t>*-]*(?:print\\s*\\(\\s*)?(?:(?:default_api|functions|tools)\\.)?(${names})\\s*\\(`, 'gm');
    for (const m of cleaned.matchAll(re)) {
      const a = parseCallArgs(cleaned, m.index + m[0].length);
      if (a && Object.keys(a.value).length) push(m.index, m[1], a.value);
    }
  }
  return calls.sort((x, y) => x.at - y.at).map(({ name, arguments: args }) => ({ name, arguments: args }));
}

export function computeNumCtx({ modelInfo, configNumCtx = 0, promptChars = 0 } = {}) {
  const maxModel = Number(modelInfo?.contextLength) || DEFAULT_AUTO_CTX_CAP;
  if (Number(configNumCtx) > 0) {
    return Math.min(maxModel, Math.max(2048, Math.round(Number(configNumCtx))));
  }
  const estTokens = Math.ceil((promptChars || 0) / 3.0) + 3072;
  const target = Math.max(8192, Math.min(DEFAULT_AUTO_CTX_CAP, Math.ceil(estTokens / 2048) * 2048));
  return Math.min(maxModel, target);
}

export function normalizeToolCalls(rawCalls) {
  if (!Array.isArray(rawCalls)) return [];
  const out = [];
  for (const tc of rawCalls) {
    const fn = tc?.function || tc;
    const name = String(fn?.name || '').trim();
    if (!name) continue;
    let args = fn?.arguments ?? {};
    if (typeof args === 'string') {
      try { args = JSON.parse(args); } catch { args = {}; }
    }
    out.push({
      id: String(tc?.id || `call_${out.length + 1}`),
      name,
      arguments: args && typeof args === 'object' ? args : {},
    });
  }
  return out;
}

// Ollama-style messages for an OpenAI-style server: tool calls get ids (arguments as JSON text) and each tool result
// names the call it answers, in order.
export function toOpenAiMessages(messages = []) {
  let n = 0;
  const pending = [];
  return messages.map((m) => {
    if (m?.role === 'assistant' && Array.isArray(m.tool_calls) && m.tool_calls.length) {
      const calls = m.tool_calls.map((c) => {
        const fn = c?.function || c || {};
        const id = String(c?.id || `call_${++n}`);
        pending.push(id);
        const args = fn.arguments ?? {};
        return { id, type: 'function', function: { name: String(fn.name || ''), arguments: typeof args === 'string' ? args : JSON.stringify(args) } };
      });
      return { role: 'assistant', content: String(m.content || ''), tool_calls: calls };
    }
    if (m?.role === 'tool') return { role: 'tool', tool_call_id: String(m.tool_call_id || pending.shift() || `call_${++n}`), content: String(m.content ?? '') };
    return { role: m?.role || 'user', content: m?.content ?? '' };
  });
}

// One streamed answer from an OpenAI-style /v1/chat/completions (server-sent events; a plain JSON answer works too).
// The wait restarts with each piece, so a slow model on a long answer isn't cut off.
export async function fetchOpenAIStream(url, { body, headers = {}, label = 'Strata', redirect, timeoutMs = 300000, signal, fetchImpl = fetch } = {}) {
  const { signal: combined, bump, cleanup } = makeTimeoutSignal(timeoutMs, signal, label);
  try {
    const res = await fetchImpl(url, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'text/event-stream', ...headers }, body: JSON.stringify(body), signal: combined, ...(redirect ? { redirect } : {}) });
    if (!res.ok) {
      const text = await res.text();
      let json = null;
      try { json = text ? JSON.parse(text) : null; } catch { /* non-JSON body */ }
      const err = new Error(`HTTP ${res.status} from ${url}: ${json?.error?.message || json?.error || text.slice(0, 400) || res.status}`);
      err.status = res.status; err.body = text; err.json = json; err.retryAfter = res.headers?.get?.('retry-after');
      throw err;
    }
    const out = { content: '', thinking: '', toolCalls: [], usage: null, model: '' };
    const take = (obj) => {
      if (!obj || typeof obj !== 'object') return;
      if (obj.error) throw Object.assign(new Error(`${label} stream error: ${obj.error.message || obj.error}`), { streamError: true });
      if (obj.usage) out.usage = obj.usage;
      if (obj.model) out.model = String(obj.model);
      const ch = obj.choices?.[0];
      const d = ch?.delta || ch?.message || {};
      if (typeof d.content === 'string') out.content += d.content;
      const think = d.reasoning_content ?? d.reasoning;
      if (typeof think === 'string') out.thinking += think;
      for (const tc of Array.isArray(d.tool_calls) ? d.tool_calls : []) {
        const i = Number.isInteger(tc?.index) && tc.index >= 0 && tc.index < 256 ? tc.index : out.toolCalls.length;
        const cur = out.toolCalls[i] || (out.toolCalls[i] = { id: '', function: { name: '', arguments: '' } });
        if (tc.id) cur.id = tc.id;
        if (tc.extra_content) cur.extra_content = tc.extra_content; // (Gemini's thought signature: goes back with the call)
        if (tc.function?.name) cur.function.name += tc.function.name;
        const a = tc.function?.arguments;
        if (typeof a === 'string') cur.function.arguments += a;
        else if (a && typeof a === 'object') cur.function.arguments = JSON.stringify(a);
      }
    };
    if (!/event-stream/i.test(res.headers?.get?.('content-type') || '') || !res.body?.getReader) {
      const text = await res.text();
      try { take(JSON.parse(text)); } catch { for (const l of text.split(/\r?\n/)) if (l.startsWith('data:') && l.slice(5).trim() !== '[DONE]') { try { take(JSON.parse(l.slice(5))); } catch { /* not JSON */ } } }
      out.toolCalls = out.toolCalls.filter(Boolean);
      return out;
    }
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = '';
    const line = (l) => { const t = l.trim(); if (!t.startsWith('data:')) return; const d = t.slice(5).trim(); if (!d || d === '[DONE]') return; let obj; try { obj = JSON.parse(d); } catch { return; } take(obj); };
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        bump();
        buf += dec.decode(value, { stream: true });
        let nl;
        while ((nl = buf.indexOf('\n')) !== -1) { line(buf.slice(0, nl)); buf = buf.slice(nl + 1); }
      }
      buf += dec.decode();
      if (buf.trim()) line(buf);
    } finally {
      try { reader.releaseLock(); } catch { /* ignore */ }
    }
    out.toolCalls = out.toolCalls.filter(Boolean);
    return out;
  } finally {
    cleanup();
  }
}

// A chat with an OpenAI-style server (Strata). A JSON answer is asked for with response_format; a server that
// refuses it is asked again without.
async function chatOpenAI({ baseUrl, model, label, messages, schema, tools, temperature, timeoutMs, signal, fetchImpl }) {
  const endpoint = `${normalizeOllamaUrl(baseUrl)}/v1/chat/completions`;
  const hasTools = Array.isArray(tools) && tools.length > 0;
  const body = {
    model, messages: toOpenAiMessages(messages), temperature, stream: true,
    ...(hasTools ? { tools } : {}),
    ...(schema && !hasTools ? { response_format: { type: 'json_object' } } : {}),
  };
  const t0 = Date.now();
  let res;
  for (let attempt = 0; attempt < 2; attempt++) {
    try { res = await fetchOpenAIStream(endpoint, { body, timeoutMs, signal, fetchImpl }); break; }
    catch (err) {
      if (err?.status === 400 && body.response_format) { delete body.response_format; continue; }
      throw err;
    }
  }
  let toolCalls = normalizeToolCalls(res.toolCalls);
  if (!toolCalls.length && hasTools && res.content) {
    const names = tools.map((t) => t?.function?.name).filter(Boolean);
    toolCalls = rescueTextToolCalls(res.content, names).map((tc, i) => ({ id: `rescued_${i + 1}`, name: tc.name, arguments: tc.arguments }));
  }
  return {
    content: res.content,
    thinking: res.thinking,
    toolCalls,
    promptTokens: Number(res.usage?.prompt_tokens) || 0,
    completionTokens: Number(res.usage?.completion_tokens) || 0,
    durationMs: Date.now() - t0,
    model: label || model,
    toolsUnsupported: false,
    raw: res,
  };
}

export async function chat({
  baseUrl = DEFAULT_OLLAMA_URL,
  rawBaseUrl = '',
  model,
  messages,
  schema = null,
  tools = null,
  think = 'auto',
  modelInfo = null,
  numCtx = 0,
  temperature = 0.1,
  maxTokens = 0, // the longest answer (0: no limit of ours); only when the model answers without thinking first
  timeoutMs = 300000,
  signal,
  fetchImpl = fetch,
  strataUrl = '',
} = {}) {
  if (!model) throw new Error('Ollama chat requires a model name');
  if (isCloudModel(model)) return (await import('./cloud.mjs')).chatCloud({ model, messages, schema, tools, modelInfo, temperature, timeoutMs, signal, fetchImpl });
  // A Strata model: Strata's OpenAI-style API, streamed.
  if (isStrataModel(model)) {
    return chatOpenAI({ baseUrl: modelInfo?.serverUrl || strataUrl || DEFAULT_STRATA_URL, model: model.slice(STRATA_PREFIX.length), label: model, messages, schema, tools, temperature, timeoutMs, signal, fetchImpl });
  }
  const promptChars = (messages || []).reduce((acc, m) => acc + String(m?.content || '').length, 0);
  const ctx = computeNumCtx({ modelInfo, configNumCtx: numCtx, promptChars });

  // OpenAI-compatible fallback only when explicitly pointed at a non-Ollama /v1 endpoint
  if (isExplicitOpenAICompatUrl(rawBaseUrl)) {
    const endpoint = rawBaseUrl.replace(/\/+$/, '').endsWith('/chat/completions')
      ? rawBaseUrl.replace(/\/+$/, '')
      : `${rawBaseUrl.replace(/\/+$/, '')}/chat/completions`;
    const body = {
      model,
      messages,
      temperature,
      ...(Array.isArray(tools) && tools.length ? { tools } : {}),
      ...(schema && !(Array.isArray(tools) && tools.length) ? { response_format: { type: 'json_object' } } : {}),
    };
    const t0 = Date.now();
    const res = await fetchJson(endpoint, { method: 'POST', body, timeoutMs, signal, fetchImpl });
    const msg = res?.choices?.[0]?.message || {};
    return {
      content: String(msg.content || ''),
      thinking: String(msg.reasoning_content || ''),
      toolCalls: normalizeToolCalls(msg.tool_calls),
      promptTokens: Number(res?.usage?.prompt_tokens) || 0,
      completionTokens: Number(res?.usage?.completion_tokens) || 0,
      durationMs: Date.now() - t0,
      model: String(res?.model || model),
      toolsUnsupported: false,
      raw: res,
    };
  }

  const clean = normalizeOllamaUrl(baseUrl);
  const hasTools = Array.isArray(tools) && tools.length > 0;
  const supportsThinking = !modelInfo?.capabilities?.length || modelInfo.capabilities.includes('thinking');
  const supportsTools = !modelInfo?.capabilities?.length || modelInfo.capabilities.includes('tools');

  const buildPayload = ({ includeThink, includeTools, includeFormat }) => {
    const payload = {
      model,
      messages,
      stream: true,
      options: {
        temperature,
        num_ctx: ctx,
      },
    };
    if (includeFormat && schema && !includeTools) {
      payload.format = schema;
    }
    if (includeTools && hasTools) {
      payload.tools = tools;
    }
    if (includeThink && supportsThinking) {
      if (think === 'on') payload.think = true;
      else if (think === 'off') payload.think = false;
      else if (think === 'auto' && schema && !includeTools) payload.think = false;
    }
    if (maxTokens > 0 && (!supportsThinking || payload.think === false)) payload.options.num_predict = maxTokens;
    return payload;
  };

  let includeThink = true;
  let includeTools = hasTools && supportsTools;
  let includeFormat = Boolean(schema);
  let toolsUnsupported = hasTools && !supportsTools;

  const t0 = Date.now();
  let res;
  for (let attempt = 0; attempt < 4; attempt++) {
    const payload = buildPayload({ includeThink, includeTools, includeFormat });
    try {
      res = await fetchOllamaChat(`${clean}/api/chat`, { body: payload, timeoutMs, signal, fetchImpl });
      break;
    } catch (err) {
      const msg = String(err?.message || '').toLowerCase();
      if (attempt < 3 && err?.status === 400 && includeTools && /does not support tools|tool/.test(msg)) {
        includeTools = false;
        toolsUnsupported = true;
        continue;
      }
      if (attempt < 3 && err?.status === 400 && includeThink && /think/.test(msg)) {
        includeThink = false;
        continue;
      }
      if (attempt < 3 && err?.status === 400 && includeFormat && /format|schema/.test(msg)) {
        includeFormat = false;
        continue;
      }
      throw err;
    }
  }

  const msg = res?.message || {};
  const content = String(msg.content || '');
  const thinking = String(msg.thinking || '');
  let toolCalls = normalizeToolCalls(msg.tool_calls);
  if (!toolCalls.length && hasTools && content) {
    const names = tools.map((t) => t?.function?.name).filter(Boolean);
    const rescued = rescueTextToolCalls(content, names);
    toolCalls = rescued.map((tc, i) => ({ id: `rescued_${i + 1}`, name: tc.name, arguments: tc.arguments }));
  }

  return {
    content,
    thinking,
    toolCalls,
    promptTokens: Number(res?.prompt_eval_count) || 0,
    completionTokens: Number(res?.eval_count) || 0,
    durationMs: Date.now() - t0,
    model: String(res?.model || model),
    toolsUnsupported,
    raw: res,
  };
}
