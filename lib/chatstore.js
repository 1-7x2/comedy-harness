// The saved chats: one JSON file each in <data>/sessions, moved out of server.js. Reading and writing one, the list, the
// search index, the trash, tags, pins, export and import. The routes are in lib/routes/chats.js.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { scratchRoot, scratchDir, clearScratch, NOTES_FILE, readChatNotes, hasNotes, notesExcerpt } from './workfolders.js';
import { publish as publishEvent } from './runtime/event-bus.js';
import { createSqliteChatIndex } from './chatindex.js';
import { dropSnapshots } from './snapshots.js';
import { folderThere } from './remote.js';
import { skipDirReason } from './scan.js';
import { cleanLeaks, joinBytes } from '../public/leaks.js';
import { ensureIds } from '../public/sessiontree.js';
import { inIndex, recallChatsMulti, recallTerms, formatChatWindow } from '../public/textrules.js';
import { parseRecallDates, dateBound } from '../public/recalldates.js';
import { createRecallEmbed } from './recallembed.js';
import { createChatIndex, createFileIndex } from './indexes.js';
import { searchChats } from '../public/chatsearch.js';
import { createTrash } from './trash.js';
import { createChatPhotos } from './chatphotos.js';
import { dropCheckpoints } from './checkpoints.js';
import { pathTo, listBranches } from '../public/sessiontree.js';
import { readChatFile } from './chatimport.js';
import { normalizePersonalization } from '../public/personalization.js';

