// Cloud models for Comedy Agent: the providers Comedy Harness knows (public/providers.js) with an API key saved in the
// app's Settings (keys.mjs). Their models are listed beside Ollama's and Strata's as "cloud/<provider>/<model>" and only
// run when a person picks one: a fallback or an automatic pick never uses a paid model.
// Two kinds of API: OpenAI-style chat completions, and the Messages API (Anthropic, MiniMax). Every request goes to the
// address saved with the key and follows no redirect. Node built-ins only.
import { CLOUD_PREFIX, cloudParts, isCloudModel, loadConfig, modelForName, readFileConfig, saveConfig } from './config.mjs';
import { cleanBaseUrl, getConnection, keysPath, listConnections, readKey, removeKey, saveKey } from './keys.mjs';
import { fetchOpenAIStream, makeTimeoutSignal, normalizeToolCalls, rescueTextToolCalls } from './ollama.mjs';

// ------------------------------------------------------------------------------------------------ the provider list
// From the repository; the review workflow runs these scripts without it, where what was saved with the key is enough.
let catalog = null;
async function providerCatalog() {
  if (!catalog) {
    try { catalog = (await import(new URL('../../public/providers.js', import.meta.url))).PROVIDERS || []; } catch { catalog = []; }
  }
  return catalog;
}
// What the API keys card offers. (Meta's API is of a third kind, which Comedy Agent doesn't speak.)
export async function providerChoices() {
  return (await providerCatalog()).filter((p) => p.wire === 'openai' || p.wire === 'anthropic').map((p) => ({
    id: p.id, name: p.name, wire: p.wire, auth: p.auth || '', baseUrl: p.baseUrl, keyUrl: p.keyUrl || '',
    needsUrl: p.id === 'custom' || /\{[^}]*\}/.test(p.baseUrl), keyOptional: Boolean(p.keyOptional),
  }));
}

