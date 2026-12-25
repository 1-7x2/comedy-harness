// The Memory window, the memory tools and what a turn's prompt needs of the three kinds of memory (lib/memorycenter.js).
// /api/memories/… (lib/obsroutes.js, lib/routes/chats.js) is the older half: tidying up and the files of From Chats.
export function createMemoryRoutes({ center, learner, project, send, readBody }) {
  const q = (url, k) => String(url.searchParams.get(k) || '');
  return async function handleMemoryRoutes(req, res, url) {
    const p = url.pathname; const m = req.method; if (p !== '/api/memory' && !p.startsWith('/api/memory/')) return false;
    const ref = { workspace: q(url, 'workspace'), key: q(url, 'key') };
    if (m === 'GET') {
      if (p === '/api/memory') return send(res, 200, await center.overview(ref));
      if (p === '/api/memory/turn') return send(res, 200, await center.forTurn(ref.workspace));
      if (p === '/api/memory/note') { const note = await project.read(ref.key ? { key: ref.key } : { workspace: ref.workspace }, q(url, 'name')); return note ? send(res, 200, { note }) : send(res, 404, { error: 'That memory isn’t there anymore.' }); }
      if (p === '/api/memory/history') return send(res, 200, { list: await center.historyList({ kind: q(url, 'kind') }) });
      if (p === '/api/memory/export') return send(res, 200, q(url, 'kind') === 'project' ? await center.exportNotes(ref) || { notes: [] } : center.exportFile());
      return false;
    }
    if (m !== 'POST') return false;
    const b = await readBody(req); const at = { workspace: String(b.workspace || ''), key: String(b.key || '') };
    if (p === '/api/memory/tool') return send(res, 200, await center.tool(String(b.name || ''), b.args, { workspace: at.workspace, userText: String(b.userText || ''), chat: String(b.chat || ''), check: !!b.check, readOnly: !!b.readOnly, msg: String(b.msg || '') }));
    if (p === '/api/memory/asked') return send(res, 200, { kept: await center.keepAsked(String(b.userText || ''), { workspace: at.workspace, chat: String(b.chat || ''), msg: String(b.msg || '') }) });
    if (p === '/api/memory/update') return send(res, 200, await center.applyUpdate(b.ops, { chat: String(b.chat || ''), by: b.by === 'you' ? 'you' : 'auto', msg: String(b.msg || '') })); // (after a message, or typed into the box under the summary)
    if (p === '/api/memory/takeback') return send(res, 200, await center.takeBack({ chat: String(b.chat || ''), msg: String(b.msg || '') })); // ("jk": what the message before it brought in)
    if (p === '/api/memory/build') return send(res, 200, await learner.build({ model: String(b.model || '') }));
    if (p === '/api/memory/saved') return send(res, 200, await center.changeSaved({ ...b, by: 'you' }));
    if (p === '/api/memory/chats') return send(res, 200, await center.changeLearned({ ...b, by: b.source === 'auto' ? 'auto' : 'you' }));
    if (p === '/api/memory/note') {
      const where = at.key ? { key: at.key } : { workspace: at.workspace };
      if (b.action === 'restore') return send(res, 200, await project.save(at.key ? { key: at.key, root: String(b.root || '') } : where, b.note || {}, { by: 'back', keepDates: true })); // (the window's Undo)
      return send(res, 200, b.action === 'delete' ? await project.remove(where, b.name, { by: 'you' }) : await project.save(where, { name: b.name, was: b.was, description: b.description, kind: b.kind, text: b.text }, { by: 'you' }));
    }
    if (p === '/api/memory/forget' && ['saved', 'chats', 'project'].includes(b.kind)) return send(res, 200, await center.forget(b.kind, at));
    if (p === '/api/memory/history') { if (b.action === 'clear') return send(res, 200, await center.forget('history')); return send(res, 200, await center.putBack(String(b.id || ''))); }
    if (p === '/api/memory/learn') return send(res, 200, await learner.run({ model: String(b.model || '') }));
    if (p === '/api/memory/import') return send(res, 200, await center.importFiles(b.files, { into: String(b.into || 'chats'), ...at }));
    return false;
  };
}
