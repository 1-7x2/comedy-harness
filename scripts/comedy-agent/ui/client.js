// Frontend logic for the ComedyAgent Model Switcher & Control App.
// Strictly DOM-safe (textContent everywhere, zero innerHTML with dynamic data).
(() => {
  'use strict';

  const state = {
    view: 'models',
    role: 'default',
    search: '',
    osGuide: 'windows',
    data: null,
    strataInfo: null,
    prs: [],
    setup: null,
    eventSource: null,
    lastSummary: '',
    keyInfo: null, // the providers a key can be saved for (/api/keys)
    openProviders: new Set(), // cloud providers whose models are shown in the list
  };

  const $ = (id) => document.getElementById(id);

  // Desktop feel: disable default browser context menu outside text inputs.
  document.addEventListener('contextmenu', (e) => {
    const tag = (e.target && e.target.tagName || '').toLowerCase();
    if (tag !== 'input' && tag !== 'textarea' && tag !== 'pre' && tag !== 'code') {
      e.preventDefault();
    }
  });

  function toast(msg, bad = false) {
    const root = $('toast-root');
    const el = document.createElement('div');
    el.className = `toast${bad ? ' bad' : ''}`;
    el.textContent = msg;
    root.appendChild(el);
    setTimeout(() => el.remove(), 3800);
  }

  async function api(url, opts = {}) {
    const method = (opts.method || 'GET').toUpperCase();
    const headers = { ...(opts.headers || {}) };
    if (method !== 'GET' && method !== 'HEAD') {
      headers['X-Comedy-Agent'] = '1';
      if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
    }
    const res = await fetch(url, {
      method,
      headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
    const json = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }));
    if (!res.ok || json.ok === false) {
      throw new Error(json.error || `HTTP ${res.status}`);
    }
    return json;
  }

  function fmtBytes(bytes) {
    const n = Number(bytes) || 0;
    if (n <= 0) return '';
    const gb = n / (1024 ** 3);
    if (gb >= 1) return `${gb.toFixed(1)} GB`;
    return `${Math.round(n / (1024 ** 2))} MB`;
  }

  function fmtCtx(n) {
    const num = Number(n) || 0;
    if (!num) return '';
    for (const [unit, thousands, binary] of [['B', 1e9, 1024 ** 3], ['M', 1e6, 1024 ** 2], ['K', 1000, 1024]]) { // the app’s rule (public/ctxtext.js)
      const v = num / (num % 1000 === 0 ? thousands : binary);
      if (v >= 0.999) return `${unit === 'K' ? Math.round(v) : Number(v.toFixed(1))}${unit} ctx`;
    }
    return `${num} ctx`;
  }

  function formatModelLabel(modelName) {
    if (!modelName) return '';
    const u = state.data?.config?.usernames?.[modelName];
    return u ? `@${u} (${modelName})` : modelName;
  }

  function activeModelForRole(role) {
    const cfg = state.data?.config;
    if (!cfg) return '';
    if (role === 'default') return cfg.models.default || state.data?.resolved?.reviewer?.model || '';
    return cfg.models[role] || '';
  }

  function effectiveModelForRole(role) {
    const cfg = state.data?.config;
    if (!cfg) return '';
    if (role === 'default') return cfg.models.default || state.data?.resolved?.reviewer?.model || '';
    return cfg.models[role] || cfg.models.default || state.data?.resolved?.[role]?.model || '';
  }

  function setToggle(btn, on) {
    if (!btn) return;
    btn.textContent = on ? 'On' : 'Off';
    btn.classList.toggle('on', Boolean(on));
    btn.setAttribute('aria-pressed', String(Boolean(on)));
  }

  function showConfirm(title, message) {
    return new Promise((resolve) => {
      $('modal-title').textContent = title;
      $('modal-body').textContent = message;
      $('modal-backdrop').classList.remove('hidden');
      const done = (val) => {
        $('modal-backdrop').classList.add('hidden');
        $('modal-confirm').onclick = null;
        $('modal-cancel').onclick = null;
        resolve(val);
      };
      $('modal-confirm').onclick = () => done(true);
      $('modal-cancel').onclick = () => done(false);
    });
  }

  // Merges live Ollama + live Strata models with any saved offline Strata profiles so you can see, rename, or wake them.
  function combinedModels() {
    const live = state.data?.models || [];
    const seen = new Set(live.map((m) => m.name));
    const extra = [];
    const profiles = state.strataInfo?.profiles || [];
    for (const p of profiles) {
      if (!p.model) continue;
      const full = `strata/${p.model}`;
      if (seen.has(full)) continue;
      seen.add(full);
      extra.push({
        name: full,
        server: 'strata',
        offline: true,
        profileId: p.id,
        profileUrl: p.url,
        loaded: false,
        capabilities: ['completion', 'tools'],
      });
    }
    return [...live, ...extra];
  }

  // A cloud provider can have hundreds of models: only the ones a role uses count and show by themselves.
  const usedByRole = (m) => Object.values(state.data?.config?.models || {}).includes(m.name);
  const shownByDefault = (m) => m.server !== 'cloud' || usedByRole(m);

  function renderSidebar() {
    const d = state.data;
    if (!d) return;
    const all = combinedModels().filter(shownByDefault);
    $('nav-model-count').textContent = String(all.length);
    const dot = $('ollama-dot');
    dot.className = `dot ${d.ollama.ok ? 'ok' : 'bad'}`;
    $('ollama-status').textContent = d.ollama.ok
      ? `Ollama ${d.ollama.version ? `v${d.ollama.version}` : 'Online'}`
      : 'Ollama Offline';
    $('ollama-url-label').textContent = d.config.ollamaUrl.replace(/^https?:\/\//, '');
    const st = d.strata || {};
    $('strata-dot').className = `dot ${st.ok ? 'ok' : ''}`;
    $('strata-status').textContent = !d.config.strataUrl
      ? 'Strata: off'
      : st.ok
        ? `Strata · ${st.count} model${st.count === 1 ? '' : 's'}`
        : 'Strata: stopped';
    $('strata-status').title = d.config.strataUrl ? `Strata at ${d.config.strataUrl}` : 'No Strata address in Settings';

    const canWake = Boolean(d.config.strataUrl && !st.ok && (state.strataInfo?.cliFound || state.strataInfo?.background?.installed || st.start?.task));
    $('btn-sidebar-wake-strata').classList.toggle('hidden', !canWake);
    $('btn-models-wake-strata').classList.toggle('hidden', !canWake);

    const roles = ['reviewer', 'verifier', 'fixer'].map(effectiveModelForRole).filter(Boolean);
    const inCloud = roles.filter((m) => m.startsWith('cloud/')).length;
    $('where-tag').textContent = !inCloud ? 'LOCAL' : inCloud === roles.length ? 'CLOUD' : 'LOCAL + CLOUD';

    const effRev = effectiveModelForRole('reviewer');
    const uname = effRev ? (d.config.usernames?.[effRev] || '') : '';
    $('sidebar-active-model').textContent = uname ? `@${uname}` : (effRev || 'None installed');
    $('sidebar-active-model').title = effRev || 'No model selected';
  }

  function renderRoleBanner() {
    const d = state.data;
    if (!d) return;
    const role = state.role;
    const explicit = d.config.models[role] || '';
    const effective = effectiveModelForRole(role);
    const banner = $('role-banner-text');
    const clearBtn = $('btn-clear-role');

    if (role === 'default') {
      banner.textContent = explicit
        ? `Default model for all roles: ${formatModelLabel(explicit)}`
        : (effective ? `Auto-picked model: ${formatModelLabel(effective)} (click any model below to pin it)` : 'No models found.');
      clearBtn.classList.add('hidden');
    } else {
      const label = role === 'reviewer' ? 'Reviewer' : role === 'verifier' ? 'Second-Check Verifier' : 'Auto-Fix / Agent';
      if (explicit) {
        banner.textContent = `${label} override: ${formatModelLabel(explicit)}`;
        clearBtn.classList.remove('hidden');
      } else {
        banner.textContent = `${label} inherits Default (${formatModelLabel(effective) || 'none'}). Click a model below to override just this role.`;
        clearBtn.classList.add('hidden');
      }
    }
  }

  function renderQuickBar() {
    const cfg = state.data?.config;
    if (!cfg) return;
    document.querySelectorAll('#quick-mode-group .seg').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.mode === cfg.reviewMode);
    });
    setToggle($('quick-autofix'), cfg.autoFix);
  }

  function renderModels() {
    const list = $('model-list');
    list.textContent = '';
    const d = state.data;
    if (!d) return;

    const all = combinedModels();

    if (!d.ollama.ok && !all.length) {
      const empty = document.createElement('div');
      empty.className = 'empty-card';
      const h = document.createElement('strong');
      h.textContent = `Cannot reach Ollama at ${d.config.ollamaUrl}`;
      const p = document.createElement('div');
      p.className = 'muted';
      p.textContent = d.ollama.error || 'Start Ollama (or Strata) on your PC, then press Refresh.';
      const retry = document.createElement('button');
      retry.className = 'btn primary';
      retry.textContent = 'Retry Connection';
      retry.onclick = () => refreshAll();
      empty.append(h, p, retry);
      list.appendChild(empty);
      return;
    }

    const q = state.search.trim().toLowerCase().replace(/^@/, '');
    const providers = d.cloud || [];
    const hasKey = (m) => providers.some((p) => p.name === m.provider && p.hasKey);
    // A model typed by its full name (an Azure deployment, one its provider doesn't list) can be picked too.
    const typed = /^cloud\/([a-z0-9-]+)\/(\S+)$/.exec(state.search.trim());
    if (typed && providers.some((p) => p.id === typed[1]) && !all.some((m) => m.name === typed[0])) {
      all.push({ name: typed[0], server: 'cloud', provider: providers.find((p) => p.id === typed[1]).name, remoteName: typed[2], label: 'Typed by hand: not in the provider\'s list', capabilities: [] });
    }
    const matches = all.filter((m) => {
      if (!q) return shownByDefault(m);
      return m.name.toLowerCase().includes(q)
        || (m.provider || '').toLowerCase().includes(q)
        || (m.label || '').toLowerCase().includes(q)
        || String(d.config.usernames?.[m.name] || '').toLowerCase().includes(q)
        || (m.family || '').toLowerCase().includes(q)
        || (m.profileId || '').toLowerCase().includes(q)
        || (m.capabilities || []).some((c) => c.toLowerCase().includes(q));
    });
    const MOST = 150;
    const cloudHits = matches.filter((m) => !shownByDefault(m));
    const filtered = [...matches.filter(shownByDefault), ...cloudHits.slice(0, MOST)];

    // Loaded models float to the top, then live models, then offline Strata profiles.
    const sorted = [...filtered].sort((a, b) => Number(b.loaded) - Number(a.loaded) || Number(a.server === 'cloud') - Number(b.server === 'cloud') || Number(Boolean(a.offline)) - Number(Boolean(b.offline)) || a.name.localeCompare(b.name));

    if (!sorted.length && (q || !providers.length)) {
      const empty = document.createElement('div');
      empty.className = 'empty-card';
      const h = document.createElement('strong');
      h.textContent = all.length ? 'No models match your filter' : 'No models installed on Ollama or Strata yet';
      const p = document.createElement('div');
      p.className = 'muted';
      p.textContent = all.length
        ? 'Clear the search box to see all models.'
        : 'Pull a model in your terminal (e.g. ollama pull gemma4:e4b) or save a Strata profile, then click Refresh.';
      empty.append(h, p);
      list.appendChild(empty);
      return;
    }

    const active = effectiveModelForRole(state.role);
    const explicit = activeModelForRole(state.role);

    const addCard = (m) => {
      const isSelected = m.name === active;
      const card = document.createElement('div');
      card.className = `model-card${isSelected ? ' selected' : ''}`;
      card.setAttribute('role', 'option');
      card.setAttribute('aria-selected', String(isSelected));
      card.onclick = () => selectModel(m.name, { wake: Boolean(m.offline) });

      const main = document.createElement('div');
      main.className = 'model-main';

      const titleRow = document.createElement('div');
      titleRow.className = 'model-title-row';

      const nameEl = document.createElement('span');
      nameEl.className = 'model-name';
      nameEl.textContent = m.server === 'cloud' ? m.remoteName : m.name;
      nameEl.title = m.name;
      titleRow.appendChild(nameEl);

      if (isSelected) {
        const b = document.createElement('span');
        b.className = 'badge active';
        b.textContent = explicit ? 'Selected' : 'Auto';
        titleRow.appendChild(b);
      }
      if (m.loaded) {
        const b = document.createElement('span');
        b.className = 'badge loaded';
        b.textContent = m.sizeVram ? `In VRAM (${fmtBytes(m.sizeVram)})` : 'Loaded';
        titleRow.appendChild(b);
      } else if (m.offline) {
        const b = document.createElement('span');
        b.className = 'badge stopped';
        b.textContent = 'Stopped (saved profile)';
        titleRow.appendChild(b);
      }
      for (const cap of (m.capabilities || [])) {
        if (cap === 'completion') continue;
        const b = document.createElement('span');
        b.className = 'badge cap';
        b.textContent = cap;
        titleRow.appendChild(b);
      }
      if (m.server === 'strata' || m.server === 'cloud') {
        const b = document.createElement('span');
        b.className = 'badge server';
        b.textContent = m.server === 'cloud' ? m.provider : 'Strata';
        titleRow.appendChild(b);
      }

      const meta = document.createElement('div');
      meta.className = 'model-meta';
      const parts = m.offline
        ? [`Profile: ${m.profileId}`, m.profileUrl, 'Click Use Model to select & wake Strata']
        : [m.label, m.parameterSize, m.quantization, fmtBytes(m.size), fmtCtx(m.contextLength), m.family, m.server === 'cloud' && hasKey(m) ? 'Billed to your key' : ''];
      meta.textContent = parts.filter(Boolean).join('  •  ');

      const uname = d.config.usernames?.[m.name] || '';
      if (uname) {
        const b = document.createElement('span');
        b.className = 'badge user';
        b.textContent = `@${uname}`;
        b.title = 'Click to rename — GitHub shows this username instead of the raw model name';
        b.onclick = (e) => {
          e.stopPropagation();
          editUsername(main, meta, m.name, uname);
        };
        titleRow.appendChild(b);
      }

      main.append(titleRow, meta);

      const actions = document.createElement('div');
      actions.className = 'card-actions';

      if (m.offline) {
        const wakeBtn = document.createElement('button');
        wakeBtn.className = 'btn sm';
        wakeBtn.textContent = 'Wake';
        wakeBtn.title = `Start Strata profile ${m.profileId} in the background`;
        wakeBtn.onclick = (e) => {
          e.stopPropagation();
          wakeStrataNow(m.profileId);
        };
        actions.appendChild(wakeBtn);
      }

      const nameBtn = document.createElement('button');
      nameBtn.className = 'btn sm';
      nameBtn.textContent = uname ? '@ Rename' : '@ Username';
      nameBtn.title = 'Set the username GitHub displays instead of this model name';
      nameBtn.onclick = (e) => {
        e.stopPropagation();
        editUsername(main, meta, m.name, uname);
      };

      const btn = document.createElement('button');
      btn.className = `btn sm${isSelected ? ' primary' : ''}`;
      btn.textContent = isSelected ? 'Active' : 'Use Model';
      btn.onclick = (e) => {
        e.stopPropagation();
        selectModel(m.name, { wake: Boolean(m.offline) });
      };

      actions.append(nameBtn, btn);
      card.append(main, actions);
      list.appendChild(card);
    };
    const addNote = (text) => {
      const p = document.createElement('div');
      p.className = 'muted small-note';
      p.textContent = text;
      list.appendChild(p);
    };
    sorted.forEach(addCard);
    if (q) {
      if (cloudHits.length > MOST) addNote(`${cloudHits.length - MOST} more cloud models match: type more of the name.`);
      return;
    }

    // Each provider with a saved key: one row that shows or hides its models.
    for (const p of providers) {
      const rest = all.filter((m) => m.server === 'cloud' && m.providerId === p.id && !usedByRole(m));
      const open = state.openProviders.has(p.id);
      const row = document.createElement('button');
      row.className = 'provider-row';
      row.setAttribute('aria-expanded', String(open));
      const name = document.createElement('strong');
      name.textContent = p.name;
      const info = document.createElement('span');
      info.className = 'muted';
      info.textContent = p.error || `${rest.length} model${rest.length === 1 ? '' : 's'}`;
      const act = document.createElement('span');
      act.className = 'provider-act';
      act.textContent = open ? 'Hide' : 'Show';
      row.append(name, info, act);
      row.onclick = () => {
        if (open) state.openProviders.delete(p.id); else state.openProviders.add(p.id);
        renderModels();
      };
      list.appendChild(row);
      if (!open) continue;
      rest.slice(0, MOST).forEach(addCard);
      if (rest.length > MOST) addNote(`${rest.length - MOST} more: search for the one you want.`);
      addNote(`A model that isn't listed: type cloud/${p.id}/ and its name in the search box.`);
    }
  }

  // ---- API keys (Settings)
  const chosenProvider = () => (state.keyInfo?.providers || []).find((p) => p.id === $('key-provider').value) || null;
  function renderKeyForm() {
    const p = chosenProvider();
    if (!p) return;
    const saved = (state.data?.cloud || []).find((c) => c.id === p.id);
    $('key-url-field').classList.toggle('hidden', !p.needsUrl);
    $('key-value-label').textContent = p.keyOptional ? 'API key (empty if the server needs none)' : 'API key';
    const note = $('key-note');
    note.textContent = '';
    if (saved) note.append(`${p.name} already has a ${saved.hasKey ? `key${saved.hint ? ` ending in ${saved.hint}` : ''}` : 'saved address'}: saving again replaces it. `);
    if (/^[\w.-]+\.[a-z]{2,}(?:\/[\w./-]*)?$/i.test(p.keyUrl)) {
      const a = document.createElement('a');
      a.href = `https://${p.keyUrl}`; a.target = '_blank'; a.rel = 'noopener noreferrer';
      a.textContent = p.keyUrl;
      note.append('Get a key at ', a, '.');
    } else if (p.keyUrl) note.append(`For: ${p.keyUrl}`);
  }
  function renderKeys() {
    const saved = state.data?.cloud || [];
    $('keys-count-badge').textContent = `${saved.length} saved`;
    $('key-protection').textContent = state.keyInfo?.protection || '';
    const list = $('keys-list');
    list.textContent = '';
    for (const c of saved) {
      const row = document.createElement('div');
      row.className = 'username-row';
      const main = document.createElement('div');
      main.className = 'username-row-main';
      const name = document.createElement('span');
      name.className = 'username-model';
      name.textContent = c.name;
      const hint = document.createElement('span');
      hint.className = 'badge';
      hint.textContent = c.hasKey ? `•••• ${c.hint}` : 'No key';
      const info = document.createElement('span');
      info.className = 'muted small-note';
      info.textContent = c.error || `${c.count} model${c.count === 1 ? '' : 's'}`;
      main.append(name, hint, info);
      const del = document.createElement('button');
      del.className = 'btn sm ghost';
      del.textContent = 'Remove';
      del.onclick = async () => {
        const ok = await showConfirm(`Remove the ${c.name} key?`, `ComedyAgent forgets the key, and roles that use a ${c.name} model go back to automatic. The key itself stays valid: delete it at ${c.name} to switch it off for good.`);
        if (!ok) return;
        try {
          const res = await api('/api/keys/remove', { method: 'POST', body: { provider: c.id } });
          await refreshAll(false);
          toast(`${c.name} key removed${res.cleared?.length ? `. Back to automatic: ${res.cleared.join(', ')}` : ''}`);
        } catch (err) { toast(err.message, true); }
      };
      row.append(main, del);
      list.appendChild(row);
    }
    renderKeyForm();
  }
  async function loadKeyInfo() {
    try {
      state.keyInfo = await api('/api/keys');
      const sel = $('key-provider');
      sel.textContent = '';
      for (const p of state.keyInfo.providers) {
        const opt = document.createElement('option');
        opt.value = p.id;
        opt.textContent = p.name;
        sel.appendChild(opt);
      }
      $('key-url').value = chosenProvider()?.baseUrl || '';
      renderKeys();
    } catch (err) { toast(`Could not load the providers: ${err.message}`, true); }
  }
  async function saveProviderKey() {
    const p = chosenProvider();
    if (!p) return;
    const btn = $('btn-save-key');
    btn.disabled = true; btn.textContent = 'Checking...';
    try {
      const res = await api('/api/keys', { method: 'POST', body: { provider: p.id, key: $('key-value').value, baseUrl: $('key-url').value } });
      $('key-value').value = '';
      await refreshAll(false);
      toast(res.note || `${p.name} key saved: ${res.count} models are in the list under Models`);
    } catch (err) {
      toast(err.message, true);
    } finally {
      btn.disabled = false; btn.textContent = 'Save & Check';
    }
  }

  function renderReviewMeta() {
    const d = state.data;
    if (!d) return;
    const revModel = effectiveModelForRole('reviewer') || 'none';
    const verModel = effectiveModelForRole('verifier') || revModel;
    const meta = $('review-active-meta');
    meta.textContent = `Mode: ${d.config.reviewMode}  •  Reviewer: ${formatModelLabel(revModel)}  •  Verifier: ${formatModelLabel(verModel)}`;
    const target = $('pr-select').value;
    $('btn-run-post').disabled = target === 'local' || Boolean(d.jobRunning);
  }

  function renderUsernamesSection() {
    const d = state.data;
    if (!d) return;
    const usernames = d.config.usernames || {};
    const entries = Object.entries(usernames).sort((a, b) => a[0].localeCompare(b[0]));
    $('usernames-count-badge').textContent = `${entries.length} saved`;

    // Populate model datalist with all live models, saved Strata profiles, and configured role models
    const dl = $('known-models-datalist');
    dl.textContent = '';
    const known = new Set();
    for (const m of combinedModels()) if (shownByDefault(m)) known.add(m.name);
    for (const v of Object.values(d.config.models || {})) if (v) known.add(v);
    for (const k of Object.keys(usernames)) known.add(k);
    for (const name of [...known].sort()) {
      const opt = document.createElement('option');
      opt.value = name;
      dl.appendChild(opt);
    }

    const list = $('usernames-list');
    list.textContent = '';
    if (!entries.length) {
      const p = document.createElement('div');
      p.className = 'muted small-note';
      p.textContent = 'No model usernames set yet. Pick any model above (or click "@ Username" on a model card) to hide raw model names on GitHub.';
      list.appendChild(p);
      return;
    }

    for (const [model, uname] of entries) {
      const row = document.createElement('div');
      row.className = 'username-row';

      const main = document.createElement('div');
      main.className = 'username-row-main';
      const mEl = document.createElement('span');
      mEl.className = 'username-model';
      mEl.textContent = model;
      const badge = document.createElement('span');
      badge.className = 'badge user';
      badge.textContent = `@${uname}`;
      badge.title = 'Click to rename';
      badge.onclick = () => {
        $('uname-add-model').value = model;
        $('uname-add-value').value = uname;
        $('uname-add-value').focus();
        $('uname-add-value').select();
      };
      main.append(mEl, badge);

      const actions = document.createElement('div');
      actions.className = 'btn-row';
      const renameBtn = document.createElement('button');
      renameBtn.className = 'btn sm';
      renameBtn.textContent = 'Edit';
      renameBtn.onclick = () => {
        $('uname-add-model').value = model;
        $('uname-add-value').value = uname;
        $('uname-add-value').focus();
        $('uname-add-value').select();
      };
      const delBtn = document.createElement('button');
      delBtn.className = 'btn sm ghost';
      delBtn.textContent = 'Remove';
      delBtn.onclick = async () => {
        try {
          await api('/api/username', { method: 'POST', body: { model, username: '' } });
          await refreshState();
          toast(`Removed username for ${model}`);
        } catch (err) {
          toast(err.message, true);
        }
      };
      actions.append(renameBtn, delBtn);
      row.append(main, actions);
      list.appendChild(row);
    }
  }

  function renderStrataControls() {
    const d = state.data;
    if (!d) return;
    const info = state.strataInfo;
    const bg = info?.background;
    const running = Boolean(d.strata?.ok || info?.running);

    // Populate Strata profile select
    const sel = $('cfg-strata-profile');
    const savedProfile = d.config.strataProfile || '';
    sel.textContent = '';
    const autoOpt = document.createElement('option');
    autoOpt.value = '';
    autoOpt.textContent = 'Auto-detect profile matching port';
    sel.appendChild(autoOpt);
    const profiles = info?.profiles || [];
    const seenIds = new Set();
    for (const p of profiles) {
      seenIds.add(p.id);
      const opt = document.createElement('option');
      opt.value = p.id;
      opt.textContent = `${p.id}${p.model ? ` (${p.model})` : ''}${p.url ? ` — ${p.url}` : ''}`;
      sel.appendChild(opt);
    }
    if (savedProfile && !seenIds.has(savedProfile)) {
      const opt = document.createElement('option');
      opt.value = savedProfile;
      opt.textContent = `${savedProfile} (saved)`;
      sel.appendChild(opt);
    }
    sel.value = savedProfile;

    // Settings Strata background status row
    const dot = $('settings-strata-bg-dot');
    const title = $('settings-strata-bg-title');
    const detail = $('settings-strata-bg-detail');
    if (!d.config.strataUrl) {
      dot.className = 'dot';
      title.textContent = 'Strata disabled';
      detail.textContent = 'Enter a Strata server URL above to enable Strata support.';
    } else if (!info) {
      dot.className = `dot ${running ? 'ok' : ''}`;
      title.textContent = running ? 'Strata is running' : 'Checking Strata background status...';
      detail.textContent = d.config.strataUrl;
    } else {
      dot.className = `dot ${running ? 'ok' : (bg?.installed ? 'ok' : '')}`;
      const bgLabel = bg?.installed
        ? `${bg.name} (${bg.atLogon ? 'auto-starts after reboot + wake on demand' : bg.state})`
        : 'Background auto-start not installed yet';
      title.textContent = running ? `Strata Running · ${bg?.installed ? 'Auto-Start Ready' : 'Manual'}` : `Strata Stopped · ${bg?.installed ? 'Auto-Start Ready' : 'Not Installed'}`;
      detail.textContent = `${bgLabel}${bg?.profile ? ` • profile: ${bg.profile}` : ''}${!info.cliFound ? ' • Strata CLI not detected' : ''}`;
    }

    $('btn-strata-stop').classList.toggle('hidden', !running);
    $('btn-strata-bg-remove').classList.toggle('hidden', !bg?.installed);
    $('btn-strata-wake').textContent = running ? 'Running' : 'Wake Now';
    $('btn-strata-wake').disabled = running || !d.config.strataUrl;
    $('btn-strata-bg-install').textContent = bg?.installed ? 'Update Auto-Start' : 'Setup Auto-Start';

    // Explanatory note
    const start = d.strata?.start;
    $('strata-start-note').textContent = !d.config.strataUrl
      ? 'Strata is turned off (URL is blank).'
      : d.config.strataStartOnBoot
        ? `After a PC reboot, Strata starts silently in the background (like Ollama) using profile ${d.config.strataProfile || bg?.profile || '(auto-detected by port)'}. If it stops later, ComedyAgent wakes it automatically.`
        : start && !start.autoStart
          ? 'Automatic wake-up is turned off: start Strata manually before running a review.'
          : 'Boot auto-start is off; ComedyAgent will wake Strata on demand when a review needs it.';

    // Also update GitHub Setup view Strata row if present
    const sDot = $('setup-strata-dot');
    if (sDot) {
      sDot.className = `dot ${running ? 'ok' : (bg?.installed ? 'ok' : '')}`;
      $('setup-strata-title').textContent = bg?.name ? `Strata: ${bg.name}` : 'Strata background auto-start';
      $('setup-strata-detail').textContent = !d.config.strataUrl
        ? 'Strata disabled in Settings'
        : !info
          ? (running ? 'Running' : 'Checking...')
          : `${running ? 'Running' : 'Stopped'} • ${bg?.installed ? (bg.atLogon ? 'Starts at sign-in + wake' : bg.state) : 'Not installed'}${bg?.profile ? ` • ${bg.profile}` : ''}`;
      $('btn-setup-strata-wake').disabled = running || !d.config.strataUrl;
      $('btn-setup-strata-wake').textContent = running ? 'Running' : 'Wake Now';
      $('btn-setup-strata-install').textContent = bg?.installed ? 'Sync Auto-Start' : 'Setup Auto-Start';
    }
  }

  function renderRolesSummary() {
    const d = state.data;
    if (!d) return;
    const box = $('settings-roles-summary');
    box.textContent = '';
    const roles = [
      ['default', 'Default'],
      ['reviewer', 'Reviewer'],
      ['verifier', 'Verifier'],
      ['fixer', 'Auto-Fix'],
    ];
    for (const [role, label] of roles) {
      const explicit = d.config.models?.[role] || '';
      const eff = effectiveModelForRole(role);
      const chip = document.createElement('div');
      chip.className = 'role-chip';
      const info = document.createElement('div');
      info.className = 'role-chip-info';
      const lbl = document.createElement('span');
      lbl.className = 'role-chip-label';
      lbl.textContent = label;
      const val = document.createElement('span');
      val.className = 'role-chip-val';
      val.textContent = explicit ? formatModelLabel(explicit) : (eff ? `Auto (${formatModelLabel(eff)})` : 'Auto');
      val.title = explicit || eff || 'Auto';
      info.append(lbl, val);
      chip.appendChild(info);
      if (explicit) {
        const clr = document.createElement('button');
        clr.className = 'btn xs ghost';
        clr.textContent = 'Clear';
        clr.onclick = async () => {
          try {
            await api('/api/select-model', { method: 'POST', body: { role, model: '' } });
            await refreshState();
            toast(`${label} reset to default`);
          } catch (err) {
            toast(err.message, true);
          }
        };
        chip.appendChild(clr);
      }
      box.appendChild(chip);
    }
  }

  function renderSettings() {
    const d = state.data;
    if (!d) return;
    $('settings-config-path').textContent = d.configPath;
    $('cfg-ollama-url').value = d.config.ollamaUrl;
    $('cfg-strata-url').value = d.config.strataUrl || '';
    $('cfg-strata-wait').value = String(Math.round((d.config.strataWaitMs || 600000) / 1000));
    setToggle($('cfg-strata-boot'), d.config.strataStartOnBoot);
    setToggle($('cfg-strata-start'), d.config.strataAutoStart);
    $('cfg-review-mode').value = d.config.reviewMode;
    $('cfg-review-tools').value = d.config.reviewTools || 'auto';
    setToggle($('cfg-autofix'), d.config.autoFix);
    $('cfg-thinking').value = d.config.thinking;
    // Keep custom context value selectable if config has a non-preset number
    const ctxSel = $('cfg-num-ctx');
    const ctxStr = String(d.config.numCtx || 0);
    if (![...ctxSel.options].some((o) => o.value === ctxStr)) {
      const opt = document.createElement('option');
      opt.value = ctxStr;
      opt.textContent = `${Number(ctxStr).toLocaleString()} tokens (custom)`;
      ctxSel.appendChild(opt);
    }
    ctxSel.value = ctxStr;
    $('cfg-temperature').value = String(d.config.temperature ?? 0.1);
    $('cfg-timeout').value = String(Math.round((d.config.timeoutMs || 300000) / 1000));
    $('cfg-bot-name').value = d.config.botName;
    $('cfg-bot-email').value = d.config.botEmail;
    $('cfg-mention').value = d.config.mentionHandle;
    $('cfg-port').value = String(d.config.port || 17420);
    $('cfg-runner-dir').value = d.config.runnerDir || '';
    $('setup-mention').textContent = d.config.mentionHandle;
    renderUsernamesSection();
    renderKeys();
    renderStrataControls();
    renderRolesSummary();
  }

  function renderSetup() {
    const s = state.setup;
    if (!s) return;
    $('setup-repo').textContent = s.repo;

    // GitHub App [bot] status
    const badge = $('app-secret-badge');
    const appDetail = $('app-secret-detail');
    if (s.appSecrets?.configured) {
      badge.className = 'badge loaded';
      badge.textContent = s.appSecrets.botLogin ? `Active (${s.appSecrets.botLogin})` : 'Configured';
      appDetail.textContent = 'COMEDY_AGENT_APP_ID and COMEDY_AGENT_PRIVATE_KEY are saved on this repository. Workflows mint installation tokens automatically.';
    } else if (s.appSecrets && !s.appSecrets.ok && s.appSecrets.error) {
      badge.className = 'badge';
      badge.textContent = 'Unavailable';
      appDetail.textContent = s.appSecrets.error;
    } else {
      badge.className = 'badge';
      badge.textContent = 'Using GITHUB_TOKEN';
      appDetail.textContent = 'Click "Create GitHub App" to register ComedyAgent[bot] in 2 browser clicks. Secrets are saved to this repo automatically (private key never touches disk).';
    }

    // Local runner service status
    const svc = s.service || {};
    const svcDot = $('service-dot');
    svcDot.className = `dot ${svc.running ? 'ok' : (svc.runnerFound ? 'bad' : '')}`;
    $('service-status-title').textContent = svc.serviceName ? `Service: ${svc.serviceName}` : 'Local runner service';
    $('service-status-detail').textContent = svc.runnerFound
      ? `${svc.status || 'Not installed'} • ${svc.runnerDir}`
      : 'No local actions-runner folder detected';
    $('btn-install-service').disabled = !svc.runnerFound;
    $('btn-install-service').textContent = svc.installed && svc.running ? 'Sync & Verify Service' : 'Install / Start Service';

    renderStrataControls();

    const list = $('runner-list');
    list.textContent = '';

    if (!s.runners.ok) {
      const p = document.createElement('div');
      p.className = 'muted';
      p.textContent = s.runners.error || 'Unable to query GitHub runners via gh CLI.';
      list.appendChild(p);
    } else if (!s.runners.runners.length) {
      const p = document.createElement('div');
      p.className = 'muted';
      p.textContent = 'No self-hosted runners registered on this repository yet. Follow the OS guide below to connect this PC.';
      list.appendChild(p);
    } else {
      for (const r of s.runners.runners) {
        const row = document.createElement('div');
        row.className = 'runner-row';
        const left = document.createElement('div');
        left.className = 'status-row';
        const dot = document.createElement('span');
        dot.className = `dot ${r.status === 'online' ? 'ok' : 'bad'}`;
        const name = document.createElement('strong');
        name.textContent = `${r.name} (${r.os})`;
        left.append(dot, name);
        const right = document.createElement('span');
        right.className = 'muted';
        right.textContent = `${r.status}${r.busy ? ' • busy' : ''} • ${(r.labels || []).join(', ')}`;
        row.append(left, right);
        list.appendChild(row);
      }
    }

    const guide = s.guides[state.osGuide] || s.guides.windows;
    const stepsEl = $('runner-guide-steps');
    stepsEl.textContent = '';
    for (const line of guide.steps) {
      const el = document.createElement('div');
      el.className = 'guide-step';
      el.textContent = line;
      stepsEl.appendChild(el);
    }

    $('app-guide-title').textContent = s.appGuide.title;
    $('app-guide-summary').textContent = s.appGuide.summary;
    const appSteps = $('app-guide-steps');
    appSteps.textContent = '';
    for (const line of s.appGuide.steps) {
      const el = document.createElement('div');
      el.className = 'guide-step';
      el.textContent = line;
      appSteps.appendChild(el);
    }
  }

  async function refreshState(fresh = false) {
    try {
      state.data = await api(`/api/state${fresh ? '?refresh=1' : ''}`);
      if (state.data.platform === 'darwin') state.osGuide = 'macos';
      else if (state.data.platform === 'linux') state.osGuide = 'linux';
      else state.osGuide = 'windows';
      document.querySelectorAll('#os-guide-tabs .seg').forEach((b) => {
        b.classList.toggle('active', b.dataset.os === state.osGuide);
      });
      renderSidebar();
      renderRoleBanner();
      renderQuickBar();
      renderModels();
      renderReviewMeta();
      renderSettings();
    } catch (err) {
      toast(err.message, true);
    }
  }

  async function refreshStrataInfo(force = false) {
    try {
      state.strataInfo = await api(`/api/strata/status${force ? '?refresh=1' : ''}`);
      renderSidebar();
      renderModels();
      renderUsernamesSection();
      renderStrataControls();
    } catch { /* non-fatal when Strata isn't installed */ }
  }

  async function refreshAll(forceStrata = false, freshModels = false) {
    await refreshState(freshModels);
    await refreshStrataInfo(forceStrata);
  }

  async function refreshPrs() {
    try {
      const res = await api('/api/prs');
      state.prs = res.prs || [];
      const sel = $('pr-select');
      const current = sel.value;
      sel.textContent = '';
      const localOpt = document.createElement('option');
      localOpt.value = 'local';
      localOpt.textContent = 'Local Git Diff (current branch / uncommitted vs main)';
      sel.appendChild(localOpt);
      for (const pr of state.prs) {
        const opt = document.createElement('option');
        opt.value = String(pr.number);
        opt.textContent = `#${pr.number} [${pr.state}] ${pr.title}`;
        sel.appendChild(opt);
      }
      if ([...sel.options].some((o) => o.value === current)) sel.value = current;
      renderReviewMeta();
    } catch (err) {
      toast(`Could not load PRs: ${err.message}`, true);
    }
  }

  async function refreshSetup() {
    try {
      state.setup = await api('/api/setup');
      renderSetup();
      refreshStrataInfo(false);
    } catch (err) {
      toast(`Could not load setup status: ${err.message}`, true);
    }
  }

  async function wakeStrataNow(profile = '') {
    try {
      const res = await api('/api/strata/wake', { method: 'POST', body: profile ? { profile } : {} });
      if (res.alreadyReady) toast('Strata is already running and ready.');
      else if (res.loading) toast('Strata is already starting and loading its model...');
      else toast(`Waking Strata (${res.profile || 'default profile'}) in the background. Click Refresh in a moment once loaded.`);
      await refreshAll(false);
    } catch (err) {
      toast(err.message, true);
    }
  }

  async function stopStrataNow() {
    const ok = await showConfirm('Stop Strata?', 'This drains and stops the background Strata server. You can wake it again anytime.');
    if (!ok) return;
    try {
      const profile = $('cfg-strata-profile').value;
      const res = await api('/api/strata/stop', { method: 'POST', body: profile ? { profile } : {} });
      toast(`Stopped Strata profile ${res.profile || ''}`);
      await refreshAll(false);
    } catch (err) {
      toast(err.message, true);
    }
  }

  async function setupStrataBackground({ startNow = false } = {}) {
    try {
      const profile = $('cfg-strata-profile')?.value || state.data?.config?.strataProfile || '';
      const startOnBoot = $('cfg-strata-boot')?.getAttribute('aria-pressed') !== 'false';
      const autoStart = $('cfg-strata-start')?.getAttribute('aria-pressed') !== 'false';
      const res = await api('/api/strata/background', {
        method: 'POST',
        body: { action: 'install', profile, startOnBoot, autoStart, startNow },
      });
      toast(res.message || 'Strata background auto-start configured');
      await refreshAll(true);
    } catch (err) {
      toast(err.message, true);
    }
  }

  async function removeStrataBackground() {
    const ok = await showConfirm('Remove Strata Auto-Start?', 'Removes the OS background startup task for Strata. You can re-enable it anytime.');
    if (!ok) return;
    try {
      const res = await api('/api/strata/background', { method: 'POST', body: { action: 'remove' } });
      toast(res.message || 'Removed Strata background auto-start');
      await refreshAll(true);
    } catch (err) {
      toast(err.message, true);
    }
  }

  // A model's username, typed right inside the model card: Enter or Save keeps it, Clear removes it, Escape cancels.
  function editUsername(main, meta, model, current) {
    if (main.querySelector('.username-form')) return;
    const form = document.createElement('div');
    form.className = 'username-form';
    form.onclick = (e) => e.stopPropagation();
    const input = document.createElement('input');
    input.type = 'text';
    input.value = current;
    input.placeholder = 'Username on GitHub, e.g. comedy-4b';
    input.maxLength = 39;
    input.spellcheck = false;
    input.setAttribute('aria-label', `Username for ${model}`);
    const save = document.createElement('button');
    save.className = 'btn sm primary';
    save.textContent = 'Save';
    const cancel = document.createElement('button');
    cancel.className = 'btn sm ghost';
    cancel.textContent = 'Cancel';
    const close = () => { form.remove(); meta.classList.remove('hidden'); };
    const submit = async (val = input.value.trim()) => {
      save.disabled = true;
      try {
        const res = await api('/api/username', { method: 'POST', body: { model, username: val } });
        await refreshState();
        toast(res.username ? `${model} shows as @${res.username} on GitHub` : `${model} shows its full name on GitHub again`);
      } catch (err) {
        save.disabled = false;
        toast(err.message, true);
        input.focus();
      }
    };
    save.onclick = () => submit();
    cancel.onclick = close;
    input.onkeydown = (e) => {
      if (e.key === 'Enter') { e.preventDefault(); submit(); }
      if (e.key === 'Escape') { e.preventDefault(); close(); }
    };
    form.append(input, save);
    if (current) {
      const clear = document.createElement('button');
      clear.className = 'btn sm';
      clear.textContent = 'Clear';
      clear.onclick = () => submit('');
      form.appendChild(clear);
    }
    form.appendChild(cancel);
    meta.classList.add('hidden');
    main.appendChild(form);
    input.focus();
    input.select();
  }

  async function selectModel(modelName, { wake = false } = {}) {
    const cloud = /^cloud\/([^/]+)\//.exec(modelName);
    if (cloud && modelName !== activeModelForRole(state.role)) {
      const p = (state.data?.cloud || []).find((x) => x.id === cloud[1]);
      const who = p?.name || cloud[1];
      const ok = await showConfirm(`Use a ${who} model?`, `The code a review or fix reads (the changes of each pull request, and files around them) is sent to ${who}${p?.hasKey ? ', which bills your key' : ` at ${p?.baseUrl || 'its address'}`}.`);
      if (!ok) return;
    }
    try {
      const res = await api('/api/select-model', { method: 'POST', body: { role: state.role, model: modelName, wake } });
      await refreshAll(false);
      const label = state.role === 'default' ? 'All roles' : state.role;
      toast(modelName ? `${label} set to ${formatModelLabel(modelName)}` : `${label} reset to default`);
      if (res.strataStart) {
        const s = res.strataStart;
        if (s.ok) toast(`Strata profile ${s.profile} configured for background auto-start${s.task ? ` (${s.task})` : ''}.`);
        else toast(s.error, true);
      }
      if (res.strataWoke?.started) {
        toast(`Waking Strata (${res.strataWoke.profile || 'profile'}) in the background...`);
      }
    } catch (err) {
      toast(err.message, true);
    }
  }

  async function updateConfig(patch, okMsg) {
    try {
      const res = await api('/api/config', { method: 'POST', body: patch });
      await refreshAll(Boolean(patch.syncStrataBackground));
      if (okMsg) toast(okMsg);
      if (res.strataBackground && !res.strataBackground.ok && !res.strataBackground.skipped && res.strataBackground.error) {
        toast(`Strata background: ${res.strataBackground.error}`, true);
      }
    } catch (err) {
      toast(err.message, true);
    }
  }

  function collectSettingsPayload() {
    const numOr = (raw, fallback) => {
      const s = String(raw ?? '').trim();
      if (!s) return fallback;
      const n = Number(s);
      return Number.isFinite(n) ? n : fallback;
    };
    const temp = numOr($('cfg-temperature').value, 0.1);
    const timeoutSec = numOr($('cfg-timeout').value, 300);
    const strataWaitSec = numOr($('cfg-strata-wait').value, 600);
    const port = Math.round(numOr($('cfg-port').value, 17420));
    return {
      ollamaUrl: $('cfg-ollama-url').value.trim(),
      strataUrl: $('cfg-strata-url').value.trim(),
      strataProfile: $('cfg-strata-profile').value.trim(),
      strataAutoStart: $('cfg-strata-start').getAttribute('aria-pressed') === 'true',
      strataStartOnBoot: $('cfg-strata-boot').getAttribute('aria-pressed') === 'true',
      strataWaitMs: Math.round(strataWaitSec * 1000),
      reviewMode: $('cfg-review-mode').value,
      reviewTools: $('cfg-review-tools').value,
      autoFix: $('cfg-autofix').getAttribute('aria-pressed') === 'true',
      thinking: $('cfg-thinking').value,
      numCtx: Number($('cfg-num-ctx').value) || 0,
      temperature: temp,
      timeoutMs: Math.round(timeoutSec * 1000),
      botName: $('cfg-bot-name').value.trim(),
      botEmail: $('cfg-bot-email').value.trim(),
      mentionHandle: $('cfg-mention').value.trim(),
      port,
      runnerDir: $('cfg-runner-dir').value.trim(),
      syncStrataBackground: true,
    };
  }

  function setJobRunning(running) {
    $('btn-run-dry').disabled = running;
    $('btn-run-post').disabled = running || $('pr-select').value === 'local';
    $('btn-stop-review').classList.toggle('hidden', !running);
    $('review-job-state').textContent = running ? 'Running...' : 'Idle';
  }

  async function startReview(postToGithub) {
    const val = $('pr-select').value;
    const localOnly = val === 'local';
    const pr = localOnly ? 0 : Number(val);
    if (postToGithub) {
      const ok = await showConfirm(
        `Post review to PR #${pr}?`,
        `This will post inline review notes and update the ComedyAgent summary comment on PR #${pr}.`,
      );
      if (!ok) return;
    }
    try {
      $('review-log').textContent = '';
      $('review-markdown').textContent = 'Running...';
      state.lastSummary = '';
      setJobRunning(true);
      await api('/api/review/run', { method: 'POST', body: { pr, localOnly, postToGithub } });
      if (state.eventSource) state.eventSource.close();
      const es = new EventSource('/api/review/stream');
      state.eventSource = es;
      es.onmessage = (evt) => {
        const msg = JSON.parse(evt.data);
        const line = `[${msg.phase || 'info'}] ${msg.message || ''}\n`;
        $('review-log').textContent += line;
        $('review-log').scrollTop = $('review-log').scrollHeight;
        if (msg.phase === 'done') {
          const md = msg.result?.post?.summaryBody || msg.result?.summaryBody || JSON.stringify(msg.result, null, 2);
          state.lastSummary = md;
          $('review-markdown').textContent = md;
          $('review-job-state').textContent = 'Done';
          setJobRunning(false);
          es.close();
          toast(postToGithub ? `Review posted to PR #${pr}` : 'Dry-run review complete');
        } else if (msg.phase === 'error') {
          $('review-job-state').textContent = 'Failed';
          setJobRunning(false);
          es.close();
          toast(msg.message || 'Review failed', true);
        }
      };
      es.onerror = () => {
        setJobRunning(false);
        es.close();
      };
    } catch (err) {
      setJobRunning(false);
      toast(err.message, true);
    }
  }

  async function submitAddUsername() {
    const model = $('uname-add-model').value.trim();
    const username = $('uname-add-value').value.trim();
    if (!model) {
      toast('Pick or type a model name first.', true);
      $('uname-add-model').focus();
      return;
    }
    try {
      const res = await api('/api/username', { method: 'POST', body: { model, username } });
      $('uname-add-model').value = '';
      $('uname-add-value').value = '';
      await refreshState();
      toast(res.username ? `${model} now displays as @${res.username} on GitHub` : `Removed username for ${model}`);
    } catch (err) {
      toast(err.message, true);
    }
  }

  // Wire navigation
  document.querySelectorAll('.nav-btn').forEach((btn) => {
    btn.onclick = () => {
      state.view = btn.dataset.view;
      document.querySelectorAll('.nav-btn').forEach((b) => b.classList.toggle('active', b === btn));
      document.querySelectorAll('.view').forEach((v) => v.classList.toggle('active', v.id === `view-${state.view}`));
      if (state.view === 'review' && !state.prs.length) refreshPrs();
      if (state.view === 'setup' && !state.setup) refreshSetup();
      if (state.view === 'settings' && !state.strataInfo) refreshStrataInfo(false);
    };
  });

  // Wire role tabs
  document.querySelectorAll('#role-tabs .seg').forEach((btn) => {
    btn.onclick = () => {
      state.role = btn.dataset.role;
      document.querySelectorAll('#role-tabs .seg').forEach((b) => b.classList.toggle('active', b === btn));
      renderRoleBanner();
      renderModels();
    };
  });

  $('btn-clear-role').onclick = () => selectModel('');
  $('model-search').oninput = (e) => {
    state.search = e.target.value;
    renderModels();
  };
  $('btn-refresh-models').onclick = () => refreshAll(true, true);
  $('btn-sidebar-wake-strata').onclick = () => wakeStrataNow();
  $('btn-models-wake-strata').onclick = () => wakeStrataNow();

  document.querySelectorAll('#quick-mode-group .seg').forEach((btn) => {
    btn.onclick = () => updateConfig({ reviewMode: btn.dataset.mode }, `Review mode: ${btn.dataset.mode}`);
  });
  $('quick-autofix').onclick = () => {
    const next = !state.data?.config?.autoFix;
    updateConfig({ autoFix: next }, `Auto-fix ${next ? 'enabled' : 'disabled'}`);
  };

  // Settings toggles & actions
  $('key-provider').onchange = () => { $('key-url').value = chosenProvider()?.baseUrl || ''; renderKeyForm(); };
  $('btn-save-key').onclick = saveProviderKey;
  $('key-value').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); saveProviderKey(); } };
  $('btn-add-username').onclick = submitAddUsername;
  $('uname-add-value').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); submitAddUsername(); } };
  $('uname-add-model').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); $('uname-add-value').focus(); } };

  $('cfg-strata-boot').onclick = () => {
    const next = !state.data?.config?.strataStartOnBoot;
    updateConfig(
      { strataStartOnBoot: next, syncStrataBackground: true },
      next ? 'Strata will start automatically in the background after reboot' : 'Strata boot auto-start turned off',
    );
  };
  $('cfg-strata-start').onclick = () => {
    const next = !state.data?.config?.strataAutoStart;
    updateConfig({ strataAutoStart: next }, next ? 'Reviews will wake Strata when needed' : 'Reviews will not wake Strata');
  };
  $('cfg-autofix').onclick = () => {
    const next = !state.data?.config?.autoFix;
    updateConfig({ autoFix: next }, `Auto-fix ${next ? 'enabled' : 'disabled'}`);
  };

  $('btn-refresh-strata-status').onclick = () => refreshAll(true);
  $('btn-strata-bg-install').onclick = () => setupStrataBackground({ startNow: false });
  $('btn-strata-wake').onclick = () => wakeStrataNow($('cfg-strata-profile').value);
  $('btn-strata-stop').onclick = () => stopStrataNow();
  $('btn-strata-bg-remove').onclick = () => removeStrataBackground();

  $('pr-select').onchange = () => renderReviewMeta();
  $('btn-refresh-prs').onclick = () => refreshPrs();
  $('btn-run-dry').onclick = () => startReview(false);
  $('btn-run-post').onclick = () => startReview(true);
  $('btn-stop-review').onclick = async () => {
    await api('/api/review/stop', { method: 'POST', body: {} }).catch(() => {});
    setJobRunning(false);
    toast('Stopping review...');
  };
  $('btn-copy-summary').onclick = async () => {
    if (!state.lastSummary) return;
    try {
      await navigator.clipboard.writeText(state.lastSummary);
      toast('Copied review Markdown');
    } catch {
      toast('Clipboard unavailable', true);
    }
  };

  $('btn-test-ollama').onclick = async () => {
    try {
      const u = $('cfg-ollama-url').value.trim();
      const res = await api(`/api/models?ollamaUrl=${encodeURIComponent(u)}`);
      if (res.ollama.ok) toast(`Connected to Ollama v${res.ollama.version} (${res.models.filter((m) => m.server !== 'strata' && m.server !== 'cloud').length} Ollama models)`);
      else toast(`Ollama offline: ${res.ollama.error}`, true);
    } catch (err) {
      toast(err.message, true);
    }
  };

  $('btn-test-strata').onclick = async () => {
    try {
      const u = $('cfg-strata-url').value.trim();
      const res = await api('/api/strata/test', { method: 'POST', body: { strataUrl: u } });
      if (res.running) toast(`Connected to Strata (${res.count} model${res.count === 1 ? '' : 's'} loaded)`);
      else toast(`Strata is not answering at ${res.url}`, true);
    } catch (err) {
      toast(err.message, true);
    }
  };

  const saveAllSettings = () => updateConfig(collectSettingsPayload(), 'All settings saved');
  $('btn-save-settings').onclick = saveAllSettings;
  $('btn-save-settings-top').onclick = saveAllSettings;

  $('btn-reset-settings').onclick = async () => {
    const ok = await showConfirm(
      'Reset settings to defaults?',
      'Resets server URLs, review mode, inference settings, and port to defaults. Your GitHub App bot identity, saved model usernames and API keys will be kept.',
    );
    if (!ok) return;
    try {
      await api('/api/config/reset', { method: 'POST', body: { keepIdentity: true, keepUsernames: true } });
      await refreshAll(true);
      toast('Settings reset to defaults (bot identity & usernames kept)');
    } catch (err) {
      toast(err.message, true);
    }
  };

  $('btn-sync-gh-vars').onclick = async () => {
    try {
      const res = await api('/api/sync-github-vars', { method: 'POST', body: {} });
      toast(`Synced to GitHub: ${(res.updated || []).join(', ')}`);
    } catch (err) {
      toast(err.message, true);
    }
  };

  $('btn-clear-gh-vars').onclick = async () => {
    const ok = await showConfirm(
      'Clear GitHub repository variable overrides?',
      'Removes COMEDY_AGENT_MODEL and COMEDY_AGENT_REVIEW_MODE from GitHub repo variables so workflows always read your local ComedyAgent app config directly.',
    );
    if (!ok) return;
    try {
      const res = await api('/api/sync-github-vars', { method: 'POST', body: { clear: true } });
      toast(res.removed?.length ? `Cleared: ${res.removed.join(', ')}` : 'No GitHub variable overrides were set.');
    } catch (err) {
      toast(err.message, true);
    }
  };

  $('btn-refresh-setup').onclick = () => refreshSetup();
  $('btn-create-gh-app').onclick = () => {
    const name = ($('setup-app-name').value || 'ComedyAgent').trim();
    const target = `/github-app/start?name=${encodeURIComponent(name)}`;
    window.open(target, '_blank', 'noopener');
    toast('Opened GitHub App registration in your browser. Click Refresh once done.');
  };
  $('btn-install-service').onclick = async () => {
    const btn = $('btn-install-service');
    btn.disabled = true;
    btn.textContent = 'Working...';
    try {
      const res = await api('/api/service/install', { method: 'POST', body: {} });
      toast(res.message || 'Runner service & Strata auto-start updated');
      await refreshSetup();
      await refreshStrataInfo(true);
    } catch (err) {
      toast(err.message, true);
      await refreshSetup();
    }
  };
  $('btn-setup-strata-install').onclick = () => setupStrataBackground({ startNow: false });
  $('btn-setup-strata-wake').onclick = () => wakeStrataNow();

  document.querySelectorAll('#os-guide-tabs .seg').forEach((btn) => {
    btn.onclick = () => {
      state.osGuide = btn.dataset.os;
      document.querySelectorAll('#os-guide-tabs .seg').forEach((b) => b.classList.toggle('active', b === btn));
      renderSetup();
    };
  });

  refreshAll(false);
  loadKeyInfo();
})();
