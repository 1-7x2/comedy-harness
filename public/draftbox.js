// What was typed and not sent yet, kept for each chat (on the server, and here while it can't be reached), moved out of
// public/app.js.
import { t as T } from '/i18n.js';

export function createDraftBox({
  $, api, esc, noProjectDir, renderAttachments, renderQueue, renderQuotes, renderSidebar, state, toast,
}) {
  // ---- drafts: what you type, attach, quote and queue in a conversation stays in that conversation, and on disk
  // (server.js /api/drafts, lib/drafts.js), so it survives closing the app, a crash, a restart or the computer
  // shutting down, like Claude's and T3 Code's message boxes. Switching chats puts each chat's own back in the box.
  // The text also goes to this browser's storage right away, so a crash between two saves loses nothing typed. A chat
  // that was never sent (a new one) keeps its folder, model and mode with its draft: the next new chat in the same
  // folder, and the app's next start, open it again as it was.
  const DRAFTS_KEY = 'comedy-drafts';
  const draftSent = new Map(); // chat id -> the attachments last written to disk (they are big: sent only when changed)
  const attSig = (atts) => (atts || []).map((a) => `${a.id}:${a.loading ? 1 : 0}:${a.vision ? 1 : 0}:${a.frames?.length || 0}`).join(',');
  const draftEmpty = (d) => !d || (!String(d.text || '').trim() && !d.attachments?.length && !d.quotes?.length && !d.queued?.length);
  async function loadDrafts() {
    let saved = [];
    try { saved = (await api('/api/drafts')).drafts || []; } catch { /* server too old or down: this browser's copy below */ }
    for (const d of saved) {
      if (!d?.id) continue;
      state.drafts.set(d.id, { text: d.text || '', attachments: d.attachments || [], quotes: d.quotes || [], queued: d.queued || [], at: d.at || 0, chat: d.chat || null });
      draftSent.set(d.id, attSig(d.attachments));
    }
    try {
      const local = JSON.parse(localStorage.getItem(DRAFTS_KEY) || '{}');
      if (local && typeof local === 'object' && !Array.isArray(local)) for (const [id, v] of Object.entries(local)) {
        const text = typeof v === 'string' ? v : v?.text; const at = typeof v === 'string' ? 0 : Number(v?.at) || 0;
        if (typeof text !== 'string') continue;
        const d = state.drafts.get(id);
        if (!d) { if (text.trim()) state.drafts.set(id, { text, attachments: [], quotes: [], queued: [], at }); } // (older builds kept only the text here)
        else if (at > (d.at || 0)) { d.text = text; d.at = at; } // typed after the last save reached the disk
      }
    } catch { /* no storage here */ }
    // Messages that were queued when the app closed: they wait for you in their chat (nothing runs after a start).
    for (const [id, d] of state.drafts) if (d.queued?.length) (state.queuedLater ||= new Map()).set(id, [...d.queued]);
  }
  function writeLocalDrafts() {
    try {
      const out = {};
      for (const [id, d] of [...state.drafts].slice(-100)) if (String(d.text || '').trim()) out[id] = { text: d.text.slice(0, 20000), at: d.at || 0 };
      localStorage.setItem(DRAFTS_KEY, JSON.stringify(out));
    } catch { /* storage full or blocked */ }
  }
  let draftsTimer = null;
  const draftDirty = new Set();
  function saveDrafts(id) {
    if (id) draftDirty.add(id);
    if (!draftsTimer) draftsTimer = setTimeout(() => flushDrafts(), 400);
  }
  // Writes the changed drafts now (the window hiding or closing calls it through flushSaves).
  function flushDrafts({ keepalive = false } = {}) {
    clearTimeout(draftsTimer); draftsTimer = null;
    writeLocalDrafts();
    const ids = [...draftDirty]; draftDirty.clear();
    return Promise.all(ids.map((id) => {
      const d = state.drafts.get(id);
      const url = `/api/drafts/${encodeURIComponent(id)}`;
      if (draftEmpty(d)) { draftSent.delete(id); return api(url, { method: 'DELETE', keepalive }).catch(() => {}); }
      const sig = attSig(d.attachments);
      const body = { text: d.text || '', quotes: d.quotes || [], queued: d.queued || [], at: d.at || Date.now(), chat: d.chat || null };
      if (sig !== draftSent.get(id)) body.attachments = (d.attachments || []).filter((a) => !a.loading).map(({ loading, progress, ...a }) => a);
      return api(url, { method: 'PUT', big: body, keepalive: keepalive && 'small' })
        .then((r) => { if (body.attachments && state.drafts.get(id) === d) draftSent.set(id, sig); if (r?.dropped) toast(T('Your attachments are too big to keep if the app closes; the text is kept.'), true); })
        .catch(() => { draftDirty.add(id); }); // tried again with the next save
    }));
  }
  // A chat not sent yet keeps how it was set up, so it can be opened again after a restart.
  const chatSetup = (s) => (s.messages.length ? null : { workspace: s.workspace || '', noFolder: !!s.noFolder, noProject: !!s.noProject, model: s.model || null, mode: s.mode || 'agent' });
  // Remembers what is in the box for the current chat (call it whenever the text, the attachments or the quotes change).
  function keepDraft() {
    const s = state.current;
    if (!s || state.editing) return; // the text of an old message being edited is not a draft
    putDraftOf(s, { text: $('#input').value, attachments: state.attachments, quotes: state.quotes });
  }
  function putDraftOf(s, { text, attachments, quotes }) {
    const queued = [...(state.queuedLater?.get(s.id) || []), ...(state.queued?.get(s.id) || [])];
    const had = state.drafts.has(s.id);
    const d = { text: text || '', attachments: attachments || [], quotes: quotes || [], queued, at: Date.now(), chat: chatSetup(s) };
    if (draftEmpty(d)) state.drafts.delete(s.id); else state.drafts.set(s.id, d);
    saveDrafts(s.id);
    if (had !== state.drafts.has(s.id)) renderSidebar(); // its Draft tag
  }

  const stashDraft = keepDraft; // before leaving a chat
  function restoreDraft(s) {
    const d = state.drafts.get(s.id);
    state.attachments = [...(d?.attachments || [])];
    state.quotes = [...(d?.quotes || [])];
    $('#input').value = d?.text || '';
    renderAttachments(); renderQuotes(); renderQueue();
  }
  // The chat was sent or deleted: what is left of its box (queued messages stay) is kept.
  function dropDraft(id) {
    const d = state.drafts.get(id);
    if (!d) return;
    const queued = [...(state.queuedLater?.get(id) || []), ...(state.queued?.get(id) || [])];
    if (queued.length && state.loaded.has(id)) state.drafts.set(id, { text: '', attachments: [], quotes: [], queued, at: Date.now(), chat: null });
    else state.drafts.delete(id);
    saveDrafts(id); flushDrafts(); // at once: a sent message must not come back in the box after a crash
    renderSidebar();
  }
  const hasDraft = (id) => !draftEmpty(state.drafts.get(id));
  // "Draft" in the sidebar: a chat with unsent text, files, quotes or queued messages in its box (not the open one).
  const draftTag = (id) => (id !== state.current?.id && hasDraft(id) ? `<span class="s-draft">${esc(T('Draft'))}</span>` : '');
  // A new chat in the same folder takes back the newest draft of a chat that was never sent (one you left, or the one
  // open when the app closed), instead of starting empty.
  function orphanDraft(ws, noFolder) {
    const key = (x) => String(x || '').replace(/[\\/]+$/, '').toLowerCase();
    let best = null;
    for (const [id, d] of state.drafts) {
      if (!d.chat || draftEmpty(d) || state.sessions.some((x) => x.id === id) || state.loaded.get(id)?.messages?.length) continue;
      const dNone = !!d.chat.noFolder && !noProjectDir(); const dWs = d.chat.noFolder ? noProjectDir() : d.chat.workspace; // (an old no-folder draft belongs to the shared folder now)
      if (ws !== undefined && (dNone !== !!noFolder || (!noFolder && key(dWs) !== key(ws)))) continue;
      if (!best || (d.at || 0) > (best.d.at || 0)) best = { id, d };
    }
    return best;
  }

  return { draftTag, dropDraft, flushDrafts, keepDraft, loadDrafts, orphanDraft, putDraftOf, restoreDraft, stashDraft };
}