// ------------------------------------------------------------------------------------------------ requests
function authHeaders(conn, key) {
  const h = {};
  if (conn.wire === 'anthropic') {
    h['anthropic-version'] = '2023-06-01';
    if (key) { h['x-api-key'] = key; if (conn.id !== 'anthropic') h.authorization = `Bearer ${key}`; }
  } else if (key) {
    if (conn.auth === 'api-key') h['api-key'] = key; else h.authorization = `Bearer ${key}`;
  }
  return h;
}
// An error's text can end up in a comment on GitHub: no key, and no account or organization number.
export function cleanProviderText(text, key = '') {
  let t = String(text ?? '');
  if (key) t = t.split(key).join('[key]');
  return t
    .replace(/\bAIza[A-Za-z0-9_-]{20,}/g, '[key]')
    .replace(/\b(?:sk|pk|rk|gsk|xai|key|hf|nvapi|AIza)[-_][\w*.-]{6,}/g, '[key]')
    .replace(/\borg-[A-Za-z0-9]{6,}/g, '[organization]')
    .replace(/\s+/g, ' ').trim().slice(0, 300);
}
const detailOf = (err) => err?.json?.error?.message || err?.json?.message || (typeof err?.json?.error === 'string' ? err.json.error : '') || (err?.json?.error?.metadata?.raw ?? '') || (err?.status ? String(err.body || '').replace(/<[^>]*>/g, ' ') : err?.message) || '';
// What went wrong, in words that say what to do about it.
export function providerError(conn, err, key = '') {
  const name = conn.name; const s = Number(err?.status) || 0;
  const why = cleanProviderText(detailOf(err), key);
  const said = why ? ` It said: ${why}` : '';
  let text;
  if (s === 401 || s === 403) text = `${name} refused the API key (HTTP ${s}). Save it again in the Comedy Agent app (Settings → API Keys).${said}`;
  else if (s === 402 || outOfCredit(err)) text = `${name} says there is no credit left for this key (HTTP ${s}).${said}`;
  else if (s === 404) text = `${name} doesn’t have this model, or this key can’t use it (HTTP 404).${said}`;
  else if (s === 429) text = `${name} is limiting how many requests this key may send (HTTP 429).${said}`;
  else if (s) text = `${name} answered with an error (HTTP ${s}).${said}`;
  else {
    const code = err?.cause?.code || err?.code || '';
    if (redirected(err)) text = `${name}’s address sends requests somewhere else, and Comedy Agent doesn’t take a key along. Save the key again with the right address.`;
    else if (why.startsWith(name)) text = why;
    else text = /fetch failed|network|socket|terminated/i.test(String(err?.message)) || code ? `${name} can't be reached${code ? ` (${code})` : ''}.` : why ? `${name}: ${why}` : `${name} can't be reached.`;
  }
  return Object.assign(new Error(text), { status: s, provider: conn.id });
}
const outOfCredit = (err) => Number(err?.status) !== 401 && /insufficient[_ ](?:quota|balance|credit|funds)|exceeded your current quota|out of credits/i.test(`${err?.json?.error?.code || ''} ${err?.json?.error?.type || ''} ${detailOf(err)}`);
const redirected = (err) => /redirect/i.test(`${err?.message} ${err?.cause?.message || ''}`);
const worthRetrying = (err) => {
  const s = Number(err?.status) || 0;
  if (!s && redirected(err)) return false;
  if (s === 429) return !outOfCredit(err);
  if (s) return s === 408 || s === 409 || s >= 500;
  return Boolean(err?.streamError) || /fetch failed|network|socket|terminated|ECONN|ETIMEDOUT|EAI_AGAIN/i.test(`${err?.message} ${err?.cause?.code || ''}`);
};
const pause = (ms, signal) => new Promise((resolve, reject) => {
  const stop = () => { clearTimeout(timer); reject(signal.reason || new Error('Aborted')); };
  const timer = setTimeout(() => { signal?.removeEventListener('abort', stop); resolve(); }, ms);
  if (signal?.aborted) stop(); else signal?.addEventListener('abort', stop, { once: true });
});
const RETRY_WAITS = [2000, 8000, 20000, 45000];
// How long to wait before the next try: what the provider asked for (at most 90 seconds), else a little longer each time.
export function retryWait(err, attempt) {
  const raw = err?.retryAfter;
  const asked = Number(raw);
  if (Number.isFinite(asked) && asked > 0) return Math.min(90000, Math.ceil(asked * 1000));
  if (typeof raw === 'string' && raw.trim()) {
    const ms = Date.parse(raw) - Date.now();
    if (Number.isFinite(ms) && ms > 0) return Math.min(90000, Math.ceil(ms));
  }
  const idx = Math.max(0, Math.min(RETRY_WAITS.length - 1, Number.isFinite(Number(attempt)) ? Math.floor(Number(attempt)) : 0));
  return RETRY_WAITS[idx];
}

