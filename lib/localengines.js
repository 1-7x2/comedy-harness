// Detection, model discovery, capability inspection, and load/unload for local OpenAI-compatible model servers
// beyond Ollama: llama.cpp (llama-server & llama serve router on :9931 / :8080), LM Studio (:1234), vLLM (:8000),
// Strata (its models are owned_by "strata"; :8080 unless its profile says otherwise), plus user-defined loopback URLs in
// settings.localEngines ([{ name, url, start?, autoStart? }]; lib/serverstart.js starts the saved ones with the app).
// Probing strictly enforces loopback-only addresses (127.0.0.1 / localhost / ::1) with short timeouts.

const NON_CHAT_MODEL = /(embed|whisper|tts|transcri|rerank|moderation|flux|stable-diffusion|sdxl|dall-e|bge-|e5-|nomic-embed|mxbai-embed)/i;
const GUESS_THINK = /reason|think|(^|[-/:_])r1\b|qwq|deepseek-r1|qwen3|gpt-oss|o[134](-|$)|gemma-?4/i;
const GUESS_VISION = /vision|-vl\b|vl-|llava|pixtral|qwen2(\.5)?-vl|qwen3-vl|gemma-?[34]|minicpm-v|internvl|molmo|bakllava|moondream/i;

export const BUILTIN_LOCAL_ENGINES = [
  { id: 'llamacpp-router', kind: 'llamacpp', name: 'llama.cpp Router', url: 'http://127.0.0.1:9931' },
  { id: 'llamacpp', kind: 'llamacpp', name: 'llama.cpp', url: 'http://127.0.0.1:8080' },
  { id: 'lmstudio', kind: 'lmstudio', name: 'LM Studio', url: 'http://127.0.0.1:1234' },
  { id: 'vllm', kind: 'vllm', name: 'vLLM', url: 'http://127.0.0.1:8000' },
];

export const BUILTIN_LOCAL_IDS = new Set(BUILTIN_LOCAL_ENGINES.map((e) => e.id));

export function isLocalEngineId(id) {
  const s = String(id || '');
  return BUILTIN_LOCAL_IDS.has(s) || s.startsWith('local-');
}

export function isLocalProvider(id) {
  return id === 'ollama' || isLocalEngineId(id);
}

// Only probe loopback addresses so Comedy Harness never scans a LAN or reaches off-machine hosts automatically.
export function isLoopbackUrl(rawUrl) {
  try {
    const u = new URL(String(rawUrl || '').trim());
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
    const h = u.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    return h === '127.0.0.1' || h === 'localhost' || h === '::1';
  } catch {
    return false;
  }
}

export function normalizeEngineUrl(rawUrl) {
  const s = String(rawUrl || '').trim().replace(/\/+$/, '');
  const u = new URL(s);
  const pathClean = u.pathname.replace(/\/+$/, '');
  const rootPath = pathClean.replace(/\/v1$/i, '');
  const rootUrl = `${u.origin}${rootPath}`;
  const apiBase = pathClean && !/^\/v1$/i.test(pathClean) ? `${u.origin}${pathClean}` : `${rootUrl}/v1`;
  return { rootUrl, apiBase, origin: u.origin };
}

