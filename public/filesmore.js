// The Files tab's newer parts (public/app.js, the 'files' tab) and the Deliverables card under an answer.
// - Deliverables: what one turn changed in the project folder from its start to its end (workspace snapshots,
//   lib/snapshots.js), commands included, the files the AI handed over (present_files) marked. Kept on the turn's
//   last answer.
// - Changes since your last message: the same, live (the turn's start -> now), each part with its own Revert.
// - Scratchpad: the chat's drafts (lib/workfolders.js): keep one (copied to the project folder, or the Comedy Harness
//   folder), open the folder, clear it.
// - Helper branches: View diff, and Merge into the current branch (lib/worktrees.js); conflicts go to the AI or stay
//   open for you.
// ctx: { api, esc, T, ic, toast, confirmDialog, openModal, closeModal, fmtBytes, revealFolder(dir), rerender(),
//        askAi(text), branch }

import { many } from './i18n.js';
import { moreList, nameList } from './morelist.js';
import { windowTurn } from './windowturn.js';
const enc = encodeURIComponent;
const post = (ctx, url, body) => ctx.api(url, { method: 'POST', body: JSON.stringify(body) });
const STATUS = { added: 'Added', deleted: 'Deleted', modified: 'Changed', renamed: 'Renamed' };
const norm = (p) => String(p || '').replace(/\\/g, '/').toLowerCase();
const badge = (f) => `<span class="diff-badge"><span class="diff-add">+${Number(f.additions) || 0}</span><span class="diff-del">-${Number(f.deletions) || 0}</span></span>`;
const statusHtml = (ctx, st) => { const ok = Object.hasOwn(STATUS, st); return `<span class="dlv-st st-${ctx.esc(ok ? st : 'modified')}">${ctx.esc(ctx.T(ok ? STATUS[st] : 'Changed'))}</span>`; };

// ---- Deliverables
// The card's data: the server's net turn diff (GET /api/snapshots/net) and the paths present_files handed over in
// that turn. null when the turn changed nothing in the folder.
export function deliverablesOf(net, presented = []) {
  const files = (net?.files || []).map((f) => ({ path: f.path, relPath: f.relPath || f.path, status: f.status, additions: Number(f.additions) || 0, deletions: Number(f.deletions) || 0, binary: !!f.binary }));
  if (!files.length) return null;
  const given = new Set(presented.map((p) => norm(typeof p === 'string' ? p : p?.path)).filter(Boolean));
  for (const f of files) if (given.has(norm(f.path))) f.presented = true;
  files.sort((a, b) => Number(!!b.presented) - Number(!!a.presented));
  const shown = files.slice(0, 30);
  const sum = net.summary || {};
  return { turn: net.turn || '', files: shown, count: files.length, additions: Number(sum.additions) || 0, deletions: Number(sum.deletions) || 0 };
}
const DLV_ROWS = 6;
// ctx.undo: this is the chat's latest turn and nothing runs, so Undo (everything this turn changed) is offered.
// A row opens that file's changes; View changes opens them all (openTurnDiff in app.js, turnDiffHtml below).
export function deliverablesHtml(d, ctx) {
  if (!d?.files?.length) return '';
  const { esc, T, ic } = ctx; const see = ctx.view !== false; // (false: Comedy Chat, where the files of a PC's chat aren't)
  const rows = d.files.slice(0, DLV_ROWS).map((f) => `<${see ? `button type="button" class="dlv-row" data-dlv-view="${esc(f.relPath)}" title="${esc(T('Show the Changes'))}"` : 'div class="dlv-row"'}>${statusHtml(ctx, f.status)}<span class="mono notranslate dlv-name">${esc(f.relPath)}</span>${f.presented ? `<span class="dlv-given">${esc(T('Handed over'))}</span>` : ''}${f.binary ? '' : badge(f)}</${see ? 'button' : 'div'}>`);
  const more = d.count - rows.length; // (every one of them is in View changes, which the button opens)
  return `<div class="dlv-card" data-dlv-turn="${esc(d.turn || '')}"><div class="dlv-head">${ic('layers', 'inl')}<b>${esc(T('Deliverables'))}</b><span class="dlv-sub">${esc(many(d.count, '1 file changed in this turn', '{0} files changed in this turn'))}</span>${badge(d)}${see ? `<button class="aux-mini" type="button" data-dlv-view="">${esc(T('View Changes'))}</button>` : ''}${ctx.undo ? `<button class="aux-mini" type="button" data-dlv-undo>${esc(T('Undo'))}</button>` : ''}</div><div class="dlv-list">${rows.join('')}${more > 0 ? `<button type="button" class="aux-mini more-btn" data-dlv-view="">${esc(T('+{0} more', more))}</button>` : ''}</div></div>`;
}
// Every change one turn made, file by file (the server's net turn diff with its parts), for the View changes window.
export function turnDiffHtml(net, ctx, focus = '') {
  const { esc, T } = ctx;
  const files = net?.files || [];
  if (!files.length) return `<p class="muted">${esc(T('No file changes to show'))}</p>`;
  return files.map((f) => {
    const parts = f.binary ? `<div class="muted nc-bin">${esc(T('A binary file: no line changes to show.'))}</div>`
      : (f.hunks || []).map((h) => `<div class="g-hunk"><div class="g-hunk-head"><span class="mono notranslate">${esc(h.header)}</span></div>${partHtml(ctx, h)}</div>`).join('') || `<div class="muted nc-bin">${esc(T('No line changes to show'))}</div>`;
    return `<div class="g-file td-file${norm(f.relPath) === norm(focus) ? ' focus' : ''}" data-td-file="${esc(f.relPath)}"><div class="g-file-row"><span class="mono g-path notranslate">${esc(f.relPath)}</span>${statusHtml(ctx, f.status)}${f.binary ? '' : badge(f)}</div>${parts}</div>`;
  }).join('');
}

