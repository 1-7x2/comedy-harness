// Local Ollama client for ComedyAgent: model discovery (/api/tags, /api/ps, /api/show), smart context sizing,
// structured JSON schema outputs, tool calling with small-model text-call rescue, and clean abort/timeout handling.
// Node built-ins only (no external packages).
import { DEFAULT_OLLAMA_URL, normalizeOllamaUrl, isExplicitOpenAICompatUrl } from './config.mjs';

const DEFAULT_AUTO_CTX_CAP = 16384;

function makeTimeoutSignal(timeoutMs, externalSignal) {
  const ac = new AbortController();
  let timedOut = false;
  let timer = setTimeout(() => {
    timedOut = true;
    ac.abort(new Error(`Ollama request timed out after ${Math.round(timeoutMs / 1000)}s`));
  }, timeoutMs);
  const bump = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      timedOut = true;
      ac.abort(new Error(`Ollama request timed out after ${Math.round(timeoutMs / 1000)}s`));
    }, timeoutMs);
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

export async function checkHealth(baseUrl = DEFAULT_OLLAMA_URL, { timeoutMs = 4000, fetchImpl = fetch } = {}) {
  const clean = normalizeOllamaUrl(baseUrl);
  try {
    const data = await fetchJson(`${clean}/api/version`, { timeoutMs, fetchImpl });
    return { ok: true, version: String(data?.version || ''), baseUrl: clean, error: '' };
  } catch (err) {
    return { ok: false, version: '', baseUrl: clean, error: err?.message || String(err) };
  }
}

export async function listModels(baseUrl = DEFAULT_OLLAMA_URL, { timeoutMs = 8000, fetchImpl = fetch } = {}) {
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
  // Favor responsive local sizes (3 GB - 10 GB) so default auto-pick doesn't stall a 6-8 GB GPU
  const gb = (m.size || 0) / (1024 ** 3);
  if (gb > 0 && gb <= 10) score += 25;
  else if (gb > 10 && gb <= 20) score += 10;
  else if (gb > 20) score -= 5;
  if (m.loaded) score += 15;
  return score;
}

export function pickModel({ config, role = 'reviewer', models = [], preferTools = false } = {}) {
  const roleModel = String(config?.models?.[role] || '').trim();
  const defaultModel = String(config?.models?.default || '').trim();
  const requested = roleModel || defaultModel;

  if (requested) {
    const matched = matchInstalledModel(requested, models);
    if (matched) {
      return { model: matched.name, exists: true, fallbackUsed: false, warning: '', info: matched };
    }
    if (!models.length) {
      return { model: requested, exists: false, fallbackUsed: false, warning: `No models returned by Ollama; attempting configured model "${requested}".`, info: null };
    }
    const ranked = [...models].sort((a, b) => scoreModel(b, { preferTools }) - scoreModel(a, { preferTools }) || a.name.localeCompare(b.name));
    const best = ranked[0];
    return {
      model: best.name,
      exists: true,
      fallbackUsed: true,
      warning: `Configured model "${requested}" is not installed on Ollama; falling back to "${best.name}".`,
      info: best,
    };
  }

  if (!models.length) {
    return { model: '', exists: false, fallbackUsed: false, warning: 'No models installed on Ollama. Pull a model (e.g. ollama pull gemma4:e4b) or pick one in the ComedyAgent app.', info: null };
  }
  const ranked = [...models].sort((a, b) => scoreModel(b, { preferTools }) - scoreModel(a, { preferTools }) || a.name.localeCompare(b.name));
  return { model: ranked[0].name, exists: true, fallbackUsed: false, warning: '', info: ranked[0] };
}

export function stripThinking(text) {
  return String(text || '').replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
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
  for (let start = cleaned.indexOf('{'); start !== -1; start = cleaned.indexOf('{', start + 1)) {
    let depth = 0;
    let inStr = false;
    let esc = false;
    for (let i = start; i < cleaned.length; i++) {
      const ch = cleaned[i];
      if (inStr) {
        if (esc) esc = false;
        else if (ch === '\\') esc = true;
        else if (ch === '"') inStr = false;
        continue;
      }
      if (ch === '"') inStr = true;
      else if (ch === '{') depth++;
      else if (ch === '}') {
        depth--;
        if (depth === 0) {
          const slice = cleaned.slice(start, i + 1);
          try { return JSON.parse(slice); } catch { break; }
        }
      }
    }
  }
  return null;
}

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
      const name = String(fn?.name || fn?.tool || '').trim();
      if (!name || (allow.size && !allow.has(name))) continue;
      let args = fn?.arguments ?? fn?.args ?? fn?.parameters ?? {};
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
  return found;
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

function normalizeToolCalls(rawCalls) {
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
  timeoutMs = 300000,
  signal,
  fetchImpl = fetch,
} = {}) {
  if (!model) throw new Error('Ollama chat requires a model name');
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
    return payload;
  };

  let includeThink = true;
  let includeTools = hasTools && supportsTools;
  let includeFormat = Boolean(schema);
  let toolsUnsupported = hasTools && !supportsTools;

  const t0 = Date.now();
  let res;
  for (let attempt = 0; attempt < 3; attempt++) {
    const payload = buildPayload({ includeThink, includeTools, includeFormat });
    try {
      res = await fetchOllamaChat(`${clean}/api/chat`, { body: payload, timeoutMs, signal, fetchImpl });
      break;
    } catch (err) {
      const msg = String(err?.message || '').toLowerCase();
      if (err?.status === 400 && includeTools && /does not support tools|tool/.test(msg)) {
        includeTools = false;
        toolsUnsupported = true;
        continue;
      }
      if (err?.status === 400 && includeThink && /think/.test(msg)) {
        includeThink = false;
        continue;
      }
      if (err?.status === 400 && includeFormat && /format|schema/.test(msg)) {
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
