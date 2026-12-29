// The model routes, moved out of server.js (roadmap Step 19, the split into lib/routes/):
//   /api/llm/cloud, /api/llm/ollama       the model proxies (the API key is added here, so it never reaches the page;
//                                        a durable reply is kept by the server runtime, lib/runtime/streams.js)
//   /api/llm/models, /api/ollama/limits  a provider's models; each local model's window on this PC
//   /api/llm/key-check                   whether a provider takes a key, before it is saved (lib/keycheck.js)
//   /api/local-engines[/load|/unload]    model servers on this PC besides Ollama (lib/localengines.js)
//   /api/local-engines/autostart|start|strata  saved servers that start with Comedy Harness, Strata's profiles (lib/serverstart.js)
//   /api/local-engines/stop              one of them stopped on purpose (lib/serverstop.js)
//   /api/models-catalog[/refresh|/price] the models.dev catalog (lib/modelcatalog.js)
//   /api/provider-oauth[/config|/start|/logout]  provider sign-in with the user's own OAuth app (lib/provideroauth.js)
export function createModelRoutes({ getSettings, resetEngineCache, send, readBody, cleanEngineEntry, serverStart, probeEngine, PROVIDER_MAP, catalogStore, checkProviderKey, cloudTarget, discoverModels, durableOf, engineTargets, loadLocalModel, localEngines, netError, normalizeOAuthConfig, oauthStatusAll, ollamaLimits, pricingFor, providerHeaders, providerLogin, providerOAuth, proxy, saveSettings, signInRuns, unloadLocalModel, unreadableKeys, watchOllamaPull }) {
  // Two addresses of the same server on this PC (localhost and 127.0.0.1 are the same).
  const sameServer = (a, b) => { try { const x = new URL(a); const y = new URL(b); const h = (u) => (['localhost', '[::1]'].includes(u.hostname) ? '127.0.0.1' : u.hostname); return h(x) === h(y) && (x.port || '80') === (y.port || '80'); } catch { return false; } };
  // Strata on this PC: whether its command line is there and its saved profiles (asked at most once a minute).
  let strataSeen = null;
  const strataInfo = async (force = false) => {
    if (!force && strataSeen && Date.now() - strataSeen.at < 60000) return strataSeen.info;
    const cli = serverStart.strataCli();
    const info = { installed: !!cli, profiles: cli ? await serverStart.strataProfiles({ cli }).catch(() => []) : [] };
    strataSeen = { at: Date.now(), info };
    return info;
  };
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
      const r = await localEngines({ force: url.searchParams.get('force') === '1', fast: url.searchParams.get('fast') === '1' });
      for (const e of r.engines || []) serverStart.clearStartStatus?.(e.url);
      return send(res, 200, {
        ...r, scan: getSettings().localEngineScan !== false,
        configured: engineTargets().map(({ id, name, url: u, kind, custom, start, autoStart }) => {
          const isRunning = (r.engines || []).some((e) => sameServer(e.url, u));
          const st = !isRunning ? serverStart.startStatus?.(u) : null;
          const isLoading = !isRunning && Boolean(r.loading?.[id]);
          return {
            id, name, url: u, kind, custom: !!custom,
            ...(start ? { autoStart: autoStart !== false, line: serverStart.startLine(start) } : {}),
            ...(st?.starting || isLoading ? { starting: true, startingSecs: st?.secs || 0 } : {}),
            ...(st?.error ? { startError: st.error } : {}),
          };
        }),
      });
    }
    // Strata's saved profiles, which can be added before they run (a second or more: Strata's command line answers).
    if (p === '/api/local-engines/strata' && m === 'GET') return send(res, 200, await strataInfo(url.searchParams.get('force') === '1'));
    // "Start it when Comedy Harness opens" on a server (lib/serverstart.js): ticked, a running server is saved with how
    // it starts (Strata's profile, LM Studio's lms, or the command line of the program on its port); unticked, it stays
    // saved but no longer starts by itself.
    if (p === '/api/local-engines/autostart' && m === 'POST') {
      const { engine: id, on } = await readBody(req);
      const st = getSettings();
      const list = [...(st.localEngines || [])];
      const target = engineTargets().find((x) => x.id === id);
      const eng = ((await localEngines({ force: true })).engines || []).find((e) => e.id === id);
      let i = target?.custom ? list.findIndex((e) => sameServer(e.url, target.url)) : -1;
      if (!on) {
        if (i < 0) return send(res, 200, { ok: true });
        list[i] = { ...list[i], autoStart: false };
      } else if (i >= 0 && list[i].start) {
        list[i] = { ...list[i], autoStart: true };
      } else {
        if (!eng) return send(res, 404, { error: `No model server “${id}” is running on this PC.`, code: 'not-running' });
        const found = await serverStart.findStart(eng);
        if (!found.start) return send(res, 400, { error: found.error, code: found.code });
        const entry = { id: eng.id, name: eng.name, url: eng.url, kind: eng.kind, start: found.start, autoStart: true };
        if (i >= 0) list[i] = { ...list[i], kind: eng.kind, start: found.start, autoStart: true };
        else { list.push(entry); i = list.length - 1; }
      }
      st.localEngines = list.map(cleanEngineEntry);
      await saveSettings(); resetEngineCache();
      return send(res, 200, { ok: true, entry: st.localEngines[i] || null });
    }
    // Start a saved server now (the dialog's Start button, and after adding one that isn't running).
    if (p === '/api/local-engines/start' && m === 'POST') {
      const { engine: id, url: at } = await readBody(req);
      const target = engineTargets().find((x) => x.custom && (x.id === id || (at && sameServer(x.url, at))));
      const saved = (target && (getSettings().localEngines || []).find((e) => sameServer(e.url, target.url)))
        || (at && (getSettings().localEngines || []).find((e) => sameServer(e.url, at)))
        || (id && (getSettings().localEngines || []).find((e) => e.id === id));
      if (!saved?.start) return send(res, 400, { error: 'This server has no start command.', code: 'no-start' });
      try {
        const readyProbe = probeEngine
          ? (u) => probeEngine({ id: saved.id || 'probe', name: saved.name || 'server', url: u, kind: saved.kind || 'auto', custom: true }, { timeoutMs: 1500 }).then((x) => Boolean(x?.ok))
          : async (u) => {
            resetEngineCache();
            const scan = await localEngines({ force: true, fast: true });
            return (scan.engines || []).some((e) => sameServer(e.url, u));
          };
        const r = serverStart.startServer
          ? await serverStart.startServer(saved, { readyProbe, onReady: () => resetEngineCache() })
          : ((await serverStart.listening(saved.url)) ? { ok: true, already: true } : { ok: true, ...serverStart.launch(saved.start), starting: true });
        resetEngineCache();
        return send(res, 200, { ok: true, already: Boolean(r.already), starting: Boolean(r.starting), ...(r.line ? { line: r.line } : {}) });
      } catch (e) { return send(res, 400, { error: e.message, code: 'no-start' }); }
    }
    // The Stop button: a server that runs, or one that is starting (lib/serverstop.js).
    if (p === '/api/local-engines/stop' && m === 'POST') {
      const { engine: id, url: at } = await readBody(req);
      const hit = (e) => e.id === id || (at && sameServer(e.url, at));
      const running = ((await localEngines({ force: true, fast: true })).engines || []).find(hit);
      const saved = engineTargets().find((x) => (running ? sameServer(x.url, running.url) : hit(x)));
      const eng = running || saved;
      if (!eng) return send(res, 404, { error: 'This model server isn’t running anymore.', code: 'not-running' });
      const r = await serverStart.stopServer({ url: eng.url, name: eng.name, kind: eng.kind, start: saved?.start || null }, { child: serverStart.childOf?.(eng.url) || 0 });
      if (r.ok) { serverStart.clearStartStatus?.(eng.url); serverStart.forget?.(eng.url); }
      resetEngineCache();
      return send(res, 200, { ...r, name: eng.name });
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
    // A key that is about to be saved: whether the provider takes it (lib/keycheck.js).
    if (p === '/api/llm/key-check' && m === 'POST') {
      const b = await readBody(req);
      if (!PROVIDER_MAP[b.provider]) return send(res, 400, { error: `Unknown provider “${b.provider}”.` });
      return send(res, 200, await checkProviderKey(b.provider, b.key, b.base));
    }
    // Each local model's context window on this PC, from what Ollama reports (lib/ollamactx.js).
    if (p === '/api/ollama/limits' && m === 'GET') {
      try { return send(res, 200, await ollamaLimits({ force: url.searchParams.get('force') === '1' })); }
      catch (e) { return send(res, 200, { error: String(e.cause?.code || e.message), models: {} }); }
    }
    if (p === '/api/llm/ollama' && m === 'POST') {
      const { path: subPath = '/api/chat', method = 'POST', payload } = await readBody(req);
      if (!/^\/api\/[a-z/_-]+$/i.test(subPath)) return send(res, 400, { error: 'bad path' });
      const base = String(getSettings().ollamaUrl || 'http://127.0.0.1:11434').replace(/\/$/, '');
      return proxy(req, res, base + subPath, {
        method, headers: { 'content-type': 'application/json' },
        body: method === 'GET' ? undefined : JSON.stringify(payload || {}),
        ...(subPath === '/api/pull' ? { watch: watchOllamaPull(payload?.model || payload?.name) } : {}),
      }, { sessionId: String(req.headers['x-comedy-session'] || ''), turnId: String(req.headers['x-comedy-turn'] || ''), provider: 'ollama', model: String(payload?.model || '') }, subPath === '/api/chat' ? durableOf(req, 'ollama') : null);
    }
    return false;
  };
}