export function createChatStore({
  APP_VERSION, atomicWrite, closeSession, dataDir, DEFAULT_SETTINGS, dropShots, dropTasks = async () => {}, EXPORT_FORMAT, getSettings, getTools,
  portableSettings, saveSettings, scratchDirFor, SESSIONS, telemetry, memoryOf = null, photosApart = false, // (true on a phone: lib/chatphotos.js)
}) {
  const ID_RE = /^[A-Za-z0-9_-]{1,80}$/;
  const sessionFile = (id) => path.join(SESSIONS, `${id}.json`);
  const photos = createChatPhotos({ dir: path.join(dataDir, 'chat-photos'), write: atomicWrite });

  // The files of the working folders, for @ mentions (lib/indexes.js).
  const fileIndex = createFileIndex({ skipDir: (dir, name) => skipDirReason(dir, name) });
  // The words of every chat (lib/indexes.js): finding an earlier conversation reads only the chats that have them.
  const chatIndex = createChatIndex(path.join(dataDir, 'chat-index.json'), SESSIONS);
  // The same chats in SQLite with full-text search (node:sqlite, WAL + FTS5; lib/chatindex.js). The JSON files stay the
  // chats themselves: this is a cache, rebuilt from them, and when node:sqlite is missing the word index above is used.
  const sqlIndex = createSqliteChatIndex(path.join(dataDir, 'chat-index.sqlite'), SESSIONS);
  const sqlPending = new Map(); // chat id -> timer: a chat saved every few seconds while it streams is indexed once it rests
  function indexLater(s) {
    clearTimeout(sqlPending.get(s.id));
    sqlPending.set(s.id, setTimeout(() => { sqlPending.delete(s.id); sqlIndex.upsert(s).catch(() => {}); }, 3000).unref?.() ?? 0);
  }
  // Earlier chats that match a request: the index narrows them down, recallChats scores them. A chat in the folder the
  // user has open now comes first (it is usually the same project), and each one's notes say what it was about even
  // when the compaction folded its first messages away.
  const normFolder = (p) => String(p || '').toLowerCase().replace(/\\/g, '/').replace(/\/+$/, '');
  const sameFolder = (a, b) => !!normFolder(a) && normFolder(a) === normFolder(b);
  // Meaning on top of the word search, only with an embedding model Ollama already has on this PC (lib/recallembed.js).
  const recallEmbed = createRecallEmbed({ baseUrl: () => getSettings().ollamaUrl, dataDir: dataDir });
  async function recallFromIndex(query, exclude, workspace = '', opts = {}) {
    // Period words ("last Tuesday", "kemarin") become a date range and leave the search words (public/recalldates.js).
    // Several wordings of the same thing are searched at once (queries); their period words are taken out too.
    const parsed = parseRecallDates(query);
    let from = parsed.from; let to = parsed.to;
    const wordings = [parsed.rest];
    for (const q of Array.isArray(opts.queries) ? opts.queries.slice(0, 6) : []) {
      const p = parseRecallDates(String(q || '').slice(0, 500));
      if (from == null && p.from != null) { from = p.from; to = p.to; }
      wordings.push(p.rest);
    }
    if (opts.from != null && opts.from !== '') from = dateBound(opts.from);
    if (opts.to != null && opts.to !== '') to = dateBound(opts.to, true);
    const uniq = [...new Set(wordings.map((w) => w.trim()).filter(Boolean))];
    const termsList = uniq.map((w) => recallTerms(w)).filter((t) => t.size);
    // A project by name (Settings → Projects) is its folder; a folder or a part of one works as given.
    const asked = String(opts.project || '').trim();
    const proj = asked && (getSettings().projects || []).find((p) => String(p.name || '').toLowerCase() === asked.toLowerCase());
    const project = proj?.path || asked;
    const ranged = from != null || to != null;
    let ids = null;
    // With only a period and no words, the chats of that period are listed: more than the usual newest few are read.
    const known = termsList.every((t) => inIndex(t));
    if (await sqlIndex.refresh().catch(() => false)) ids = !known ? sqlIndex.latest(400, exclude || '') : termsList.length ? [...new Set(termsList.flatMap((t) => sqlIndex.candidates(t, { anyOf: true, exclude: exclude || '' })))] : sqlIndex.latest(ranged ? 400 : 8, exclude || '');
    if (!ids) { await chatIndex.refresh(); ids = !known ? chatIndex.latest(400, exclude) : termsList.length ? [...new Set(termsList.flatMap((t) => chatIndex.candidates(t, { anyOf: true })))] : chatIndex.latest(ranged ? 400 : 8, exclude); }
    const sessions = (await Promise.all(ids.filter((id) => id !== exclude).slice(0, 400).map((id) => readSession(id, { light: true })))).filter(Boolean);
    // (chats saved before answers were cleaned still hold made-up tags, and a model repeats what it reads: public/leaks.js)
    const names = Object.keys(getTools());
    const clean = sessions.map((s) => ({ ...s, messages: (s.messages || []).map((m) => (m?.role === 'assistant' && m.content ? { ...m, content: cleanLeaks(m.content, names) } : m)) }));
    const results = recallChatsMulti(clean, uniq.length ? uniq : [''], { exclude, workspace, from, to, project, tag: opts.tag, archived: opts.archived, withScore: true });
    // Meaning re-ranks the word search's hits; the latest-chats list keeps its newest-first order.
    const ranked = termsList.length && results.length > 1 ? await recallEmbed.rerank(results, clean, uniq.join(' ')) : results;
    return Promise.all(ranked.map(async ({ score, ...r }) => {
      const { text } = await readChatNotes(scratchDirFor(r.id), { max: 4000 });
      return hasNotes(text) ? { ...r, notes: notesExcerpt(text, 400) } : r;
    }));
  }
  // Reading an earlier chat around a search_chats hit (read_chat): the user's own chats from DATA/sessions only,
  // never a helper's or an automation's, and never another data folder. The page calls /api/chat-read, the CLI this.
  async function readChatMessages(id, opts = {}) {
    const chat = String(id || '');
    if (!ID_RE.test(chat)) return { ok: false, output: 'Give the chat id from search_chats.' };
    const s = await readSession(chat, { light: true });
    if (!s || s.subagent || s.automation) return { ok: false, output: `No chat "${chat}" among the user's own chats. Use an id from search_chats.` };
    return { ok: true, output: formatChatWindow(s, opts) };
  }
  // The notes of the other chats (Scratchpad\<chat id>\context.md): for "last time…", when the chat they mean may not be
  // in the index. Same project first, then the words of the request in the notes and the title. With no words, the
  // notes of chats in the same project, newest first.
  async function findChatNotes({ query = '', workspace = '', exclude = '', max = 5 } = {}) {
    const root = scratchRoot(dataDir);
    let ents = [];
    try { ents = await fsp.readdir(root, { withFileTypes: true }); } catch { return []; }
    const dirs = (await Promise.all(ents.map(async (e) => {
      // A folder is named by the chat id (scratchDirOf keeps a real id as it is); anything else is not a chat.
      if (!e.isDirectory() || !ID_RE.test(e.name) || e.name === exclude) return null;
      const dir = path.join(root, e.name);
      try { return { id: e.name, dir, mtime: (await fsp.stat(path.join(dir, NOTES_FILE))).mtimeMs }; } catch { return null; /* no notes */ }
    }))).filter(Boolean);
    dirs.sort((a, b) => b.mtime - a.mtime);
    const terms = recallTerms(query);
    const found = (await Promise.all(dirs.slice(0, 300).map(async (d) => {
      const [s, notes] = await Promise.all([readSession(d.id, { light: true }), readChatNotes(d.dir)]);
      if (!s || s.subagent || s.automation || !hasNotes(notes.text)) return null;
      return { s, notes };
    }))).filter(Boolean);
    const plain = (t) => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFC').toLowerCase();
    const out = [];
    for (const { s, notes } of found) {
      const sameProject = sameFolder(s.workspace, workspace);
      let score = sameProject ? 10 : 0;
      let hit = false;
      if (terms.size) {
        const text = plain(notes.text);
        const title = plain(s.title || '');
        for (const t of terms) {
          if (text.includes(t)) { score += 3; hit = true; }
          if (title.includes(t)) { score += 2; hit = true; }
        }
        if (!hit && !sameProject) continue;
      } else if (!sameProject) continue;
      out.push({ score, mtime: notes.mtime, id: s.id, title: s.title || 'Untitled', updated: s.updated || 0, workspace: s.workspace || '', sameProject, path: notes.path, excerpt: notesExcerpt(notes.text, 400) });
    }
    out.sort((a, b) => b.score - a.score || b.mtime - a.mtime);
    return out.slice(0, Math.min(10, Math.max(1, Number(max) || 5))).map(({ score, mtime, ...r }) => r);
  }
  // light: without its photos, for whoever only needs the words
  async function readSession(id, { light = false } = {}) {
    if (!ID_RE.test(id)) return null;
    for (let again = false; ; again = true) {
      let s; try { s = JSON.parse(await fsp.readFile(sessionFile(id), 'utf8')); } catch { return null; }
      if (light) { photos.light(s); return s; } if (!(await photos.whole(s, id)) || again) return s;
    }
  }
  // One of allSessions() with its photos, for a file that has to have all of it
  const wholeChat = async (s) => (sessionCache.get(s.id)?.apart ? (await readSession(s.id)) || s : s);
  // base: the `updated` the chat had when the one who saves it last read or wrote it (the page, a terminal). Another one may have
  // written into the same chat since, and saving it whole threw that away: those messages stay, as another version beside this one
  // (parentId). They are put into s, too. -> how many
  const saving = new Map(); const written = new Map(); // id -> what runs; id -> { at, updated }, so that the file isn't read for every save
  const stampOf = async (id) => { try { const st = await fsp.stat(sessionFile(id)); return `${st.mtimeMs}:${st.size}`; } catch { return ''; } };
  function writeSession(s, opts = {}) {
    if (!s || !ID_RE.test(s.id)) return Promise.reject(new Error('invalid session id'));
    const mine = (saving.get(s.id) || Promise.resolve()).then(() => writeNow(s, opts)); const done = mine.catch(() => {}); saving.set(s.id, done); done.then(() => { if (saving.get(s.id) === done) saving.delete(s.id); });
    return mine;
  }
  async function bringIn(s, base) {
    const at = await stampOf(s.id); if (!at) return 0; const known = written.get(s.id); if (known?.at === at && known.updated <= base) return 0;
    const there = await readSession(s.id); if (!there || !((there.updated || 0) > base)) return 0;
    ensureIds(there); const have = new Set((s.messages || []).map((m) => m?.id)); const more = there.messages.filter((m) => m?.id && !have.has(m.id) && (!m.ts || m.ts > base)); if (!more.length) return 0;
    ensureIds(s); s.messages.push(...more); return more.length;
  }
  async function writeNow(s, { base } = {}) {
    const added = Number.isFinite(base) ? await bringIn(s, base) : 0;
    const put = photosApart ? await photos.apart(s) : null; await atomicWrite(sessionFile(s.id), put ? put.text : JSON.stringify(s)); await put?.done(); written.set(s.id, { at: await stampOf(s.id), updated: s.updated || 0 });
    sessionCache.delete(s.id);
    indexLater(s);
    publishEvent('session.saved', { id: s.id, updated: s.updated || 0 }); return added;
  }
  // Deleting a chat: the file and everything kept for it (checkpoints, screenshots, guard state, REA, watchers,
  // previews, browser tabs). The DELETE route and the bulk route share this path.
  async function deleteSession(id) {
    await closeSession(id);
    await dropSessionData(id);
  }

  // What was kept for it: copies of changed files, snapshots, screenshots, what ran in it, timings, its scratchpad.
  async function dropSessionData(id) {
    await memoryOf?.gone(id); await dropCheckpoints(id); await dropSnapshots(id); await dropShots(id); await dropTasks(id); await telemetry.deleteSession(id).catch(() => {}); await clearScratch(scratchDir(dataDir, id)).catch(() => {});
  }
  // "Recently Deleted" (lib/trash.js): the app's Delete puts a chat there for 30 days, with what was kept for it. The
  // DELETE route, the bulk "delete" and the SDK delete for good.
  const trash = createTrash({ dir: path.join(dataDir, 'deleted-chats'), write: atomicWrite, drop: dropSessionData });
  async function trashSession(id) {
    const s = await readSession(id); if (!s) return false;
    await trash.put(s); await closeSession(id); return true;
  }
  async function restoreSession(id) {
    const t = await trash.take(id); if (!t) throw new Error('That chat isn’t in Recently Deleted anymore.');
    if (await readSession(id)) throw new Error('That chat is in the list already.'); // (it was imported again meanwhile)
    await writeSession(t.chat); await t.done(); await memoryOf?.back(id); return t.chat;
  }
  const listTrash = () => trash.list();
  async function searchSessions(q, { limit = 50 } = {}) {
    const r = searchChats(await allSessions(), String(q || ''), { limit: Math.min(1000, Math.max(1, Number(limit) || 50)), textOf: textOfMessage });
    return { total: r.total, words: r.words, results: r.results.map((x) => ({ ...summarize(x.chat), snippet: x.snippet, at: x.at })) };
  }
  async function setSessionPinned(id, pinned) {
    if (!ID_RE.test(String(id || ''))) throw new Error('bad id');
    const s = await readSession(id);
    if (!s) return null;
    s.pinned = !!pinned;
    if (s.pinned) s.archived = false;
    await writeSession(s);
    return summarize(s);
  }
  async function setSessionArchived(id, archived) {
    if (!ID_RE.test(String(id || ''))) throw new Error('bad id');
    const s = await readSession(id);
    if (!s) return null;
    s.archived = !!archived;
    if (s.archived) { s.pinned = false; s.archivedAt = Date.now(); }
    await writeSession(s);
    return summarize(s);
  }
  // Tags for the list and Ctrl+K: short lowercase labels, deduped, at most 20.
  function cleanTags(v) {
    return [...new Set((Array.isArray(v) ? v : []).map((t) => String(t).trim().toLowerCase().slice(0, 40)).filter(Boolean))].slice(0, 20);
  }
  // The importable JSON bundle: GET /api/export and the bulk export action share it.
  function exportBundle(sessions, { withSettings = false } = {}) {
    return {
      format: EXPORT_FORMAT, version: 1, app: `Comedy Harness ${APP_VERSION}`,
      exportedAt: new Date().toISOString(), sessionCount: sessions.length,
      ...(withSettings ? { settings: portableSettings() } : {}),
      sessions: [...sessions].sort((a, b) => a.created - b.created),
    };
  }
  // Every chat, for the list, search and recall. A chat file is read and parsed again only when it changed on disk
  // (its size or time), instead of every chat on every call: the sidebar, search and "remember that chat" each
  // listed them all, which grew with every chat kept. The chats handed out are the cached ones: read them, never
  // change them (a change belongs in writeSession).
  const sessionCache = new Map(); // id -> { mtimeMs, size, data }
  async function allSessions() {
    const files = (await fsp.readdir(SESSIONS)).filter((f) => f.endsWith('.json'));
    const ids = new Set();
    const out = [];
    await Promise.all(files.map(async (f) => {
      const id = f.slice(0, -5);
      ids.add(id);
      try {
        const full = path.join(SESSIONS, f);
        const st = await fsp.stat(full);
        let hit = sessionCache.get(id);
        if (!hit || hit.mtimeMs !== st.mtimeMs || hit.size !== st.size) {
          const data = JSON.parse(await fsp.readFile(full, 'utf8')); hit = { mtimeMs: st.mtimeMs, size: st.size, data, apart: photos.light(data) };
          sessionCache.set(id, hit);
        }
        out.push(hit.data);
      } catch { /* skip corrupt or just deleted */ }
    }));
    for (const id of sessionCache.keys()) if (!ids.has(id)) sessionCache.delete(id);
    return out;
  }
  function summarize(s) {
    const activePath = pathTo(s);
    const branches = listBranches(s);
    return {
      id: s.id, title: typeof s.title === 'string' ? joinBytes(s.title) : s.title, created: s.created, updated: s.updated, pinned: !!s.pinned,
      tags: Array.isArray(s.tags) ? s.tags.map(String) : [], archived: !!s.archived,
      model: s.model, mode: s.mode, workspace: s.workspace, checkoutMode: s.checkoutMode || 'local',
      projectId: s.projectId || null,
      noProject: !!s.noProject, // moved out of its project: listed under Conversations though its folder is a project's
      noFolder: !!s.noFolder, // No project: no working folder at all
      workspaceExists: s.workspace ? folderThere(s.workspace) : true,
      messageCount: activePath.filter((m) => m.role !== 'tool').length,
      ...(branches.length > 1 ? { branchCount: branches.length } : {}),
    };
  }

  function textOfMessage(m) {
    return [m.content || '', ...(m.attachments || []).map((a) => a.name || '')].join(' ');
  }

  function normalizeImported(raw) {
    // Accepts: full export bundle, array of sessions, or a single session.
    if (raw && raw.format === EXPORT_FORMAT && Array.isArray(raw.sessions)) return { sessions: raw.sessions, settings: raw.settings };
    if (Array.isArray(raw) && raw.every((x) => Array.isArray(x?.messages))) return { sessions: raw };
    if (raw && Array.isArray(raw.messages)) return { sessions: [raw] };
    if (Array.isArray(raw)) return { sessions: raw };
    throw new Error('This file isn’t a Comedy Harness export (no chats found).');
  }
  function validSession(s) {
    return s && typeof s === 'object' && Array.isArray(s.messages);
  }

  // A file Comedy Harness saved: { name, text } (lib/chatimport.js). What isn't the JSON export has only what it shows, so it
  // never changes a chat that is here.
  const importFile = (file, { applySettings = false } = {}) => { const { sessions, settings, once } = readChatFile(file); return importBundle({ format: EXPORT_FORMAT, sessions, settings }, { applySettings, once }); };
  // A chat file can come from anybody, so it can't allow tools here, nor bring automations with it for Rewind to put back. own: it is
  // from Export All, which has all of your settings anyway.
  function cleaned(s) {
    const c = { ...s, allowedTools: [], messages: s.messages.map((m) => { if (!m?.undo && !m?.was?.grants) return m; const { undo, ...x } = m; if (x.was) { x.was = { ...x.was }; delete x.was.grants; } return x; }) }; return c;
  }
  async function importBundle(raw, { applySettings, once = false, own = false }) {
    const { sessions, settings: importedSettings } = normalizeImported(raw);
    let added = 0, updated = 0, skipped = 0, invalid = 0; const chats = [];
    for (let s of sessions) {
      if (!validSession(s)) { invalid++; continue; } if (!own) s = cleaned(s);
      if (!s.id || !ID_RE.test(s.id)) s = { ...s, id: newId() };
      s.title ||= 'Imported chat';
      s.created ||= Date.now();
      s.updated ||= s.created;
      if (once && s.workspace && !folderThere(s.workspace)) s = { ...s, workspace: '', noFolder: true }; // (a folder of another PC)
      const existing = await readSession(s.id);
      chats.push({ id: s.id, title: s.title });
      if (!existing) { await writeSession(s); added++; }
      else if (once) skipped++;
      else if ((s.updated || 0) > (existing.updated || 0)) { await writeSession(s); updated++; }
      else skipped++;
    }
    if (applySettings && importedSettings && typeof importedSettings === 'object') {
      const { apiKeys, searchKeys, deepseekKey, providerUrls, defaultWorkspace, obsidianVault, memories, savedInfo, ...safe } = importedSettings; // never import keys/paths/endpoints
      for (const k of Object.keys(safe)) if (k in DEFAULT_SETTINGS) getSettings()[k] = k === 'personalization' ? normalizePersonalization(safe[k]) : safe[k];
      const nick = String(safe.userName || '').trim(); const mine = getSettings().personalization; // (an older file: the greeting's name)
      if (nick && !safe.personalization && !mine?.nickname) getSettings().personalization = normalizePersonalization({ ...mine, nickname: nick });
      await saveSettings();
      if (memoryOf && (Array.isArray(memories) || Array.isArray(savedInfo))) await memoryOf.take({ memories, savedInfo }); // (added to the ones here: importing never deletes a memory)
    }
    return { added, updated, skipped, invalid, chats };
  }

  const newId = () => `${Date.now().toString(36)}-${crypto.randomBytes(5).toString('hex')}`;
  const sweepPhotos = () => photos.sweep((id) => fsp.stat(sessionFile(id)).then(() => true, () => false));

  return {
    allSessions, cleanTags, deleteSession, exportBundle, fileIndex, findChatNotes, ID_RE, importBundle, importFile, listTrash,
    newId, dropPhotos: photos.drop, photosSize: photos.size, readChatMessages, readSession, recallFromIndex, restoreSession, searchSessions, sessionCache, sessionFile,
    setSessionArchived, setSessionPinned, sqlIndex, sqlPending, summarize, sweepPhotos, trash, trashSession, wholeChat, writeSession,
  };
}
