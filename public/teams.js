// Helpers handed out together, their messages, and a project made where no folder was given. Moved out of public/app.js.
import { t as T } from '/i18n.js';
import { asksForUi } from '/genui.js';
import { buildRequest as asksToBuild, projectNameFrom, cleanModelName, NAME_PROMPT, fallbackName } from '/projects.js';
import { buildsInOtherWords, reviewVerdict } from '/turnloop.js';

export function createTeams({
  $, api, appendMessageEl, chatOf, complete, dropMessageEl, executeTool, isNoProject, modelInfo, ollama, ollamaCap,
  renderHeader, renderSidebar, scheduleUpdate, state, stripToneTags, toast, TOOL_DEFS, touch, uid, userWords,
}) {
  // ------------------------------------------------------------------ teams: helpers handed out together
  // Each gets a name, the others' names and tasks, send_message and task_board. The lead (the agent that handed out the
  // work) can use them too while the team exists; messages to "lead" arrive on its next step.
  const BAD_TEAM_NAME = new Set(['', 'lead', '__proto__', 'constructor', 'prototype']);
  function formTeam(s, group) {
    s.team ||= { mailbox: Object.create(null), board: [] };
    const used = new Set();
    const names = group.map((tc, i) => { let n = String(tc.args?.agent || tc.args?.role || `helper-${i + 1}`).toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, ''); if (BAD_TEAM_NAME.has(n)) n = `helper-${i + 1}`; while (used.has(n)) n = `${n}-${i + 1}`; used.add(n); return n; });
    s.team.names = [...new Set([...(s.team.names || []), ...names])];
    group.forEach((tc, i) => { tc.team = { name: names[i], mates: group.map((o, j) => (j === i ? null : { name: names[j], task: String(o.args?.task || '').split('\n')[0].slice(0, 160) })).filter(Boolean) }; });
  }
  function teamTool(s, tc) {
    const chat = s.subagent ? chatOf(s.id) || s : s;
    const team = chat.team;
    if (!team) return { ok: false, output: 'Error: there is no team now: these tools are for helpers handed out together (and their lead).' };
    const me = s.teamName || 'lead';
    const a = tc.args || {};
    if (tc.name === 'send_message') {
      const to = String(a.to || '').toLowerCase().trim();
      const known = new Set(['lead', ...(team.names || [])]);
      if (!to || !known.has(to)) return { ok: false, output: `Error: "${a.to}" is not on the team. Send to: ${[...known].filter((n) => n !== me).join(', ')}.` };
      if (!Object.hasOwn(team.mailbox, to)) team.mailbox[to] = [];
      team.mailbox[to].push({ from: me, text: String(a.message || '').slice(0, 4000), at: Date.now() });
      return { ok: true, output: `Sent to ${to}.` };
    }
    const act = String(a.action || 'list');
    if (act === 'add') { const id = `t${team.board.length + 1}`; team.board.push({ id, task: String(a.task || '').slice(0, 500), status: 'open', by: me }); return { ok: true, output: `Added ${id}.` }; }
    const item = team.board.find((x) => x.id === a.id);
    if (act === 'claim') { if (!item) return { ok: false, output: `Error: no task ${a.id}.` }; if (item.status !== 'open') return { ok: false, output: `${a.id} is ${item.status} by ${item.owner || item.by}.` }; item.status = 'claimed'; item.owner = me; return { ok: true, output: `${a.id} is yours.` }; }
    if (act === 'done') { if (!item) return { ok: false, output: `Error: no task ${a.id}.` }; item.status = 'done'; item.owner ||= me; item.result = String(a.result || '').slice(0, 2000); return { ok: true, output: `${a.id} marked done.` }; }
    return { ok: true, output: team.board.length ? team.board.map((x) => `${x.id} [${x.status}${x.owner ? ` by ${x.owner}` : ''}] ${x.task}${x.result ? ` → ${x.result}` : ''}`).join('\n') : 'The task board is empty.' };
  }
  // Messages waiting for someone on the team, as one note (and taken out of the mailbox).
  function teamMail(chat, name) {
    const box = chat.team?.mailbox && Object.hasOwn(chat.team.mailbox, name) ? chat.team.mailbox[name] : null;
    if (!box?.length) return '';
    chat.team.mailbox[name] = [];
    return box.map((m) => `[Message from ${m.from}: ${m.text}]`).join('\n');
  }

  // A project made where no folder was given (No Project): its own folder in Comedy Harness's Projects folder, named with
  // the name the user gave, or the one the model thinks fits (public/projects.js). Before the model starts, so every
  // model, small local ones too, works in a real folder; the job ends with the project's path (a link).
  async function autoProjectFolder(s, model, run) {
    if (!isNoProject(s) || s.subagent || s.automation || !['agent', 'goal', 'boost'].includes(s.mode)) return;
    const at = s.messages.map((m) => m.role).lastIndexOf('user');
    if (at < 0 || s.messages.slice(at + 1).some((m) => m.role === 'assistant')) return;
    const text = stripToneTags(userWords(s.messages[at])).replace(/\s+/g, ' ').trim();
    if (asksForUi(text) || (!asksToBuild(text) && !buildsInOtherWords(text))) return;
    let name = projectNameFrom(text); let by = name ? 'you' : '';
    if (!name) { // the model names it: one short answer
      // A local model answers with the window it is loaded with now, and the turn starts from that window, so Ollama
      // does not reload the model twice (it took 17 s when the name used 8k, the loaded model 24k and the turn 16k).
      let numCtx = 0;
      if (model.provider === 'ollama') {
        try { numCtx = (await ollama('/api/ps', undefined, 'GET')).models?.find((x) => x.name === model.name || x.model === model.name)?.context_length || 0; } catch { /* not loaded */ }
        numCtx = Math.min(ollamaCap(model), numCtx || 16384); // not loaded: about what a first agent turn needs
        s.ollamaCtx = Math.max(s.ollamaCtx || 0, numCtx);
      }
      try { name = cleanModelName(await complete(model, [{ role: 'system', content: NAME_PROMPT }, { role: 'user', content: text.slice(0, 600) }], { signal: run.ac.signal, numCtx })); if (name) by = 'model'; }
      catch (e) { if (run.ac.signal.aborted || e.name === 'AbortError') throw e; }
    }
    if (!name) { name = fallbackName(text); by = 'request'; }
    let r;
    try { r = await api('/api/fs/new-project', { method: 'POST', body: JSON.stringify({ name }), signal: run.ac.signal }); }
    catch (e) { if (run.ac.signal.aborted || e.name === 'AbortError') throw e; toast(T('Couldn’t make a project folder: {0}', e.message), true); return; }
    s.workspace = r.path; delete s.noFolder; s.noProject = true; // listed under Conversations; the folder menu offers it again later
    s.newProject = { path: r.path, name: r.name, by, shown: false };
    const ev = { id: uid(), role: 'event', kind: 'studio', what: 'project', ok: true, ts: Date.now(), studio: { kind: 'project-folder', path: r.path, name: r.name, by },
      note: `No folder was picked, so Comedy Harness made a new folder for this project: ${r.path} (named "${r.name}"${by === 'you' ? ', the name the user gave' : ''}). It is your working folder now: create every file there (relative paths are fine). Don't ask the user where to put it.` };
    s.messages.push(ev);
    if (state.current?.id === s.id) { appendMessageEl(s, ev); renderHeader(); const st = $('#starters'); if (st) st.innerHTML = ''; }
    touch(s, false, true); renderSidebar();
  }

  // The nudge reaches the model as a harness note in the tool flow (the same way the ship check talks to it).
  // unseen: nothing of it shows (what you sent shows as your own message already).
  function harnessNudge(s, text, { unseen = false } = {}) {
    const tc = { id: uid(), name: 'list_dir', args: { path: '.' }, harness: true };
    const asst = { id: uid(), role: 'assistant', content: '', reasoning: '', toolCalls: [tc], model: s.model ? { ...s.model } : null, ts: Date.now(), nudge: true, ...(unseen ? { unseen } : {}) };
    s.messages.push(asst);
    if (state.current?.id === s.id) appendMessageEl(s, asst);
    s.messages.push({ id: uid(), role: 'tool', toolCallId: tc.id, toolName: 'list_dir', content: text, ok: true, ts: Date.now() });
    scheduleUpdate(s, asst); touch(s);
  }
  // Some local models end a pass with an empty reply. When the harness carries the turn on (a check, a review), that
  // empty reply would sit in the middle of the chat as a gap, and go back to the model as a blank turn: it is removed.
  function dropEmpty(s, m) {
    if (!m || String(m.content || '').trim() || m.toolCalls?.length || String(m.reasoning || '').trim() || m.error) return;
    const i = s.messages.indexOf(m);
    if (i >= 0) s.messages.splice(i, 1);
    dropMessageEl(m.id);
  }

  // The teamwork reviewer (the task and its verdict: public/turnloop.js), as a helper card in the chat.
  async function teamReview(s, run, task) {
    const tc = { id: uid(), name: 'delegate_task', args: { role: 'Reviewer', task, review: true } };
    const asst = { id: uid(), role: 'assistant', content: '', reasoning: '', toolCalls: [tc], model: s.model ? { ...s.model } : null, ts: Date.now(), team: true };
    s.messages.push(asst);
    if (state.current?.id === s.id) appendMessageEl(s, asst);
    const r = await executeTool(s, tc, run, asst);
    const v = reviewVerdict(r, Object.keys(TOOL_DEFS));
    s.messages.push({ id: uid(), role: 'tool', toolCallId: tc.id, toolName: 'delegate_task', content: v.text, ok: r.ok, ts: Date.now() });
    scheduleUpdate(s, asst); touch(s);
    return v;
  }
  // A helper: a general one, or one of the project's custom helper agents (lib/agents.js: its instructions, tools, model
  // and step limit), and optionally in its own Git worktree (lib/worktrees.js) so helpers working at the same time never
  // write the same files; its changes are committed on a branch the agent can merge.
  function modelFromRef(ref) {
    const r = String(ref || '').trim();
    if (!r) return null;
    const i = r.indexOf(':');
    const tries = i > 0 ? [{ provider: r.slice(0, i), name: r.slice(i + 1) }, { provider: 'ollama', name: r }] : [{ provider: 'ollama', name: r }];
    for (const t of tries) { const m = modelInfo(t); if (m) return m; }
    return null;
  }

  return {
    autoProjectFolder, dropEmpty, formTeam, harnessNudge, modelFromRef, teamMail, teamReview, teamTool,
  };
}
