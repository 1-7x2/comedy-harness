// Settings → Models & keys: the model sources beside API keys (roadmap steps 17-19).
//   Model servers on this PC  LM Studio, llama.cpp and vLLM found on their usual ports, plus ones added by hand
//                             (lib/localengines.js; GET /api/local-engines, POST /api/local-engines/load|unload)
//   Cloud accounts            AWS Bedrock and Google Vertex AI with the user's own account (lib/cloudauth.js)
//   Sign in to a provider     the user's own OAuth app, device code or browser (lib/provideroauth.js)
//   Prices & spending         the models.dev catalog, spend caps and the prompt cache warmer
// ctx: { api, esc, T, toast, confirmDialog, openModal, closeModal, getSettings, putSettings, refreshSettings, reloadModels, back, providers }
import { CLOUD_ACCOUNT_PROVIDERS, CLOUD_ACCOUNT_FIELDS } from '/cloudproviders.js';
import { MEDIA_GEN_PROVIDERS, MEDIA_GEN_DEFAULTS, normalizeMediaGen, hasMediaGenKey } from '/extra-tools.js';

const ic = (n) => `<svg class="ic sm" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const ctxK = (n) => (n >= 1e6 ? `${+(n / 1e6).toFixed(1)}M` : `${Math.round(n / 1024)}k`);
const hostOf = (u) => { try { return new URL(u).host; } catch { return u; } };
const KIND = { lmstudio: 'LM Studio', llamacpp: 'llama.cpp', vllm: 'vLLM', 'openai-compat': 'OpenAI-compatible' };

// ---------------------------------------------------------------- model servers on this PC
export async function openLocalEnginesModal(ctx, { fresh = true } = {}) {
  const { api, esc, T, toast, openModal, closeModal } = ctx;
  const st = ctx.getSettings();
  let r;
  try { r = await api(`/api/local-engines${fresh ? '?force=1' : ''}`); } catch (e) { r = { engines: [], models: [], errors: { scan: e.message }, configured: [], scan: st.localEngineScan !== false }; }
  const running = new Map((r.engines || []).map((e) => [e.id, e]));
  const custom = (st.localEngines || []);
  const modelLine = (eng, m) => {
    const caps = ['vision', 'tools', 'think'].filter((c) => (c === 'tools' ? m.tools !== false : m[c])).map((c) => `<span class="badge ${c === 'think' ? 'thinking' : c}">${c === 'think' ? 'thinking' : c}</span>`).join(' ');
    const info = [m.ctx ? `${ctxK(m.ctx)} ctx` : '', m.loaded === false ? T('not loaded') : eng.supportsLoadUnload ? T('loaded') : ''].filter(Boolean).join(' · ');
    const act = eng.supportsLoadUnload ? `<button class="btn small" data-le="${m.loaded === false ? 'load' : 'unload'}" data-engine="${esc(eng.id)}" data-model="${esc(m.id)}">${esc(T(m.loaded === false ? 'Load' : 'Unload'))}</button>` : '';
    return `<div class="sub-line le-model"><span class="t-name notranslate">${esc(m.name || m.id)}</span> ${caps}<span class="t-arg">${esc(info)}</span>${act}</div>`;
  };
  const engineRow = (eng, idx) => {
    const where = `${KIND[eng.kind] || eng.kind} · ${hostOf(eng.url)}`;
    const n = (eng.models || []).length;
    const remove = idx >= 0 ? `<button class="btn small danger" data-le-remove="${idx}">${esc(T('Remove'))}</button>` : '';
    return `<div class="model-row le-engine"><div class="grow"><div class="mr-name notranslate">${esc(eng.name)}</div>
      <div class="mr-info">${esc(where)} · ${esc(n === 1 ? T('1 model') : T('{0} models', n))}</div>
      ${n ? `<div class="sub-list le-models">${eng.models.map((m) => modelLine(eng, m)).join('')}</div>` : ''}</div>${remove}</div>`;
  };
  const rows = [];
  for (const eng of r.engines || []) rows.push(engineRow(eng, custom.findIndex((c) => hostOf(c.url) === hostOf(eng.url))));
  custom.forEach((c, i) => {
    if ((r.engines || []).some((e) => hostOf(e.url) === hostOf(c.url))) return;
    const err = Object.entries(r.errors || {}).find(([id]) => (r.configured || []).some((t) => t.id === id && hostOf(t.url) === hostOf(c.url)))?.[1];
    rows.push(`<div class="model-row"><div class="grow"><div class="mr-name notranslate">${esc(c.name)}</div><div class="mr-info">${esc(hostOf(c.url))} · <span style="color:var(--bad)">${esc(T('not running'))}${err ? ` (${esc(err)})` : ''}</span></div></div><button class="btn small danger" data-le-remove="${i}">${esc(T('Remove'))}</button></div>`);
  });
  openModal(`<h2>${esc(T('Model servers on this PC'))}</h2>
    <p class="sub">${esc(T('Besides Ollama: LM Studio, llama.cpp and vLLM are found on their usual ports. Their models show up in the model picker and never leave this PC.'))}</p>
    <label class="check"><input type="checkbox" id="le-scan" ${r.scan !== false ? 'checked' : ''}> <span>${esc(T('Look for LM Studio, llama.cpp and vLLM on their usual ports'))}</span></label>
    <div class="field" style="margin-top:12px"><label>${esc(T('Running now'))}</label>${rows.join('') || `<p class="muted" style="margin:4px 0">${esc(T('None found. Start LM Studio’s server, llama-server or vLLM, then look again.'))}</p>`}</div>
    <div class="field" style="margin-top:14px"><label>${esc(T('Add a server'))}</label>
      <div class="field-row"><input type="text" id="le-name" placeholder="${esc(T('Name'))}" autocomplete="off"><input type="url" id="le-url" class="mono notranslate" placeholder="http://127.0.0.1:5000/v1" spellcheck="false"></div>
      <div class="help">${esc(T('Any server on this PC that speaks the OpenAI API. Addresses outside this PC are not used.'))}</div></div>
    <div class="modal-actions"><button class="btn" data-x="again">${ic('refresh')} ${esc(T('Look again'))}</button><div class="spacer"></div><button class="btn" data-x="close">${esc(T('Close'))}</button><button class="btn primary" data-x="add">${esc(T('Add'))}</button></div>`, (el) => {
    const done = async () => { await ctx.reloadModels(); };
    el.querySelector('[data-x=close]').onclick = () => { closeModal(); ctx.back?.(); };
    el.querySelector('[data-x=again]').onclick = () => openLocalEnginesModal(ctx);
    el.querySelector('#le-scan').onchange = async (e) => { await ctx.putSettings({ localEngineScan: e.target.checked }); await done(); openLocalEnginesModal(ctx); };
    el.querySelector('[data-x=add]').onclick = async () => {
      const name = el.querySelector('#le-name').value.trim(); const url = el.querySelector('#le-url').value.trim();
      if (!/^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?(\/|$)/i.test(url)) { toast(T('Use an address on this PC, like http://127.0.0.1:5000.'), true); return; }
      await ctx.putSettings({ localEngines: [...custom, { name: name || hostOf(url), url }] });
      await done(); openLocalEnginesModal(ctx);
    };
    el.querySelectorAll('[data-le-remove]').forEach((b) => b.onclick = async () => {
      const i = Number(b.dataset.leRemove);
      await ctx.putSettings({ localEngines: custom.filter((_, k) => k !== i) });
      await done(); openLocalEnginesModal(ctx);
    });
    el.querySelectorAll('[data-le]').forEach((b) => b.onclick = async () => {
      const load = b.dataset.le === 'load';
      b.disabled = true; b.textContent = T(load ? 'Loading…' : 'Unloading…');
      try {
        await api(`/api/local-engines/${load ? 'load' : 'unload'}`, { method: 'POST', body: JSON.stringify({ engine: b.dataset.engine, model: b.dataset.model }) });
        toast(T(load ? 'Loaded {0}' : 'Unloaded {0}', b.dataset.model));
      } catch (e) { toast(e.message, true); }
      await done(); openLocalEnginesModal(ctx);
    });
  });
}

// ---------------------------------------------------------------- cloud accounts
export function openCloudAccountsModal(ctx) {
  const { esc, T, toast, openModal, closeModal } = ctx;
  const st = ctx.getSettings();
  const status = st.cloudAuthStatus || {};
  const section = (p) => {
    const saved = st.cloudAuth?.[p.id] || {};
    const s = status[p.id] || {};
    const ready = s.configured;
    const how = p.id === 'bedrock'
      ? (s.mode === 'bearer' ? T('a Bedrock API key') : s.source?.startsWith('profile') || s.source?.includes('credentials') ? T('your AWS profile') : s.source?.startsWith('env') ? T('environment variables') : T('access keys'))
      : (s.source === 'gcloud' ? T('the gcloud command') : s.hasServiceAccount ? T('a service account') : T('Application Default Credentials'));
    const fields = CLOUD_ACCOUNT_FIELDS[p.id].map((f) => {
      const id = `ca-${p.id}-${f.key}`;
      if (f.check) return `<label class="check"><input type="checkbox" id="${id}" ${saved[f.key] ? 'checked' : ''}> <span>${esc(T(f.label))}</span></label>`;
      const isSaved = (saved.saved || []).includes(f.key);
      if (f.key === 'serviceAccountJson') return `<div class="field"><label for="${id}">${esc(T(f.label))}</label><textarea id="${id}" class="mono notranslate" rows="3" spellcheck="false" placeholder="${esc(isSaved ? T('Saved. Paste a new one to replace it.') : T('Paste the key file’s JSON'))}"></textarea></div>`;
      return `<div class="field"><label for="${id}">${esc(T(f.label))}</label><input type="${f.secret ? 'password' : 'text'}" id="${id}" class="${f.secret ? '' : 'mono notranslate'}" autocomplete="off" spellcheck="false" value="${f.secret ? '' : esc(saved[f.key] || '')}" placeholder="${esc(f.secret ? (isSaved ? T('Saved. Type to replace.') : '') : T(f.placeholder || ''))}"></div>`;
    }).join('');
    return `<section class="ca-acct" data-acct="${p.id}"><h3 class="ca-h notranslate">${esc(p.name)}</h3>
      <div class="mr-info" style="margin:-2px 0 8px">${ready ? `<span style="color:var(--ok)">${esc(T('Ready'))}</span> · ${esc(T('signs requests with {0}', how))}${s.region ? ` · ${esc(s.region)}` : s.projectId ? ` · ${esc(s.projectId)}` : ''}` : esc(T('Not set up'))}</div>
      <div class="ca-fields">${fields}</div>
      <div class="field"><label for="ca-${p.id}-models">${esc(T('Other model IDs (comma-separated)'))}</label><input type="text" id="ca-${p.id}-models" class="mono notranslate" value="${esc((st.extraModels?.[p.id] || []).join(', '))}" placeholder="${esc(p.models[0].id)}" spellcheck="false">
        <div class="help">${esc(T('The models your account has access to. A few common ones are listed already.'))}</div></div>
      ${st.cloudAuth?.[p.id] ? `<button class="btn small danger" data-ca-remove="${p.id}">${esc(T('Remove {0}', p.name))}</button>` : ''}</section>`;
  };
  openModal(`<h2>${esc(T('Cloud accounts'))}</h2>
    <p class="sub">${esc(T('Use models through your own AWS or Google Cloud account instead of an API key. Requests are signed on this PC; keys are encrypted here and only go to AWS or Google.'))}</p>
    ${CLOUD_ACCOUNT_PROVIDERS.map(section).join('')}
    <div class="modal-actions"><button class="btn" data-x="close">${esc(T('Cancel'))}</button><button class="btn primary" data-x="save">${esc(T('Save'))}</button></div>`, (el) => {
    el.querySelector('[data-x=close]').onclick = () => { closeModal(); ctx.back?.(); };
    el.querySelectorAll('[data-ca-remove]').forEach((b) => b.onclick = async () => {
      const id = b.dataset.caRemove; const name = CLOUD_ACCOUNT_PROVIDERS.find((p) => p.id === id).name;
      if (!(await ctx.confirmDialog(T('Remove {0}?', name), T('Its saved keys are deleted from this computer. Chats that used its models stay.'), T('Remove')))) { openCloudAccountsModal(ctx); return; }
      await ctx.putSettings({ cloudAuth: { [id]: null } });
      await ctx.reloadModels(); openCloudAccountsModal(ctx);
    });
    el.querySelector('[data-x=save]').onclick = async () => {
      const cloudAuth = {}; const extraModels = { ...(st.extraModels || {}) };
      for (const p of CLOUD_ACCOUNT_PROVIDERS) {
        const cfg = {};
        for (const f of CLOUD_ACCOUNT_FIELDS[p.id]) {
          const input = el.querySelector(`#ca-${p.id}-${f.key}`);
          if (f.check) { if (input.checked !== !!st.cloudAuth?.[p.id]?.[f.key]) cfg[f.key] = input.checked; continue; }
          const val = input.value.trim();
          if (f.secret) { if (val) cfg[f.key] = val; continue; } // empty: the saved one stays
          if (val !== (st.cloudAuth?.[p.id]?.[f.key] || '')) cfg[f.key] = val;
        }
        if (Object.keys(cfg).length) cloudAuth[p.id] = cfg;
        const ids = el.querySelector(`#ca-${p.id}-models`).value.split(/[\s,]+/).map((x) => x.trim()).filter(Boolean);
        if (ids.length) extraModels[p.id] = ids; else delete extraModels[p.id];
      }
      if (cloudAuth.vertex?.serviceAccountJson) {
        try { const j = JSON.parse(cloudAuth.vertex.serviceAccountJson); if (!j.client_email || !j.private_key) throw new Error(); } catch { toast(T('That is not a service account key file (it needs client_email and private_key).'), true); return; }
      }
      await ctx.putSettings({ cloudAuth, extraModels });
      await ctx.reloadModels();
      closeModal(); ctx.back?.(); toast(T('Saved'));
    };
  });
}

