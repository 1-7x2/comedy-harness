// The saved chats, moved out of server.js (lib/routes/). What they are read and written with is lib/chatstore.js.
//   /api/sessions*, /api/trash, /api/drafts*     the list, one chat, tags, archive, the trash, unsent messages
//   /api/checkpoints*, /api/snapshots/*          going back to an earlier state of the files
//   /api/search, /api/export, /api/import, /api/insights, /api/approvals
//   /api/chat-read, /api/chat-notes*, /api/memories/tidy
import { readChatNotes, writeChatNotes } from '../workfolders.js';
import { folderThere } from '../remote.js';
import { publish as publishEvent } from '../runtime/event-bus.js';
import { removeSnapshotTurns, getNetTurnDiff, revertHunk } from '../snapshots.js';
import { listDrafts, putDraft, dropDraft as dropDraftFile } from '../drafts.js';
import { beforeChange, afterChange, listCheckpoints, restore as restoreCheckpoint, beforeContent } from '../checkpoints.js';

export function createChatRoutes({
  allSessions, applyTidy, approvals, chatInsights, cleanDiagrams, cleanTags, deleteSession, exportBundle,
  exportResponse, findChatNotes, foldCommandChanges, getSettings, ID_RE, importBundle, importFile, readBody, readChatMessages,
  readSession, resolveIn, restoreSession, scratchDirFor, searchSessions, send, setSessionArchived, snapshotsOn,
  summarize, tidyMemories, trash, trashSession, wholeChat = async (s) => s, writeSession,
}) {
  return async function handleChatRoutes(req, res, url) {
    const p = url.pathname;
    const m = req.method;
    const settings = getSettings();

    if (p === '/api/sessions' && m === 'GET') {
      // archived=1: only archived chats; archived=0: only active ones. Default: both, with their archived flag.
      // the page filters the sidebar itself (its export picker and folder lists use the same list).
      const arch = url.searchParams.get('archived');
      const list = (await allSessions()).filter((s) => (arch === '1' ? !!s.archived : arch === '0' ? !s.archived : true)).map(summarize).sort((a, b) => b.updated - a.updated);
      return send(res, 200, list);
    }
    // Tags and archive (Step 12.3): set one chat's tags / archived flag, or act on many at once. Registered before
    // the /api/sessions/:id match below, which would otherwise read "tag", "archive" and "bulk" as chat ids.
    if (p === '/api/sessions/tag' && m === 'POST') {
      const { id, tags } = await readBody(req);
      if (!ID_RE.test(String(id || ''))) return send(res, 400, { error: 'bad id' });
      const s = await readSession(id);
      if (!s) return send(res, 404, { error: 'not found' });
      s.tags = cleanTags(tags);
      await writeSession(s);
      return send(res, 200, { ok: true, tags: s.tags });
    }
    if (p === '/api/sessions/archive' && m === 'POST') {
      const { id, archived } = await readBody(req);
      if (!ID_RE.test(String(id || ''))) return send(res, 400, { error: 'bad id' });
      const out = await setSessionArchived(id, archived);
      if (!out) return send(res, 404, { error: 'not found' });
      return send(res, 200, { ok: true, archived: out.archived });
    }
    if (p === '/api/sessions/bulk' && m === 'POST') {
      const { ids, action, tag } = await readBody(req);
      const list = [...new Set((Array.isArray(ids) ? ids : []).map(String).filter((x) => ID_RE.test(x)))].slice(0, 500);
      if (!list.length) return send(res, 400, { error: 'ids array is required' });
      if (!['archive', 'unarchive', 'delete', 'export', 'tag', 'untag'].includes(action)) return send(res, 400, { error: 'action must be archive, unarchive, delete, export, tag or untag' });
      if (action === 'tag' && !String(tag || '').trim()) return send(res, 400, { error: 'tag is required for the tag action' });
      if (action === 'untag' && tag != null && !String(tag).trim()) return send(res, 400, { error: 'tag is empty: name the tag to remove, or leave it out to remove them all' });
      if (action === 'export') {
        const sessions = await Promise.all((await allSessions()).filter((s) => list.includes(s.id)).map(wholeChat));
        const stamp = new Date().toISOString().slice(0, 10);
        return send(res, 200, exportBundle(sessions), { 'content-disposition': `attachment; filename="comedy-harness-export-${stamp}.json"` });
      }
      const results = [];
      for (const id of list) {
        try {
          if (action === 'delete') { await deleteSession(id); results.push({ id, ok: true }); continue; }
          const s = await readSession(id);
          if (!s) { results.push({ id, ok: false, error: 'not found' }); continue; }
          if (action === 'tag') s.tags = cleanTags([...(s.tags || []), String(tag)]);
          else if (action === 'untag') s.tags = tag ? (s.tags || []).filter((x) => String(x).toLowerCase() !== String(tag).trim().replace(/^#/, '').toLowerCase()) : []; // no tag named: all of them
          else { s.archived = action === 'archive'; if (s.archived) { s.pinned = false; s.archivedAt = Date.now(); } } // (as for one chat)
          await writeSession(s);
          results.push({ id, ok: true, ...(['tag', 'untag'].includes(action) ? { tags: s.tags } : { archived: s.archived }) });
        } catch (e) { results.push({ id, ok: false, error: e.message }); }
      }
      return send(res, 200, { ok: results.every((r) => r.ok), action, results });
    }
    // ---- Recently Deleted (lib/trash.js)
    if (p === '/api/trash' && m === 'GET') return send(res, 200, { chats: await trash.list() });
    if (p === '/api/trash' && m === 'POST') { // action: put (the app's Delete), restore, or delete (for good, now); ids, or all: true
      const { ids, action, all } = await readBody(req);
      if (!['put', 'restore', 'delete'].includes(action)) return send(res, 400, { error: 'action must be put, restore or delete' });
      const list = all === true && action !== 'put' ? await trash.ids() : [...new Set((Array.isArray(ids) ? ids : []).map(String).filter((x) => ID_RE.test(x)))].slice(0, 5000);
      const results = [];
      for (const id of list) {
        try {
          if (action === 'put') { const ok = await trashSession(id); results.push({ id, ok, ...(ok ? {} : { error: 'not found' }) }); } else if (action === 'restore') { results.push({ id, ok: true, chat: summarize(await restoreSession(id)) }); } else { await trash.remove(id); results.push({ id, ok: true }); }
        } catch (e) { results.push({ id, ok: false, error: e.message }); }
      }
      return send(res, 200, { ok: results.every((r) => r.ok), results });
    }
    // ---- Drafts (lib/drafts.js): what is typed, attached, quoted and queued in each chat's message box, kept on disk
    // so it survives closing the app, a crash or a restart. A PUT without attachments keeps the ones saved before.
    if (p === '/api/drafts' && m === 'GET') return send(res, 200, { drafts: await listDrafts() });
    const dm = p.match(/^\/api\/drafts\/([^/]+)$/);
    if (dm) {
      const id = decodeURIComponent(dm[1]);
      if (!ID_RE.test(id)) return send(res, 400, { error: 'bad id' });
      if (m === 'PUT') { try { return send(res, 200, await putDraft(id, await readBody(req))); } catch (e) { return send(res, 400, { error: e.message }); } }
      if (m === 'DELETE') { await dropDraftFile(id); return send(res, 200, { ok: true }); }
    }
    const sm = p.match(/^\/api\/sessions\/([^/]+)$/);
    if (sm) {
      const id = decodeURIComponent(sm[1]);
      if (!ID_RE.test(id)) return send(res, 400, { error: 'bad id' });
      if (m === 'GET') { const s = await readSession(id); return s ? send(res, 200, s) : send(res, 404, { error: 'not found' }); }
      if (m === 'PUT') { const s = await readBody(req); s.id = id; const base = url.searchParams.get('base'); const added = await writeSession(s, base ? { base: Number(base) } : {}); return send(res, 200, { ok: true, ...(added ? { added } : {}), workspace: s.workspace || '', workspaceExists: s.workspace ? folderThere(s.workspace) : true }); }
      if (m === 'DELETE') { await deleteSession(id); return send(res, 200, { ok: true }); }
    }

    // ---- File checkpoints (lib/checkpoints.js): what the AI's file tools changed in a chat, turn by turn, and putting
    // it back. Rewind: every file changed since a message, as it was before it. Revert: one file, as it was before the
    // chat first changed it. dryRun says what would happen; a file changed since (by you or a command) is a conflict
    // until force.
    // commandsCovered: what commands changed is in the list too (workspace snapshots on, Git there).
    if (p === '/api/checkpoints' && m === 'GET') {
      const id = url.searchParams.get('sessionId') || '';
      if (!ID_RE.test(id)) return send(res, 400, { error: 'bad id' });
      await foldCommandChanges(id);
      return send(res, 200, { checkpoints: await listCheckpoints(id, { mid: true }), commandsCovered: snapshotsOn() });
    }
    if (p === '/api/checkpoints/restore' && m === 'POST') {
      const { sessionId, turn, file, dryRun, force } = await readBody(req);
      if (!ID_RE.test(String(sessionId || ''))) return send(res, 400, { error: 'bad id' });
      await foldCommandChanges(sessionId);
      const order = (await listCheckpoints(sessionId, { mid: true })).map((c) => c.turn);
      try {
        const r = await restoreCheckpoint(sessionId, { turn: turn ? String(turn) : undefined, file: file ? String(file) : undefined, dryRun: !!dryRun, force: !!force });
        // The undone turns' snapshots go with their checkpoints, so what their commands did is not added back.
        if (r.done && !file) { const from = turn ? order.indexOf(String(turn)) : 0; if (from >= 0) await removeSnapshotTurns(sessionId, order.slice(from)); }
        if (r.done && r.restored?.length) publishEvent('files.changed', { sessionId, tool: 'rewind', files: r.restored.slice(0, 50).map((f) => ({ path: f, status: 'restored' })) });
        return send(res, 200, r);
      } catch (e) { return send(res, 400, { error: e.message }); }
    }

    if (p === '/api/snapshots/net' && m === 'GET') {
      const sessionId = url.searchParams.get('sessionId') || '';
      if (!ID_RE.test(sessionId)) return send(res, 400, { error: 'bad id' });
      try { return send(res, 200, { ...(await getNetTurnDiff({ sessionId, turn: url.searchParams.get('turn') || '', live: url.searchParams.get('live') === '1' })), enabled: snapshotsOn() }); } catch (e) { return send(res, 400, { error: e.message }); }
    }
    if (p === '/api/snapshots/revert-hunk' && m === 'POST') {
      const { ws, file, hunkIndex, hunkHeader, sessionId, turn } = await readBody(req);
      try {
        const root = resolveIn(ws, '.'); const abs = resolveIn(ws, file);
        const sid = ID_RE.test(String(sessionId || '')) ? String(sessionId) : '';
        const r = await revertHunk({ ws: root, file: abs, hunkIndex: Number.isInteger(hunkIndex) ? hunkIndex : null, hunkHeader: String(hunkHeader || ''), sessionId: sid, turn: ID_RE.test(String(turn || '')) ? String(turn) : '',
          beforeChangeFn: beforeChange, afterChangeFn: afterChange, fallbackBefore: sid ? (f) => beforeContent(sid, f) : null });
        publishEvent('files.changed', { sessionId: sid, tool: 'revert_hunk', workspace: root, files: [{ path: r.file, status: 'modified' }] });
        return send(res, 200, r);
      } catch (e) { return send(res, 400, { error: e.message }); }
    }

    if (p === '/api/search' && m === 'GET') {
      // public/chatsearch.js. count=1: how many there are in all, and the words to light up; without it only the list, as ever.
      const r = await searchSessions(url.searchParams.get('q') || '', { limit: url.searchParams.get('limit') });
      return send(res, 200, url.searchParams.get('count') === '1' ? r : r.results);
    }

    if (p === '/api/export' && (m === 'GET' || m === 'POST')) {
      // format: json (the importable bundle), html (one self-contained offline page) or markdown. sanitize=1 redacts
      // secrets and personal paths in any of them (lib/sanitize.js) before the transcript leaves this PC. The page
      // POSTs the diagrams it has drawn (a GET cannot carry them); the CLI and plain links use the GET.
      let params;
      if (m === 'GET') {
        params = {
          ids: (url.searchParams.get('ids') || '').split(',').filter(Boolean),
          format: String(url.searchParams.get('format') || 'json').toLowerCase(),
          sanitize: url.searchParams.get('sanitize') === '1',
          settings: url.searchParams.get('settings') === '1',
          diagrams: null,
        };
      } else {
        let body;
        try { body = await readBody(req, 24 * 1024 * 1024); } catch { return send(res, 413, { error: 'This is too big to send at once (more than 24 MB).' }); }
        params = {
          ids: body.ids,
          format: String(body.format || 'json').toLowerCase(),
          sanitize: body.sanitize === true || body.sanitize === '1',
          settings: !!body.settings,
          diagrams: cleanDiagrams(body.diagrams),
        };
      }
      const r = await exportResponse(params);
      return send(res, 200, r.body, r.headers);
    }
    if (p === '/api/import' && m === 'POST') {
      const body = await readBody(req); // { name, text }: a file as it is; { bundle }: what is in a JSON export
      try { return send(res, 200, await (typeof body.text === 'string' ? importFile(body, { applySettings: !!body.applySettings }) : importBundle(body.bundle, { applySettings: !!body.applySettings }))); }
      catch (e) { return send(res, 400, { error: e.message }); }
    }

    // Tidying memories: what a model proposes (apply: false), or the confirmed changes applied.
    if (p === '/api/memories/tidy' && m === 'POST') {
      const body = await readBody(req);
      try {
        if (body.apply && (body.merges || body.drops)) { await applyTidy({ merges: body.merges || [], drops: body.drops || [] }); return send(res, 200, { ok: true, memories: settings.memories }); }
        return send(res, 200, { ok: true, ...(await tidyMemories({ model: body.model || '' })) });
      } catch (e) { return send(res, 200, { ok: false, error: e.message }); }
    }
    // /insights: what happened across the chats of the last N days.
    if (p === '/api/insights' && m === 'GET') return send(res, 200, await chatInsights(Math.min(365, Math.max(1, Number(url.searchParams.get('days')) || 30))));
    // A one-time approval for one call the user said yes to (lib/approvals.js), and the log of them.
    if (p === '/api/approvals' && m === 'POST') {
      const { sessionId = '', tool, args = {}, decision = 'once', by = 'user' } = await readBody(req);
      if (!tool || typeof tool !== 'string') return send(res, 400, { error: 'tool is required' });
      const d = ['once', 'always', 'auto', 'hook'].includes(decision) ? decision : 'once';
      return send(res, 200, { id: approvals.issue({ sessionId, tool, args, decision: d, by: ['user', 'grant', 'hook', 'auto', 'cli'].includes(by) ? by : 'user' }) });
    }
    if (p === '/api/approvals' && m === 'GET') return send(res, 200, { approvals: approvals.recent({ sessionId: url.searchParams.get('sessionId') || '', limit: Math.min(500, Number(url.searchParams.get('limit')) || 50) }) });

    // An earlier chat's messages around a search_chats hit (read_chat): the page's tool calls this.
    if (p === '/api/chat-read' && m === 'GET') {
      const id = String(url.searchParams.get('id') || '');
      if (!ID_RE.test(id)) return send(res, 400, { error: 'bad id' });
      const num = (k) => { const v = url.searchParams.get(k); return v == null || v === '' ? undefined : Number(v); };
      const r = await readChatMessages(id, { at: num('at'), before: num('before'), after: num('after'), offset: num('offset'), limit: num('limit') });
      if (!r.ok) return send(res, 404, { error: r.output });
      return send(res, 200, { ok: true, output: r.output });
    }

    // Chat notes: context.md in the chat's scratchpad (lib/workfolders.js), what the chat is about, kept across
    // compaction. The page reads and writes them; the AI reads the other chats' notes when the user refers to earlier work.
    if (p === '/api/chat-notes' && m === 'GET') {
      const id = String(url.searchParams.get('id') || '');
      if (!ID_RE.test(id)) return send(res, 400, { error: 'bad id' });
      const [s, notes] = await Promise.all([readSession(id), readChatNotes(scratchDirFor(id))]);
      if (!s && !notes.mtime) return send(res, 404, { error: 'That chat isn’t there anymore.' });
      return send(res, 200, { id, title: s?.title || '', workspace: s?.workspace || '', updated: s?.updated || 0, ...notes });
    }
    if (p === '/api/chat-notes' && m === 'POST') {
      const { id, text, onlyIfMissing } = await readBody(req);
      if (!ID_RE.test(String(id || ''))) return send(res, 400, { error: 'bad id' });
      const body = String(text ?? '');
      if (!body.trim()) return send(res, 400, { error: 'empty text' });
      return send(res, 200, await writeChatNotes(scratchDirFor(String(id)), body.slice(0, 20000), { onlyIfMissing: !!onlyIfMissing }));
    }
    if (p === '/api/chat-notes/find' && m === 'POST') { // the other chats' notes that match: "the thing we made last time"
      const { query, workspace, exclude, max } = await readBody(req);
      return send(res, 200, { results: await findChatNotes({ query: String(query || '').slice(0, 500), workspace: String(workspace || ''), exclude: String(exclude || ''), max }) });
    }
    return false;
  };
}
