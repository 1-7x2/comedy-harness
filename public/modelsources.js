// Settings → Models & Keys: the model sources beside API keys (roadmap steps 17-19).
//   Model servers on this PC  LM Studio, llama.cpp, vLLM and Strata found on their usual ports, plus ones added by hand
//                             (lib/localengines.js; GET /api/local-engines, POST /api/local-engines/load|unload).
//                             A saved one can start with Comedy Harness, like Ollama (lib/serverstart.js; POST
//                             /api/local-engines/autostart|start), and any of them can be stopped (lib/serverstop.js;
//                             POST /api/local-engines/stop); Strata's saved profiles can be added before they run
//                             (GET /api/local-engines/strata).
//   Sign in to a provider     the user's own OAuth app, device code or browser (lib/provideroauth.js)
//   Prices & Spending         the models.dev catalog and spend caps
//   Check providers           one real turn per provider with a key (public/providercheck.js, roadmap Step 20)
// ctx: { api, esc, T, toast, confirmDialog, openModal, closeModal, getSettings, putSettings, refreshSettings, reloadModels, back, providers }

import { pickCheckModel, CHECK_LABELS } from '/providercheck.js';
import { num, dateLocale, inBrackets, shortTime, tl as Tl, tr } from '/i18n.js';
import { ctxText } from '/ctxtext.js';
import { windowTurn } from './windowturn.js';

const since = (secs) => (secs ? inBrackets(shortTime(secs, 'second') || `${secs}s`) : ''); // Starting… (12s)

