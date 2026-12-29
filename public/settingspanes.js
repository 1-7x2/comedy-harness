// Settings sub-panes (Models & Keys provider form, Obsidian tab, Language picker, Settings search,
// Notifications state, GitHub CLI settings, IDE/ACP connection, OS Sandbox, Open CLI and Update All),
// moved out of public/app.js.
import { phoneFinds } from '/phone.js';
import { PROVIDERS, PROVIDER_MAP } from '/providers.js';
import { langInfo, sortedLangs, setLanguage, availablePacks, lang as uiLang, t as T, tr, num, dec, inBrackets, many, htmlLang } from '/i18n.js';
import { vaultLabels } from '/notes.js';
import { moreList } from '/morelist.js';
import { readSettings, findSettings } from '/settingsfind.js';
import { cursorLater } from '/bykeys.js';
import { openGhSetupModal } from '/gitpane.js';
import { webSearchHtml } from '/websearchset.js';
import { windowTurn } from './windowturn.js';

// Settings → Obsidian: where notes go, and a short tutorial with example requests (a click puts one in the message box).
export const NOTE_EXAMPLES = [
  'Make a note about how to care for tomato plants',
  'Create a note called Weekly Review in the Journal folder, tagged review',
  'Add “buy 6 ft stakes” to my Garden Plan note',
  'Add a section about pruning to my Tomato Care note',
  'Link Tomato Care and Garden Plan',
  'Search my notes for basil',
  'Summarize my Garden Plan note',
  'Save that answer as an Obsidian note',
];

// The update button beside the name: every installed plugin fetched again from its source, then REA and every allowed
// MCP server restarted with their tools listed again (updateAll in server.js; `comedy update` in the CLI). What would
// download (a plugin from Git/GitHub/npm/a link, a server whose start fetches its package) is asked first.

// Settings → General → Language: the languages this build has a dictionary for (public/i18n/), laid out like a
// system language list (three columns, the language's own name over its name in the app's language, a check on the
// one in use) with a search box. Choosing one translates the app at once and saves it; back() reopens Settings.
export function langName(l) {
  if (uiLang() === 'en') return l.english;
  try {
    const id = { 'zh-CN': 'zh-Hans' }[l.code] || l.code;
    const n = new Intl.DisplayNames([htmlLang()], { type: 'language' }).of(id);
    return n && n.toLowerCase() !== id.toLowerCase() ? n.charAt(0).toLocaleUpperCase(htmlLang()) + n.slice(1) : l.english;
  } catch { return l.english; }
}

// Settings → Permissions: the operating system sandbox (lib/sandbox.js): its state, setting up the Windows users and
// firewall rule (the UAC prompt is the user's), removing them, and a check that a command in it cannot read the home
// folder or a protected .env, cannot reach the internet with Internet Off, and leaves no folder access behind.
// The check's lines are worded here by their key (the server's own wording is English, for the CLI).
const SBX_CHECKS = {
  home: () => [T('Couldn’t read a file in your home folder.'), T('Could read a file in your home folder.')],
  protectedFile: () => [T('Couldn’t read a protected .env file.'), T('Could read a protected .env file.')],
  network: () => [T('Couldn’t reach the internet with Internet Off.'), T('Could reach the internet with Internet Off.')],
  aclClean: () => [T('Its folder access was all taken back afterwards.'), T('Some folder access was left behind afterwards.')],
};

