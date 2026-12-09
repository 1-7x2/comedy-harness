// The model routes, moved out of server.js (roadmap Step 19, the split into lib/routes/):
//   /api/llm/cloud, /api/llm/ollama       the model proxies (the API key is added here, so it never reaches the page;
//                                        a durable reply is kept by the server runtime, lib/runtime/streams.js)
//   /api/llm/models, /api/ollama/limits  a provider's models; each local model's window on this PC
//   /api/local-engines[/load|/unload]    model servers on this PC besides Ollama (lib/localengines.js)
//   /api/models-catalog[/refresh|/price] the models.dev catalog (lib/modelcatalog.js)
//   /api/provider-oauth[/config|/start|/logout]  provider sign-in with the user's own OAuth app (lib/provideroauth.js)
export function createModelRoutes({ getSettings, resetEngineCache, send, readBody, PROVIDER_MAP, catalogStore, cloudTarget, discoverModels, durableOf, engineTargets, loadLocalModel, localEngines, netError, normalizeOAuthConfig, oauthStatusAll, ollamaLimits, pricingFor, providerHeaders, providerLogin, providerOAuth, proxy, saveSettings, signInRuns, unloadLocalModel, unreadableKeys, watchOllamaPull }) {
  return async function handleModelRoutes(req, res, url) {
    const p = url.pathname;
    const m = req.method;
    if (!/^\/api\/(llm|local-engines|models-catalog|provider-oauth|ollama\/limits)/.test(p)) return false;
    // ---- model proxies (the API key is added here, so it never reaches the page)
    if (p === '/api/llm/cloud' && m === 'POST') {
      const { provider, path: subPath = '/chat/completions', method = 'POST', payload } = await readBody(req);
      const t = cloudTarget(provider);
      if (t.error) return send(res, t.status, { error: t.error });
      if (!/^\/[A-Za-z0-9/_.:-]*$/.test(subPath) || subPath.includes('..')) return send(res, 400, { error: 'bad path' });
      return proxy(req, res, t.base + subPath, {
        method: method === 'GET' ? 'GET' : 'POST', headers: providerHeaders(t.p, t.key),
        body: method === 'GET' ? undefined : JSON.stringify(payload || {}),
        ...(t.fetch ? { fetchImpl: t.fetch } : {}),
      }, { sessionId: String(req.headers['x-comedy-session'] || ''), turnId: String(req.headers['x-comedy-turn'] || ''), provider, model: String(payload?.model || '') }, durableOf(req, provider));
    }
    // Model servers on this PC besides Ollama (lib/localengines.js): what is running, and loading or unloading a model.
    if (p === '/api/local-engines' && m === 'GET') {
      const r = await localEngines({ force: url.searchParams.get('force') === '1' });
      return send(res, 200, { ...r, scan: getSettings().localEngineScan !== false, configured: engineTargets().map(({ id, name, url: u, kind, custom }) => ({ id, name, url: u, kind, custom: !!custom })) });
    }
    if ((p === '/api/local-engines/load' || p === '/api/local-engines/unload') && m === 'POST') {
      const { engine: id, model, contextLength } = await readBody(req);
      const eng = ((await localEngines()).engines || []).find((e) => e.id === id);
      if (!eng) return send(res, 404, { error: `No model server “${id}” is running on this PC.` });
      try { const r = p.endsWith('/load') ? await loadLocalModel(eng, model, { contextLength }) : await unloadLocalModel(eng, model); resetEngineCache(); return send(res, 200, { ok: true, engine: r.engine, model: r.model }); }
      catch (e) { return send(res, 400, { error: e.message }); }
    }
    // The models.dev catalog (lib/modelcatalog.js): its state, a refresh (the user's click: works with the sync off too),
    // and one model's price for /cost.
    if (p === '/api/models-catalog' && m === 'GET') {
      const snap = catalogStore.snapshot(!!getSettings().modelsCatalogSync);
      if (url.searchParams.get('full') === '1') return send(res, 200, snap);
      const { providers: provList, pricing, ...rest } = snap;
      return send(res, 200, { ...rest, providers: provList.length, models: provList.reduce((n, x) => n + (x.models?.length || 0), 0), prices: Object.keys(pricing || {}).length });
    }
    if (p === '/api/models-catalog/refresh' && m === 'POST') {
      // { auto: true }: the app's start-up check (only when the sync is on and the saved copy is a day old)
      const { auto } = (await readBody(req).catch(() => null)) || {};
      const r = auto ? await catalogStore.maybeSync({ permissions: getSettings().permissions, syncEnabled: !!getSettings().modelsCatalogSync })
        : await catalogStore.refresh({ permissions: getSettings().permissions, syncEnabled: !!getSettings().modelsCatalogSync, force: true });
      const { catalog, ...rest } = r;
      return send(res, r.ok ? 200 : 502, { ...rest, syncedAt: catalog?.syncedAt || 0, mergedModels: catalog?.mergedModels || 0 });
    }
    if (p === '/api/models-catalog/price' && m === 'GET') {
      return send(res, 200, { price: pricingFor(url.searchParams.get('provider') || '', url.searchParams.get('model') || '') });
    }
    // Provider sign-in with the user's own OAuth app (lib/provideroauth.js): status, the app's settings, start, sign out.
    if (p === '/api/provider-oauth' && m === 'GET') return send(res, 200, { providers: oauthStatusAll() });
    if (p === '/api/provider-oauth/config' && m === 'POST') {
      const { provider, config } = await readBody(req);
      if (!PROVIDER_MAP[provider]) return send(res, 400, { error: `Unknown provider “${provider}”.` });
      if (config === null) {
        await providerOAuth.logout(provider).catch(() => {});
        const { [provider]: _gone, ...others } = getSettings().providerOAuth || {}; getSettings().providerOAuth = others; unreadableKeys.delete(`provoauth/${provider}/clientSecret`);
        await saveSettings();
        return send(res, 200, { ok: true, status: providerOAuth.status(provider) });
      }
      if (!config || typeof config !== 'object') return send(res, 400, { error: 'config must be an object' });
      const prev = getSettings().providerOAuth?.[provider] || {};
      const next = {};
      for (const f of ['clientId', 'authorizationEndpoint', 'deviceAuthorizationEndpoint', 'tokenEndpoint', 'revocationEndpoint', 'audience']) if (typeof config[f] === 'string' && config[f].trim()) next[f] = config[f].trim().slice(0, 600);
      if (config.flow === 'device' || config.flow === 'pkce') next.flow = config.flow;
      const scopes = (Array.isArray(config.scopes) ? config.scopes : String(config.scopes || config.scope || '').split(/[\s,]+/)).map((x) => String(x).trim()).filter(Boolean).slice(0, 30);
      if (scopes.length) next.scopes = scopes;
      if (typeof config.clientSecret === 'string') { if (config.clientSecret.trim()) next.clientSecret = config.clientSecret.trim(); unreadableKeys.delete(`provoauth/${provider}/clientSecret`); }
      else if (prev.clientSecret) next.clientSecret = prev.clientSecret; // left out: kept (the page never has it)
      try { normalizeOAuthConfig(next); } catch (e) { return send(res, 400, { error: e.message }); }
      getSettings().providerOAuth = { ...(getSettings().providerOAuth || {}), [provider]: next };
      await saveSettings();
      return send(res, 200, { ok: true, status: providerOAuth.status(provider) });
    }
    if (p === '/api/provider-oauth/start' && m === 'POST') {
      const { provider, open } = await readBody(req);
      try { return send(res, 200, await providerLogin(provider, { wait: false, open: open !== false })); }
      catch (e) { return send(res, 400, { error: e.message }); }
    }
    if (p === '/api/provider-oauth/logout' && m === 'POST') {
      const { provider, revoke } = await readBody(req);
      if (!PROVIDER_MAP[provider]) return send(res, 400, { error: `Unknown provider “${provider}”.` });
      const r = await providerOAuth.logout(provider, { revoke: !!revoke });
      signInRuns.delete(provider);
      return send(res, 200, { ...r, status: providerOAuth.status(provider) });
    }
    if (p === '/api/llm/models' && m === 'POST') {
      const { provider } = await readBody(req);
      const t = cloudTarget(provider);
      if (t.error) return send(res, 200, { models: [], error: t.error });
      try { return send(res, 200, { models: await discoverModels(t) }); }
      catch (e) { return send(res, 200, { models: [], error: netError(e, t.base) }); }
    }
    // Each local model's context window on this PC, from what Ollama reports (lib/ollamactx.js).
    if (p === '/api/ollama/limits' && m === 'GET') {
      try { return send(res, 200, await ollamaLimits({ force: url.searchParams.get('force') === '1' })); }
      catch (e) { return send(res, 200, { error: String(e.cause?.code || e.message), models: {} }); }
    }
    if (p === '/api/llm/ollama' && m === 'POST') {
      const { path: subPath = '/api/chat', method = 'POST', payload } = await readBody(req);
      if (!/^\/api\/[a-z/_-]+$/i.test(subPath)) return send(res, 400, { error: 'bad path' });
      return proxy(req, res, getSettings().ollamaUrl.replace(/\/$/, '') + subPath, {
        method, headers: { 'content-type': 'application/json' },
        body: method === 'GET' ? undefined : JSON.stringify(payload || {}),
        ...(subPath === '/api/pull' ? { watch: watchOllamaPull(payload?.model || payload?.name) } : {}),
      }, { sessionId: String(req.headers['x-comedy-session'] || ''), turnId: String(req.headers['x-comedy-turn'] || ''), provider: 'ollama', model: String(payload?.model || '') }, subPath === '/api/chat' ? durableOf(req, 'ollama') : null);
    }
    return false;
  };
}