// ------------------------------------------------------------------------------------------------ the models of a provider
const NOT_CHAT = /(embed|whisper|tts|transcri|dall-e|gpt-image|imagen|veo-|moderation|rerank|davinci|babbage|-audio|realtime|speech|guard|lyria|\baqa\b|-ocr|image-generation|flux|stable-diffusion|sdxl)/i;
const firstNumber = (...xs) => xs.map(Number).find((n) => Number.isFinite(n) && n > 0) || 0;
function modelRow(conn, m) {
  return {
    name: `${CLOUD_PREFIX}${conn.id}/${m.id}`, server: 'cloud', provider: conn.name, providerId: conn.id, remoteName: m.id, label: m.name && m.name !== m.id ? String(m.name).slice(0, 120) : '',
    size: 0, modifiedAt: '', digest: '', family: '', families: [], parameterSize: '', quantization: '',
    contextLength: Number(m.ctx) || 0, maxOut: Number(m.maxOut) || 0, echo: Boolean(m.echo),
    capabilities: ['completion', ...(m.tools === false ? [] : ['tools']), ...(m.think ? ['thinking'] : []), ...(m.vision ? ['vision'] : [])].sort(),
    loaded: false, sizeVram: 0, expiresAt: '',
  };
}
async function getJson(url, { headers, timeoutMs, fetchImpl }) {
  const { signal, cleanup } = makeTimeoutSignal(timeoutMs, undefined, 'The model list');
  try {
    const res = await fetchImpl(url, { headers, signal, redirect: 'error' });
    const text = await res.text();
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch { /* not JSON */ }
    if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { status: res.status, body: text.slice(0, 2000), json });
    return json;
  } finally { cleanup(); }
}
// A provider's models: its own list, filled in with what Comedy Harness knows about each; the built-in list for a
// provider that can't list its models. Throws when the provider answers with an error.
export async function fetchProviderModels(conn, key, { fetchImpl = fetch, timeoutMs = 12000 } = {}) {
  const known = (await providerCatalog()).find((p) => p.id === conn.id);
  const builtIn = (known?.models || []).map((m) => ({ ...m, echo: m.echo || (known.echo && m.think) }));
  if (known?.discover === false) return builtIn.map((m) => modelRow(conn, m));
  const url = conn.wire === 'anthropic' ? `${conn.baseUrl.replace(/\/v1$/, '')}/v1/models?limit=1000` : `${conn.baseUrl}/models`;
  const body = await getJson(url, { headers: authHeaders(conn, key), timeoutMs, fetchImpl });
  const rows = Array.isArray(body) ? body : Array.isArray(body?.data) ? body.data : Array.isArray(body?.models) ? body.models : [];
  const out = new Map();
  for (const x of rows) {
    const id = String((typeof x === 'string' ? x : x?.id || x?.name) || '').replace(/^models\//, '');
    if (!id || id.length > 160 || /[\s`]/.test(id) || NOT_CHAT.test(id) || out.has(id)) continue;
    const k = builtIn.find((m) => m.id === id) || {};
    const mods = x?.architecture?.input_modalities || x?.input_modalities;
    const params = x?.supported_parameters;
    out.set(id, {
      id, name: x?.display_name || x?.displayName || (typeof x?.name === 'string' && !x.name.startsWith('models/') ? x.name : '') || k.name,
      ctx: firstNumber(x?.context_length, x?.context_window, x?.contextWindow, x?.max_input_tokens, x?.inputTokenLimit, x?.limit?.context, x?.top_provider?.context_length, k.ctx),
      maxOut: firstNumber(x?.top_provider?.max_completion_tokens, x?.max_tokens, x?.outputTokenLimit, k.maxOut),
      vision: Array.isArray(mods) ? mods.includes('image') : k.vision,
      tools: Array.isArray(params) ? params.includes('tools') : undefined,
      think: Array.isArray(params) ? params.includes('reasoning') : k.think,
      echo: k.echo || Boolean(known?.echo),
    });
    if (out.size >= 1000) break;
  }
  return (out.size ? [...out.values()] : builtIn).map((m) => modelRow(conn, m));
}

// Every saved provider's models, kept for ten minutes (one minute after an error, when the built-in list is shown).
const lists = new Map();
export async function listCloudModels({ env = process.env, configPath = '', fetchImpl = fetch, timeoutMs = 5000, refresh = false } = {}) {
  const file = keysPath({ env, configPath });
  return Promise.all(listConnections(file).map(async (conn) => {
    const at = `${file}|${conn.id}|${conn.savedAt}`;
    const had = lists.get(at);
    if (!refresh && had && Date.now() - had.at < (had.error ? 60000 : 600000)) return { ...conn, models: had.models, error: had.error };
    let models; let error = '';
    try { models = await fetchProviderModels(conn, await readKey(file, conn.id), { fetchImpl, timeoutMs }); } catch (err) {
      error = err?.status || !/decrypt|encrypt|saved by/i.test(String(err?.message)) ? providerError(conn, err).message : `The saved key can’t be opened (${err.message}). Save it again.`;
      const known = (await providerCatalog()).find((p) => p.id === conn.id);
      models = (known?.models || []).map((m) => modelRow(conn, { ...m, echo: m.echo || known.echo }));
    }
    lists.set(at, { at: Date.now(), models, error });
    return { ...conn, models, error };
  }));
}

// Asks the provider about a key before it is saved. ok: false only when it says the key is wrong; otherwise note says
// what couldn't be checked. OpenRouter lists its models to anyone, so its key has a check of its own.
export async function checkConnection(conn, key, { fetchImpl = fetch, timeoutMs = 12000 } = {}) {
  const discover = (await providerCatalog()).find((p) => p.id === conn.id)?.discover !== false;
  try {
    if (conn.id === 'openrouter') await getJson(`${conn.baseUrl}/key`, { headers: authHeaders(conn, key), timeoutMs, fetchImpl });
    const models = await fetchProviderModels(conn, key, { fetchImpl, timeoutMs });
    return { ok: true, count: models.length, note: discover ? '' : `${conn.name} has no model list to check the key with: the first review will tell.` };
  } catch (err) {
    const status = Number(err?.status) || 0;
    if (status === 401 || status === 403 || (status === 400 && /api[ _-]?key/i.test(detailOf(err)))) return { ok: false, count: 0, error: `${conn.name} says this key isn’t valid (HTTP ${status}).${detailOf(err) ? ` It said: ${cleanProviderText(detailOf(err), key)}` : ''}` };
    return { ok: true, count: 0, note: `The key is saved, but it couldn’t be checked: ${providerError(conn, err, key).message}` };
  }
}

// ------------------------------------------------------------------------------------------------ saving and choosing (app and CLI)
// Checks a key with its provider and saves it. A key the provider calls wrong isn't saved.
export async function addProviderKey({ provider, key = '', baseUrl = '' } = {}, { env = process.env, configPath = '', fetchImpl = fetch, platform = process.platform } = {}) {
  const p = (await providerChoices()).find((x) => x.id === provider);
  if (!p) return { ok: false, error: `“${String(provider || '').slice(0, 60)}” isn’t a provider Comedy Agent knows.` };
  const k = String(key || '').trim();
  if (!k && !p.keyOptional) return { ok: false, error: `Paste the API key for ${p.name} first.` };
  try {
    const conn = { id: p.id, name: p.name, wire: p.wire, auth: p.auth, baseUrl: cleanBaseUrl(p.needsUrl ? baseUrl : p.baseUrl) };
    const check = await checkConnection(conn, k, { fetchImpl });
    if (!check.ok) return { ok: false, error: check.error };
    const saved = await saveKey(keysPath({ env, configPath }), { ...conn, key: k }, { platform });
    return { ok: true, saved, count: check.count, note: check.note };
  } catch (e) { return { ok: false, error: cleanProviderText(e?.message || e, k) }; }
}
// Forgets a key. Roles set to one of its models go back to automatic (cleared says which).
export function removeProviderKey(provider, { env = process.env, configPath = '' } = {}) {
  const removed = removeKey(keysPath({ env, configPath }), provider);
  const { models } = readFileConfig({ configPath, env });
  const cleared = Object.keys(models).filter((r) => cloudParts(models[r])?.provider === provider);
  if (cleared.length) saveConfig({ models: Object.fromEntries(cleared.map((r) => [r, ''])) }, { configPath, env });
  return { removed, cleared };
}
// What config.json keeps about a chosen cloud model.
export const cloudModelInfo = (row) => ({ provider: row.provider, contextLength: row.contextLength, maxOut: row.maxOut, capabilities: row.capabilities, echo: row.echo });
// A cloud model that isn't in its provider's list (an Azure deployment, a new model), or null without a saved key.
export function cloudModelByName(model, { env = process.env, configPath = '', info = null } = {}) {
  const parts = cloudParts(model);
  const conn = parts && getConnection(keysPath({ env, configPath }), parts.provider);
  if (!conn) return null;
  const row = modelRow(conn, { id: parts.model, ctx: info?.contextLength, maxOut: info?.maxOut, echo: info?.echo });
  return info?.capabilities?.length ? { ...row, capabilities: info.capabilities } : row;
}
// Every cloud model there is a key for, with the ones the roles use even when their provider doesn't list them.
export async function allCloudModels(opts = {}) {
  const providers = await listCloudModels(opts);
  const models = providers.flatMap((p) => p.models);
  const conf = loadConfig({ configPath: opts.configPath, env: opts.env });
  for (const m of new Set(Object.values(conf.models))) {
    if (!isCloudModel(m) || models.some((x) => x.name === m)) continue;
    const row = cloudModelByName(m, { ...opts, info: conf.cloudModels[m] });
    if (row) models.push(row);
  }
  return { models, providers: providers.map(({ models: list, ...p }) => ({ ...p, count: list.length })) };
}

// ------------------------------------------------------------------------------------------------ the model of a role
// The cloud model a role is set to, ready to ask, or why it can't be (error). null: the role doesn't use one.
export async function cloudModelForRole(conf, role, { env = process.env } = {}) {
  const model = modelForName(conf, String(conf?.models?.[role] || conf?.models?.default || '').trim());
  if (!isCloudModel(model)) return null;
  const parts = cloudParts(model);
  if (!parts) return { model, error: `"${model}" isn't a model: it has to look like cloud/openrouter/some-model.` };
  const file = keysPath({ env });
  const conn = getConnection(file, parts.provider);
  if (!conn) return { model, error: `There is no API key for ${parts.provider} on this PC, so ${model} can’t run. Save one in the Comedy Agent app (Settings → API Keys).` };
  try { await readKey(file, conn.id); } catch (e) { return { model, error: `The API key for ${conn.name} can’t be opened (${e.message}), so ${model} can’t run. Save it again in the Comedy Agent app (Settings → API Keys).` }; }
  const info = conf.cloudModels?.[model] || {};
  return {
    model,
    modelInfo: {
      contextLength: info.contextLength || 0, capabilities: info.capabilities?.length ? info.capabilities : ['completion', 'tools'], parameterSize: '',
      cloud: { id: conn.id, name: conn.name, wire: conn.wire, baseUrl: conn.baseUrl, auth: conn.auth, model: parts.model, maxOut: info.maxOut || 0, echo: Boolean(info.echo), keysFile: file },
    },
  };
}

// ------------------------------------------------------------------------------------------------ messages
// A tool call's id: the provider's own, else nine letters and digits (Mistral takes nothing else).
const idMaker = () => { let n = 0; return () => `c${String(++n).padStart(8, '0')}`; };
const argsOf = (c) => { const a = c?.function?.arguments ?? c?.arguments ?? {}; if (typeof a !== 'string') return a; try { return JSON.parse(a); } catch { return {}; } };
// keep: what chatCloud gave back with an answer that has to go back to the same provider with it (ids, reasoning,
// Gemini's thought signatures, Claude's thinking blocks).
export function openAiHistory(messages = [], { echo = false } = {}) {
  const nextId = idMaker(); const waiting = [];
  return messages.map((m) => {
    if (m?.role === 'tool') return { role: 'tool', tool_call_id: waiting.shift() || nextId(), content: String(m.content ?? '') };
    if (m?.role !== 'assistant') return { role: m?.role || 'user', content: String(m?.content ?? '') };
    const reasoning = echo ? { reasoning_content: String(m.keep?.reasoning || '') } : {};
    if (!m.tool_calls?.length) return { role: 'assistant', content: String(m.content || ''), ...reasoning };
    waiting.length = 0;
    const calls = m.tool_calls.map((c, i) => {
      const own = m.keep?.calls?.[i] || {}; const id = own.id || nextId();
      waiting.push(id);
      return { id, type: 'function', function: { name: String(c?.function?.name || c?.name || ''), arguments: JSON.stringify(argsOf(c)) }, ...(own.extra ? { extra_content: own.extra } : {}) };
    });
    return { role: 'assistant', content: String(m.content || ''), tool_calls: calls, ...reasoning };
  });
}
export function claudeHistory(messages = []) {
  const nextId = idMaker(); let waiting = []; const out = []; const system = [];
  // Thinking is only valid with everything before it unchanged: once an old tool result was shortened, none is sent.
  const changed = messages.some((m) => m?.shortened);
  const push = (role, blocks) => { const last = out.at(-1); if (last?.role === role) last.content.push(...blocks); else out.push({ role, content: blocks }); };
  for (const m of messages) {
    const text = String(m?.content ?? '');
    if (m?.role === 'system') { if (text.trim()) system.push(text); continue; }
    if (m?.role === 'tool') { push('user', [{ type: 'tool_result', tool_use_id: waiting.shift() || nextId(), content: text || '(no output)' }]); continue; }
    if (m?.role !== 'assistant') { push('user', [{ type: 'text', text: text.trim() ? text : '(empty)' }]); continue; }
    const calls = m.tool_calls || [];
    const own = Array.isArray(m.keep?.blocks) && m.keep.blocks.filter((b) => b.type === 'tool_use').length === calls.length ? m.keep.blocks : null;
    let blocks;
    if (own) blocks = own.filter((b) => (b.type === 'text' ? b.text.trim() : changed ? b.type === 'tool_use' : true));
    else blocks = [...(text.trim() ? [{ type: 'text', text }] : []), ...calls.map((c) => ({ type: 'tool_use', id: nextId(), name: String(c?.function?.name || c?.name || ''), input: argsOf(c) }))];
    if (!blocks.length) blocks = [{ type: 'text', text: '(no answer)' }];
    waiting = blocks.filter((b) => b.type === 'tool_use').map((b) => b.id);
    push('assistant', blocks);
  }
  return { system: system.join('\n\n'), messages: out };
}

// ------------------------------------------------------------------------------------------------ the Messages API
async function fetchClaudeStream(url, { body, headers, label, timeoutMs, signal, fetchImpl }) {
  const { signal: combined, bump, cleanup } = makeTimeoutSignal(timeoutMs, signal, label);
  try {
    const res = await fetchImpl(url, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'text/event-stream', ...headers }, body: JSON.stringify(body), signal: combined, redirect: 'error' });
    if (!res.ok) {
      const text = await res.text();
      let json = null;
      try { json = text ? JSON.parse(text) : null; } catch { /* not JSON */ }
      throw Object.assign(new Error(`HTTP ${res.status}`), { status: res.status, body: text.slice(0, 2000), json, retryAfter: res.headers?.get?.('retry-after') });
    }
    const out = { blocks: [], usage: {}, stop: '', stopDetails: null };
    const partial = new Map();
    const take = (e) => {
      if (e?.type === 'error') throw Object.assign(new Error(`${e.error?.message || 'the answer broke off'}`), { streamError: true });
      if (e?.type === 'message_start') Object.assign(out.usage, e.message?.usage);
      else if (e?.type === 'content_block_start') { out.blocks[e.index] = { ...e.content_block }; partial.set(e.index, ''); }
      else if (e?.type === 'content_block_delta') {
        const b = out.blocks[e.index]; const d = e.delta || {};
        if (!b) return;
        if (d.type === 'text_delta' && typeof d.text === 'string') b.text = (b.text || '') + d.text;
        else if (d.type === 'thinking_delta' && typeof d.thinking === 'string') b.thinking = (b.thinking || '') + d.thinking;
        else if (d.type === 'signature_delta' && typeof d.signature === 'string') b.signature = (b.signature || '') + d.signature;
        else if (d.type === 'input_json_delta' && typeof d.partial_json === 'string') partial.set(e.index, (partial.get(e.index) || '') + d.partial_json);
      } else if (e?.type === 'message_delta') {
        Object.assign(out.usage, e.usage);
        if (e.delta?.stop_reason) out.stop = e.delta.stop_reason;
        if (e.delta?.stop_details) out.stopDetails = e.delta.stop_details;
      } else if (e?.type === 'message') { out.blocks = e.content || []; out.usage = e.usage || {}; out.stop = e.stop_reason || ''; out.stopDetails = e.stop_details || null; } // a plain JSON answer
    };
    const line = (l) => { if (!l.startsWith('data:')) return; let e; try { e = JSON.parse(l.slice(5)); } catch { return; } take(e); };
    if (!/event-stream/i.test(res.headers?.get?.('content-type') || '') || !res.body?.getReader) {
      const text = await res.text();
      let whole = null;
      try { whole = JSON.parse(text); } catch { /* lines of events */ }
      if (whole) take(whole); else text.split(/\r?\n/).forEach(line);
    } else {
      const reader = res.body.getReader(); const dec = new TextDecoder(); let buf = '';
      try {
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          bump();
          buf += dec.decode(value, { stream: true });
          let nl;
          while ((nl = buf.indexOf('\n')) !== -1) { line(buf.slice(0, nl).trim()); buf = buf.slice(nl + 1); }
        }
        line((buf + dec.decode()).trim());
      } finally {
        try { reader.releaseLock(); } catch { /* ignore */ }
      }
    }
    out.blocks = out.blocks.map((b, i) => {
      if (b?.type !== 'tool_use' || !partial.get(i)) return b;
      let input = {};
      try { input = JSON.parse(partial.get(i)); } catch { /* cut off: the tool says what is missing */ }
      return { ...b, input };
    }).filter(Boolean);
    return out;
  } finally { cleanup(); }
}

// ------------------------------------------------------------------------------------------------ one question
// What a model said it doesn't take (temperature, tools, ...), so it is asked without the next time.
const refused = new Map();
// Which part of a request a "400 Bad Request" is about, when it is one that can be left out.
export function partToDrop(err, body) {
  const s = Number(err?.status) || 0;
  if (s !== 400 && s !== 404 && s !== 422) return '';
  const why = `${detailOf(err)} ${err?.json?.error?.param || ''} ${err?.body || ''}`.toLowerCase();
  if (body.tools && /tool|function/.test(why) && /support|not (?:allowed|available|enabled)|no endpoints/.test(why)) return 'tools';
  if (s === 404) return '';
  if (body.temperature !== undefined && /temperature|sampling/.test(why)) return 'temperature';
  if (body.stream_options && /stream_options|include_usage/.test(why)) return 'stream_options';
  if (body.cache_control && /cache_control/.test(why)) return 'cache_control';
  if (body.max_tokens > 4096 && /max_tokens/.test(why)) return 'max_tokens';
  if (body.response_format) return 'response_format'; // (as with Strata: any other 400 gets one try without it)
  return '';
}

export async function chatCloud({ model, messages = [], schema = null, tools = null, modelInfo = null, temperature = 0.1, timeoutMs = 300000, signal, fetchImpl = fetch, wait = pause } = {}) {
  const conn = modelInfo?.cloud;
  if (!conn) throw new Error(`${model} needs an API key saved in the Comedy Agent app.`);
  const key = await readKey(conn.keysFile, conn.id);
  const claude = conn.wire === 'anthropic';
  const headers = authHeaders(conn, key);
  const left = refused.get(model) || new Set();
  const wantsTools = Array.isArray(tools) && tools.length > 0;
  const useTools = wantsTools && !left.has('tools');
  let body;
  if (claude) {
    // No temperature (Claude's newer models refuse it) and no thinking setting: each model's own default.
    const { system, messages: history } = claudeHistory(messages);
    body = {
      model: conn.model, max_tokens: Math.min(conn.maxOut || 32000, 32000), ...(system ? { system } : {}), messages: history, stream: true,
      ...(useTools ? { tools: tools.map((t) => ({ name: t.function.name, description: t.function.description || '', input_schema: t.function.parameters || { type: 'object', properties: {} } })) } : {}),
      // The tool loop sends the same beginning again with every call: cached, it costs a fraction.
      ...(useTools && conn.id === 'anthropic' ? { cache_control: { type: 'ephemeral' } } : {}),
    };
  } else {
    body = {
      model: conn.model, messages: openAiHistory(messages, { echo: conn.echo }), stream: true, stream_options: { include_usage: true }, temperature,
      ...(useTools ? { tools } : {}), ...(schema && !useTools ? { response_format: { type: 'json_object' } } : {}),
    };
  }
  for (const part of left) { if (part === 'max_tokens') body.max_tokens = 4096; else delete body[part]; }
  const url = claude ? `${conn.baseUrl.replace(/\/v1$/, '')}/v1/messages` : `${conn.baseUrl}/chat/completions`;
  const t0 = Date.now();
  let res; let tries = 0;
  for (;;) {
    try {
      res = claude
        ? await fetchClaudeStream(url, { body, headers, label: conn.name, timeoutMs, signal, fetchImpl })
        : await fetchOpenAIStream(url, { body, headers, label: conn.name, redirect: 'error', timeoutMs, signal, fetchImpl });
      break;
    } catch (err) {
      if (signal?.aborted) throw signal.reason || err;
      const part = partToDrop(err, body);
      if (part) {
        left.add(part); refused.set(model, left);
        if (part === 'max_tokens') body.max_tokens = 4096; else delete body[part];
        continue;
      }
      if (!worthRetrying(err) || tries >= RETRY_WAITS.length) throw providerError(conn, err, key);
      await wait(retryWait(err, tries++), signal);
    }
  }
  if (claude && res.stop === 'refusal') throw new Error(`${conn.name} declined to answer this request${res.stopDetails?.category ? ` (${cleanProviderText(res.stopDetails.category)})` : ''}. Pick another model for this one.`);
  const content = claude ? res.blocks.filter((b) => b.type === 'text').map((b) => b.text || '').join('') : res.content;
  const raw = claude ? res.blocks.filter((b) => b.type === 'tool_use').map((b) => ({ id: b.id, function: { name: b.name, arguments: b.input || {} } })) : res.toolCalls.filter((c) => String(c?.function?.name || '').trim());
  let toolCalls = normalizeToolCalls(raw);
  let keep = claude ? { blocks: res.blocks } : { reasoning: res.thinking, calls: raw.map((c) => ({ id: c.id, extra: c.extra_content })) };
  if (!toolCalls.length && wantsTools && content) {
    toolCalls = rescueTextToolCalls(content, tools.map((t) => t?.function?.name).filter(Boolean)).map((tc, i) => ({ id: `rescued_${i + 1}`, name: tc.name, arguments: tc.arguments }));
    if (toolCalls.length) keep = undefined;
  }
  const u = res.usage || {};
  return {
    content, toolCalls, keep,
    thinking: claude ? res.blocks.filter((b) => b.type === 'thinking').map((b) => b.thinking || '').join('\n') : res.thinking,
    promptTokens: claude ? (Number(u.input_tokens) || 0) + (Number(u.cache_read_input_tokens) || 0) + (Number(u.cache_creation_input_tokens) || 0) : Number(u.prompt_tokens) || 0,
    completionTokens: Number(claude ? u.output_tokens : u.completion_tokens) || 0,
    durationMs: Date.now() - t0, model, toolsUnsupported: wantsTools && !body.tools, raw: res,
  };
}