export function createSettingsPanes({
  api, $, $$, esc, ic, getState, getProvider, setProvider, configuredProviders, providerName,
  CTX_STOPS, ctxStop, ctxLabel, cloudCache, loadModels, renderAll, renderStatus, toast, autosize,
  openModal, closeModal, confirmDialog, putSettings, openSettings, saveSettingsFrom,
  askNotifications, getSettingsTabs, mcpByWs, loadReaTools, gitCtx,
}) {
  function providerFormHtml(st) {
    const state = getState();
    const keyed = (id) => PROVIDERS.find((x) => x.id === id); // (cloud accounts and model servers have their own dialogs)
    const p = keyed(getProvider()) || keyed(configuredProviders()[0]?.id) || PROVIDERS[0];
    setProvider(p.id);
    const hint = st.keys?.[p.id];
    const base = st.providerUrls?.[p.id] || p.baseUrl;
    const holes = base.match(/\{[A-Z_]+\}/g);
    const saved = configuredProviders();
    const rows = saved.map((x) => {
      const n = state.models.cloud.filter((y) => y.provider === x.id).length;
      const err = state.models.errors[x.id];
      return `<div class="model-row" data-prov="${esc(x.id)}"><div class="grow"><div class="mr-name notranslate">${esc(x.name)}</div>
        <div class="mr-info">${esc(st.keys?.[x.id] ? T('key {0}', st.keys[x.id]) : st.oauthStatus?.[x.id]?.signedIn ? T('signed in') : T('no key'))} · ${esc(many(n, '1 model', '{0} models'))}${err ? ` · <span style="color:var(--bad)">${esc(err)}</span>` : ''}</div></div>
        <button class="btn small" data-pv="check">${esc(T('Check'))}</button><button class="btn small" data-pv="edit">Edit</button><button class="btn small danger" data-pv="remove">Remove</button></div>`;
    }).join('');
    return `
      <p class="sub">Add keys for as many providers as you like; their models show up in the model picker. Keys stay in this PC’s data folder, are only sent to that provider, and are never exported.</p>
      ${st.keyring && st.keyring.available === false && st.keyring.warning ? `<div class="sbx-note warn-note">${ic('alert', 'inl')} ${esc(st.keyring.warning)}</div>` : ''}
      <div class="field"><label>Provider</label><select id="s-prov">${PROVIDERS.map((x) => `<option value="${esc(x.id)}" ${x.id === p.id ? 'selected' : ''}>${esc(x.name)}${st.keys?.[x.id] ? '  ✓' : ''}</option>`).join('')}</select></div>
      <div class="field"><label>${esc(p.name)} API Key${p.keyOptional ? ' <span class="muted">(optional)</span>' : ''}</label>
        <input type="password" id="s-key" data-prov="${esc(p.id)}" placeholder="${hint ? `Saved (${esc(hint)}). Type to replace.` : 'Paste the key here'}" autocomplete="new-password">
        <div class="help">${esc(T(p.keyOptional ? 'Any server that speaks the OpenAI Chat Completions API: {0}.' : 'Get one at {0}.', p.keyUrl))}</div></div>
      <div class="field"><label>Base URL</label><input type="url" id="s-base" value="${esc(base)}" placeholder="${esc(p.baseUrl)}">
        <div class="help">${holes ? `<span style="color:var(--warn)">Replace ${esc(holes.join(' and '))} with your own value.</span> ` : ''}${p.wire === 'anthropic' ? 'Uses the Anthropic Messages API.' : p.wire === 'responses' ? 'Uses the OpenAI Responses API.' : 'Uses the OpenAI-compatible Chat Completions API.'}</div></div>
      <div class="field"><label>Extra Model IDs <span class="muted">(optional, comma-separated)</span></label><input type="text" id="s-extra" value="${esc((st.extraModels?.[p.id] || []).join(', '))}" placeholder="${p.discover === false || p.keyOptional ? 'e.g. the deployment or model names you use' : 'Only if a model is missing from the list'}"></div>
      <div style="display:flex;gap:8px;align-items:center"><button class="btn primary small" id="s-prov-save">${hint ? `Update ${esc(p.name)}` : `Add ${esc(p.name)}`}</button><span class="muted" id="s-prov-status" style="font-size:12.5px"></span></div>
      <div class="field" style="margin-top:18px"><label>Your Providers</label>${rows || '<p class="muted" style="margin:4px 0">None yet. Pick one above and paste its key.</p>'}</div>
      <div class="aux-actions ms-actions"><button type="button" class="btn small" id="s-ms-local">${ic('cpu')} ${esc(T('Model Servers on This PC…'))}</button><button type="button" class="btn small" id="s-ms-signin">${ic('lock')} ${esc(T('Sign In to a Provider…'))}</button><button type="button" class="btn small" id="s-ms-prices">${ic('weight')} ${esc(T('Prices & Spending…'))}</button><button type="button" class="btn small" id="s-ms-check">${ic('check')} ${esc(T('Check Providers…'))}</button></div>
      ${webSearchHtml(st, { esc, ic })}
      <div class="field" style="margin-top:18px"><label>Web Search Keys <span class="muted">(optional)</span></label>
        <div class="field-row"><input type="password" id="s-tavily" placeholder="${st.searchKeyHints?.tavily ? `Tavily: saved (${esc(st.searchKeyHints.tavily)})` : 'Tavily API Key'}" autocomplete="off"><input type="password" id="s-brave" placeholder="${st.searchKeyHints?.brave ? `Brave Search: saved (${esc(st.searchKeyHints.brave)})` : 'Brave Search API Key'}" autocomplete="off">
          <input type="password" id="s-exa" placeholder="${st.searchKeyHints?.exa ? esc(T('Exa: saved ({0})', st.searchKeyHints.exa)) : esc(T('Exa API Key'))}" autocomplete="off"><input type="password" id="s-kagi" placeholder="${st.searchKeyHints?.kagi ? esc(T('Kagi: saved ({0})', st.searchKeyHints.kagi)) : esc(T('Kagi API Key (Bot token)'))}" autocomplete="off">
          <input type="password" id="s-pplx" placeholder="${st.searchKeyHints?.perplexity ? esc(T('Perplexity: saved ({0})', st.searchKeyHints.perplexity)) : esc(T('Perplexity API Key'))}" autocomplete="off"><input type="url" id="s-searxng" class="mono notranslate" value="${esc(st.searxngUrl || '')}" placeholder="http://localhost:8080" title="${esc(T('SearXNG URL'))}" spellcheck="false"></div>
        <div class="help">Web search works without a key. With one, that service is asked first, and the search on this PC fills up what is missing. Free tiers at tavily.com and brave.com/search/api.<span> ${esc(T('SearXNG: your own instance (JSON format enabled), used first when set.'))}</span>${['tavily', 'brave', 'exa', 'kagi', 'perplexity'].some((k) => st.searchKeyHints?.[k]) ? ' <a href="#" id="s-search-clear">Remove Search Keys</a>' : ''}</div></div>
      <div class="field" style="margin-top:18px"><label>GitHub</label>
        <label class="check gh-check"><input type="checkbox" id="s-gh-cli" ${st.githubUseCli !== false ? 'checked' : ''}> <span>${esc(T('Use GitHub CLI (gh) by default'))} <span class="muted">${esc(T('(optional)'))}</span></span></label>
        <div class="help">${esc(T('Recommended: it signs in once for pull requests, issues, Actions, and git push and pull. Turn it off to use a personal access token or Git’s own credentials instead.'))}</div>
        <div class="aux-actions" id="s-gh-actions" style="margin:6px 0 4px;align-items:center"><span class="muted" style="font-size:12px;flex:1" id="s-gh-status">${esc(T('Checking GitHub CLI…'))}</span><button type="button" class="btn small" id="s-gh-guide">${esc(T('Setup Guide…'))}</button><button type="button" class="btn small" id="s-gh-recheck">${esc(T('Check Again'))}</button></div>
        <div id="s-gh-pat-wrap" style="margin-top:8px${st.githubUseCli !== false ? ';display:none' : ''}">
          <input type="password" id="s-gh-token" placeholder="${st.searchKeyHints?.github ? esc(T('GitHub token: saved ({0})', st.searchKeyHints.github)) : esc(T('GitHub Personal Access Token (optional)'))}" autocomplete="off">
          <div class="help">${esc(T('Used when GitHub CLI is off (or leave empty for public repos and Git’s own credentials).'))}${st.searchKeyHints?.github ? ` <a href="#" id="s-gh-clear">${esc(T('Remove GitHub Token'))}</a>` : ''}</div>
        </div>
      </div>
      <div class="field" style="margin-top:18px"><label>Ollama URL</label><input type="url" id="s-ollama" value="${esc(st.ollamaUrl)}"></div>
      ${ctxFieldHtml(st)}`;
  }
  // Laid out like Ollama's own Context length setting: icon, title and a line under it, then the slider with every
  // stop labelled under the thumb's position (style.css, "Settings → Context Length").
  function ctxFieldHtml(st) {
    const i = ctxStop(st.contextLength);
    return `<div class="field ctx-set">
        ${ic('gear', 'ctx-ic')}
        <label class="ctx-title" for="s-ctx">Context Length</label>
        <div class="ctx-desc">How much of a chat local models can remember and use when they answer.</div>
        <div class="ctx-slider">
          <input type="range" id="s-ctx" min="0" max="${CTX_STOPS.length - 1}" step="1" value="${i}" data-start="${i}" style="--p:${i / (CTX_STOPS.length - 1)}" aria-valuetext="${ctxLabel(CTX_STOPS[i])}">
          <div class="ctx-stops" style="--n:${CTX_STOPS.length - 1}" aria-hidden="true">${CTX_STOPS.map((v, k) => `<span style="--i:${k}"${k === i ? ' class="on"' : ''}>${ctxLabel(v)}</span>`).join('')}</div>
        </div>
        <div class="help">${esc(T('Where each chat’s window starts (Ollama’s {0}), never past what the model itself supports. It grows by itself as a chat gets longer, up to what fits on this PC for each model; set it higher to go past that. Bigger remembers more but uses more memory and is slower.', '\u0001')).replace('\u0001', '<code>num_ctx</code>')}</div>
        ${deviceHelp()}</div>`;
  }
  // What Ollama reported about this PC, and each local model's window here (lib/ollamactx.js).
  function deviceHelp() {
    const state = getState();
    const d = state.models.device;
    const how = (x) => (x.ctxBy === 'ollama' ? '{0}, Ollama’s own setting' : x.ctxWhere === 'gpu' ? '{0}, fits on the GPU' : x.ctxWhere === 'split' ? '{0}, too big to fit on the GPU with a long window: part runs on the CPU' : x.ctxWhere === 'cpu' ? '{0}, runs on the CPU' : '');
    const k = (n) => `${Math.round(n % 1000 === 0 ? n / 1000 : n / 1024)}k`; // 131,072 and 128,000 are both "128k"
    const rows = state.models.ollama.filter((x) => x.autoCtx).map((x) => `<li><code>${esc(x.name)}</code> ${esc(how(x) ? T(how(x), k(x.autoCtx)) : k(x.autoCtx))}${x.ctx ? ` <span class="muted">${esc(T('(model max {0})', k(x.ctx)))}</span>` : ''}</li>`).join('');
    if (!d && !rows) return '';
    const gpu = d?.gpus?.length ? T('{0}, {1} GiB', d.gpus.map((g) => g.name).join(' + '), dec(d.vramTotal / 2 ** 30)) : T('no GPU found');
    const src = d?.source === 'Ollama' ? T('as Ollama detected it') : d?.source === 'nvidia-smi' ? T('from nvidia-smi') : '';
    const own = d?.ollamaCtx ? ` ${T('Ollama’s own default here: {0}k (too small for agent work, so a bigger number in Ollama’s settings is followed, a smaller one isn’t).', Math.round(d.ollamaCtx / 1024))}` : '';
    return `<div class="help">${esc(T('This PC: {0}{1}, {2} GB RAM.{3}', gpu, src ? inBrackets(src) : '', num(Math.round((d?.ramTotal || 0) / 2 ** 30)), own))}</div>${rows ? `<ul class="help" style="margin:4px 0 0;padding-left:18px">${rows}</ul>` : ''}`;
  }
  // Builds the settings patch for the provider form; null when nothing changed. asked: Add was pressed. Custom needs no key,
  // so its own address alone is no provider yet: only looking at it, or saving something else, used to add one with "no key".
  function providerPatch(el, asked = false) {
    const keyEl = $('#s-key', el); if (!keyEl) return null;
    const id = keyEl.dataset.prov; const p = PROVIDER_MAP[id];
    const st = getState().settings;
    const key = keyEl.value.trim();
    const base = $('#s-base', el).value.trim().replace(/\/+$/, '');
    const extra = [...new Set($('#s-extra', el).value.split(/[,\s]+/).map((x) => x.trim()).filter(Boolean))];
    const urls = { ...(st.providerUrls || {}) };
    const extras = { ...(st.extraModels || {}) };
    if (extra.length) extras[id] = extra; else delete extras[id];
    if (base && (base !== p.baseUrl || (p.keyOptional && (asked || key || extra.length || urls[id])))) urls[id] = base; else delete urls[id];
    const patch = {};
    if (key) patch.apiKeys = { [id]: key };
    if (JSON.stringify(urls) !== JSON.stringify(st.providerUrls || {})) patch.providerUrls = urls;
    if (JSON.stringify(extras) !== JSON.stringify(st.extraModels || {})) patch.extraModels = extras;
    return Object.keys(patch).length ? { id, patch, key, base } : null;
  }
  // -> true: saved; false: not. The provider is asked about a new key first (lib/keycheck.js): one it refuses isn't saved.
  async function saveProvider(el, asked = false) {
    const state = getState();
    const r = providerPatch(el, asked);
    if (!r) return false;
    const p = PROVIDER_MAP[r.id]; const none = !r.key && !state.settings.keys?.[r.id];
    if (none && !p.keyOptional) { toast(`Paste a ${p.name} API key first.`, true); return false; }
    let seen = null;
    if (r.key || (none && asked)) {
      seen = await api('/api/llm/key-check', { method: 'POST', body: JSON.stringify({ provider: r.id, key: r.key, base: r.base }) });
      if (seen.state === 'shape') { toast(T('That isn’t an API key, so it wasn’t saved. A key is one long word without spaces.'), true); return false; }
      if (seen.state === 'refused') { toast(r.key ? T('{0} refused this key, so it wasn’t saved.', p.name) : `Paste a ${p.name} API key first.`, true); return false; }
      if (!r.key && seen.state !== 'ok' && !r.patch.extraModels) { toast(T('Nothing answers at {0}, so it wasn’t added. Start that server first.', r.base), true); return false; }
    }
    state.settings = await api('/api/settings', { method: 'PUT', body: JSON.stringify(r.patch) });
    cloudCache.delete(r.id);
    await loadModels();
    const n = state.models.cloud.filter((x) => x.provider === r.id).length;
    toast(state.models.errors[r.id] && !n ? `${p.name}: ${state.models.errors[r.id]}` : `${p.name} saved · ${n} model${n === 1 ? '' : 's'}`, !!(state.models.errors[r.id] && !n));
    if (r.key && seen.state === 'unknown') toast(T('The key for {0} is saved, but it couldn’t be checked.', p.name), true);
    return true;
  }
  async function removeProvider(id) {
    const state = getState();
    const st = state.settings;
    const urls = { ...(st.providerUrls || {}) }; delete urls[id];
    const extras = { ...(st.extraModels || {}) }; delete extras[id];
    try {
      state.settings = await api('/api/settings', { method: 'PUT', body: JSON.stringify({ apiKeys: { [id]: '' }, providerUrls: urls, extraModels: extras }) });
      cloudCache.delete(id);
      await loadModels();
      renderAll();
      toast(`${providerName(id)} removed`);
    } catch (e) { toast(e.message, true); }
  }
  function obsidianTabHtml(st) {
    return `<p class="sub">Let the AI write notes straight into your Obsidian vault: real Markdown with tags, a created date, [[links]] and callouts. It never writes outside the vault and never replaces a note without asking.</p>
      <div class="field"><label>Vault Folder</label><div style="display:flex;gap:8px"><input type="text" id="s-vault" value="${esc(st.obsidianVault || '')}" placeholder="The folder you opened in Obsidian"><button class="btn" data-browse="#s-vault" data-purpose="vault">Browse…</button></div>
        <div class="help" id="s-vault-status">${st.obsidianVault ? 'Checking…' : 'Not connected yet. A project can also have its own vault (Project Settings).'}</div>
        <div class="vault-known" id="s-vault-known" hidden></div></div>
      <h3 class="set-h">How to Use It</h3>
      <ol class="vault-steps">
        <li><b>Connect</b> your vault above: the folder you opened in Obsidian. It has a hidden <code>.obsidian</code> folder inside.</li>
        <li><b>Ask</b> in any chat, in your own words or with <code>/note</code>. You can name a folder, tags, or notes to link.</li>
        <li><b>Open</b> the result: each note gets a card with <b>Open in Obsidian</b> and <b>Show in Folder</b>.</li>
      </ol>
      <h3 class="set-h">Try Asking</h3>
      <div class="vault-examples">${NOTE_EXAMPLES.map((x) => `<button class="starter" data-example="${esc(x)}">${esc(x)}</button>`).join('')}</div>
      <p class="help">Works with every model, small local ones too: the app saves the file itself and the model only writes the text. If a note with that name already exists, you’re asked whether to add to it, keep both, or replace it.</p>`;
  }
  function mountObsidianTab(el) {
    const inp = $('#s-vault', el); const status = $('#s-vault-status', el); const known = $('#s-vault-known', el);
    const check = async () => {
      const dir = inp.value.trim();
      if (!dir) { status.textContent = 'Not connected yet. A project can also have its own vault (Project Settings).'; return; }
      try {
        const r = await api('/api/obsidian/check', { method: 'POST', body: JSON.stringify({ path: dir }) });
        if (!status.isConnected || inp.value.trim() !== dir) return;
        const v = r.vault;
        status.textContent = !v?.ok ? `${v?.error || 'That folder can’t be used.'}` : v.linked ? `Vault “${v.name}”, linked to your Obsidian app.`
          : `“${v.name}” isn’t in Obsidian’s vault list${v.isVault ? ' (it has a .obsidian folder, but Obsidian doesn’t have it open as a vault)' : ''}. Notes still work; to see them in Obsidian, open the folder there: “Open folder as vault”.`;
        status.classList.toggle('bad', !v?.ok);
      } catch { status.textContent = ''; }
    };
    inp.addEventListener('change', check); inp.addEventListener('input', () => { clearTimeout(inp._t); inp._t = setTimeout(check, 400); });
    check();
    // Every vault the Obsidian app has (its own vault list), one click to fill in.
    api(`/api/obsidian?scan=1&workspace=${encodeURIComponent(getState().current?.workspace || '')}`).catch(() => null).then((info) => {
      const list = vaultLabels((info?.found || info?.known || []).filter((v) => v.path.toLowerCase() !== inp.value.trim().toLowerCase()));
      if (!known.isConnected) return;
      if (!list.length) {
        if (info && info.installed === false && !inp.value.trim()) { known.innerHTML = '<span>Obsidian isn’t installed on this PC.</span><button class="btn small" data-open-url="https://obsidian.md/download">Download Page</button>'; known.hidden = false; known.onclick = (e) => { const b = e.target.closest('[data-open-url]'); if (b) window.open(b.dataset.openUrl, '_blank', 'noopener'); }; }
        return;
      }
      known.innerHTML = `<span>Vaults in Your Obsidian:</span>${moreList(list.map((v) => `<button class="btn small" data-vault-fill="${esc(v.path)}" data-tip="${esc(v.path)}">${esc(v.label)}</button>`), 6, 'vaults')}`;
      known.hidden = false;
      known.onclick = (e) => { const b = e.target.closest('[data-vault-fill]'); if (b) { inp.value = b.dataset.vaultFill; check(); } };
    });
    el.querySelector('.vault-examples').onclick = (e) => {
      const b = e.target.closest('[data-example]'); if (!b) return;
      const input = $('#input'); input.value = b.dataset.example; autosize(); closeModal(); input.focus();
    };
  }
  async function openLanguagePicker(back) {
    const still = windowTurn();
    const packs = await availablePacks();
    const cur = uiLang();
    const ready = sortedLangs().filter((l) => l.code === 'en' || packs[l.code]);
    const row = (l) => `<button class="lp-item${l.code === cur ? ' on' : ''}" data-lang="${l.code}" role="option" aria-selected="${l.code === cur}"><span class="lp-text"><span class="lp-native notranslate">${esc(l.native)}</span><span class="lp-sub notranslate">${esc(langName(l))}</span></span>${l.code === cur ? ic('tick') : ''}</button>`;
    const leave = () => { closeModal(); back?.(); };
    if (!still()) return;
    openModal(`<div class="lp-head"><h2>Choose Your Language</h2><button class="icon-btn" data-x="close" title="Close">${ic('x')}</button></div>
      <label class="lp-search">${ic('search')}<input type="search" id="lp-q" placeholder="Search Languages" autocomplete="off" spellcheck="false"></label>
      <div class="lp-grid" role="listbox" aria-label="Languages">${ready.map(row).join('')}<div class="lp-empty" hidden>No language matches that</div></div>`, (el) => {
      $('#modal').classList.add('lang-modal');
      const q = $('#lp-q', el);
      const items = $$('.lp-item', el);
      const norm = (x) => String(x || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      const visible = () => items.filter((b) => !b.hidden);
      q.addEventListener('input', () => {
        const v = norm(q.value.trim());
        for (const b of items) { const l = langInfo(b.dataset.lang); b.hidden = !!v && ![l.native, l.english, langName(l), l.code].some((x) => norm(x).includes(v)); }
        $('.lp-empty', el).hidden = visible().length > 0;
      });
      let picking = false;
      const choose = async (code) => {
        if (picking) return;
        if (code === uiLang()) return leave();
        picking = true;
        try {
          const got = await setLanguage(code);
          getState().settings = await api('/api/settings', { method: 'PUT', body: JSON.stringify({ language: got }) });
          renderAll(); renderStatus();
          leave();
        } catch (e) { toast(e.message, true); } finally { picking = false; }
      };
      for (const b of items) b.onclick = () => choose(b.dataset.lang);
      // Keys: Enter picks the first match, arrows move through the grid (three across), Esc closes.
      q.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { const f = visible()[0]; if (f) choose(f.dataset.lang); e.preventDefault(); }
        if (e.key === 'ArrowDown') { visible()[0]?.focus(); e.preventDefault(); }
      });
      $('.lp-grid', el).addEventListener('keydown', (e) => {
        const list = visible(); const i = list.indexOf(document.activeElement);
        const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 3, ArrowUp: -3 }[e.key];
        if (i < 0 || !step) return;
        e.preventDefault();
        if (i + step < 0) { q.focus(); return; }
        list[Math.min(list.length - 1, i + step)]?.focus();
      });
      el.querySelector('[data-x=close]').onclick = leave;
      setTimeout(() => el.querySelector('.lp-item.on')?.scrollIntoView({ block: 'center' }), 0);
    });
    $('#modal-backdrop').onclick = (e) => { if (e.target.id === 'modal-backdrop') leave(); };
  }
  // The browser version: whether the browser lets Comedy Harness notify, and a button that asks it.
  function mountNotifyState(el) {
    const out = $('#s-notify-state', el); if (!out || window.comedyDesktop?.notify || window.comedyPhone) return; // (a phone: Android asks, MainActivity.java)
    const draw = () => {
      const p = typeof Notification === 'undefined' ? 'none' : Notification.permission;
      out.innerHTML = p === 'granted' ? '' : p === 'default' ? `<button type="button" class="btn small" id="s-notify-ask">${esc(T('Allow Notifications'))}</button>` : esc(p === 'denied' ? T('Your browser blocks them: allow notifications for this page in its site settings.') : T('This browser has no notifications.'));
      const b = $('#s-notify-ask', out); if (b) b.onclick = async (e) => { e.preventDefault(); await askNotifications({ again: true }); if (out.isConnected) draw(); };
    };
    draw();
  }
  // The search box of Settings (public/settingsfind.js). What is found is listed in place of the page (which keeps what you
  // typed in it); a click saves the page like its tabs do, goes to the setting's page and lights it up.
  function mountSettingsSearch(el, tab, body, find) {
    const SETTINGS_TABS = getSettingsTabs();
    const input = $('#s-find', el); const found = $('#s-found', el); const page = $('#s-body', el);
    let list = null; let hits = [];
    const all = () => {
      if (list) return list;
      list = SETTINGS_TABS.flatMap(([k]) => { const root = document.createElement('div'); root.innerHTML = k === 'models' ? providerFormHtml(getState().settings) : body[k] || ''; return readSettings(root, k, T); });
      list.push(...PROVIDERS.map((p) => ({ tab: 'models', id: 's-prov', provider: p.id, title: p.name, help: T('API key and base URL'), more: p.id })));
      return list;
    };
    const tabName = (k) => T(SETTINGS_TABS.find(([x]) => x === k)?.[1] || k);
    const draw = () => {
      const q = input.value.trim(); found.classList.toggle('hidden', !q); page.hidden = !!q; if (!q) return;
      hits = findSettings(phoneFinds(all()), q, tabName);
      found.innerHTML = hits.length ? moreList(hits.map((h, i) => `<button type="button" class="set-hit" data-hit="${i}"><b${h.provider ? ' class="notranslate"' : ''}>${esc(h.title)}</b><small>${esc([tabName(h.tab), h.help.length > 130 ? `${h.help.slice(0, 130).replace(/\s+\S*$/, '')}…` : h.help].filter(Boolean).join(' · '))}</small></button>`), 12) : `<p class="empty-note">${esc(T('No matching settings'))}</p>`;
    };
    input.oninput = draw;
    input.onkeydown = (e) => {
      if (e.key === 'Enter') { e.preventDefault(); $('[data-hit]', found)?.click(); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); $('[data-hit]', found)?.focus(); }
      else if (e.key === 'Escape' && input.value) { e.preventDefault(); e.stopPropagation(); input.value = ''; draw(); }
    };
    found.onkeydown = (e) => { const b = e.target.closest('[data-hit]'); const next = b && { ArrowDown: b.nextElementSibling, ArrowUp: b.previousElementSibling || input }[e.key]; if (next) { e.preventDefault(); next.focus(); } };
    found.onclick = async (e) => {
      const h = hits[+(e.target.closest('[data-hit]')?.dataset.hit ?? -1)]; if (!h) return;
      await saveSettingsFrom(el, tab, true); if (h.provider) setProvider(h.provider); openSettings(h.tab, h);
    };
    if (!find) return;
    const target = find.id ? $(`#${CSS.escape(find.id)}`, el) : $$(`input[name="${CSS.escape(find.name || '')}"]`, el).find((x) => x.value === find.value); if (!target) return;
    const row = target.closest('label.check, .field') || target;
    requestAnimationFrame(() => { row.scrollIntoView({ block: 'center' }); row.classList.add('set-here'); cursorLater(() => target.isConnected && target.focus({ preventScroll: true }), 120); setTimeout(() => row.classList.remove('set-here'), 2600); }); // (after the window's own first focus)
  }
  // The terminal CLI opens in its own console window and works on the same chats and settings as this app.
  async function openCli() {
    try {
      await api('/api/open-cli', { method: 'POST', body: JSON.stringify({ workspace: getState().current?.workspace || '' }) });
      toast('Terminal CLI opened in a new window');
    } catch (e) { toast(`Couldn’t open the CLI: ${e.message}`, true); }
  }
  async function updateEverything() {
    const btn = $('#update-all');
    if (btn.classList.contains('busy')) return;
    const s = getState().current;
    const ws = s && !s.noFolder ? s.workspace || '' : '';
    let plan;
    try { plan = await api(`/api/update-all?workspace=${encodeURIComponent(ws)}`); } catch (e) { toast(e.message, true); return; }
    const tools = plan.codeTools || []; // Settings → Code Intelligence: the language servers, formatters, CodeGraph and RTK
    if (!plan.plugins.length && !plan.mcp.length && !plan.rea && !tools.length) { toast(T('No MCP servers or plugins to update.')); return; }
    const lookups = plan.lookups || []; // MCP servers (and REA) that look for a newer version: npx, uvx, docker, global npm…
    const why = [plan.downloads.length ? T('Updating {0} downloads them again from the internet.', plan.downloads.join(', ')) : '',
      lookups.length ? T('MCP servers ({0}) look for newer versions and download them.', lookups.join(', ')) : '',
      tools.length ? T('Code intelligence ({0}) looks for newer versions and downloads them.', tools.map((t) => t.name).join(', ')) : ''].filter(Boolean).join(' ');
    const downloads = why ? await confirmDialog(T('Download updates?'), why, T('Download'), T('Skip Those')) : false;
    btn.classList.add('busy');
    toast(T('Updating MCP servers, plugins and code intelligence…'));
    try {
      const r = await api('/api/update-all', { method: 'POST', body: JSON.stringify({ workspace: ws, downloads }) });
      // Four kinds of answer: updated (old → new version), already the newest (or runs online), only restarted (a program
      // on this PC with no version to look up), and not updated (why).
      const all = [...(r.rea ? [{ name: 'REA', ...r.rea }] : []), ...r.mcp, ...(r.codeTools || []), ...r.plugins];
      const named = (x) => (x.version && x.from && x.version !== x.from ? `${x.name} ${x.from} → ${x.version}` : x.version && !x.from ? `${x.name} ${x.version}` : x.name);
      const current = (x) => (x.version && !x.online ? `${x.name} ${x.version}` : x.name);
      const done = all.filter((x) => x.ok && !x.upToDate && !x.online && !x.restarted).map(named);
      const same = all.filter((x) => x.ok && (x.upToDate || x.online)).map(current);
      const restarted = all.filter((x) => x.ok && x.restarted).map((x) => x.name);
      const bad = all.filter((x) => !x.ok).map((x) => `${x.name}${inBrackets(tr(String(x.error || '')).slice(0, 120))}`);
      if (!done.length && !bad.length && same.length) toast(T('Everything is already up to date: {0}', same.join(', ')));
      else {
        if (done.length) toast(T('Updated: {0}', done.join(', ')));
        if (same.length) toast(T('Already up to date: {0}', same.join(', ')));
      }
      if (restarted.length) toast(T('Restarted (programs on this PC, nothing to look up): {0}', restarted.join(', ')));
      if (bad.length) toast(T('Not updated: {0}', bad.join(', ')), true);
      mcpByWs.clear(); // the next turn lists the tools again
      if (r.rea) loadReaTools();
    } catch (e) { toast(e.message, true); }
    finally { btn.classList.remove('busy'); }
  }
  // Settings → Models & Keys: GitHub CLI status, setup tutorial launcher, and optional fallback PAT toggle.
  function mountGitHubSettings(el) {
    const statusEl = $('#s-gh-status', el);
    const cliBox = $('#s-gh-cli', el);
    const patWrap = $('#s-gh-pat-wrap', el);
    const guideBtn = $('#s-gh-guide', el);
    const recheckBtn = $('#s-gh-recheck', el);
    const clearGh = $('#s-gh-clear', el);
    if (!statusEl) return;
    let lastAuth = null; let seq = 0;
    const syncPatVis = () => { if (patWrap && cliBox) patWrap.style.display = cliBox.checked ? 'none' : ''; };
    if (cliBox) cliBox.onchange = syncPatVis;
    if (clearGh) clearGh.onclick = async (e) => { e.preventDefault(); try { await putSettings({ searchKeys: { github: '' } }); openSettings('models'); toast(T('GitHub token removed')); } catch (err) { toast(err.message, true); } };
    const refresh = async (force = false) => {
      const mine = ++seq;
      statusEl.textContent = T('Checking GitHub CLI…');
      const r = await api(`/api/github/status${force ? '?refresh=1' : ''}`).catch((e) => ({ error: e.message }));
      if (mine !== seq || !statusEl.isConnected) return;
      if (r?.error || !r?.auth) { statusEl.textContent = r?.error || T('Couldn’t check GitHub CLI'); return; }
      const a = r.auth; lastAuth = a;
      if (a.ghAuthenticated) {
        statusEl.textContent = a.login
          ? T('Signed in as {0} via gh CLI', `@${a.login}`) + (a.ghVersion ? ` (gh ${a.ghVersion})` : '')
          : T('Signed in via gh CLI') + (a.ghVersion ? ` (gh ${a.ghVersion})` : '');
      } else if (a.ghInstalled) {
        statusEl.textContent = T('GitHub CLI is installed, not signed in yet.') + (a.ghVersion ? ` (gh ${a.ghVersion})` : '');
      } else {
        statusEl.textContent = T('GitHub CLI (gh) isn’t installed yet.');
      }
    };
    if (recheckBtn) recheckBtn.onclick = () => refresh(true);
    if (guideBtn) guideBtn.onclick = async () => {
      await saveSettingsFrom(el, 'models', true);
      openGhSetupModal(gitCtx(getState().current), lastAuth?.setupGuide || null, { onDone: () => openSettings('models') });
    };
    refresh(false);
  }
  // Settings → General: the IDEs on this PC that can use Comedy Harness as their ACP agent (lib/ideconnect.js, lib/acp.js).
  // Connect / Disconnect writes Comedy Harness into (or out of) that IDE's own settings, with a backup the first time.
  // A VS Code-family editor needs the ACP Client extension first, an Obsidian vault the Agent Client plugin: downloads,
  // so they're asked every time. The list is drawn into whichever Settings page is open when an answer comes (the
  // confirm dialog reopens Settings), the newest answer wins, and a row stays busy until its install or connect is done.
  const ideUi = { busy: new Map(), at: 0 };
  function mountIdeSettings(el) {
    if (!el.querySelector('#s-ide-list')) return;
    // T3 Code watches its settings file and picks the change up by itself; Windsurf and Obsidian read theirs at start.
    const restartNote = (t) => (t.family === 'windsurf' || t.family === 'obsidian' ? ` ${T('Restart {0} to see Comedy Harness in it.', t.family === 'obsidian' ? 'Obsidian' : t.name)}` : '');
    // The confirm dialog took the modal: Settings comes back with this list in view (after openModal's own focus).
    const backToList = () => { openSettings('general'); setTimeout(() => document.querySelector('#s-ide-list')?.scrollIntoView({ block: 'center' }), 80); };
    const show = (r, at = Date.now()) => {
      if (at < ideUi.at) return;
      ideUi.at = at;
      draw(r);
    };
    const run = async (t, path, body, busyLabel) => {
      ideUi.busy.set(t.id, busyLabel);
      show(ideUi.last);
      const x = await api(path, { method: 'POST', body: JSON.stringify(body) }).catch((e) => ({ error: e.message }));
      ideUi.busy.delete(t.id);
      if (x.targets) show(x); else show(ideUi.last);
      if (x.error || x.ok === false) { toast(x.error || x.message, true); return null; }
      return x;
    };
    const draw = (r) => {
      const box = document.querySelector('#s-ide-list');
      if (!box) return;
      if (r?.targets) ideUi.last = r;
      if (r?.spec?.error || r?.error) { box.innerHTML = `<span class="muted">${esc(r.spec?.error || r.error)}</span>`; return; }
      if (!r?.targets?.length) { box.innerHTML = `<span class="muted">${esc(T('No IDE that can connect was found on this PC.'))}</span>`; return; }
      box.innerHTML = r.targets.map((t) => {
        const needs = t.needsExtension && !t.extensionInstalled;
        const label = t.upToDate ? T('Connected') : t.registered ? T('Connected to an older path') : needs ? (t.family === 'obsidian' ? T('Needs the Agent Client plugin') : T('Needs the ACP Client extension')) : T('Not Connected');
        const busy = ideUi.busy.get(t.id);
        const canInstall = t.family === 'obsidian' || (t.family === 'vscode' && t.cli);
        const btn = busy ? `<button class="btn small" disabled>${esc(busy)}</button>`
          : t.registered ? `${t.upToDate ? '' : `<button class="btn small" data-ide="on" data-id="${esc(t.id)}">${esc(T('Update'))}</button>`}<button class="btn small" data-ide="off" data-id="${esc(t.id)}">${esc(T('Disconnect'))}</button>`
            : needs ? (canInstall ? `<button class="btn small" data-ide="ext" data-id="${esc(t.id)}">${esc(t.family === 'obsidian' ? T('Install Plugin…') : T('Install Extension…'))}</button>` : '')
              : `<button class="btn small" data-ide="on" data-id="${esc(t.id)}">${esc(T('Connect'))}</button>`;
        return `<div class="ide-row"><span class="ide-dot${t.upToDate ? ' on' : ''}"></span><span class="ide-name notranslate">${esc(t.name)}</span><span class="muted ide-state">${esc(label)}</span>${btn}</div>`;
      }).join('');
      box.querySelectorAll('[data-ide]').forEach((b) => b.onclick = async () => {
        const t = r.targets.find((x) => x.id === b.dataset.id);
        if (!t) return;
        if (b.dataset.ide === 'ext') {
          const obs = t.family === 'obsidian';
          const ok = obs
            ? await confirmDialog(T('Install the Agent Client plugin?'), T('{0} needs the “Agent Client” community plugin (by RAIT-09) to talk to Comedy Harness. This downloads it from GitHub (about 1 MB) into this vault, turns it on, then connects.', t.name), T('Download and Install'), T('Cancel'))
            : await confirmDialog(T('Install the ACP Client extension?'), T('{0} needs the “ACP Client” extension (formulahendry.acp-client) to talk to Comedy Harness. This downloads it from the editor’s extension marketplace (a small download), then connects.', t.name), T('Download and Install'), T('Cancel'));
          backToList();
          if (!ok) return;
          toast(obs ? T('Installing the Agent Client plugin in {0}…', t.name) : T('Installing the extension in {0}…', t.name));
          const x = await run(t, '/api/ide/extension', { id: t.id }, T('Installing…'));
          if (!x) return;
          toast(`${T('Connected to {0}', t.name)}${restartNote(t)}${obs && x.restrictedMode ? ` ${T('When Obsidian asks whether you trust this vault’s author, trust it so the plugin can run.')}` : ''}`);
          return;
        }
        const off = b.dataset.ide === 'off';
        const x = await run(t, '/api/ide/connect', { id: t.id, remove: off }, off ? T('Disconnecting…') : T('Connecting…'));
        if (!x) return;
        toast(off ? T('Disconnected from {0}', t.name) : `${T('Connected to {0}', t.name)}${restartNote(t)}`);
      });
    };
    const asked = Date.now();
    api('/api/ide').then((r) => show(r, asked)).catch(() => show({ error: T('Couldn’t look for IDEs') }, asked));
    const test = el.querySelector('#s-ide-test');
    if (test) test.onclick = async () => {
      const out = el.querySelector('#s-ide-test-out');
      test.disabled = true; out.textContent = T('Starting the agent the way an IDE does…');
      const r = await api('/api/ide/test', { method: 'POST' }).catch((e) => ({ ok: false, error: e.message }));
      if (!out.isConnected) return;
      test.disabled = false;
      out.textContent = r.ok ? T('It answers (ACP version {0}).', r.protocolVersion) : T('It didn’t answer: {0}', r.error || '');
    };
  }
  function mountSandbox(el) {
    const box = el.querySelector('#s-sbx-actions');
    if (!box) return;
    let lastTest = null; // the newest check's results, shown under the buttons until the section is drawn anew
    const show = async () => {
      const st = await api('/api/sandbox/status').catch(() => null);
      if (!st || !box.isConnected) return;
      const win = st.platform === 'win32';
      const line = !win ? (st.ready ? T('{0} is installed.', st.kind) : T('{0} isn’t installed on this PC.', st.kind))
        : !st.installed ? T('The Windows sandbox users aren’t set up yet.')
          : st.helperReady === false ? T('.NET Framework 4 (csc.exe) wasn’t found, so the sandbox’s helper program can’t be built.')
            : !st.hasPassword ? T('The sandbox users exist, but this copy of Comedy Harness has no password for them. Set up again to give them new ones.')
            : st.needsUpgrade ? T('Ready, but set up by an older version: Windows Firewall doesn’t block its network yet. Set up again to add the firewall rule and the Internet On user.')
              : !st.network ? T('Ready, but Windows Firewall is turned off, so its network isn’t blocked.')
                : T('Ready. Windows Firewall blocks its internet when Internet is Off or Allowed Sites Only.');
      // What changes when it is on, said before anyone ticks it.
      const note = el.querySelector('#s-sbx-note');
      const points = win
        ? [T('Commands run as a separate Windows user (ComedySandbox, or ComedySandboxNet when Internet is On), started directly by a small helper program. Stopping a command stops everything it started.'),
          T('The first command in a project gives that user access to the project folder. Comedy Harness takes it back when it closes.'),
          T('In PowerShell the project shows as the drive ComedyWork:\\.'),
          T('Internet Off: every connection is blocked, even from programs that ignore proxy settings. Allowed Sites Only: only the sites on your list, through Comedy Harness’s local proxy. Internet On: not blocked.'),
          T('Connections to this PC itself (localhost) aren’t blocked: Windows Firewall doesn’t filter them.')]
        : [T('Commands can’t see your home folder (only toolchains such as nvm or cargo), so caches and settings kept there (npm, git) aren’t used.'), T('With Internet set to Off, commands have no network either.')];
      const results = lastTest?.checks ? `<ul class="sbx-checks">${Object.entries(lastTest.checks).filter(([k]) => SBX_CHECKS[k]).map(([k, c]) => `<li class="${c.ok ? 'ok' : 'bad'}">${ic(c.ok ? 'check' : 'x', 'sm')}<span>${esc(SBX_CHECKS[k]()[c.ok ? 0 : 1])}</span></li>`).join('')}</ul>` : '';
      if (note) note.innerHTML = `${results}<b>${esc(T('When it is on, in the Sandbox preset:'))}</b><ul>${points.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>`;
      const setupBtn = win && (!st.ready || st.needsUpgrade) && st.helperReady !== false ? `<button class="btn small" data-sbx="install">${esc(st.installed ? T('Set Up Again (administrator)') : T('Set Up (administrator)'))}</button>` : '';
      box.innerHTML = `<span class="muted" style="font-size:12px;flex:1 1 100%">${esc(line)}</span>${setupBtn}${win && st.installed ? `<button class="btn small" data-sbx="cleanup" title="${esc(T('The sandbox user keeps access to each project folder it worked in. This takes it back from all of them; it is given again the next time a command runs there.'))}">${esc(T('Clean Up Sandbox Folder Permissions'))}</button><button class="btn small" data-sbx="uninstall">${esc(T('Remove'))}</button>` : ''}${st.ready ? `<button class="btn small" data-sbx="test">${esc(T('Test'))}</button>` : ''}`;
      box.querySelectorAll('[data-sbx]').forEach((b) => b.onclick = async () => {
        const k = b.dataset.sbx;
        if (k === 'install' || k === 'uninstall') {
          const ok = k === 'install'
            ? await confirmDialog(T('Set up the Windows sandbox users?'), T('Windows asks once for administrator rights (its UAC prompt) to create two local users with few rights and random passwords that only this app can read (ComedySandbox, and ComedySandboxNet for Internet On), and a Windows Firewall rule that blocks ComedySandbox’s internet. Commands in the Sandbox preset then run as those users.'), T('Set Up'))
            : await confirmDialog(T('Remove the sandbox users?'), T('Windows asks for administrator rights to delete the ComedySandbox and ComedySandboxNet users, their files and the firewall rule. The OS sandbox is turned off.'), T('Remove'));
          openSettings('permissions');
          if (!ok) return;
        }
        b.disabled = true;
        if (k === 'cleanup') {
          const r = await api('/api/sandbox/cleanup', { method: 'POST', body: JSON.stringify({ all: true }) }).catch((err) => ({ ok: false, errors: [err.message] }));
          const n = r.cleaned?.length || 0;
          toast(r.errors?.length ? T('Some folders couldn’t be cleaned: {0}', r.errors[0]) : n ? T(n === 1 ? 'The sandbox user no longer has access to {0} folder.' : 'The sandbox user no longer has access to {0} folders.', n) : T('The sandbox user has no folder access to take back.'), !!r.errors?.length);
          show(); return;
        }
        if (k === 'test') {
          b.textContent = T('Testing…');
          const r = await api('/api/sandbox/test', { method: 'POST', body: '{}' }).catch((err) => ({ ok: false, output: err.message }));
          lastTest = r;
          const failed = Object.entries(r.checks || {}).find(([key, c]) => !c.ok && SBX_CHECKS[key]);
          toast(r.ok ? T('The sandbox works: every check passed.') : T('The sandbox check failed: {0}', failed ? SBX_CHECKS[failed[0]]()[1] : String(r.output || '').split('\n').filter(Boolean).pop() || ''), !r.ok);
        } else {
          toast(T('Waiting for Windows (answer its administrator prompt)…'));
          const r = await api(`/api/sandbox/${k}`, { method: 'POST', body: '{}' }).catch((err) => ({ ok: false, log: err.message }));
          // Setting it up is the choice to use it: the server switches it on (and Remove off); the box follows.
          const on = r.ok && k === 'install';
          toast(on ? T('Set up and switched on for the Sandbox preset.') : r.ok ? T('Done') : r.log === 'cancelled' ? T('Cancelled') : T('It didn’t work: {0}', r.log || ''), !r.ok);
          if (r.ok) { getState().settings.osSandbox = on; const c = document.querySelector('#s-os-sbx'); if (c) c.checked = on; }
          if (document.querySelector('#s-sbx-actions')) openSettings('permissions');
          return;
        }
        show();
      });
    };
    show();
  }

  return {
    providerFormHtml, ctxFieldHtml, deviceHelp, providerPatch, saveProvider, removeProvider,
    obsidianTabHtml, mountObsidianTab, openLanguagePicker,
    mountNotifyState, mountSettingsSearch, openCli, updateEverything,
    mountGitHubSettings, mountIdeSettings, mountSandbox,
  };
}
