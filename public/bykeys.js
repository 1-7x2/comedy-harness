// The app without a mouse (roadmap 66 and 67). One place for what every menu, pop-up and the chat list needs, so none of
// them has to do it by itself:
//  - a menu: opened with the keyboard, its first row (or the picked one) gets the focus. ↑ ↓ Home End and the first
//    letters move, Enter picks, Esc or Tab closes only the menu;
//  - a pop-up: Tab stays inside it;
//  - whatever closes while it had the focus gives it back to where you were: the button you pressed, the chat's row;
//  - the chat list is one stop for Tab: ↑ ↓ Home End go through its rows, Enter opens, F2 renames, ← → close and open
//    a project. Tab from a row goes to its own buttons;
//  - the "/" and "@" menus say which row is picked, for screen readers (the focus stays in the message box).
// ctx: { closePop(), rename(chatId) }

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const shown = (el) => !!el?.isConnected && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
const lost = () => { const a = document.activeElement; return !a || a === document.body || !a.isConnected || !a.getClientRects().length; };
const TEXT = 'textarea, select, [contenteditable=""], [contenteditable=true], input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=range]):not([type=submit])';
const FIELD = 'input[type=search], input[type=text], input:not([type])';

// ------------------------------------------------------------------ what is on top
const MENUS = '#pop, #attach-menu, #model-menu'; // (#slash-menu is typed in: its keys are the message box's)
const openMenu = () => $$(MENUS).filter((m) => !m.classList.contains('hidden') && shown(m)).at(-1) || null;
const LAYERS = '#img-viewer, .crv-back, #modal-backdrop:not(.hidden) > #modal';
// The pop-up on top: the one drawn highest, the later one when they are level.
export function topLayer() {
  const depth = (el) => { for (let x = el; x; x = x.parentElement) { const z = parseInt(getComputedStyle(x).zIndex, 10); if (z) return z; } return 0; };
  return $$(LAYERS).filter(shown).map((el) => [depth(el), el]).reduce((best, x) => (!best || x[0] >= best[0] ? x : best), null)?.[1] || null;
}

// What Tab can reach in a pop-up, in order. Of a group of radio buttons only the picked one (or the first) counts.
export function stopsIn(root) {
  const seen = new Map();
  const list = $$('a[href], button, input, select, textarea, summary, iframe, [tabindex]', root).filter((el) => !el.disabled && el.tabIndex >= 0 && el.type !== 'hidden' && shown(el));
  for (const el of list) if (el.type === 'radio' && el.name && (el.checked || !seen.has(el.name))) seen.set(el.name, el);
  return list.filter((el) => el.type !== 'radio' || !el.name || seen.get(el.name) === el);
}

// A pop-up puts the cursor in its field a moment after it is drawn. Not when Find (Ctrl+F) has the cursor by then, opened
// in that moment or over a pop-up that is drawn again: what you type there would end up in the field.
const finding = () => !!document.activeElement?.closest?.('#find-bar');
export const cursorLater = (put, ms) => setTimeout(() => { if (!finding()) put(); }, ms);

// ------------------------------------------------------------------ where you were
// The last places that had the focus, newest last. A list drawn again has new rows, so each is also known by what it
// stands for ("the row of this chat").
const trail = [];
const ROW = '.session-item[data-id], .proj-chat[data-open-id], .proj-item[data-proj] > .proj-head';
const quote = (v) => `"${CSS.escape(v)}"`;
function nameOf(el) {
  if (el.id) return `#${CSS.escape(el.id)}`;
  if (!el.matches?.(ROW)) return '';
  return el.dataset.id ? `.session-item[data-id=${quote(el.dataset.id)}]` : el.dataset.openId ? `.proj-chat[data-open-id=${quote(el.dataset.openId)}]` : el.parentElement?.dataset?.proj ? `.proj-item[data-proj=${quote(el.parentElement.dataset.proj)}] > .proj-head` : '';
}
const alive = (x) => (x.el.isConnected ? x.el : x.name ? $(x.name) : null);
function goBack() {
  if (!lost() || openMenu()) return;
  const top = topLayer();
  for (let i = trail.length - 1; i >= 0; i--) {
    const el = alive(trail[i]);
    if (!el || !shown(el) || el.closest(MENUS) || (top && !top.contains(el))) continue;
    if (!byKeys && el.matches(TEXT) && matchMedia('(pointer: coarse)').matches) return; // (a phone would open its keyboard)
    el.focus({ preventScroll: true });
    if (!lost()) return;
  }
}

