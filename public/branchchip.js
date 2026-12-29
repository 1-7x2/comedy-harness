// The branch a chat works on, in the message box's checkout chip (2026-12-15). In a Git folder the chip shows the
// branch's name; a click opens a small menu whose first row is that name, ready to be changed. The AI's own changes
// never go on main (lib/gitflow.js makes a branch first), so the name is worth seeing and easy to change.
//
// The server knows the branch (GET /api/git/branch-info) and renames it (POST /api/git/rename-branch); what a good
// name looks like here is in public/branchstyle.js, which checks the name while it is typed.
import { branchProblem } from '/branchstyle.js';

const FRESH_MS = 15000;
const cache = new Map(); // folder -> { at, info, busy }
const keyOf = (ws) => String(ws || '').replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();

// What is known about a folder's branch now (null: not a Git folder, or not asked yet).
export const branchOf = (ws) => cache.get(keyOf(ws))?.info || null;
// Asks again when it is older than 15 seconds (or force); onNew runs when the branch on screen changed.
export async function refreshBranch(ws, api, { force = false, onNew = () => {} } = {}) {
  if (!ws || /^(ssh|wsl|docker|devcontainer):/i.test(ws)) return null;
  const k = keyOf(ws);
  const had = cache.get(k);
  if (had?.busy) return had.busy;
  if (had && !force && Date.now() - had.at < FRESH_MS) return had.info;
  const busy = api(`/api/git/branch-info?workspace=${encodeURIComponent(ws)}`).catch(() => null).then((r) => {
    const info = r?.isRepo && r.branch && !r.error ? r : null;
    cache.set(k, { at: Date.now(), info });
    if ((had?.info?.branch || '') !== (info?.branch || '') || !had) onNew(info);
    return info;
  });
  cache.set(k, { at: had?.at || 0, info: had?.info || null, busy });
  return busy;
}
export const forgetBranch = (ws) => cache.delete(keyOf(ws));

// The chip's text and tooltip. made: the branch was made by Comedy Harness for the AI's changes and has no name of
// its own yet.
export function chipTitle(info, T) {
  if (!info) return T('Workspace Checkout Mode');
  if (info.auto) return T('Branch {0}, made from {1} for the AI’s changes. Click to rename it.', info.branch, info.base || 'main');
  return T('Branch {0}. Click to rename or switch it.', info.branch);
}

// The branches the menu lists: your six newest, or with words typed every one that has them all (yours first, then
// the ones only on origin), at most 40.
export function matchBranches(local, origin, query = '') {
  const words = String(query || '').toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return local.slice(0, 6);
  return [...local, ...origin].filter((b) => words.every((w) => b.name.toLowerCase().includes(w))).slice(0, 40);
}