function slugifyId(name, fallbackIdx) {
  const slug = String(name || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  return `local-${slug || `engine-${fallbackIdx + 1}`}`;
}

function firstPositive(...vals) {
  for (const v of vals) {
    const n = Number(v);
    if (Number.isFinite(n) && n > 0) return Math.round(n);
  }
  return undefined;
}

function sameOriginPort(a, b) {
  try {
    const ua = new URL(String(a || '').trim());
    const ub = new URL(String(b || '').trim());
    const normHost = (h) => {
      const x = h.toLowerCase().replace(/^\[|\]$/g, '');
      return x === 'localhost' || x === '::1' ? '127.0.0.1' : x;
    };
    const portOf = (u) => u.port || (u.protocol === 'https:' ? '443' : '80');
    return ua.protocol === ub.protocol && normHost(ua.hostname) === normHost(ub.hostname) && portOf(ua) === portOf(ub);
  } catch {
    return false;
  }
}

// Build the deduplicated list of loopback probe targets from built-ins + user-defined settings.localEngines.
export function configuredLocalTargets({ localEngines = [], ollamaUrl = 'http://127.0.0.1:11434', builtIns = BUILTIN_LOCAL_ENGINES } = {}) {
  const targets = [];
  const usedIds = new Set();

  // User-defined engines take precedence over built-ins sharing the same origin+port.
  const userList = Array.isArray(localEngines) ? localEngines : [];
  userList.forEach((entry, idx) => {
    if (!entry || typeof entry !== 'object') return;
    const rawUrl = String(entry.url || '').trim();
    if (!rawUrl || !isLoopbackUrl(rawUrl)) return;
    if (ollamaUrl && sameOriginPort(rawUrl, ollamaUrl)) return;
    let id = typeof entry.id === 'string' && /^[a-z0-9][a-z0-9_-]{0,40}$/i.test(entry.id) ? entry.id.toLowerCase() : slugifyId(entry.name, idx);
    while (usedIds.has(id)) id = `${id}-${idx + 1}`;
    usedIds.add(id);
    targets.push({
      id,
      kind: entry.kind || 'auto',
      name: String(entry.name || id).trim() || id,
      url: rawUrl,
      custom: true,
      ...(entry.start && typeof entry.start === 'object' ? { start: entry.start, autoStart: entry.autoStart !== false, ...(entry.withApp === true ? { withApp: true } : {}) } : {}),
    });
  });

  for (const b of builtIns || []) {
    if (!b?.url || !isLoopbackUrl(b.url)) continue;
    if (ollamaUrl && sameOriginPort(b.url, ollamaUrl)) continue;
    if (targets.some((t) => sameOriginPort(t.url, b.url))) continue;
    if (usedIds.has(b.id)) continue;
    usedIds.add(b.id);
    targets.push({ ...b, custom: false });
  }
  return targets;
}

async function fetchJson(url, { fetchImpl = fetch, timeoutMs = 600, method = 'GET', body } = {}) {
  const opts = {
    method,
    headers: { accept: 'application/json', ...(body !== undefined ? { 'content-type': 'application/json' } : {}) },
    signal: AbortSignal.timeout(timeoutMs),
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  };
  const r = await fetchImpl(url, opts);
  const text = await r.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* not JSON */ }
  return { ok: r.ok, status: r.status, headers: r.headers, json, text };
}

function capsFromTemplate(tpl) {
  if (typeof tpl !== 'string' || !tpl) return {};
  return {
    tools: /\btools\b|tool_call|function_call/i.test(tpl) ? true : undefined,
    think: /<think>|reasoning_content|enable_thinking/i.test(tpl) ? true : undefined,
  };
}

function parseLlamaProps(props) {
  if (!props || typeof props !== 'object') return null;
  const ctx = firstPositive(
    props.default_generation_settings?.n_ctx,
    props.n_ctx,
    props.ctx_size,
    props.meta?.n_ctx_train,
  );
  const vision = typeof props.modalities?.vision === 'boolean'
    ? props.modalities.vision
    : typeof props.capabilities?.vision === 'boolean' ? props.capabilities.vision : undefined;
  const tplCaps = capsFromTemplate(props.chat_template);
  const ctc = props.chat_template_caps || {};
  const tools = typeof ctc.supports_tools === 'boolean' ? ctc.supports_tools
    : typeof ctc.supports_tool_calls === 'boolean' ? ctc.supports_tool_calls
      : typeof props.capabilities?.tools === 'boolean' ? props.capabilities.tools
        : tplCaps.tools;
  const think = typeof ctc.supports_reasoning === 'boolean' ? ctc.supports_reasoning
    : typeof ctc.supports_thinking === 'boolean' ? ctc.supports_thinking
      : typeof props.capabilities?.reasoning === 'boolean' ? props.capabilities.reasoning
        : tplCaps.think;
  return {
    ctx,
    vision,
    tools,
    think,
    modelAlias: props.model_alias || props.model_path || '',
    totalSlots: firstPositive(props.total_slots),
  };
}

function formatCtxShort(ctx) {
  if (!ctx) return '';
  return ctx >= 1000 ? `${Math.round(ctx / 1024)}k ctx` : `${ctx} ctx`;
}

