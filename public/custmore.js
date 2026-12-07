// Customizations: bringing settings over from other AI tools, and the Extensions tab (roadmap steps 31, 34 and 35).
//   Migrate from other AI tools   MCP servers, skills, rules, slash commands and helper agents from Claude Code,
//                                 Cursor, Windsurf, Codex, OpenCode, Gemini CLI and Pi (lib/migrate.js)
//   Extensions                    code that adds tools, commands and panels (lib/extensions.js)
//   Sidecars                      programs that run beside the app (lib/sidecars.js)
//   Channels                      chat apps that talk to the agent, and their approvals (lib/channels.js)
//   Git forge                     GitHub, GitLab, Gitea or Forgejo behind this folder's origin (lib/forge.js)
// ctx: { api, esc, T, toast, confirmDialog, openModal, closeModal, back, workspace, sessionId, fmtDate }

const SOURCE_LABEL = { claude: 'Claude Code', cursor: 'Cursor', windsurf: 'Windsurf', codex: 'Codex', opencode: 'OpenCode', gemini: 'Gemini CLI', pi: 'Pi' };
const KIND_LABEL = { mcp: 'MCP server', skill: 'Skill', rule: 'Rule', command: 'Slash command', agent: 'Helper agent' };

// ---------------------------------------------------------------- migrate
export async function openMigrateModal(ctx) {
  const { api, esc, T, toast, openModal, closeModal } = ctx;
  let plan;
  try { plan = await api(`/api/migrate/plan?workspace=${encodeURIComponent(ctx.workspace || '')}`); } catch (e) { toast(e.message, true); return; }
  const items = plan.items || [];
  const groups = new Map();
  for (const it of items) { const k = it.source || 'other'; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(it); }
  const SERVER_TEXT = new Map([
    ['the name "rea" is built in', T('the name "rea" is built in')],
    ['a server with this name is already in Comedy Harness', T('a server with this name is already in Comedy Harness')],
    ['a saved prompt with this name already exists', T('a saved prompt with this name already exists')],
    ['Comedy Harness already loads this rules file', T('Comedy Harness already loads this rules file')],
    ['Comedy Harness already reads this agent (its .claude/agents folders)', T('Comedy Harness already reads this agent (its .claude/agents folders)')],
    ['Comedy Harness already reads this skill (it scans the .claude/skills folders)', T('Comedy Harness already reads this skill (it scans the .claude/skills folders)')],
    ['an agent with this name already exists', T('an agent with this name already exists')],
    ['Pi: no config found at ~/.pi (its config location is not documented here); skipped.', T('Pi: no config found at ~/.pi (its config location is not documented here); skipped.')],
    ['Pi: ~/.pi exists but no MCP servers were found in settings.json/config.json; its other config is not documented here.', T('Pi: ~/.pi exists but no MCP servers were found in settings.json/config.json; its other config is not documented here.')],
  ]);
  const serverText = (s) => { const same = /^same text as (.+)$/.exec(s); return same ? T('same text as {0}', same[1]) : SERVER_TEXT.get(s) || s; };
  const row = (it) => `<label class="check mg-item"><input type="checkbox" value="${esc(it.id)}" ${it.action === 'import' ? 'checked' : 'disabled'}>
      <span><b class="notranslate">${esc(it.name)}</b> <span class="cust-badge">${esc(T(KIND_LABEL[it.kind] || it.kind))}</span>
      ${it.detail ? `<span class="muted notranslate mg-detail">${esc(it.detail)}</span>` : ''}${it.conflict ? `<span class="mg-conflict">${esc(T('Skipped: {0}', serverText(it.conflict)))}</span>` : ''}</span></label>`;
  const body = [...groups].map(([src, list]) => `<h3 class="wh-h">${esc(SOURCE_LABEL[src] || src)}</h3>${list.map(row).join('')}`).join('');
  const counts = plan.counts || { import: items.filter((x) => x.action === 'import').length, skip: items.filter((x) => x.action !== 'import').length };
  openModal(`<h2>${esc(T('Migrate from other AI tools'))}</h2>
    <p class="sub">${esc(T('What Comedy Harness found in the settings of other AI tools on this PC and in this project. Nothing changes in those tools; what you tick is copied here.'))}</p>
    ${items.length ? `<p class="muted" style="font-size:12px;margin:0 0 6px">${esc(T('{0} to import, {1} skipped', counts.import, counts.skip))}</p><div class="mg-list">${body}</div>` : `<div class="aux-empty">${esc(T('Nothing found to import.'))}</div>`}
    ${(plan.notes || []).length ? `<p class="muted" style="font-size:12px;margin:8px 0 0">${plan.notes.map((n) => esc(serverText(n))).join('<br>')}</p>` : ''}
    <div class="modal-actions"><div class="spacer"></div><button class="btn" data-x="close">${esc(T('Close'))}</button>${counts.import ? `<button class="btn primary" data-x="go">${esc(T('Import'))}</button>` : ''}</div>`, (el) => {
    el.querySelector('[data-x=close]').onclick = () => (ctx.back ? ctx.back() : closeModal());
    const go = el.querySelector('[data-x=go]');
    if (go) go.onclick = async () => {
      const ids = [...el.querySelectorAll('.mg-item input:checked')].map((c) => c.value);
      if (!ids.length) { toast(T('Tick at least one item.'), true); return; }
      go.disabled = true;
      const r = await api('/api/migrate/apply', { method: 'POST', body: JSON.stringify({ workspace: ctx.workspace || '', items: ids }) }).catch((e) => ({ errors: [e.message] }));
      if (r.errors?.length) toast(T('Some items were not imported: {0}', String(r.errors[0]?.error || r.errors[0]?.why || r.errors[0])), true);
      if (r.imported?.length) toast(T('Imported {0}. MCP servers start when used; skills, rules, agents and prompts are in Customizations.', r.imported.length));
      await ctx.refresh?.();
      ctx.back ? ctx.back() : closeModal();
    };
  });
}

