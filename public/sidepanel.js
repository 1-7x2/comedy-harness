// The side panel's dot for something new, the skills a chat used, and what its Browser and Files tabs ask for. Moved out
// of public/app.js.
import { isOpen } from '/tasklist.js';

export function createSidePanel({ api, chatTasks, renderAuxPane, state }) {
  // ---- Tasks pane: the agent's checklist with progress, then the skills it can use in this chat.
  // Skills the agent loaded (use_skill) or the user attached (@skill:name) in this chat.
  function skillsUsedIn(s) {
    const used = new Set();
    for (const m of s?.messages || []) {
      for (const tc of m.toolCalls || []) if (['use_skill', 'find_guide'].includes(tc.name) && (tc.args?.name || tc.args?.query)) used.add(String(tc.args.name || tc.args.query));
      for (const a of m.attachments || []) if (/^skill:/.test(a.name || '')) used.add(a.name.slice(6));
    }
    return used;
  }
  const AUX_SEEN_KEY = 'comedy-aux-seen';
  let auxSeenMap = null;
  function auxSeen() {
    if (!auxSeenMap) { try { auxSeenMap = new Map(Object.entries(JSON.parse(localStorage.getItem(AUX_SEEN_KEY) || '{}'))); } catch { auxSeenMap = new Map(); } }
    return auxSeenMap;
  }
  const strHash = (t) => { let h = 0; for (let i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };
  function auxKey(s) {
    if (!s) return '';
    const todos = s.todos || [];
    const plan = todos.length ? `${strHash(todos.map((t) => t.content).join('\u0001'))}${todos.every((t) => !isOpen(t)) ? '!' : ''}` : '';
    return [plan, (s.artifacts || []).length, (s.fileChanges || []).length, (s.subagentLogs || []).map((x) => (x.status === 'running' ? 'r' : 'e')).join(''), chatTasks(s).map((t) => `${t.id}:${t.status === 'running' ? 'r' : 'e'}`).join(',')].join('|');
  }
  function auxSaw(s, key) {
    const m = auxSeen();
    if (m.get(s.id) === key) return;
    m.delete(s.id); m.set(s.id, key);
    while (m.size > 300) m.delete(m.keys().next().value);
    try { localStorage.setItem(AUX_SEEN_KEY, JSON.stringify(Object.fromEntries(m))); } catch { /* storage full or blocked */ }
  }
  function auxNew(s, key) {
    if (!s || !key) return false;
    const seen = auxSeen().get(s.id);
    if (seen === undefined) { auxSaw(s, key); return false; } // first look at this chat: what it has now counts as seen (a new chat: nothing)
    if (key === '|0|0||') return false; // nothing there at all
    return seen !== key;
  }
  let skillsLoading = null; let skillsLoadingWs = null; let skillsSeq = 0;
  async function loadSkillsFor(s, force = false) {
    const ws = s?.workspace || '';
    if (!force && (state.customizations && state.custWs === ws)) return;
    if (!force && skillsLoading && skillsLoadingWs === ws) { await skillsLoading; return; }
    const seq = ++skillsSeq;
    skillsLoadingWs = ws;
    const p = api(`/api/customizations?workspace=${encodeURIComponent(ws)}`).catch(() => null);
    skillsLoading = p;
    const cust = await p;
    if (skillsLoading === p) { skillsLoading = null; skillsLoadingWs = null; }
    if (seq !== skillsSeq) return;
    state.custWs = ws; // set even on failure, so a broken request isn't retried on every redraw
    if (cust) state.customizations = cust; else state.customizations ||= { skills: [], rules: [] };
    if (state.auxTab === 'todo' && state.current?.id === s?.id) renderAuxPane();
  }

  // The Browser tab shows this chat's page as the server has it now (a page the agent fetched, then loaded for real).
  // Ask again every 2 seconds while the page's screenshot is on its way (up to about 40 seconds).
  const shotWaits = new Map(); // chat id -> timer
  function waitForShot(s, tries = 20) {
    clearTimeout(shotWaits.get(s.id));
    shotWaits.set(s.id, setTimeout(async () => {
      await refreshBrowser(s);
      if (state.current?.id === s.id && state.browserState?.loading && tries > 1) waitForShot(s, tries - 1); else shotWaits.delete(s.id);
    }, 2000));
  }
  async function refreshBrowser(s = state.current) {
    if (!s) return;
    try {
      const st = await api(`/api/browser?sessionId=${encodeURIComponent(s.id)}`);
      if (state.current?.id !== s.id) return;
      state.browserState = st?.url ? st : null;
      if (state.auxTab === 'browser') renderAuxPane();
    } catch { /* keep what is shown */ }
  }

  // What the Files tab shows from Git: the changed files and the helpers' branches, both asked at once.
  let filesSeq = 0;
  async function askFilesTab(s) {
    const seq = ++filesSeq;
    const of = `?workspace=${encodeURIComponent(s?.workspace || '')}`;
    const [git, branches] = s?.noFolder ? [null, null] : await Promise.all([api(`/api/git-status${of}`).catch(() => null), api(`/api/worktrees${of}`).catch(() => null)]);
    if (seq !== filesSeq || (s && state.current?.id !== s.id)) return;
    state.gitStatus = git; state.helperBranches = git?.isRepo ? branches : null;
  }

  return {
    askFilesTab, auxKey, auxNew, auxSaw, loadSkillsFor, refreshBrowser, skillsUsedIn, waitForShot,
  };
}