function parseLmStudioModels(data) {
  const rows = Array.isArray(data?.data) ? data.data : Array.isArray(data) ? data : null;
  if (!rows) return null;
  const models = [];
  for (const x of rows) {
    const id = String(x?.id || '').trim();
    if (!id || x?.type === 'embeddings' || NON_CHAT_MODEL.test(id)) continue;
    const caps = Array.isArray(x.capabilities) ? x.capabilities.map((c) => String(c).toLowerCase()) : [];
    const ctx = firstPositive(x.loaded_context_length, x.max_context_length, x.context_length);
    const maxCtx = firstPositive(x.max_context_length, x.context_length);
    const loaded = x.state === 'loaded';
    const vision = x.type === 'vlm' || caps.includes('vision') || caps.includes('image') || (caps.length === 0 && GUESS_VISION.test(id));
    const tools = caps.includes('tool_use') || caps.includes('tools') || caps.includes('function_calling')
      ? true
      : (caps.length > 0 ? false : undefined);
    const think = caps.includes('reasoning') || caps.includes('thinking') || GUESS_THINK.test(id);
    const info = [x.quantization, formatCtxShort(ctx), loaded ? 'loaded' : (x.state ? 'not loaded' : '')].filter(Boolean).join(' · ');
    models.push({
      id,
      name: x.display_name || id,
      ctx,
      maxCtx,
      loaded,
      vision: !!vision,
      tools,
      think: !!think,
      quant: x.quantization || '',
      arch: x.arch || '',
      info,
    });
  }
  return models;
}

function parseOpenAiModels(data) {
  const rows = Array.isArray(data?.data) ? data.data : Array.isArray(data?.models) ? data.models : Array.isArray(data) ? data : null;
  if (!rows) return null;
  let routerDetected = false;
  let vllmDetected = false;
  let strataDetected = false;
  const owners = new Set(); // what the models say they are owned by (lib/serverapps.js names the app from it)
  const models = [];
  for (const x of rows) {
    const id = typeof x === 'string' ? x : String(x?.id || x?.name || '').trim();
    if (!id || NON_CHAT_MODEL.test(id)) continue;
    if (x && typeof x === 'object') {
      if (x.status && typeof x.status === 'object' && typeof x.status.value === 'string') routerDetected = true;
      if (typeof x.owned_by === 'string' && x.owned_by) owners.add(x.owned_by);
      if (x.owned_by === 'strata') strataDetected = true;
      else if (x.owned_by === 'vllm' || x.max_model_len != null) vllmDetected = true;
    }
    const ctx = firstPositive(
      x?.default_generation_settings?.n_ctx,
      x?.n_ctx,
      x?.max_model_len,
      x?.context_length,
      x?.context_window,
      x?.meta?.n_ctx_train,
      x?.limit?.context,
    );
    const statusVal = typeof x?.status === 'string' ? x.status : x?.status?.value;
    const loaded = statusVal ? statusVal === 'loaded' : true;
    const mods = x?.modalities || x?.architecture?.input_modalities || x?.input_modalities;
    const params = Array.isArray(x?.supported_parameters) ? x.supported_parameters : null;
    const capsArr = Array.isArray(x?.capabilities) ? x.capabilities.map((c) => String(c).toLowerCase()) : null;
    const vision = typeof mods?.vision === 'boolean' ? mods.vision
      : Array.isArray(mods) ? mods.includes('image')
        : capsArr ? (capsArr.includes('vision') || capsArr.includes('image'))
          : (typeof x?.capabilities?.vision === 'boolean' ? x.capabilities.vision : GUESS_VISION.test(id));
    const tools = params ? params.includes('tools')
      : capsArr ? (capsArr.includes('tools') || capsArr.includes('tool_use'))
        : typeof x?.capabilities?.tools === 'boolean' ? x.capabilities.tools : undefined;
    const think = params ? params.includes('reasoning')
      : capsArr ? (capsArr.includes('reasoning') || capsArr.includes('thinking'))
        : typeof x?.capabilities?.reasoning === 'boolean' ? x.capabilities.reasoning : GUESS_THINK.test(id);
    const info = [formatCtxShort(ctx), statusVal && statusVal !== 'loaded' ? statusVal : (routerDetected ? 'loaded' : '')].filter(Boolean).join(' · ');
    models.push({
      id,
      name: x?.display_name || x?.name || id,
      ctx,
      loaded,
      status: statusVal || 'loaded',
      vision: !!vision,
      tools,
      think: !!think,
      info,
    });
  }
  return { models, routerDetected: routerDetected && !strataDetected, vllmDetected: vllmDetected && !strataDetected, strataDetected, owners: [...owners] };
}