// ---------------------------------------------------------------- sign in to a provider (the user's own OAuth app)
let signInTimer = 0;
export async function openProviderSignInModal(ctx, { provider = '' } = {}) {
  const { api, esc, T, toast, openModal, closeModal } = ctx;
  clearTimeout(signInTimer);
  const st = ctx.getSettings();
  let all = {};
  try { all = (await api('/api/provider-oauth')).providers || {}; } catch (e) { toast(e.message, true); }
  const apps = st.providerOAuth || {};
  const pick = provider || Object.keys(apps)[0] || 'openrouter';
  const cur = apps[pick] || {};
  const redirect = `http://127.0.0.1:${location.port || '7777'}/oauth/provider-callback`;
  const name = (id) => ctx.providers.find((p) => p.id === id)?.name || id;
  const rows = Object.entries(all).map(([id, s]) => {
    const run = s.run;
    const state = s.signedIn ? `<span style="color:var(--ok)">${esc(T('Signed in'))}</span>${s.hasRefresh ? ` · ${esc(T('renews itself'))}` : ''}`
      : run?.status === 'waiting' ? (run.flow === 'device' ? `${esc(T('Enter the code {0} at', run.userCode))} <a href="${esc(run.url)}" target="_blank" rel="noopener" class="notranslate">${esc(hostOf(run.url))}</a>` : esc(T('Finish signing in in your browser…')))
        : run?.status === 'error' ? `<span style="color:var(--bad)">${esc(run.error)}</span>` : esc(T('Not signed in'));
    return `<div class="model-row" data-si="${esc(id)}"><div class="grow"><div class="mr-name notranslate">${esc(name(id))}</div><div class="mr-info">${state}</div></div>
      ${s.signedIn ? `<button class="btn small" data-si-act="out">${esc(T('Sign out'))}</button>` : s.configured ? `<button class="btn small primary" data-si-act="in">${esc(T('Sign in'))}</button>` : ''}
      <button class="btn small" data-si-act="edit">${esc(T('Edit'))}</button></div>`;
  }).join('');
  const f = (key, label, val, ph = '', type = 'text') => `<div class="field"><label for="si-${key}">${esc(T(label))}</label><input type="${type}" id="si-${key}" class="${type === 'password' ? '' : 'mono notranslate'}" value="${esc(val || '')}" placeholder="${esc(ph)}" autocomplete="off" spellcheck="false"></div>`;
  openModal(`<h2 data-si="1">${esc(T('Sign in to a provider'))}</h2>
    <p class="sub">${esc(T('For providers that offer sign-in instead of (or besides) an API key. Comedy Harness has no OAuth app of its own: register one in the provider’s developer settings with the address below, then enter it here. The token is encrypted on this PC and used as that provider’s key.'))}</p>
    <div class="field"><label>${esc(T('Redirect address for your OAuth app'))}</label><input type="text" class="mono notranslate" readonly value="${esc(redirect)}" id="si-redirect"></div>
    ${rows ? `<div class="field"><label>${esc(T('Your sign-ins'))}</label>${rows}</div>` : ''}
    <div class="field" style="margin-top:14px"><label for="si-prov">${esc(T('Provider'))}</label><select id="si-prov">${ctx.providers.map((p) => `<option value="${esc(p.id)}" ${p.id === pick ? 'selected' : ''}>${esc(p.id)}  ·  ${esc(p.name)}${all[p.id]?.signedIn ? '  ✓' : ''}</option>`).join('')}</select></div>
    <div class="field-row">${f('clientId', 'Client ID', cur.clientId)}${f('clientSecret', 'Client secret (optional)', '', cur.hasClientSecret ? T('Saved. Type to replace.') : '', 'password')}</div>
    ${f('authorizationEndpoint', 'Authorization URL (browser sign-in)', cur.authorizationEndpoint, 'https://…/authorize')}
    ${f('deviceAuthorizationEndpoint', 'Device code URL (sign-in with a code)', cur.deviceAuthorizationEndpoint, 'https://…/device/code')}
    <div class="field-row">${f('tokenEndpoint', 'Token URL', cur.tokenEndpoint, 'https://…/token')}${f('scopes', 'Scopes', (cur.scopes || []).join(' '), 'openid offline_access')}</div>
    <div class="modal-actions">${apps[pick] ? `<button class="btn danger" data-x="remove">${esc(T('Remove this app'))}</button>` : ''}<div class="spacer"></div><button class="btn" data-x="close">${esc(T('Close'))}</button><button class="btn primary" data-x="save">${esc(T('Save app'))}</button></div>`, (el) => {
    el.querySelector('[data-x=close]').onclick = () => { clearTimeout(signInTimer); closeModal(); ctx.back?.(); };
    el.querySelector('#si-redirect').onclick = (e) => e.target.select();
    el.querySelector('#si-prov').onchange = (e) => openProviderSignInModal(ctx, { provider: e.target.value });
    const rm = el.querySelector('[data-x=remove]');
    if (rm) rm.onclick = async () => {
      if (!(await ctx.confirmDialog(T('Remove the OAuth app for {0}?', name(pick)), T('Its settings and any sign-in tokens are deleted from this computer.'), T('Remove')))) { openProviderSignInModal(ctx, { provider: pick }); return; }
      await api('/api/provider-oauth/config', { method: 'POST', body: JSON.stringify({ provider: pick, config: null }) });
      await ctx.refreshSettings();
      await ctx.reloadModels(); openProviderSignInModal(ctx);
    };
    el.querySelector('[data-x=save]').onclick = async () => {
      const v = (k) => el.querySelector(`#si-${k}`).value.trim();
      const config = { clientId: v('clientId'), authorizationEndpoint: v('authorizationEndpoint'), deviceAuthorizationEndpoint: v('deviceAuthorizationEndpoint'), tokenEndpoint: v('tokenEndpoint'), scopes: v('scopes') };
      if (v('clientSecret')) config.clientSecret = v('clientSecret');
      try {
        await api('/api/provider-oauth/config', { method: 'POST', body: JSON.stringify({ provider: pick, config }) });
        await ctx.refreshSettings();
        toast(T('Saved. Sign in from the list.'));
        openProviderSignInModal(ctx, { provider: pick });
      } catch (e) { toast(e.message, true); }
    };
    el.querySelectorAll('[data-si-act]').forEach((b) => b.onclick = async () => {
      const id = b.closest('[data-si]').dataset.si;
      if (b.dataset.siAct === 'edit') { openProviderSignInModal(ctx, { provider: id }); return; }
      try {
        if (b.dataset.siAct === 'out') { await api('/api/provider-oauth/logout', { method: 'POST', body: JSON.stringify({ provider: id, revoke: true }) }); toast(T('Signed out of {0}.', name(id))); await ctx.reloadModels(); }
        else { b.disabled = true; await api('/api/provider-oauth/start', { method: 'POST', body: JSON.stringify({ provider: id }) }); }
      } catch (e) { toast(e.message, true); }
      openProviderSignInModal(ctx, { provider: pick });
    });
    // While a sign-in waits for the browser or the code, the list follows it (until this dialog is closed or replaced).
    if (Object.values(all).some((s) => s.run?.status === 'waiting' && !s.signedIn)) {
      const open = () => !!document.querySelector('#modal h2[data-si]');
      const poll = async () => {
        if (!open()) return;
        const now = (await api('/api/provider-oauth').catch(() => ({ providers: {} }))).providers || {};
        if (!open()) return;
        const changed = Object.entries(now).some(([id, s]) => s.signedIn !== all[id]?.signedIn || s.run?.status !== all[id]?.run?.status);
        if (!changed) { signInTimer = setTimeout(poll, 2000); return; }
        if (Object.values(now).some((s) => s.signedIn)) await ctx.reloadModels();
        openProviderSignInModal(ctx, { provider: pick });
      };
      signInTimer = setTimeout(poll, 2000);
    }
  });
}

