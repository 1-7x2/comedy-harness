// Which model answers in the terminal, and what it can take. Moved out of cli.js.
import { isLocalProvider } from '../localengines.js';
import { GUESS_VISION } from '../../public/providers.js';
import { isVirtualModel, routeTurn } from '../router.js';
import { traceFetch } from '../telemetry.js';

export function createModelPick({ srv }) {
  // "provider:name" (or a bare local model name such as qwen2.5-coder:7b) as a model, or null. A model server on this
  // PC is a provider too, by the id `comedy models` lists (local-<name>, llamacpp, lmstudio, vllm…).
  function modelFromRef(ref) {
    const r = String(ref || '').trim();
    if (!r) return null;
    const idx = r.indexOf(':');
    const prov = idx > 0 ? r.slice(0, idx) : '';
    if (prov === 'router') return { provider: 'router', name: r.slice(idx + 1) || 'auto', virtual: true };
    if (prov === 'ollama' || prov === 'virtual' || srv.PROVIDER_MAP[prov] || srv.extensions.getProviderSync(prov) || isLocalProvider(prov)) return r.slice(idx + 1) ? { provider: prov, name: r.slice(idx + 1) } : null;
    return { provider: 'ollama', name: r };
  }
  let cliCandidateCache = null;
  async function cliPhysicalCandidates(force = false) {
    if (cliCandidateCache && !force && Date.now() - cliCandidateCache.at < 30000) return cliCandidateCache.list;
    const list = [];
    try {
      const r = await traceFetch(`${srv.settings.ollamaUrl.replace(/\/$/, '')}/api/tags`, { signal: AbortSignal.timeout(2000) });
      if (r.ok) {
        const j = await r.json();
        for (const x of j.models || []) {
          if (!x?.name) continue;
          list.push({ provider: 'ollama', name: x.name, ctx: x.details?.context_length || 32768, caps: x.capabilities || ['completion', 'tools'], family: x.details?.family });
        }
      }
    } catch { /* ollama offline */ }
    for (const [id, p] of Object.entries(srv.PROVIDER_MAP)) {
      const hasKey = !!(srv.settings.apiKeys?.[id] || (p.keyOptional && srv.settings.providerUrls?.[id]));
      if (!hasKey) continue;
      const seen = new Set();
      for (const extraId of srv.settings.extraModels?.[id] || []) {
        if (!extraId || seen.has(extraId)) continue;
        seen.add(extraId);
        list.push({ provider: id, name: extraId, wire: p.wire, ctx: 128000, caps: ['completion', 'tools', ...(GUESS_VISION.test(extraId) ? ['vision'] : [])] });
      }
      for (const m of p.models || []) {
        if (!m?.id || seen.has(m.id)) continue;
        seen.add(m.id);
        list.push({
          provider: id, name: m.id, wire: p.wire, ctx: m.ctx || 128000, vision: !!m.vision,
          caps: ['completion', ...(m.tools === false ? [] : ['tools']), ...(m.think ? ['thinking'] : []), ...(m.vision ? ['vision'] : [])],
        });
      }
    }
    // Model servers on this PC besides Ollama (LM Studio, llama.cpp, vLLM, Strata: lib/localengines.js), as in the app.
    try {
      const r = await srv.localEngines({ force, fast: true });
      for (const e of r?.engines || []) {
        for (const x of e.models || []) {
          if (!x?.id) continue;
          list.push({
            provider: e.id, name: x.id, label: x.name || x.id, wire: 'openai', local: true, loaded: x.loaded !== false, vision: !!x.vision,
            ctx: x.ctx || 8192,
            caps: ['completion', ...(x.tools === false ? [] : ['tools']), ...(x.think ? ['thinking'] : []), ...(x.vision ? ['vision'] : [])],
          });
        }
      }
    } catch { /* no local model servers running */ }
    cliCandidateCache = { at: Date.now(), list };
    return list;
  }
  async function cliResolvePhysical(m, { text = '', attachments = [], mode = 'agent', online = true } = {}) {
    if (!isVirtualModel(m)) return m;
    const candidates = await cliPhysicalCandidates();
    const routed = routeTurn({ virtualModel: m, text, attachments, mode, candidates, online, settings: srv.settings });
    return routed?.model || candidates[0] || null;
  }
  async function getAvailableCliModel(overrideRef) {
    const picked = modelFromRef(overrideRef);
    if (picked) return picked;
    // Like a new chat in the app: the model used last, then the default.
    for (const ref of [srv.settings.lastModel, srv.settings.defaultModel]) if (ref?.provider && ref?.name) return ref;
    // Check Ollama first, then first configured cloud provider, then any running local model server (never starts one).
    try {
      const r = await traceFetch(`${srv.settings.ollamaUrl.replace(/\/$/, '')}/api/tags`, { signal: AbortSignal.timeout(2000) });
      if (r.ok) {
        const j = await r.json();
        if (j.models?.[0]?.name) return { provider: 'ollama', name: j.models[0].name };
      }
    } catch { /* offline or not running */ }
    for (const [id, key] of Object.entries(srv.settings.apiKeys || {})) {
      if (key && srv.PROVIDER_MAP[id]?.models?.[0]?.id) return { provider: id, name: srv.PROVIDER_MAP[id].models[0].id };
    }
    try {
      const r = await srv.localEngines({ fast: true });
      const models = r?.models || [];
      const pick = models.find((m) => m.loaded !== false) || models[0];
      if (pick?.provider && pick?.name) return { provider: pick.provider, name: pick.name };
    } catch { /* no local model servers running */ }
    return null;
  }

  // Whether a local model can think (Ollama's /api/show capabilities), asked once per model.
  const cliCaps = new Map();
  const cliFamilies = new Map(); // what each was built on (sightOf)
  async function cliOllamaCaps(model) {
    if (!cliCaps.has(model.name)) {
      try {
        const res = await traceFetch(`${srv.settings.ollamaUrl.replace(/\/$/, '')}/api/show`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: model.name }), signal: AbortSignal.timeout(8000) });
        if (!res.ok) return [];
        const j = await res.json();
        cliCaps.set(model.name, j.capabilities || []);
        cliFamilies.set(model.name, j.details?.family);
      } catch { return []; }
    }
    return cliCaps.get(model.name);
  }

  // Whether this model sees pictures, known the way the app knows it for every provider (loadModels / providerModels in
  // public/app.js): Ollama's own capabilities, a local server's reported vision (lib/localengines.js), the provider's
  // built-in flags, and for a model typed in by hand the same name guess. Without this the terminal sent pictures only
  // to built-in cloud models: an Ollama model that can see, a local server and an extra cloud model all looked blind.
  async function cliWithVision(model) {
    if (!model || isVirtualModel(model) || model.caps || model.vision !== undefined) return model;
    if (model.provider === 'ollama') return { ...model, caps: await cliOllamaCaps(model), family: cliFamilies.get(model.name) };
    if (isLocalProvider(model.provider)) {
      try {
        const m = ((await srv.localEngines()).models || []).find((x) => x.provider === model.provider && x.name === model.name);
        return { ...model, vision: m?.vision ? 1 : 0 };
      } catch { return { ...model, vision: 0 }; }
    }
    const meta = srv.PROVIDER_MAP[model.provider]?.models?.find((x) => x.id === model.name);
    return { ...model, vision: (meta ? !!meta.vision : GUESS_VISION.test(model.name)) ? 1 : 0 };
  }
  // Whether a model can call tools natively. One that cannot gets the ReAct JSON protocol in the agent modes
  // (public/react.js): a small everyday set, no tools array on the wire, its decision parsed into a normal reply.
  async function cliCanTools(model) {
    if (!model || isVirtualModel(model)) return true;
    if (model.provider === 'ollama') return (await cliOllamaCaps(model)).includes('tools');
    if (isLocalProvider(model.provider)) return true; // a model server on this PC (llama.cpp, LM Studio, vLLM…) takes tools
    return srv.PROVIDER_MAP[model.provider]?.models?.find((x) => x.id === model.name)?.tools !== false;
  }

  return {
    cliCanTools, cliOllamaCaps, cliPhysicalCandidates, cliResolvePhysical, cliWithVision, getAvailableCliModel,
    modelFromRef,
  };
}