const errCode = (e) => String(e?.cause?.code || e?.cause?.errors?.find?.((x) => x?.code)?.code || e?.message || 'unreachable');
const isConnRefused = (e) => e?.cause?.code === 'ECONNREFUSED'
  || (Array.isArray(e?.cause?.errors) && e.cause.errors.length > 0 && e.cause.errors.every((x) => x?.code === 'ECONNREFUSED'))
  || /ECONNREFUSED|Unable to connect/i.test(String(e?.message || ''));

// Probe a single local engine (strictly loopback-only). Returns { ok, engine?, loading?, error? }.
export async function probeEngine(target, { timeoutMs = 600, fetchImpl = fetch } = {}) {
  if (!target?.url || !isLoopbackUrl(target.url)) {
    return { ok: false, error: 'Only 127.0.0.1 / localhost URLs may be probed as local engines.' };
  }
  const { rootUrl, apiBase } = normalizeEngineUrl(target.url);
  let kind = target.kind || 'auto';
  let routerMode = false;
  let supportsLoadUnload = false;
  let models = null;
  let lastError = '';
  let saw503 = false;

  // 1. Try LM Studio's rich /api/v0/models endpoint when kind is lmstudio or auto.
  if (kind === 'lmstudio' || kind === 'auto') {
    try {
      const r = await fetchJson(`${rootUrl}/api/v0/models`, { fetchImpl, timeoutMs });
      if (r.ok && r.json && (Array.isArray(r.json.data) || Array.isArray(r.json))) {
        const parsed = parseLmStudioModels(r.json);
        if (parsed) {
          kind = 'lmstudio';
          models = parsed;
          supportsLoadUnload = true;
        }
      } else if (r.status === 503) {
        saw503 = true;
      }
    } catch (e) {
      lastError = errCode(e);
      if (isConnRefused(e)) {
        return { ok: false, error: lastError };
      }
    }
  }

  // 2. Try OpenAI-compatible /v1/models (works for llama.cpp, vLLM, LM Studio fallback, and custom servers).
  let openAiInfo = null;
  if (!models) {
    try {
      const r = await fetchJson(`${apiBase}/models`, { fetchImpl, timeoutMs });
      if (r.ok && r.json) {
        openAiInfo = parseOpenAiModels(r.json);
        if (openAiInfo) {
          models = openAiInfo.models;
          // Strata serves one model per saved profile: no loading or unloading over HTTP, and no llama.cpp /props.
          if (openAiInfo.strataDetected) {
            kind = 'strata';
            models = models.map((m) => ({ ...m, info: formatCtxShort(m.ctx) }));
          } else if (openAiInfo.routerDetected) {
            kind = 'llamacpp';
            routerMode = true;
            supportsLoadUnload = true;
          } else if (openAiInfo.vllmDetected && kind === 'auto') {
            kind = 'vllm';
          }
        }
      } else if (!r.ok) {
        if (r.status === 503 || saw503) return { ok: false, loading: true, error: 'Loading…' };
        lastError = `HTTP ${r.status}`;
      }
    } catch (e) {
      lastError = errCode(e);
      return { ok: false, error: lastError };
    }
  }

  // 3. For llama.cpp (or auto-detected non-LM Studio/vLLM servers), inspect /props for real context size & capabilities.
  if (kind === 'llamacpp' || (kind === 'auto' && models)) {
    try {
      const pr = await fetchJson(`${rootUrl}/props`, { fetchImpl, timeoutMs });
      if (pr.ok && pr.json && (pr.json.default_generation_settings || pr.json.model_alias || pr.json.total_slots || pr.json.modalities || pr.json.chat_template_caps)) {
        kind = 'llamacpp';
        const info = parseLlamaProps(pr.json);
        if (!models || !models.length) {
          const alias = info.modelAlias || 'default';
          models = [{
            id: alias,
            name: alias,
            ctx: info.ctx,
            loaded: true,
            vision: info.vision ?? GUESS_VISION.test(alias),
            tools: info.tools,
            think: info.think ?? GUESS_THINK.test(alias),
            info: formatCtxShort(info.ctx),
          }];
        } else if (!routerMode) {
          // Enrich single-model llama-server listing with real /props context window and capabilities.
          models = models.map((m) => {
            const ctx = info.ctx || m.ctx;
            const vision = info.vision !== undefined ? info.vision : m.vision;
            const tools = info.tools !== undefined ? info.tools : m.tools;
            const think = info.think !== undefined ? info.think : m.think;
            return {
              ...m,
              ctx,
              vision: !!vision,
              tools,
              think: !!think,
              info: [formatCtxShort(ctx), m.status && m.status !== 'loaded' ? m.status : ''].filter(Boolean).join(' · '),
            };
          });
        }
      }
    } catch { /* not llama.cpp or router mode without default /props */ }

    // In llama.cpp router mode, query /props?model=<id> for loaded models (up to 8) to get real n_ctx & modalities.
    if (routerMode && Array.isArray(models) && models.length) {
      const toInspect = models.filter((m) => m.loaded).slice(0, 8);
      await Promise.all(toInspect.map(async (m) => {
        try {
          const pr = await fetchJson(`${rootUrl}/props?model=${encodeURIComponent(m.id)}`, { fetchImpl, timeoutMs });
          if (pr.ok && pr.json) {
            const info = parseLlamaProps(pr.json);
            if (info) {
              if (info.ctx) m.ctx = info.ctx;
              if (info.vision !== undefined) m.vision = info.vision;
              if (info.tools !== undefined) m.tools = info.tools;
              if (info.think !== undefined) m.think = info.think;
              m.info = [formatCtxShort(m.ctx), m.status || 'loaded'].filter(Boolean).join(' · ');
            }
          }
        } catch { /* router may omit per-model /props */ }
      }));
    }
  }

  if (!models) {
    return { ok: false, error: lastError || 'Server did not respond with a model list.' };
  }

  // Strata runs llama.cpp inside: its /props answers as llama.cpp's does.
  let core = kind === 'llamacpp' || kind === 'vllm' ? kind : '';
  if (kind === 'strata') {
    try { const pr = await fetchJson(`${rootUrl}/props`, { fetchImpl, timeoutMs }); if (pr.ok && pr.json?.default_generation_settings) core = 'llamacpp'; } catch { /* no /props */ }
  }
  if (kind === 'auto') kind = 'openai-compat';
  const displayName = target.custom
    ? target.name
    : (kind === 'strata' ? 'Strata' : kind === 'llamacpp' && routerMode ? 'llama.cpp Router' : target.name);

  return {
    ok: true,
    engine: {
      id: target.id,
      kind,
      name: displayName,
      url: rootUrl,
      baseUrl: apiBase,
      wire: 'openai',
      local: true,
      keyOptional: true,
      routerMode,
      supportsLoadUnload,
      online: true,
      models,
      custom: !!target.custom,
      owners: openAiInfo?.owners || [],
      ...(core ? { core } : {}),
      ...(target.start ? { start: target.start, autoStart: target.autoStart !== false } : {}),
    },
  };
}

