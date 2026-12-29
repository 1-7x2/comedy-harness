// Which models there are, what each can take and which one a chat uses. Moved out of public/app.js.
import { GUESS_VISION, PROVIDER_MAP } from '/providers.js';
import { many, t as T, inBrackets, tr as trUi } from '/i18n.js';
import { isEffortError } from '/wire.js';
import { isVirtualModel, formatRoutedLabel } from '/lib/router.js';
import { windowChars } from '/context.js';
import { onPhone } from '/phone.js';

export function createModelInfo({
  $, $$, allModels, api, canThink, chatOf, cloudCache, configuredProviders, ctxForChars, effortOf, EFFORTS, esc,
  menuBounds, modelInfo, ollama, OLLAMA_KEEP, ollamaLoaded, preloading, providerName, renderTokenMeter, state,
}) {
  const GUESS_THINK = /reason|think|(^|[-/:])r1\b|(^|\/)o[134](-|$)|qwq|deepseek-v4|kimi-k2\.5|glm-4\.[5-9]|gpt-5/i;

  // Asks the provider for its model list (through the local server, which adds the key).
  // Falls back to the built-in list when the provider can't list models.
  async function providerModels(p, force) {
    const hit = cloudCache.get(p.id);
    if (!force && hit && Date.now() - hit.at < 10 * 60000) return hit;
    let found = []; let error = '';
    if (p.discover !== false) {
      try { const r = await api('/api/llm/models', { method: 'POST', body: JSON.stringify({ provider: p.id }) }); found = r.models || []; error = r.error || ''; }
      catch (e) { error = e.message; }
    }
    const models = listOf(p, found);
    const out = { at: Date.now(), models, error: error && found.length === 0 && p.models.length ? `Couldn’t list models (${error}). Showing the built-in list.` : error };
    cloudCache.set(p.id, out);
    return out;
  }
  // A provider's models as the app shows them: what it said it has (found), else the ones the app knows, and yours. more: names that belong in it, too.
  function listOf(p, found, more = []) {
    const known = new Map(p.models.map((x) => [x.id, x]));
    const extra = (state.settings.extraModels?.[p.id] || []).map((id) => ({ id }));
    const seen = new Set(); const models = [];
    for (const x of [...extra, ...(found.length ? found : p.models), ...more.map((id) => ({ id }))]) {
      if (!x.id || seen.has(x.id)) continue;
      seen.add(x.id);
      const k = known.get(x.id) || {};
      const think = !!(k.think || x.think || (!known.has(x.id) && GUESS_THINK.test(x.id)));
      const vision = !!(k.vision || x.vision || (!known.has(x.id) && x.vision === undefined && GUESS_VISION.test(x.id)));
      models.push({
        provider: p.id, name: x.id, label: k.name || x.name || x.id, wire: p.wire,
        caps: ['completion', ...(x.tools === false ? [] : ['tools']), ...(think ? ['thinking'] : []), ...(vision ? ['vision'] : [])],
        ctx: k.ctx || x.ctx || 128000, echo: !!(k.echo || (p.echo && think)), noUsage: !!k.noUsage, maxOut: k.maxOut,
      });
    }
    return models;
  }
  let loadSeq = 0;
  async function loadModels(force = false, { fast = false } = {}) {
    const seq = ++loadSeq;
    const m = state.models;
    const provs = configuredProviders();
    // The first time: the models the app knows already, and the ones you used, until the providers have answered. On a weak network that takes a while.
    if (!m.cloud.length) { const used = [state.settings.lastModel, ...(state.settings.recentModels || []), ...(state.settings.pinnedModels || [])]; m.cloud = provs.flatMap((p) => cloudCache.get(p.id)?.models || listOf(p, [], used.filter((x) => x?.provider === p.id && x.name).map((x) => x.name))); }
    const [, lists] = await Promise.all([
      ollama('/api/tags', undefined, 'GET').then((tags) => {
        if (seq !== loadSeq) return;
        m.ollama = (tags.models || []).map((x) => ({
          provider: 'ollama', name: x.name, size: x.size,
          params: x.details?.parameter_size, quant: x.details?.quantization_level, family: x.details?.family,
          ctx: x.details?.context_length || null, caps: x.capabilities || ['completion'],
        })).sort((a, b) => a.name.localeCompare(b.name));
        m.ollamaOk = true;
        m.limitsReady = ollamaLimits(m.ollama, force);
      }).catch(() => { if (seq === loadSeq) { m.ollama = []; m.ollamaOk = false; } }),
      Promise.all(provs.map((p) => providerModels(p, force))),
      // Model servers on this PC besides Ollama: each is a provider of its own (OpenAI-style, no key), listed after Ollama.
      api(`/api/local-engines${force ? `?force=1${fast ? '&fast=1' : ''}` : ''}`).then((r) => {
        if (seq !== loadSeq) return;
        const list = [];
        for (const e of r.engines || []) {
          PROVIDER_MAP[e.id] = { id: e.id, name: e.name, wire: 'openai', local: true, keyOptional: true, discover: false, engine: e.kind, models: [] };
          for (const x of e.models || []) list.push({ provider: e.id, name: x.id, label: x.name || x.id, wire: 'openai', local: true, loaded: x.loaded !== false, caps: ['completion', ...(x.tools === false ? [] : ['tools']), ...(x.think ? ['thinking'] : []), ...(x.vision ? ['vision'] : [])], ctx: x.ctx || 8192 });
        }
        m.engines = list; m.engineList = r.engines || [];
        // If any saved local server (Strata, llama.cpp, vLLM, LM Studio…) is still starting up, refresh once it comes online.
        clearTimeout(loadModels._engineWarmTimer);
        if ((r.configured || []).some((t) => t.starting)) {
          loadModels._engineWarmTimer = setTimeout(() => { loadModels(true, { fast: true }).catch(() => {}); }, 3500);
        }
      }).catch(() => { if (seq === loadSeq) { m.engines = []; m.engineList = []; } }),
    ]);
    if (seq !== loadSeq) return;
    m.cloud = lists.flatMap((l) => l.models);
    m.errors = Object.fromEntries(provs.map((p, i) => [p.id, lists[i].error]).filter(([, e]) => e));
    renderModelButton();
    renderStatus();
  }
  // Each local model's context window on this PC (server: lib/ollamactx.js). The model's own limit and size, its KV
  // cache cost per token and the GPU come from Ollama; the window is what fits there (see ollamaCap). Asked in the
  // background: until it answers, the old rule (up to 32k) stands.
  async function ollamaLimits(list, force) {
    try {
      const r = await api(`/api/ollama/limits${force ? '?force=1' : ''}`);
      state.models.device = r.device || null;
      for (const x of list) {
        const l = r.models?.[x.name];
        if (!l || l.error) continue;
        if (l.max) x.ctx = l.max;
        if (l.auto) Object.assign(x, { autoCtx: l.auto, ctxWhy: l.why || '', ctxWhere: l.where || '', ctxBy: l.by || '' });
        if (l.params) x.paramCount = l.params;
      }
      renderTokenMeter();
    } catch { /* the old rule stands */ }
  }

  function activeModel() {
    const s = state.current;
    const candidates = [s?.model, state.settings.defaultModel];
    for (const c of candidates) if (c && modelInfo(c)) return modelInfo(c);
    return allModels()[0] || null;
  }

  function contextLimit(m) {
    if (!m) return 8192;
    if (m.provider === 'ollama') return ollamaCap(m);
    return m.ctx || 128000;
  }

  function ollamaCap(m) {
    const base = state.settings.contextLength || 8192;
    const cap = Math.max(base, m?.autoCtx || Math.min(m?.ctx || 32768, 32768));
    return m?.ctx ? Math.min(m.ctx, cap) : cap;
  }
  // The window a request starts from: small, then it grows with the prompt up to ollamaCap. A bigger number in
  // Settings raises how far it may grow, not where it starts: started there, every chat ("1+1" too) loaded and ran
  // with it. Measured on an RTX 4050 (6 GB) with gemma4:e4b: a 128k window took 18.5 s to load and ran at 19 tok/s,
  // 16k took 14 s and ran at 49 tok/s.
  const CTX_START = 16384; // an agent turn's first request (prompt and tools) fits, with room for the reply

  async function refreshOllamaLoaded() {
    try {
      const ps = await ollama('/api/ps', undefined, 'GET');
      ollamaLoaded.clear();
      for (const x of ps.models || []) if (x.context_length) ollamaLoaded.set(x.name || x.model, x.context_length);
    } catch { /* Ollama unreachable: keep what we know */ }
  }

  const preloaded = new Map(); // model name -> when it was last asked for

  async function preloadModel() {
    const s = state.current; const m = activeModel();
    if (!s || !m || m.provider !== 'ollama' || state.running.size || !state.models.ollamaOk) return;
    if (Date.now() - (preloaded.get(m.name) || 0) < 60000) return;
    preloaded.set(m.name, Date.now());
    await refreshOllamaLoaded();
    // The window the next turn will use, or a little more (a turn that fits a bigger loaded window uses it instead of
    // reloading, ollamaCtx): the chat's messages plus about 20,000 characters of instructions, tools and new message.
    const want = ctxForChars(m, windowChars(s.messages) + 20000);
    if ((ollamaLoaded.get(m.name) || 0) >= want || state.running.size) return; // loaded big enough already
    ollamaLoaded.set(m.name, want);
    const p = ollama('/api/chat', { model: m.name, messages: [], keep_alive: OLLAMA_KEEP, options: { num_ctx: want } })
      .catch(() => ollamaLoaded.delete(m.name)).finally(() => { if (preloading.get(m.name) === p) preloading.delete(m.name); });
    preloading.set(m.name, p);
  }

  function renderStatus() {
    const m = state.models;
    const parts = onPhone() && !state.settings.pcLink ? [] : [`<span><i class="led ${m.ollamaOk ? 'ok' : 'off'}"></i>${onPhone() ? `<span class="notranslate">${esc(state.settings.pcLink.name)}</span>` : 'Ollama'} · ${esc(m.ollamaOk ? many(m.ollama.length, '1 model', '{0} models') : T('offline'))}</span>`];
    const provs = configuredProviders();
    if (provs.length) {
      const bad = provs.filter((p) => m.errors[p.id] && !m.cloud.some((x) => x.provider === p.id));
      const tip = provs.map((p) => `${p.name}${m.errors[p.id] ? inBrackets(trUi(m.errors[p.id])) : ''}`).join('\n');
      parts.push(`<span title="${esc(tip)}"><i class="led ${bad.length === provs.length ? 'off' : 'ok'}"></i>${provs.length === 1 ? esc(provs[0].name) : `${provs.length} cloud providers`}</span>`);
    }
    $('#brand-sub').innerHTML = parts.join('<span class="sep"></span>');
  }

  // The chat's effort for a cloud request ('on' = Auto; helpers and automations use their chat's).
  const effortFor = (s) => {
    if (!s?.id) return EFFORTS.some(([k]) => k === s?.think) ? s.think : 'on'; // titles, summaries and other short jobs with no chat: the provider's default (the provider check: the user's setting)
    const chat = s.subagent ? chatOf(s.id) : s;
    const routedEffort = !chat?.think && !s.think ? state.running.get(chat?.id || s.id)?.routed?.effort : '';
    const e = chat?.think || s.think || routedEffort || state.settings.think || 'on';
    return EFFORTS.some(([k]) => k === e) ? e : 'on';
  };
  // A request that failed on the effort setting is sent again without it, and the model is remembered as not taking one.
  async function withEffort(model, payload, extra, send) {
    if (!Object.keys(extra).length) return send(payload);
    try { return await send(Object.assign(payload, extra)); } catch (e) {
      if (!isEffortError(e.message)) throw e;
      for (const k of Object.keys(extra)) delete payload[k];
      model.noEffort = true;
      const known = allModels().find((x) => x.provider === model.provider && x.name === model.name); if (known) known.noEffort = true;
      return send(payload);
    }
  }

  function renderModelButton() {
    const m = activeModel();
    $('#model-label').textContent = m ? (m.label || m.name) : T('No Model');
    $('#model-btn').title = m ? `${m.provider === 'ollama' ? 'Ollama' : providerName(m.provider)} · ${m.name}` : 'Model and Effort';
    const bits = [];
    if (canThink(m)) { const ef = EFFORTS.find(([k]) => k === effortOf()); if (ef) bits.push(ef[1]); }
    const routed = isVirtualModel(m) && state.current?.lastRouted?.name ? state.current.lastRouted : null; // Auto: where it sent the last turn
    if (routed) { bits.unshift(`→ ${routed.name}`); $('#model-btn').title = `${formatRoutedLabel(routed)}${routed.reason ? ` · ${trUi(routed.reason)}` : ''}`; }
    $('#effort-label').textContent = bits.join(' · ');
    renderTokenMeter();
  }

  // The model menu opens upward from the model button; on the home screen there may not be room above, so it
  // opens downward instead, and its height is capped to the room it has (it scrolls rather than being cut off).
  function placeModelMenu() {
    const menu = $('#model-menu'); const r = $('#model-btn').getBoundingClientRect(); const b = menuBounds();
    menu.style.maxHeight = '';
    const h = menu.scrollHeight;
    const roomUp = r.top - 8 - b.top; const roomDown = b.bottom - (r.bottom + 6);
    const down = h > roomUp && roomDown > roomUp;
    menu.classList.toggle('down', down);
    menu.style.maxHeight = `${Math.max(140, down ? roomDown : roomUp)}px`;
    if (onPhone()) { menu.style.top = down ? `${Math.round(r.bottom + 6)}px` : 'auto'; menu.style.bottom = down ? 'auto' : `${Math.round(innerHeight - r.top + 8)}px`; } // (phone.css: as wide as the screen, so placed on the screen)
  }
  function filterModelMenu(q) {
    const menu = $('#model-menu');
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    for (const el of $$('.mm-list .m-item', menu)) {
      const hay = el.dataset.find;
      el.classList.toggle('hidden', !!words.length && (hay === undefined || el.dataset.recent === '1' || !words.every((w) => hay.includes(w))));
    }
    // Hide group headings with nothing left under them.
    for (const g of $$('.mm-list .m-group', menu)) {
      let n = g.nextElementSibling; let any = false;
      while (n && !n.classList.contains('m-group')) { if (!n.classList.contains('hidden')) any = true; n = n.nextElementSibling; }
      g.classList.toggle('hidden', !any);
    }
    $('.mm-none', menu)?.classList.toggle('hidden', !words.length || $$('.mm-list .m-item', menu).some((el) => !el.classList.contains('hidden')));
  }

  // New chats start with the model used last, in any chat (picked or sent with), so the home page never switches to
  // another model by itself. Before anything was used: the newest chat's model, then the default, then the first one.
  function newChatModel() {
    const newest = [...state.sessions].sort((a, b) => (b.updated || 0) - (a.updated || 0)).find((x) => x.model?.name)?.model;
    for (const c of [state.settings.lastModel, newest, state.settings.defaultModel]) if (c?.name && modelInfo(c)) return { provider: c.provider, name: c.name };
    const c = state.settings.lastModel || newest || state.settings.defaultModel; // the list isn't loaded yet
    return c?.name ? { provider: c.provider, name: c.name } : null;
  }

  return {
    activeModel, contextLimit, CTX_START, effortFor, filterModelMenu, loadModels, newChatModel, ollamaCap, placeModelMenu,
    preloadModel, refreshOllamaLoaded, renderModelButton, renderStatus, withEffort,
  };
}
