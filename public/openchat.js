// A chat is made, loaded, opened or gets a message from elsewhere, and a turn another window left running on the server
// goes on in this one. Moved out of public/app.js.
import { runtimeStatus, RUNNER, runtimeAdoptable, runtimeAdopt, runtimeEnd, inboxTake } from '/ui/turnhost.js';
import { chatOnPhone } from '/phone.js';
import { chatNow } from '/rewindall.js';
import { NEW_CHAT, isUnnamed } from '/chattitle.js';
import { fromTree } from '/sessiontree.js';

export function createOpenChat({
  $, activeModel, api, chatProject, clearGhost, closeSidebarMobile, follow, isNoProjectWs, isRunning, lookAgain, modelInfo,
  newChatModel, noProjectDir, normWs, orphanDraft, pendingSave, permOf, preloadModel, prepareChat, projectForWs,
  pushNavHistory, queueChanged, renderAll, renderAuxPane, renderMessages, renderSidebar, restoreDraft, runTurn,
  saveTimers, settleStale, stashDraft, state, toast, touch, uid, updateComposer,
}) {
  // The folder a new chat starts in: none (No Project), unless Settings → General names a real default folder. The
  // home folder is not one (even when a project points at it, like the VICTUS project: launch picked that), and
  // neither is the app's own folder, an old default.
  function startFolder() {
    const d = String(state.settings.defaultWorkspace || '').trim();
    if (!d || normWs(d) === normWs(state.info.home)) return '';
    if (state.info.rootDir && (normWs(d) === normWs(state.info.rootDir) || /\.asar(\\|$)/i.test(d))) return '';
    return d;
  }

  // Tree sessions (public/sessiontree.js fromTree/toTree): the CLI keeps every branch in one list (parentId,
  // activeLeaf). The page works on the active path; the other branches wait in s.treeRest and go back into the file
  // on every save.
  // A chat that may not be open yet, loaded and tidied the way openSession does it (without switching to it).
  async function ensureLoaded(id) {
    let s = state.loaded.get(id);
    if (s) return s;
    try { s = await api(`/api/sessions/${encodeURIComponent(id)}`); } catch { return null; }
    if (!s || typeof s !== 'object') return null;
    if (!Array.isArray(s.messages)) s.messages = [];
    fromTree(s);
    for (const m of s.messages) {
      delete m.streaming; delete m.checking; delete m.review;
      if (m.attachments != null && !Array.isArray(m.attachments)) m.attachments = typeof m.attachments === 'object' && m.attachments.kind ? [m.attachments] : [];
      if (m.toolCalls != null && !Array.isArray(m.toolCalls)) m.toolCalls = [];
    }
    for (const k of ['todos', 'artifacts', 'fileChanges', 'subagentLogs', 'allowedTools']) if (!Array.isArray(s[k])) s[k] = [];
    s.mode ||= 'agent'; s.checkoutMode ||= 'local'; chatOnPhone(s);
    settleStale(s);
    state.loaded.set(id, s);
    return s;
  }
  // Sends a prompt into a chat without the composer (PR auto-fix, /loop): queued when that chat is busy.
  function sendPromptTo(s, text, extra = {}) {
    if (!s || !String(text || '').trim()) return;
    if (isRunning(s.id)) {
      state.autoQueued ||= new Map();
      const q = state.autoQueued.get(s.id) || [];
      q.push(text); state.autoQueued.set(s.id, q);
      return;
    }
    if (!s.model?.name) { const m = activeModel(); if (!m) { toast('No model available yet. Add an API key in Settings → Models & Keys, or start Ollama.', true); return; } s.model = { provider: m.provider, name: m.name }; }
    s.messages.push({ id: uid(), role: 'user', content: text, attachments: [], ts: Date.now(), was: chatNow(s, state.prWatches?.get(s.id)?.number), ...extra });
    touch(s, true);
    if (state.current?.id === s.id) { if (!follow.up) { follow.on = false; follow.pin = `m-${s.messages.at(-1).id}`; } renderMessages(); updateComposer(); }
    runTurn(s);
  }

  function makeSession(over = {}) {
    const opts = over && !(over instanceof Event) ? over : {};
    const ws = opts.noFolder ? '' : opts.workspace || state.settings.defaultWorkspace || state.info.home;
    const proj = projectForWs(ws);
    return chatOnPhone({
      id: uid(), title: NEW_CHAT, created: Date.now(), updated: Date.now(),
      model: newChatModel(), mode: 'agent', think: state.settings.think,
      permission: proj?.permissions?.toolApproval || permOf(null),
      checkoutMode: proj?.checkoutMode || 'local',
      workspace: ws, messages: [], todos: [], artifacts: [], fileChanges: [], subagentLogs: [],
      allowedTools: [], pinned: false, ...opts,
    });
  }
  let openSeq = 0;
  function newChat(over = {}) {
    openSeq++;
    clearGhost();
    const opts = over && !(over instanceof Event) ? over : {};
    // A new chat starts in No project (the app opening, + New Conversation, Ctrl+N, the + on Conversations), or in the
    // folder it was started for: a project's own + or its right-click menu, or a default folder set in Settings. It
    // no longer takes the folder of the chat you were in: that is how the home folder came back as "Home".
    // It also starts on its own: the model used last, Agent mode and the project's permission, with an empty box.
    let ws = opts.noFolder ? noProjectDir() : opts.workspace || startFolder() || noProjectDir(); // No project: the shared Comedy Harness folder
    // What you had typed in a chat you never sent, in this folder (or, as the app opens, in any folder) comes back:
    // the same chat, with its folder, model and mode (drafts on disk, lib/drafts.js).
    const { anyDraft, noFolder: _noFolder, ...rest } = opts; // (noFolder: chosen below, only when there is no shared folder to work in)
    stashDraft();
    const orphan = rest.id ? null : orphanDraft(anyDraft ? undefined : ws, !ws);
    const was = orphan?.d.chat;
    if (orphan && anyDraft) ws = was.noFolder ? noProjectDir() : was.workspace || '';
    const s = makeSession({
      ...rest,
      ...(orphan ? { id: orphan.id, ...(was.model?.name && modelInfo(was.model) ? { model: { provider: was.model.provider, name: was.model.name } } : {}), ...(was.mode ? { mode: was.mode } : {}) } : {}),
      ...(ws ? { workspace: ws, ...(isNoProjectWs(ws) ? { noProject: true } : {}) } : { noFolder: true, noProject: true, workspace: '' }),
    });
    state.loaded.set(s.id, s);
    state.current = s;
    state.activeProjectId = chatProject(s)?.id || null;
    state.editing = null; state.browserState = null;
    restoreDraft(s);
    state.auxTab = 'todo'; // a new chat starts on its own (empty) plan, not on the last chat's tab
    pushNavHistory(s.id);
    renderAll();
    // The app opening (anyDraft) never takes the cursor from where you already are: Find, a field of the Settings.
    const at = document.activeElement;
    if (!anyDraft || !at || at === document.body || at.closest?.('#boot')) $('#input').focus();
    closeSidebarMobile();
    preloadModel();
  }

  // The chat that is on its way. The start of the page waits for it (init in public/app.js): it was quicker than a chat somebody had clicked,
  // put its own page there, and the click was lost (GitHub's Mac, 2027-01-02).
  let coming = null; const onItsWay = (job) => { const j = job.finally(() => { if (coming === j) coming = null; }); coming = j; return j; };
  async function openSession(id) {
    const seq = ++openSeq;
    clearGhost();
    let s = state.loaded.get(id); if (s) lookAgain(s).then((newer) => { if (newer && state.current === s) renderAll(); }); // (a terminal may have gone on with it)
    if (!s) {
      try { s = await api(`/api/sessions/${encodeURIComponent(id)}`); }
      catch (e) { if (seq === openSeq) toast(`Couldn’t open chat: ${e.message}`, true); return; }
      if (state.loaded.has(id)) s = state.loaded.get(id); // (loaded meanwhile: a turn picked up from the server)
      else prepareChat(s);
      // Saved while a turn was running (turnState, set by runTurn): the app closed or crashed in the middle of it. The
      // chat says so at its end, once, instead of looking finished.
      // (Unless the server still holds the turn: another window drives it, or it waits there to be picked up.)
      const held = s.turnState === 'running' && !state.running.has(id) ? await runtimeStatus(id) : null;
      if (held && ['running', 'detached', 'stopping'].includes(held.state)) { if (held.runner !== RUNNER) setTimeout(adoptTurns, 0); }
      else if (s.turnState === 'running' && !state.running.has(id)) {
        s.turnState = 'interrupted';
        if (s.messages.at(-1)?.kind !== 'interrupted') s.messages.push({ id: uid(), role: 'event', kind: 'interrupted', content: 'This reply stopped when Comedy Harness closed. Send “continue” to let it go on.', ts: Date.now() });
      }
      state.loaded.set(id, s);
      if (seq !== openSeq) return;
    }
    const switching = state.current?.id !== s.id;
    if (switching) stashDraft();
    state.current = s;
    state.editing = null; state.browserState = null;
    if (switching) restoreDraft(s);
    pushNavHistory(s.id);
    const proj = chatProject(s);
    state.activeProjectId = proj?.id || null;
    if (proj) state.expandedProjects.add(proj.id);
    renderAll();
    if (s.messages.length && isUnnamed(s.title) && !isRunning(s.id)) touch(s, true, true); // (from before chats were named without a model)
    closeSidebarMobile();
    // Queued here, but you were in another chat when the reply finished (or the app closed first): the first waits in
    // the box when it is empty, the rest stay queued above it.
    const later = state.queuedLater?.get(s.id);
    if (later?.length) {
      state.queuedLater.delete(s.id);
      const box = $('#input');
      if (!box.value.trim()) { box.value = later.shift(); toast('Your queued message is in the box: press Enter to send it.'); }
      if (later.length) (state.queued ||= new Map()).set(s.id, [...later, ...(state.queued.get(s.id) || [])]);
      queueChanged(s.id);
    }
    preloadModel();
    api(`/api/browser?sessionId=${encodeURIComponent(s.id)}`).then((st) => {
      if (state.current?.id === s.id && st?.url) { state.browserState = st; renderAuxPane(); }
    }).catch(() => {});
  }

  // A turn another window left running on the server (it reloaded, crashed or closed, and the server kept the reply and
  // the commands going) is adopted here: the chat is loaded, the reply is read again from the server, the tool calls
  // still running are joined (same run ids), and the rest of the turn runs in this window. Every 8 seconds and at start.
  async function adoptTurns() {
    if (adoptTurns.busy) return;
    adoptTurns.busy = true;
    try {
      for (const t of await runtimeAdoptable()) {
        if (isRunning(t.sessionId) || !state.sessions.some((x) => x.id === t.sessionId)) continue;
        const got = await runtimeAdopt(t.sessionId);
        if (got?.ok) await resumeTurn(t.sessionId, got).catch((e) => { console.warn('Comedy Harness: could not pick the turn up again', e); runtimeEnd(t.sessionId, 'error'); });
      }
    } finally { adoptTurns.busy = false; }
  }
  async function resumeTurn(id, got) {
    let s = state.loaded.get(id);
    if (!s) {
      const fetched = await api(`/api/sessions/${encodeURIComponent(id)}`);
      s = state.loaded.get(id) || prepareChat(fetched); // (opened meanwhile: the same chat object, so the view shows this turn)
      state.loaded.set(id, s);
    }
    const stream = got.stream && got.stream.sessionId === id && got.stream.kind === 'model' ? got.stream : null;
    let msg = got.turn?.messageId ? s.messages.find((m) => m.id === got.turn.messageId && m.role === 'assistant') : null;
    if (stream && (!msg || msg.id !== stream.messageId)) msg = s.messages.find((m) => m.id === stream.messageId && m.role === 'assistant') || null;
    // The reply's message was not saved yet (the window went away within a second or two): made again from the stream.
    if (stream && !msg && stream.messageId) { msg = { id: stream.messageId, role: 'assistant', content: '', reasoning: '', toolCalls: [], model: got.turn?.model || s.model, ts: stream.startedAt || Date.now(), streaming: true }; s.messages.push(msg); }
    const steer = (await inboxTake(id)).map((x) => x.payload).filter((x) => x && typeof x.text === 'string');
    if (state.current?.id === id) renderMessages();
    renderSidebar();
    await runTurn(s, { resume: { message: stream ? msg : null, streamId: stream?.id || '', turn: got.turn, steer } });
  }
  // Another window took this turn over: this one stops driving it, saves nothing more (that window saves it), and
  // shows the chat again from disk.
  function letGo(s) {
    clearTimeout(saveTimers.get(s.id)); saveTimers.delete(s.id); pendingSave.delete(s.id);
    state.running.delete(s.id);
    state.loaded.delete(s.id);
    if (state.current?.id === s.id) openSession(s.id).catch(() => {});
    updateComposer(); renderSidebar();
  }

  return {
    adoptTurns, chatComing: () => coming, ensureLoaded, letGo, makeSession, newChat, openSession: (id) => onItsWay(openSession(id)), sendPromptTo,
  };
}