// ---- Changes since your last message, each part revertible
let netCache = { key: '', at: 0, data: null };
const netSeq = new WeakMap();
const scratchSeq = new WeakMap();
const openFiles = new Set(); // relPaths shown open (kept when the tab redraws)
const MAX_PART_LINES = 200;
// A part's lines with their numbers (the Git pane's diff rows).
function partHtml(ctx, h) {
  const { esc } = ctx;
  let o = Number(h.oldStart) || 0; let n = Number(h.newStart) || 0;
  if (!h.oldLen) o += 1; if (!h.newLen) n += 1;
  const lines = h.lines || [];
  const rows = lines.slice(0, MAX_PART_LINES).map((l) => {
    const op = l[0]; const text = l.slice(1);
    if (op === '-') return `<div class="gd-row gd-del"><span>${o++}</span><span></span><span>-${esc(text)}</span></div>`;
    if (op === '+') return `<div class="gd-row gd-add"><span></span><span>${n++}</span><span>+${esc(text)}</span></div>`;
    return `<div class="gd-row"><span>${o++}</span><span>${n++}</span><span> ${esc(text)}</span></div>`;
  }).join('');
  const cut = lines.length > MAX_PART_LINES ? `<div class="muted nc-cut">${esc(many(lines.length - MAX_PART_LINES, '1 more line', '{0} more lines'))}</div>` : '';
  return `<div class="gd notranslate">${rows}</div>${cut}`;
}
export async function mountNetChanges(box, ctx, s, { force = false } = {}) {
  if (!box || !s?.workspace) return;
  const seq = (netSeq.get(box) || 0) + 1;
  netSeq.set(box, seq);
  const { esc, T } = ctx;
  // Every few seconds at most, and not again while a turn runs (each look snapshots the whole folder).
  const fresh = netCache.key === s.id && (Date.now() - netCache.at < 4000 || !!ctx.busy?.());
  let d = fresh && !force ? netCache.data : null;
  if (!d) {
    d = await ctx.api(`/api/snapshots/net?sessionId=${enc(s.id)}&live=1`).catch(() => null);
    if (seq !== netSeq.get(box)) return;
    netCache = { key: s.id, at: Date.now(), data: d };
  }
  if (!box.isConnected || seq !== netSeq.get(box)) return;
  const files = d?.files || [];
  if (!d?.enabled || !files.length) { box.innerHTML = ''; return; }
  ctx.onFound?.();
  const busy = !!ctx.busy?.();
  box.innerHTML = `<div class="group-label" style="padding:4px 0 0">${esc(T('Changes Since Your Last Message ({0})', files.length))}</div>
    <div class="nc-help">${esc(T('Everything in the project folder that changed since then, commands included. Revert one part at a time.'))}</div>
    ${files.map((f, fi) => {
    const open = openFiles.has(f.relPath);
    const parts = !open ? '' : f.binary ? `<div class="muted nc-bin">${esc(T('A binary file: no line changes to show.'))}</div>`
      : (f.hunks || []).map((h) => `<div class="g-hunk"><div class="g-hunk-head"><span class="mono notranslate">${esc(h.header)}</span>${busy ? '' : `<button class="aux-mini" data-nc-part="${fi}:${h.index}">${esc(T('Revert Part'))}</button>`}</div>${partHtml(ctx, h)}</div>`).join('');
    return `<div class="g-file"><div class="g-file-row"><button class="g-open" data-nc-open="${fi}" title="${esc(T('Show the Changes'))}">${open ? '▾' : '▸'}</button><span class="mono g-path notranslate">${esc(f.relPath)}</span>${statusHtml(ctx, f.status)}${f.binary ? '' : badge(f)}</div>${parts}</div>`;
  }).join('')}`;
  box.querySelectorAll('[data-nc-open]').forEach((b) => b.onclick = () => {
    const f = files[+b.dataset.ncOpen];
    if (!f) return;
    if (openFiles.has(f.relPath)) openFiles.delete(f.relPath); else openFiles.add(f.relPath);
    mountNetChanges(box, ctx, s);
  });
  box.querySelectorAll('[data-nc-part]').forEach((b) => b.onclick = async () => {
    const [fi, hi] = b.dataset.ncPart.split(':').map(Number);
    const f = files[fi]; const h = (f?.hunks || []).find((x) => x.index === hi);
    if (!f || !h || ctx.busy?.()) return;
    b.disabled = true;
    try {
      // The index picks the part; the header makes sure it is still the same one (the file may have changed since).
      await post(ctx, '/api/snapshots/revert-hunk', { ws: d.ws, file: f.relPath, hunkIndex: h.index, hunkHeader: h.header, sessionId: s.id, turn: d.turn });
      ctx.toast(T('Reverted a part of {0}. /rewind can undo this.', f.relPath));
    } catch (e) { ctx.toast(/^Hunk not found/.test(e.message) ? T('This part of the change isn’t there anymore.') : e.message, true); }
    mountNetChanges(box, ctx, s, { force: true });
  });
}

