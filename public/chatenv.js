// What the Git and Environments panes need from the page, and the environment of a chat. Moved out of public/app.js.
import { t as T, many } from '/i18n.js';
import { cutText } from '/cuttext.js';
import { openGhSetupModal } from '/gitpane.js';
import { forgetProjectPanel } from '/projectpanel.js';

export function createChatEnv({
  $, api, autosize, closeModal, esc, isRunning, keepDraft, md, normWs, openModal, pickFolderNative, projectForWs,
  putSettings, renderAttachments, renderAuxPane, renderHeader, renderSidebar, schedulePrPill, state, syncWatchState,
  toast, touch, uid, updateComposer, live,
}) {
  function gitCtx(s) {
    return {
      ws: s?.noFolder ? '' : (s?.workspace || ''), chatId: () => s?.id || state.current?.id || '',
      api, esc, T, toast, confirmDialog: live.confirmDialog, formDialog: live.formDialog, openModal, closeModal, putSettings, md,
      rerender: () => { forgetProjectPanel(); if (!s || state.current?.id === s.id) { renderAuxPane(); schedulePrPill(); } },
      attachText: (name, text) => attachTextToComposer(name, text),
      setInput: (text) => setComposerText(text),
      onWatchChange: (w) => syncWatchState(s?.id || state.current?.id, w),
      onProjectAdded: (proj) => refreshProjectsAndRender(proj),
    };
  }
  function envCtx(s) {
    return {
      ws: s?.noFolder ? '' : (s?.workspace || ''), platform: state.info.platform,
      api, esc, T, toast, confirmDialog: live.confirmDialog, askImageDownload: live.askImageDownload, formDialog: live.formDialog, openModal, closeModal, putSettings,
      pickFolder: async (start) => {
        const p = await pickFolderNative(start || '', 'folder');
        if (p === undefined) { toast(T('The folder picker isn’t available here. Type the path instead.'), true); return null; }
        return p || null;
      },
      ...(s ? { applyEnvironment: (env) => applyEnvironmentToChat(s, env) } : {}),
      openGhSetup: (guide, onDone) => openGhSetupModal(gitCtx(s), guide, { onDone }),
    };
  }
  function attachTextToComposer(name, text) {
    text = String(text || '');
    state.attachments.push({ id: uid(), name, mime: 'text/plain', kind: 'text', ...cutText(text) });
    renderAttachments(); keepDraft(); $('#input').focus(); toast(T('Attached “{0}”', name));
  }
  function setComposerText(text) {
    const input = $('#input');
    input.value = String(text || '');
    autosize(); updateComposer(); keepDraft(); input.focus();
    input.setSelectionRange(input.value.length, input.value.length);
  }
  async function refreshProjectsAndRender(proj) {
    try { const st = await api('/api/settings'); state.settings = st; state.projects = st.projects || []; } catch { /* keep what we have */ }
    if (proj?.id) state.expandedProjects.add(proj.id);
    renderSidebar(); renderHeader();
  }
  // The environment picked in Environments → Use Here: its folder, checkout and permission become this chat's.
  async function applyEnvironmentToChat(s, env) {
    if (!s || !env) return;
    if (isRunning(s.id)) throw new Error(T('Wait for the current run to finish.'));
    const ws = String(env.workspace || env.path || '').trim();
    if (!ws) throw new Error(T('{0} has no folder to work in yet. Edit it and set one.', env.name || T('This environment')));
    s.environmentId = env.id; s.environmentName = env.name; s.environmentWs = ws;
    s.workspace = ws; s.noFolder = false;
    const proj = projectForWs(ws);
    if (proj) { s.noProject = false; state.activeProjectId = proj.id; state.expandedProjects.add(proj.id); }
    s.checkoutMode = env.type === 'worktree' ? 'worktree' : 'local';
    // The environment's other folders become this chat's added folders (in place of the last environment's; ones
    // added by hand with /add-dir stay).
    const before = new Set((s.envFolders || []).map(normWs));
    const byHand = (s.addedFolders || []).filter((f) => !before.has(normWs(f)));
    s.envFolders = (Array.isArray(env.folders) ? env.folders : []).filter((f) => f && normWs(f) !== normWs(ws));
    s.addedFolders = [...new Map([...s.envFolders, ...byHand].map((f) => [normWs(f), f])).values()];
    const preset = env.permissionPreset || env.defaultPermission;
    if (preset && preset !== 'inherit' && Object.hasOwn(live.PERMS, preset)) s.permission = preset;
    touch(s, false, true);
    if (state.current?.id === s.id) {
      const gs = await api(`/api/git-status?workspace=${encodeURIComponent(ws)}`).catch(() => null);
      if (state.current?.id === s.id) state.gitStatus = gs;
    }
    renderHeader(); renderSidebar(); renderAuxPane();
    schedulePrPill(true);
  }
  // The environment this chat works in, when its folder is still that environment's.
  function chatEnvironment(s) {
    if (!s?.environmentId || s.noFolder) return null;
    const env = (state.settings.environments || []).find((e) => e.id === s.environmentId);
    const ws = env?.workspace || s.environmentWs;
    if (ws && normWs(ws) !== normWs(s.workspace)) return null;
    return env || (s.environmentName ? { id: s.environmentId, name: s.environmentName } : null);
  }
  function renderEnvChip() {
    const btn = $('#env-btn'); if (!btn) return;
    const s = state.current;
    const env = chatEnvironment(s);
    const extra = (s?.addedFolders || []).length;
    btn.querySelector('.env-label').textContent = env ? env.name : T('Environments');
    btn.querySelector('.env-label').classList.toggle('notranslate', !!env);
    const more = btn.querySelector('.env-more');
    more.textContent = extra ? `+${extra}` : '';
    more.hidden = !extra;
    btn.classList.toggle('on', !!env);
    btn.title = env ? T('Environment: {0}', env.name) + (extra ? ` · ${many(extra, '1 extra folder', '{0} extra folders')}` : '') : T('Environments: folders, worktrees and remote machines');
    btn.setAttribute('data-keep', 'title data-tip'); // already in the app's language, and may hold a name
  }

  return {
    applyEnvironmentToChat, chatEnvironment, envCtx, gitCtx, renderEnvChip, setComposerText,
  };
}