// ------------------------------------------------------------------ menus
let byKeys = false; // the last thing pressed was a key, not the mouse
let menuAt = null; // { menu, key, i }: the row that has the focus (a menu drawn again keeps it)
const rowsOf = (m) => $$('.m-item:not(.dis), .perm-preset', m).filter(shown);
const keyOfRow = (r) => r.dataset.key || r.dataset.i || r.dataset.branchTo || r.dataset.preset || '';
const picked = (r) => r.matches('.sel, .on') || !!r.querySelector('.br-on, .pp-check, .mi-check');
function dress(m) {
  if (!m.hasAttribute('role')) m.setAttribute('role', 'menu');
  for (const r of rowsOf(m)) { if (!r.hasAttribute('role')) r.setAttribute('role', 'menuitem'); if (!r.hasAttribute('tabindex') && r.tagName !== 'BUTTON') r.tabIndex = -1; }
}
function toRow(m, r) {
  if (!r) return;
  dress(m); r.focus({ preventScroll: true }); r.scrollIntoView({ block: 'nearest' });
  menuAt = { menu: m, key: keyOfRow(r), i: rowsOf(m).indexOf(r) };
}
// A menu that just opened. One with a field of its own (the model list, the branch name) starts there.
function entered(m) {
  dress(m);
  if (!byKeys || m.contains(document.activeElement)) return;
  const field = $$(FIELD, m).find(shown);
  if (field) { field.focus({ preventScroll: true }); return; }
  const rows = rowsOf(m); toRow(m, rows.find(picked) || rows[0]);
}
let typed = ''; let typedAt = 0;
function menuKey(e, m) {
  const rows = rowsOf(m); if (!rows.length) return false;
  const on = document.activeElement?.closest?.('.m-item, .perm-preset'); const i = on && m.contains(on) ? rows.indexOf(on) : -1;
  if (e.key === 'ArrowDown') { toRow(m, rows[i < 0 ? 0 : (i + 1) % rows.length]); return true; }
  if (e.key === 'ArrowUp') {
    const f = i === 0 && $$(FIELD, m).find(shown);
    if (f) f.focus(); else toRow(m, rows[i < 0 ? rows.length - 1 : (i + rows.length - 1) % rows.length]);
    return true;
  }
  if (i < 0 || (m.contains(e.target) && e.target.matches(TEXT))) return false;
  if (e.key === 'Home' || e.key === 'End') { toRow(m, rows.at(e.key === 'Home' ? 0 : -1)); return true; }
  if ((e.key === 'Enter' || e.key === ' ') && on === document.activeElement && on.tagName !== 'BUTTON') { on.click(); return true; }
  if (e.key.length === 1 && e.key !== ' ') {
    typed = Date.now() - typedAt < 700 ? typed + e.key.toLowerCase() : e.key.toLowerCase(); typedAt = Date.now();
    const from = typed.length > 1 ? i : i + 1;
    const hit = rows.slice(from).concat(rows.slice(0, from)).find((r) => r.textContent.trim().toLowerCase().startsWith(typed));
    if (hit) toRow(m, hit);
    return true;
  }
  return false;
}

