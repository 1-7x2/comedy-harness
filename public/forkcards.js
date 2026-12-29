// Chats a model starts (start_session, public/forks.js), a chat handed to another model, and their cards. Moved out of
// public/app.js.
import { t as T } from '/i18n.js';
import { taskGoal } from '/steer.js';
import { DONTASK_DENIED } from '/approval.js';
import { NO_CHAINS_TEXT, MAX_FORKS } from '/forks.js';
import { KEPT_TEXT, handOffBrief, HANDED_TEXT } from '/turnend.js';
import { openSteps } from '/tasklist.js';

export function createForkCards({
  api, approvalContext, esc, forkState, ic, isRunning, makeSession, modelInfo, othersRunning, renderAuxPane,
  sendPromptTo, shownTitle, state, touch, userWords, waitFor, live,
}) {
  // The started chat runs in this window like any chat (sendPromptTo); its card in the parent shows its state live.
  function forkSetup(s) {
    const clone = (v) => JSON.parse(JSON.stringify(v));
    const setup = {
      workspace: s.workspace, noFolder: !!s.noFolder, noProject: !!s.noProject,
      environmentId: s.environmentId, environmentName: s.environmentName, environmentWs: s.environmentWs,
      checkoutMode: s.checkoutMode, model: s.model ? { ...s.model } : s.model, mode: s.mode, think: s.think, permission: s.permission,
      addedFolders: clone(s.addedFolders || []), envFolders: clone(s.envFolders || []), summary: s.summary || '', todos: clone(s.todos || []),
      asked: clone(s.asked || []), keptRules: clone(s.keptRules || []), compactNotes: s.compactNotes ? clone(s.compactNotes) : undefined, notesFiles: s.notesFiles ? [...s.notesFiles] : undefined, mediaRatio: s.mediaRatio || undefined,
    };
    for (const k of Object.keys(setup)) if (setup[k] === undefined) delete setup[k];
    return setup;
  }

  // hand_off_task (public/turnend.js): the user asked something unrelated while the job ran (a steer), so the job moves
  // to its own chat: a fork of this one up to the moment the message came, with the remaining plan and the open tasks.
  // The same OK as start_session (a card, unless Turbo), the same limits (3 at a time, none from a started chat).
  async function handOffTool(s, tc, run, asst) {
    const a = tc.args || {};
    if (s.startedBy || s.subagent) return { ok: false, output: NO_CHAINS_TEXT };
    const title = String(a.title || '').replace(/\s+/g, ' ').trim().slice(0, 80);
    const plan = String(a.remaining_plan || a.plan || '').trim();
    if (!title || !plan) return { ok: false, output: 'Error: hand_off_task needs a title and remaining_plan (what is left of the job).' };
    const live = (s.forks || []).filter((id) => isRunning(id));
    if (live.length >= MAX_FORKS) return { ok: false, output: `Not moved: ${live.length} chats you started are still running (at most ${MAX_FORKS} at a time). Answer the new message briefly, then go on with the job here.` };
    const ctx = approvalContext(s, tc);
    if (!(ctx.preset === 'all' || (ctx.grants || []).includes('hand_off_task') || ctx.rule?.decision === 'allow')) {
      if (ctx.preset === 'dontask') return { ok: false, denied: true, output: `Error: ${DONTASK_DENIED}` };
      const answer = await waitFor(s, tc, run, asst);
      if (answer === 'here') { tc.choice = 'kept'; return { ok: true, output: KEPT_TEXT }; }
      if (answer !== 'once') { tc.choice = 'kept'; return { ok: true, output: KEPT_TEXT }; }
    }
    // Up to the user's new message (the first one this turn read while it worked), so the new chat does not answer it.
    const lastUser = s.messages.map((m) => m.role).lastIndexOf('user');
    const steerAt = s.messages.findIndex((m, i) => i > lastUser && m.role === 'event' && m.kind === 'steer');
    const upTo = steerAt > 0 ? steerAt : s.messages.lastIndexOf(asst);
    const open = openSteps(s.todos || []);
    const child = makeSession({ ...forkSetup(s), todos: JSON.parse(JSON.stringify(open)), mode: ['agent', 'goal', 'boost'].includes(s.mode) ? s.mode : 'agent', title, forkedFrom: s.id, startedBy: { id: s.id, title: shownTitle(s.title) }, handedOver: true });
    child.messages = JSON.parse(JSON.stringify(s.messages.slice(0, upTo < 0 ? s.messages.length : upTo))).map((m) => { delete m.branch; delete m.streaming; delete m.checking; delete m.nextStep; return m; });
    state.loaded.set(child.id, child);
    s.forks = [...(s.forks || []), child.id];
    tc.forkId = child.id;
    s.todos = []; // the job's tasks went with it
    touch(s); renderAuxPane();
    sendPromptTo(child, handOffBrief({ parentTitle: shownTitle(s.title), plan, todos: open }));
    ensureForkTicker();
    return { ok: true, output: HANDED_TEXT(title) };
  }

  function forkCardInner(id, fallbackTitle = '') {
    const c = state.loaded.get(id) || (state.sessions || []).find((x) => x.id === id); // open in this window, or its saved summary
    const [st, text] = forkState(id);
    const model = c ? (modelInfo(c.model)?.label || c.model?.name || '') : '';
    return `<span class="fk-main"><b class="notranslate">${esc(c ? shownTitle(c.title) : fallbackTitle || T('Untitled'))}</b><span class="fk-status${st === 'done' ? ' notranslate' : ''}">${esc(text)}</span></span><span class="fk-model notranslate">${esc(model)}</span><span class="fk-dot ${st}"></span>${ic('chev', 'fk-chev')}`;
  }
  function sessionCard(s, tc, res, pending) {
    const a = tc.args || {};
    const handoff = tc.name === 'hand_off_task';
    if (pending) {
      const fork = handoff || String(a.context || '') === 'fork';
      return `<div class="suggest-card" data-tc="${esc(tc.id)}"><div class="sg-head">${esc(T(handoff ? 'Move this job to its own chat?' : 'Suggested Task'))}${handoff ? '' : `<button class="sg-x" data-approve="deny" title="${esc(T('Dismiss'))}">${ic('x')}</button>`}</div>
      <div class="sg-title notranslate">${esc(String(a.title || ''))}</div><div class="sg-task notranslate">${esc(String((handoff ? a.remaining_plan : a.task) || '').slice(0, 600))}</div>
      <div class="sg-actions"><span class="sg-kind">${esc(T(fork ? 'Forks this chat' : 'Starts fresh'))}</span><span class="sg-grow"></span><button class="btn small" data-approve="here">${esc(T(handoff ? 'Keep It Here' : 'Do It Here'))}</button><button class="btn primary small" data-approve="once">${esc(T(handoff ? 'Move It' : 'Start New Chat'))}</button></div></div>`;
    }
    if (tc.forkId) return `<div class="fork-card" data-fork="${esc(tc.forkId)}" data-fork-title="${esc(String(a.title || ''))}" role="button" tabindex="0" title="${esc(T('Open This Chat'))}">${forkCardInner(tc.forkId, String(a.title || ''))}</div>`;
    const said = tc.choice === 'kept' ? T('Kept in this chat') : tc.choice === 'here' ? T('You chose to do it here') : tc.choice === 'dismissed' ? T('Dismissed') : res?.ok === false ? T('Not started') : '';
    return `<div class="sub-line fork-note">${ic('git-branch', 'inl')} <span class="t-name notranslate">${esc(String(a.title || ''))}</span>${said ? `<span class="t-status ${tc.choice === 'here' ? 'ok' : 'bad'}">${esc(said)}</span>` : ''}</div>`;
  }
  // The cards follow their chats while any of them runs.
  let forkTicker = 0;
  function ensureForkTicker() {
    if (forkTicker) return;
    forkTicker = setInterval(() => {
      const cards = document.querySelectorAll('.fork-card[data-fork]');
      for (const el of cards) { const html = forkCardInner(el.dataset.fork, el.dataset.forkTitle || ''); if (el.innerHTML !== html) el.innerHTML = html; }
      if (!cards.length && ![...state.running.keys()].some((id) => state.loaded.get(id)?.startedBy) && !live.remoteRuns.size) { clearInterval(forkTicker); forkTicker = 0; }
    }, 1500);
  }

  async function beatRunning(s, run, model) {
    if (s.subagent) return;
    const open = (s.todos || []).find((t) => t.status === 'in_progress')?.content;
    const lastUser = [...s.messages].reverse().find((m) => m.role === 'user');
    const what = open || (run.tool ? `using ${run.tool.name}` : '') || (lastUser ? taskGoal([userWords(lastUser).replace(/^\[Started by the AI[^\]]*\]\s*/, '')]) : ''); // a started chat: its task, not the header of its brief
    try {
      const r = await api('/api/running', { method: 'POST', body: JSON.stringify({ id: s.id, title: shownTitle(s.title), workspace: s.noFolder ? '' : s.workspace || '', model: model?.label || model?.name || '', what, startedBy: s.startedBy?.title || '' }) });
      othersRunning.set(s.id, Array.isArray(r?.others) ? r.others : []);
    } catch { othersRunning.delete(s.id); }
  }

  // The answer the turn's cards hang under: while it runs, the newest answer; once it is done, its last answer with the
  // next-step box or with words (the reviewer's card can come after it), so the box, the task list and the files card
  // stay together under the answer you read.
  function cardAnchor(s) {
    const lastUser = s.messages.map((m) => m.role).lastIndexOf('user');
    const turn = s.messages.slice(lastUser + 1).filter((m) => m.role === 'assistant' && !m.nudge);
    if (state.running.has(s.id)) return turn.at(-1) || null;
    return [...turn].reverse().find((m) => m.nextStep) || [...turn].reverse().find((m) => String(m.content || '').trim()) || turn.at(-1) || null;
  }

  return {
    beatRunning, cardAnchor, ensureForkTicker, forkSetup, handOffTool, sessionCard,
  };
}