// ---- Scratchpad
export async function mountScratch(box, ctx, s) {
  if (!box || !s?.id) return;
  const seq = (scratchSeq.get(box) || 0) + 1;
  scratchSeq.set(box, seq);
  const { esc, T } = ctx;
  const r = await ctx.api(`/api/scratch?sessionId=${enc(s.id)}`).catch(() => null);
  if (!box.isConnected || seq !== scratchSeq.get(box)) return;
  const files = r?.files || [];
  if (!files.length) { box.innerHTML = ''; return; }
  ctx.onFound?.();
  const where = s.workspace ? T('the project folder') : T('the Comedy Harness folder');
  box.innerHTML = `<div class="group-label" style="padding:4px 0 0">${esc(T('Scratchpad ({0})', files.length))}</div>
    <div class="nc-help">${esc(T('Drafts the AI made for this chat. Keep one to copy it to {0}.', where))}</div>
    ${moreList(files.map((f, i) => `<div class="g-file"><div class="g-file-row"><span class="mono g-path notranslate" title="${esc(f.path)}" data-keep="title">${esc(f.name)}</span><span class="sp-size">${esc(ctx.fmtBytes(f.size) || T('Empty File'))}</span><button class="aux-mini" data-sp-keep="${i}">${esc(T('Keep'))}</button></div></div>`), 50, `scratch:${s.id}`)}
    <div class="aux-actions"><button class="aux-mini" data-sp="open">${esc(T('Open Folder'))}</button><button class="aux-mini danger" data-sp="clear">${esc(T('Clear Scratchpad'))}</button></div>`;
  box.querySelectorAll('[data-sp-keep]').forEach((b) => b.onclick = async () => {
    const f = files[+b.dataset.spKeep];
    if (!f) return;
    b.disabled = true;
    try {
      const k = await post(ctx, '/api/scratch/keep', { sessionId: s.id, path: f.path, workspace: s.workspace || '' });
      ctx.toast(T('Kept as {0}', k.path));
    } catch (e) { ctx.toast(e.message, true); b.disabled = false; }
  });
  box.querySelector('[data-sp=open]').onclick = () => ctx.revealFolder(r.dir);
  box.querySelector('[data-sp=clear]').onclick = async () => {
    if (!(await ctx.confirmDialog(T('Clear the scratchpad?'), many(files.length, 'The draft file in this chat’s scratchpad is deleted. Files you kept stay.', 'The {0} draft files in this chat’s scratchpad are deleted. Files you kept stay.'), T('Clear')))) return;
    await post(ctx, '/api/scratch/clear', { sessionId: s.id }).catch((e) => ctx.toast(e.message, true));
    mountScratch(box, ctx, s);
  };
}

