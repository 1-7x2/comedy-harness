// The menus around a chat's folder, moved out of public/app.js: the folder, its checkout and branch, and the project with
// its settings.
import { osWords, hasWsl } from '/os.js';
import { branchOf, refreshBranch, openBranchMenu } from '/branchchip.js';
import { folderChanged, leaveEnvironment } from '/extrafolders.js';
import { num, t as T } from '/i18n.js';
import { openGitHubModal, openBranches, openNewPr, unifiedHtml, sideBySideHtml } from '/gitpane.js';
import { renderProjectPanel } from '/projectpanel.js';
import { onPhone } from '/phone.js';

export function createProjectMenus({
  $, agoText, api, applyCheckout, applyEnvironmentToChat, backdropCloses, chatProject, CHECKOUT_MODES, chooseFolder,
  clearVaultCache, closeModal, closePop, confirmDialog, copyPlain, esc, exportMarkdown, openTransfer, forkChat, gitCtx, ic,
  isNoProject, isRunning, noProjectDir, normWs, openCustomizationsModal, openDoctor, openEnvironments, openModal,
  openRewind, openTerminal, placePop, popAt, popMenu, projectForWs, putSettings, renderAuxPane, renderHeader,
  renderProjects, renderSidebar, schedulePrPill, startersHtml, state, toast, touch, turnFor, wsName, openMemory, openTools, toolCount,
  renameSession, exportSessions,
}) {
  function openWorkspaceMenu(anchor) {
    const s = state.current; if (!s) return;
    const projItems = (state.projects || []).map((p) => ({ ws: p.path, label: p.name, desc: p.path, sel: !s.noProject && !s.noFolder && normWs(s.workspace) === normWs(p.path), icon: ic('folder') }));
    const projPaths = new Set(projItems.map((x) => normWs(x.ws)));
    const noProjDir = state.info.noProjectDir || '';
    const recent = [...new Set([state.settings.defaultWorkspace, ...state.sessions.map((x) => x.workspace)].filter((w) => w && !projPaths.has(normWs(w)) && normWs(w) !== normWs(s.workspace) && normWs(w) !== normWs(noProjDir)))].slice(0, 4);
    const items = [
      ...projItems,
      ...recent.map((w) => ({ ws: w, label: wsName(w), desc: w, icon: ic('folder') })),
      // Last in the list: No project. Really none: no folder, no path. The chat moves to Conversations and the agent has
      // no project files to read or change (the server refuses relative paths and commands for it: noFolderProblem).
      { none: true, label: 'No Project', sel: isNoProject(s), icon: ic('folder-off') }, // (the shared Comedy Harness folder)
      { sep: true },
      { browse: true, label: 'Choose Folder…', icon: ic('plus') },
      { ssh: true, label: 'SSH Folder…', icon: ic('globe') },
      { addProj: true, label: 'Add / Manage Projects…', icon: ic('box') },
      { sep: true },
      { env: true, label: 'Environments…', icon: ic('server') },
      { doctor: true, label: 'Setup Check…', icon: ic('pulse') },
    ];
    popMenu(anchor, items, async (it) => {
      if (it.env) { openEnvironments(s); return; }
      if (it.doctor) { openDoctor(s); return; }
      if (it.addProj) { openProjectModal(); return; }
      if (it.ssh) { openSshFolder(s); return; }
      if (it.browse) { chooseFolder(s); return; }
      const from = s.workspace; // (its extra folders stay with it)
      if (it.none) {
        if (noProjectDir()) { s.workspace = noProjectDir(); delete s.noFolder; } else { s.workspace = ''; s.noFolder = true; }
        s.noProject = true; state.activeProjectId = null; folderChanged(s, from);
        touch(s, false, true); renderHeader(); renderSidebar();
        if (!s.messages.length) $('#starters').innerHTML = startersHtml(); // no project to tour
        return;
      }
      const wasNone = isNoProject(s);
      s.workspace = it.ws; delete s.noFolder; folderChanged(s, from);
      const proj = projectForWs(it.ws);
      if (proj) { delete s.noProject; state.activeProjectId = proj.id; state.expandedProjects.add(proj.id); } // picking a project puts the chat in it
      touch(s, false, true); renderHeader(); renderSidebar();
      if (wasNone && !s.messages.length) $('#starters').innerHTML = startersHtml();
    });
  }

  // A folder on another computer over SSH (lib/remote.js): added as a project ssh://user@host/path. The file and
  // command tools work there; ssh's questions (password, passphrase, a new host) come up as a form in the app.
  function openSshFolder(s) {
    openModal(`<h2>${esc(T('SSH Folder'))}</h2>
    <p class="sub">${esc(T('Work on a folder on another computer over SSH, with this PC’s own ssh and your keys. The AI can read, search and change files there and run commands there. When ssh needs a password or passphrase, it is asked here and not kept.'))}</p>
    <div class="field"><label for="ssh-path">${esc(T('Where (user@host:/path/to/project)'))}</label><input id="ssh-path" type="text" class="mono notranslate" placeholder="ada@devbox:/home/ada/app" spellcheck="false"></div>
    <p class="muted" id="ssh-res" style="font-size:12px;min-height:18px;margin:6px 0 0"></p>
    <div class="modal-actions"><button class="btn" data-x="no">Cancel</button><button class="btn" data-x="check">${esc(T('Check'))}</button><button class="btn primary" data-x="add">${esc(T('Add'))}</button></div>`, (el) => {
      const input = $('#ssh-path', el); const res = $('#ssh-res', el);
      input.focus();
      el.querySelector('[data-x=no]').onclick = closeModal;
      const checkBtn = el.querySelector('[data-x=check]');
      const addBtn = el.querySelector('[data-x=add]');
      checkBtn.onclick = async () => {
        if (!input.value.trim()) { input.focus(); return; }
        checkBtn.disabled = true;
        res.textContent = T('Connecting…');
        try {
          const r = await api('/api/ssh/check', { method: 'POST', body: JSON.stringify({ path: input.value.trim() }) }).catch((e) => ({ error: e.message }));
          if (!el.isConnected) return;
          res.textContent = r.ok ? T('It answers: {0}', r.info) : (r.error || T('It didn’t answer.'));
        } finally { if (el.isConnected) checkBtn.disabled = false; }
      };
      addBtn.onclick = async () => {
        if (!input.value.trim()) { input.focus(); return; }
        addBtn.disabled = true;
        try {
          const proj = await api('/api/projects', { method: 'POST', body: JSON.stringify({ path: input.value.trim(), ssh: true }) }).catch((e) => ({ error: e.message }));
          if (!el.isConnected) return;
          if (proj.error) { res.textContent = proj.error; return; }
          state.projects = await api('/api/projects').catch(() => [...(state.projects || []), proj]);
          const from = s.workspace; s.workspace = proj.path; delete s.noFolder; delete s.noProject; folderChanged(s, from);
          state.activeProjectId = proj.id; state.expandedProjects.add(proj.id);
          if (el.isConnected) closeModal();
          touch(s, false, true); renderHeader(); renderSidebar();
          toast(T('Added {0}', proj.name));
        } finally { if (el.isConnected) addBtn.disabled = false; }
      };
    });
  }

  // The folder's branch changed (the AI made one, a rename, a switch): the chip, the Files tab and the PR pill follow.
  async function branchChanged(s) {
    if (!s?.workspace) return;
    await refreshBranch(s.workspace, api, { force: true });
    if (state.current?.id !== s.id) return;
    if (state.auxTab === 'files') state.gitStatus = await api(`/api/git-status?workspace=${encodeURIComponent(s.workspace)}`).catch(() => state.gitStatus);
    renderHeader(); schedulePrPill(true);
  }
  function openCheckoutMenu(anchor) {
    const s = state.current; if (!s) return;
    const items = [
      { key: 'local', label: 'Local Checkout', desc: 'Work directly in the selected project folder', sel: (s.checkoutMode || 'local') === 'local' },
      { key: 'worktree', label: 'Git Worktree (isolated)', desc: 'Work in a separate Git copy of the project, on a branch of its own', sel: s.checkoutMode === 'worktree' },
      { key: 'branch', label: 'New Git Branch', desc: 'Make a new branch in the project folder and switch to it', sel: s.checkoutMode === 'branch' },
      { sep: true },
      { env: true, label: 'Environments…', desc: hasWsl(state.info.platform) ? 'Saved setups: local folder, worktree, SSH or WSL' : 'Saved setups: local folder, worktree or SSH' },
    ];
    const pick = async (it) => {
      if (it.env) { openEnvironments(s); return; }
      try { await applyCheckout(s, it.key); await branchChanged(s); } catch (e) { toast(e.message, true); }
    };
    const br = s.noFolder ? null : branchOf(s.workspace);
    if (!br) { popMenu(anchor, items, pick); return; }
    openBranchMenu(anchor, br, {
      ws: s.workspace, mainOk: turnFor(s).allowMain, api, T, esc, ic, toast, confirmDialog, closePop, placePop, ago: agoText, items, onItem: pick, changed: () => branchChanged(s),
      prOf: async () => (await api(`/api/git/prs/branch?workspace=${encodeURIComponent(s.workspace)}`))?.pr || null,
      allBranches: async (st) => { const now = await api(`/api/git/status?workspace=${encodeURIComponent(s.workspace)}`).catch(() => null); openBranches({ ...gitCtx(s), rerender: () => { branchChanged(s); renderAuxPane(); } }, now?.isRepo ? now : { ...st, files: [] }); },
    });
  }
  // Local Checkout, Git Worktree or New Git Branch for a chat (the checkout menu, and the project panel's Workspace).
  // A new worktree then runs the project scripts marked "Run it in every new worktree", each in a terminal there.
  const CHECKOUT_LABEL = { local: 'Local Checkout', worktree: 'Git Worktree (isolated)', branch: 'New Git Branch' };

  // The project panel's context (public/projectpanel.js): what it reads and the app's own actions it uses.
  function projectCtx(s) {
    return {
      s, api, esc, T, ic, toast, popMenu, openModal, closeModal, confirmDialog, putSettings, unifiedHtml, sideBySideHtml,
      settings: () => state.settings || {},
      host: () => state.info?.host || '',
      redraw: (force = false) => { if (state.auxTab === 'todo' && state.current?.id === s.id) renderProjectPanel(projectCtx(s), { force }); },
      prLinks: (repo) => chatPrNumbers(s, repo),
      openBranches: (st) => openBranches(gitCtx(s), st),
      openPr: (n) => openGitHubModal(gitCtx(s), 'prs', n),
      openNewPr: () => openNewPr(gitCtx(s)),
      openEnvironments: () => openEnvironments(s), toolCount, openTools, num,
      applyEnvironment: (env) => applyEnvironmentToChat(s, env),
      useThisPc: () => useThisPc(s),
      checkout: (key) => applyCheckout(s, key),
      runInTerminal: (o) => openTerminal(s, o),
      openFilesTab: () => { state.auxTab = 'files'; $('#side-panel')?.classList.remove('hidden'); renderAuxPane(); },
    };
  }
  // The pull requests a chat linked to or opened: their GitHub addresses in its messages and tool results, for this
  // repository ("owner/repo"), the newest first.
  function chatPrNumbers(s, repo) {
    const re = new RegExp(`github\\.com/${String(repo).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/pull/(\\d+)`, 'gi');
    const seen = new Set(); const out = [];
    for (const m of [...(s?.messages || [])].slice(-400).reverse()) {
      const text = typeof m.content === 'string' ? m.content : '';
      const found = [...text.matchAll(re)].map((x) => Number(x[1])).reverse();
      for (const n of found) if (n > 0 && !seen.has(n)) { seen.add(n); out.push(n); }
      if (out.length >= 20) break;
    }
    return out;
  }
  // "This PC" in the project panel's Run on: the chat leaves its saved environment and works on this computer again,
  // in the project's folder (or the default folder when the environment's was on another machine).
  async function useThisPc(s) {
    if (!s) return;
    if (isRunning(s.id)) throw new Error(T('Wait for the current run to finish.'));
    if (!s.environmentId && !/^(ssh|wsl|docker|devcontainer):/i.test(String(s.workspace || ''))) return;
    delete s.environmentId; delete s.environmentName; delete s.environmentWs; leaveEnvironment(s);
    const from = s.workspace; if (/^(ssh|wsl|docker|devcontainer):/i.test(String(s.workspace || ''))) s.workspace = state.settings?.defaultWorkspace || state.info?.home || ''; folderChanged(s, from);
    s.checkoutMode = 'local';
    touch(s, false, true);
    renderHeader(); renderSidebar(); renderAuxPane(); schedulePrPill(true);
  }

  async function launchIde(folder, target = 'auto') {
    if (!folder) { toast('No Project: this chat has no folder to open. Pick one in the folder menu first.'); return; }
    try {
      const r = await api('/api/open-ide', { method: 'POST', body: JSON.stringify({ folder, target }) });
      const app = { code: 'VS Code', antigravity: 'Antigravity', 'antigravity-ide': 'Antigravity IDE' }[r.launched] || T(osWords(state.info.platform).files);
      toast(T('Opened in {0}: {1}', app, wsName(r.folder)));
    } catch (e) { toast(`Open IDE failed: ${e.message}`, true); }
  }

  // The chat's folder menu: a right-click on the chat title or the folder chip (contextmenu below).
  function openTopbarMenu(anchor, at = null) {
    const items = topbarItems();
    if (at) popAt(at.x, at.y, items, (it) => it.run()); else popMenu(anchor, items, (it) => it.run());
  }
  function topbarItems() {
    const s = state.current;
    if (onPhone()) return s?.messages.length ? [{ label: 'Rename…', run: () => renameSession(s.id) }, { label: 'Export This Chat', run: () => exportSessions([s.id], false) }, { label: 'Export Chat as Markdown', run: () => exportMarkdown(s) }, { label: 'Fork Chat', run: () => forkChat(s) }] : [];
    const ws = s?.noFolder ? '' : s?.workspace || state.info.home; // No project: no folder to open or copy
    return [
      { label: 'Open in Antigravity IDE', run: () => launchIde(ws, 'antigravity') },
      { label: 'Open in VS Code', run: () => launchIde(ws, 'vscode') },
      { label: T('Open Folder in {0}', T(osWords(state.info.platform).files)), run: () => launchIde(ws, 'explorer') },
      { sep: true },
      { label: 'Copy Working Folder Path', run: async () => { if (!ws) { toast('No Project: this chat has no working folder.'); return; } if (await copyPlain(ws)) toast(T('Copied path')); else toast(T('Couldn’t copy'), true); } },
      { label: 'Open Customizations…', run: () => openCustomizationsModal() },
      { label: 'Memory…', title: T('Notes the AI saves while working here'), run: () => openMemory({ tab: s && !isNoProject(s) ? 'project' : '' }) },
      { label: 'Add Project…', run: () => openProjectModal() },
      { label: 'Environments…', run: () => openEnvironments(s) },
      ...(ws && !/^(ssh|wsl|docker|devcontainer):/i.test(ws) ? [{ label: 'GitHub…', run: () => openGitHubModal(gitCtx(s), 'prs') }] : []),
      { label: 'Setup Check…', run: () => openDoctor(s) },
      { sep: true }, ...(s?.messages.length ? [{ label: 'Export Chat as Markdown', run: () => exportMarkdown(s) }] : []), { label: 'Import Chats…', run: () => openTransfer('import') },
      ...(s?.messages.length ? [{ label: 'Fork Chat', run: () => forkChat(s) }, { label: 'Rewind…', run: () => openRewind(s) }] : []),
    ];
  }

  function openProjectModal(prefillPath = '') {
    openModal(`<h2>Add Project</h2><p class="sub">Pin a folder under <b>Projects</b> with nested chats, rules, and per-project permissions.</p>
    <div class="field"><label>Folder Path</label><div style="display:flex;gap:8px"><input type="text" id="pr-path" value="${esc(prefillPath || state.current?.workspace || '')}" placeholder="${esc(osWords(state.info.platform).path)}"><button class="btn" data-browse="#pr-path">Browse…</button></div></div>
    <div class="field"><label>Project Name (optional)</label><input type="text" id="pr-name" placeholder="Defaults to folder name"></div>
    <div class="modal-actions"><button class="btn" data-x="close">Cancel</button><button class="btn primary" data-x="save">Add Project</button></div>`, (el) => {
      el.querySelector('[data-x=close]').onclick = closeModal;
      const saveBtn = el.querySelector('[data-x=save]');
      saveBtn.onclick = async () => {
        const p = $('#pr-path', el).value.trim();
        if (!p) { toast('Enter or browse to a folder first.', true); return; }
        saveBtn.disabled = true;
        try {
          const proj = await api('/api/projects', { method: 'POST', body: JSON.stringify({ path: p, name: $('#pr-name', el).value.trim() }) });
          state.projects = await api('/api/projects');
          state.activeProjectId = proj.id;
          state.expandedProjects.add(proj.id);
          if (el.isConnected) closeModal();
          renderSidebar(); renderHeader();
          toast(`Project “${proj.name}” added`);
        } catch (e) { toast(e.message, true); }
        finally { if (el.isConnected) saveBtn.disabled = false; }
      };
    });
    backdropCloses();
  }

  function openProjectSettings(projId) {
    const p = state.projects.find((x) => x.id === projId); if (!p) return;
    openModal(`<h2>Project Settings · ${esc(p.name)}</h2>
    <div class="field-row"><div class="field"><label>Name</label><input type="text" id="ps-name" value="${esc(p.name)}"></div>
    <div class="field"><label>Default Checkout Mode</label><select id="ps-co">${Object.entries(CHECKOUT_MODES).map(([k, l]) => `<option value="${k}" ${(p.checkoutMode || 'local') === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div></div>
    <div class="field"><label>Folder Path</label><div style="display:flex;gap:8px"><input type="text" id="ps-path" value="${esc(p.path)}"><button class="btn" data-browse="#ps-path">Browse…</button></div></div>
    <div class="field"><label>Project Rules (injected automatically in chats for this project)</label><textarea id="ps-rules" placeholder="e.g. Never touch prod configs. Always run tests before finishing.">${esc(p.rules || '')}</textarea></div>
    <div class="field"><label>Startup / Test Command</label><input type="text" id="ps-cmd" value="${esc(p.startupCommand || '')}" placeholder="npm test"></div>
    <div class="field"><label>Obsidian Vault for This Project (optional)</label><div style="display:flex;gap:8px"><input type="text" id="ps-vault" value="${esc(p.vault || '')}" placeholder="${esc(state.settings.obsidianVault ? `Uses the one in Settings: ${state.settings.obsidianVault}` : 'Uses the one in Settings → Obsidian')}"><button class="btn" data-browse="#ps-vault" data-purpose="vault">Browse…</button></div>
      <div class="help">Notes asked for in this project’s chats go here instead of the vault in Settings.</div></div>
    <div class="modal-actions"><button class="btn danger" data-x="del">Remove Project</button><div class="spacer"></div><button class="btn" data-x="close">Cancel</button><button class="btn primary" data-x="save">Save</button></div>`, (el) => {
      el.querySelector('[data-x=close]').onclick = closeModal;
      el.querySelector('[data-x=del]').onclick = async () => { if (!(await removeProject(projId))) openProjectSettings(projId); };
      const saveBtn = el.querySelector('[data-x=save]');
      saveBtn.onclick = async () => {
        let updated;
        saveBtn.disabled = true;
        try {
          updated = await api(`/api/projects/${encodeURIComponent(p.id)}`, {
            method: 'PUT',
            body: JSON.stringify({ name: $('#ps-name', el).value.trim(), path: $('#ps-path', el).value.trim(), checkoutMode: $('#ps-co', el).value, rules: $('#ps-rules', el).value, startupCommand: $('#ps-cmd', el).value.trim(), vault: $('#ps-vault', el).value.trim() }),
          });
          clearVaultCache();
        } catch (e) { toast(e.message, true); return; }
        finally { if (el.isConnected) saveBtn.disabled = false; }
        state.projects = state.projects.map((x) => (x.id === p.id ? updated : x));
        if (el.isConnected) closeModal();
        renderSidebar(); renderHeader();
        toast(`Saved ${updated.name}`);
      };
    });
    backdropCloses();
  }

  // Takes a project off the sidebar. Resolves true once it's gone. The folder and its conversations stay.
  async function removeProject(pid) {
    const p = state.projects.find((x) => x.id === pid); if (!p) return false;
    if (!(await confirmDialog(`Remove “${p.name}” from Projects?`, 'Nothing is deleted. Its chats move back to Chats.', 'Remove'))) return false;
    try { await api(`/api/projects/${encodeURIComponent(pid)}`, { method: 'DELETE' }); }
    catch (e) { toast(`Couldn’t remove the project: ${e.message}`, true); return false; }
    state.projects = state.projects.filter((x) => x.id !== pid);
    state.expandedProjects.delete(pid);
    if (state.activeProjectId === pid) state.activeProjectId = null;
    renderSidebar(); renderHeader();
    toast(`Removed “${p.name}” from Projects`);
    return true;
  }
  // Moves a project in the sidebar list, in front of the project `beforeId` (null: to the end).
  async function reorderProject(pid, beforeId) {
    const moved = state.projects.find((x) => x.id === pid); if (!moved) return;
    const list = state.projects.filter((x) => x.id !== pid);
    const at = beforeId ? list.findIndex((x) => x.id === beforeId) : -1;
    list.splice(at < 0 ? list.length : at, 0, moved);
    if (list.every((x, i) => x === state.projects[i])) return;
    state.projects = list; renderProjects();
    try { state.projects = await api('/api/projects', { method: 'PUT', body: JSON.stringify({ order: list.map((x) => x.id) }) }); }
    catch (e) { toast(`Couldn’t save the new order: ${e.message}`, true); state.projects = await api('/api/projects').catch(() => state.projects); }
    renderProjects();
  }
  function moveProjectBy(pid, delta) {
    const i = state.projects.findIndex((x) => x.id === pid); const j = i + delta;
    if (i < 0 || j < 0 || j >= state.projects.length) return;
    reorderProject(pid, delta < 0 ? state.projects[j].id : (state.projects[j + 1]?.id ?? null));
  }
  async function chatForMove(chatId) {
    if (state.running.has(chatId)) { toast('Wait for this chat to finish before moving it.', true); return null; }
    const s = state.loaded.get(chatId);
    if (s) return s;
    try { return await api(`/api/sessions/${encodeURIComponent(chatId)}`); }
    catch (e) { toast(`Couldn’t move the chat: ${e.message}`, true); return null; }
  }
  // Into a project: the chat now works in the project's folder.
  async function moveChatToProject(chatId, pid) {
    const proj = state.projects.find((x) => x.id === pid); if (!proj) return;
    const s = await chatForMove(chatId); if (!s || chatProject(s)?.id === pid) return;
    const from = s.workspace; s.workspace = proj.path; delete s.noProject; delete s.noFolder; folderChanged(s, from);
    const sum = state.sessions.find((x) => x.id === chatId); if (sum) sum.workspaceExists = true;
    state.expandedProjects.add(pid);
    if (state.current?.id === chatId) state.activeProjectId = pid;
    touch(s, true, true); renderHeader();
    toast(T('Moved “{0}” to {1}', s.title || T('Untitled'), proj.name));
  }
  // Out of its project, into Conversations. It keeps its working folder; only where it's listed changes.
  async function moveChatOutOfProjects(chatId) {
    const s = await chatForMove(chatId); if (!s || !chatProject(s)) return;
    s.noProject = true;
    if (state.current?.id === chatId) state.activeProjectId = null;
    touch(s, true, true); renderHeader();
    toast(T('Moved “{0}” to Chats', s.title || T('Untitled')));
  }

  return {
    branchChanged, CHECKOUT_LABEL, launchIde, moveChatOutOfProjects, moveChatToProject, moveProjectBy,
    openCheckoutMenu, openProjectModal, openProjectSettings, openTopbarMenu, openWorkspaceMenu, projectCtx,
    removeProject, reorderProject, topbarItems,
  };
}
