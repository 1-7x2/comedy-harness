import { windowTurn } from './windowturn.js';
// "Recently Deleted": the chats you deleted in the last 30 days (lib/trash.js). Bring one back, or delete it right away.
// ctx: { api, esc, ic, T, many, openModal, closeModal, confirmDialog, toast, agoText, shownTitle, restored(chats), changed(n) }
const DAY = 864e5;
export const trashCall = (ctx, action, ids) => ctx.api('/api/trash', { method: 'POST', body: JSON.stringify({ action, ...(ids ? { ids } : { all: true }) }) }).catch((e) => ({ ok: false, error: e.message, results: [] }));
export const trashRow = (c, { esc, T, many, agoText, shownTitle }, now = Date.now()) => {
  const left = Math.max(0, Math.ceil((c.until - now) / DAY));
  return `<div class="tr-row" data-tr="${esc(c.id)}" data-text="${esc(shownTitle(c.title).toLowerCase())}"><span class="tr-what"><b class="notranslate">${esc(shownTitle(c.title))}</b><small>${esc(T('Moved here {0}', agoText(c.deletedAt)))} · ${esc(left ? many(left, '1 day left', '{0} days left') : T('goes today'))}</small></span>
    <button type="button" class="btn small" data-tr-do="restore">${esc(T('Restore'))}</button><button type="button" class="btn small danger" data-tr-do="delete">${esc(T('Delete Now'))}</button></div>`;
};
export async function openTrash(ctx) {
  const still = windowTurn();
  const { esc, T, many } = ctx; const r = await ctx.api('/api/trash').catch((e) => ({ error: e.message }));
  if (r.error) { ctx.toast(r.error, true); return; }
  let chats = r.chats || []; ctx.changed(chats.length);
  if (!still()) return;
  ctx.openModal(`<h2>${esc(T('Recently Deleted'))}</h2><p class="sub">${esc(T('Deleted chats wait here for 30 days, on this PC. Then they are gone for good.'))}</p>
    ${chats.length > 8 ? `<div class="field"><input type="text" id="tr-filter" placeholder="${esc(T('Filter by title'))}"></div>` : ''}
    <div class="cp-list" id="tr-list"></div>
    <div class="modal-actions"><button class="btn danger" data-tr-all="1">${esc(T('Delete All Now'))}</button><div class="spacer"></div><button class="btn" data-tr-back="1">${esc(T('Restore All'))}</button><button class="btn" data-x="close">${esc(T('Close'))}</button></div>`, (el) => {
    const list = el.querySelector('#tr-list'); const filter = el.querySelector('#tr-filter');
    const hide = () => { const q = (filter?.value || '').trim().toLowerCase(); list.querySelectorAll('.tr-row').forEach((x) => { x.hidden = !!q && !x.dataset.text.includes(q); }); };
    const draw = () => { list.innerHTML = chats.map((c) => trashRow(c, ctx)).join('') || `<p class="empty-note">${esc(T('Nothing here'))}</p>`; for (const b of el.querySelectorAll('[data-tr-all], [data-tr-back]')) b.disabled = !chats.length; hide(); ctx.changed(chats.length); };
    draw(); if (filter) filter.oninput = hide;
    el.querySelector('[data-x=close]').onclick = ctx.closeModal;
    list.onclick = async (e) => {
      const b = e.target.closest('[data-tr-do]'); if (!b) return;
      const id = b.closest('[data-tr]').dataset.tr; b.disabled = true;
      const out = await trashCall(ctx, b.dataset.trDo, [id]); const x = out.results?.[0];
      if (!x?.ok) { ctx.toast(x?.error || out.error || T('It didn’t work.'), true); b.disabled = false; return; }
      chats = chats.filter((c) => c.id !== id); if (x.chat) ctx.restored([x.chat]);
      if (el.isConnected) draw(); else ctx.changed(chats.length);
    };
    // Every chat back where it was (no question first: each can be deleted again).
    el.querySelector('[data-tr-back]').onclick = async (e) => {
      e.currentTarget.disabled = true;
      const out = await trashCall(ctx, 'restore', null); const back = (out.results || []).filter((x) => x.ok && x.chat).map((x) => x.chat);
      const bad = out.error || out.results?.find((x) => !x.ok)?.error; if (bad) ctx.toast(bad, true);
      const ids = new Set(back.map((c) => c.id)); chats = chats.filter((c) => !ids.has(c.id));
      if (back.length) { ctx.restored(back); ctx.toast(many(back.length, 'Restored 1 chat', 'Restored {0} chats')); }
      if (el.isConnected) { if (chats.length) draw(); else { ctx.changed(0); ctx.closeModal(); } } else ctx.changed(chats.length);
    };
    el.querySelector('[data-tr-all]').onclick = async () => {
      if (!(await ctx.confirmDialog(many(chats.length, 'Delete 1 chat for good?', 'Delete {0} chats for good?'), T('This can’t be undone.'), T('Delete')))) { openTrash(ctx); return; }
      const out = await trashCall(ctx, 'delete', null); if (!out.ok) ctx.toast(out.error || out.results?.find((x) => !x.ok)?.error || T('It didn’t work.'), true);
      openTrash(ctx);
    };
  });
}
