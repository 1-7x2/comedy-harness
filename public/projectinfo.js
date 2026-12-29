// What a chat knows about its project, moved out of public/app.js: the project's own docs (AGENTS.md and the like), its
// notes in Obsidian and the log written there, and the address of its preview.
import { turnReads, turnReportFacts } from '/ui/turnlog.js';
import { docsBudget, isTalk } from '/projectdocs.js';
import { t as T } from '/i18n.js';
import { userRules, plainFacts, logEntry, replyGist, loggable } from '/projectnotes.js';

export function createProjectInfo({
  api, appendMessageEl, contextLimit, isLocalModel, isNoProject, lastUserMsg, normWs, projectForWs, scheduleUpdate,
  state, stripToneTags, toast, touch, uid, userWords,
}) {
  // ---- project notes in Obsidian (lib/projectnotes.js, public/projectnotes.js). Every AI knows the project it works
  // on, the way Jarvis knows the suit: before the model starts, the harness finds the project's folder in the connected
  // vault (by the working folder, a name the user gives, or, with no folder or the home folder, the project the
  // message names or describes) and puts a short brief in the prompt. After each job that used tools on the project,
  // it writes the log entry, adds the rules the user stated to "Working With Me" and makes the notes when there were
  // none. All in code, so small local models get it too. No vault connected: nothing happens.
  // The working folder's Markdown files (lib/projectdocs.js): read before the model starts, for every model, and kept in the
  // prompt for the whole chat, as they are on disk at the start of each turn. The chat shows which ones were read.
  const projectDocs = new Map(); // chat id -> the text for the prompt
  async function loadProjectDocs(s, model) {
    if (s.noFolder || !s.workspace || (!projectDocs.has(s.id) && isTalk(stripToneTags(userWords(lastUserMsg(s) || {}))))) return;
    const ws = s.workspace; const at = normWs(ws);
    try {
      const r = await api('/api/fs/project-docs', { method: 'POST', body: JSON.stringify({ workspace: ws, chars: docsBudget(isLocalModel(model) ? Math.min(contextLimit(model), 32000) : contextLimit(model), { helper: !!s.subagent }) }) });
      if (normWs(s.workspace) !== at) return;
      projectDocs.set(s.id, r.text || '');
      const before = s.docsRead?.ws === at ? s.docsRead.files : [];
      const fresh = (r.read || []).filter((f) => !before.includes(f));
      if (!fresh.length) return;
      s.docsRead = { ws: at, files: [...before, ...fresh] };
      const ev = { id: uid(), role: 'event', kind: 'docs', ok: true, ts: Date.now(), summary: fresh.join('\n'), content: fresh.length === 1 ? T('Read {0} before starting', fresh[0]) : T('Read {0} Markdown files before starting', fresh.length) };
      s.messages.push(ev);
      if (state.current?.id === s.id) appendMessageEl(s, ev);
    } catch { /* the model can still read them itself */ }
  }
  const vaultBriefs = new Map(); // chat id -> this turn's brief (not saved with the chat)
  const vaultOn = () => !!(state.settings.obsidianVault || (state.projects || []).some((p) => p.vault));
  const projectHint = (s) => { const users = s.messages.filter((m) => m.role === 'user'); return [...new Set([users[0], users.at(-1)].filter(Boolean))].map((m) => stripToneTags(userWords(m))).join('\n').slice(0, 2000); };
  const projectNames = (s) => [projectForWs(s.workspace)?.name, s.newProject?.name].filter(Boolean);
  const knownProject = (s) => (s.vaultProject && s.vaultProject.ws === (isNoProject(s) ? '' : normWs(s.workspace)) ? s.vaultProject.rel : '');
  async function loadProjectBrief(s, model) {
    vaultBriefs.delete(s.id);
    if (s.subagent || !vaultOn() || !lastUserMsg(s)) return;
    try {
      const ws = isNoProject(s) ? '' : s.workspace || ''; // (No Project: the message says which project, if any)
      const r = await api('/api/obsidian/project', { method: 'POST', body: JSON.stringify({ workspace: ws, hint: projectHint(s), names: projectNames(s), known: knownProject(s), lean: model?.provider === 'ollama' }) });
      if (r.brief) vaultBriefs.set(s.id, r.brief);
      if (r.project) s.vaultProject = { rel: r.project.rel, ws: ws ? normWs(ws) : '' };
    } catch { /* no brief this turn */ }
  }
  async function autoProjectLog(s, model, run) {
    if (s.subagent || isNoProject(s) || !s.workspace || !vaultOn()) return;
    const at = s.messages.map((m) => m.role).lastIndexOf('user');
    if (at < 0) return;
    const facts = plainFacts(turnReportFacts(s)); const reads = turnReads(s);
    const asked = stripToneTags(userWords(s.messages[at])).trim();
    const rules = userRules(asked); // a rule said in passing counts even when the reply used no tools
    const worked = loggable(facts, reads);
    if (!worked && !rules.length) return;
    const reply = s.messages.slice(at + 1).filter((m) => m.role === 'assistant' && m.content).at(-1)?.content || '';
    const d = new Date(); const time = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    const first = s.messages.find((m) => m.role === 'user');
    const entry = worked ? logEntry({ time, asked, done: replyGist(reply), facts, reads, model: model?.name || s.model?.name || '', mode: s.mode, chat: s.title && !/^New (chat|conversation)$/i.test(s.title) ? s.title : '', stopped: !!run?.ac.signal.aborted }) : '';
    try {
      const r = await api('/api/obsidian/project/log', { method: 'POST', body: JSON.stringify({ workspace: s.workspace, hint: projectHint(s), names: projectNames(s), known: knownProject(s), firstAsk: first ? stripToneTags(userWords(first)).slice(0, 600) : '', entry, rules, model: model?.name || '' }) });
      if (r.project) { s.vaultProject = { rel: r.project.rel, ws: normWs(s.workspace) }; touch(s); }
      if (r.created && r.project?.name) toast(T('Started notes for {0} in Obsidian.', r.project.name));
    } catch { /* best-effort: the job itself is done */ }
  }
  // ---- previews (public/preview.js, server.js startPreviewServer): the address where Comedy Harness serves a chat's
  // folder, so a plain page is checked with web_interact / web_fetch and no model downloads a web server for it.
  const previewBases = new Map(); // folder -> its preview address (for this run of the server; asked each turn)
  async function loadPreview(s) {
    if (s.noFolder || !s.workspace) return '';
    const ws = s.workspace;
    try { const r = await api('/api/preview', { method: 'POST', body: JSON.stringify({ workspace: ws }) }); if (r?.url) previewBases.set(normWs(ws), r.url); return r?.url || ''; } catch { return ''; }
  }
  const previewOf = (s) => (s?.workspace && !s.noFolder ? previewBases.get(normWs(s.workspace)) || '' : '');
  // The first job that writes files in that folder ends with its full path (red and clickable: paintPaths).
  function addProjectPath(s, current) {
    const np = s.newProject;
    if (!current || !np || np.shown || normWs(s.workspace) !== normWs(np.path)) return;
    const f = turnReportFacts(s);
    if (!f.added.size && !f.changed.size) return; // nothing made yet (a question back, say): the next job shows it
    np.shown = true;
    if (!String(current.content || '').replace(/\//g, '\\').toLowerCase().includes(np.path.toLowerCase())) current.content = `${String(current.content || '').trimEnd()}\n\n**${T('Project Folder:')}** \`${np.path}\``;
    scheduleUpdate(s, current); touch(s);
  }

  return {
    addProjectPath, autoProjectLog, loadPreview, loadProjectBrief, loadProjectDocs, previewOf, projectDocs,
    vaultBriefs,
  };
}
