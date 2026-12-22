// The Customizations window: guides, rules, plugins, MCP servers, hooks and tools, moved out of public/app.js.
import { many, num, t as T, tl as Tl, tr as trUi } from '/i18n.js';
import { isVirtualModel } from '/lib/router.js';
import { TOOL_HINTS } from '/findtool.js';
import { toolSources, toolTotal, toolsHtml } from '/toolsview.js';
import { moreList } from '/morelist.js';
import { extensionsTabHtml, mountExtensionsTab } from '/custmore.js';
import { cursorLater } from '/bykeys.js';
import { astIsDownload } from '/shellast.js';

export function createCustomizationsUi({
  $, DOWNLOAD_RE, MODES, TOOL_DEFS, activeModel, agoText, api, backdropCloses, closeModal, confirmDialog, ensureMcp,
  esc, formDialog, heldTools, hookLists, loadMcpTools, loadReaTools, makeSession, mcpServersOf, modalShows,
  modelInfo, mods, openModal, openModels, openSkills, physicalModelFor, physicalModels, putSettings, skillDoctor,
  skillTraits, sourceLabel, state, toast, toolCatalog, toolItems, toolsFor, toolsOff, undoToast, wireRemovals,
  wsName, live,
}) {
  // CodeGraph's routes answer a problem as { error: code, detail } (lib/codegraph.js); this is what each code tells the user.
  function cgErrorText(code, detail) {
    return {
      'no-folder': T('Open a chat with a project folder to index its code.'),
      home: T('CodeGraph indexes a project, not your whole home folder or a drive. Open a project folder.'),
      remote: T('This chat’s folder is on another computer, so CodeGraph can’t index it from here.'),
      'not-installed': T('CodeGraph isn’t installed.'),
    }[code] || T('CodeGraph couldn’t do it: {0}', detail || code || '');
  }
  async function cgCall(path, body) {
    try {
      const r = await fetch(path, { method: 'POST', headers: { 'x-comedy': '1', 'content-type': 'application/json' }, body: JSON.stringify(body) });
      const j = await r.json().catch(() => ({}));
      return r.ok && !j.error ? j : { error: j.error || 'failed', detail: j.detail || `${r.status} ${r.statusText}` };
    } catch (e) { return { error: 'failed', detail: e.message }; }
  }

  // The parts of Customizations in public/custmore.js; back returns to the tab they were opened from.
  function custMoreCtx(ws, tab) {
    return {
      api, esc, T, toast, confirmDialog, openModal, closeModal, workspace: ws || '', sessionId: state.current?.id || '',
      back: () => openCustomizationsModal(tab),
      refresh: async () => { state.settings = await api('/api/settings'); },
    };
  }

  const toolsOpen = new Set(['built-in']);
  function toolsNow() {
    const s = state.current || makeSession({}); const model = modelInfo(s.model) || activeModel(); if (!model) return { sources: [], model: null, s };
    const m = isVirtualModel(model) ? physicalModelFor(s) || physicalModels()[0] || model : model;
    const all = toolCatalog(s, m, null, false, false); const held = heldTools(s, all); const loaded = new Set(toolsFor(s, m, null, false, false).map((t) => t.function.name));
    const servers = s.mode === 'chat' ? [] : mcpServersOf(s).filter((x) => !(x.toolDefs || []).length).map((x) => ({ name: x.name, plugin: x.plugin, state: x.state, error: x.error }));
    const about = Object.fromEntries(Object.entries(TOOL_DEFS).map(([n, d]) => [n, { description: d.description, hint: TOOL_HINTS[n] || '' }]));
    return { s, model: m, sources: toolSources({ items: toolItems(s, m, all.filter((n) => !held.has(n)), loaded), off: toolsOff(s, m, all), servers, about }) };
  }
  async function openCustomizationsModal(tab = 'skills') {
    const ws = state.current?.workspace || state.settings.defaultWorkspace;
    const cust = await api(`/api/customizations?workspace=${encodeURIComponent(ws)}`).catch(() => state.customizations || { skills: [], rules: [], mcpServers: [], rea: {} });
    state.customizations = cust;
    // RTK (a built-in plugin) counts on every tab: its status is read once and remembered; the Plugins tab reads it
    // fresh, with its savings.
    const [plugs, modList, rtk] = await Promise.all([api('/api/plugins').catch(() => ({ plugins: [], marketplaces: [] })), api('/api/mods').catch(() => ({ mods: [] })), tab === 'plugins' ? api('/api/rtk').catch(() => null) : state.rtkFound === undefined ? api('/api/rtk?gain=0').catch(() => null) : null]);
    if (rtk) state.rtkFound = !!rtk.found;
    if (tab === 'tools' && state.current && state.current.mode !== 'chat') await ensureMcp(state.current).catch(() => {});
    let tools = null;
    const tabs = [['plugins', T('Plugins ({0})', (plugs?.plugins?.length || 0) + (state.rtkFound ? 1 : 0))], ['skills', `Skills (${cust.skills?.length || 0})`], ['tools', T('Tools ({0})', num(toolTotal((tools = toolsNow()).sources)))], ['rules', `Rules (${cust.rules?.length || 0})`], ['agents', T('Helper Agents ({0})', cust.agents?.length || 0)], ['rea', 'REA'], ['mcp', 'MCP & Local Models'], ['extensions', T('Extensions & Sidecars')]];
    let body = '';
    if (tab === 'agents') {
      // Your own helper agents (lib/agents.js): what each may use, which model, how many steps, its own Git copy.
      body = `<p class="sub" style="margin:0 0 10px">${esc(T('Helpers the AI can hand work to with delegate_task. Each is a Markdown file with its own tools, model and instructions: in .comedy/agents or .agents/agents for this project, or in ~/.comedy/agents for every project. The README has an example.'))}</p>
    <div class="cust-grid">${(cust.agents || []).map((a) => `<div class="cust-card">
      <div class="cust-card-head"><span class="notranslate">${esc(a.name)}</span><span class="cust-badge">${esc(Tl(a.scope === 'workspace' ? 'this project' : 'yours, every project'))}</span></div>
      ${a.description ? `<p class="notranslate">${esc(a.description)}</p>` : ''}
      <p class="mono notranslate" style="font-size:11.5px">${esc([a.tools ? a.tools.join(', ') : T('all tools'), a.model || T('the chat’s model'), many(a.steps, '1 step', '{0} steps'), a.isolation === 'worktree' ? T('own Git copy') : ''].filter(Boolean).join(' · '))}</p>
      <p class="mono notranslate muted" style="font-size:11px;overflow-wrap:anywhere">${esc(a.path)}</p>
    </div>`).join('') || `<div class="aux-empty">${esc(T('No helper agents here yet'))}</div>`}</div>`;
    }
    if (tab === 'tools') {
      // Every tool the model has here (public/toolsview.js), the same list the AI gets from find_tool.
      const off = tools.sources.reduce((n, x) => n + x.parts.reduce((k, p) => k + p.tools.filter((t) => t.why).length, 0), 0);
      body = tools.model ? `<p class="sub" style="margin:0 0 10px">${T('What {0} can use in this chat, in {1}. “Ready” tools go with every message; the others load by themselves when the AI needs them.', `<b class="notranslate">${esc(tools.model.name)}</b>`, `<b>${esc(T(MODES[tools.s.mode]?.label || tools.s.mode))}</b>`)}${off ? ` ${esc(many(off, '1 more isn’t available here: it is gray, with the reason.', '{0} more aren’t available here: they are gray, with the reason.'))}` : ''}</p>
      <div class="field"><input type="text" id="tv-q" value="${esc(live.toolsQuery)}" placeholder="${esc(T('Search Tools by Name or by What They Do'))}" aria-label="${esc(T('Search Tools by Name or by What They Do'))}" spellcheck="false"></div><div id="tv-list"></div>` : `<div class="aux-empty">${esc(T('No model available yet'))}</div>`;
    } else if (tab === 'plugins') {
      // Plugins (lib/plugins.js): installed ones, the marketplaces you added, and the mods (yours and the plugins').
      const partsLine = (x) => (x ? [x.commands?.length && T('commands: {0}', x.commands.length), x.skills?.length && T('skills: {0}', x.skills.length), x.agents?.length && T('helper agents: {0}', x.agents.length), x.hooks && T('hooks'), x.mcpServers?.length && T('MCP servers: {0}', x.mcpServers.length), x.mods?.length && T('mods: {0}', x.mods.length)].filter(Boolean).join(' · ') : '');
      body = `<div class="aux-actions" style="margin-bottom:10px">
      <button class="btn small primary" id="cu-plugin-install">+ ${esc(T('Install Plugin'))}</button>
      <button class="btn small" id="cu-market-add">+ ${esc(T('Add Marketplace'))}</button>
    </div>
    <p class="sub" style="margin:0 0 10px">${esc(T('A plugin bundles skills, slash commands, helper agents, hooks, MCP servers and mods. Install one from a folder, a .zip, a Git repository, GitHub (owner/repo), npm (npm:name) or a marketplace; an MCP bundle (.mcpb or .dxt) installs as an MCP server.'))}</p>
    <div class="cust-grid">${rtk ? `<div class="cust-card">
      <div class="cust-card-head"><span class="notranslate">RTK${rtk.version ? ` <span class="muted">${esc(rtk.version.replace(/^rtk\s*/i, ''))}</span>` : ''}</span>${rtk.found ? `<input type="checkbox" class="switch" id="cu-rtk" ${rtk.enabled ? 'checked' : ''}>` : ''}</div>
      <div style="display:flex;gap:4px;flex-wrap:wrap"><span class="cust-badge">${esc(Tl('built-in'))}</span><span class="cust-badge">${esc(Tl('command output'))}</span></div>
      <p>${esc(T('Rust Token Killer: commands it knows (git, tests, builds, listings) run with their output compressed before the AI reads it, so it uses fewer tokens.'))}</p>
      ${rtk.found ? (rtk.gain ? `<pre class="rea-box notranslate" style="max-height:132px;font-size:11px">${esc(rtk.gain.split('\n').slice(0, 9).join('\n'))}</pre>` : '')
          : `<p class="muted">${esc(state.info.platform === 'win32' ? T('Not installed, so commands run unchanged. To use it, install RTK (winget install rtk-ai.rtk) and restart Comedy Harness.') : T('Not installed, so commands run unchanged. To use it, install RTK (github.com/rtk-ai/rtk) and restart Comedy Harness.'))}</p>`}
    </div>` : ''}${(plugs.plugins || []).map((x) => `<div class="cust-card">
      <div class="cust-card-head"><span class="notranslate">${esc(x.name)}${x.version ? ` <span class="muted">${esc(x.version)}</span>` : ''}</span><input type="checkbox" class="switch" data-plugin-toggle="${esc(x.name)}" ${x.enabled !== false ? 'checked' : ''}></div>
      <div style="display:flex;gap:4px;flex-wrap:wrap"><span class="cust-badge">${esc(x.kind === 'mcpb' ? T('MCP Bundle') : Tl('plugin'))}</span></div>
      ${x.description ? `<p class="notranslate">${esc(x.description)}</p>` : ''}
      ${partsLine(x.parts) ? `<p class="mono">${esc(partsLine(x.parts))}</p>` : ''}
      ${x.source ? `<p class="mono notranslate muted" style="font-size:11px;overflow-wrap:anywhere">${esc(x.source)}</p>` : ''}
      <div class="aux-actions">${x.source ? `<button class="aux-mini" data-plugin-update="${esc(x.name)}">${esc(T('Update'))}</button>` : ''}<button class="aux-mini danger" data-plugin-remove="${esc(x.name)}">${esc(T('Remove'))}</button></div>
    </div>`).join('') || `<div class="aux-empty">${esc(T('No plugins yet'))}</div>`}</div>
    <h3 style="font-size:13px;margin:16px 0 8px">${esc(T('Marketplaces'))}</h3>
    <div class="cust-grid">${(plugs.marketplaces || []).map((mk) => `<div class="cust-card">
      <div class="cust-card-head"><span class="notranslate">${esc(mk.name)}</span></div>
      ${mk.description ? `<p class="notranslate">${esc(mk.description)}</p>` : ''}
      <p class="mono notranslate muted" style="font-size:11px;overflow-wrap:anywhere">${esc(mk.source)}</p>
      <div class="aux-actions"><button class="aux-mini" data-market-browse="${esc(mk.name)}">${esc(T('Browse'))}</button><button class="aux-mini" data-market-update="${esc(mk.source)}">${esc(T('Update'))}</button><button class="aux-mini danger" data-market-remove="${esc(mk.name)}">${esc(T('Remove'))}</button></div>
    </div>`).join('') || `<div class="aux-empty">${esc(T('No marketplaces yet'))}</div>`}</div>
    <h3 style="font-size:13px;margin:16px 0 8px">${esc(T('Mods'))}</h3>
    <p class="sub" style="margin:0 0 8px">${esc(T('Mods are small scripts that react to what the app does: put one in ~/.comedy/mods (name.js). Each runs on its own, with no network and no access to your files; it can show a status line, a pane, a toast or a note for the AI.'))}</p>
    <div class="cust-grid">${(modList.mods || []).map((md) => `<div class="cust-card">
      <div class="cust-card-head"><span class="notranslate">${esc(md.name)}</span><input type="checkbox" class="switch" data-mod-toggle="${esc(md.name)}" ${md.enabled ? 'checked' : ''}></div>
      <span class="cust-badge${md.source.startsWith('plugin ') ? ' notranslate' : ''}" style="align-self:flex-start">${esc(md.source === 'yours' ? Tl('yours') : md.source.startsWith('plugin ') ? `${Tl('plugin')}: ${md.source.slice(7)}` : Tl(md.source))}</span>
    </div>`).join('') || `<div class="aux-empty">${esc(T('No mods yet'))}</div>`}</div>`;
    } else if (tab === 'skills') {
      body = `<div class="aux-actions" style="margin-bottom:10px">
      <button class="btn small primary" id="cu-new-skill">+ Create SKILL.md</button>
      <button class="btn small" id="cu-slash-skills">Manage /slash Prompt Skills (${(cust.promptSkills || []).length})</button>
      <button class="btn small" id="cu-skill-doctor">Check Skills</button>
    </div>
    <div class="cust-grid">${(cust.skills || []).map((k) => `<div class="cust-card">
      <div class="cust-card-head"><span class="notranslate">${esc(k.name)}</span><input type="checkbox" class="switch" data-skill-toggle="${esc(k.name)}" ${k.enabled ? 'checked' : ''}></div>
      <div style="display:flex;gap:4px;flex-wrap:wrap"><span class="cust-badge">${esc(Tl(sourceLabel(k.source || k.scope) || 'skill'))}</span></div>
      ${k.description ? `<p class="notranslate">${esc(k.description)}</p>` : '<p>No description</p>'}
      ${skillTraits(k) ? `<p class="mono" style="font-size:11px">${esc(skillTraits(k))}</p>` : ''}
      <div class="aux-actions"><button class="aux-mini" data-skill-view="${esc(k.name)}">Inspect</button><button class="aux-mini" data-skill-adjust="${esc(k.name)}">Adjust</button></div>
    </div>`).join('') || '<div class="aux-empty">No SKILL.md files found</div>'}</div>`;
    } else if (tab === 'rules') {
      const wsRule = (cust.rules || []).find((r) => r.name === 'COMEDY.md') || (cust.rules || []).find((r) => r.name === 'AGENTS.md');
      // Every rules file the AI follows here (lib/rules.js), and the hooks (lib/hooks.js).
      // A card shows the start of the file as plain text: no <!-- markers -->, heading marks or code ticks, cut at a word.
      const rulePreview = (text) => {
        const t = String(text || '').replace(/<!--[\s\S]*?(?:-->|$)/g, ' ').replace(/^\s{0,3}(?:#{1,6}|[-*>]|\d+\.)\s+/gm, '')
          .replace(/[`*_]{1,3}([^`*_\n]+)[`*_]{1,3}/g, '$1').replace(/\s+/g, ' ').trim();
        return t.length > 140 ? `${t.slice(0, 140).replace(/\s+\S*$/, '')}…` : t;
      };
      const SCOPE = { user: 'yours, every project', parent: 'a folder above', workspace: 'this project', local: 'your private notes' };
      const files = (cust.rules || []).filter((r) => !r.isCustom);
      const hooks = cust.hooks || [];
      const pendingFiles = [...new Map(hooks.filter((h) => h.source === 'project' && !h.trusted).map((h) => [h.key, h])).values()];
      const allowedFiles = [...new Map(hooks.filter((h) => h.source === 'project' && h.trusted).map((h) => [h.key, h])).values()];
      body = `<div class="aux-actions" style="margin-bottom:10px"><button class="btn small primary" id="cu-new-rule">+ New Global Rule</button></div>
      <div class="field"><label>Workspace Rule File (<code>${esc(wsRule?.name || 'COMEDY.md')}</code> in ${esc(wsName(ws))})</label>
        <textarea id="cu-ws-rule" placeholder="Write workspace rules read automatically on every run…">${esc(wsRule?.content || '')}</textarea>
        <div class="aux-actions"><button class="btn small" id="cu-save-ws-rule">${esc(T('Save {0}', wsRule?.name || 'COMEDY.md'))}</button></div>
      </div>
      ${files.length ? `<div class="group-label">Rules Files the AI Follows Here</div><div class="cust-grid">${files.map((r) => `<div class="cust-card">
        <div class="cust-card-head"><span class="notranslate mono" title="${esc(r.path)}" data-keep="title">${esc(r.name)}</span><span class="cust-badge">${esc(Tl(SCOPE[r.scope] || r.scope))}</span></div>
        ${r.paths ? `<p class="muted">${esc(T('Only for: {0}', r.paths.join(', ')))}</p>` : ''}<p class="notranslate">${esc(rulePreview(r.content))}</p>
      </div>`).join('')}</div>` : ''}
      <div class="cust-grid">${(cust.rules || []).filter((r) => r.isCustom).map((r) => `<div class="cust-card">
        <div class="cust-card-head"><span class="notranslate" title="${esc(r.name)}" data-keep="title">${esc(r.name)}</span><button class="aux-mini" data-rule-edit="${esc(r.id)}">${esc(T('Edit'))}</button><button class="aux-mini danger" data-rule-del="${esc(r.id)}">Delete</button></div>
        <p class="notranslate">${esc(rulePreview(r.content))}</p>
      </div>`).join('')}</div>
      <div class="group-label">Hooks</div>
      <p class="muted" style="font-size:12px;margin:0 0 8px">Your own commands that run at points of the AI’s work, from ~/.comedy/hooks.json (yours) and a project’s .comedy/hooks.json (only once you allow it). The README explains the format.</p>
      ${hooks.length ? `<div class="cust-grid">${hooks.map((h) => `<div class="cust-card">
        <div class="cust-card-head"><span class="mono notranslate">${esc(h.event)}${h.matcher ? ` · ${esc(h.matcher)}` : ''}</span><span class="cust-badge">${h.source === 'user' ? esc(Tl('yours')) : h.trusted ? esc(Tl('project')) : esc(Tl('waiting for your OK'))}</span></div>
        <p class="notranslate mono" style="font-size:11.5px">${esc(h.command || h.url)}</p>
      </div>`).join('')}</div>` : '<p class="muted" style="font-size:12px">No hooks here</p>'}
      ${pendingFiles.map((h) => `<div class="aux-actions"><button class="btn small primary" data-hook-trust="${esc(h.key)}">${esc(T('Allow the Hooks in {0}', h.file))}</button></div>`).join('')}
      ${allowedFiles.map((h) => `<div class="aux-actions"><button class="btn small" data-hook-untrust="${esc(h.key)}">${esc(T('Stop Allowing {0}', h.file))}</button></div>`).join('')}`;
    } else if (tab === 'rea') {
      const rea = cust.rea || {};
      const count = state.reaTools?.length || rea.tools || 0;
      body = `<div class="cust-card">
        <div class="cust-card-head"><span>Reverse Engineer Anything (REA)</span><span class="cust-badge">${rea.found ? `Installed · ${esc(rea.version)}` : 'Not Installed'}</span></div>
        <p>${rea.found ? `Built in. Every AI finds REA’s ${count || ''} tools by itself when a task needs them (they are named rea_…), and the reverse-engineer-anything guide shows how to use them. Mention REA, or ask to reverse engineer an app, file or page.` : esc(T('REA gives every AI its reverse-engineering tools. Comedy Harness installs it by itself in the background; if it is still missing, open Settings → General → Code Intelligence and press Install Missing.'))}</p>
        ${rea.found ? `<p class="mono">${esc(rea.dir)}</p>` : ''}
        <div class="aux-actions"><button class="btn small" id="rea-refresh">Reload REA’s Tools</button></div>
        <div id="rea-out" class="rea-box hidden" style="margin-top:6px"></div>
      </div>`;
    } else if (tab === 'mcp') {
      // Each server with what it is doing (lib/mcpservers.js statusOf) and what can be done with it here.
      const badge = (m) => ({ 'built-in': 'built-in', workspace: 'project .mcp.json', plugin: 'plugin' }[m.source] ||(m.addedBy === 'ai' ? 'added by an AI' : 'added here'));
      const n = (m) => (m.tools || []).length;
      const stateText = (m) => (m.source === 'built-in' && m.builtIn !== 'codegraph' ? T('Built in: {0} tools as rea_*. See the REA tab.', num(state.reaTools?.length || 0)) : {
        running: `Connected · ${n(m)} tools`, ready: `Ready · ${n(m)} tools (starts when an AI uses it)`, starting: 'Starting…',
        'not-started': 'Not started yet. Connect starts it and reads its tools.', 'not-connected': 'Not connected yet. Its first start may download it, so it waits for Connect.',
        failed: `Failed: ${m.error || 'couldn’t start'}`, off: 'Turned Off', 'needs-auth': 'This server asks you to sign in. Sign in opens its sign-in page in your browser.',
        'needs-ok': 'Listed in this project’s .mcp.json. Allow it to let Comedy Harness start it.',
      }[m.state] || '');
      const actions = (m) => {
        if (m.source === 'built-in') return '';
        const b = [];
        if (m.state === 'needs-ok') b.push(`<button class="aux-mini" data-mcp-trust="${esc(m.name)}">Allow and Connect</button>`);
        else if (m.state === 'needs-auth') b.push(`<button class="aux-mini" data-mcp-signin="${esc(m.name)}">Sign In</button>`);
        else if (!m.disabled) b.push(`<button class="aux-mini" data-mcp-connect="${esc(m.name)}">${m.tools ? 'Reload Tools' : 'Connect'}</button>`);
        if (m.signedIn) b.push(`<button class="aux-mini" data-mcp-signout="${esc(m.name)}">Sign Out</button>`);
        if (m.source === 'comedy') {
          b.push(`<button class="aux-mini" data-mcp-edit="${esc(m.name)}">Edit</button>`, `<button class="aux-mini" data-mcp-toggle="${esc(m.name)}" data-on="${m.disabled ? '1' : ''}">${m.disabled ? 'Turn On' : 'Turn Off'}</button>`, `<button class="aux-mini danger" data-mcp-del="${esc(m.name)}">Remove</button>`);
        } else if (m.trusted) b.push(`<button class="aux-mini danger" data-mcp-untrust="${esc(m.name)}">Stop Allowing</button>`);
        return `<div class="aux-actions">${b.join('')}</div>`;
      };
      // CodeGraph, the built-in code map (lib/codegraph.js): its own card with the project's index and what can be done
      // with it; the generic list below leaves its server entry out.
      const cg = await api(`/api/codegraph?workspace=${encodeURIComponent(ws || '')}`).catch(() => null);
      const cgCard = cg ? (() => {
        const p = cg.project;
        const pend = typeof p?.pending === 'number' ? p.pending : (p?.pending?.added || 0) + (p?.pending?.modified || 0) + (p?.pending?.removed || 0);
        let info;
        let btns = '';
        if (!cg.found) info = T('Not installed, so the AI searches code the usual way. To use it, install CodeGraph (npm install -g @colbymchenry/codegraph), then open this tab again.');
        else if (!p) info = cgErrorText(/^ssh:\/\//i.test(String(ws || '')) ? 'remote' : 'no-folder');
        else if (p.blocked) info = cgErrorText(p.blocked);
        else if (p.rebuilding) info = T('Indexing this project…');
        else if (p?.indexed) {
          info = (p.lastIndexed ? T('Indexed: {0}, {1}. Updated {2}.', many(p.files ?? 0, '1 file', '{0} files'), many(p.nodes ?? 0, '1 symbol', '{0} symbols'), agoText(new Date(p.lastIndexed).getTime())) : T('Indexed: {0}, {1}.', many(p.files ?? 0, '1 file', '{0} files'), many(p.nodes ?? 0, '1 symbol', '{0} symbols')))
            + (pend ? ` ${many(pend, '1 file changed since then.', '{0} files changed since then.')}` : '')
            + (p.reindexRecommended ? ` ${T('It was made by an older CodeGraph, so rebuild it for the best results.')}` : '');
          btns = `<button class="aux-mini" data-cg-index="">${esc(T('Update Index'))}</button><button class="aux-mini" data-cg-index="rebuild">${esc(T('Rebuild Index'))}</button><button class="aux-mini danger" data-cg-remove>${esc(T('Remove Index'))}</button>`;
        } else {
          info = T('This project isn’t indexed yet. Indexing reads its code once and keeps the map in a .codegraph folder inside it.');
          btns = `<button class="aux-mini" data-cg-index="">${esc(T('Index This Project'))}</button>`;
        }
        return `<div class="cust-card" id="cg-card" data-root="${esc(p?.root || '')}">
        <div class="cust-card-head"><span class="notranslate">CodeGraph${cg.version ? ` <span class="muted">${esc(cg.version)}</span>` : ''}</span><span class="cust-badge">${esc(Tl('built-in'))}</span></div>
        <p>${esc(T('A map of this project’s code: its functions, classes and what calls what. With it the AI finds the code it needs in one step (mcp_codegraph_explore) instead of searching file by file. It only reads, so it never asks.'))}</p>
        ${p?.root ? `<p class="mono notranslate muted" style="font-size:11px;overflow-wrap:anywhere">${esc(p.root)}${p.languages?.length ? esc(`  ·  ${p.languages.join(', ')}`) : ''}</p>` : ''}
        <p data-cg-state>${esc(info)}</p>
        ${btns ? `<div class="aux-actions">${btns}</div>` : ''}
      </div>`;
      })() : '';
      const listed = (cust.mcpServers || []).filter((m) => !(cg && m.builtIn === 'codegraph'));
      body = `<div class="aux-actions" style="margin-bottom:10px">
      <button class="btn small primary" id="cu-new-mcp">+ Add MCP Server</button>
      <button class="btn small" id="cu-open-models">Manage Local Ollama &amp; Cloud Keys</button>
    </div>
    <p class="sub" style="margin:0 0 10px">MCP (Model Context Protocol) servers give every AI more tools. Add one with the command line from its README (like <code>npx -y @modelcontextprotocol/server-memory</code>) or its URL; any AI can also add one itself with your OK. Their tools are named mcp_&lt;server&gt;_&lt;tool&gt; and ask before they run, except in Turbo.</p>
    <label class="check" style="margin:0 0 10px"><input type="checkbox" id="cu-mcp-sampling" ${state.settings.mcpSampling !== false ? 'checked' : ''}> <span>Let MCP servers ask the AI for an answer (sampling), with the model you used last.</span></label>
    <div class="cust-grid">${cgCard}${listed.map((m) => `<div class="cust-card">
      <div class="cust-card-head"><span class="notranslate">${esc(m.title || m.label || m.name)}</span><span class="cust-badge">${esc(Tl(badge(m)))}</span></div>
      <p class="${m.source === 'built-in' ? '' : 'mono'}">${esc((m.source === 'built-in' ? trUi(m.command) : m.command) || m.url || '(configured)')}${(m.envKeys || []).length ? esc(`  ·  ${m.envKeys.map((k) => `${k}=…`).join(' ')}`) : ''}${(m.headerKeys || []).length ? esc(`  ·  headers: ${m.headerKeys.join(', ')}`) : ''}</p>
      <p>${esc(stateText(m))}${m.signedIn ? ` · ${esc(T('signed in'))}` : ''}</p>
      ${n(m) ? `<p class="mono">${moreList(m.tools.map((t, i) => `${i ? ', ' : ''}${esc(t.tool)}`), 12, `mcp:${m.name}`)}</p>` : ''}
      ${actions(m)}
    </div>`).join('') || '<div class="aux-empty">No MCP servers yet. Click + Add MCP Server to add one.</div>'}</div>`;
    }

    if (tab === 'extensions') body = extensionsTabHtml(custMoreCtx(ws, tab)); // public/custmore.js fills it in
    openModal(`<h2>Customizations</h2>
    <div class="cust-tabs">${tabs.map(([k, l]) => `<button data-ctab="${k}" class="${k === tab ? 'on' : ''}">${esc(l)}</button>`).join('')}</div>
    <div class="cust-body">${body}</div>
    <div class="modal-actions"><div class="spacer"></div><button class="btn" data-x="close">Close</button></div>`, (el) => {
      $('#modal').classList.add('wide');
      el.querySelector('[data-x=close]').onclick = closeModal;
      el.querySelectorAll('[data-ctab]').forEach((b) => b.onclick = () => { if (b.dataset.ctab !== 'tools') live.toolsQuery = ''; openCustomizationsModal(b.dataset.ctab); });
      if (tab === 'tools' && $('#tv-list', el)) {
        const q = $('#tv-q', el); const list = $('#tv-list', el);
        const draw = () => { list.innerHTML = toolsHtml(tools.sources, { esc, T, Tl, many, moreList, open: toolsOpen, query: q.value.trim() }); };
        q.oninput = () => { live.toolsQuery = q.value; draw(); };
        list.onclick = (e) => { const b = e.target.closest('[data-tv-open]'); if (!b || q.value.trim()) return; const id = b.dataset.tvOpen; if (toolsOpen.has(id)) toolsOpen.delete(id); else toolsOpen.add(id); draw(); };
        draw(); cursorLater(() => q.focus(), 40);
      }
      if (tab === 'extensions') mountExtensionsTab(el, custMoreCtx(ws, tab));
      if (tab === 'plugins') {
        $('#cu-plugin-install', el).onclick = async () => {
          const v = await formDialog(T('Install Plugin'), [{ key: 'source', label: 'A folder, .zip / .mcpb file, Git URL, GitHub owner/repo, or npm:package', required: true, placeholder: 'owner/repo' }], T('Next'));
          if (v) await live.installPlugin(v.source.trim(), ws); else openCustomizationsModal('plugins');
        };
        $('#cu-market-add', el).onclick = async () => {
          const v = await formDialog(T('Add Marketplace'), [{ key: 'source', label: 'Where its marketplace.json is: a folder, Git URL or GitHub owner/repo', required: true, placeholder: 'owner/repo' }], T('Add'));
          if (v) await live.addMarketplace(v.source.trim()); openCustomizationsModal('plugins');
        };
        el.querySelectorAll('[data-plugin-toggle]').forEach((sw) => sw.onchange = async () => { await api('/api/plugins/toggle', { method: 'POST', body: JSON.stringify({ name: sw.dataset.pluginToggle, enabled: sw.checked }) }); await live.pluginsChanged(ws); });
        const rtkSw = $('#cu-rtk', el);
        if (rtkSw) rtkSw.onchange = async () => {
          try { await api('/api/rtk', { method: 'POST', body: JSON.stringify({ enabled: rtkSw.checked }) }); toast(T(rtkSw.checked ? 'RTK on: command output is compressed for the AI.' : 'RTK off: commands run unchanged.')); }
          catch (e) { rtkSw.checked = !rtkSw.checked; toast(e.message, true); }
        };
        el.querySelectorAll('[data-plugin-remove]').forEach((b) => b.onclick = async () => {
          if (!(await confirmDialog(T('Remove {0}?', b.dataset.pluginRemove), T('Its files and settings are deleted. You can install it again later.'), T('Remove')))) { openCustomizationsModal('plugins'); return; }
          await api('/api/plugins/remove', { method: 'POST', body: JSON.stringify({ name: b.dataset.pluginRemove }) }); await live.pluginsChanged(ws); openCustomizationsModal('plugins');
        });
        el.querySelectorAll('[data-plugin-update]').forEach((b) => b.onclick = async () => { const x = plugs.plugins.find((y) => y.name === b.dataset.pluginUpdate); if (x?.source) await live.installPlugin(x.source, ws); });
        el.querySelectorAll('[data-market-browse]').forEach((b) => b.onclick = () => live.browseMarketplace(b.dataset.marketBrowse, ws));
        el.querySelectorAll('[data-market-update]').forEach((b) => b.onclick = async () => { await live.addMarketplace(b.dataset.marketUpdate); openCustomizationsModal('plugins'); });
        wireRemovals(el, ws);
        el.querySelectorAll('[data-mod-toggle]').forEach((sw) => sw.onchange = async () => { await api('/api/mods/toggle', { method: 'POST', body: JSON.stringify({ name: sw.dataset.modToggle, enabled: sw.checked }) }); await mods.start(); });
      }
      if (tab === 'skills') {
        $('#cu-slash-skills', el).onclick = () => { closeModal(); openSkills(); };
        $('#cu-new-skill', el).onclick = async () => {
          const v = await formDialog('New Skill', [
            { key: 'name', label: 'New SKILL.md slug (e.g. code-review)', required: true },
            { key: 'description', label: 'Short Description' },
            { key: 'content', label: 'Skill Instructions (Markdown)', multiline: true, mono: true, value: '# Instructions\n1. Inspect files first.\n', required: true },
            ...(ws ? [{ key: 'scope', label: 'Saved For', value: 'workspace', options: [['workspace', 'This Project (.agents/skills)'], ['user', 'All My Projects (~/.agents/skills)']] }] : []),
          ]);
          if (!v) { openCustomizationsModal('skills'); return; }
          try { await api('/api/customizations', { method: 'POST', body: JSON.stringify({ action: 'create_md_skill', name: v.name.trim(), description: v.description.trim() || v.name.trim(), content: v.content, scope: v.scope || 'user', workspace: ws }) }); }
          catch (e) { toast(e.message, true); }
          openCustomizationsModal('skills');
        };
        $('#cu-skill-doctor', el).onclick = async () => { closeModal(); if (state.current) await skillDoctor(state.current); };
        // Adjust: your own description, whether the AI may pick it, its model and thinking level (kept in your settings).
        el.querySelectorAll('[data-skill-adjust]').forEach((b) => b.onclick = async () => {
          const k = cust.skills.find((x) => x.name === b.dataset.skillAdjust); if (!k) return;
          const v = await formDialog(T('Adjust {0}', k.name), [
            { key: 'description', label: 'Description (the AI picks skills by it)', value: k.description || '', multiline: true },
            { key: 'auto', label: 'The AI may use it by itself', value: k.autoinvoke === false ? 'no' : 'yes', options: [['yes', T('Yes')], ['no', T('No, Only When I Name It')]] },
            { key: 'model', label: 'Model When You Name It (provider:model, empty: the chat’s)', value: k.model || '', placeholder: 'ollama:qwen2.5-coder:7b' },
            { key: 'effort', label: 'Thinking When You Name It', value: k.effort || '', options: [['', T('The Chat’s')], ['off', T('Off')], ['on', T('On')], ['low', T('Low')], ['medium', T('Medium')], ['high', T('High')]] },
            ...(k.overridden ? [{ key: 'reset', label: 'Your Adjustments', value: 'keep', options: [['keep', T('Keep')], ['reset', T('Remove Them (back to the file)')]] }] : []),
          ]);
          if (!v) { openCustomizationsModal('skills'); return; }
          const override = v.reset === 'reset' ? null : { description: v.description.trim(), autoinvoke: v.auto !== 'no', model: v.model.trim(), ...(v.effort ? { effort: v.effort } : {}) };
          state.customizations = await api('/api/customizations', { method: 'POST', body: JSON.stringify({ action: 'skill_override', name: k.name, override, workspace: ws }) });
          openCustomizationsModal('skills');
        });
        el.querySelectorAll('[data-skill-toggle]').forEach((sw) => sw.onchange = async () => {
          state.customizations = await api('/api/customizations', { method: 'POST', body: JSON.stringify({ action: 'toggle_skill', name: sw.dataset.skillToggle, enabled: sw.checked, workspace: ws }) });
        });
        el.querySelectorAll('[data-skill-view]').forEach((b) => b.onclick = () => {
          const k = cust.skills.find((x) => x.name === b.dataset.skillView); if (!k) return;
          openModal(`<h2>Skill: ${esc(k.name)}</h2><p class="sub mono">${esc(k.path)}</p><div class="rea-box" style="max-height:55vh">${esc(k.content)}</div><div class="modal-actions"><button class="btn" data-x="back">Back</button><button class="btn" data-x="close">Close</button></div>`, (mEl) => {
            mEl.querySelector('[data-x=back]').onclick = () => openCustomizationsModal('skills');
            mEl.querySelector('[data-x=close]').onclick = closeModal;
          });
        });
      }
      if (tab === 'rules') {
        // The file shown is the one saved (an AGENTS.md was shown but saved as a new COMEDY.md before).
        const wsFile = (cust.rules || []).some((r) => r.name === 'COMEDY.md') ? 'COMEDY.md' : (cust.rules || []).some((r) => r.name === 'AGENTS.md') ? 'AGENTS.md' : 'COMEDY.md';
        $('#cu-save-ws-rule', el).onclick = async () => {
          await api('/api/customizations', { method: 'POST', body: JSON.stringify({ action: 'save_workspace_rule', fileName: wsFile, content: $('#cu-ws-rule', el).value, workspace: ws }) });
          toast(T('Saved {0}', wsFile)); openCustomizationsModal('rules');
        };
        el.querySelectorAll('[data-hook-trust]').forEach((b) => b.onclick = async () => {
          const h = (cust.hooks || []).find((x) => x.key === b.dataset.hookTrust); if (!h) return;
          const cmds = (cust.hooks || []).filter((x) => x.key === h.key).map((x) => x.command || x.url).join('; ');
          if (!(await confirmDialog('Allow these hooks?', T('This project wants Comedy Harness to run these commands while the AI works: {0}. Only allow them if you trust this project. If the file changes, you are asked again.', cmds), 'Allow'))) { openCustomizationsModal('rules'); return; }
          await api('/api/customizations', { method: 'POST', body: JSON.stringify({ action: 'trust_hooks', key: h.key, trust: true, workspace: ws }) });
          hookLists.clear(); openCustomizationsModal('rules');
        });
        el.querySelectorAll('[data-hook-untrust]').forEach((b) => b.onclick = async () => {
          await api('/api/customizations', { method: 'POST', body: JSON.stringify({ action: 'trust_hooks', key: b.dataset.hookUntrust, trust: false, workspace: ws }) });
          hookLists.clear(); openCustomizationsModal('rules');
        });
        $('#cu-new-rule', el).onclick = async () => {
          const v = await formDialog('New Rule', [
            { key: 'name', label: 'Rule Name', value: 'My Coding Rule', required: true },
            { key: 'content', label: 'Rule Text', multiline: true, required: true },
          ]);
          if (!v) { openCustomizationsModal('rules'); return; }
          await api('/api/customizations', { method: 'POST', body: JSON.stringify({ action: 'save_rule', name: v.name.trim(), content: v.content, workspace: ws }) });
          openCustomizationsModal('rules');
        };
        el.querySelectorAll('[data-rule-edit]').forEach((b) => b.onclick = async () => {
          const r = (cust.rules || []).find((x) => x.id === b.dataset.ruleEdit); if (!r) return;
          const v = await formDialog(T('Edit Rule'), [{ key: 'name', label: 'Rule Name', value: r.name, required: true }, { key: 'content', label: 'Rule Text', value: r.content, multiline: true, required: true }]);
          if (v) await api('/api/customizations', { method: 'POST', body: JSON.stringify({ action: 'save_rule', id: r.id, name: v.name.trim(), content: v.content, workspace: ws }) });
          openCustomizationsModal('rules');
        });
        el.querySelectorAll('[data-rule-del]').forEach((b) => b.onclick = async () => {
          const r = (cust.rules || []).find((x) => x.id === b.dataset.ruleDel);
          await api('/api/customizations', { method: 'POST', body: JSON.stringify({ action: 'delete_rule', id: b.dataset.ruleDel, workspace: ws }) });
          if (r) undoToast(T('Deleted “{0}”', r.name), async () => {
            await api('/api/customizations', { method: 'POST', body: JSON.stringify({ action: 'save_rule', name: r.name, content: r.content, scope: r.scope, workspace: ws }) });
            if (modalShows('customizations:rules')) openCustomizationsModal('rules');
          });
          openCustomizationsModal('rules');
        });
      }
      if (tab === 'rea') {
        $('#rea-refresh', el).onclick = async () => {
          const out = $('#rea-out', el); out.classList.remove('hidden'); out.textContent = 'Starting REA and reading its tools…';
          const r = await loadReaTools(true);
          out.textContent = r?.found ? (r.error ? `REA ${r.version}: ${r.error}` : `REA ${r.version}: ${r.tools.length} tools ready.`) : 'REA isn’t installed on this computer.';
        };
      }
      if (tab === 'mcp') {
        $('#cu-open-models', el).onclick = () => { closeModal(); openModels(); };
        // CodeGraph: index, update or rebuild this project's map, or remove it. Indexing a large project takes a while,
        // so the card says so and the tab reopens when it is done (if it is still open).
        const cgBox = el.querySelector('#cg-card');
        const cgDo = async (path, body, busy, done) => { // done: the toast text when it worked
          cgBox.querySelectorAll('button').forEach((x) => { x.disabled = true; });
          cgBox.querySelector('[data-cg-state]').textContent = busy;
          const r = await cgCall(path, body);
          toast(r.error ? cgErrorText(r.error, r.detail) : done(r), !!r.error);
          await loadMcpTools(ws, { wait: 1000 });
          if (document.querySelector('#modal [data-ctab="mcp"].on')) openCustomizationsModal('mcp');
        };
        cgBox?.querySelectorAll('[data-cg-index]').forEach((b) => b.onclick = () => cgDo('/api/codegraph/index', { workspace: ws, rebuild: b.dataset.cgIndex === 'rebuild' },
          T('Indexing this project… A large one can take a few minutes.'), () => T('CodeGraph indexed this project.')));
        const cgRemove = cgBox?.querySelector('[data-cg-remove]');
        // The confirm replaces this window, so the tab comes back afterwards either way.
        if (cgRemove) cgRemove.onclick = async () => {
          if (await confirmDialog(T('Remove the CodeGraph index?'), T('The .codegraph folder in {0} is deleted. Your code isn’t touched, and you can index it again later.', wsName(cgBox.dataset.root || ws)), T('Remove'))) {
            toast(T('Removing the index…'));
            const r = await cgCall('/api/codegraph/remove', { workspace: ws });
            toast(r.error ? cgErrorText(r.error, r.detail) : T('The CodeGraph index was removed.'), !!r.error);
            await loadMcpTools(ws, { wait: 1000 });
          }
          openCustomizationsModal('mcp');
        };
        const post = (body) => api('/api/customizations', { method: 'POST', body: JSON.stringify({ ...body, workspace: ws }) });
        // Start a server now and read its tools. A command that downloads on its first start (npx, uvx…) asks first.
        const connect = async (name, command = '') => {
          if (command && (astIsDownload(command) || DOWNLOAD_RE.test(command)) && !(await confirmDialog('Download first?', `Starting “${name}” runs ${command}, which may download it the first time. Connect now?`, 'Connect'))) { openCustomizationsModal('mcp'); return; }
          toast(`Starting ${name}…`);
          const r = await api('/api/mcp/connect', { method: 'POST', body: JSON.stringify({ name, workspace: ws }) }).catch((e) => ({ ok: false, error: e.message }));
          toast(r.ok ? `${name}: ${(r.server.tools || []).length} tools ready` : `${name} didn’t start: ${r.error}${r.hint ? ` ${r.hint}` : ''}`);
          await loadMcpTools(ws, { wait: 1000 });
          openCustomizationsModal('mcp');
        };
        // One form: the name (when adding), the command line or URL, and its variables or headers.
        const ask = async (name, cmd = '', keys = []) => {
          const v = await formDialog(name ? T('Edit {0}', name) : 'Add MCP Server', [
            ...(name ? [] : [{ key: 'name', label: 'MCP Server Name (short, like memory or github)', required: true }]),
            { key: 'command', label: 'Command line that starts it, or its URL (like npx -y @modelcontextprotocol/server-memory)', value: cmd, required: true },
            { key: 'extra', label: keys.length ? T('Variables (KEY=value) or headers (Authorization: Bearer …) it needs, optional; separate with “; ”. Empty keeps {0}', keys.join(', ')) : 'Variables (KEY=value) or headers (Authorization: Bearer …) it needs, optional; separate with “; ”', placeholder: 'API_KEY=…' },
          ]);
          if (!v) return null;
          const command = v.command.trim();
          const isUrl = /^(https?|wss?):\/\//i.test(command);
          return { name: (v.name || name || '').trim(), command, ...(v.extra.trim() ? { [isUrl ? 'headers' : 'env']: v.extra } : {}) };
        };
        $('#cu-new-mcp', el).onclick = async () => {
          const cfg = await ask(''); if (!cfg) { openCustomizationsModal('mcp'); return; }
          const { name, ...rest } = cfg;
          await post({ action: 'save_mcp', name, ...rest });
          await connect(name, /^(https?|wss?):/i.test(rest.command) ? '' : rest.command);
        };
        $('#cu-mcp-sampling', el).onchange = (e) => putSettings({ mcpSampling: e.target.checked });
        // Sign in: the server's sign-in page opens in your browser; once it comes back the server connects.
        el.querySelectorAll('[data-mcp-signin]').forEach((b) => b.onclick = async () => {
          const name = b.dataset.mcpSignin;
          const r = await api('/api/mcp/oauth/start', { method: 'POST', body: JSON.stringify({ name, workspace: ws }) }).catch((e) => ({ error: e.message }));
          if (!r.url) { toast(T('Couldn’t start signing in: {0}', r.error || ''), true); return; }
          window.open(r.url, '_blank', 'noopener');
          toast(T('Sign in to {0} in your browser. It connects when you are done.', name));
          for (let i = 0; i < 100; i++) {
            await new Promise((res) => setTimeout(res, 3000));
            const st = ((await api(`/api/mcp/servers?workspace=${encodeURIComponent(ws || '')}`).catch(() => ({}))).servers || []).find((x) => x.name === name);
            if (!st?.signedIn) continue;
            const c = await api('/api/mcp/connect', { method: 'POST', body: JSON.stringify({ name, workspace: ws }) }).catch((e) => ({ ok: false, error: e.message }));
            toast(c.ok ? `${name}: ${many((c.server?.tools || []).length, '1 tool ready', '{0} tools ready')}` : T('{0} didn’t start: {1}', name, c.error || ''));
            await loadMcpTools(ws, { wait: 1000 });
            if (document.querySelector('#modal [data-ctab="mcp"].on')) openCustomizationsModal('mcp');
            return;
          }
        });
        el.querySelectorAll('[data-mcp-signout]').forEach((b) => b.onclick = async () => {
          await api('/api/mcp/oauth/signout', { method: 'POST', body: JSON.stringify({ name: b.dataset.mcpSignout, workspace: ws }) }).catch(() => {});
          await loadMcpTools(ws, { wait: 1000 }); openCustomizationsModal('mcp');
        });
        el.querySelectorAll('[data-mcp-connect]').forEach((b) => b.onclick = () => { const m = cust.mcpServers.find((x) => x.name === b.dataset.mcpConnect); connect(m.name, m.downloads && !m.tools ? m.command : ''); });
        el.querySelectorAll('[data-mcp-trust]').forEach((b) => b.onclick = async () => {
          const m = cust.mcpServers.find((x) => x.name === b.dataset.mcpTrust);
          if (!(await confirmDialog('Allow this server?', `This project’s settings want Comedy Harness to start “${m.name}” with: ${m.command}. Only allow it if you trust this project.`, 'Allow'))) { openCustomizationsModal('mcp'); return; }
          await post({ action: 'trust_mcp', name: m.name, trust: true });
          await connect(m.name, m.downloads ? m.command : '');
        });
        el.querySelectorAll('[data-mcp-untrust]').forEach((b) => b.onclick = async () => { await post({ action: 'trust_mcp', name: b.dataset.mcpUntrust, trust: false }); await loadMcpTools(ws, { wait: 1000 }); openCustomizationsModal('mcp'); });
        el.querySelectorAll('[data-mcp-toggle]').forEach((b) => b.onclick = async () => { await post({ action: 'toggle_mcp', name: b.dataset.mcpToggle, enabled: !!b.dataset.on }); await loadMcpTools(ws, { wait: 1000 }); openCustomizationsModal('mcp'); });
        el.querySelectorAll('[data-mcp-edit]').forEach((b) => b.onclick = async () => {
          const m = cust.mcpServers.find((x) => x.name === b.dataset.mcpEdit);
          const cfg = await ask(m.name, m.command, [...(m.envKeys || []), ...(m.headerKeys || [])]); if (!cfg) { openCustomizationsModal('mcp'); return; }
          const { name: _n, ...rest } = cfg;
          await post({ action: 'save_mcp', name: m.name, ...rest, disabled: m.disabled });
          await connect(m.name, /^(https?|wss?):/i.test(cfg.command) ? '' : cfg.command);
        });
        wireRemovals(el, ws, post);
      }
    });
    $('#modal').dataset.page = `customizations:${tab}`;
    backdropCloses();
  }

  return { openCustomizationsModal };
}