// Probe all configured built-in + user-defined local engines concurrently.
export async function detectLocalEngines({ localEngines = [], ollamaUrl = 'http://127.0.0.1:11434', builtIns = BUILTIN_LOCAL_ENGINES, timeoutMs = 600, fetchImpl = fetch } = {}) {
  const targets = configuredLocalTargets({ localEngines, ollamaUrl, builtIns });
  const customTimeoutMs = timeoutMs >= 500 ? Math.max(timeoutMs, 2000) : timeoutMs;
  const results = await Promise.all(targets.map(async (t) => ({ target: t, res: await probeEngine(t, { timeoutMs: t.custom ? customTimeoutMs : timeoutMs, fetchImpl }) })));
  const engines = [];
  const errors = {};
  const loading = {};
  for (const { target, res } of results) {
    if (res.ok && res.engine) engines.push(res.engine);
    else if (target.custom) {
      errors[target.id] = res.error || 'unreachable';
      if (res.loading) loading[target.id] = true;
    }
  }
  const models = engines.flatMap((eng) =>
    eng.models.map((m) => ({
      provider: eng.id,
      providerName: eng.name,
      engineKind: eng.kind,
      name: m.id,
      label: m.name || m.id,
      ctx: m.ctx,
      vision: !!m.vision,
      tools: m.tools !== false,
      think: !!m.think,
      loaded: m.loaded !== false,
      local: true,
      supportsLoadUnload: !!eng.supportsLoadUnload,
      info: m.info || '',
    })),
  );
  return { engines, models, errors, ...(Object.keys(loading).length ? { loading } : {}) };
}

