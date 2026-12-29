// File-change undo (checkpoints, revert file, rewind chat, /rewind dialog, deliverables and conversation rewind),
// moved out of public/app.js.
import { deliverablesOf } from '/filesmore.js';
import { moreList, nameList } from '/morelist.js';
import { turnReportFacts } from '/ui/turnlog.js';
import { t as T, tr, inBrackets } from '/i18n.js';
import { ownText } from '/chattitle.js';
import { windowTurn } from './windowturn.js';
import { steerNote } from './steering.js';
import { MAX_QUOTES } from './messagebox.js';
import { onPhone } from './phone.js';

export const normFile = (p) => String(p || '').replace(/\\/g, '/').toLowerCase();

export function createRewind({
  api, esc, ic, getState, baseName, isRunning, toast, confirmDialog, openModal, closeModal,
  touch, renderAuxPane, renderMessages, renderAttachments, renderQuotes, renderTokenMeter,
  setComposerText, keepBranch, agoText, uid, stopRun, harnessNudge, composerText, all,
}) {
  const isSent = (m) => m?.role === 'event' && m.kind === 'steer'; // sent while the AI worked (public/steering.js)
  // ------------------------------------------------------------------ undoing the AI's file changes
  // Before an AI file tool changes a file, the server keeps a copy (lib/checkpoints.js), by chat and by the message
  // the turn answered. From here a chat's changes can be undone: one file (Files tab → Revert), everything (Files tab →
  // Undo all file changes), everything since a message (/rewind, or editing or retrying an earlier message). What
  // commands changed is covered too when workspace snapshots are on (the server says so: commandsCovered). The state
  // before an undo is kept too, so /rewind can undo the undo.
  const restoreFiles = (body) => api('/api/checkpoints/restore', { method: 'POST', body: JSON.stringify(body) });
  const checkpointsOf = async (s) => { try { const r = await api(`/api/checkpoints?sessionId=${encodeURIComponent(s.id)}`); getState().cmdCovered = !!r.commandsCovered || onPhone(); /* (no commands there) */ return r.checkpoints || []; } catch { return []; } };
  const nothingToUndo = () => (getState().cmdCovered ? T('No file changes to undo here') : T('No file changes to undo here (changes made by commands aren’t covered)'));
  // The Files tab follows an undo: the files put back leave its list, and are kept with the undo's id (the server's
  // "before the undo" checkpoint), so undoing that undo lists them again as they were.
  function forgetChanges(s, paths, undoId) {
    const gone = new Set(paths.map(normFile));
    const removed = (s.fileChanges || []).filter((c) => gone.has(normFile(c.path)));
    s.fileChanges = (s.fileChanges || []).filter((c) => !gone.has(normFile(c.path)));
    if (undoId && removed.length) { s.undoneChanges ||= {}; s.undoneChanges[undoId] = removed; }
    touch(s); renderAuxPane();
  }
  function bringBackChanges(s, undoId, paths) {
    const back = s.undoneChanges && Object.hasOwn(s.undoneChanges, undoId) ? s.undoneChanges[undoId] : [];
    const want = new Set(paths.map(normFile));
    const keep = back.filter((c) => want.has(normFile(c.path)));
    s.fileChanges = [...(s.fileChanges || []).filter((c) => !want.has(normFile(c.path))), ...keep];
    if (s.undoneChanges) delete s.undoneChanges[undoId];
    touch(s); renderAuxPane();
  }
  async function revertFile(s, f) {
    const state = getState();
    if (!f?.path || isRunning(s.id)) return;
    const name = f.relPath || baseName(f.path);
    let plan;
    try { plan = await restoreFiles({ sessionId: s.id, file: f.path, dryRun: true }); } catch (e) { toast(e.message, true); return; }
    const x = plan.items?.[0];
    if (!x) { await checkpointsOf(s); toast(state.cmdCovered ? T('No copy of {0} was kept, so it can’t be put back.', name) : T('No copy of {0} was kept, so it can’t be put back (changes made by commands aren’t covered).', name), true); return; }
    const body = [x.action === 'delete' ? T('{0} was made in this chat: reverting deletes it.', name) : T('{0} goes back to how it was before this chat changed it.', name),
      x.changedSince ? T('It was changed again afterwards (by you or a command), and that is overwritten too.') : ''].filter(Boolean).join(' ');
    if (!(await confirmDialog(T('Revert {0}?', name), body, 'Revert'))) return;
    let r;
    try { r = await restoreFiles({ sessionId: s.id, file: f.path, force: true }); } catch (e) { toast(e.message, true); return; }
    if (r.failed?.length) { toast(T('Couldn’t put back: {0}', r.failed.map((y) => `${baseName(y.path)}${inBrackets(tr(y.why))}`).join(', ')), true); return; }
    forgetChanges(s, r.restored || [], r.undoId);
    toast(T('Reverted {0}', name));
  }
  // For Rewind (public/rewindall.js), which asks once for all it does: what of a chat's files would go back, and doing it. messages: the
  // chat's, and fromId the one to go back to; without them the whole chat.
  async function filesSince(id, messages = [], fromId = '') {
    const order = new Map(messages.map((m, i) => [m.id, i])); const at = (c) => order.get(c.turn) ?? -1; const turns = (await checkpointsOf({ id })).filter((c) => c.kind !== 'rewind');
    const start = fromId ? turns.filter((c) => at(c) >= (order.get(fromId) ?? Infinity)).sort((a, b) => at(a) - at(b))[0] : turns.find((c) => c.kind !== 'mid'); if (!start) return null;
    let res;
    try { res = await restoreFiles({ sessionId: id, turn: start.turn, dryRun: true }); } catch { return null; }
    const items = (res.items || []).filter((x) => x.action !== 'skip-big'); return items.length ? { turn: start.turn, made: items.filter((x) => x.action === 'delete').map((x) => baseName(x.path)), names: items.filter((x) => x.action !== 'delete').map((x) => baseName(x.path)), changed: items.filter((x) => x.changedSince).map((x) => baseName(x.path)) } : null;
  }
  async function putBack(id, files, s = null) {
    let r; try { r = await restoreFiles({ sessionId: id, turn: files.turn, force: true }); } catch (e) { toast(e.message, true); return; }
    if (r.failed?.length) toast(T('Couldn’t put back: {0}', r.failed.map((y) => `${baseName(y.path)}${inBrackets(tr(y.why))}`).join(', ')), true); if (s) forgetChanges(s, r.restored || [], r.undoId);
  }
  // Everything the AI's file tools changed since a message (fromId), or in the whole chat. ask: false when the user
  // already said yes.
  async function rewindChat(s, fromId = null, { offer = false, turn = null } = {}) {
    const state = getState();
    if (isRunning(s.id)) { toast('Wait for the current run to finish.'); return false; }
    const list = await checkpointsOf(s);
    const order = new Map(s.messages.map((m, i) => [m.id, i]));
    let start = turn ? list.find((c) => c.turn === turn) : null;
    if (!start) {
      const turns = list.filter((c) => c.kind !== 'rewind'); const at = (c) => order.get(c.turn) ?? -1;
      start = fromId ? turns.filter((c) => at(c) >= (order.get(fromId) ?? Infinity)).sort((a, b) => at(a) - at(b))[0] : turns.find((c) => c.kind !== 'mid');
    }
    if (!start) { if (!offer) toast(nothingToUndo()); return false; }
    let plan;
    try { plan = await restoreFiles({ sessionId: s.id, turn: start.turn, dryRun: true }); } catch (e) { toast(e.message, true); return false; }
    const items = (plan.items || []).filter((x) => x.action !== 'skip-big');
    if (!items.length) { if (!offer) toast(nothingToUndo()); return false; }
    const names = items.map((x) => baseName(x.path));
    const shown = nameList(names);
    const changed = items.filter((x) => x.changedSince).map((x) => baseName(x.path));
    const lead = start.kind === 'rewind' ? T('Put the files back as they were before that undo? Files: {0}.', shown)
      : offer ? T('The AI changed files after this message. Put them back as they were before it, so the new answer starts from there? Files: {0}.', shown)
        : fromId || start.turn !== list.find((c) => c.kind !== 'rewind')?.turn ? T('Undo the AI’s file changes since this message? Files put back as they were before it: {0}.', shown)
          : T('Undo every file change the AI made in this chat? Files put back as they were: {0}.', shown);
    const body = [lead, changed.length ? T('Changed afterwards by you or a command (overwritten too): {0}.', changed.join(', ')) : '', state.cmdCovered ? '' : T('Changes made by commands aren’t undone.')].filter(Boolean).join(' ');
    if (!(await confirmDialog(offer ? 'Undo the file changes too?' : 'Undo file changes?', body, offer ? 'Undo Them' : 'Undo Changes', offer ? 'Keep Them' : 'Cancel'))) return false;
    let r;
    try { r = await restoreFiles({ sessionId: s.id, turn: start.turn, force: true }); } catch (e) { toast(e.message, true); return false; }
    if (r.failed?.length) toast(T('Couldn’t put back: {0}', r.failed.map((y) => `${baseName(y.path)}${inBrackets(tr(y.why))}`).join(', ')), true);
    // Undoing an undo brings its files back to the list; any other undo takes them off it.
    if (start.kind === 'rewind') bringBackChanges(s, start.turn, r.restored || []);
    else forgetChanges(s, r.restored || [], r.undoId);
    if (r.restored?.length) toast(T('Files put back: {0}', r.restored.length));
    return true;
  }
  // /rewind (Alt+Shift+Z): pick one of your messages, newest first (with the files the AI changed answering it), and
  // how far back to go: code and conversation (files put back, the chat returns to that message and it waits in the
  // box again), code only (files put back, messages stay) or conversation only (files stay). The messages set aside
  // are kept as a branch (‹ › on the next message), like Edit. Earlier undos can be undone at the bottom.
  async function openRewind(s) {
    const still = windowTurn();
    const state = getState();
    if (!s) return;
    if (isRunning(s.id)) { toast(T('Wait for the current run to finish.')); return; }
    const cps = await checkpointsOf(s);
    const order = new Map(s.messages.map((m, i) => [m.id, i]));
    const turnCps = cps.filter((c) => c.kind !== 'rewind');
    const undos = cps.filter((c) => c.kind === 'rewind').slice().reverse();
    const rows = s.messages.map((m, i) => ({ m, i })).filter((x) => x.m.role === 'user' || isSent(x.m)).reverse().map(({ m, i }) => {
      const own = turnCps.filter((c) => c.turn === m.id).flatMap((c) => c.files || []);
      const names = [...new Set(own.map((f) => baseName(f.path)))];
      const hasCode = turnCps.some((c) => (order.get(c.turn) ?? -1) >= i);
      return { m, i, names, hasCode };
    });
    if (!rows.length && !undos.length) { toast(T('Nothing to rewind in this chat yet.')); return; }
    const words = (m) => ownText(m).replace(/\s+/g, ' ').trim().slice(0, 90) || T('(attachments only)');
    const MODES = [
      { k: 'both', icon: 'undo', label: T('Code and Chat'), desc: T('Everything goes back to how it was before this message: the chat, the files, and what the AI started, scheduled or remembered. Your message waits in the box.') },
      { k: 'code', icon: 'file', label: T('Code Only'), desc: T('Files go back to how they were before this message. The messages stay.') },
      { k: 'chat', icon: 'note', label: T('Chat Only'), desc: T('The chat returns to this message. Files stay as they are now.') },
    ];
    if (!still()) return;
    openModal(`<h2>${esc(T('Rewind'))}</h2><p class="sub">${esc(state.cmdCovered ? T('Go back to one of your messages. What comes after it is kept as a branch you can switch back to. What commands changed goes back too.') : T('Go back to one of your messages. What comes after it is kept as a branch you can switch back to. Changes made by commands aren’t covered.'))}</p>
      ${rows.length ? `<div class="rewind-list rw-list">${moreList(rows.map((r, n) => `<button type="button" class="rw-row${n === 0 ? ' on' : ''}" data-rw-row="${n}"><span class="rw-top"><span class="rw-words notranslate">“${esc(words(r.m))}”</span><span class="rw-age">${esc(agoText(r.m.ts || s.updated))}</span></span><span class="rw-files">${r.names.length ? `${ic('file', 'inl')}<span class="mono notranslate">${esc(r.names.slice(0, 6).join(', '))}${r.names.length > 6 ? ` +${r.names.length - 6}` : ''}</span>` : `<span>${esc(T('No file changes in this turn'))}</span>`}</span></button>`), 60)}</div>
      <div class="seg rw-modes" role="radiogroup">${MODES.map((x) => `<button type="button" class="rw-mode" data-rw-mode="${x.k}">${ic(x.icon)}<span>${esc(x.label)}</span></button>`).join('')}</div>
      <p class="rw-desc"></p>` : ''}
      ${undos.length ? `<div class="rw-undos"><div class="rw-undos-head">${esc(T('Earlier Undos'))}</div>${undos.map((c, n) => `<div class="rw-undo"><span class="rw-files">${ic('redo', 'inl')}<span class="mono notranslate">${esc((c.files || []).map((f) => baseName(f.path)).slice(0, 6).join(', '))}</span></span><span class="rw-age">${esc(agoText(c.at))}</span><button type="button" class="aux-mini" data-rw-undo="${n}">${esc(T('Undo This Undo'))}</button></div>`).join('')}</div>` : ''}
      <div class="modal-actions"><button class="btn" data-x="close">${esc(T('Cancel'))}</button>${rows.length ? `<button class="btn primary" data-x="go">${esc(T('Rewind'))}</button>` : ''}</div>`, (el) => {
      let pick = 0, mode = '';
      const paint = () => {
        const r = rows[pick];
        el.querySelectorAll('[data-rw-row]').forEach((b) => b.classList.toggle('on', +b.dataset.rwRow === pick));
        if (!r) return;
        if (!mode || (!r.hasCode && mode === 'code')) mode = 'both';
        el.querySelectorAll('[data-rw-mode]').forEach((b) => {
          const code = b.dataset.rwMode === 'code';
          b.disabled = code && !r.hasCode;
          b.classList.toggle('on', b.dataset.rwMode === mode);
          b.title = code && !r.hasCode ? T('The AI changed no files from this message on.') : '';
        });
        el.querySelector('.rw-desc').textContent = MODES.find((x) => x.k === mode)?.desc || '';
      };
      el.querySelector('[data-x=close]').onclick = closeModal;
      el.querySelectorAll('[data-rw-row]').forEach((b) => b.onclick = () => { pick = +b.dataset.rwRow; paint(); });
      el.querySelectorAll('[data-rw-mode]').forEach((b) => b.onclick = () => { if (b.disabled) return; mode = b.dataset.rwMode; paint(); });
      el.querySelectorAll('[data-rw-undo]').forEach((b) => b.onclick = async () => { const c = undos[+b.dataset.rwUndo]; if (!c) return; closeModal(); await rewindChat(s, null, { turn: c.turn }); });
      el.querySelector('[data-x=go]')?.addEventListener('click', async () => {
        const r = rows[pick]; if (!r) return;
        closeModal();
        if (isRunning(s.id)) { toast(T('Wait for the current run to finish.')); return; }
        if (mode === 'code') { await rewindChat(s, r.m.id); return; }
        if (mode === 'both') { await rewindTo(s, r.m); return; }
        if (!(await confirmDialog(T('Rewind the chat?'), T('The chat returns to “{0}”. What comes after it is kept as a branch you can switch back to. Files aren’t changed.', words(r.m)), T('Rewind')))) return;
        rewindConversation(s, r.m);
      });
      paint();
    });
  }
  // Deliverables: when a turn ends, what it changed in the project folder (start to end, commands included) goes on its
  // last answer as a card; the files present_files handed over are marked.
  async function noteDeliverables(s, turn) {
    const state = getState();
    const i = s.messages.findIndex((x) => x.id === turn);
    if (i < 0) return;
    const after = s.messages.slice(i + 1);
    // (under the answer with the next-step box or with words: the reviewer's card can come after it)
    const answers = after.filter((x) => x.role === 'assistant' && !x.nudge).reverse();
    const last = answers.find((x) => x.nextStep) || answers.find((x) => String(x.content || '').trim()) || answers[0];
    if (!last) return;
    const net = await api(`/api/snapshots/net?sessionId=${encodeURIComponent(s.id)}&turn=${encodeURIComponent(turn)}`).catch(() => null);
    // Workspace snapshots off (or no Git on this PC): the card comes from what the file tools changed in this turn, so
    // it still lists them with their +/− counts and Undo (the file tools' own copies).
    const fromTools = !net?.enabled || !net?.files ? toolDeliverables(s, i) : null;
    const d = fromTools || deliverablesOf(net, after.filter((x) => x.role === 'tool').flatMap((x) => x.presentedFiles || []));
    if (!d) return;
    d.turn ||= turn;
    last.deliverables = d;
    touch(s);
    if (state.current?.id === s.id) renderMessages();
  }
  // The files card from the file tools' own log of one turn (the turn's user message at index i).
  function toolDeliverables(s, i) {
    if (s.messages.map((x) => x.role).lastIndexOf('user') !== i) return null; // only the turn that just ended
    const f = turnReportFacts(s);
    const ws = String(s.workspace || '').replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
    const rel = (p) => { const n = String(p).replace(/\\/g, '/'); return ws && n.toLowerCase().startsWith(`${ws}/`) ? n.slice(ws.length + 1) : n; };
    const files = [...[...f.added].map(([p, st]) => ({ p, st, status: 'added' })), ...[...f.changed].map(([p, st]) => ({ p, st, status: 'modified' })), ...[...f.removed].map((p) => ({ p, st: null, status: 'deleted' }))]
      .map((x) => ({ path: x.p, relPath: rel(x.p), status: x.status, additions: x.st?.add || 0, deletions: x.st?.del || 0, binary: false }));
    if (!files.length) return null;
    return { turn: s.messages[i].id, files: files.slice(0, 30), count: files.length, additions: files.reduce((a, x) => a + x.additions, 0), deletions: files.reduce((a, x) => a + x.deletions, 0), fromTools: true };
  }
  // Everything from message i on out of the chat, kept as a branch. (Edit does the same.)
  function cutFrom(s, i) {
    const mid = isSent(s.messages[i]); keepBranch(s, i); s.messages.splice(i); if (!mid) return;
    // One sent just before it was read in the same step, and the note the AI read them from is gone now: it gets that one again.
    const left = []; for (let k = s.messages.length - 1; k >= 0 && isSent(s.messages[k]); k--) left.unshift({ kind: s.messages[k].steer, text: s.messages[k].content });
    if (left.length) harnessNudge(s, steerNote(left), { unseen: true });
    for (let k = s.messages.length - 1; k >= 0 && s.messages[k].role !== 'user'; k--) delete s.messages[k].deliverables; // (the card of what the whole turn changed)
  }
  // The conversation part of a rewind: the chat goes back to just before this message (the rest kept as a branch) and
  // the message waits in the box again, with its attachments and what it quoted. What was typed there already stays behind it.
  function rewindConversation(s, m) {
    const state = getState();
    const i = s.messages.indexOf(m);
    if (i < 0) return;
    cutFrom(s, i);
    touch(s, true);
    if (state.current?.id === s.id) {
      const editing = !!state.editing; const typed = String((editing ? state.drafts?.get(s.id)?.text : composerText()) || '').trim(); // (in the middle of an edit: the draft that waits)
      state.editing = null;
      state.attachments = [...(m.attachments || []).map((a) => ({ ...a, id: uid() })), ...(typed && !editing ? state.attachments || [] : [])];
      state.quotes = [...(m.quotes || []).map((q) => ({ ...q })), ...(typed && !editing ? state.quotes || [] : [])].slice(0, MAX_QUOTES);
      renderAttachments(); renderQuotes();
      setComposerText([ownText(m), typed].filter(Boolean).join('\n\n'));
      renderMessages(); renderAuxPane(); renderTokenMeter();
    }
    toast(T('Rewound to your message'));
  }

  // Rewind under a message of yours, also one sent while the AI worked: that one and everything after it go out of the chat. While the
  // AI still works, it is stopped first. And everything it set in motion after the message goes back with it. Asked first, with all of it.
  async function rewindTo(s, m) {
    if (!s.messages.includes(m) || !(await all().sure(await all().look(s, m)))) return;
    if (isRunning(s.id)) {
      stopRun(s.id); for (const end = Date.now() + 15000; isRunning(s.id) && Date.now() < end;) await new Promise((r) => { setTimeout(r, 50); });
      if (isRunning(s.id)) { toast(T('Wait for the current run to finish.')); return; }
    }
    await getState().turnEnds?.get(s.id); // (what its commands changed is being added up)
    if (!s.messages.includes(m)) return;
    await all().undo(await all().look(s, m)); // (looked at again: it went on while you read the question)
    rewindConversation(s, m);
  }

  return { revertFile, rewindChat, openRewind, noteDeliverables, rewindConversation, rewindTo, cutFrom, filesSince, putBack };
}
