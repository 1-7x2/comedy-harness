// Back and forward through the chats, the branches Edit and Retry keep, and a chat forked into a new one. Moved out of
// public/app.js.
import { t as T, inBrackets } from '/i18n.js';

export function createChatBranches({
  esc, isRunning, newChat, openSession, renderHeader, renderMessages, renderSidebar, shownTitle, state, toast, touch,
}) {
  function pushNavHistory(id) {
    if (!id || state.navJumping) return;
    if (state.navHistory[state.navIndex] === id) return;
    state.navHistory = state.navHistory.slice(0, state.navIndex + 1);
    state.navHistory.push(id);
    if (state.navHistory.length > 50) state.navHistory.shift();
    state.navIndex = state.navHistory.length - 1;
  }
  let navDepth = 0;
  async function navStep(delta) {
    const nextIdx = state.navIndex + delta;
    if (nextIdx < 0 || nextIdx >= state.navHistory.length) return;
    state.navIndex = nextIdx;
    navDepth++;
    state.navJumping = true;
    try { await openSession(state.navHistory[nextIdx]); }
    finally { navDepth--; state.navJumping = navDepth > 0; renderHeader(); }
  }

  // A branch lives on the message right before the split (s.rootBranch when the chat split at its start):
  // { tails: [[messages], …], cur }; the live one is in s.messages and its place in tails is null. It never lives on an event (a
  // line like "Compacted", a message sent while the AI worked): branchNav looks past those, so the switch would be nowhere.
  function keepBranch(s, i) {
    if (i < 0 || i >= s.messages.length) return;
    let k = i; while (k > 0 && s.messages[k - 1].role === 'event') k--;
    const tail = s.messages.slice(k); const owner = k > 0 ? s.messages[k - 1] : null;
    const b = (owner ? owner.branch : s.rootBranch) || { tails: [null], cur: 0 };
    b.tails[b.cur] = tail;
    b.tails.push(null); b.cur = b.tails.length - 1;
    if (owner) owner.branch = b; else s.rootBranch = b;
  }
  function switchBranch(s, ownerId, j) {
    if (isRunning(s.id)) { toast('Wait for the current run to finish.'); return; }
    const k = ownerId === 'root' ? 0 : s.messages.findIndex((m) => m.id === ownerId) + 1;
    if (ownerId !== 'root' && k <= 0) return;
    const b = ownerId === 'root' ? s.rootBranch : s.messages[k - 1].branch;
    if (!b || j === b.cur || !Array.isArray(b.tails[j])) return;
    b.tails[b.cur] = s.messages.slice(k);
    s.messages.splice(k, Infinity, ...b.tails[j]);
    b.tails[j] = null; b.cur = j;
    touch(s); renderMessages();
  }
  // The branch switch for a message: when it is the first of yours (after any events) following a split.
  const isSent = (m) => m.role === 'event' && m.kind === 'steer';
  function branchNav(s, m) {
    const k = s.messages.indexOf(m);
    if (k < 0 || (m.role === 'event' && !isSent(m))) return '';
    let j = k - 1;
    while (j >= 0 && s.messages[j].role === 'event') { if (isSent(s.messages[j])) return ''; j--; }
    const b = j < 0 ? s.rootBranch : s.messages[j].branch;
    if (!b || b.tails.length < 2) return '';
    const owner = j < 0 ? 'root' : s.messages[j].id;
    return `<span class="branch-nav" title="${esc(T('Earlier versions kept by Edit and Retry'))}"><button data-branch="${esc(owner)}" data-to="${b.cur - 1}" ${b.cur === 0 ? 'disabled' : ''}>‹</button><span class="notranslate">${b.cur + 1}/${b.tails.length}</span><button data-branch="${esc(owner)}" data-to="${b.cur + 1}" ${b.cur === b.tails.length - 1 ? 'disabled' : ''}>›</button></span>`;
  }

  // Fork: a new chat with this chat's messages (all of them, up to a message index, or to the end of the turn a
  // message id belongs to) and its setup (folder, environment, checkout, model, mode, extra folders); the original stays.
  function forkChat(s, upTo = null) {
    if (!s) return;
    let end = s.messages.length;
    if (typeof upTo === 'number' && upTo >= 0) end = Math.min(s.messages.length, upTo + 1);
    else if (typeof upTo === 'string') {
      const i = s.messages.findIndex((m) => m.id === upTo);
      if (i < 0) return;
      // (From one you sent while the AI worked: up to the next one it read later. What was read together has one note for the AI.)
      let later = i; while (isSent(s.messages[i]) && s.messages[later + 1] && isSent(s.messages[later + 1])) later++;
      end = s.messages.findIndex((m, k) => k > later && (m.role === 'user' || (isSent(s.messages[i]) && isSent(m))));
      if (end < 0) end = s.messages.length;
    }
    const clone = (v) => JSON.parse(JSON.stringify(v));
    const copy = clone(s.messages.slice(0, end)).map((m) => { delete m.branch; delete m.streaming; delete m.checking; delete m.undo; return m; }); // (undo: what the original chat changed, for its own Rewind)
    const setup = {
      workspace: s.workspace, noFolder: !!s.noFolder, noProject: !!s.noProject,
      environmentId: s.environmentId, environmentName: s.environmentName, environmentWs: s.environmentWs,
      checkoutMode: s.checkoutMode, model: s.model ? { ...s.model } : s.model, mode: s.mode, think: s.think, permission: s.permission,
      addedFolders: clone(s.addedFolders || []), envFolders: clone(s.envFolders || []), summary: s.summary || '', todos: clone(s.todos || []),
      asked: clone(s.asked || []), keptRules: clone(s.keptRules || []), compactNotes: s.compactNotes ? clone(s.compactNotes) : undefined, notesFiles: s.notesFiles ? [...s.notesFiles] : undefined, mediaRatio: s.mediaRatio || undefined, // what compaction kept (public/chatnotes.js), the files the jobs touched, and the picture shape
    };
    for (const k of Object.keys(setup)) if (setup[k] === undefined) delete setup[k];
    newChat({ ...setup, title: `${shownTitle(s.title)}${inBrackets(T('fork'))}`, forkedFrom: s.id });
    const f = state.current;
    f.messages = copy;
    touch(f); renderMessages(); renderSidebar();
    toast(T('Forked chat'));
  }

  return {
    branchNav, forkChat, keepBranch, navStep, pushNavHistory, switchBranch,
  };
}
