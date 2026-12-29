// Cloud providers, moved out of server.js: where a call goes and with which headers, signing in, and the models one offers.
import { PROVIDER_MAP } from '../public/providers.js';
import { normalizeEngineUrl, isLocalEngineId } from './localengines.js';
import { traceFetch } from './telemetry.js';
import { checkKey } from './keycheck.js';

export function createProviderCalls({
  catalogModels, engineModels, engineTargets, extensions, getSettings, netError, openInUserBrowser, providerOAuth,
}) {
  // Endpoints and auth styles come from public/providers.js (mapped from DeepSeek Harness with REA).
  function cloudTarget(id) {
    // A model server on this PC (lib/localengines.js): OpenAI-style, no key, never leaves the machine.
    if (isLocalEngineId(id)) {
      const e = engineTargets().find((x) => x.id === id);
      if (!e) return { status: 400, error: `“${id}”: not a model server on this PC anymore (Settings → Models & Keys → Model Servers on This PC).` };
      const base = normalizeEngineUrl(e.url).apiBase;
      return { p: { id, name: e.name, wire: 'openai', baseUrl: base, keyOptional: true, local: true, models: engineModels(id) }, key: '', base };
    }
    let p = PROVIDER_MAP[id] || extensions.getProviderSync(id);
    if (!p) return { status: 400, error: `Unknown provider “${id}”.` };
    const synced = catalogModels(id); if (synced) p = { ...p, models: synced }; // models.dev's context windows and prices, when that is on
    let key = getSettings().apiKeys?.[id] || p.apiKey || '';
    // Signed in with the user's own OAuth app (/login): the token is the key, refreshed before it runs out.
    let via = null;
    const tok = !key ? getSettings().oauthTokens?.[id] : null;
    if (tok?.access_token) {
      key = tok.access_token;
      const prov = p;
      via = async (u, init = {}) => { const fresh = await providerOAuth.getAccessToken(id); const h = { ...(init.headers || {}) }; delete h['x-goog-api-key']; return traceFetch(u, { ...init, headers: { ...h, ...providerHeaders(prov, fresh) } }); };
    }
    const base = String(getSettings().providerUrls?.[id] || p.baseUrl).trim().replace(/\/+$/, '');
    if (!key && !p.keyOptional) return { status: 401, error: `No ${p.name} API key yet. Add one in Settings → Models & Keys (it stays on this PC).` };
    const holes = base.match(/\{[A-Z_]+\}/g);
    if (holes) return { status: 400, error: `Fill in ${holes.join(' and ')} in the ${p.name} base URL (Settings → Models & Keys).` };
    try { if (!/^https?:$/.test(new URL(base).protocol)) throw new Error(); } catch { return { status: 400, error: `The ${p.name} base URL isn’t a valid http(s) address.` }; }
    return { p, key, base, ...(via ? { fetch: via } : {}) };
  }

  const signInRuns = new Map(); // provider -> { flow, status: 'waiting' | 'done' | 'error', error, userCode, url, at }
  const signInWaiters = new Map(); // provider -> Set<{ resolve, reject }> (the CLI's /login waits for the browser)
  const oauthStatusAll = () => Object.fromEntries([...new Set([...Object.keys(getSettings().providerOAuth || {}), ...Object.keys(getSettings().oauthTokens || {})])]
    .map((id) => [id, { ...providerOAuth.status(id), run: signInRuns.get(id) || null }]));
  function finishSignIn(id, err) {
    const run = signInRuns.get(id); if (run) Object.assign(run, { status: err ? 'error' : 'done', error: err ? String(err.message || err) : '' });
    for (const w of signInWaiters.get(id) || []) (err ? w.reject(err) : w.resolve());
    signInWaiters.delete(id);
  }
  // Starts a sign-in: a device code to type at the provider's page, or the provider's page in the browser (PKCE) that
  // comes back to /oauth/provider-callback. onInfo shows the code or the link; wait: resolve once it is done.
  async function providerLogin(id, { onInfo = () => {}, signal, wait = true, open = true } = {}) {
    if (!PROVIDER_MAP[id]) throw new Error(`Unknown provider “${id}”.`);
    const r = await providerOAuth.start(id);
    const run = { flow: r.flow, status: 'waiting', error: '', at: Date.now(), userCode: r.user_code || '', url: r.flow === 'device' ? r.verification_uri_complete || r.verification_uri : r.url };
    signInRuns.set(id, run);
    onInfo(run);
    if (wait && signal?.aborted) throw Object.assign(new Error('The sign-in was stopped.'), { name: 'AbortError' });
    let waiter = null;
    const done = new Promise((resolve, reject) => {
      waiter = { resolve, reject };
      const set = signInWaiters.get(id) || new Set();
      set.add(waiter);
      signInWaiters.set(id, set);
    });
    done.catch(() => {});
    if (r.flow === 'device') providerOAuth.pollDeviceFlow(r.sessionId, { signal }).then(() => finishSignIn(id), (e) => finishSignIn(id, e));
    else if (open) openInUserBrowser(r.url);
    if (!wait) return { ...run };
    const limit = Number(process.env.COMEDY_OAUTH_WAIT_MS) || 5 * 60000;
    let timer; let onAbort;
    try {
      await Promise.race([done, new Promise((_, rej) => {
        timer = setTimeout(() => rej(new Error('The sign-in didn’t finish in time.')), limit);
        onAbort = () => rej(Object.assign(new Error('The sign-in was stopped.'), { name: 'AbortError' }));
        signal?.addEventListener('abort', onAbort, { once: true });
      })]);
    } finally {
      clearTimeout(timer);
      if (onAbort) signal?.removeEventListener('abort', onAbort);
      const set = signInWaiters.get(id);
      if (set && waiter) { set.delete(waiter); if (!set.size) signInWaiters.delete(id); }
    }
    return providerOAuth.status(id);
  }
  // Observed in DeepSeek Harness: Bearer auth for OpenAI-style APIs, x-api-key + anthropic-version
  // for the Messages API, and an api-key header for Azure.
  function providerHeaders(p, key) {
    const h = { 'content-type': 'application/json', ...(p.headers && typeof p.headers === 'object' ? p.headers : {}) };
    if (p.wire === 'anthropic') {
      h['anthropic-version'] = '2023-06-01';
      if (key) { h['x-api-key'] = key; if (p.id !== 'anthropic') h.authorization = `Bearer ${key}`; }
    } else if (key) {
      if (p.auth === 'api-key') h['api-key'] = key; else h.authorization = `Bearer ${key}`;
    }
    if (p.id === 'openrouter') h['x-title'] = 'Comedy Harness';
    return h;
  }
  const NON_CHAT_MODEL = /(embed|whisper|tts|transcri|dall-e|gpt-image|imagen|veo-|moderation|rerank|davinci|babbage|-audio|realtime|speech|guard|lyria|\baqa\b|-ocr|image-generation|flux|stable-diffusion|sdxl)/i;
  const firstNumber = (...xs) => { for (const x of xs) { const n = Number(x); if (Number.isFinite(n) && n > 0) return n; } return undefined; };
  async function discoverModels({ p, key, base, fetch: via }) {
    if (p.discover === false) return [];
    const url = p.wire === 'anthropic' ? `${base.replace(/\/v1$/, '')}/v1/models?limit=1000` : `${base}/models`;
    const r = await (via || fetch)(url, { headers: providerHeaders(p, key), signal: AbortSignal.timeout(12000) });
    const text = await r.text();
    let body = null;
    try { body = JSON.parse(text); } catch { /* not JSON */ }
    if (!r.ok) {
      const msg = body?.error?.message || body?.message || (typeof body?.error === 'string' ? body.error : '') || `HTTP ${r.status}`;
      throw new Error(`${p.name}: ${String(msg).slice(0, 200)}`);
    }
    const models = body?.models;
    const rows = Array.isArray(body) ? body : Array.isArray(body?.data) ? body.data
      : Array.isArray(models) ? models : models && typeof models === 'object' ? Object.entries(models).map(([id, v]) => ({ id, ...v })) : null;
    if (!rows) throw new Error(`${p.name} didn’t send a list of models. Type the model IDs in by hand.`);
    const out = [];
    for (const x of rows) {
      let id = typeof x === 'string' ? x : x?.id || x?.name;
      if (typeof id !== 'string' || !id) continue;
      id = id.replace(/^models\//, '');
      if (NON_CHAT_MODEL.test(id) || out.some((o) => o.id === id)) continue;
      const label = x.display_name || x.displayName || (typeof x.name === 'string' && x.name !== id && !x.name.startsWith('models/') ? x.name : undefined);
      const mods = x.architecture?.input_modalities || x.input_modalities;
      const params = x.supported_parameters;
      out.push({
        id, name: label,
        ctx: firstNumber(x.context_length, x.context_window, x.contextWindow, x.max_input_tokens, x.inputTokenLimit, x.limit?.context, x.top_provider?.context_length),
        vision: Array.isArray(mods) ? mods.includes('image') : undefined,
        tools: Array.isArray(params) ? params.includes('tools') : undefined,
        think: Array.isArray(params) ? params.includes('reasoning') : undefined,
      });
      if (out.length >= 1000) break;
    }
    return out;
  }

  // Does the provider take this key? (lib/keycheck.js; url: the address in the form, when it isn't the saved one)
  async function checkProviderKey(id, key, url = '') {
    const p = PROVIDER_MAP[id] || extensions.getProviderSync(id); if (!p) throw new Error(`Unknown provider “${id}”.`);
    const base = String(url || getSettings().providerUrls?.[id] || p.baseUrl).trim().replace(/\/+$/, ''); const k = String(key || '').trim();
    return checkKey({ p, key: k, base, headers: providerHeaders(p, k), netError });
  }

  return { checkProviderKey, cloudTarget, discoverModels, finishSignIn, oauthStatusAll, providerHeaders, providerLogin, signInRuns };
}