// ---------------------------------------------------------------- the Extensions tab
const SIDECAR_STATE = { running: 'Running', stopped: 'Stopped', backoff: 'Waiting to restart', crashed: 'Crashed', starting: 'Starting' };

export function extensionsTabHtml(ctx) {
  const { esc, T } = ctx;
  return `<div class="aux-actions" style="margin-bottom:10px"><button class="btn small" id="cu-ext-reload">${esc(T('Reload extensions'))}</button></div>
    <p class="sub" style="margin:0 0 10px">${esc(T('Extensions are JavaScript files that add tools, slash commands, panels and model routes: in .comedy/extensions for this project, in ~/.comedy/extensions for every project, or from a plugin. Sidecars are programs that run beside Comedy Harness. A project’s own extensions and sidecars run only after you approve them.'))}</p>
    <div id="cu-ext-body"><div class="aux-empty">${esc(T('Loading…'))}</div></div>`;
}

export async function mountExtensionsTab(el, ctx) {
  const { api, esc, T, toast, confirmDialog } = ctx;
  const box = el.querySelector('#cu-ext-body');
  if (!box) return;
  const ws = ctx.workspace || '';
  const q = `workspace=${encodeURIComponent(ws)}`;
  const [ext, sc, ch, fg] = await Promise.all([
    api(`/api/extensions?${q}`).catch((e) => ({ error: e.message, extensions: [], panels: [] })),
    api('/api/sidecars').catch((e) => ({ error: e.message, sidecars: [] })),
    api('/api/channels').catch(() => ({ channels: [], pendingApprovals: [] })),
    ws ? api(`/api/forge/status?${q}`).catch(() => null) : null,
  ]);
  if (!box.isConnected) return;
  const rerender = () => mountExtensionsTab(el, ctx);

  const extCards = (ext.extensions || []).map((x) => {
    const needsOk = x.source === 'project' && !x.contentApproved;
    const counts = Object.entries(x.counts || {}).filter(([, n]) => n).map(([k, n]) => `${k}: ${n}`).join(' · ');
    return `<div class="cust-card${needsOk ? ' needs-ok' : ''}">
      <div class="cust-card-head"><span class="notranslate">${esc(x.name)}</span><input type="checkbox" class="switch" data-ext-toggle="${esc(x.name)}" ${x.enabled ? 'checked' : ''} title="${esc(T('Use this extension'))}"></div>
      <div style="display:flex;gap:4px;flex-wrap:wrap"><span class="cust-badge">${esc(T(x.source === 'project' ? 'this project' : x.source === 'plugin' ? 'from a plugin' : 'yours, every project'))}</span>${x.loaded ? `<span class="cust-badge">${esc(T('loaded'))}</span>` : ''}</div>
      ${needsOk ? `<p class="ext-warn">${esc(T('This project extension runs code on your PC. Trust it?'))}</p>` : ''}
      ${x.error ? `<p class="ext-warn notranslate">${esc(x.error)}</p>` : ''}
      ${counts ? `<p class="mono notranslate">${esc(counts)}</p>` : ''}
      <p class="mono notranslate muted" style="font-size:11px;overflow-wrap:anywhere">${esc(x.file || '')}</p>
      ${x.source === 'project' ? `<div class="aux-actions">${needsOk ? `<button class="aux-mini" data-ext-trust="${esc(x.key)}">${esc(T('Trust'))}</button>` : `<button class="aux-mini danger" data-ext-revoke="${esc(x.key)}">${esc(T('Revoke'))}</button>`}</div>` : ''}
    </div>`;
  }).join('');
  const panels = (ext.panels || []).map((p) => `<button class="aux-mini" data-ext-panel="${esc(p.id)}">${esc(p.title || p.id)}${p.badge ? ` <span class="cust-badge">${esc(String(p.badge))}</span>` : ''}</button>`).join('');

  const scCards = (sc.sidecars || []).map((s) => {
    const state = SIDECAR_STATE[s.status] || s.status;
    const crashed = s.status === 'crashed' && s.restarts ? T('Crashed after {0} restarts', s.restarts) : '';
    const info = [T(state), s.pid ? `pid ${s.pid}` : '', s.restarts && !crashed ? T('{0} restarts', s.restarts) : ''].filter(Boolean).join(' · ');
    const acts = !s.valid ? '' : !s.approved
      ? `<button class="aux-mini" data-sc="approve" data-key="${esc(s.key)}">${esc(T('Approve'))}</button>`
      : `${s.status === 'running' ? `<button class="aux-mini" data-sc="stop" data-name="${esc(s.name)}">${esc(T('Stop'))}</button><button class="aux-mini" data-sc="restart" data-name="${esc(s.name)}">${esc(T('Restart'))}</button>` : `<button class="aux-mini" data-sc="start" data-name="${esc(s.name)}">${esc(T('Start'))}</button>`}<button class="aux-mini" data-sc="logs" data-name="${esc(s.name)}">${esc(T('Logs'))}</button><button class="aux-mini danger" data-sc="revoke" data-key="${esc(s.key)}">${esc(T('Revoke'))}</button>`;
    return `<div class="cust-card">
      <div class="cust-card-head"><span class="notranslate">${esc(s.name)}</span><span class="cust-badge">${esc(info)}</span></div>
      ${s.description ? `<p class="notranslate">${esc(s.description)}</p>` : ''}
      <p class="mono notranslate" style="overflow-wrap:anywhere">${esc([s.command, ...(s.args || [])].join(' '))}</p>
      ${!s.valid ? `<p class="ext-warn notranslate">${esc(s.error)}</p>` : !s.approved ? `<p class="ext-warn">${esc(T('Approve this sidecar? It runs a program on your PC.'))}</p>` : ''}
      ${crashed || s.lastError ? `<p class="ext-warn notranslate">${esc([crashed, s.lastError].filter(Boolean).join(': '))}</p>` : ''}
      ${acts ? `<div class="aux-actions">${acts}</div>` : ''}
    </div>`;
  }).join('');

  const pend = (ch.pendingApprovals || []).map((p) => `<div class="cust-card">
      <div class="cust-card-head"><span class="notranslate">${esc(p.tool || '')}</span><span class="cust-badge notranslate">${esc(p.channelId || '')}</span></div>
      ${p.reason ? `<p class="notranslate">${esc(p.reason)}</p>` : ''}
      <p class="mono notranslate" style="overflow-wrap:anywhere">${esc(JSON.stringify(p.args || {}).slice(0, 300))}</p>
      <div class="aux-actions"><button class="aux-mini" data-ch-allow="${esc(p.id)}" data-ch="${esc(p.channelId)}">${esc(T('Allow'))}</button><button class="aux-mini danger" data-ch-deny="${esc(p.id)}" data-ch="${esc(p.channelId)}">${esc(T('Deny'))}</button></div>
    </div>`).join('');
  const chans = (ch.channels || []).map((c) => `<div class="cust-card">
      <div class="cust-card-head"><span class="notranslate">${esc(c.name || c.id)}</span><span class="cust-badge">${esc(T(c.status?.connected === false ? 'not connected' : 'connected'))}</span></div>
      ${c.description ? `<p class="notranslate">${esc(c.description)}</p>` : ''}
      <p class="mono notranslate">${esc([c.kind, c.pendingApprovals ? T('{0} waiting for your OK', c.pendingApprovals) : ''].filter(Boolean).join(' · '))}</p>
    </div>`).join('');

  const forge = !ws ? `<div class="aux-empty">${esc(T('Open a project folder to see its Git forge.'))}</div>`
    : !fg?.detected ? `<div class="aux-empty">${esc(fg?.error || T('This folder has no GitHub, GitLab, Gitea or Forgejo remote.'))}</div>`
    : `<div class="cust-grid"><div class="cust-card">
      <div class="cust-card-head"><span class="notranslate">${esc(fg.detected.repo ? [fg.detected.repo.owner, fg.detected.repo.repo].filter(Boolean).join('/') || fg.detected.repo.projectPath : fg.detected.host)}</span><span class="cust-badge notranslate">${esc(fg.detected.kind)}</span></div>
      <p class="mono notranslate">${esc(fg.detected.host || '')}</p>
      <p>${esc(fg.auth?.error ? fg.auth.error : fg.auth?.authenticated ? (fg.auth.login ? T('Signed in as {0} ({1})', fg.auth.login, fg.auth.source || '') : T('A token is set ({0})', fg.auth.source || '')) : T('No token: public repositories only. Set one in Settings → Models & keys, or with the forge’s own CLI.'))}</p>
    </div></div>`;

  box.innerHTML = `${ext.error ? `<p class="ext-warn notranslate">${esc(ext.error)}</p>` : ''}
    <h3 class="wh-h">${esc(T('Extensions'))}${typeof ext.generation === 'number' ? ` <span class="muted" style="font-weight:400">${esc(T('(gen {0})', ext.generation))}</span>` : ''}</h3>
    ${panels ? `<div class="aux-actions" style="margin:0 0 8px">${panels}</div>` : ''}
    <div class="cust-grid">${extCards || `<div class="aux-empty">${esc(T('No extensions yet.'))}</div>`}</div>
    <h3 class="wh-h">${esc(T('Sidecars'))}</h3>
    <div class="cust-grid">${scCards || `<div class="aux-empty">${esc(T('No sidecars yet. A sidecar is a .json manifest in .comedy/sidecars or ~/.comedy/sidecars.'))}</div>`}</div>
    <h3 class="wh-h">${esc(T('Channels'))}</h3>
    ${pend ? `<div class="cust-grid" style="margin-bottom:8px">${pend}</div>` : ''}
    <div class="cust-grid">${chans || `<div class="aux-empty">${esc(T('No chat apps connected. An extension or plugin adds one.'))}</div>`}</div>
    <h3 class="wh-h">${esc(T('Git forge'))}</h3>
    ${forge}`;

  const post = (path, body) => api(path, { method: 'POST', body: JSON.stringify(body) }).catch((e) => ({ ok: false, error: e.message }));
  box.querySelectorAll('[data-ext-toggle]').forEach((c) => c.onchange = async () => { await post('/api/extensions/toggle', { workspace: ws, name: c.dataset.extToggle, enabled: c.checked }); rerender(); });
  box.querySelectorAll('[data-ext-trust]').forEach((b) => b.onclick = async () => {
    if (!(await confirmDialog(T('Trust this extension?'), T('It runs as JavaScript in Comedy Harness, with the same rights as the app. Trust it only if you know what it does.'), T('Trust')))) return;
    const r = await post('/api/extensions/trust', { workspace: ws, key: b.dataset.extTrust, trust: true });
    if (r.error) toast(r.error, true);
    rerender();
  });
  box.querySelectorAll('[data-ext-revoke]').forEach((b) => b.onclick = async () => { await post('/api/extensions/trust', { workspace: ws, key: b.dataset.extRevoke, trust: false }); rerender(); });
  box.querySelectorAll('[data-ext-panel]').forEach((b) => b.onclick = async () => {
    const r = await post('/api/extensions/panel', { id: b.dataset.extPanel, workspace: ws, sessionId: ctx.sessionId || '' });
    if (r.error || !r.html) { toast(r.error || T('The panel is empty.'), true); return; }
    // An extension's panel runs in a sandboxed frame: its own scripts, no access to the app or its data.
    ctx.openModal(`<h2 class="notranslate">${esc(r.title || r.id)}</h2><iframe class="ext-panel" sandbox="allow-scripts" referrerpolicy="no-referrer"></iframe>
      <div class="modal-actions"><div class="spacer"></div><button class="btn" data-x="back">${esc(T('Back'))}</button></div>`, (m) => {
      m.querySelector('iframe').srcdoc = r.html;
      m.querySelector('[data-x=back]').onclick = () => ctx.back();
    });
  });
  box.querySelectorAll('[data-sc]').forEach((b) => b.onclick = async () => {
    const k = b.dataset.sc;
    if (k === 'approve') {
      if (!(await confirmDialog(T('Approve this sidecar?'), T('It runs a program on your PC.'), T('Approve')))) return;
      const r = await post('/api/sidecars/approve', { key: b.dataset.key, approve: true }); if (r.error) toast(r.error, true);
    } else if (k === 'revoke') {
      await post('/api/sidecars/approve', { key: b.dataset.key, approve: false });
    } else if (k === 'logs') {
      const r = await api(`/api/sidecars/logs?name=${encodeURIComponent(b.dataset.name)}&limit=300`).catch((e) => ({ logs: [], error: e.message }));
      const text = (r.logs || []).map((l) => (typeof l === 'string' ? l : `${l.stream === 'stderr' ? '! ' : ''}${l.text ?? ''}`)).join('\n');
      ctx.openModal(`<h2>${esc(T('Logs: {0}', b.dataset.name))}</h2><pre class="notranslate sc-logs">${esc(text || T('Nothing logged yet.'))}</pre>
        <div class="modal-actions"><div class="spacer"></div><button class="btn" data-x="back">${esc(T('Back'))}</button></div>`, (m) => { m.querySelector('[data-x=back]').onclick = () => ctx.back(); });
      return;
    } else {
      const r = await post(`/api/sidecars/${k}`, { name: b.dataset.name });
      if (r.ok === false) toast(r.error || T('It did not work.'), true);
    }
    rerender();
  });
  box.querySelectorAll('[data-ch-allow],[data-ch-deny]').forEach((b) => b.onclick = async () => {
    const allow = !!b.dataset.chAllow;
    await post(`/api/channels/${encodeURIComponent(b.dataset.ch)}/approval`, { id: b.dataset.chAllow || b.dataset.chDeny, decision: allow, by: 'user' });
    rerender();
  });
  const reload = el.querySelector('#cu-ext-reload');
  if (reload) reload.onclick = async () => {
    reload.disabled = true;
    const r = await post('/api/reload', { workspace: ws });
    reload.disabled = false;
    if (r.ok === false || r.error) toast(r.error || T('It did not work.'), true);
    else toast(T('Reloaded (gen {0}): {1} extension(s), {2} tool(s), {3} command(s).', r.generation ?? '?', r.extensions?.extensions?.length || 0, r.extensions?.tools?.length || 0, r.extensions?.commands?.length || 0));
    rerender();
  };
}