// Load a model on an engine that supports it (llama.cpp router /models/load, LM Studio /api/v1/models/load).
export async function loadLocalModel(engine, modelId, { contextLength, timeoutMs = 60000, fetchImpl = fetch } = {}) {
  if (!engine?.url || !isLoopbackUrl(engine.url)) throw new Error('Only loopback local engines can be controlled.');
  const model = String(modelId || '').trim();
  if (!model) throw new Error('model is required');
  const { rootUrl } = normalizeEngineUrl(engine.url);

  if (engine.kind === 'llamacpp') {
    if (!engine.routerMode && !engine.supportsLoadUnload) {
      throw new Error(`${engine.name} is running in single-model mode and does not support loading another model.`);
    }
    const r = await fetchJson(`${rootUrl}/models/load`, { method: 'POST', body: { model }, fetchImpl, timeoutMs });
    if (!r.ok) throw new Error(r.json?.error?.message || r.json?.error || `HTTP ${r.status}`);
    return { ok: true, engine: engine.id, model, response: r.json };
  }

  if (engine.kind === 'lmstudio') {
    const body = { model, ...(contextLength ? { context_length: Number(contextLength) } : {}) };
    const r = await fetchJson(`${rootUrl}/api/v1/models/load`, { method: 'POST', body, fetchImpl, timeoutMs });
    if (!r.ok) throw new Error(r.json?.error?.message || r.json?.error || `LM Studio load failed (HTTP ${r.status})`);
    return { ok: true, engine: engine.id, model, response: r.json };
  }

  throw new Error(`${engine.name || engine.id} does not support loading models over HTTP.`);
}

// Unload a model on an engine that supports it (llama.cpp router /models/unload, LM Studio /api/v1/models/unload).
export async function unloadLocalModel(engine, modelId, { instanceId, timeoutMs = 30000, fetchImpl = fetch } = {}) {
  if (!engine?.url || !isLoopbackUrl(engine.url)) throw new Error('Only loopback local engines can be controlled.');
  const model = String(modelId || '').trim();
  if (!model && !instanceId) throw new Error('model is required');
  const { rootUrl } = normalizeEngineUrl(engine.url);

  if (engine.kind === 'llamacpp') {
    if (!engine.routerMode && !engine.supportsLoadUnload) {
      throw new Error(`${engine.name} is running in single-model mode and does not support unloading models.`);
    }
    const r = await fetchJson(`${rootUrl}/models/unload`, { method: 'POST', body: { model }, fetchImpl, timeoutMs });
    if (!r.ok) throw new Error(r.json?.error?.message || r.json?.error || `HTTP ${r.status}`);
    return { ok: true, engine: engine.id, model, response: r.json };
  }

  if (engine.kind === 'lmstudio') {
    const body = instanceId ? { instance_id: instanceId } : { instance_id: model, model };
    const r = await fetchJson(`${rootUrl}/api/v1/models/unload`, { method: 'POST', body, fetchImpl, timeoutMs });
    if (!r.ok) throw new Error(r.json?.error?.message || r.json?.error || `LM Studio unload failed (HTTP ${r.status})`);
    return { ok: true, engine: engine.id, model: model || instanceId, response: r.json };
  }

  throw new Error(`${engine.name || engine.id} does not support unloading models over HTTP.`);
}

// Turn a discovered local engine into a provider descriptor compatible with server.js cloudTarget() / providerHeaders().
export function engineToProvider(engine) {
  return {
    id: engine.id,
    name: engine.name,
    wire: 'openai',
    baseUrl: engine.baseUrl,
    keyOptional: true,
    local: true,
    discover: true,
    models: (engine.models || []).map((m) => ({
      id: m.id,
      name: m.name || m.id,
      ctx: m.ctx,
      vision: m.vision ? 1 : 0,
      think: m.think ? 1 : 0,
      tools: m.tools !== false,
      loaded: m.loaded !== false,
    })),
  };
}