// ------------------------------------------------------------------ the chat list
const LIST = '#sidebar :is(.session-item[data-id], .proj-chat[data-open-id], .proj-head)';
const LIST_STOPS = `${LIST}, #sidebar .sb-archived`;
let rowAt = ''; // nameOf() the row Tab comes back to
let rowHad = false; // that row has the focus: drawn again, it gets it back
function dressList() {
  const rows = $$(LIST); if (!rows.length) return;
  const on = (rowAt && rows.find((r) => nameOf(r) === rowAt)) || rows.find((r) => r.matches('.active, .on')) || rows[0];
  for (const r of rows) {
    const want = r === on ? '0' : '-1';
    if (r.getAttribute('tabindex') !== want) r.setAttribute('tabindex', want);
    if (r.hasAttribute('role')) continue;
    r.setAttribute('role', 'button');
    const name = [...($('.s-title, .t, .proj-name', r)?.childNodes || [])].map((n) => n.textContent.trim()).filter(Boolean).join(', '); // (its title, then its tags)
    if (name) { r.setAttribute('data-keep', `${r.getAttribute('data-keep') || ''} aria-label`.trim()); r.setAttribute('aria-label', name); }
    if (r.matches('.active, .on')) r.setAttribute('aria-current', 'true');
    if (r.matches('.proj-head')) r.setAttribute('aria-expanded', String(r.parentElement.classList.contains('open')));
  }
  if (rowHad && lost() && shown(on) && !topLayer()) on.focus({ preventScroll: true });
}
function listKey(e, ctx) {
  const row = e.target.closest?.(LIST_STOPS);
  if (!row || (row !== e.target && !['ArrowDown', 'ArrowUp'].includes(e.key))) return false;
  const rows = $$(LIST_STOPS).filter(shown); const i = rows.indexOf(row);
  const go = (r) => { if (r) { r.focus({ preventScroll: true }); r.scrollIntoView({ block: 'nearest' }); } return true; };
  if (e.key === 'ArrowDown') return go(rows[i + 1]);
  if (e.key === 'ArrowUp') return go(i > 0 ? rows[i - 1] : $('#search'));
  if (e.key === 'Home') return go(rows[0]);
  if (e.key === 'End') return go(rows.at(-1));
  if (row.matches('.sb-archived')) return false; // (a real button: Enter and Space are its own)
  if (e.key === 'Enter' || e.key === ' ') { row.click(); return true; }
  const id = row.dataset.id || row.dataset.openId;
  if (e.key === 'F2' && id) { ctx.rename(id); return true; }
  if (row.matches('.proj-head') && e.key === (row.parentElement.classList.contains('open') ? 'ArrowLeft' : 'ArrowRight')) { row.click(); return true; }
  if (row.matches('.proj-head') && e.key === 'ArrowRight') return go(rows[i + 1]);
  if (row.matches('.proj-chat') && e.key === 'ArrowLeft') return go(row.closest('.proj-item')?.querySelector('.proj-head'));
  return false;
}

// ------------------------------------------------------------------ "/" and "@", for screen readers
// The focus stays in the message box, so the box itself says which row of the menu is picked.
function tellPick() {
  const menu = $('#slash-menu'); const box = $('#input'); if (!menu || !box) return;
  if (menu.classList.contains('hidden')) { for (const a of ['aria-activedescendant', 'aria-controls']) box.removeAttribute(a); return; }
  if (menu.getAttribute('role') !== 'listbox') menu.setAttribute('role', 'listbox');
  let on = '';
  $$('.m-item', menu).forEach((r, i) => {
    const id = `slash-row-${i}`; const sel = r.classList.contains('sel');
    if (r.id !== id) r.id = id;
    if (r.getAttribute('role') !== 'option') r.setAttribute('role', 'option');
    if (r.getAttribute('aria-selected') !== String(sel)) r.setAttribute('aria-selected', String(sel));
    if (sel) on = id;
  });
  box.setAttribute('aria-controls', 'slash-menu');
  if (on) box.setAttribute('aria-activedescendant', on); else box.removeAttribute('aria-activedescendant');
}

// Says something to a screen reader without showing it (the opponent's move on the chess board).
export function sayAloud(text) {
  let el = $('#said');
  if (!el) { el = document.createElement('div'); el.id = 'said'; el.className = 'sr-only notranslate'; el.setAttribute('aria-live', 'polite'); document.body.append(el); }
  el.textContent = ''; setTimeout(() => { el.textContent = text; }, 60);
}