// ---------------------------------------------------------------- prices & spending
// Picture & video AI (roadmap Step 23): create_image / create_video may make a picture or a video from a description
// with the user's own provider key (lib/media/aigen.js). Off by default; offline, or without a key, the studio draws.
const MEDIA_GEN_NAMES = { off: 'Off', openai: 'OpenAI', gemini: 'Google Gemini', openrouter: 'OpenRouter' };
const MEDIA_GEN_KINDS = { image: { label: 'Pictures' }, video: { label: 'Videos' } };
export function openMediaGenModal(ctx) {
  const { esc, T, toast, openModal, closeModal } = ctx;
  const st = ctx.getSettings();
  const cfg = normalizeMediaGen(st.mediaGen);
  const slot = (kind) => {
    const c = cfg[kind];
    const opts = MEDIA_GEN_PROVIDERS[kind].map((p) => `<option value="${p}" ${c.provider === p ? 'selected' : ''} class="${p === 'off' ? '' : 'notranslate'}">${esc(p === 'off' ? T('Off') : `${MEDIA_GEN_NAMES[p]}${kind === 'video' ? (p === 'gemini' ? ' (Veo)' : ' (Sora)') : ''}`)}</option>`).join('');
    return `<div class="field" style="margin-top:14px"><label>${esc(T(MEDIA_GEN_KINDS[kind].label))}</label>
      <div class="field-row"><div class="field"><label for="mg-${kind}-p">${esc(T('Provider'))}</label><select id="mg-${kind}-p">${opts}</select></div>
        <div class="field"><label for="mg-${kind}-m">${esc(T('Model'))}</label><input type="text" id="mg-${kind}-m" class="notranslate" value="${esc(c.model)}" spellcheck="false"></div></div>
      <div class="help" id="mg-${kind}-note"></div></div>`;
  };
  openModal(`<h2>${esc(T('Picture & video AI'))}</h2>
    <p class="help" style="margin-top:0">${esc(T('Off by default. When it is on and you are online, the AI can make a picture or a video from a description with your own provider key (create_image, create_video). Pictures drawn with SVG, HTML or Three.js keep working offline, without it.'))}</p>
    ${slot('image')}${slot('video')}
    <div class="help" style="margin-top:12px">${esc(T('The provider charges for every picture or video. A video can take a few minutes.'))}</div>
    <div class="modal-actions"><button class="btn" data-x="close">${esc(T('Cancel'))}</button><button class="btn primary" data-x="save">${esc(T('Save'))}</button></div>`, (el) => {
    const sync = (kind) => {
      const p = el.querySelector(`#mg-${kind}-p`).value;
      const m = el.querySelector(`#mg-${kind}-m`);
      m.disabled = p === 'off';
      m.placeholder = p === 'off' ? '' : MEDIA_GEN_DEFAULTS[kind]?.[p] || '';
      el.querySelector(`#mg-${kind}-note`).textContent = p !== 'off' && !hasMediaGenKey(st, p) ? T('No key saved for {0} yet: add one under Your providers.', MEDIA_GEN_NAMES[p]) : '';
    };
    for (const kind of ['image', 'video']) { el.querySelector(`#mg-${kind}-p`).onchange = () => sync(kind); sync(kind); }
    el.querySelector('[data-x=close]').onclick = () => { closeModal(); ctx.back?.(); };
    el.querySelector('[data-x=save]').onclick = async () => {
      const read = (kind) => ({ provider: el.querySelector(`#mg-${kind}-p`).value, model: el.querySelector(`#mg-${kind}-m`).value.trim() });
      await ctx.putSettings({ mediaGen: normalizeMediaGen({ image: read('image'), video: read('video') }) });
      closeModal(); ctx.back?.(); toast(T('Saved'));
    };
  });
}

