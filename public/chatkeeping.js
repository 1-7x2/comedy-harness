// Chats are saved, archived, tagged, pinned and deleted. Moved out of public/app.js.
import { runtimeDetach, rememberChat } from '/ui/turnhost.js';
import { trashCall } from '/trashview.js';
import { toTree, fromTree, syncedAt } from '/sessiontree.js';
import { t as T } from '/i18n.js';

export function createChatKeeping({
  api, confirmDialog, ensureLoaded, flushDrafts, forkChat, formDialog, isRunning, keepDraft, openSession, parseTags,
  pendingSave, photos, prepareChat, renderHeader, renderSidebar, saveTimers, shownTitle, state, toast, touch, trashChats,
  trashCtx, undoToast,
}) {
  // An archived chat is unpinned and marked archived (kept in its file); the chat list hides it until Show archived.
  async function archiveChat(chatId) {
    const s = await ensureLoaded(chatId);
    if (!s) return;
    s.pinned = false; s.archived = true; s.archivedAt = Date.now();
    patchChatMeta(chatId, { pinned: false, archived: true });
    touch(s, true, true);
    renderSidebar();
  }

  // A terminal or another window wrote into the chat this page has open. Not while a reply is written here, or with something of
  // ours not saved yet: then the save keeps both (writeSession in lib/chatstore.js), and what they wrote is the other version.
  function takeFresh(s, fresh) {
    if (!fresh?.messages || (fresh.updated || 0) <= (syncedAt.get(s) ?? s.updated ?? 0) || isRunning(s.id) || pendingSave.has(s.id) || (syncedAt.has(s) && s.updated !== syncedAt.get(s))) return false;
    fromTree(fresh); for (const k of ['messages', 'updated', 'title', 'todos', 'fileChanges', 'summary', 'artifacts', 'activeLeaf']) if (k in fresh) s[k] = fresh[k];
    if (fresh.treeRest) s.treeRest = fresh.treeRest; else delete s.treeRest; syncedAt.set(s, s.updated || 0); return true;
  }
  async function lookAgain(s) {
    if (!s?.messages?.length || s.subagent || s.gone || isRunning(s.id) || !syncedAt.has(s) || !((state.sessions.find((x) => x.id === s.id)?.updated || 0) > syncedAt.get(s))) return false; // (the list says when each was last written)
    const fresh = await api(`/api/sessions/${encodeURIComponent(s.id)}`).catch(() => null); return !!fresh && takeFresh(s, fresh);
  }
  async function keepOthers(s) {
    const there = await api(`/api/sessions/${encodeURIComponent(s.id)}`).catch(() => null); if (!there?.messages) return; const have = new Set([...s.messages, ...(s.treeRest || [])].map((m) => m.id));
    const more = there.messages.filter((m) => !have.has(m.id)); if (!more.length) return; toTree({ treeRest: [1] }, s.messages); s.treeRest = [...(s.treeRest || []), ...more];
  }

  const saveChain = new Map(); const waiting = new Map(); // chat id -> its save that waits for the one on its way
  // While a reply is written, its chat is saved every 2 seconds. With a phone's photo in it that is 6 MB each time, and a slow phone needs
  // longer than that for one save: they piled up, and the reply stood still behind them. So one at a time, and after it a pause twice as
  // long as it took. What happens at the end of a reply is saved with saveNow, as always.
  const saving = new Map(); // chat id -> { on: saves on their way, rest: when the next one of these may start }
  const saveMeanwhile = (s) => { const x = saving.get(s.id); if (!x?.on && performance.now() >= (x?.rest || 0)) saveNow(s); };
  function saveNow(s) {
    clearTimeout(saveTimers.get(s.id)); saveTimers.delete(s.id); pendingSave.delete(s.id);
    if (!s.messages?.length || s.subagent || s.gone) return Promise.resolve(); // (gone: it is in Recently deleted)
    // One is on its way and one waits for it: the one that waits takes along what is new, instead of writing the whole chat once more.
    if (waiting.has(s.id)) return waiting.get(s.id);
    const all = () => { const { treeRest, ...saved } = s; return { ...saved, ...toTree(s, s.messages.map(({ streaming, checking, ...m }) => m)) }; }; // (a photo in it goes to the server once: public/photosonce.js)
    let at = 0; let base = 0; let t0 = 0; const x = saving.get(s.id) || { on: 0, rest: 0 }; x.on++; saving.set(s.id, x);
    const p = (saveChain.get(s.id) || Promise.resolve())
      .then(() => { waiting.delete(s.id); at = s.updated || 0; t0 = performance.now(); base = syncedAt.get(s) || 0; return api(`/api/sessions/${encodeURIComponent(s.id)}${base ? `?base=${base}` : ''}`, { method: 'PUT', big: all(), again: all, keepalive: 'small' }); })
      .then((r) => { syncedAt.set(s, at); if (r?.added) keepOthers(s); // the saved folder deleted or back: "(missing)" follows it
        const sum = state.sessions.find((x) => x.id === s.id);
        if (!sum || typeof r?.workspaceExists !== 'boolean' || (r.workspace || '') !== (sum.workspace || '') || sum.workspaceExists === r.workspaceExists) return;
        sum.workspaceExists = r.workspaceExists;
        if (state.current?.id === s.id) renderHeader();
      })
      .catch((e) => toast(`Save failed: ${e.message}`, true));
    saveChain.set(s.id, p); waiting.set(s.id, p);
    p.then(() => { x.on--; const now = performance.now(); x.rest = now + Math.min(60000, 2 * (now - t0)); });
    return p;
  }
  // Writes every unsaved chat (including replies still streaming). Called when the window hides or closes.
  function flushSaves() {
    const chats = new Set([...pendingSave.values(), ...[...state.running.keys()].map((id) => state.loaded.get(id)).filter(Boolean)]);
    keepDraft(); // what is in the box right now, too (lib/drafts.js)
    return Promise.all([...[...chats].map(saveNow), flushDrafts({ keepalive: true })]);
  }
  window.__flushSaves = flushSaves; // the desktop shell calls this before the window closes
  addEventListener('pagehide', () => {
    flushSaves();
    runtimeDetach(); // this window's turns go on on the server; the next window (or this one, reloaded) picks them up
    rememberChat(state.current?.id || '');
    // The replies this window was writing stop with it (the agent runs in the page): off the running list now, so no
    // other window shows them as "Running in another window" for the next 90 seconds (lib/runningjobs.js).
    for (const id of state.running.keys()) fetch('/api/running', { method: 'POST', keepalive: true, headers: { 'x-comedy': '1', 'content-type': 'application/json' }, body: JSON.stringify({ id, end: true }) }).catch(() => {});
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) flushSaves(); });

  // Deleting a chat puts it in "Recently Deleted" for 30 days (lib/trash.js). Nothing is asked, as it can come back: the bar
  // at the bottom has Undo. A reply still being written is stopped first, and what it wrote so far is saved with the chat.
  async function deleteSession(id) {
    const s = state.sessions.find((x) => x.id === id) || state.loaded.get(id);
    if (isRunning(id) && !(await confirmDialog(T('Delete this chat?'), T('The AI is still working in it. Deleting the chat stops it.'), T('Delete')))) return;
    const { gone, error } = await trashChats([id]);
    if (!gone.size) { toast(error || T('It didn’t work.'), true); return; }
    undoToast(T('“{0}” is in Recently Deleted', shownTitle(s?.title).slice(0, 60)), () => restoreChats([id], true));
  }

  async function restoreChats(ids, show = false) {
    const r = await trashCall(trashCtx(), 'restore', ids); const back = (r.results || []).filter((x) => x.ok).map((x) => x.chat);
    const bad = r.error || (r.results || []).find((x) => !x.ok)?.error; if (bad) toast(bad, true);
    chatsRestored(back); if (show && back.length === 1) await openSession(back[0].id);
  }
  function chatsRestored(chats) {
    if (!chats.length) return;
    const ids = new Set(chats.map((c) => c.id)); state.sessions = [...state.sessions.filter((x) => !ids.has(x.id)), ...chats].sort((a, b) => b.updated - a.updated);
    state.trashCount = Math.max(0, (state.trashCount || 0) - chats.length); renderSidebar();
  }

  // Tags and archive (server.js /api/sessions/tag, /archive, /bulk). The chat list and an open chat get the same
  // fields, so the chat's next save keeps them.
  function patchChatMeta(id, patch) {
    const sum = state.sessions.find((x) => x.id === id); if (sum) Object.assign(sum, patch);
    const live = state.loaded.get(id); if (live && live !== sum) Object.assign(live, patch);
  }
  async function setArchived(ids, archived) {
    const r = ids.length === 1
      ? await api('/api/sessions/archive', { method: 'POST', body: JSON.stringify({ id: ids[0], archived }) }).catch((e) => ({ error: e.message }))
      : await api('/api/sessions/bulk', { method: 'POST', body: JSON.stringify({ ids, action: archived ? 'archive' : 'unarchive' }) }).catch((e) => ({ error: e.message }));
    if (r.error) { toast(r.error, true); return false; }
    for (const id of ids) patchChatMeta(id, { archived });
    renderSidebar();
    toast(ids.length === 1 ? T(archived ? 'Archived' : 'Unarchived') : T(archived ? 'Archived {0} chats' : 'Unarchived {0} chats', ids.length));
    return true;
  }

  async function editTags(id) {
    const cur = state.sessions.find((x) => x.id === id)?.tags || [];
    const v = await formDialog(T('Tags'), [{ key: 'tags', label: T('Tags, separated by commas'), value: cur.join(', '), placeholder: 'work, bug, idea' }], T('Save'));
    if (!v) return;
    const r = await api('/api/sessions/tag', { method: 'POST', body: JSON.stringify({ id, tags: parseTags(v.tags) }) }).catch((e) => ({ error: e.message }));
    if (r.error) { toast(r.error, true); return; }
    patchChatMeta(id, { tags: r.tags || [] }); renderSidebar();
  }
  // Takes one tag off these chats, or every tag (tag ''). With Undo: what each chat had.
  async function removeTags(ids, tag = '') {
    const before = ids.map((id) => [id, [...(state.sessions.find((x) => x.id === id)?.tags || [])]]).filter(([, t]) => t.length);
    const r = await api('/api/sessions/bulk', { method: 'POST', body: JSON.stringify({ ids: before.map(([id]) => id), action: 'untag', ...(tag ? { tag } : {}) }) }).catch((e) => ({ error: e.message, results: [] }));
    if (r.error) { toast(r.error, true); return false; }
    for (const x of r.results || []) if (x.ok) patchChatMeta(x.id, { tags: x.tags || [] });
    renderSidebar();
    undoToast(tag ? T('Removed #{0}', tag) : T('Removed all tags'), async () => {
      for (const [id, tags] of before) { const b = await api('/api/sessions/tag', { method: 'POST', body: JSON.stringify({ id, tags }) }).catch(() => null); if (b?.tags) patchChatMeta(id, { tags: b.tags }); }
      renderSidebar();
    });
    return true;
  }
  // Fork from the list: the whole chat, read from disk when it isn't open.
  async function forkById(id) {
    let s = state.loaded.get(id);
    if (!s) { const r = await api(`/api/sessions/${encodeURIComponent(id)}`).catch((e) => ({ error: e.message })); if (r.error) { toast(r.error, true); return; } s = prepareChat(r); }
    forkChat(s);
  }

  async function togglePin(id) {
    const s = state.loaded.get(id) || fromTree(await api(`/api/sessions/${encodeURIComponent(id)}`));
    state.loaded.set(id, s);
    s.pinned = !s.pinned;
    touch(s, true, true);
  }

  return {
    archiveChat, chatsRestored, deleteSession, editTags, forkById, lookAgain, patchChatMeta, removeTags, restoreChats, saveMeanwhile, saveNow,
    setArchived, takeFresh, togglePin,
  };
}