// The menu. ctx: { ws, api, T, esc, ic, toast, confirmDialog, closePop, placePop, ago, items, onItem, changed, prOf }
//   ago(time): "5 minutes ago" in the app's language
//   items: the menu's other rows ({ label, desc, sel, sep }), onItem(it) for a click on one; changed(info): renamed
//   or switched; prOf(): the branch's open pull request, or null; allBranches(st): the window with every branch.
export async function openBranchMenu(anchor, info, ctx) {
  const { T, esc, ic } = ctx;
  const wasOpen = !!anchor.id && document.getElementById('pop')?.dataset.for === anchor.id;
  ctx.closePop();
  if (wasOpen) return;
  const el = document.createElement('div');
  el.className = 'menu pop br-pop'; el.id = 'pop'; el.dataset.for = anchor.id;
  const row = (it, i) => (it.sep ? '<div class="m-sep"></div>' : `<button type="button" class="m-item" data-i="${i}"><span class="mi-text"><b>${esc(T(it.label))}</b>${it.desc ? `<small>${esc(T(it.desc))}</small>` : ''}</span>${it.sel ? ic('tick', 'br-on') : ''}</button>`);
  el.innerHTML = `<div class="m-head">${esc(T('Branch'))}</div>
    <form class="br-form"><input class="notranslate" id="br-name" value="${esc(info.branch)}" spellcheck="false" autocomplete="off" aria-label="${esc(T('Branch Name'))}"><button type="submit" class="btn small primary" disabled>${esc(T('Rename'))}</button></form>
    <div class="br-note" id="br-note"></div>
    <div class="m-head">${esc(T('Switch To'))}</div>
    <div class="br-form br-find-b" hidden><input class="notranslate" id="br-find" placeholder="${esc(T('Search Branches'))}" aria-label="${esc(T('Search Branches'))}" spellcheck="false" autocomplete="off"></div>
    <div class="br-list" id="br-list"><div class="br-note">${esc(T('Looking…'))}</div></div>
    ${ctx.allBranches ? `<button type="button" class="m-item br-row" data-all-branches>${ic('git-branch', 'mi-ico')}<span class="br-label">${esc(T('All Branches…'))}</span></button>` : ''}
    <div class="m-sep"></div>${ctx.items.map(row).join('')}`;
  document.body.append(el);
  ctx.placePop(el, anchor, 'down', 'left');

  const input = el.querySelector('#br-name'); const go = el.querySelector('.br-form .btn'); const note = el.querySelector('#br-note');
  const first = info.onDefault ? T(ctx.mainOk ? 'This is the main branch. You told the AI to work here, so it doesn’t make a new one.' : 'This is the main branch: the AI makes a new one before it changes anything here.')
    : info.auto && !info.named ? T('Made from {0}. The AI gives it a fitting name before a pull request, or you do it here.', info.base || 'main')
      : info.base ? T('Made from {0}', info.base) : '';
  let existing = [];
  const look = () => {
    const name = input.value.trim();
    if (!name || name === info.branch) { go.disabled = true; note.textContent = first; note.dataset.kind = ''; return; }
    const bad = branchProblem(name, { existing });
    const style = bad ? '' : branchProblem(name, { style: info.style, existing });
    go.disabled = !!bad;
    note.dataset.kind = bad ? 'bad' : style ? 'warn' : '';
    note.textContent = bad ? T('That name can’t be used: it is taken, or Git doesn’t allow it.')
      : style && info.style?.examples?.length ? T('The other branches here look like {0}. You can still use this name.', info.style.examples.slice(0, 2).join(', ')) : '';
  };
  look();
  if (info.onDefault) input.readOnly = true; // main keeps its name: other people and GitHub count on it
  input.addEventListener('input', look);
  input.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') ctx.closePop(); });
  el.querySelector('.br-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (go.disabled) return;
    const to = input.value.trim();
    go.disabled = true;
    const pr = info.pushed ? await ctx.prOf().catch(() => null) : null;
    if (pr && !(await ctx.confirmDialog(T('Rename this branch?'), T('Pull request #{0} is open for “{1}”. GitHub closes it when its branch gets another name, so it would have to be opened again.', pr.number, info.branch), T('Rename')))) { if (el.isConnected) go.disabled = false; return; }
    const r = await ctx.api('/api/git/rename-branch', { method: 'POST', body: JSON.stringify({ workspace: ctx.ws, from: info.branch, to, force: true }) }).catch((x) => ({ error: x.message }));
    if (r?.error) { if (el.isConnected) { go.disabled = false; note.dataset.kind = 'bad'; note.textContent = r.error; } else ctx.toast(r.error, true); return; }
    if (el.isConnected) ctx.closePop();
    ctx.toast(r.pushed ? T('Renamed to {0}. The old name is still on the remote until you push this one and delete it there.', to) : T('Renamed to {0}', to));
    ctx.changed();
  });
  el.addEventListener('click', async (e) => {
    const it = e.target.closest('[data-i]');
    if (it) { const item = ctx.items[+it.dataset.i]; ctx.closePop(); if (item) ctx.onItem(item); return; }
    if (e.target.closest('[data-all-branches]')) { ctx.closePop(); ctx.allBranches({ branch: info.branch }); return; }
    const b = e.target.closest('[data-branch-to]');
    if (!b) return;
    ctx.closePop();
    const r = await ctx.api('/api/git/switch-branch', { method: 'POST', body: JSON.stringify({ workspace: ctx.ws, branch: b.dataset.branchTo }) }).catch((x) => ({ error: x.message }));
    if (r?.error) ctx.toast(r.error, true); else ctx.toast(T('Switched to {0}', b.dataset.branchTo));
    ctx.changed();
  });
  if (!info.onDefault) { input.focus(); input.select(); }

  const all = await ctx.api(`/api/git/branches?workspace=${encodeURIComponent(ctx.ws)}`).catch(() => null);
  if (!el.isConnected) return;
  existing = (all?.local || []).map((b) => b.name);
  const local = (all?.local || []).filter((b) => b.name !== info.branch);
  const origin = (all?.remote || []).filter((n) => !existing.includes(n)).map((name) => ({ name, when: T('origin only') }));
  const list = el.querySelector('#br-list'); const find = el.querySelector('#br-find');
  const draw = () => {
    const shown = matchBranches(local, origin, find.value);
    list.innerHTML = shown.length
      ? shown.map((b) => `<button type="button" class="m-item br-row" data-branch-to="${esc(b.name)}">${ic('git-branch', 'mi-ico')}<span class="br-label notranslate">${esc(b.name)}</span><small class="notranslate">${esc(b.at ? ctx.ago(b.at) : b.when || '')}</small></button>`).join('')
      : `<div class="br-note">${esc(find.value.trim() ? T('No matching branches') : T('No other branches'))}</div>`;
    list.scrollTop = 0;
  };
  // (a box to search in only when the list doesn't show them all)
  el.querySelector('.br-find-b').hidden = local.length + origin.length <= matchBranches(local, origin, '').length;
  find.addEventListener('input', draw);
  find.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); if (find.value) { find.value = ''; draw(); } else ctx.closePop(); }
    else if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); if (find.value.trim()) list.querySelector('[data-branch-to]')?.click(); }
  });
  draw();
  look();
  ctx.placePop(el, anchor, 'down', 'left');
}
