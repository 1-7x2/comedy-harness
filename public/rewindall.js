// Rewind takes back everything that came after a message, not only the chat: the files, the programs it left running, helpers and chats
// it started, what it scheduled and remembered, its list of steps, and what was allowed on the way. It asks first, with all of it in
// words (the same Yes and No as a toggle: public/suretoggle.js). What already went out can’t come back, and it says so.
// The server's part (programs, memory, automations): lib/rewindworld.js. The files: lib/checkpoints.js.
import { t as T } from '/i18n.js';
import { ask } from '/suretoggle.js';
import { nameList } from '/morelist.js';
import { onPhone } from '/phone.js';

const clone = (v) => JSON.parse(JSON.stringify(v));
const artOf = (a) => a?.id || `${a?.slug || ''}|${a?.path || ''}|${a?.title || ''}`;
// What a chat is like as a message is sent: kept with the message, for going back to it. Only what isn't empty.
export function chatNow(s, watch = 0) {
  const w = { mode: s.mode }; for (const [k, v] of [['todos', s.todos], ['tools', s.activeTools], ['grants', s.allowedTools], ['plans', s.planApproved]]) if (v?.length) w[k] = clone(v);
  if (s.artifacts?.length) w.arts = s.artifacts.map(artOf); if (watch) w.watch = watch; return w;
}
// What stays whatever happens here: it is in Git's history, or somewhere else already.
const AWAY = /\bgit\s+(?:push|commit|merge|rebase|tag|cherry-pick)\b|\bgh\s+(?:pr|issue|release|repo|api|workflow)\b|\b(?:npm|pnpm|yarn)\s+publish\b|\bcurl(?:\.exe)?\b[^\n]*\s-X\s*(?:POST|PUT|PATCH|DELETE)\b/i;