// ------------------------------------------------------------------ wiring (app.js calls this once)
export function initByKeys(ctx) {
  const modal = $('#modal'); if (modal) modal.tabIndex = -1;
  addEventListener('pointerdown', (e) => { byKeys = false; if (!e.target.closest?.(LIST)) rowHad = false; }, true); // (a click elsewhere takes the focus from a row; a redraw doesn't)
  document.addEventListener('focusin', (e) => {
    const el = e.target; if (!(el instanceof Element) || el === document.body) return;
    rowHad = el.matches(LIST);
    if (rowHad && nameOf(el) !== rowAt) { rowAt = nameOf(el); dressList(); }
    if (el.closest(MENUS)) return;
    const name = nameOf(el);
    const i = trail.findIndex((x) => x.el === el || (name && x.name === name)); if (i >= 0) trail.splice(i, 1);
    trail.push({ el, name }); if (trail.length > 12) trail.shift();
  });

  const selectOpen = () => { try { return !!$('select:open'); } catch { return false; } };
  // Before anything else sees the key: Esc in a menu closes the menu and nothing more (it used to stop the reply too),
  // and Tab in a pop-up goes round inside it.
  addEventListener('keydown', (e) => {
    byKeys = true;
    const pop = $('#pop');
    if (e.key === 'Escape' && pop && !(pop.contains(e.target) && e.target.matches(TEXT)) && !selectOpen()) { e.preventDefault(); e.stopPropagation(); ctx.closePop(); return; }
    if (e.key !== 'Tab' || e.ctrlKey || e.altKey || e.metaKey) return;
    const m = openMenu();
    if (m) {
      if (m === pop && m.contains(document.activeElement) && !m.matches('.perm-pop') && !$$(TEXT, m).some(shown)) { e.preventDefault(); ctx.closePop(); }
      return;
    }
    const top = topLayer(); if (!top || e.target.closest?.('#find-bar')) return;
    const stops = stopsIn(top); const a = document.activeElement; const at = stops.indexOf(a);
    if (!stops.length) { e.preventDefault(); return; }
    if (at < 0 && a !== top && top.contains(a)) return; // (inside, on something not in the list: the browser knows where next)
    if (at < 0 || at === (e.shiftKey ? 0 : stops.length - 1)) { e.preventDefault(); stops.at(e.shiftKey ? -1 : 0).focus(); }
  }, true);
  document.addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
    const m = openMenu();
    if (m ? menuKey(e, m) : listKey(e, ctx)) { e.preventDefault(); return; }
    if (!m && e.key === 'ArrowDown' && e.target.id === 'search') { const r = $$('#session-list .session-item').find(shown) || $$(LIST).find(shown); if (r) { e.preventDefault(); r.focus(); } }
  });

  // Menus and pop-ups come and go: what opened gets the focus, what closed gives it back.
  const was = (n, sel) => n.nodeType === 1 && n.matches(sel);
  new MutationObserver((list) => {
    for (const r of list) for (const n of r.addedNodes) if (n.isConnected && was(n, MENUS)) entered(n);
    if (list.some((r) => [...r.removedNodes].some((n) => was(n, `${MENUS}, #img-viewer, .crv-back`)))) goBack();
  }).observe(document.body, { childList: true });
  for (const m of [$('#attach-menu'), $('#model-menu')].filter(Boolean)) {
    let open = !m.classList.contains('hidden');
    new MutationObserver(() => { const now = !m.classList.contains('hidden'); if (now === open) return; open = now; if (now) entered(m); else goBack(); }).observe(m, { attributes: true, attributeFilter: ['class'] });
    new MutationObserver(() => {
      if (!open) return;
      dress(m);
      if (menuAt?.menu !== m || !lost()) return;
      const rows = rowsOf(m); toRow(m, rows.find((r) => menuAt.key && keyOfRow(r) === menuAt.key) || rows[Math.min(menuAt.i, rows.length - 1)]);
    }).observe(m, { childList: true });
  }
  const back = $('#modal-backdrop');
  if (back && modal) {
    let open = !back.classList.contains('hidden');
    // Nothing in it took the focus: the pop-up itself does, so Tab starts there. Only from what opened it (was), or
    // when nothing has the focus: the find bar over an open pop-up keeps what you type.
    const hold = (was = null) => setTimeout(() => { if (open && !finding() && (lost() || (was && document.activeElement === was && !modal.contains(was))) && topLayer() === modal && !openMenu()) modal.focus({ preventScroll: true }); }, 60);
    new MutationObserver(() => {
      const now = !back.classList.contains('hidden'); if (now === open) return; open = now;
      if (now) hold(document.activeElement); else goBack();
    }).observe(back, { attributes: true, attributeFilter: ['class'] });
    new MutationObserver(() => {
      const h = $('h2', modal)?.textContent.trim();
      if (h) { modal.setAttribute('data-keep', 'aria-label'); modal.setAttribute('aria-label', h); } else modal.removeAttribute('aria-label');
      if (open) hold();
    }).observe(modal, { childList: true });
  }
  const side = $('#sidebar');
  if (side) { new MutationObserver(dressList).observe(side, { childList: true, subtree: true }); dressList(); }
  const slash = $('#slash-menu');
  if (slash) { $('#input')?.setAttribute('aria-autocomplete', 'list'); new MutationObserver(tellPick).observe(slash, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] }); }
}