export async function openPricesModal(ctx) {
  const { api, esc, T, toast, openModal, closeModal } = ctx;
  const st = ctx.getSettings();
  const cat = await api('/api/models-catalog').catch(() => null);
  const when = cat?.syncedAt ? new Date(cat.syncedAt).toLocaleString() : '';
  const usd = (v) => (Number(v) > 0 ? String(Number(v)) : '');
  openModal(`<h2>${esc(T('Prices & spending'))}</h2>
    <label class="check"><input type="checkbox" id="pr-sync" ${st.modelsCatalogSync ? 'checked' : ''}> <span><b>${esc(T('Keep model details fresh from models.dev'))}</b> ${esc(T('Context windows, prices per million tokens and new models, checked once a day. Off: the list built into this version is used.'))}</span></label>
    <div class="aux-actions" style="margin:2px 0 0 26px;align-items:center"><span class="muted" style="font-size:12px;flex:1" id="pr-state">${esc(cat?.synced ? T('Updated {0} · {1} models', when, cat.models) : T('Using the built-in list ({0} models)', cat?.models || 0))}</span><button class="btn small" id="pr-refresh">${esc(T('Update now'))}</button></div>
    <div class="field" style="margin-top:16px"><label>${esc(T('Spend caps'))}</label>
      <div class="field-row"><div class="field"><label for="pr-chat">${esc(T('Per-chat cap (USD)'))}</label><input type="number" id="pr-chat" min="0" step="0.5" value="${esc(usd(st.spendCapChat))}" placeholder="${esc(T('Off'))}"></div>
        <div class="field"><label for="pr-day">${esc(T('Daily cap (USD)'))}</label><input type="number" id="pr-day" min="0" step="0.5" value="${esc(usd(st.spendCapDaily))}" placeholder="${esc(T('Off'))}"></div>
        <div class="field"><label for="pr-warn">${esc(T('Warn at (%)'))}</label><input type="number" id="pr-warn" min="10" max="100" step="5" value="${Math.round((st.spendWarnAt || 0.8) * 100)}"></div></div>
      <div class="help">${esc(T('Pauses the agent before the next model call when a cap is reached. Costs use the provider’s reported cost, or the prices above. Local models are free unless priced.'))}</div></div>
    <label class="check" style="margin-top:12px"><input type="checkbox" id="pr-warm" ${st.cacheWarmer ? 'checked' : ''}> <span><b>${esc(T('Prompt cache warmer'))}</b> ${esc(T('Send a tiny keepalive before the provider’s prompt cache expires, only when it saves money. On by default.'))}</span></label>
    <label class="check"><input type="checkbox" id="pr-gcache" ${st.geminiExplicitCache !== false ? 'checked' : ''}> <span><b>${esc(T('Gemini context cache'))}</b> ${esc(T('Keep the long start of a chat that does not change on Google’s servers for a few minutes, so the next requests cost less. Only when it saves money. On by default.'))}</span></label>
    <div class="modal-actions"><button class="btn" data-x="close">${esc(T('Cancel'))}</button><button class="btn primary" data-x="save">${esc(T('Save'))}</button></div>`, (el) => {
    el.querySelector('[data-x=close]').onclick = () => { closeModal(); ctx.back?.(); };
    el.querySelector('#pr-refresh').onclick = async (e) => {
      const b = e.currentTarget; b.disabled = true; el.querySelector('#pr-state').textContent = T('Updating…');
      const r = await api('/api/models-catalog/refresh', { method: 'POST', body: '{}' }).catch((err) => ({ ok: false, error: err.message }));
      if (r.ok) { toast(T('Model details updated ({0} models).', r.mergedModels)); await ctx.reloadModels(); }
      else toast(T('Could not update: {0}', r.error || ''), true);
      openPricesModal(ctx);
    };
    el.querySelector('[data-x=save]').onclick = async () => {
      const num = (id) => Math.max(0, Number(el.querySelector(id).value) || 0);
      await ctx.putSettings({ modelsCatalogSync: el.querySelector('#pr-sync').checked, spendCapChat: num('#pr-chat'), spendCapDaily: num('#pr-day'), spendWarnAt: Math.min(1, Math.max(0.1, num('#pr-warn') / 100 || 0.8)), cacheWarmer: el.querySelector('#pr-warm').checked, geminiExplicitCache: el.querySelector('#pr-gcache').checked });
      await ctx.reloadModels();
      closeModal(); ctx.back?.(); toast(T('Saved'));
    };
  });
}