export function createRewindAll({ api, state, isRunning, stopRun, trashChats, sentAway, filesSince, putBack, syncWatch, loadChat, shownTitle, renderHeader, renderAuxPane, touch, toast }) {
  const post = (p, body) => api(p, { method: 'POST', body: JSON.stringify(body) }); const quiet = (p) => Promise.resolve(p).catch(() => null); const NOTHING = { tasks: [], memory: [], automations: [] };
  // Helpers that go on by themselves after the answer (delegate_task in the background): chat -> Map(call -> { name, stop })
  const helpers = new Map();
  const helpersOf = (chat) => helpers.get(chat) || new Map(); // (list_agents and stop_agent: public/helpers.js)
  const helperStarted = (chat, id, h) => { (helpers.get(chat) || helpers.set(chat, new Map()).get(chat)).set(id, h); }; const helperEnded = (chat, id) => { helpers.get(chat)?.delete(id); };

  // (A message sent while the AI worked is in the middle of a turn: what that turn brought is told apart by its time alone.)
  const idsOf = (m, tail) => (m.role === 'user' ? tail.map((x) => x.id) : undefined);
  // Everything after message m. With the AI still working it is only what there is so far: it is looked at again after it stopped.
  async function look(s, m) {
    const at = s.messages.indexOf(m);
    const tail = at >= 0 ? s.messages.slice(at) : []; const calls = tail.flatMap((x) => x.toolCalls || []).filter((c) => !c.harness); const ids = new Set(s.messages.map((x) => x.id));
    const [world, files] = await Promise.all([quiet(post('/api/rewind', { sessionId: s.id, since: m.ts, msgs: idsOf(m, tail) })), quiet(filesSince(s.id, s.messages, m.id))]);
    // A phone has the chat, the files the AI made and memory. The rest can only come from a PC's chat (Import All), and is left alone.
    if (onPhone()) return { s, m, tail, calls, files, chats: [], helpers: [], ...NOTHING, memory: world?.memory || [], old: [], tree: null, watch: null, away: false };
    const chats = []; for (const id of new Set(calls.map((c) => c.forkId).filter(Boolean))) {
      const c = state.loaded.get(id) || (state.sessions.some((x) => x.id === id) ? await quiet(loadChat(id)) : null); if (!c?.messages || c.startedBy?.id !== s.id) continue; // (deleted already, or this is a fork and the chat it comes from started it)
      const yours = c.messages.filter((x) => x.role === 'user' && !x.wake && !ids.has(x.id)).length > 1; // (you went on with it yourself: it is only stopped)
      chats.push({ id, title: shownTitle(c.title), yours, files: yours ? null : await quiet(filesSince(id)) });
    }
    const watch = state.prWatches?.get(s.id); const live = [...(helpers.get(s.id) || [])].filter(([id]) => calls.some((c) => c.id === id)).map(([, h]) => h);
    return {
      s, m, tail, calls, files, chats, helpers: live, ...(world || NOTHING), old: tail.flatMap((x) => x.undo?.automations || []), tree: s.worktree && calls.some((c) => c.name === 'enter_worktree') ? s.worktree : null, watch: watch && m.was && m.was.watch !== watch.number ? watch : null,
      away: calls.some((c) => (/^(?:run_command|manage_task|run_code)$/.test(c.name) && AWAY.test(String(c.args?.command || c.args?.code || ''))) || sentAway(c)),
    };
  }
  // The question's lines: [what, what happens to it]
  function lines(x) {
    const out = [[T('Chat'), T('This message and everything after it leave the chat. The message goes back into the message box, and the rest is kept as a version you can switch back to.')]]; const names = (l) => nameList(l.map((n) => (String(n).length > 60 ? `${String(n).slice(0, 59)}…` : String(n))));
    const all = (k) => [...new Set([x.files, ...x.chats.map((c) => c.files)].flatMap((f) => f?.[k] || []))]; const made = all('made'); const files = all('names'); const over = all('changed');
    if (isRunning(x.s.id)) out.push(['AI', T('Stops working')]);
    if (made.length || files.length) out.push([T('Files'), [made.length ? T('Deleted: {0}', names(made)) : '', files.length ? T('Put back as they were before: {0}', names(files)) : '', over.length ? T('Changed afterwards by you or a command (overwritten too): {0}.', names(over)) : '', x.files && !state.cmdCovered ? T('Changes made by commands aren’t undone.') : ''].filter(Boolean).join('. ').replace(/\.\. /g, '. ')]);
    const stopped = [...x.tasks.map((t) => t.title || t.command), ...x.helpers.map((h) => h.name)]; if (stopped.length) out.push([T('Background Tasks'), T('Stopped: {0}', names(stopped))]);
    const gone = x.chats.filter((c) => !c.yours); const kept = x.chats.filter((c) => c.yours && isRunning(c.id));
    if (gone.length) out.push([T('Chats It Started'), T('Stopped, and moved to Recently Deleted: {0}', names(gone.map((c) => c.title)))]); if (kept.length) out.push([T('Chats It Started'), T('Stopped: {0}', names(kept.map((c) => c.title)))]);
    if (x.automations.length) out.push([T('Automations'), T('Deleted: {0}', names(x.automations.map((a) => a.name)))]); if (x.old.length) out.push([T('Automations'), T('Back as they were before: {0}', names([...new Set(x.old.map((a) => a.name))]))]);
    if (x.memory.length) out.push([T('Memory'), T('Back as it was before: {0}', names(x.memory))]);
    if (x.tree) out.push([T('Git Worktree'), T('Closed. What was changed in it stays on the branch {0}.', x.tree.branch)]); if (x.watch) out.push([T('Pull Request #{0}', x.watch.number), T('Not watched anymore')]);
    if (x.away) out.push([T('Stays'), T('What is out of reach: Git commits, and what already went out, like a push, a pull request or a message.')]);
    return out;
  }
  const sure = (x) => ask(T('Are you sure you want to rewind to this message?'), lines(x));

  // The chat's own things as they were. (A message from before 1.0.66 has no m.was: then only what can be told from the chat.)
  function chatBack({ s, m, tail, calls }) {
    const was = m.was; const named = (n) => calls.some((c) => n.test(c.name));
    if (was) { s.todos = was.todos || []; s.allowedTools = was.grants || []; if (was.tools) s.activeTools = was.tools; else delete s.activeTools; if (was.plans) s.planApproved = was.plans; else delete s.planApproved; const arts = new Set(was.arts || []); s.artifacts = (s.artifacts || []).filter((a) => arts.has(artOf(a))); if (named(/^(?:enter_plan_mode|exit_plan_mode|submit_plan)$/)) s.mode = was.mode; }
    else if (named(/^todo_write$/) && !s.messages.slice(0, Math.max(0, s.messages.indexOf(m))).some((x) => x.toolCalls?.some((c) => c.name === 'todo_write'))) s.todos = [];
    const ids = new Set(calls.map((c) => c.id)); s.subagentLogs = (s.subagentLogs || []).filter((l) => !ids.has(l.id)); if (s.forks) s.forks = s.forks.filter((id) => !calls.some((c) => c.forkId === id)); s.bgDone = []; s.forksDone = []; delete s.openJob;
    // Folded into a summary after the message: unfolded again, with the summary there was
    const fold = tail.find((x) => x.kind === 'compact' && x.was); if (fold) { const hid = new Set(fold.was.hid); for (const x of s.messages) if (hid.has(x.id)) { delete x.hidden; delete x.compacted; } s.summary = fold.was.summary; }
  }
  // Does it, in this order: what still works is stopped, then the files go back (nobody writes them any more), then the rest.
  async function undo(x) {
    const { s } = x; for (const h of x.helpers) h.stop(); for (const c of x.chats) if (isRunning(c.id)) stopRun(c.id);
    for (const end = Date.now() + 15000; x.chats.some((c) => isRunning(c.id)) && Date.now() < end;) await new Promise((r) => { setTimeout(r, 50); });
    const did = await quiet(post('/api/rewind', { sessionId: s.id, since: x.m.ts, msgs: idsOf(x.m, x.tail), automations: x.old, do: true }));
    if (did?.automations || did?.forgot?.length) { const now = await quiet(api('/api/settings')); if (now) state.settings = now; }
    for (const c of x.chats) if (c.files) await putBack(c.id, c.files); if (x.files) await putBack(s.id, x.files, s);
    const gone = x.chats.filter((c) => !c.yours).map((c) => c.id); if (gone.length) await quiet(trashChats(gone));
    if (x.tree) { const w = x.tree; const r = await quiet(post('/api/worktree/finish', { repo: w.repo, root: w.root, branch: w.branch, base: w.base, message: `Work from the chat "${shownTitle(s.title)}"` })); if (r?.ok) { s.workspace = w.from; delete s.worktree; } else toast(T('Its Git worktree couldn’t be closed. It is still in {0}.', w.root), true); }
    if (x.watch) { await quiet(api(`/api/github/watch/${encodeURIComponent(s.id)}`, { method: 'DELETE' })); syncWatch(s.id, null); }
    chatBack(x); state.tasks = (await quiet(api('/api/tasks?rows=1')))?.tasks || state.tasks || []; touch(s, true); renderHeader(); renderAuxPane();
  }
  return { look, sure, undo, helperStarted, helperEnded, helpersOf };
}
