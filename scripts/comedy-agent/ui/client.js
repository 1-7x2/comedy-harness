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
    prs: [],
    setup: null,
    eventSource: null,
    lastSummary: '',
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
    setTimeout(() => el.remove(), 3400);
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
    return num >= 1024 ? `${Math.round(num / 1024)}k ctx` : `${num} ctx`;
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

  function renderSidebar() {
    const d = state.data;
    if (!d) return;
    $('nav-model-count').textContent = String(d.models.length);
    const dot = $('ollama-dot');
    dot.className = `dot ${d.ollama.ok ? 'ok' : 'bad'}`;
    $('ollama-status').textContent = d.ollama.ok
      ? `Ollama ${d.ollama.version ? `v${d.ollama.version}` : 'Online'}`
      : 'Ollama Offline';
    $('ollama-url-label').textContent = d.config.ollamaUrl.replace(/^https?:\/\//, '');
    const st = d.strata || {};
    $('strata-dot').className = `dot ${st.ok ? 'ok' : ''}`;
    $('strata-status').textContent = !d.config.strataUrl ? 'Strata: off' : st.ok ? `Strata · ${st.count} model${st.count === 1 ? '' : 's'}` : 'Strata: not running';
    $('strata-status').title = d.config.strataUrl ? `Strata at ${d.config.strataUrl}` : 'No Strata address in Settings';
    $('sidebar-active-model').textContent = effectiveModelForRole('reviewer') || 'None installed';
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
        ? `Default model for all roles: ${explicit}`
        : (effective ? `Auto-picked model: ${effective} (click any model below to pin it)` : 'No Ollama models found.');
      clearBtn.classList.add('hidden');
    } else {
      const label = role === 'reviewer' ? 'Reviewer' : role === 'verifier' ? 'Second-Check Verifier' : 'Auto-Fix / Agent';
      if (explicit) {
        banner.textContent = `${label} override: ${explicit}`;
        clearBtn.classList.remove('hidden');
      } else {
        banner.textContent = `${label} inherits Default (${effective || 'none'}). Click a model below to override just this role.`;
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
    const af = $('quick-autofix');
    af.textContent = cfg.autoFix ? 'On' : 'Off';
    af.classList.toggle('on', Boolean(cfg.autoFix));
    af.setAttribute('aria-pressed', String(Boolean(cfg.autoFix)));
  }

  function renderModels() {
    const list = $('model-list');
    list.textContent = '';
    const d = state.data;
    if (!d) return;

    if (!d.ollama.ok && !d.models.length) {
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
      retry.onclick = () => refreshState();
      empty.append(h, p, retry);
      list.appendChild(empty);
      return;
    }

    const q = state.search.trim().toLowerCase();
    const filtered = d.models.filter((m) => {
      if (!q) return true;
      return m.name.toLowerCase().includes(q)
        || String(d.config.usernames?.[m.name] || '').toLowerCase().includes(q)
        || (m.family || '').toLowerCase().includes(q)
        || (m.capabilities || []).some((c) => c.toLowerCase().includes(q));
    });

    // Loaded models float to the top cleanly while preserving alphabetical order within groups.
    const sorted = [...filtered].sort((a, b) => Number(b.loaded) - Number(a.loaded) || a.name.localeCompare(b.name));

    if (!sorted.length) {
      const empty = document.createElement('div');
      empty.className = 'empty-card';
      const h = document.createElement('strong');
      h.textContent = d.models.length ? 'No models match your filter' : 'No models installed on Ollama yet';
      const p = document.createElement('div');
      p.className = 'muted';
      p.textContent = d.models.length
        ? 'Clear the search box to see all installed models.'
        : 'Pull a model in your terminal (e.g. ollama pull gemma4:e4b) and click Refresh.';
      empty.append(h, p);
      list.appendChild(empty);
      return;
    }

    const active = effectiveModelForRole(state.role);
    const explicit = activeModelForRole(state.role);

    for (const m of sorted) {
      const isSelected = m.name === active;
      const card = document.createElement('div');
      card.className = `model-card${isSelected ? ' selected' : ''}`;
      card.setAttribute('role', 'option');
      card.setAttribute('aria-selected', String(isSelected));
      card.onclick = () => selectModel(m.name);

      const main = document.createElement('div');
      main.className = 'model-main';

      const titleRow = document.createElement('div');
      titleRow.className = 'model-title-row';

      const nameEl = document.createElement('span');
      nameEl.className = 'model-name';
      nameEl.textContent = m.name;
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
      }
      for (const cap of (m.capabilities || [])) {
        if (cap === 'completion') continue;
        const b = document.createElement('span');
        b.className = 'badge cap';
        b.textContent = cap;
        titleRow.appendChild(b);
      }
      if (m.server === 'strata') {
        const b = document.createElement('span');
        b.className = 'badge server';
        b.textContent = 'Strata';
        titleRow.appendChild(b);
      }
      const uname = d.config.usernames?.[m.name] || '';
      if (uname) {
        const b = document.createElement('span');
        b.className = 'badge user';
        b.textContent = `@${uname}`;
        b.title = 'GitHub shows this username instead of the model name';
        titleRow.appendChild(b);
      }

      const meta = document.createElement('div');
      meta.className = 'model-meta';
      const parts = [m.parameterSize, m.quantization, fmtBytes(m.size), fmtCtx(m.contextLength), m.family].filter(Boolean);
      meta.textContent = parts.join('  •  ');

      main.append(titleRow, meta);

      const btn = document.createElement('button');
      btn.className = `btn sm${isSelected ? ' primary' : ''}`;
      btn.textContent = isSelected ? 'Active' : 'Use Model';
      btn.onclick = (e) => {
        e.stopPropagation();
        selectModel(m.name);
      };

      const nameBtn = document.createElement('button');
      nameBtn.className = 'btn sm ghost';
      nameBtn.textContent = uname ? 'Rename' : 'Username';
      nameBtn.title = 'Give this model a username: GitHub shows it instead of the model name';
      nameBtn.onclick = (e) => {
        e.stopPropagation();
        editUsername(main, meta, m.name, uname);
      };

      const actions = document.createElement('div');
      actions.className = 'card-actions';
      actions.append(nameBtn, btn);
      card.append(main, actions);
      list.appendChild(card);
    }
  }

  function renderReviewMeta() {
    const d = state.data;
    if (!d) return;
    const revModel = effectiveModelForRole('reviewer') || 'none';
    const verModel = effectiveModelForRole('verifier') || revModel;
    const meta = $('review-active-meta');
    meta.textContent = `Mode: ${d.config.reviewMode}  •  Reviewer: ${revModel}  •  Verifier: ${verModel}`;
    const target = $('pr-select').value;
    $('btn-run-post').disabled = target === 'local' || Boolean(d.jobRunning);
  }

  function renderSettings() {
    const d = state.data;
    if (!d) return;
    $('settings-config-path').textContent = d.configPath;
    $('cfg-ollama-url').value = d.config.ollamaUrl;
    $('cfg-strata-url').value = d.config.strataUrl || '';
    const ss = $('cfg-strata-start');
    ss.textContent = d.config.strataAutoStart ? 'On' : 'Off';
    ss.classList.toggle('on', Boolean(d.config.strataAutoStart));
    ss.setAttribute('aria-pressed', String(Boolean(d.config.strataAutoStart)));
    // How a review starts Strata (only said when a role uses a Strata model).
    const start = d.strata?.start;
    $('strata-start-note').textContent = !start ? 'When a role uses a Strata model and Strata isn\'t running, a review starts it and waits for the model to load.'
      : !start.autoStart ? 'A role uses a Strata model, but reviews won\'t start Strata: start it yourself before a review.'
        : `A review starts Strata profile ${start.profile || '(the one serving this address)'} when it isn't running${start.task === true ? '. The runner service starts it as you through the Scheduled Task "ComedyAgent Strata" (only while you\'re signed in to Windows).' : start.task === false ? '. The Scheduled Task "ComedyAgent Strata" is missing, so the runner service can\'t start it: pick the Strata model again to set it up.' : '.'}`;
    $('cfg-thinking').value = d.config.thinking;
    $('cfg-num-ctx').value = String(d.config.numCtx || 0);
    $('cfg-bot-name').value = d.config.botName;
    $('cfg-bot-email').value = d.config.botEmail;
    $('cfg-mention').value = d.config.mentionHandle;
    $('setup-mention').textContent = d.config.mentionHandle;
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

  async function refreshState() {
    try {
      state.data = await api('/api/state');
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
    } catch (err) {
      toast(`Could not load setup status: ${err.message}`, true);
    }
  }

  // A model's username, typed in the card: Enter or Save keeps it, Escape leaves it as it was, an empty box takes it
  // away. The server refuses a name another model already has.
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
    const submit = async () => {
      save.disabled = true;
      try {
        const res = await api('/api/username', { method: 'POST', body: { model, username: input.value.trim() } });
        await refreshState();
        toast(res.username ? `${model} shows as @${res.username} on GitHub` : `${model} shows its full name on GitHub again`);
      } catch (err) {
        save.disabled = false;
        toast(err.message, true);
        input.focus();
      }
    };
    save.onclick = submit;
    cancel.onclick = close;
    input.onkeydown = (e) => {
      if (e.key === 'Enter') { e.preventDefault(); submit(); }
      if (e.key === 'Escape') { e.preventDefault(); close(); }
    };
    form.append(input, save, cancel);
    meta.classList.add('hidden');
    main.appendChild(form);
    input.focus();
    input.select();
  }

  async function selectModel(modelName) {
    try {
      const res = await api('/api/select-model', { method: 'POST', body: { role: state.role, model: modelName } });
      await refreshState();
      const label = state.role === 'default' ? 'All roles' : state.role;
      toast(modelName ? `${label} set to ${modelName}` : `${label} reset to default`);
      // A Strata model: what was set up so a review can start Strata (or why it couldn't be).
      if (res.strataStart) {
        const s = res.strataStart;
        if (s.ok) toast(`Reviews start Strata (profile ${s.profile}) when it isn't running${s.task ? ', also from the runner service' : ''}.`);
        else toast(s.error, true);
      }
    } catch (err) {
      toast(err.message, true);
    }
  }

  async function updateConfig(patch, okMsg) {
    try {
      await api('/api/config', { method: 'POST', body: patch });
      await refreshState();
      if (okMsg) toast(okMsg);
    } catch (err) {
      toast(err.message, true);
    }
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

  // Wire navigation
  document.querySelectorAll('.nav-btn').forEach((btn) => {
    btn.onclick = () => {
      state.view = btn.dataset.view;
      document.querySelectorAll('.nav-btn').forEach((b) => b.classList.toggle('active', b === btn));
      document.querySelectorAll('.view').forEach((v) => v.classList.toggle('active', v.id === `view-${state.view}`));
      if (state.view === 'review' && !state.prs.length) refreshPrs();
      if (state.view === 'setup' && !state.setup) refreshSetup();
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
  $('btn-refresh-models').onclick = () => refreshState();

  document.querySelectorAll('#quick-mode-group .seg').forEach((btn) => {
    btn.onclick = () => updateConfig({ reviewMode: btn.dataset.mode }, `Review mode: ${btn.dataset.mode}`);
  });
  $('quick-autofix').onclick = () => {
    const next = !state.data?.config?.autoFix;
    updateConfig({ autoFix: next }, `Auto-fix ${next ? 'enabled' : 'disabled'}`);
  };

  $('cfg-strata-start').onclick = () => {
    const next = !state.data?.config?.strataAutoStart;
    updateConfig({ strataAutoStart: next }, next ? 'Reviews start Strata when they need it' : 'Reviews no longer start Strata');
  };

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
      if (res.ollama.ok) toast(`Connected to Ollama v${res.ollama.version} (${res.models.length} models)`);
      else toast(`Offline: ${res.ollama.error}`, true);
    } catch (err) {
      toast(err.message, true);
    }
  };

  $('btn-save-settings').onclick = () => updateConfig({
    ollamaUrl: $('cfg-ollama-url').value.trim(),
    strataUrl: $('cfg-strata-url').value.trim(),
    strataAutoStart: $('cfg-strata-start').getAttribute('aria-pressed') === 'true',
    thinking: $('cfg-thinking').value,
    numCtx: Number($('cfg-num-ctx').value) || 0,
    botName: $('cfg-bot-name').value.trim(),
    botEmail: $('cfg-bot-email').value.trim(),
    mentionHandle: $('cfg-mention').value.trim(),
  }, 'Settings saved');

  $('btn-sync-gh-vars').onclick = async () => {
    try {
      const res = await api('/api/sync-github-vars', { method: 'POST', body: {} });
      toast(`Synced to GitHub: ${(res.updated || []).join(', ')}`);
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
      toast(res.message || 'Runner service updated');
      await refreshSetup();
    } catch (err) {
      toast(err.message, true);
      await refreshSetup();
    }
  };
  document.querySelectorAll('#os-guide-tabs .seg').forEach((btn) => {
    btn.onclick = () => {
      state.osGuide = btn.dataset.os;
      document.querySelectorAll('#os-guide-tabs .seg').forEach((b) => b.classList.toggle('active', b === btn));
      renderSetup();
    };
  });

  refreshState();
})();