// ---- Helper branches: View diff and Merge
export async function openBranchDiff(ctx, s, name) {
  const still = windowTurn();
  const { esc, T } = ctx;
  let d;
  try { d = await ctx.api(`/api/worktrees/diff?workspace=${enc(s.workspace)}&branch=${enc(name)}`); } catch (e) { ctx.toast(e.message, true); return; }
  const files = d.files || [];
  if (!still()) return;
  ctx.openModal(`<h2>${esc(T('Changes on {0}', name))}</h2>
    <p class="sub">${esc(files.length ? many(files.length, '1 file changed since this branch left the current one.', '{0} files changed since this branch left the current one.') : T('This branch has no changes the current one doesn’t have.'))}</p>
    ${files.length ? `<div class="wt-files">${files.map((f) => `<div class="dlv-row">${statusHtml(ctx, f.status)}<span class="mono notranslate dlv-name">${esc(f.path)}</span>${f.binary ? '' : badge(f)}</div>`).join('')}</div>
    <pre class="task-log wt-diff notranslate">${ctx.diffHtml(d.diff || '')}</pre>${d.truncated ? `<div class="nc-help">${esc(T('The diff is cut off here.'))}</div>` : ''}` : ''}
    <div class="modal-actions"><button class="btn" data-x="close">${esc(T('Close'))}</button>${files.length ? `<button class="btn primary" data-x="merge">${esc(T('Merge into Current Branch'))}</button>` : ''}</div>`, (el) => {
    ctx.backdropCloses?.();
    el.querySelector('[data-x=close]').onclick = ctx.closeModal;
    const m = el.querySelector('[data-x=merge]');
    if (m) m.onclick = () => { ctx.closeModal(); mergeBranch(ctx, s, name); };
  });
}
// A three-way choice when the merge conflicts: the AI fixes it, you fix it, or nothing happens.
function conflictChoice(ctx, name, conflicts) {
  const { esc, T } = ctx;
  return new Promise((resolve) => {
    let done = false;
    const end = (v) => { if (done) return; done = true; ctx.closeModal(); resolve(v); };
    const shown = nameList(conflicts);
    ctx.openModal(`<h2>${esc(T('Merge Conflicts'))}</h2>
      <p class="sub">${esc(T('{0} and the current branch both changed the same lines in: {1}. The merge was stopped, so nothing changed yet.', name, shown))}</p>
      <div class="modal-actions"><button class="btn" data-x="no">${esc(T('Cancel'))}</button><button class="btn" data-x="keep">${esc(T('Fix Them Myself'))}</button><button class="btn primary" data-x="ai">${esc(T('Let the AI Resolve Them'))}</button></div>`, (el) => {
      el.querySelector('[data-x=no]').onclick = () => end('');
      el.querySelector('[data-x=keep]').onclick = () => end('keep');
      el.querySelector('[data-x=ai]').onclick = () => end('ai');
    }, { onClose: () => end('') });
  });
}
export async function mergeBranch(ctx, s, name) {
  const { T } = ctx;
  const into = ctx.branch || T('the current branch');
  if (!(await ctx.confirmDialog(T('Merge {0}?', name), T('Its changes are merged into {0}. Uncommitted changes in the project stop the merge.', into), T('Merge')))) return;
  const go = (keepConflicts) => post(ctx, '/api/worktrees/merge', { workspace: s.workspace, branch: name, keepConflicts });
  let r;
  try { r = await go(false); } catch (e) { ctx.toast(e.message, true); return; }
  if (r.merged) { ctx.toast(T('Merged {0} into {1}.', name, r.into || into)); ctx.rerender(); return; }
  if (r.dirty?.length) { ctx.toast(many(r.dirty.length, 'Commit or stash your uncommitted change first, then merge.', 'Commit or stash your {0} uncommitted changes first, then merge.'), true); return; }
  if (!r.conflicts?.length) { ctx.toast(r.error || T('It didn’t work.'), true); return; }
  const pick = await conflictChoice(ctx, name, r.conflicts);
  if (!pick) return;
  try { r = await go(true); } catch (e) { ctx.toast(e.message, true); return; }
  ctx.rerender();
  if (!r.inProgress) { if (r.merged) ctx.toast(T('Merged {0} into {1}.', name, r.into || into)); else ctx.toast(r.error || T('It didn’t work.'), true); return; }
  const list = (r.conflicts || []).join(', ');
  if (pick === 'ai') ctx.askAi(T('Resolve the merge conflicts from merging {0} into {1} in: {2}. Keep what both sides meant, remove the conflict markers, then stage the files and finish the merge with git commit.', name, r.into || into, list));
  else ctx.toast(many((r.conflicts || []).length, 'The merge is open with conflicts in 1 file. Fix them, then commit.', 'The merge is open with conflicts in {0} files. Fix them, then commit.'));
}