const ic = (n) => `<svg class="ic sm" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const hostOf = (u) => { try { return new URL(u).host; } catch { return u; } };
const sameHost = (a, b) => {
  try {
    const x = new URL(a); const y = new URL(b);
    const h = (u) => (['localhost', '[::1]', '::1'].includes(u.hostname.toLowerCase()) ? '127.0.0.1' : u.hostname.toLowerCase());
    const p = (u) => u.port || (u.protocol === 'https:' ? '443' : '80');
    return h(x) === h(y) && p(x) === p(y);
  } catch { return hostOf(a) === hostOf(b); }
};
const KIND = { lmstudio: 'LM Studio', llamacpp: 'llama.cpp', vllm: 'vLLM', strata: 'Strata', 'openai-compat': 'OpenAI-Compatible' };

// ---------------------------------------------------------------- model servers on this PC
let localEnginePollTimer = 0;
export async function openLocalEnginesModal(ctx, { fresh = true } = {}) {
  const still = windowTurn();
  clearTimeout(localEnginePollTimer);
  const { api, esc, T, toast, openModal, closeModal } = ctx;
  const st = ctx.getSettings();
  let r;
  try { r = await api(`/api/local-engines${fresh ? '?force=1' : ''}`); } catch (e) { r = { engines: [], models: [], errors: { scan: e.message }, configured: [], scan: st.localEngineScan !== false }; }
  const custom = (st.localEngines || []);
  const confOf = (u) => (r.configured || []).find((t) => t.custom && sameHost(t.url, u));
  // "Start it when Comedy Harness opens", and the command it starts with once that is known.
  const autoLine = (id, conf) => `<label class="check le-auto"><input type="checkbox" data-le-auto="${esc(id)}" ${conf?.line && conf.autoStart ? 'checked' : ''}> <span>${esc(T('Start it when Comedy Harness opens'))}</span></label>${conf?.line ? `<div class="help mono notranslate le-line">${esc(conf.line)}</div>` : ''}`;
  const modelLine = (eng, m) => {
    const caps = ['vision', 'tools', 'think'].filter((c) => (c === 'tools' ? m.tools !== false : m[c])).map((c) => `<span class="badge ${c === 'think' ? 'thinking' : c}">${esc(Tl(c === 'think' ? 'thinking' : c))}</span>`).join(' ');
    const info = [ctxText(m.ctx, num), m.loaded === false ? T('not loaded') : eng.supportsLoadUnload ? T('loaded') : ''].filter(Boolean).join(' · ');
    const act = eng.supportsLoadUnload ? `<button class="btn small" data-le="${m.loaded === false ? 'load' : 'unload'}" data-engine="${esc(eng.id)}" data-model="${esc(m.id)}">${esc(T(m.loaded === false ? 'Load' : 'Unload'))}</button>` : '';
    return `<div class="sub-line le-model"><span class="t-name notranslate">${esc(m.name || m.id)}</span> ${caps}<span class="t-arg">${esc(info)}</span>${act}</div>`;
  };
  const engineRow = (eng, idx) => {
    // The app that runs it (when it isn't already the name), the engine inside it, and where: "llama.cpp · 127.0.0.1:8080".
    const core = KIND[eng.core] || KIND[eng.kind] || eng.kind;
    const where = [eng.app && eng.app !== eng.name ? eng.app : '', core !== eng.name ? core : '', hostOf(eng.url)].filter(Boolean).join(' · ');
    const n = (eng.models || []).length;
    const stop = `<button class="btn small" data-le-stop="${esc(eng.id)}" data-le-url="${esc(eng.url)}">${esc(T('Stop'))}</button>`;
    const remove = idx >= 0 ? `<button class="btn small" data-le-edit="${idx}">${esc(T('Edit'))}</button><button class="btn small danger" data-le-remove="${idx}">${esc(T('Remove'))}</button>` : '';
    return `<div class="model-row le-engine"><div class="grow"><div class="mr-name notranslate">${esc(eng.name)}</div>
      <div class="mr-info">${esc(where)} · ${esc(n === 1 ? T('1 model') : T('{0} models', n))}</div>
      ${n ? `<div class="sub-list le-models">${eng.models.map((m) => modelLine(eng, m)).join('')}</div>` : ''}${autoLine(eng.id, confOf(eng.url))}</div>${stop}${remove}</div>`;
  };
  const rows = [];
  for (const eng of r.engines || []) rows.push(engineRow(eng, custom.findIndex((c) => sameHost(c.url, eng.url))));
  custom.forEach((c, i) => {
    if ((r.engines || []).some((e) => sameHost(e.url, c.url))) return;
    const err = Object.entries(r.errors || {}).find(([id]) => (r.configured || []).some((t) => t.id === id && sameHost(t.url, c.url)))?.[1];
    const conf = confOf(c.url);
    const isStarting = Boolean(conf?.starting);
    const reason = conf?.startError || err || '';
    const stateHtml = isStarting
      ? `<span class="muted" data-le-starting="${esc(conf.id)}">${esc(T('Starting…'))}${since(conf.startingSecs)}</span>`
      : `<span style="color:var(--bad)">${esc(T('not running'))}${reason ? inBrackets(esc(tr(reason))) : ''}</span>`;
    const start = conf?.line
      ? (isStarting
        ? `<button class="btn small" data-le-stop="${esc(conf.id)}" data-le-url="${esc(c.url)}">${esc(T('Stop'))}</button>`
        : `<button class="btn small" data-le-start="${esc(conf.id)}" data-le-url="${esc(c.url)}">${esc(T('Start'))}</button>`)
      : '';
    rows.push(`<div class="model-row"><div class="grow"><div class="mr-name notranslate">${esc(c.name)}</div><div class="mr-info">${esc(hostOf(c.url))} · ${stateHtml}</div>${conf ? autoLine(conf.id, conf) : ''}</div>${start}<button class="btn small" data-le-edit="${i}">${esc(T('Edit'))}</button><button class="btn small danger" data-le-remove="${i}">${esc(T('Remove'))}</button></div>`);
  });
  if (!still()) return;
  openModal(`<h2>${esc(T('Model Servers on This PC'))}</h2>
    <p class="sub">${esc(T('Besides Ollama: LM Studio, llama.cpp and vLLM are found on their usual ports. Their models show up in the model picker and never leave this PC.'))} ${esc(T('Saved servers start by themselves when Comedy Harness opens, like Ollama.'))}</p>
    <label class="check"><input type="checkbox" id="le-scan" ${r.scan !== false ? 'checked' : ''}> <span>${esc(T('Look for LM Studio, llama.cpp and vLLM on their usual ports'))}</span></label>
    <div class="field" style="margin-top:12px"><label>${esc(T('Running Now'))}</label>${rows.join('') || `<p class="muted" style="margin:4px 0">${esc(T('None found. Start LM Studio’s server, llama-server or vLLM, then look again.'))}</p>`}</div>
    <div class="field" id="le-strata" style="margin-top:14px" hidden><label>${esc(T('Strata on This PC'))}</label><div id="le-strata-rows"></div></div>
    <div class="field" style="margin-top:14px"><label>${esc(T('Add a Server'))}</label>
      <div class="field-row"><input type="text" id="le-name" placeholder="${esc(T('Name'))}" autocomplete="off"><input type="url" id="le-url" class="mono notranslate" placeholder="http://127.0.0.1:5000/v1" spellcheck="false"></div>
      <input type="text" id="le-cmd" class="mono notranslate" style="margin-top:6px" placeholder="${esc(T('Start Command (optional)'))}: llama-server -m model.gguf --port 5000" spellcheck="false" autocomplete="off">
      <div class="help">${esc(T('Any server on this PC that speaks the OpenAI API. Addresses outside this PC aren’t used.'))}</div></div>
    <div class="modal-actions"><button class="btn" data-x="again">${ic('refresh')} ${esc(T('Look Again'))}</button><div class="spacer"></div><button class="btn" data-x="close">${esc(T('Close'))}</button><button class="btn primary" data-x="add">${esc(T('Add'))}</button></div>`, (el) => {
    const done = async () => { await ctx.reloadModels(); };
    const startingIds = (r.configured || []).filter((t) => t.starting).map((t) => t.id);
    el.querySelector('[data-x=close]').onclick = () => {
      clearTimeout(localEnginePollTimer);
      closeModal();
      ctx.back?.();
      if (startingIds.length) ctx.reloadModels().catch(() => {});
    };
    el.querySelector('[data-x=again]').onclick = () => openLocalEnginesModal(ctx);
    el.querySelector('#le-scan').onchange = async (e) => { await ctx.putSettings({ localEngineScan: e.target.checked }); await done(); openLocalEnginesModal(ctx); };
    // Starts a saved server that isn't running (the Start button, and right after one is added with a start).
    const startNow = async (body, name) => {
      try {
        const s = await api('/api/local-engines/start', { method: 'POST', body: JSON.stringify(body) });
        if (s.starting || !s.already) toast(T('Starting {0}…', name));
        return s;
      } catch (e) { toast(T(e.message), true); return null; }
    };
    el.querySelector('[data-x=add]').onclick = async () => {
      const name = el.querySelector('#le-name').value.trim(); const url = el.querySelector('#le-url').value.trim();
      const command = el.querySelector('#le-cmd').value.trim();
      if (!/^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?(\/|$)/i.test(url)) { toast(T('Use an address on this PC, like http://127.0.0.1:5000.'), true); return; }
      try { await ctx.putSettings({ localEngines: [...custom, { name: name || hostOf(url), url, ...(command ? { start: { command }, autoStart: true } : {}) }] }); } catch (e) { toast(e.message, true); return; }
      if (command) await startNow({ url }, name || hostOf(url));
      await done(); openLocalEnginesModal(ctx, { fresh: !command });
    };
    el.querySelectorAll('[data-le-auto]').forEach((b) => b.onchange = async () => {
      b.disabled = true;
      try { await api('/api/local-engines/autostart', { method: 'POST', body: JSON.stringify({ engine: b.dataset.leAuto, on: b.checked }) }); await ctx.refreshSettings?.(); }
      catch (e) { toast(T(e.message), true); } // lib/serverstart.js says why in the page's own (translated) words
      await done(); openLocalEnginesModal(ctx, { fresh: false });
    });
    el.querySelectorAll('[data-le-start]').forEach((b) => b.onclick = async () => {
      b.disabled = true; b.textContent = T('Starting…');
      const s = await startNow({ engine: b.dataset.leStart, url: b.dataset.leUrl }, (r.configured || []).find((t) => t.id === b.dataset.leStart)?.name || '');
      if (s?.already && !s.starting) await done();
      openLocalEnginesModal(ctx, { fresh: false });
    });
    // Stop one that runs or is starting (lib/serverstop.js). One that Comedy Harness can't start again is asked about first.
    el.querySelectorAll('[data-le-stop]').forEach((b) => b.onclick = async () => {
      const at = b.dataset.leUrl; const eng = (r.engines || []).find((x) => x.id === b.dataset.leStop); const conf = confOf(at);
      const name = eng?.name || conf?.name || hostOf(at);
      if (!conf?.line && !(await ctx.confirmDialog(T('Stop {0}?', name), T('Its models leave the memory, and chats that use them can’t answer. Comedy Harness doesn’t know how to start this server again, so you start it yourself.'), T('Stop')))) { openLocalEnginesModal(ctx, { fresh: false }); return; }
      clearTimeout(localEnginePollTimer);
      b.disabled = true; b.textContent = T('Stopping…');
      try {
        const s = await api('/api/local-engines/stop', { method: 'POST', body: JSON.stringify({ engine: b.dataset.leStop, url: at }) });
        if (s.ok) toast(T('Stopped {0}', name)); else toast(T(s.error, name, s.by), true);
      } catch (e) { toast(T(e.message), true); }
      await done(); openLocalEnginesModal(ctx);
    });
    // Strata's saved profiles (its command line answers in a second or more, so they come in after the dialog opens).
    api('/api/local-engines/strata').then((sp) => {
      const box = el.querySelector('#le-strata'); if (!box?.isConnected) return;
      // (one that is saved, or running now: its row above has "Start it when Comedy Harness opens")
      const todo = (sp.profiles || []).filter((p) => ![...custom, ...(r.engines || [])].some((c) => sameHost(c.url, p.url)));
      if (!todo.length) return;
      box.hidden = false;
      el.querySelector('#le-strata-rows').innerHTML = todo.map((p, i) => `<div class="model-row"><div class="grow"><div class="mr-name notranslate">${esc(p.id)}</div><div class="mr-info notranslate">${esc([p.model, hostOf(p.url)].filter(Boolean).join(' · '))}</div></div><button class="btn small" data-le-strata="${i}">${esc(T('Add'))}</button></div>`).join('');
      el.querySelectorAll('[data-le-strata]').forEach((b) => b.onclick = async () => {
        const p = todo[Number(b.dataset.leStrata)];
        b.disabled = true;
        await ctx.putSettings({ localEngines: [...custom, { name: `Strata · ${p.model || p.id}`, url: p.url, kind: 'strata', start: { strata: p.id }, autoStart: true }] });
        await startNow({ url: p.url }, p.model || p.id);
        openLocalEnginesModal(ctx, { fresh: false });
      });
    }).catch(() => {}); // (an extra: no Strata section when its command line doesn't answer)
    // While any local server is still starting (Strata, llama.cpp, vLLM, LM Studio…), poll until it comes up or reports an error.
    if (startingIds.length) {
      const isOpen = () => Boolean(el.querySelector('#le-scan')?.isConnected);
      const poll = async () => {
        if (!isOpen()) return;
        const now = await api('/api/local-engines?force=1&fast=1').catch(() => null);
        if (!isOpen()) return;
        if (!now) { localEnginePollTimer = setTimeout(poll, 2500); return; }
        const stillStarting = (now.configured || []).filter((t) => t.starting);
        const finished = startingIds.some((id) => !stillStarting.some((t) => t.id === id));
        if (finished || (now.engines || []).length !== (r.engines || []).length) {
          await done();
          if (isOpen()) openLocalEnginesModal(ctx, { fresh: true });
          return;
        }
        for (const t of stillStarting) {
          const span = el.querySelector(`[data-le-starting="${CSS.escape(t.id)}"]`);
          if (span) span.textContent = `${T('Starting…')}${since(t.startingSecs)}`;
        }
        localEnginePollTimer = setTimeout(poll, 2000);
      };
      localEnginePollTimer = setTimeout(poll, 2000);
    }
    // A saved server's name, address and start command. Its id stays, so the chats that use its models keep working.
    // (A Strata profile's start is the profile, not a command.)
    el.querySelectorAll('[data-le-edit]').forEach((b) => b.onclick = async () => {
      const i = Number(b.dataset.leEdit); const c = custom[i]; if (!c) return;
      let v = { name: c.name || '', url: c.url || '', command: c.start?.command || '' };
      for (;;) {
        v = await ctx.formDialog(T('Edit Server'), [{ key: 'name', label: T('Name'), value: v.name }, { key: 'url', label: T('Address'), value: v.url, required: true, placeholder: 'http://127.0.0.1:5000/v1' }, ...(c.start?.strata ? [] : [{ key: 'command', label: T('Start Command (optional)'), value: v.command, placeholder: 'llama-server -m model.gguf --port 5000' }])], T('Save'));
        if (!v) { openLocalEnginesModal(ctx, { fresh: false }); return; }
        if (/^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?(\/|$)/i.test(v.url.trim())) break;
        toast(T('Use an address on this PC, like http://127.0.0.1:5000.'), true);
      }
      const command = String(v.command || '').trim(); const next = { ...c, name: v.name.trim() || hostOf(v.url.trim()), url: v.url.trim() };
      if (!c.start?.strata) { if (command) { next.start = { command }; if (!c.start?.command) next.autoStart = true; } else { delete next.start; delete next.autoStart; } }
      try { await ctx.putSettings({ localEngines: custom.map((x, k) => (k === i ? next : x)) }); } catch (e) { toast(e.message, true); return; }
      await done(); openLocalEnginesModal(ctx);
    });
    el.querySelectorAll('[data-le-remove]').forEach((b) => b.onclick = async () => {
      const i = Number(b.dataset.leRemove);
      if (!(await ctx.confirmDialog(T('Remove {0}?', custom[i]?.name || custom[i]?.url || ''), T('Comedy Harness no longer looks for this server. The program and its models stay on this PC.'), T('Remove')))) { openLocalEnginesModal(ctx); return; }
      try { await ctx.putSettings({ localEngines: custom.filter((_, k) => k !== i) }); } catch (e) { toast(e.message, true); return; }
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

// ---------------------------------------------------------------- sign in to a provider (the user's own OAuth app)
let signInTimer = 0;
export async function openProviderSignInModal(ctx, { provider = '' } = {}) {
  const still = windowTurn();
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
    const state = s.signedIn ? `<span style="color:var(--ok)">${esc(T('Signed In'))}</span>${s.hasRefresh ? ` · ${esc(T('renews itself'))}` : ''}`
      : run?.status === 'waiting' ? (run.flow === 'device' ? `${esc(T('Enter the code {0} at', run.userCode))} ${/^https?:\/\//i.test(String(run.url || '')) ? `<a href="${esc(run.url)}" target="_blank" rel="noopener" class="notranslate">${esc(hostOf(run.url))}</a>` : `<span class="notranslate">${esc(hostOf(run.url))}</span>`}` : esc(T('Finish signing in in your browser…')))
        : run?.status === 'error' ? `<span style="color:var(--bad)">${esc(run.error)}</span>` : esc(T('Not Signed In'));
    return `<div class="model-row" data-si="${esc(id)}"><div class="grow"><div class="mr-name notranslate">${esc(name(id))}</div><div class="mr-info">${state}</div></div>
      ${s.signedIn ? `<button class="btn small" data-si-act="out">${esc(T('Sign Out'))}</button>` : s.configured ? `<button class="btn small primary" data-si-act="in">${esc(T('Sign In'))}</button>` : ''}
      <button class="btn small" data-si-act="edit">${esc(T('Edit'))}</button></div>`;
  }).join('');
  const f = (key, label, val, ph = '', type = 'text') => `<div class="field"><label for="si-${key}">${esc(T(label))}</label><input type="${type}" id="si-${key}" class="${type === 'password' ? '' : 'mono notranslate'}" value="${esc(val || '')}" placeholder="${esc(ph)}" autocomplete="off" spellcheck="false"></div>`;
  if (!still()) return;
  openModal(`<h2 data-si="1">${esc(T('Sign In to a Provider'))}</h2>
    <p class="sub">${esc(T('For providers that offer sign-in instead of (or besides) an API key. Comedy Harness has no OAuth app of its own: register one in the provider’s developer settings with the address below, then enter it here. The token is encrypted on this PC and used as that provider’s key.'))}</p>
    <div class="field"><label>${esc(T('Redirect Address for Your OAuth App'))}</label><input type="text" class="mono notranslate" readonly value="${esc(redirect)}" id="si-redirect"></div>
    ${rows ? `<div class="field"><label>${esc(T('Your Sign-Ins'))}</label>${rows}</div>` : ''}
    <div class="field" style="margin-top:14px"><label for="si-prov">${esc(T('Provider'))}</label><select id="si-prov">${ctx.providers.map((p) => `<option value="${esc(p.id)}" ${p.id === pick ? 'selected' : ''}>${esc(p.name)}${all[p.id]?.signedIn ? '  ✓' : ''}</option>`).join('')}</select></div>
    <div class="field-row">${f('clientId', 'Client ID', cur.clientId)}${f('clientSecret', 'Client Secret (optional)', '', cur.hasClientSecret ? T('Saved. Type to replace.') : '', 'password')}</div>
    ${f('authorizationEndpoint', 'Authorization URL (browser sign-in)', cur.authorizationEndpoint, 'https://…/authorize')}
    ${f('deviceAuthorizationEndpoint', 'Device Code URL (sign-in with a code)', cur.deviceAuthorizationEndpoint, 'https://…/device/code')}
    <div class="field-row">${f('tokenEndpoint', 'Token URL', cur.tokenEndpoint, 'https://…/token')}${f('scopes', 'Scopes', (cur.scopes || []).join(' '), 'openid offline_access')}</div>
    <div class="modal-actions">${apps[pick] ? `<button class="btn danger" data-x="remove">${esc(T('Remove This App'))}</button>` : ''}<div class="spacer"></div><button class="btn" data-x="close">${esc(T('Close'))}</button><button class="btn primary" data-x="save">${esc(T('Save App'))}</button></div>`, (el) => {
    el.querySelector('[data-x=close]').onclick = () => { clearTimeout(signInTimer); closeModal(); ctx.back?.(); };
    el.querySelector('#si-redirect').onclick = (e) => e.target.select();
    el.querySelector('#si-prov').onchange = (e) => openProviderSignInModal(ctx, { provider: e.target.value });
    const rm = el.querySelector('[data-x=remove]');
    if (rm) rm.onclick = async () => {
      if (!(await ctx.confirmDialog(T('Remove the OAuth app for {0}?', name(pick)), T('Its settings and any sign-in tokens are deleted from this PC.'), T('Remove')))) { openProviderSignInModal(ctx, { provider: pick }); return; }
      try { await api('/api/provider-oauth/config', { method: 'POST', body: JSON.stringify({ provider: pick, config: null }) }); } catch (e) { toast(e.message, true); return; }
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
        if (b.dataset.siAct === 'out') { await api('/api/provider-oauth/logout', { method: 'POST', body: JSON.stringify({ provider: id, revoke: true }) }); toast(T('Signed out of {0}', name(id))); await ctx.reloadModels(); }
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
export async function openPricesModal(ctx) {
  const still = windowTurn();
  const { api, esc, T, toast, openModal, closeModal } = ctx;
  const st = ctx.getSettings();
  const cat = await api('/api/models-catalog').catch(() => null);
  const when = cat?.syncedAt ? new Date(cat.syncedAt).toLocaleString(dateLocale()) : '';
  const usd = (v) => (Number(v) > 0 ? String(Number(v)) : '');
  if (!still()) return;
  openModal(`<h2>${esc(T('Prices & Spending'))}</h2>
    <label class="check"><input type="checkbox" id="pr-sync" ${st.modelsCatalogSync ? 'checked' : ''}> <span><b>${esc(T('Keep model details fresh from models.dev'))}</b> ${esc(T('Context windows, prices per million tokens and new models, checked once a day. Off: the list built into this version is used.'))}</span></label>
    <div class="aux-actions" style="margin:2px 0 0 26px;align-items:center"><span class="muted" style="font-size:12px;flex:1" id="pr-state">${esc(cat?.synced ? T('Updated {0} · {1} models', when, num(cat.models)) : T('Using the built-in list ({0} models)', num(cat?.models || 0)))}</span><button class="btn small" id="pr-refresh">${esc(T('Update Now'))}</button></div>
    <label class="check" style="margin-top:16px"><input type="checkbox" id="pr-compact" ${st.apiCompact400k !== false ? 'checked' : ''}> <span><b>${esc(T('Compact chats with API models at 400k tokens'))}</b> ${esc(T('Long chats fold their oldest messages into a summary at 400k tokens instead of at 80% of the model’s window, so each message sends less. Local models keep their own window.'))}</span></label>
    <div class="help pr-compact-warn${st.apiCompact400k !== false ? ' hidden' : ''}" id="pr-compact-warn">${esc(T('Off: a chat with a 1M-token model grows to about 800k tokens before it compacts, and every message sends all of it again. Your API bill can be much higher.'))}</div>
    <div class="field" style="margin-top:16px"><label>${esc(T('Spend Caps'))}</label>
      <div class="field-row"><div class="field"><label for="pr-chat">${esc(T('Per-Chat Cap (USD)'))}</label><input type="number" id="pr-chat" min="0" step="0.5" value="${esc(usd(st.spendCapChat))}" placeholder="${esc(T('Off'))}"></div>
        <div class="field"><label for="pr-day">${esc(T('Daily Cap (USD)'))}</label><input type="number" id="pr-day" min="0" step="0.5" value="${esc(usd(st.spendCapDaily))}" placeholder="${esc(T('Off'))}"></div>
        <div class="field"><label for="pr-warn">${esc(T('Warn At (%)'))}</label><input type="number" id="pr-warn" min="10" max="100" step="5" value="${Math.round((st.spendWarnAt || 0.8) * 100)}"></div></div>
      <div class="help">${esc(T('Pauses the agent before the next model call when a cap is reached. Costs use the provider’s reported cost, or the prices above. Local models are free unless priced.'))}</div></div>
    <div class="modal-actions"><button class="btn" data-x="close">${esc(T('Cancel'))}</button><button class="btn primary" data-x="save">${esc(T('Save'))}</button></div>`, (el) => {
    el.querySelector('[data-x=close]').onclick = () => { closeModal(); ctx.back?.(); };
    el.querySelector('#pr-compact').onchange = (e) => el.querySelector('#pr-compact-warn').classList.toggle('hidden', e.currentTarget.checked);
    el.querySelector('#pr-refresh').onclick = async (e) => {
      const b = e.currentTarget; b.disabled = true; el.querySelector('#pr-state').textContent = T('Updating…');
      const r = await api('/api/models-catalog/refresh', { method: 'POST', body: '{}' }).catch((err) => ({ ok: false, error: err.message }));
      if (r.ok) { toast(T('Model details updated ({0} models)', num(r.mergedModels))); await ctx.reloadModels(); }
      else toast(T('Couldn’t update: {0}', r.error || ''), true);
      if (el.isConnected) openPricesModal(ctx);
    };
    el.querySelector('[data-x=save]').onclick = async () => {
      const num = (id) => Math.max(0, Number(el.querySelector(id).value) || 0);
      try { await ctx.putSettings({ modelsCatalogSync: el.querySelector('#pr-sync').checked, apiCompact400k: el.querySelector('#pr-compact').checked, spendCapChat: num('#pr-chat'), spendCapDaily: num('#pr-day'), spendWarnAt: Math.min(1, Math.max(0.1, num('#pr-warn') / 100 || 0.8)) }); } catch (e) { toast(e.message, true); return; }
      await ctx.reloadModels();
      closeModal(); ctx.back?.(); toast(T('Saved'));
    };
  });
}

// ---------------------------------------------------------------- check providers (roadmap Step 20)
// One real two-step turn per provider with a key, through this page's own stream readers (ctx.checkProvider):
// streaming, a tool call, usage, the answer from the tool's result, cached tokens, thinking and cost.
// only: one provider (its own Check button in the list), checked as soon as the window opens.
export function openProviderCheckModal(ctx, { only = '' } = {}) {
  const { esc, T, openModal, closeModal } = ctx;
  const { keys = {}, oauthStatus = {} } = ctx.getSettings();
  const list = (ctx.providers || []).filter((p) => (keys[p.id] || oauthStatus[p.id]?.signedIn) && !p.local && (!only || p.id === only));
  const pick = (p) => pickCheckModel(p.id, p.models || []);
  const row = (p) => `<div class="pc-item" data-pc="${esc(p.id)}"><div class="model-row"><div class="grow"><div class="mr-name notranslate">${esc(p.name)}</div></div>
    <input type="text" class="pc-model notranslate" value="" placeholder="${esc(pick(p))}" aria-label="${esc(T('Model'))}" spellcheck="false"><span class="pc-state mr-info">${esc(T('Not checked yet'))}</span><button type="button" class="btn small" data-pc-run="${esc(p.id)}">${esc(T('Check'))}</button></div><div class="pc-rows" hidden></div></div>`;
  openModal(`<h2>${esc(T('Check Providers'))}</h2>
    <div class="help">${esc(T('Sends one real two-step turn to each provider with a key, as a chat would: a tool call, then an answer from the tool’s result. It checks streaming, tool calls, usage, cached tokens and cost, and costs a few thousand tokens per provider.'))}</div>
    ${list.length ? list.map(row).join('') : `<div class="help">${esc(T('No cloud provider has a key yet: add one in Settings → Models & Keys.'))}</div>`}
    <div class="modal-actions"><button class="btn" data-x="close">${esc(T('Close'))}</button>${list.length > 1 ? `<button class="btn primary" data-x="run">${esc(T('Check All'))}</button>` : ''}</div>`, (el) => {
    el.querySelector('[data-x=close]').onclick = () => { closeModal(); ctx.back?.(); };
    const buttons = () => el.querySelectorAll('[data-x=run], [data-pc-run]');
    const check = async (these) => {
      for (const b of buttons()) b.disabled = true;
      try {
        for (const p of these) {
          if (!el.isConnected) break;
          const box = el.querySelector(`[data-pc="${CSS.escape(p.id)}"]`);
          if (!box) continue;
          const st = box.querySelector('.pc-state'); const rows = box.querySelector('.pc-rows');
          st.className = 'pc-state mr-info'; st.textContent = T('Checking…');
          const r = await ctx.checkProvider(p.id, box.querySelector('.pc-model').value.trim() || pick(p));
          if (!el.isConnected) break;
          st.className = `pc-state mr-info ${r.ok ? 'ok' : 'bad'}`; st.textContent = T(r.ok ? 'Passed' : 'Failed');
          rows.hidden = false;
          rows.innerHTML = r.rows.map((x) => `<div class="sub-line"><span class="pc-mark ${x.ok === null ? 'info' : x.ok ? 'ok' : 'bad'}">${x.ok === null ? '·' : x.ok ? '✓' : '✗'}</span><span class="pc-label">${esc(T(CHECK_LABELS[x.key] || x.key))}</span><span class="pc-detail${x.tpl === '{0}' ? ' notranslate' : ''}" title="${esc(T(x.tpl, ...x.args))}">${esc(T(x.tpl, ...x.args))}</span></div>`).join('');
        }
      } finally {
        if (el.isConnected) for (const b of buttons()) b.disabled = false;
      }
    };
    const run = el.querySelector('[data-x=run]'); if (run) run.onclick = () => check(list);
    el.querySelectorAll('[data-pc-run]').forEach((b) => b.onclick = () => check(list.filter((p) => p.id === b.dataset.pcRun)));
    if (only && list.length) check(list);
  });
}
