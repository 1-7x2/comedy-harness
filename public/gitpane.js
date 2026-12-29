// The Git part of the Files pane (lib/git.js on the server) and the GitHub window (lib/github.js):
//  - the working tree in two lists (staged, changes), each file's diff in parts you stage, unstage or throw away one
//    at a time (unified or side by side), and review notes on single diff lines that go to the AI as one review;
//  - a branch switcher (switch, create, delete, merge the default branch in), stashes, a merge-conflict bar;
//  - the commit box (a message the AI can write, Commit, Commit & Push), pull and push, the recent commits;
//  - openGitHubModal: pull requests (checks, watch / auto-fix CI / auto-archive, merge, auto-merge, draft, reviews,
//    inline comments, review threads), issues, Actions runs (jobs, logs, rerun) and your repositories (clone).
// Everything that changes GitHub, pushes, or throws work away asks first (ctx.confirmDialog).
// ctx: { ws, api, esc, T, toast, confirmDialog, formDialog, openModal, closeModal, rerender, attachText, setInput,
//        putSettings, md, chatId?, onWatchChange?, onProjectAdded? }
import { prCheckCounts } from './checks.js';
import { many, dateLocale, tl as Tl, tr, inBrackets } from './i18n.js';
import { cursorLater } from './bykeys.js';
import { windowTurn } from './windowturn.js';

const enc = encodeURIComponent;
const ui = new Map(); // folder -> { open: Set, sbs, msg, diffs: Map, comments: [{ id, file, view, side, line, code, note }] }
const uiOf = (ws) => { const k = String(ws || '').toLowerCase(); if (!ui.has(k)) ui.set(k, { open: new Set(), sbs: false, msg: '', diffs: new Map(), comments: [] }); return ui.get(k); };
let noteSeq = 0;

// ---- small pieces
// Gray line icons: the app's own sprite (index.html) and a few git ones drawn the same way.
const ic = (n, size = 0) => `<svg class="ic${size ? '' : ' sm'}"${size ? ` style="width:${size}px;height:${size}px"` : ''} aria-hidden="true"><use href="#i-${n}"/></svg>`;
const draw = (d) => (size = 0) => `<svg class="ic${size ? '' : ' sm'}" viewBox="0 0 24 24"${size ? ` style="width:${size}px;height:${size}px"` : ''} aria-hidden="true">${d}</svg>`;
const ICON = {
  branch: draw('<circle cx="6" cy="5.5" r="2.2"/><circle cx="6" cy="18.5" r="2.2"/><circle cx="18" cy="6.5" r="2.2"/><path d="M6 7.7v8.6M18 8.7c0 4.6-5.2 4.6-10.3 8"/>'),
  pr: draw('<circle cx="6" cy="5.5" r="2.2"/><circle cx="6" cy="18.5" r="2.2"/><circle cx="18" cy="18.5" r="2.2"/><path d="M6 7.7v8.6M18 16.3V10a3.5 3.5 0 0 0-3.5-3.5H11M13.5 4 11 6.5 13.5 9"/>'),
  merge: draw('<circle cx="6" cy="5.5" r="2.2"/><circle cx="6" cy="18.5" r="2.2"/><circle cx="18" cy="13" r="2.2"/><path d="M6 7.7v8.6M6 7.7c.6 3.4 4.4 5.3 9.8 5.3"/>'),
};
// Status colors: green / red from the app's own classes, the accent for "merged", gray for waiting. Nothing yellow.
const TONE = { ok: ['t-status ok', 'circle-check'], bad: ['t-status bad', 'x'], wait: ['muted', 'clock'], off: ['muted', 'circle'], accent: ['', 'circle-check'] };
const toneIcon = (tone, html = '', size = 13) => { const [cls, name] = TONE[tone] || TONE.off; return `<span class="gh-tone gh-tone-${tone} ${cls}" style="display:inline-flex;flex:none${tone === 'accent' ? ';color:var(--accent)' : ''}">${html || ic(name, size)}</span>`; };
// A state badge: a small colored dot and the word ("Open", "Merged", "Failed"…).
const dot = (tone) => `<span class="gh-tone gh-tone-${tone} ${(TONE[tone] || TONE.off)[0]}" style="display:inline-flex;flex:none${tone === 'accent' ? ';color:var(--accent)' : ''}"><span style="width:6px;height:6px;border-radius:50%;background:currentColor"></span></span>`;
const badge = (esc, text, tone = '') => `<span class="cust-badge gh-badge${tone ? ` gh-${tone}` : ''}" style="gap:var(--gap-5)">${tone ? dot(tone) : ''}${esc(text)}</span>`;
const FAIL = new Set(['failure', 'error', 'cancelled', 'timed_out', 'action_required', 'startup_failure', 'stale']);
const PASS = new Set(['success', 'completed', 'neutral', 'skipped']);
const checkTone = (state) => { const v = String(state || '').toLowerCase(); return FAIL.has(v) ? 'bad' : PASS.has(v) ? 'ok' : 'wait'; };
// "3 passing · 1 failing · 0 pending" before the checks themselves (public/checks.js counts them the same way).
const checkSummary = (esc, T, checks) => { const c = prCheckCounts(checks); return `<span class="checks-sum gh-sum"><span class="${c.passed ? 'ok' : ''}">${esc(T('{0} passing', c.passed))}</span><span class="sep">·</span><span class="${c.failed ? 'bad' : ''}">${esc(T('{0} failing', c.failed))}</span><span class="sep">·</span><span>${esc(T('{0} pending', c.pending))}</span></span>`; };
const UNMERGED = new Set(['DD', 'AU', 'UD', 'UA', 'DU', 'AA', 'UU']);
// A translated sentence with HTML put in where {0}, {1}… were: T('Merge {0} into {1}', MARK(0), MARK(1)).
const MARK = (i) => `⟦${i}⟧`;
const fill = (esc, text, ...html) => esc(text).replace(/⟦(\d+)⟧/g, (m, i) => (Number(i) < html.length ? html[Number(i)] : m));
const openSafeUrl = (u) => { try { const parsed = new URL(String(u || '')); if (/^https?:$/i.test(parsed.protocol)) window.open(parsed.href, '_blank', 'noopener'); } catch { /* ignore invalid url */ } };
const clip = (s, n) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
function ago(when) {
  const t = typeof when === 'number' ? when : Date.parse(when || '');
  if (!t) return '';
  const sec = Math.round((t - Date.now()) / 1000); const a = Math.abs(sec);
  const [v, unit] = a < 60 ? [sec, 'second'] : a < 3600 ? [sec / 60, 'minute'] : a < 86400 ? [sec / 3600, 'hour'] : a < 2592000 ? [sec / 86400, 'day'] : a < 31536000 ? [sec / 2592000, 'month'] : [sec / 31536000, 'year'];
  try { return new Intl.RelativeTimeFormat(document.documentElement.lang || undefined, { numeric: 'auto' }).format(Math.round(v), unit); } catch { return new Date(t).toLocaleString(dateLocale()); }
}
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch {
    const ta = document.createElement('textarea'); ta.value = text; ta.style.cssText = 'position:fixed;opacity:0;pointer-events:none';
    document.body.append(ta); ta.select();
    let ok = false; try { ok = document.execCommand('copy'); } catch { /* no clipboard */ }
    ta.remove(); return ok;
  }
}
const gget = (ctx, op, params = {}) => ctx.api(`/api/git/${op}?workspace=${enc(ctx.ws || '')}${Object.entries(params).filter(([, v]) => v !== '' && v != null).map(([k, v]) => `&${k}=${enc(v)}`).join('')}`).catch((e) => ({ error: e.message }));
const gpost = (ctx, op, body = {}) => ctx.api(`/api/git/${op}`, { method: 'POST', body: JSON.stringify({ workspace: ctx.ws, ...body }) }).catch((e) => ({ error: e.message }));
const errHtml = (esc, msg) => `<div class="err" style="margin:6px 0;font-size:12.5px">${esc(msg)}</div>`;
const mdOf = (ctx) => ctx.md || ((t) => ctx.esc(t).replace(/\n/g, '<br>'));

// ---- diffs
// "@@ -a,b +c,d @@" -> [a, c]
const starts = (head) => { const m = /@@ -(\d+)(?:,\d+)? \+(\d+)/.exec(head); return m ? [Number(m[1]), Number(m[2])] : [1, 1]; };
// opts (optional): rows carry data-side (L: the old file, R: the new one) and data-ln, so a line can get a comment;
// opts.after(side, line) is HTML put right under that line (its comments).
export function unifiedHtml(hunk, esc, opts = null) {
  let [o, n] = starts(hunk.head);
  return hunk.lines.map((l) => {
    const t = l[0]; const text = esc(l.slice(1));
    if (t === '\\') return `<div class="gd-row gd-meta"><span></span><span></span><span>${esc(l)}</span></div>`;
    const side = t === '-' ? 'L' : 'R'; const ln = t === '-' ? o : n;
    const at = opts ? ` data-side="${side}" data-ln="${ln}"` : '';
    const row = `<div class="gd-row ${t === '+' ? 'gd-add' : t === '-' ? 'gd-del' : ''}"${at}><span>${t === '+' ? '' : o}</span><span>${t === '-' ? '' : n}</span><span>${t === ' ' ? ' ' : t}${text}</span></div>`;
    const after = opts?.after ? opts.after(side, ln) : '';
    if (t !== '+') o++; if (t !== '-') n++;
    return row + after;
  }).join('');
}
// Side by side: what was on the left, what is now on the right; removed and added lines paired up.
export function sideBySideHtml(hunk, esc, opts = null) {
  let [o, n] = starts(hunk.head);
  const rows = []; let dels = []; let adds = [];
  const flush = () => { for (let i = 0; i < Math.max(dels.length, adds.length); i++) rows.push([dels[i] || null, adds[i] || null]); dels = []; adds = []; };
  for (const l of hunk.lines) {
    const t = l[0]; const text = l.slice(1);
    if (t === '-') dels.push({ n: o++, text, k: 'del' });
    else if (t === '+') adds.push({ n: n++, text, k: 'add' });
    else if (t === ' ') { flush(); rows.push([{ n: o++, text, k: '' }, { n: n++, text, k: '' }]); }
  }
  flush();
  const cell = (c, at = '') => (c ? `<span class="gs-n"${at}>${c.n}</span><span class="gs-t ${c.k ? `gd-${c.k}` : ''}"${at}>${esc(c.text) || ' '}</span>` : '<span class="gs-n"></span><span class="gs-t gs-empty"></span>');
  return rows.map(([a, b]) => {
    if (!opts) return `<div class="gs-row">${cell(a)}${cell(b)}</div>`;
    // An unchanged line is one line: either half of it stands for the new file's line.
    const la = a ? (a.k === 'del' || !b ? ['L', a.n] : ['R', b.n]) : null;
    const lb = b ? ['R', b.n] : null;
    const attr = (x) => (x ? ` data-side="${x[0]}" data-ln="${x[1]}"` : '');
    const marks = [la, lb].filter(Boolean).filter((x, i, all) => all.findIndex((y) => y[0] === x[0] && y[1] === x[1]) === i);
    return `<div class="gs-row">${cell(a, attr(la))}${cell(b, attr(lb))}</div>${opts.after ? marks.map(([s, l]) => opts.after(s, l)).join('') : ''}`;
  }).join('');
}
const hunkHtml = (h, sbs, esc, opts = null) => (sbs ? `<div class="gs">${sideBySideHtml(h, esc, opts)}</div>` : `<div class="gd">${unifiedHtml(h, esc, opts)}</div>`);
const parsePatch = (patch) => {
  const hunks = []; let cur = null;
  for (const l of String(patch || '').split('\n')) { if (l.startsWith('@@')) { cur = { head: l, lines: [] }; hunks.push(cur); } else if (cur && /^[ +\-\\]/.test(l)) cur.lines.push(l); }
  return hunks;
};
// The code on a commentable row or cell.
const lineText = (el) => {
  if (el.classList.contains('gd-row')) return (el.children[2]?.textContent || '').slice(1);
  const t = el.classList.contains('gs-n') ? el.nextElementSibling : el;
  const s = t?.textContent || ''; return s === ' ' ? '' : s;
};
// One small "+" that follows the mouse over the lines of the diffs in scope; onPick(element with data-ln).
function linePlus(scope, title, onPick) {
  if (!scope) return;
  scope.__gpPlus?.();
  let btn = null; let cur = null;
  const hide = () => { if (btn) btn.style.display = 'none'; };
  const over = (e) => {
    const t = e.target.closest?.('[data-ln]');
    if (!t || !scope.contains(t)) return;
    const hunk = t.closest('.g-hunk'); const row = t.closest('.gd-row, .gs-row');
    if (!hunk || !row) return;
    if (!btn) {
      btn = document.createElement('button');
      btn.type = 'button'; btn.tabIndex = -1; btn.className = 'aux-mini primary g-line-add'; btn.title = title; btn.setAttribute('aria-label', title);
      btn.innerHTML = ic('plus', 12);
      btn.style.cssText = 'position:absolute;z-index:2;width:18px;height:16px;min-height:0;padding:0;border-radius:5px;display:none;align-items:center;justify-content:center;background:var(--accent);border-color:var(--accent);color:#fff';
      btn.onmousedown = (ev) => ev.preventDefault();
      btn.onclick = (ev) => { ev.preventDefault(); ev.stopPropagation(); const pick = cur; hide(); if (pick?.isConnected) onPick(pick); };
    }
    if (btn.parentNode !== hunk) { if (getComputedStyle(hunk).position === 'static') hunk.style.position = 'relative'; hunk.append(btn); }
    cur = t;
    const hr = hunk.getBoundingClientRect(); const rr = row.getBoundingClientRect();
    const cell = t.classList.contains('gs-t') ? t.previousElementSibling : t.classList.contains('gs-n') ? t : null;
    const left = (cell ? cell.getBoundingClientRect().left : rr.left) - hr.left;
    btn.style.top = `${Math.round(rr.top - hr.top + (rr.height - 16) / 2)}px`;
    btn.style.left = `${Math.max(0, Math.round(left) + 1)}px`;
    btn.style.display = 'inline-flex';
  };
  const leave = () => hide();
  // With the keyboard: each part of a diff is one stop for Tab, ↑ ↓ go over its lines (← → to the other side), and
  // Enter is the "+", which shows on the line that has the focus.
  const linesOf = (hunk, side = '') => [...hunk.querySelectorAll('.gd-row[data-ln], .gs-t[data-ln]')].filter((l) => !side || l.parentElement.children[side === 'left' ? 1 : 3] === l);
  scope.querySelectorAll('.g-hunk').forEach((h) => linesOf(h).forEach((l, i) => { l.tabIndex = i ? -1 : 0; }));
  const out = (e) => { if (e.relatedTarget !== btn) hide(); };
  const key = (e) => {
    const t = e.target; if (!t.matches?.('[data-ln]') || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); hide(); onPick(t); return; }
    const split = t.matches('.gs-t'); const side = split ? (t.parentElement.children[1] === t ? 'left' : 'right') : '';
    const list = linesOf(t.closest('.g-hunk'), side); const i = list.indexOf(t);
    const to = e.key === 'ArrowDown' ? list[i + 1] : e.key === 'ArrowUp' ? list[i - 1]
      : split && e.key === (side === 'left' ? 'ArrowRight' : 'ArrowLeft') ? t.parentElement.children[side === 'left' ? 3 : 1] : null;
    if (!['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    e.preventDefault(); e.stopPropagation();
    if (!to?.matches('[data-ln]')) return;
    t.tabIndex = -1; to.tabIndex = 0; to.focus({ preventScroll: true }); to.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  };
  const all = { mouseover: over, mouseleave: leave, focusin: over, focusout: out, keydown: key };
  for (const [k, fn] of Object.entries(all)) scope.addEventListener(k, fn);
  scope.__gpPlus = () => { for (const [k, fn] of Object.entries(all)) scope.removeEventListener(k, fn); btn?.remove(); };
}
// A note box right under a diff line (one at a time).
function lineEditor(ctx, target, { placeholder, okText, value = '', onOk, onCancel }) {
  const { esc, T } = ctx;
  const row = target.closest('.gd-row, .gs-row'); if (!row) return null;
  document.querySelectorAll('.g-line-edit').forEach((x) => x.remove());
  let at = row; while (at.nextElementSibling?.classList.contains('g-line-note')) at = at.nextElementSibling;
  const ed = document.createElement('div');
  ed.className = 'g-commit g-line-edit';
  ed.style.cssText = 'position:sticky;left:0;padding:0 8px 8px;border-top:1px dashed var(--line);font-family:var(--font);font-size:12.5px;white-space:normal';
  ed.innerHTML = `<textarea rows="3" class="notranslate" placeholder="${esc(placeholder)}">${esc(value)}</textarea><div class="aux-actions"><button type="button" class="aux-mini primary" data-le="ok">${esc(okText)}</button><button type="button" class="aux-mini" data-le="cancel">${esc(T('Cancel'))}</button></div>`;
  at.after(ed);
  const ta = ed.querySelector('textarea');
  const ok = () => { const v = ta.value.trim(); if (!v) { ta.focus(); return; } ed.remove(); onOk(v); };
  const cancel = () => { ed.remove(); onCancel?.(); target.focus?.({ preventScroll: true }); };
  ed.querySelector('[data-le=ok]').onclick = ok;
  ed.querySelector('[data-le=cancel]').onclick = cancel;
  ta.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); ok(); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cancel(); }
  });
  // After the modal's own first focus (openModal focuses after 30 ms).
  cursorLater(() => { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }, 60);
  return ed;
}
const localNoteHtml = (esc, T, c) => `<div class="g-note g-line-note" data-cid="${c.id}" style="position:sticky;left:0;display:flex;gap:var(--gap-6);align-items:flex-start;font-family:var(--font)">${ic('note')}<span class="notranslate" style="flex:1;min-width:0">${esc(c.note)}</span><button type="button" class="g-open" data-cdel="${c.id}" title="${esc(T('Delete This Comment'))}" aria-label="${esc(T('Delete This Comment'))}">${ic('x')}</button></div>`;

// What has the keyboard in the pane, as places to look for it once the pane is drawn again (the first one that is there
// gets it): the same thing, or what took its place (Stage All becomes Unstage All, a staged file's Stage its Unstage).
function focusIn(box) {
  const a = box.contains(document.activeElement) ? document.activeElement : null; if (!a) return null;
  const turned = { 'g-stage-all': '#g-unstage-all', 'g-unstage-all': '#g-stage-all', 'g-commit': '#g-msg', 'g-commit-push': '#g-msg' }[a.id];
  const file = a.closest('.g-file'); const row = file && `.g-file[data-file="${CSS.escape(file.dataset.file)}"]`;
  const g = { stage: 'unstage', unstage: 'stage' }[a.dataset.g] || 'open';
  return { at: [a.id && `#${a.id}`, turned, row && `${row} [data-g="${g}"]`, row && `${row} [data-g="open"]`, '#g-branch'].filter(Boolean), caret: a.id === 'g-msg' ? [a.selectionStart, a.selectionEnd] : null };
}

// ---- the Git section of the Files pane
export async function renderGit(box, ctx) {
  const { ws, api, esc, T } = ctx;
  const u = uiOf(ws);
  const q = (o) => `workspace=${enc(ws)}${Object.entries(o || {}).map(([k, v]) => `&${k}=${enc(v)}`).join('')}`;
  const post = (op, body) => api(`/api/git/${op}`, { method: 'POST', body: JSON.stringify({ workspace: ws, ...body }) });
  const [st, cf] = await Promise.all([
    api(`/api/git/status?${q()}`).catch(() => ({ isRepo: false })),
    api(`/api/git/conflicts?${q()}`).catch(() => ({ conflicts: [] })),
  ]);
  if (!st.isRepo) { box.innerHTML = ''; return st; }
  const files = st.files || [];
  const conflicted = [...new Set([...(cf?.conflicts || []), ...files.filter((f) => UNMERGED.has(`${f.x}${f.y}`)).map((f) => f.path)])];
  const inConflict = new Set(conflicted);
  const staged = files.filter((f) => f.staged && !inConflict.has(f.path));
  const changes = files.filter((f) => f.unstaged || f.untracked || inConflict.has(f.path));
  const keyOf = (f, isStaged) => `${isStaged ? 's' : 'w'}:${f.path}`;
  // The diffs of the files that are open.
  await Promise.all([...staged.map((f) => [f, true]), ...changes.map((f) => [f, false])].filter(([f, s]) => u.open.has(keyOf(f, s))).map(async ([f, s]) => {
    u.diffs.set(keyOf(f, s), await api(`/api/git/diff?${q({ file: f.path, staged: s, untracked: !s && f.untracked })}`).catch((e) => ({ error: e.message })));
  }));
  if (!box.isConnected) return st;
  const fileRow = (f, isStaged) => {
    const k = keyOf(f, isStaged); const open = u.open.has(k); const d = u.diffs.get(k);
    const view = isStaged ? 's' : 'w';
    const notes = u.comments.filter((c) => c.file === f.path && c.view === view);
    const shown = new Set();
    const opts = { after: (side, ln) => notes.filter((c) => c.side === side && c.line === ln).map((c) => { shown.add(c.id); return localNoteHtml(esc, T, c); }).join('') };
    const btns = isStaged
      ? `<button class="aux-mini" data-g="unstage">${esc(T('Unstage'))}</button>`
      : `<button class="aux-mini" data-g="stage">${esc(T('Stage'))}</button><button class="aux-mini danger" data-g="discard">${esc(T('Discard'))}</button>`;
    let parts = '';
    if (open && d && !d.error) {
      parts = d.binary ? `<div class="muted" style="font-size:12px">${esc(T('A binary file: no line changes to show.'))}</div>` : d.hunks.map((h, i) => `<div class="g-hunk" data-i="${i}"><div class="g-hunk-head"><span class="mono">${esc(h.head.replace(/^(@@[^@]*@@).*/, '$1'))}</span>${f.untracked || inConflict.has(f.path) ? '' : isStaged ? `<button class="aux-mini" data-h="unstage">${esc(T('Unstage Part'))}</button>` : `<button class="aux-mini" data-h="stage">${esc(T('Stage Part'))}</button><button class="aux-mini danger" data-h="discard">${esc(T('Discard Part'))}</button>`}</div>${hunkHtml(h, u.sbs, esc, opts)}</div>`).join('');
      // Notes whose line is no longer in the diff stay listed under the file.
      const lost = notes.filter((c) => !shown.has(c.id));
      if (lost.length) parts += lost.map((c) => `<div class="g-note g-line-note" style="display:flex;gap:var(--gap-6);align-items:flex-start"><span class="mono notranslate muted">:${c.line}</span><span class="notranslate" style="flex:1;min-width:0">${esc(c.note)}</span><button type="button" class="g-open" data-cdel="${c.id}" title="${esc(T('Delete This Comment'))}" aria-label="${esc(T('Delete This Comment'))}">${ic('x')}</button></div>`).join('');
    } else if (open && d?.error) parts = `<div class="err">${esc(d.error)}</div>`;
    return `<div class="g-file" data-file="${esc(f.path)}" data-staged="${isStaged ? 1 : ''}" data-untracked="${f.untracked ? 1 : ''}">
      <div class="g-file-row"><button class="g-open" data-g="open" title="${esc(T('Show the Changes'))}">${open ? '▾' : '▸'}</button><span class="mono g-path notranslate">${esc(f.path)}${f.from ? ` <span class="muted">← ${esc(f.from)}</span>` : ''}</span>${notes.length ? `<span class="cust-badge g-note-count" title="${esc(T('Review Comments'))}" style="gap:var(--gap-3)">${ic('note')}${notes.length}</span>` : ''}${inConflict.has(f.path) ? `<span class="cust-badge g-conflict-badge" style="color:var(--bad)">${esc(Tl('conflict'))}</span>` : `<span class="cust-badge">${esc(isStaged ? f.x : f.untracked ? '?' : f.y)}</span>`}${btns}</div>${parts}</div>`;
  };
  const n = u.comments.length;
  const reviewBar = n ? `<div class="aux-card g-review-bar" style="flex-direction:row;align-items:center;gap:8px;padding:7px 10px;margin:2px 0 6px">${ic('note', 14)}<span style="flex:1;min-width:0;font-weight:600">${esc(n === 1 ? T('1 review comment') : T('{0} review comments', n))}</span><button class="aux-mini primary" id="g-rv-send" style="gap:var(--gap-5)">${ic('sparkles')}${esc(T('Send to AI'))}</button><button class="aux-mini" id="g-rv-clear">${esc(T('Clear'))}</button></div>` : '';
  const conflictBar = conflicted.length ? `<div class="aux-card g-conflict-bar" style="margin:2px 0 6px;border-color:color-mix(in srgb, var(--bad) 45%, var(--line-2))">
      <div class="aux-card-head" style="justify-content:flex-start;gap:var(--gap-7)">${toneIcon('bad', ic('alert', 14))}<span>${esc(conflicted.length === 1 ? T('Merge Conflict in 1 File') : T('Merge Conflicts in {0} Files', conflicted.length))}</span></div>
      <div class="g-conflict-files">${conflicted.map((f) => `<div class="mono notranslate" style="font-size:11.5px;overflow-wrap:anywhere">${esc(f)}</div>`).join('')}</div>
      <div class="aux-actions"><button class="aux-mini primary" id="g-cf-ai" style="gap:var(--gap-5)">${ic('sparkles')}${esc(T('Ask AI to Resolve'))}</button><button class="aux-mini danger" id="g-cf-abort">${esc(T('Abort Merge'))}</button></div></div>` : '';
  box.innerHTML = `<div class="g-head">
      <button class="aux-mini g-branch-btn" id="g-branch" title="${esc(T('Switch Branch'))}" style="gap:var(--gap-5);max-width:100%">${ICON.branch()}<span class="mono notranslate" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(st.branch || '?')}</span>${st.upstream ? `<span class="muted g-track" title="${esc(st.upstream)}" style="font-weight:500">↑${st.ahead} ↓${st.behind}</span>` : ''}${ic('chev')}</button>
      <span style="flex:1"></span><button class="aux-mini" id="g-pull">${esc(T('Pull'))}</button><button class="aux-mini" id="g-push">${esc(T('Push'))}</button><button class="aux-mini" id="g-stash">${esc(T('Stash'))}</button>${st.github ? `<button class="aux-mini" id="g-gh" title="${esc(`${st.github.owner}/${st.github.repo}`)}" style="gap:var(--gap-5)">${ICON.pr()}${esc(T('GitHub'))}</button>` : ''}</div>
    ${conflictBar}${reviewBar}
    <label class="check" style="font-size:12px;margin:4px 0"><input type="checkbox" id="g-sbs" ${u.sbs ? 'checked' : ''}> <span>${esc(T('Side by Side'))}</span></label>
    <div class="group-label g-group"><span>${esc(T('Staged ({0})', staged.length))}</span>${staged.length ? `<button class="aux-mini" id="g-unstage-all">${esc(T('Unstage All'))}</button>` : ''}</div>${staged.map((f) => fileRow(f, true)).join('') || `<div class="muted" style="font-size:12px">${esc(T('Nothing staged'))}</div>`}
    <div class="group-label g-group"><span>${esc(T('Changes ({0})', changes.length))}</span>${changes.some((f) => !inConflict.has(f.path)) ? `<button class="aux-mini" id="g-stage-all">${esc(T('Stage All'))}</button>` : ''}</div>${changes.map((f) => fileRow(f, false)).join('') || `<div class="muted" style="font-size:12px">${esc(T('Clean working tree'))}</div>`}
    <div class="g-commit"><textarea id="g-msg" rows="3" class="notranslate" placeholder="${esc(T('Commit Message'))}">${esc(u.msg)}</textarea>
      <div class="aux-actions"><button class="aux-mini" id="g-ai" ${staged.length ? '' : 'disabled'}>${esc(T('Write with AI'))}</button><button class="aux-mini primary" id="g-commit" title="${esc(T('Commit the Staged Files (Ctrl+Enter)'))}" ${staged.length ? '' : 'disabled'}>${esc(T('Commit ({0})', staged.length))}</button><button class="aux-mini" id="g-commit-push" ${staged.length ? '' : 'disabled'}>${esc(T('Commit & Push'))}</button></div></div>
    <details class="g-log"><summary class="group-label" style="cursor:pointer">${esc(T('Recent Commits'))}</summary><div id="g-log-list" class="muted" style="font-size:12px">…</div></details>`;
  if (u.back && !u.busy) {
    const { at, caret } = u.back; u.back = null;
    const to = at.map((s) => box.querySelector(s)).find((x) => x && !x.disabled);
    if (!document.activeElement || document.activeElement === document.body) to?.focus({ preventScroll: true });
    if (caret && to?.id === 'g-msg') to.setSelectionRange(...caret);
  }
  const refresh = () => { u.back ||= focusIn(box); ctx.rerender(); };
  // One thing at a time: while Git works, the pane's buttons wait, so a second click never commits or pushes twice.
  // (u.busy is the folder's, so a pane drawn again meanwhile waits too.)
  const wait = (on) => {
    u.busy = on; box.classList.toggle('g-busy', on);
    if (on) box.querySelectorAll('button:not([data-g=open])').forEach((b) => { b.disabled = true; });
  };
  if (u.busy) wait(true);
  const act = async (fn, ok) => {
    if (u.busy) return;
    u.back = focusIn(box);
    wait(true);
    try {
      const r = await fn();
      if (r?.code === 'GH_CLI_SETUP_REQUIRED') {
        openGhSetupModal(ctx, r.ghSetup || null, { onDone: () => refresh() });
        return;
      }
      if (r?.error) throw new Error(r.error);
      if (ok) ctx.toast(ok);
    } catch (e) { ctx.toast(e.message, true); } finally { wait(false); refresh(); }
  };
  const pushConfirmed = async () => ctx.confirmDialog(T('Push {0}?', st.branch), T('Your commits on {0} go to the remote repository, where others can see them.', st.branch), T('Push'));
  box.querySelector('#g-sbs').onchange = (e) => { u.sbs = e.target.checked; refresh(); };
  box.querySelector('#g-msg').oninput = (e) => { u.msg = e.target.value; };
  box.querySelector('#g-msg').onkeydown = (e) => {
    if (e.key !== 'Enter' || !(e.ctrlKey || e.metaKey) || e.isComposing) return;
    e.preventDefault(); e.stopPropagation();
    if (!staged.length) ctx.toast(T('Nothing staged'), true);
    else box.querySelector('#g-commit').click(); // (does nothing while it waits)
  };
  if (box.querySelector('#g-stage-all')) box.querySelector('#g-stage-all').onclick = () => act(() => post('stage-all', {}));
  if (box.querySelector('#g-unstage-all')) box.querySelector('#g-unstage-all').onclick = () => act(() => post('unstage-all', {}));
  box.querySelectorAll('.g-file').forEach((row) => {
    const file = row.dataset.file; const isStaged = !!row.dataset.staged; const untracked = !!row.dataset.untracked;
    row.querySelectorAll('[data-g]').forEach((b) => b.onclick = async () => {
      const g = b.dataset.g;
      if (g === 'open') { const k = `${isStaged ? 's' : 'w'}:${file}`; if (u.open.has(k)) u.open.delete(k); else u.open.add(k); return refresh(); }
      if (g === 'stage') return act(() => post('stage', { file }));
      if (g === 'unstage') return act(() => post('unstage', { file }));
      if (g === 'discard') {
        if (!(await ctx.confirmDialog(T('Discard the changes to {0}?', file), untracked ? T('The new file is deleted. This can’t be undone.') : T('The file goes back to its last committed state. This can’t be undone.'), T('Discard')))) return;
        return act(() => post('discard', { file, untracked }));
      }
    });
    row.querySelectorAll('[data-h]').forEach((b) => b.onclick = async () => {
      const action = b.dataset.h; const index = Number(b.closest('.g-hunk').dataset.i);
      if (action === 'discard' && !(await ctx.confirmDialog(T('Discard this part?'), T('These lines go back to how they were committed. This can’t be undone.'), T('Discard')))) return;
      return act(() => post('hunk', { file, index, action }));
    });
  });
  // Review notes on diff lines: a "+" on the line, the note under it, and all of them to the AI at once.
  linePlus(box, T('Add a Review Comment'), (t) => {
    const fileEl = t.closest('.g-file'); if (!fileEl) return;
    const file = fileEl.dataset.file; const view = fileEl.dataset.staged ? 's' : 'w';
    const side = t.dataset.side; const line = Number(t.dataset.ln); const code = lineText(t);
    lineEditor(ctx, t, { placeholder: T('What should the AI change on this line?'), okText: T('Add Comment'), onOk: (note) => { u.comments.push({ id: ++noteSeq, file, view, side, line, code, note }); refresh(); } });
  });
  box.querySelectorAll('[data-cdel]').forEach((b) => b.onclick = () => { u.comments = u.comments.filter((c) => c.id !== Number(b.dataset.cdel)); refresh(); });
  const sendBtn = box.querySelector('#g-rv-send');
  if (sendBtn) sendBtn.onclick = () => {
    const list = [...u.comments].sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line);
    const text = [T('Please address these review comments on my uncommitted changes:'), '', ...list.flatMap((c, i) => [
      `${i + 1}. ${c.file}:${c.line}${c.side === 'L' ? inBrackets(T('removed line')) : ''}${c.view === 's' ? inBrackets(T('staged')) : ''}`,
      ...(c.code.trim() ? [`   > ${c.code}`] : []),
      `   ${c.note.replace(/\n/g, '\n   ')}`,
      '',
    ])].join('\n').trim();
    if (text.length > 8000 && ctx.attachText) { ctx.attachText('review-comments.md', text); ctx.setInput(T('Address the review comments in the attached file.')); }
    else ctx.setInput(text);
    u.comments = []; refresh();
  };
  const clearBtn = box.querySelector('#g-rv-clear');
  if (clearBtn) clearBtn.onclick = () => { u.comments = []; refresh(); };
  // Merge conflicts.
  const cfAi = box.querySelector('#g-cf-ai');
  if (cfAi) cfAi.onclick = () => ctx.setInput([T('Resolve the merge conflicts in these files. Keep what both sides meant, remove every conflict marker, make sure the code still works, then stage the resolved files:'), ...conflicted.map((f) => `- ${f}`)].join('\n'));
  const cfAbort = box.querySelector('#g-cf-abort');
  if (cfAbort) cfAbort.onclick = async () => {
    if (!(await ctx.confirmDialog(T('Abort the merge?'), T('Your branch goes back to how it was before the merge started. Conflicts you already resolved are lost.'), T('Abort Merge')))) return;
    act(() => post('abort-merge', {}), T('Merge aborted'));
  };
  // Commit, commit & push, pull, push.
  box.querySelector('#g-ai').onclick = async () => {
    const btn = box.querySelector('#g-ai');
    btn.disabled = true;
    ctx.toast(T('Writing a commit message…'));
    const r = await post('message', {}).catch((e) => ({ error: e.message }));
    if (box.isConnected && !u.busy) btn.disabled = false;
    if (r.error) { ctx.toast(r.error, true); return; }
    u.msg = r.message; if (box.isConnected) box.querySelector('#g-msg').value = r.message;
  };
  const commitNow = async () => { const r = await post('commit', { message: box.querySelector('#g-msg').value }); if (!r.error) u.msg = ''; return r; };
  box.querySelector('#g-commit').onclick = () => act(commitNow, T('Committed'));
  // (the buttons wait through the whole of it, the question included)
  box.querySelector('#g-commit-push').onclick = () => act(async () => {
    const r = await commitNow();
    if (r?.error) return r;
    ctx.toast(T('Committed'));
    if (!(await pushConfirmed())) return null;
    const p = await post('push', {});
    if (p && !p.error && !p.code) ctx.toast(T('Pushed'));
    return p;
  });
  box.querySelector('#g-pull').onclick = () => act(() => post('pull', {}), T('Pulled'));
  box.querySelector('#g-push').onclick = async () => {
    if (!(await pushConfirmed())) return;
    act(() => post('push', {}), T('Pushed'));
  };
  box.querySelector('#g-branch').onclick = () => openBranches(ctx, st);
  box.querySelector('#g-stash').onclick = () => openStashes(ctx, st);
  const ghBtn = box.querySelector('#g-gh');
  if (ghBtn) ghBtn.onclick = () => openGitHubModal(ctx, 'prs');
  box.querySelector('.g-log').ontoggle = async (e) => {
    if (!e.target.open) return;
    const r = await api(`/api/git/log?${q({ n: 15 })}`).catch(() => ({ commits: [] }));
    if (!box.isConnected) return;
    box.querySelector('#g-log-list').innerHTML = (r.commits || []).map((c) => `<div><span class="mono notranslate">${esc(c.hash)}</span> <span class="notranslate">${esc(c.subject)}</span> <span class="muted">· <span class="notranslate">${esc(c.author)}</span>, ${esc(c.at ? ago(c.at) : c.when)}</span></div>`).join('') || esc(T('No commits yet'));
  };
  return st;
}

// ---- branches
// (also the project panel's branch row, public/projectpanel.js)
export async function openBranches(ctx, st) {
  const still = windowTurn();
  const { esc, T } = ctx;
  const r = await gget(ctx, 'branches');
  const cur = r.current || st.branch || '';
  const def = r.defaultBranch || '';
  const local = r.local || [];
  const localNames = new Set(local.map((b) => b.name));
  const remote = (r.remote || []).filter((b) => !localNames.has(b)).map((name) => ({ name, remote: true }));
  const dirty = (st.files || []).length > 0;
  const again = () => openBranches(ctx, st);
  const done = () => { ctx.closeModal(); ctx.rerender?.(); };
  const row = (b) => `<div class="aux-card g-br-row" data-name="${esc(b.name)}" style="flex-direction:row;align-items:center;gap:8px;padding:7px 10px">
      ${b.current ? toneIcon('ok', ic('tick', 14)) : `<span class="muted" style="display:inline-flex">${ICON.branch(14)}</span>`}
      <div style="flex:1;min-width:0"><div style="display:flex;gap:var(--gap-6);align-items:center;flex-wrap:wrap"><span class="mono notranslate" style="font-size:12px;overflow-wrap:anywhere">${esc(b.name)}</span>${b.current ? badge(esc, Tl('current')) : ''}${b.name === def ? badge(esc, Tl('default')) : ''}${b.remote ? badge(esc, Tl('origin only')) : ''}</div>
      ${b.upstream || b.when ? `<div class="muted" style="font-size:11.5px">${[b.upstream ? `<span class="mono notranslate">${esc(b.upstream)}</span>` : '', b.at ? esc(ago(b.at)) : b.when ? esc(b.when) : ''].filter(Boolean).join(' · ')}</div>` : ''}</div>
      <button type="button" class="icon-btn" data-bx="copy" title="${esc(T('Copy Branch Name'))}" aria-label="${esc(T('Copy Branch Name'))}">${ic('copy', 14)}</button>
      ${b.current ? '' : `<button type="button" class="aux-mini" data-bx="switch">${esc(T('Switch'))}</button>`}
      ${!b.current && !b.remote ? `<button type="button" class="aux-mini danger" data-bx="delete">${esc(T('Delete'))}</button>` : ''}</div>`;
  const tool = 'display:inline-flex;align-items:center;gap:var(--gap-6)';
  if (!still()) return;
  ctx.openModal(`<h2>${esc(T('Branches'))}</h2>
    <p class="sub">${fill(esc, T('You are on {0}.', MARK(0)), `<b class="mono notranslate">${esc(cur || '?')}</b>`)}${def ? ` ${fill(esc, T('The default branch is {0}.', MARK(0)), `<span class="mono notranslate">${esc(def)}</span>`)}` : ''}</p>
    ${r.error ? errHtml(esc, r.error) : ''}
    <div class="aux-actions" style="margin:0 0 10px">
      <button type="button" class="btn small" data-bm="copy" style="${tool}" ${cur ? '' : 'disabled'}>${ic('copy')}${esc(T('Copy Branch Name'))}</button>
      <button type="button" class="btn small" data-bm="new" style="${tool}">${ic('plus')}${esc(T('New Branch…'))}</button>
      ${def && cur && cur !== def ? `<button type="button" class="btn small" data-bm="merge" style="${tool}">${ICON.merge()}<span>${fill(esc, T('Merge {0} into {1}', MARK(0), MARK(1)), `<span class="mono notranslate">${esc(def)}</span>`, `<span class="mono notranslate">${esc(cur)}</span>`)}</span></button>` : ''}
    </div>
    <div class="field" style="margin-bottom:8px"><input type="text" id="gb-q" class="notranslate" placeholder="${esc(T('Filter Branches'))}" spellcheck="false" autocomplete="off"></div>
    <div class="g-br-list" style="max-height:50vh;overflow-y:auto;display:flex;flex-direction:column;gap:var(--gap-5)">
      <div class="group-label">${esc(T('Local Branches ({0})', local.length))}</div>${local.map(row).join('') || `<div class="muted" style="font-size:12px">${esc(T('No local branches yet'))}</div>`}
      ${remote.length ? `<div class="group-label">${esc(T('Only on origin ({0})', remote.length))}</div>${remote.map(row).join('')}` : ''}
      <div class="muted g-br-none" style="font-size:12px" hidden>${esc(T('No matching branches'))}</div>
    </div>
    <div class="modal-actions"><button type="button" class="btn" data-bm="close">${esc(T('Close'))}</button></div>`, (el) => {
    el.querySelector('[data-bm=close]').onclick = () => ctx.closeModal();
    const copy = async (name) => { const ok = await copyText(name); ctx.toast(ok ? T('Copied {0}', name) : T('Couldn’t copy'), !ok); };
    el.querySelector('[data-bm=copy]').onclick = () => copy(cur);
    const filter = el.querySelector('#gb-q'); const none = el.querySelector('.g-br-none');
    filter.oninput = () => { const v = filter.value.trim().toLowerCase(); el.querySelectorAll('.g-br-row').forEach((x) => { x.style.display = !v || x.dataset.name.toLowerCase().includes(v) ? '' : 'none'; }); none.hidden = [...el.querySelectorAll('.g-br-row')].some((x) => x.style.display !== 'none'); };
    el.querySelector('[data-bm=new]').onclick = async () => {
      const v = await ctx.formDialog(T('New Branch'), [
        { key: 'branch', label: T('Branch Name'), required: true, placeholder: 'feature/…' },
        { key: 'base', label: T('Start From'), value: '', options: [['', T('Where You Are Now ({0})', cur || '?')], ...local.filter((b) => !b.current).map((b) => [b.name, b.name])] },
      ], T('Create'));
      if (!v) return again();
      const res = await gpost(ctx, 'create-branch', { branch: v.branch.trim(), base: v.base });
      if (res.error) { ctx.toast(res.error, true); return again(); }
      ctx.toast(T('Created and switched to {0}', res.branch)); done();
    };
    const mergeBtn = el.querySelector('[data-bm=merge]');
    if (mergeBtn) mergeBtn.onclick = async () => {
      if (!(await ctx.confirmDialog(T('Merge {0} into {1}?', def, cur), T('The latest {0} from origin is merged into {1}. Lines both sides changed are left as conflicts for you to resolve.', def, cur), T('Merge')))) return again();
      ctx.toast(T('Merging {0}…', def));
      const res = await gpost(ctx, 'merge-base', { base: def });
      if (res.error) ctx.toast(res.error, true);
      else if (res.ok) ctx.toast(T('Merged {0} into {1}.', def, cur));
      else ctx.toast(many((res.conflicts || []).length, 'Merge conflicts in 1 file: resolve them, or abort the merge.', 'Merge conflicts in {0} files: resolve them, or abort the merge.'), true);
      done();
    };
    el.querySelectorAll('.g-br-row').forEach((rowEl) => {
      const name = rowEl.dataset.name;
      rowEl.querySelector('[data-bx=copy]').onclick = () => copy(name);
      const sw = rowEl.querySelector('[data-bx=switch]');
      if (sw) sw.onclick = async () => {
        if (dirty && !(await ctx.confirmDialog(T('Switch to {0}?', name), T('You have uncommitted changes. Git takes them along, or stops if they clash with {0}. Stash them first to be safe.', name), T('Switch')))) return again();
        const res = await gpost(ctx, 'switch-branch', { branch: name });
        if (res.error) { ctx.toast(res.error, true); return again(); }
        ctx.toast(T('Switched to {0}', name)); done();
      };
      const del = rowEl.querySelector('[data-bx=delete]');
      if (del) del.onclick = async () => {
        if (!(await ctx.confirmDialog(T('Delete the branch {0}?', name), T('The local branch is deleted. Its commits stay only where another branch has them.'), T('Delete')))) return again();
        let res = await gpost(ctx, 'delete-branch', { branch: name });
        if (res.error && /not fully merged/i.test(res.error)) {
          if (!(await ctx.confirmDialog(T('Force-delete {0}?', name), T('{0} has commits that aren’t merged anywhere. Force-deleting throws them away. This can’t be undone.', name), T('Force-Delete')))) return again();
          res = await gpost(ctx, 'delete-branch', { branch: name, force: true });
        }
        ctx.toast(res.error || T('Deleted {0}', name), !!res.error);
        again(); ctx.rerender?.();
      };
    });
  });
}

// ---- stashes
// What is in one: each file, closed, with how many lines it adds and removes; a click opens its changes.
function stashFilesHtml({ files = [], more = 0 }, esc, T) {
  const rows = files.map((f) => {
    const all = f.hunks.flatMap((h) => h.lines);
    const [add, del] = ['+', '-'].map((c) => all.filter((l) => l[0] === c).length);
    const body = f.binary ? `<div class="muted">${esc(T('A binary file: no line changes to show.'))}</div>`
      : f.hunks.map((h) => `<div class="g-hunk"><div class="g-hunk-head"><span class="mono">${esc(h.head.replace(/^(@@[^@]*@@).*/, '$1'))}</span></div>${hunkHtml(h, false, esc)}</div>`).join('');
    return `<details class="g-file"><summary class="g-file-row"><span class="mono g-path notranslate">${esc(f.path)}</span><span class="t-status ok">+${add}</span><span class="t-status bad">−${del}</span></summary>${body}</details>`;
  }).join('');
  return (rows || `<div class="muted">${esc(T('No changes in it'))}</div>`) + (more ? `<div class="muted">${esc(many(more, '1 more file isn’t shown.', '{0} more files aren’t shown.'))}</div>` : '');
}
async function openStashes(ctx, st) {
  const still = windowTurn();
  const { esc, T } = ctx;
  const r = await gget(ctx, 'stashes');
  const list = r.stashes || [];
  const dirty = (st.files || []).length > 0;
  if (!still()) return;
  ctx.openModal(`<h2>${esc(T('Stashes'))}</h2>
    <p class="sub">${esc(T('Put your uncommitted changes aside, and bring them back later.'))}</p>
    ${r.error ? errHtml(esc, r.error) : ''}
    <div class="aux-card g-stash-new" style="gap:8px;padding:11px 13px">
      <div class="field" style="margin:0"><label for="gs-msg">${esc(T('Message (optional)'))}</label><input type="text" id="gs-msg" class="notranslate" placeholder="${esc(T('What you were working on'))}" ${dirty ? '' : 'disabled'}></div>
      <label class="check" style="margin:0"><input type="checkbox" id="gs-untracked" checked ${dirty ? '' : 'disabled'}><span>${esc(T('Include new (untracked) files'))}</span></label>
      <div class="aux-actions"><button type="button" class="btn small primary" data-sx="push" ${dirty ? '' : 'disabled'}>${esc(T('Stash Changes'))}</button>${dirty ? '' : `<span class="muted" style="font-size:12px">${esc(T('Nothing to stash: the working tree is clean.'))}</span>`}</div>
    </div>
    <div class="group-label" style="margin-top:12px">${esc(T('Saved Stashes ({0})', list.length))}</div>
    <div style="display:flex;flex-direction:column;gap:var(--gap-5);max-height:45vh;overflow-y:auto">${list.map((x) => `<div class="aux-card g-stash-row" data-i="${Number(x.index)}" data-ref="${esc(x.ref)}" style="flex-direction:row;align-items:center;gap:8px;padding:7px 10px"><span class="muted" style="display:inline-flex">${ic('layers', 14)}</span>
      <div style="flex:1;min-width:0"><div class="notranslate" style="font-size:12.5px;overflow-wrap:anywhere">${esc(x.message || x.ref)}</div><div class="muted" style="font-size:11.5px"><span class="mono notranslate">${esc(x.ref)}</span>${x.at || x.when ? ` · ${esc(x.at ? ago(x.at) : x.when)}` : ''}</div></div>
      <button type="button" class="aux-mini" data-sx="show" aria-expanded="false">${esc(T('Show the Changes'))}</button><button type="button" class="aux-mini" data-sx="apply" title="${esc(T('Bring these changes back and keep the stash'))}">${esc(T('Apply'))}</button><button type="button" class="aux-mini" data-sx="pop" title="${esc(T('Bring these changes back and remove the stash'))}">${esc(T('Pop'))}</button><button type="button" class="aux-mini danger" data-sx="drop">${esc(T('Drop'))}</button></div>
      <div class="g-stash-view" data-view="${Number(x.index)}" hidden></div>`).join('') || `<div class="aux-empty">${esc(T('No stashes yet'))}</div>`}</div>
    <div class="modal-actions"><button type="button" class="btn" data-sx="close">${esc(T('Close'))}</button></div>`, (el) => {
    el.querySelector('[data-sx=close]').onclick = () => ctx.closeModal();
    // (one at a time here too: a second click on Pop would bring back the next stash as well)
    const wait = () => el.querySelectorAll('[data-sx]:not([data-sx=close])').forEach((b) => { b.disabled = true; });
    el.querySelector('[data-sx=push]').onclick = async () => {
      wait();
      const res = await gpost(ctx, 'stash-push', { message: el.querySelector('#gs-msg').value.trim(), includeUntracked: el.querySelector('#gs-untracked').checked });
      ctx.toast(res.error || T('Changes stashed'), !!res.error);
      ctx.rerender?.();
      openStashes(ctx, res.error ? st : { ...st, files: [] });
    };
    el.querySelectorAll('.g-stash-row').forEach((rowEl) => {
      const index = Number(rowEl.dataset.i); const ref = rowEl.dataset.ref; const hash = list.find((x) => x.index === index)?.hash || '';
      const view = rowEl.nextElementSibling; const showBtn = rowEl.querySelector('[data-sx=show]');
      showBtn.onclick = async () => {
        view.hidden = !view.hidden; showBtn.setAttribute('aria-expanded', String(!view.hidden));
        showBtn.textContent = view.hidden ? T('Show the Changes') : T('Hide the Changes');
        if (view.hidden || view.dataset.loaded) return;
        view.dataset.loaded = '1';
        view.innerHTML = `<div class="muted">${esc(T('Loading…'))}</div>`;
        const r2 = await gget(ctx, 'stash-show', { index, hash });
        if (!view.isConnected) return;
        if (r2.error) delete view.dataset.loaded;
        view.innerHTML = r2.error ? `<div class="err">${esc(r2.error)}</div>` : stashFilesHtml(r2, esc, T);
      };
      rowEl.querySelector('[data-sx=apply]').onclick = async () => {
        wait();
        const res = await gpost(ctx, 'stash-apply', { index, hash });
        ctx.toast(res.error || T('Changes brought back. The stash is still here.'), !!res.error);
        ctx.closeModal(); ctx.rerender?.();
      };
      rowEl.querySelector('[data-sx=pop]').onclick = async () => {
        wait();
        const res = await gpost(ctx, 'stash-pop', { index, hash });
        ctx.toast(res.error || T('Stash restored'), !!res.error);
        ctx.closeModal(); ctx.rerender?.();
      };
      rowEl.querySelector('[data-sx=drop]').onclick = async () => {
        if (!(await ctx.confirmDialog(T('Drop {0}?', ref), T('The stashed changes are deleted. This can’t be undone.'), T('Drop')))) return openStashes(ctx, st);
        const res = await gpost(ctx, 'stash-drop', { index, hash });
        ctx.toast(res.error || T('Stash dropped'), !!res.error);
        openStashes(ctx, st);
      };
    });
  });
}

// ---- GitHub: pull requests, issues, Actions and repositories in one wide window.
// Confirm and form dialogs take the window's place; it comes back afterwards where it was (state below, per folder).
const ghStates = new Map();
const ghOf = (ws) => {
  const k = String(ws || '').toLowerCase();
  if (!ghStates.has(k)) ghStates.set(k, {
    tab: 'prs', view: null, seq: 0, authSeq: 0, cache: new Map(), auth: null, branch: '', keepScroll: null,
    prMode: 'open', prQ: '', issueState: 'open', issueQ: '', repoQ: '', runsMine: false, openRun: null, openJob: null,
    panel: null, panelText: '', reviewEvent: 'APPROVE', mergeMethod: 'squash', deleteBranch: true, openFiles: new Set(),
    inlineDraft: null, replyDraft: null, newPr: null, newIssue: null,
  });
  return ghStates.get(k);
};
const GH_TABS = ['prs', 'issues', 'actions', 'repos'];
const TTL = 60000;
const chatOf = (ctx) => String((typeof ctx.chatId === 'function' ? ctx.chatId() : ctx.chatId) || 'default');
async function cached(s, key, fn, force = false) {
  const hit = s.cache.get(key);
  if (!force && hit && Date.now() - hit.at < TTL) return hit.v;
  const v = await fn();
  if (v && !v.error) s.cache.set(key, { at: Date.now(), v });
  return v;
}
const drop = (s, ...prefixes) => { for (const k of [...s.cache.keys()]) if (prefixes.some((p) => k.startsWith(p))) s.cache.delete(k); };
const live = (s, my, el) => my === s.seq && el.isConnected;
const ask = (ctx, s, ...a) => { s.keepScroll = document.querySelector('#modal')?.scrollTop || 0; return ctx.confirmDialog(...a); };
const restoreScroll = (s) => { if (s.keepScroll == null) return; const m = document.querySelector('#modal'); if (m) m.scrollTop = s.keepScroll; s.keepScroll = null; };
const setRepo = (repo) => { const el = document.querySelector('#gh-repo'); if (el && repo?.owner) el.textContent = `${repo.owner}/${repo.repo}`; };
const loadingHtml = (ctx) => `<div class="aux-empty gh-loading">${ctx.esc(ctx.T('Loading…'))}</div>`;
const segHtml = (esc, items, cur, name) => `<div class="seg gh-seg" data-seg="${name}">${items.map(([id, label]) => `<button type="button" data-v="${id}" class="${id === cur ? 'on' : ''}">${esc(label)}</button>`).join('')}</div>`;
const searchHtml = (esc, id, value, placeholder) => `<div class="field gh-search" style="margin:0;flex:1 1 180px;min-width:150px"><input type="text" id="${id}" class="notranslate" value="${esc(value)}" placeholder="${esc(placeholder)}" spellcheck="false" autocomplete="off"></div>`;
const backHtml = (esc, label) => `<div class="gh-nav" style="margin:0 0 8px"><button type="button" class="aux-mini" data-back style="gap:var(--gap-5)">${ic('arrow-left')}${esc(label)}</button></div>`;
const toolbarCss = 'display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:10px';
const rowCss = 'cursor:pointer;flex-direction:row;align-items:flex-start;gap:var(--gap-9);padding:9px 11px';
const wireSeg = (root, name, onPick) => root.querySelectorAll(`[data-seg="${name}"] button`).forEach((b) => b.onclick = () => {
  root.querySelectorAll(`[data-seg="${name}"] button`).forEach((x) => x.classList.toggle('on', x === b));
  onPick(b.dataset.v);
});
const wireSearch = (input, onSearch) => {
  if (!input) return;
  let t = 0;
  input.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => onSearch(input.value.trim()), 450); });
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); clearTimeout(t); onSearch(input.value.trim()); } });
};
const clickable = (el, fn) => {
  el.onclick = (e) => { if (e.target.closest('button, a, input, label, select, textarea') && e.target !== el) return; fn(e); };
  el.onkeydown = (e) => { if (e.target === el && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); fn(e); } };
};
const labelsHtml = (esc, labels) => (labels || []).map((l) => `<span class="cust-badge gh-label notranslate">${esc(l)}</span>`).join('');
const commentHtml = (ctx, c) => `<div class="gh-comment" style="border-top:1px solid var(--line);padding-top:6px;margin-top:6px"><div class="muted" style="font-size:11.5px"><b class="notranslate" style="color:var(--text)">${ctx.esc(c.author || '')}</b>${c.when ? ` · ${ctx.esc(ago(c.when))}` : ''}</div><div class="md notranslate" style="font-size:12.5px">${mdOf(ctx)(c.body || '')}</div></div>`;
const textPanel = (ctx, title, placeholder, okKey, okText) => `<div class="aux-card gh-panel" style="margin:8px 0;gap:8px"><div class="aux-card-head">${ctx.esc(title)}</div><div class="g-commit"><textarea id="gh-panel-text" rows="4" class="notranslate" placeholder="${ctx.esc(placeholder)}"></textarea></div><div class="aux-actions"><button type="button" class="aux-mini primary" data-pf="${okKey}">${ctx.esc(okText)}</button><button type="button" class="aux-mini" data-pf="cancel">${ctx.esc(ctx.T('Cancel'))}</button></div></div>`;

export async function openGitHubModal(ctx, initialTab = 'prs', initialPrNumber = null) {
  const s = ghOf(ctx.ws);
  const n = Number(initialPrNumber) || 0;
  s.tab = n ? 'prs' : GH_TABS.includes(initialTab) ? initialTab : 'prs';
  s.view = n ? { kind: 'pr', number: n } : null;
  s.panel = null; s.panelText = ''; s.keepScroll = null;
  if (n) drop(s, `pr:${n}`);
  ghMount(ctx, s);
}

// The New pull request form on its own (the project panel's Create PR): the branch as it is now.
export function openNewPr(ctx) {
  const s = ghOf(ctx.ws);
  s.tab = 'prs'; s.view = { kind: 'newpr' }; s.newPr = null; s.panel = null; s.panelText = ''; s.keepScroll = null;
  ghMount(ctx, s);
}

function ghMount(ctx, s) {
  const { esc, T } = ctx;
  const tabs = [['prs', T('Pull Requests')], ['issues', T('Issues')], ['actions', T('Actions')], ['repos', T('Repos')]];
  ctx.openModal(`<div class="gh-modal">
    <div class="gh-head" style="display:flex;align-items:baseline;gap:var(--gap-10);flex-wrap:wrap"><h2 style="margin:0">${esc(T('GitHub'))}</h2><span id="gh-repo" class="muted mono notranslate" style="font-size:12.5px"></span></div>
    <div class="cust-tabs gh-tabs" role="tablist">${tabs.map(([id, label]) => `<button type="button" role="tab" data-ghtab="${id}" class="${s.tab === id ? 'on' : ''}">${esc(label)}</button>`).join('')}</div>
    <div id="gh-body" class="gh-body"></div>
    <div class="modal-actions gh-foot" style="justify-content:space-between;align-items:center"><div id="gh-auth" class="gh-auth muted" style="font-size:12.5px;flex:1;min-width:0"></div><button type="button" class="btn" data-ghx="close">${esc(T('Close'))}</button></div>
  </div>`, (el) => {
    el.classList.add('wide');
    el.querySelector('[data-ghx=close]').onclick = () => ctx.closeModal();
    el.querySelectorAll('[data-ghtab]').forEach((b) => b.onclick = () => {
      s.tab = b.dataset.ghtab; s.view = null; s.panel = null; s.panelText = '';
      el.querySelectorAll('[data-ghtab]').forEach((x) => x.classList.toggle('on', x === b));
      ghRender(ctx, s);
    });
    if (s.auth?.repo) setRepo(s.auth.repo);
    ghAuth(ctx, s);
    ghRender(ctx, s);
  });
}

function ghRender(ctx, s, force = false) {
  const body = document.querySelector('#gh-body'); if (!body) return;
  const v = s.view?.kind;
  if (s.tab === 'prs') return v === 'pr' ? ghPr(ctx, s, body, force) : v === 'newpr' ? ghNewPr(ctx, s, body) : ghPrList(ctx, s, body, force);
  if (s.tab === 'issues') return v === 'issue' ? ghIssue(ctx, s, body, force) : v === 'newissue' ? ghNewIssue(ctx, s, body) : ghIssueList(ctx, s, body, force);
  if (s.tab === 'actions') return ghRuns(ctx, s, body, force);
  return ghRepos(ctx, s, body, force);
}
const wireBack = (ctx, s, body, before) => { const b = body.querySelector('[data-back]'); if (b) b.onclick = () => { before?.(); s.view = null; s.panel = null; s.panelText = ''; ghRender(ctx, s); }; };

// ---- GitHub CLI setup tutorial (shown by default when `gh` is not installed or signed in; optional to turn off)
function ghStepCopy(T, step, platform) {
  const win = platform === 'win32';
  const mac = platform === 'darwin';
  if (step.id === 'install') {
    return {
      title: win ? T('Install GitHub CLI in PowerShell') : mac ? T('Install GitHub CLI with Homebrew') : T('Install GitHub CLI'),
      note: win ? T('Accept any Windows installer prompt, or download from cli.github.com.') : mac ? T('Or download the installer from cli.github.com.') : T('Use your package manager (apt, dnf, pacman) or see cli.github.com.'),
    };
  }
  if (step.id === 'login') {
    return {
      title: T('Sign In to Your GitHub Account'),
      note: win
        ? T('Using the full path works right away without restarting PowerShell. Choose GitHub.com → HTTPS → Yes → Login with a web browser.')
        : T('Choose GitHub.com → HTTPS → Yes (authenticate Git) → Login with a web browser.'),
    };
  }
  if (step.id === 'setup-git') {
    return {
      title: T('Connect Git for git push and git pull'),
      note: T('Makes git push and git pull use your GitHub CLI login automatically. Skip if you chose Yes during sign-in.'),
    };
  }
  if (step.id === 'verify') {
    return {
      title: T('Verify Sign-In'),
      note: T('Once it shows your GitHub account, click Check Again below.'),
    };
  }
  return { title: step.title || '', note: step.note || '' };
}

function ghSetupCardHtml(ctx, guide, { compact = false } = {}) {
  const { esc, T } = ctx;
  const g = guide || { platform: 'win32', installed: false, authenticated: false, steps: [] };
  const ready = !!g.authenticated;
  const heading = ready ? T('GitHub CLI (gh) is ready') : g.installed ? T('Sign In to GitHub CLI (gh)') : T('Set Up GitHub CLI (gh)');
  const sub = ready
    ? T('GitHub CLI ({0}) is installed and signed in.', g.version ? `gh ${g.version}` : 'gh')
    : g.installed
      ? T('GitHub CLI ({0}) is installed on this PC, but you aren’t signed in yet.', g.version ? `gh ${g.version}` : 'gh')
      : T('Comedy Harness uses GitHub CLI by default so GitHub tools and git push/pull work without extra passwords or tokens.');
  const steps = (g.steps || []).map((st, i) => {
    const copy = ghStepCopy(T, st, g.platform);
    return `<div class="gh-step">
      <div class="gh-step-head"><span class="gh-step-num">${i + 1}</span><span>${esc(copy.title)}</span></div>
      <div class="gh-cmd-row"><code class="mono notranslate">${esc(st.command)}</code><button type="button" class="aux-mini" data-ghcopy="${i}" title="${esc(T('Copy Command'))}">${ic('copy')}${esc(T('Copy'))}</button></div>
      ${copy.note ? `<div class="muted" style="font-size:11.5px;margin-top:3px">${esc(copy.note)}</div>` : ''}
    </div>`;
  }).join('');
  return `<div class="aux-card gh-setup${compact ? ' gh-setup-inline' : ''}">
    <div class="aux-card-head" style="justify-content:flex-start;gap:var(--gap-7)">${toneIcon(ready ? 'ok' : 'wait', ic(ready ? 'circle-check' : 'terminal', 15))}<span>${esc(heading)}</span></div>
    <div class="muted" style="font-size:12.5px">${esc(sub)}</div>
    ${ready ? '' : `<div class="gh-steps">${steps}</div>`}
    <div class="aux-actions" style="margin-top:4px;align-items:center">
      <button type="button" class="btn small primary" data-ghs="recheck" style="display:inline-flex;align-items:center;gap:var(--gap-5)">${ic('refresh')}${esc(T('Check Again'))}</button>
      ${ready ? '' : `<button type="button" class="btn small" data-ghs="disable">${esc(T('Use Without GitHub CLI'))}</button>`}
    </div>
    ${ready ? '' : `<div class="muted gh-opt-note" style="font-size:11.5px">${esc(T('GitHub CLI is optional. Turn it off here or in Settings → Models & Keys to use a personal access token or Git’s own credentials instead.'))}</div>`}
  </div>`;
}

function wireGhSetupCard(el, ctx, guide, { onRecheck, onDisable }) {
  const { T } = ctx;
  const steps = guide?.steps || [];
  el.querySelectorAll('[data-ghcopy]').forEach((b) => {
    b.onclick = async () => {
      const cmd = steps[Number(b.dataset.ghcopy)]?.command || '';
      if (!cmd) return;
      const ok = await copyText(cmd);
      ctx.toast(ok ? T('Copied') : T('Couldn’t copy'), !ok);
    };
  });
  const rc = el.querySelector('[data-ghs=recheck]');
  if (rc) rc.onclick = () => onRecheck?.(rc);
  const dis = el.querySelector('[data-ghs=disable]');
  if (dis) dis.onclick = () => onDisable?.(dis);
}

export async function openGhSetupModal(ctx, initialGuide = null, { onDone } = {}) {
  const { esc, T } = ctx;
  let guide = initialGuide;
  let auth = null;
  const load = async (refresh = false) => {
    const r = await ctx.api(`/api/github/status${refresh ? '?refresh=1' : ''}`).catch((e) => ({ error: e.message }));
    if (r?.auth) { auth = r.auth; guide = r.auth.setupGuide || guide; }
    return r;
  };
  const render = () => {
    ctx.openModal(`<div class="gh-modal">
      <div class="gh-head" style="display:flex;align-items:baseline;gap:var(--gap-10);flex-wrap:wrap"><h2 style="margin:0">${esc(T('GitHub CLI Setup'))}</h2></div>
      <div id="gh-setup-slot">${guide ? ghSetupCardHtml(ctx, guide) : loadingHtml(ctx)}</div>
      <div class="modal-actions"><button type="button" class="btn" data-ghs="close">${esc(T('Close'))}</button></div>
    </div>`, (el) => {
      el.classList.add('wide');
      el.querySelector('[data-ghs=close]').onclick = () => { ctx.closeModal(); onDone?.(auth); };
      if (!guide) return;
      wireGhSetupCard(el, ctx, guide, {
        onRecheck: async (btn) => {
          btn.disabled = true;
          const r = await load(true);
          if (r?.auth?.ghAuthenticated) {
            ctx.toast(r.auth.login ? T('Signed in as {0} via gh CLI', `@${r.auth.login}`) : T('Signed in via gh CLI'));
            ctx.closeModal();
            onDone?.(r.auth);
            return;
          }
          ctx.toast(r?.auth?.ghInstalled ? T('GitHub CLI is installed, not signed in yet.') : T('GitHub CLI still isn’t found.'), true);
          render();
        },
        onDisable: async () => {
          try { await ctx.putSettings({ githubUseCli: false }); } catch (e) { ctx.toast(e.message, true); return; }
          ctx.toast(T('GitHub CLI is now optional. You can use a token or Git’s own credentials.'));
          ctx.closeModal();
          onDone?.({ ...(auth || {}), useCli: false, cliRequired: false });
        },
      });
    });
  };
  render();
  if (!guide) {
    await load(false);
    if (document.querySelector('#gh-setup-slot')) render();
  }
}

function renderGhError(ctx, s, container, r) {
  if (r?.code === 'GH_CLI_SETUP_REQUIRED' && r?.ghSetup) {
    container.innerHTML = ghSetupCardHtml(ctx, r.ghSetup, { compact: true });
    wireGhSetupCard(container, ctx, r.ghSetup, {
      onRecheck: async (btn) => {
        btn.disabled = true;
        s.cache.clear();
        await ghAuth(ctx, s, true);
        if (s.auth?.auth?.ghAuthenticated) {
          ctx.toast(s.auth.auth.login ? ctx.T('Signed in as {0} via gh CLI', `@${s.auth.auth.login}`) : ctx.T('Signed in via gh CLI'));
          ghRender(ctx, s, true);
        } else {
          ctx.toast(s.auth?.auth?.ghInstalled ? ctx.T('GitHub CLI is installed, not signed in yet.') : ctx.T('GitHub CLI still isn’t found.'), true);
          btn.disabled = false;
        }
      },
      onDisable: async () => {
        try { await ctx.putSettings({ githubUseCli: false }); } catch (e) { ctx.toast(e.message, true); return; }
        ctx.toast(ctx.T('GitHub CLI is now optional. You can use a token or Git’s own credentials.'));
        s.cache.clear();
        await ghAuth(ctx, s, true);
        ghRender(ctx, s, true);
      },
    });
    return;
  }
  container.innerHTML = errHtml(ctx.esc, r?.error || '');
}

// Who you are on GitHub, at the bottom of the window (and a setup guide or token box when nobody is signed in).
async function ghAuth(ctx, s, force = false) {
  const { esc, T } = ctx;
  const aseq = ++s.authSeq;
  if (!s.auth || force) {
    const res = await gget(ctx, 'github-status', force ? { refresh: '1' } : {});
    if (aseq !== s.authSeq) return;
    s.auth = res;
  }
  const box = document.querySelector('#gh-auth'); if (!box) return;
  const r = s.auth || {}; const a = r.auth || {};
  if (r.branch) s.branch = r.branch;
  setRepo(r.repo);
  const who = a.login ? `<b class="notranslate" style="color:var(--text)">@${esc(a.login)}</b>` : '';
  if (r.error) { box.innerHTML = `<span class="notranslate">${esc(r.error)}</span>`; return; }
  if (a.authenticated) {
    const text = a.source === 'gh' ? (who ? fill(esc, T('Signed in as {0} via gh CLI', MARK(0)), who) : esc(T('Signed in via gh CLI'))) : (who ? fill(esc, T('Signed in as {0} via token', MARK(0)), who) : esc(T('Signed in via token')));
    box.innerHTML = `<span style="display:inline-flex;align-items:center;gap:var(--gap-6);flex-wrap:wrap">${toneIcon('ok')}<span>${text}</span>${!a.useCli ? `<button type="button" class="aux-mini" data-ghx="use-cli">${esc(T('Use GitHub CLI'))}</button>` : ''}</span>`;
    const uc = box.querySelector('[data-ghx=use-cli]');
    if (uc) uc.onclick = async () => {
      try { await ctx.putSettings({ githubUseCli: true }); } catch (e) { ctx.toast(e.message, true); return; }
      s.cache.clear(); ghAuth(ctx, s, true); ghRender(ctx, s, true);
    };
    return;
  }
  if (a.cliRequired) {
    box.innerHTML = `<div style="display:flex;gap:var(--gap-6);align-items:center;flex-wrap:wrap"><span>${esc(a.ghInstalled ? T('GitHub CLI is installed, not signed in yet.') : T('GitHub CLI (gh) isn’t set up yet.'))}</span><button type="button" class="aux-mini primary" data-ghx="guide">${esc(T('Setup Guide…'))}</button><button type="button" class="aux-mini" data-ghx="recheck">${esc(T('Check Again'))}</button><button type="button" class="aux-mini" data-ghx="no-cli">${esc(T('Use Without GitHub CLI'))}</button></div>`;
    box.querySelector('[data-ghx=guide]').onclick = () => openGhSetupModal(ctx, a.setupGuide || null, { onDone: () => { s.cache.clear(); s.auth = null; ghMount(ctx, s); } });
    box.querySelector('[data-ghx=recheck]').onclick = async () => { s.cache.clear(); await ghAuth(ctx, s, true); ghRender(ctx, s, true); };
    box.querySelector('[data-ghx=no-cli]').onclick = async () => {
      try { await ctx.putSettings({ githubUseCli: false }); } catch (e) { ctx.toast(e.message, true); return; }
      ctx.toast(T('GitHub CLI is now optional. You can use a token or Git’s own credentials.'));
      s.cache.clear(); await ghAuth(ctx, s, true); ghRender(ctx, s, true);
    };
    return;
  }
  box.innerHTML = `<div style="display:flex;gap:var(--gap-6);align-items:center;flex-wrap:wrap"><span>${esc(T('Not signed in to GitHub'))}</span><div class="field" style="margin:0;flex:1 1 180px"><input type="password" id="gh-token" class="notranslate" placeholder="github_pat_…" aria-label="${esc(T('GitHub Token'))}" autocomplete="off"></div><button type="button" class="btn small" data-ghx="token">${esc(T('Save Token'))}</button><button type="button" class="aux-mini" data-ghx="use-cli">${esc(T('Use GitHub CLI'))}</button></div>
    <div style="font-size:11.5px;margin-top:3px">${esc(T('GitHub CLI is turned off. A token stays sealed on this PC, or turn GitHub CLI back on.'))}</div>`;
  box.querySelector('[data-ghx=token]').onclick = async () => {
    const v = box.querySelector('#gh-token').value.trim(); if (!v) return;
    try { await ctx.putSettings({ searchKeys: { github: v } }); ctx.toast(T('Saved')); } catch (e) { ctx.toast(e.message, true); return; }
    s.cache.clear(); ghAuth(ctx, s, true); ghRender(ctx, s, true);
  };
  box.querySelector('[data-ghx=use-cli]').onclick = async () => {
    try { await ctx.putSettings({ githubUseCli: true }); } catch (e) { ctx.toast(e.message, true); return; }
    s.cache.clear(); ghAuth(ctx, s, true); ghRender(ctx, s, true);
  };
}

// -- pull requests
const prIcon = (p) => (p.state === 'merged' ? toneIcon('accent', ICON.merge(14)) : p.state === 'closed' ? toneIcon('bad', ICON.pr(14)) : p.draft ? toneIcon('off', ICON.pr(14)) : toneIcon('ok', ICON.pr(14)));
function prRow(ctx, p) {
  const { esc, T } = ctx;
  const meta = [`<span class="notranslate">${esc(p.author)}</span>`, p.head ? `<span class="mono notranslate">${esc(p.head)} → ${esc(p.base)}</span>` : '', esc(ago(p.updated))].filter(Boolean).join(' · ');
  return `<div class="aux-card gh-row" data-pr="${Number(p.number)}" role="button" tabindex="0" style="${rowCss}">${prIcon(p)}
    <div style="flex:1;min-width:0"><div style="font-weight:600;font-size:13px;display:flex;gap:var(--gap-6);align-items:center;flex-wrap:wrap"><span class="muted">#${Number(p.number)}</span><span class="notranslate">${esc(p.title)}</span>${p.draft ? badge(esc, T('Draft')) : ''}${p.state === 'merged' ? badge(esc, T('Merged'), 'accent') : p.state === 'closed' ? badge(esc, T('Closed'), 'bad') : ''}${labelsHtml(esc, p.labels)}</div>
    <div class="muted" style="font-size:11.5px;margin-top:2px">${meta}</div></div></div>`;
}
async function ghPrList(ctx, s, body, force = false) {
  const { esc, T } = ctx;
  const modes = [['open', T('Open')], ['closed', T('Closed')], ['review', T('Review Requested')], ['mine', T('Mine')]];
  body.innerHTML = `<div class="gh-toolbar" style="${toolbarCss}">${segHtml(esc, modes, s.prMode, 'pr')}${searchHtml(esc, 'gh-pr-q', s.prQ, T('Search Pull Requests'))}<button type="button" class="btn small primary" data-new style="display:inline-flex;align-items:center;gap:var(--gap-6)">${ic('plus')}${esc(T('New Pull Request…'))}</button></div><div class="gh-list" style="display:flex;flex-direction:column;gap:var(--gap-6)"></div>`;
  const list = body.querySelector('.gh-list');
  const load = async (f = false) => {
    const my = ++s.seq;
    list.innerHTML = loadingHtml(ctx);
    const params = { state: s.prMode === 'closed' ? 'closed' : 'open', filter: s.prMode === 'review' ? 'review_requested' : s.prMode === 'mine' ? 'mine' : '', q: s.prQ || '' };
    const r = await cached(s, `prs:${JSON.stringify(params)}`, () => gget(ctx, 'prs', params), f);
    if (!live(s, my, list)) return;
    setRepo(r.repo);
    if (r.error) { renderGhError(ctx, s, list, r); return; }
    const empty = s.prQ ? T('No pull requests match') : { open: T('No open pull requests'), closed: T('No closed pull requests'), review: T('No pull requests are waiting for your review.'), mine: T('You have no open pull requests here.') }[s.prMode];
    list.innerHTML = (r.prs || []).map((p) => prRow(ctx, p)).join('') || `<div class="aux-empty">${esc(empty)}</div>`;
    list.querySelectorAll('[data-pr]').forEach((rowEl) => clickable(rowEl, () => { s.view = { kind: 'pr', number: Number(rowEl.dataset.pr) }; s.panel = null; s.panelText = ''; ghRender(ctx, s); }));
  };
  wireSeg(body, 'pr', (v) => { s.prMode = v; load(); });
  wireSearch(body.querySelector('#gh-pr-q'), (v) => { s.prQ = v; load(); });
  body.querySelector('[data-new]').onclick = () => { s.view = { kind: 'newpr' }; ghRender(ctx, s); };
  load(force);
}

async function ghNewPr(ctx, s, body) {
  const { esc, T } = ctx;
  const my = ++s.seq;
  if (!s.newPr) {
    body.innerHTML = backHtml(esc, T('Pull Requests')) + loadingHtml(ctx);
    wireBack(ctx, s, body);
    const [st, lg] = await Promise.all([gget(ctx, 'status'), gget(ctx, 'log', { n: 1 })]);
    if (!live(s, my, body)) return;
    s.newPr = { head: st.branch || '', current: st.branch || '', base: '', title: lg.commits?.[0]?.subject || '', body: '', draft: false, push: !!st.branch && (!st.upstream || st.ahead > 0) };
  }
  const d = s.newPr;
  body.innerHTML = `${backHtml(esc, T('Pull Requests'))}
    <h3 style="margin:2px 0 12px;font-size:16px">${esc(T('New Pull Request'))}</h3>
    <div class="field-row"><div class="field"><label for="np-head">${esc(T('From Branch'))}</label><input type="text" id="np-head" class="mono notranslate" value="${esc(d.head)}" spellcheck="false"></div>
      <div class="field"><label for="np-base">${esc(T('Into Branch'))}</label><input type="text" id="np-base" class="mono notranslate" value="${esc(d.base)}" placeholder="${esc(T('the default branch'))}" spellcheck="false"></div></div>
    <div class="field"><label for="np-title">${esc(T('Title'))}</label><input type="text" id="np-title" class="notranslate" value="${esc(d.title)}"></div>
    <div class="field"><label for="np-body">${esc(T('Description'))}</label><textarea id="np-body" class="notranslate" placeholder="${esc(T('What changes and why (Markdown)'))}">${esc(d.body)}</textarea></div>
    <label class="check"><input type="checkbox" id="np-draft" ${d.draft ? 'checked' : ''}><span>${esc(T('Draft pull request'))}<span class="muted" style="display:block;font-size:12px">${esc(T('Reviewers can look at it, but nobody can merge it until it is marked ready.'))}</span></span></label>
    <label class="check"><input type="checkbox" id="np-push" ${d.push ? 'checked' : ''}><span>${fill(esc, T('Push {0} first', MARK(0)), `<span class="mono notranslate">${esc(d.current || '?')}</span>`)}</span></label>
    <div class="aux-actions" style="justify-content:flex-end;margin-top:12px"><button type="button" class="btn" data-np="cancel">${esc(T('Cancel'))}</button><button type="button" class="btn primary" data-np="create">${esc(T('Create Pull Request'))}</button></div>`;
  const sync = () => {
    d.head = body.querySelector('#np-head').value; d.base = body.querySelector('#np-base').value;
    d.title = body.querySelector('#np-title').value; d.body = body.querySelector('#np-body').value;
    d.draft = body.querySelector('#np-draft').checked; d.push = body.querySelector('#np-push').checked;
  };
  body.querySelectorAll('input, textarea').forEach((x) => { x.addEventListener('input', sync); x.addEventListener('change', sync); });
  const leave = () => { s.newPr = null; };
  wireBack(ctx, s, body, leave);
  body.querySelector('[data-np=cancel]').onclick = () => { leave(); s.view = null; ghRender(ctx, s); };
  body.querySelector('[data-np=create]').onclick = async () => {
    sync();
    if (!d.title.trim()) { ctx.toast(T('Give the pull request a title first.'), true); body.querySelector('#np-title').focus(); return; }
    const head = d.head.trim();
    const pushFirst = d.push && head === d.current;
    const ok = await ask(ctx, s, T('Open a pull request from {0}?', head), pushFirst ? T('{0} is pushed to GitHub, and the pull request is created there, where others can see it.', head) : T('It is created on GitHub, where others can see it. Push {0} first if it isn’t there yet.', head), T('Open It'));
    if (!ok) return ghMount(ctx, s);
    if (pushFirst) {
      const pr = await gpost(ctx, 'push', {});
      if (pr.code === 'GH_CLI_SETUP_REQUIRED') return openGhSetupModal(ctx, pr.ghSetup || null, { onDone: () => { s.cache.clear(); s.auth = null; ghMount(ctx, s); } });
      if (pr.error) { ctx.toast(pr.error, true); return ghMount(ctx, s); }
      ctx.rerender?.();
    }
    const c = await gpost(ctx, 'prs/create', { title: d.title.trim(), body: d.body, base: d.base.trim(), head, draft: d.draft });
    if (c.code === 'GH_CLI_SETUP_REQUIRED') return openGhSetupModal(ctx, c.ghSetup || null, { onDone: () => { s.cache.clear(); s.auth = null; ghMount(ctx, s); } });
    if (c.error) { ctx.toast(c.error, true); return ghMount(ctx, s); }
    ctx.toast(c.draft ? T('Opened draft pull request #{0}', c.number) : T('Opened pull request #{0}', c.number));
    s.newPr = null; drop(s, 'prs', 'pr:'); s.view = { kind: 'pr', number: c.number }; s.keepScroll = null;
    ghMount(ctx, s);
  };
}

// Review threads from GitHub's GraphQL, or put together from the plain review comments when that is not available.
function threadsOf(p) {
  if (p.reviewThreads?.length) return p.reviewThreads.map((t) => ({ ...t, key: t.id, comments: t.comments || [] }));
  const byId = new Map(); const roots = [];
  for (const c of p.reviewComments || []) {
    const parent = c.inReplyTo ? byId.get(c.inReplyTo) : null;
    if (parent) { parent.comments.push(c); byId.set(c.id, parent); continue; }
    const t = { id: '', key: `c${c.id}`, isResolved: false, isOutdated: false, path: c.path, line: c.line, comments: [c] };
    roots.push(t); byId.set(c.id, t);
  }
  return roots;
}

async function ghPr(ctx, s, body, force = false) {
  const { esc, T } = ctx;
  const md = mdOf(ctx);
  const n = s.view.number; const my = ++s.seq;
  if (!body.querySelector('.gh-pr')) { body.innerHTML = backHtml(esc, T('Pull Requests')) + loadingHtml(ctx); wireBack(ctx, s, body); }
  const [r, w] = await Promise.all([
    cached(s, `pr:${n}`, () => gget(ctx, 'prs/get', { number: n }), force),
    ctx.api(`/api/github/watch?chat=${enc(chatOf(ctx))}`).catch(() => ({})),
  ]);
  if (!live(s, my, body)) return;
  setRepo(r.repo);
  if (r.error || !r.pr) {
    body.innerHTML = `${backHtml(esc, T('Pull Requests'))}<div class="gh-err-slot"></div>`;
    renderGhError(ctx, s, body.querySelector('.gh-err-slot'), r.error ? r : { error: T('Pull request not found') });
    wireBack(ctx, s, body);
    return;
  }
  const p = r.pr; const open = p.state === 'open';
  const anyWatch = w?.watch && w.watch.active !== false ? w.watch : null;
  const watch = anyWatch && Number(anyWatch.number) === p.number && (!r.repo || !anyWatch.repo || (anyWatch.repo.owner === r.repo.owner && anyWatch.repo.repo === r.repo.repo)) ? anyWatch : null;
  const sbs = uiOf(ctx.ws).sbs;
  const methodName = { squash: T('Squash'), merge: T('Merge'), rebase: T('Rebase') };
  const threads = threadsOf(p);
  const unresolved = threads.filter((t) => !t.isResolved).length;
  const checks = p.checks || [];
  const decision = { APPROVED: [T('Approved'), 'ok'], CHANGES_REQUESTED: [T('Changes Requested'), 'bad'], REVIEW_REQUIRED: [T('Review Required'), 'wait'] }[p.reviewDecision];
  const stateBadge = p.state === 'merged' ? badge(esc, T('Merged'), 'accent') : p.state === 'closed' ? badge(esc, T('Closed'), 'bad') : badge(esc, T('Open'), 'ok');
  const sw = (attr, on, label, title, disabled) => `<label class="check gh-switch" style="margin:0;align-items:center;gap:8px" title="${esc(title)}"><input type="checkbox" class="switch" ${attr} ${on ? 'checked' : ''} ${disabled ? 'disabled' : ''}><span style="font-size:12.5px">${esc(label)}</span></label>`;
  const watchNote = watch ? `<span class="muted" style="font-size:11.5px">${watch.lastChecked ? esc(T('Checked {0}', ago(watch.lastChecked))) : ''}${watch.lastError ? ` · <span class="notranslate">${esc(tr(watch.lastError))}</span>` : ''}</span>` : anyWatch ? `<span class="muted" style="font-size:11.5px">${esc(T('This chat watches #{0}. Watching this one replaces it.', anyWatch.number))}</span>` : '';
  // Threads that sit on a line are also shown under that line in the diff.
  const threadAt = new Map();
  threads.forEach((t) => { if (t.line) { const k = `${t.path}\n${t.line}`; if (!threadAt.has(k)) threadAt.set(k, []); threadAt.get(k).push(t); } });
  const threadNote = (t) => { const c = t.comments[0] || {}; const more = t.comments.length - 1; return `<div class="g-note g-line-note gh-line-thread" style="position:sticky;left:0;font-family:var(--font);white-space:normal;display:flex;gap:var(--gap-6);align-items:baseline">${ic('note')}<span style="flex:1;min-width:0"><b class="notranslate">${esc(c.author || '')}</b> <span class="notranslate">${esc(clip(c.body, 220))}</span>${more > 0 ? ` <span class="muted">· ${esc(more === 1 ? T('1 reply') : T('{0} replies', more))}</span>` : ''}${t.isResolved ? ` <span class="muted">· ${esc(T('Resolved'))}</span>` : ''}</span></div>`; };
  const STATUS = { added: Tl('added'), removed: Tl('removed'), modified: Tl('modified'), renamed: Tl('renamed'), copied: Tl('copied'), changed: Tl('changed') };
  const fileHtml = (f) => {
    const hunks = parsePatch(f.patch);
    const count = threads.filter((t) => t.path === f.path).length;
    const opts = { after: (side, ln) => (side === 'R' ? (threadAt.get(`${f.path}\n${ln}`) || []).map(threadNote).join('') : '') };
    return `<details class="g-file gh-file" data-path="${esc(f.path)}" ${s.openFiles.has(`${p.number}\n${f.path}`) ? 'open' : ''}><summary class="g-file-row" style="cursor:pointer"><span class="muted" style="display:inline-flex">${ic('chev')}</span><span class="mono g-path notranslate">${esc(f.path)}</span>${count ? `<span class="cust-badge" title="${esc(T('Review Threads'))}" style="gap:var(--gap-3)">${ic('note')}${count}</span>` : ''}<span class="cust-badge">${esc(STATUS[f.status] || f.status || '')}</span><span class="diff-badge"><span class="diff-add">+${Number(f.additions) || 0}</span><span class="diff-del">-${Number(f.deletions) || 0}</span></span></summary>
      ${hunks.map((h, i) => `<div class="g-hunk" data-i="${i}"><div class="g-hunk-head"><span class="mono">${esc(h.head.replace(/^(@@[^@]*@@).*/, '$1'))}</span></div>${hunkHtml(h, sbs, esc, opts)}</div>`).join('') || `<div class="muted" style="font-size:12px;padding:6px 8px">${esc(T('No line changes to show'))}</div>`}</details>`;
  };
  const threadCard = (t, i) => `<div class="aux-card gh-thread" data-ti="${i}" style="margin:5px 0;gap:4px">
      <div class="aux-card-head"><span class="mono notranslate" style="font-size:11.5px;font-weight:500;overflow-wrap:anywhere;min-width:0">${esc(t.path || '')}${t.line ? `:${t.line}` : ''}</span><span style="display:inline-flex;gap:4px;flex:none">${t.isOutdated ? badge(esc, T('Outdated')) : ''}${t.isResolved ? badge(esc, T('Resolved'), 'ok') : badge(esc, T('Unresolved'), 'wait')}</span></div>
      ${t.comments.map((c) => commentHtml(ctx, c)).join('')}
      <div class="aux-actions"><button type="button" class="aux-mini" data-ta="reply">${esc(T('Reply'))}</button>${t.id ? `<button type="button" class="aux-mini" data-ta="resolve">${esc(t.isResolved ? T('Unresolve') : T('Resolve'))}</button>` : ''}</div>
      <div class="gh-reply"></div></div>`;
  const panel = () => {
    if (s.panel === 'merge' && open) {
      const methods = [['squash', methodName.squash], ['merge', methodName.merge], ['rebase', methodName.rebase]];
      const help = { squash: T('All commits become one commit on {0}.', p.base), merge: T('Every commit is kept, joined by a merge commit.'), rebase: T('Each commit is replayed onto {0}, without a merge commit.', p.base) }[s.mergeMethod];
      return `<div class="aux-card gh-panel" style="margin:8px 0;gap:var(--gap-9)"><div class="aux-card-head">${esc(T('Merge Pull Request #{0}', p.number))}</div>
        ${p.mergeable === false ? errHtml(esc, T('This branch has conflicts with {0}. Resolve them before merging.', p.base)) : ''}
        <div style="display:flex;gap:var(--gap-10);align-items:center;flex-wrap:wrap">${segHtml(esc, methods, s.mergeMethod, 'merge')}<span class="muted" style="font-size:12px">${esc(help)}</span></div>
        <label class="check" style="margin:0"><input type="checkbox" data-pf="delete" ${s.deleteBranch ? 'checked' : ''}><span>${fill(esc, T('Delete the branch {0} after merging', MARK(0)), `<span class="mono notranslate">${esc(p.head)}</span>`)}</span></label>
        <div class="aux-actions"><button type="button" class="aux-mini primary" data-pf="merge">${esc(T('Merge Pull Request'))}</button><button type="button" class="aux-mini" data-pf="cancel">${esc(T('Cancel'))}</button></div></div>`;
    }
    if (s.panel === 'review') {
      const events = [['APPROVE', T('Approve')], ['REQUEST_CHANGES', T('Request Changes')], ['COMMENT', T('Comment')]];
      return `<div class="aux-card gh-panel" style="margin:8px 0;gap:8px"><div class="aux-card-head">${esc(T('Review #{0}', p.number))}</div>${segHtml(esc, events, s.reviewEvent, 'review')}
        <div class="g-commit"><textarea id="gh-panel-text" rows="4" class="notranslate" placeholder="${esc(T('Summary of Your Review (Markdown)'))}"></textarea></div>
        <div class="aux-actions"><button type="button" class="aux-mini primary" data-pf="review">${esc(T('Submit Review'))}</button><button type="button" class="aux-mini" data-pf="cancel">${esc(T('Cancel'))}</button></div></div>`;
    }
    if (s.panel === 'comment') return textPanel(ctx, T('Comment on #{0}', p.number), T('Your Comment (Markdown)'), 'comment', T('Post Comment'));
    return '';
  };
  body.innerHTML = `${backHtml(esc, T('Pull Requests'))}<div class="gh-pr">
    <h3 style="margin:2px 0 6px;font-size:17px;line-height:1.3"><span class="muted">#${p.number}</span> <span class="notranslate">${esc(p.title)}</span></h3>
    <div class="gh-meta" style="display:flex;gap:var(--gap-6);flex-wrap:wrap;align-items:center;font-size:12px">${stateBadge}${p.draft ? badge(esc, T('Draft'), 'off') : ''}${decision ? badge(esc, decision[0], decision[1]) : ''}<span class="mono notranslate">${esc(p.head)} → ${esc(p.base)}</span><span class="diff-badge"><span class="diff-add">+${Number(p.additions) || 0}</span><span class="diff-del">−${Number(p.deletions) || 0}</span></span><span class="muted">${fill(esc, T('by {0}', MARK(0)), `<span class="notranslate">${esc(p.author)}</span>`)}</span>${labelsHtml(esc, p.labels)}</div>
    <div class="g-checks gh-checks" style="align-items:center;margin:10px 0 6px"><span class="muted" style="font-size:12px;font-weight:600">${esc(T('Checks'))}</span>${checks.length ? checkSummary(esc, T, checks) : ''}${checks.length ? checks.map((c) => `<button type="button" class="cust-badge gh-check" data-url="${esc(c.url || '')}" title="${esc(`${c.state || ''}${c.details ? ` · ${c.details}` : ''}`)}" style="gap:4px;cursor:pointer">${toneIcon(checkTone(c.state), '', 11)}<span class="notranslate">${esc(c.name)}</span></button>`).join('') : `<span class="muted" style="font-size:12px">${esc(T('No checks reported'))}</span>`}<button type="button" class="aux-mini" data-pa="refresh" style="gap:var(--gap-5)">${ic('refresh')}${esc(T('Refresh'))}</button></div>
    <div class="gh-watch" style="display:flex;gap:16px;flex-wrap:wrap;align-items:center;margin:8px 0">
      ${sw('data-w="watch"', !!watch, T('Watch PR'), T('Check this pull request every minute and tell this chat when checks fail, reviews arrive or it is merged.'), !open)}
      ${sw('data-w="autoFix"', !!watch?.autoFix, T('Auto-Fix CI'), T('When a check fails, the AI in this chat gets the failing log and fixes it.'), !open)}
      ${sw('data-w="autoArchive"', !!watch?.autoArchive, T('Auto-Archive'), T('Archive this chat once the pull request is merged or closed.'), !open)}
      ${watchNote}</div>
    ${open ? `<div class="aux-actions gh-merge-row" style="align-items:center;gap:var(--gap-10)"><button type="button" class="aux-mini primary" data-pa="merge" style="gap:var(--gap-5)">${ICON.merge()}${esc(T('Merge…'))}</button>${sw('data-automerge', !!p.autoMerge?.enabled, T('Auto-Merge'), T('GitHub merges it by itself once the required checks and reviews pass.'), false)}<button type="button" class="aux-mini" data-pa="draft">${esc(p.draft ? T('Mark Ready') : T('Convert to Draft'))}</button></div>` : ''}
    <div class="aux-actions gh-pr-actions" style="margin-top:8px"><button type="button" class="aux-mini" data-pa="review">${esc(T('Review…'))}</button><button type="button" class="aux-mini" data-pa="comment">${esc(T('Comment…'))}</button><button type="button" class="aux-mini" data-pa="checkout">${esc(T('Check Out'))}</button><button type="button" class="aux-mini" data-pa="web" style="gap:var(--gap-5)">${ic('external')}${esc(T('Open on GitHub'))}</button><button type="button" class="aux-mini primary" data-pa="ai" style="gap:var(--gap-5)">${ic('sparkles')}${esc(T('Ask the AI to Review'))}</button></div>
    <div id="gh-panel"></div>
    ${p.body ? `<div class="md g-body notranslate">${md(p.body)}</div>` : ''}
    <div class="group-label" style="margin-top:14px">${esc(T('Files ({0})', (p.files || []).length))}<span style="flex:1"></span><label class="check" style="margin:0;font-weight:400"><input type="checkbox" data-sbs ${sbs ? 'checked' : ''}><span>${esc(T('Side by Side'))}</span></label></div>
    <div class="gh-files" id="gh-files">${(p.files || []).map(fileHtml).join('')}</div>
    <div class="group-label" style="margin-top:14px">${esc(T('Review Threads ({0})', threads.length))}${threads.length ? `<span class="muted" style="font-weight:400">· ${esc(T('{0} unresolved', unresolved))}</span>` : ''}</div>
    ${threads.map(threadCard).join('') || `<div class="muted" style="font-size:12px">${esc(T('No review threads yet'))}</div>`}
    ${(p.comments || []).length ? `<div class="group-label" style="margin-top:14px">${esc(T('Comments ({0})', p.comments.length))}</div>${p.comments.map((c) => commentHtml(ctx, c)).join('')}` : ''}
  </div>`;
  wireBack(ctx, s, body);
  const remount = () => ghMount(ctx, s);
  // Checks.
  body.querySelectorAll('.gh-check').forEach((b) => b.onclick = () => { if (b.dataset.url) openSafeUrl(b.dataset.url); });
  body.querySelector('[data-pa=refresh]').onclick = () => ghRender(ctx, s, true);
  // Watch, auto-fix CI, auto-archive (lib/prwatch.js, one watched pull request per chat).
  body.querySelectorAll('[data-w]').forEach((x) => x.onchange = async () => {
    const want = { watch: !!watch, autoFix: !!watch?.autoFix, autoArchive: !!watch?.autoArchive };
    want[x.dataset.w] = x.checked;
    if (x.dataset.w !== 'watch' && x.checked) want.watch = true;
    if (x.dataset.w === 'watch' && !x.checked) { want.autoFix = false; want.autoArchive = false; }
    body.querySelectorAll('[data-w]').forEach((y) => { y.disabled = true; });
    const res = want.watch
      ? await ctx.api('/api/github/watch', { method: 'POST', body: JSON.stringify({ chatId: chatOf(ctx), workspace: ctx.ws, repo: r.repo, number: p.number, autoFix: want.autoFix, autoArchive: want.autoArchive }) }).catch((e) => ({ error: e.message }))
      : await ctx.api(`/api/github/watch/${enc(chatOf(ctx))}`, { method: 'DELETE' }).catch((e) => ({ error: e.message }));
    if (res?.error) ctx.toast(res.error, true);
    else ctx.toast(want.watch ? T('Watching #{0}', p.number) : T('Stopped watching #{0}', p.number));
    if (!res?.error) ctx.onWatchChange?.(want.watch ? res?.watch || null : null);
    if (live(s, my, body)) ghRender(ctx, s);
  });
  // Merge, auto-merge, draft.
  const am = body.querySelector('[data-automerge]');
  if (am) am.onchange = async () => {
    const on = am.checked;
    const ok = await ask(ctx, s, on ? T('Turn on auto-merge for #{0}?', p.number) : T('Turn off auto-merge for #{0}?', p.number), on ? T('GitHub merges it ({0}) by itself as soon as the required checks and reviews pass.', methodName[s.mergeMethod]) : T('It stays open until someone merges it.'), on ? T('Turn On') : T('Turn Off'));
    if (ok) {
      const res = await gpost(ctx, 'prs/auto-merge', { number: p.number, enabled: on, method: s.mergeMethod.toUpperCase() });
      ctx.toast(res.error || (on ? T('Auto-merge is on.') : T('Auto-merge is off.')), !!res.error);
      drop(s, `pr:${p.number}`);
    }
    remount();
  };
  const showPanel = () => {
    const box = body.querySelector('#gh-panel'); if (!box) return;
    box.innerHTML = panel();
    const ta = box.querySelector('#gh-panel-text');
    if (ta) { ta.value = s.panelText; ta.oninput = () => { s.panelText = ta.value; }; }
    wireSeg(box, 'merge', (v) => { s.mergeMethod = v; showPanel(); });
    wireSeg(box, 'review', (v) => { s.reviewEvent = v; });
    const del = box.querySelector('[data-pf=delete]'); if (del) del.onchange = () => { s.deleteBranch = del.checked; };
    const on = (k, fn) => { const b = box.querySelector(`[data-pf=${k}]`); if (b) b.onclick = fn; };
    on('cancel', () => { s.panel = null; s.panelText = ''; showPanel(); });
    on('merge', async () => {
      const how = methodName[s.mergeMethod];
      const ok = await ask(ctx, s, T('Merge #{0} into {1}?', p.number, p.base), s.deleteBranch ? T('GitHub merges it now ({0}) and deletes the branch {1}. This can’t be undone here.', how, p.head) : T('GitHub merges it now ({0}). This can’t be undone here.', how), T('Merge'));
      if (ok) {
        const res = await gpost(ctx, 'prs/merge', { number: p.number, method: s.mergeMethod, deleteBranch: s.deleteBranch });
        if (res.error) ctx.toast(res.error, true);
        else { ctx.toast(res.merged ? T('Merged #{0}', p.number) : (res.message || T('GitHub didn’t merge it.')), !res.merged); if (res.merged) s.panel = null; }
        drop(s, 'pr');
      }
      remount();
    });
    on('review', async () => {
      const text = s.panelText.trim(); const ev = s.reviewEvent;
      if (ev !== 'APPROVE' && !text) { ctx.toast(T('Write your review first.'), true); ta?.focus(); return; }
      const what = { APPROVE: T('You approve #{0} on GitHub under your account, where others can see it.', p.number), REQUEST_CHANGES: T('You ask for changes to #{0} on GitHub under your account, where others can see it.', p.number), COMMENT: T('Your review of #{0} appears on GitHub under your account, where others can see it.', p.number) }[ev];
      if (await ask(ctx, s, T('Submit this review?'), what, T('Submit Review'))) {
        const res = await gpost(ctx, 'prs/review', { number: p.number, event: ev, body: text });
        if (res.error) ctx.toast(res.error, true); else { ctx.toast(T('Review submitted')); s.panel = null; s.panelText = ''; drop(s, 'pr'); }
      }
      remount();
    });
    on('comment', async () => {
      const text = s.panelText.trim();
      if (!text) { ctx.toast(T('Write a comment first.'), true); ta?.focus(); return; }
      if (await ask(ctx, s, T('Post this comment?'), T('It appears on GitHub under your account, where others can see it.'), T('Post'))) {
        const res = await gpost(ctx, 'prs/comment', { number: p.number, body: text });
        if (res.error) ctx.toast(res.error, true); else { ctx.toast(T('Comment posted')); s.panel = null; s.panelText = ''; drop(s, `pr:${p.number}`); }
      }
      remount();
    });
  };
  const openPanel = (kind) => {
    if (s.panel !== kind) s.panelText = '';
    s.panel = s.panel === kind ? null : kind;
    showPanel();
    const box = body.querySelector('#gh-panel');
    if (s.panel && box) { box.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); box.querySelector('textarea')?.focus(); }
  };
  body.querySelectorAll('[data-pa]').forEach((b) => { if (b.dataset.pa !== 'refresh') b.onclick = () => prAction(b.dataset.pa); });
  const prAction = async (a) => {
    if (a === 'merge' || a === 'review' || a === 'comment') return openPanel(a);
    if (a === 'web') return openSafeUrl(p.url);
    if (a === 'draft') {
      const ok = await ask(ctx, s, p.draft ? T('Mark #{0} ready for review?', p.number) : T('Convert #{0} to a draft?', p.number), p.draft ? T('Reviewers see that it is ready, and it can be merged.') : T('It can’t be merged until it is marked ready again.'), p.draft ? T('Mark Ready') : T('Convert to Draft'));
      if (ok) {
        const res = await gpost(ctx, 'prs/update', { number: p.number, draft: !p.draft });
        ctx.toast(res.error || (p.draft ? T('Marked ready for review') : T('Converted to a draft')), !!res.error);
        drop(s, 'pr');
      }
      return remount();
    }
    if (a === 'checkout') {
      if (!(await ask(ctx, s, T('Check out #{0}?', p.number), T('Its branch is fetched and checked out here as pr-{0}. Commit or stash your own changes first.', p.number), T('Check Out')))) return remount();
      const c = await ctx.api('/api/git/checkout-pr', { method: 'POST', body: JSON.stringify({ workspace: ctx.ws, number: p.number }) }).catch((e) => ({ error: e.message }));
      ctx.toast(c.error || T('Checked out {0}', c.branch), !!c.error);
      if (c.error) return remount();
      ctx.closeModal(); ctx.rerender?.();
      return;
    }
    if (a === 'ai') {
      const pending = threads.filter((t) => !t.isResolved).map((t) => `- ${t.path}:${t.line ?? '?'}\n${t.comments.map((c) => `  ${c.author}: ${c.body}`).join('\n')}`);
      const text = [`Pull Request #${p.number}: ${p.title}`, `${p.author}, ${p.head} → ${p.base}, ${p.url}`, '', p.body || '(no description)', ...(pending.length ? ['', 'Unresolved review threads:', ...pending] : []), '', ...(p.files || []).map((f) => `--- ${f.path} (${f.status}, +${f.additions} -${f.deletions})\n${f.patch || '(no line changes shown)'}`)].join('\n').slice(0, 120000);
      ctx.attachText(`pull-request-${p.number}.txt`, text);
      ctx.setInput(T('Review this pull request: what it changes, whether it is right, and what should be fixed before it is merged.'));
      ctx.closeModal();
    }
  };
  // Files: side by side, which are open, and a comment on any line straight to GitHub.
  body.querySelector('[data-sbs]').onchange = (e) => { uiOf(ctx.ws).sbs = e.target.checked; s.keepScroll = document.querySelector('#modal')?.scrollTop || 0; ghRender(ctx, s); };
  body.querySelectorAll('.gh-file').forEach((d) => d.addEventListener('toggle', () => { const k = `${p.number}\n${d.dataset.path}`; if (d.open) s.openFiles.add(k); else s.openFiles.delete(k); }));
  const startInline = (t, value = '') => {
    const fileEl = t.closest('[data-path]'); if (!fileEl) return;
    const path = fileEl.dataset.path; const ds = t.dataset.side; const line = Number(t.dataset.ln);
    lineEditor(ctx, t, {
      placeholder: T('Comment on Line {0} (Markdown)', line), okText: T('Comment on GitHub…'), value,
      onCancel: () => { s.inlineDraft = null; },
      onOk: async (text) => {
        s.inlineDraft = { number: p.number, path, ds, line, text };
        if (await ask(ctx, s, T('Post this review comment?'), T('It appears on GitHub on {0}, line {1}, under your account, where others can see it.', path, line), T('Post'))) {
          const res = await gpost(ctx, 'prs/inline-comment', { number: p.number, path, line, side: ds === 'L' ? 'LEFT' : 'RIGHT', body: text });
          if (res.error) ctx.toast(res.error, true); else { ctx.toast(T('Review comment posted')); s.inlineDraft = null; drop(s, `pr:${p.number}`); }
        }
        remount();
      },
    });
  };
  linePlus(body.querySelector('#gh-files'), T('Comment on This Line on GitHub'), (t) => startInline(t));
  // Review threads: reply, resolve.
  const openReply = (card, t, value = '') => {
    const slot = card.querySelector('.gh-reply');
    slot.innerHTML = `<div class="g-commit"><textarea rows="3" class="notranslate" placeholder="${esc(T('Your Reply (Markdown)'))}"></textarea><div class="aux-actions"><button type="button" class="aux-mini primary" data-rp="ok">${esc(T('Reply on GitHub…'))}</button><button type="button" class="aux-mini" data-rp="cancel">${esc(T('Cancel'))}</button></div></div>`;
    const ta = slot.querySelector('textarea'); ta.value = value; cursorLater(() => ta.focus(), 60);
    slot.querySelector('[data-rp=cancel]').onclick = () => { slot.innerHTML = ''; s.replyDraft = null; };
    slot.querySelector('[data-rp=ok]').onclick = async () => {
      const text = ta.value.trim(); if (!text) { ta.focus(); return; }
      const root = t.comments[0];
      if (!root?.id) { ctx.toast(T('This thread can’t be answered from here.'), true); return; }
      s.replyDraft = { number: p.number, key: t.key, text };
      if (await ask(ctx, s, T('Post this reply?'), T('It appears on GitHub under your account, where others can see it.'), T('Post'))) {
        const res = await gpost(ctx, 'prs/inline-comment', { number: p.number, inReplyTo: root.id, body: text });
        if (res.error) ctx.toast(res.error, true); else { ctx.toast(T('Reply posted')); s.replyDraft = null; drop(s, `pr:${p.number}`); }
      }
      remount();
    };
  };
  body.querySelectorAll('.gh-thread').forEach((card) => {
    const t = threads[Number(card.dataset.ti)];
    card.querySelector('[data-ta=reply]').onclick = () => openReply(card, t);
    const rb = card.querySelector('[data-ta=resolve]');
    if (rb) rb.onclick = async () => {
      if (await ask(ctx, s, t.isResolved ? T('Unresolve this thread?') : T('Resolve this thread?'), T('The change shows on GitHub under your account.'), t.isResolved ? T('Unresolve') : T('Resolve'))) {
        const res = await gpost(ctx, 'prs/resolve-thread', { threadId: t.id, resolved: !t.isResolved });
        ctx.toast(res.error || (t.isResolved ? T('Thread unresolved') : T('Thread resolved')), !!res.error);
        drop(s, `pr:${p.number}`);
      }
      remount();
    };
  });
  // Back where it was: scroll position, an open panel, a comment or reply not posted yet.
  if (s.panel) showPanel();
  restoreScroll(s);
  const d = s.inlineDraft;
  if (d && d.number === p.number) {
    const fileEl = [...body.querySelectorAll('.gh-file')].find((x) => x.dataset.path === d.path);
    const t = fileEl?.querySelector(`[data-side="${d.ds}"][data-ln="${d.line}"]`);
    if (t) { fileEl.open = true; startInline(t, d.text); t.scrollIntoView({ block: 'center' }); } else s.inlineDraft = null;
  }
  const rd = s.replyDraft;
  if (rd && rd.number === p.number) {
    const i = threads.findIndex((t) => t.key === rd.key);
    const card = body.querySelector(`.gh-thread[data-ti="${i}"]`);
    if (card) openReply(card, threads[i], rd.text); else s.replyDraft = null;
  }
}

// -- issues
function issueRow(ctx, i) {
  const { esc } = ctx;
  const meta = [`<span class="notranslate">${esc(i.author)}</span>`, esc(ago(i.updated)), i.comments ? `<span style="display:inline-flex;align-items:center;gap:var(--gap-3)">${ic('note')}${Number(i.comments)}</span>` : ''].filter(Boolean).join(' · ');
  return `<div class="aux-card gh-row" data-issue="${Number(i.number)}" role="button" tabindex="0" style="${rowCss}">${toneIcon(i.state === 'open' ? 'ok' : 'off', ic(i.state === 'open' ? 'circle-dot' : 'circle-check', 14))}
    <div style="flex:1;min-width:0"><div style="font-weight:600;font-size:13px;display:flex;gap:var(--gap-6);align-items:center;flex-wrap:wrap"><span class="muted">#${Number(i.number)}</span><span class="notranslate">${esc(i.title)}</span>${labelsHtml(esc, i.labels)}</div>
    <div class="muted" style="font-size:11.5px;margin-top:2px">${meta}</div></div></div>`;
}
async function ghIssueList(ctx, s, body, force = false) {
  const { esc, T } = ctx;
  body.innerHTML = `<div class="gh-toolbar" style="${toolbarCss}">${segHtml(esc, [['open', T('Open')], ['closed', T('Closed')]], s.issueState, 'issue')}${searchHtml(esc, 'gh-issue-q', s.issueQ, T('Search Issues'))}<button type="button" class="btn small primary" data-new style="display:inline-flex;align-items:center;gap:var(--gap-6)">${ic('plus')}${esc(T('New Issue…'))}</button></div><div class="gh-list" style="display:flex;flex-direction:column;gap:var(--gap-6)"></div>`;
  const list = body.querySelector('.gh-list');
  const load = async (f = false) => {
    const my = ++s.seq;
    list.innerHTML = loadingHtml(ctx);
    const params = { state: s.issueState, q: s.issueQ };
    const r = await cached(s, `issues:${JSON.stringify(params)}`, () => gget(ctx, 'issues', params), f);
    if (!live(s, my, list)) return;
    setRepo(r.repo);
    if (r.error) { renderGhError(ctx, s, list, r); return; }
    const empty = s.issueQ ? T('No issues match') : s.issueState === 'closed' ? T('No closed issues') : T('No open issues');
    list.innerHTML = (r.issues || []).map((i) => issueRow(ctx, i)).join('') || `<div class="aux-empty">${esc(empty)}</div>`;
    list.querySelectorAll('[data-issue]').forEach((rowEl) => clickable(rowEl, () => { s.view = { kind: 'issue', number: Number(rowEl.dataset.issue) }; s.panel = null; s.panelText = ''; ghRender(ctx, s); }));
  };
  wireSeg(body, 'issue', (v) => { s.issueState = v; load(); });
  wireSearch(body.querySelector('#gh-issue-q'), (v) => { s.issueQ = v; load(); });
  body.querySelector('[data-new]').onclick = () => { s.view = { kind: 'newissue' }; ghRender(ctx, s); };
  load(force);
}
async function ghIssue(ctx, s, body, force = false) {
  const { esc, T } = ctx;
  const md = mdOf(ctx);
  const n = s.view.number; const my = ++s.seq;
  body.innerHTML = backHtml(esc, T('Issues')) + loadingHtml(ctx);
  wireBack(ctx, s, body);
  const r = await cached(s, `issue:${n}`, () => gget(ctx, 'issues/get', { number: n }), force);
  if (!live(s, my, body)) return;
  setRepo(r.repo);
  if (r.error || !r.issue) {
    body.innerHTML = `${backHtml(esc, T('Issues'))}<div class="gh-err-slot"></div>`;
    renderGhError(ctx, s, body.querySelector('.gh-err-slot'), r.error ? r : { error: T('Issue not found') });
    wireBack(ctx, s, body);
    return;
  }
  const i = r.issue; const isOpen = i.state === 'open';
  const comments = i.comments || [];
  body.innerHTML = `${backHtml(esc, T('Issues'))}<div class="gh-issue">
    <h3 style="margin:2px 0 6px;font-size:17px;line-height:1.3"><span class="muted">#${i.number}</span> <span class="notranslate">${esc(i.title)}</span></h3>
    <div class="gh-meta" style="display:flex;gap:var(--gap-6);flex-wrap:wrap;align-items:center;font-size:12px">${isOpen ? badge(esc, T('Open'), 'ok') : badge(esc, T('Closed'), 'off')}<span class="muted">${fill(esc, T('Opened by {0} {1}', MARK(0), MARK(1)), `<span class="notranslate">${esc(i.author)}</span>`, esc(ago(i.created)))}</span>${labelsHtml(esc, i.labels)}${(i.assignees || []).length ? `<span class="muted">${fill(esc, T('Assigned to {0}', MARK(0)), `<span class="notranslate">${esc(i.assignees.join(', '))}</span>`)}</span>` : ''}</div>
    <div class="aux-actions" style="margin-top:10px"><button type="button" class="aux-mini" data-ia="comment">${esc(T('Comment…'))}</button><button type="button" class="aux-mini${isOpen ? ' danger' : ''}" data-ia="state">${esc(isOpen ? T('Close Issue') : T('Reopen Issue'))}</button><button type="button" class="aux-mini" data-ia="web" style="gap:var(--gap-5)">${ic('external')}${esc(T('Open on GitHub'))}</button><button type="button" class="aux-mini primary" data-ia="work" style="gap:var(--gap-5)">${ic('sparkles')}${esc(T('Work on Issue'))}</button></div>
    <div id="gh-panel"></div>
    <div class="md g-body notranslate">${i.body ? md(i.body) : `<span class="muted">${esc(T('No description'))}</span>`}</div>
    <div class="group-label" style="margin-top:14px">${esc(T('Comments ({0})', comments.length))}</div>
    ${comments.map((c) => commentHtml(ctx, c)).join('') || `<div class="muted" style="font-size:12px">${esc(T('No comments yet'))}</div>`}
  </div>`;
  wireBack(ctx, s, body);
  const remount = () => ghMount(ctx, s);
  const showPanel = () => {
    const box = body.querySelector('#gh-panel'); if (!box) return;
    box.innerHTML = s.panel === 'icomment' ? textPanel(ctx, T('Comment on #{0}', i.number), T('Your Comment (Markdown)'), 'comment', T('Post Comment')) : '';
    const ta = box.querySelector('#gh-panel-text');
    if (ta) { ta.value = s.panelText; ta.oninput = () => { s.panelText = ta.value; }; }
    const cancel = box.querySelector('[data-pf=cancel]'); if (cancel) cancel.onclick = () => { s.panel = null; s.panelText = ''; showPanel(); };
    const ok = box.querySelector('[data-pf=comment]');
    if (ok) ok.onclick = async () => {
      const text = s.panelText.trim();
      if (!text) { ctx.toast(T('Write a comment first.'), true); ta?.focus(); return; }
      if (await ask(ctx, s, T('Post this comment?'), T('It appears on GitHub under your account, where others can see it.'), T('Post'))) {
        const res = await gpost(ctx, 'issues/comment', { number: i.number, body: text });
        if (res.error) ctx.toast(res.error, true); else { ctx.toast(T('Comment posted')); s.panel = null; s.panelText = ''; drop(s, `issue:${i.number}`, 'issues:'); }
      }
      remount();
    };
  };
  body.querySelector('[data-ia=comment]').onclick = () => {
    if (s.panel !== 'icomment') s.panelText = '';
    s.panel = s.panel === 'icomment' ? null : 'icomment';
    showPanel();
    body.querySelector('#gh-panel textarea')?.focus();
  };
  body.querySelector('[data-ia=web]').onclick = () => openSafeUrl(i.url);
  body.querySelector('[data-ia=state]').onclick = async () => {
    if (await ask(ctx, s, isOpen ? T('Close issue #{0}?', i.number) : T('Reopen issue #{0}?', i.number), T('The change shows on GitHub under your account.'), isOpen ? T('Close Issue') : T('Reopen Issue'))) {
      const res = await gpost(ctx, 'issues/update', { number: i.number, state: isOpen ? 'closed' : 'open' });
      ctx.toast(res.error || (isOpen ? T('Issue closed') : T('Issue reopened')), !!res.error);
      drop(s, `issue:${i.number}`, 'issues:');
    }
    remount();
  };
  body.querySelector('[data-ia=work]').onclick = () => {
    const text = [`Issue #${i.number}: ${i.title}`, i.url, `State: ${i.state} · Author: ${i.author}${(i.labels || []).length ? ` · Labels: ${i.labels.join(', ')}` : ''}`, '', i.body || '(no description)', ...(comments.length ? ['', 'Comments:', ...comments.map((c) => `--- ${c.author} (${c.when}):\n${c.body}`)] : [])].join('\n').slice(0, 120000);
    ctx.attachText(`issue-${i.number}.md`, text);
    ctx.setInput(T('Work on issue #{0}: read the attached issue, find the code it is about, make the change, and explain what you did.', i.number));
    ctx.closeModal();
  };
  if (s.panel === 'icomment') showPanel();
  restoreScroll(s);
}
async function ghNewIssue(ctx, s, body) {
  const { esc, T } = ctx;
  ++s.seq;
  if (!s.newIssue) s.newIssue = { title: '', body: '', labels: '' };
  const d = s.newIssue;
  body.innerHTML = `${backHtml(esc, T('Issues'))}
    <h3 style="margin:2px 0 12px;font-size:16px">${esc(T('New Issue'))}</h3>
    <div class="field"><label for="ni-title">${esc(T('Title'))}</label><input type="text" id="ni-title" class="notranslate" value="${esc(d.title)}"></div>
    <div class="field"><label for="ni-body">${esc(T('Description'))}</label><textarea id="ni-body" class="notranslate" placeholder="${esc(T('What happens, what should happen, and how to see it (Markdown)'))}">${esc(d.body)}</textarea></div>
    <div class="field"><label for="ni-labels">${esc(T('Labels'))}</label><input type="text" id="ni-labels" class="notranslate" value="${esc(d.labels)}" placeholder="bug, ui" spellcheck="false"><div class="help">${esc(T('Separate labels with commas. They must already exist in the repository.'))}</div></div>
    <div class="aux-actions" style="justify-content:flex-end;margin-top:12px"><button type="button" class="btn" data-ni="cancel">${esc(T('Cancel'))}</button><button type="button" class="btn primary" data-ni="create">${esc(T('Create Issue'))}</button></div>`;
  const sync = () => { d.title = body.querySelector('#ni-title').value; d.body = body.querySelector('#ni-body').value; d.labels = body.querySelector('#ni-labels').value; };
  body.querySelectorAll('input, textarea').forEach((x) => x.addEventListener('input', sync));
  const leave = () => { s.newIssue = null; };
  wireBack(ctx, s, body, leave);
  body.querySelector('[data-ni=cancel]').onclick = () => { leave(); s.view = null; ghRender(ctx, s); };
  body.querySelector('[data-ni=create]').onclick = async () => {
    sync();
    if (!d.title.trim()) { ctx.toast(T('Give the issue a title first.'), true); body.querySelector('#ni-title').focus(); return; }
    const repo = s.auth?.repo ? `${s.auth.repo.owner}/${s.auth.repo.repo}` : '';
    if (!(await ask(ctx, s, T('Create this issue?'), repo ? T('It is created on GitHub in {0}, where others can see it.', repo) : T('It is created on GitHub, where others can see it.'), T('Create Issue')))) return ghMount(ctx, s);
    const labels = d.labels.split(',').map((x) => x.trim()).filter(Boolean);
    const res = await gpost(ctx, 'issues/create', { title: d.title.trim(), body: d.body, labels });
    if (res.error) { ctx.toast(res.error, true); return ghMount(ctx, s); }
    ctx.toast(T('Opened issue #{0}', res.number));
    s.newIssue = null; drop(s, 'issues:'); s.view = { kind: 'issue', number: res.number }; s.keepScroll = null;
    ghMount(ctx, s);
  };
}

// -- Actions
const runTone = (r) => (r.status === 'completed' ? checkTone(r.conclusion || 'success') : 'wait');
const runLabel = (T, r) => {
  if (r.status !== 'completed') return { in_progress: Tl('running'), queued: T('Queued'), waiting: Tl('waiting'), requested: T('Queued'), pending: T('Queued') }[r.status] || r.status || '';
  return { success: T('Passed'), failure: T('Failed'), cancelled: T('Cancelled'), skipped: T('Skipped'), timed_out: T('Timed Out'), action_required: T('Action Required'), neutral: T('Neutral'), startup_failure: T('Failed'), stale: T('Stale') }[r.conclusion] || r.conclusion || T('Done');
};
async function ghRuns(ctx, s, body, force = false) {
  const { esc, T } = ctx;
  const my = ++s.seq;
  if (!s.branch) {
    body.innerHTML = loadingHtml(ctx);
    const st = await gget(ctx, 'status');
    if (!live(s, my, body)) return;
    s.branch = st.branch || '';
  }
  body.innerHTML = `<div class="gh-toolbar" style="${toolbarCss}">${s.branch ? `<label class="check" style="margin:0"><input type="checkbox" id="gh-runs-mine" ${s.runsMine ? 'checked' : ''}><span>${fill(esc, T('Only {0}', MARK(0)), `<span class="mono notranslate">${esc(s.branch)}</span>`)}</span></label>` : ''}<span style="flex:1"></span><button type="button" class="aux-mini" data-refresh style="gap:var(--gap-5)">${ic('refresh')}${esc(T('Refresh'))}</button></div><div class="gh-list" style="display:flex;flex-direction:column;gap:var(--gap-6)"></div>`;
  const list = body.querySelector('.gh-list');
  const remount = () => ghMount(ctx, s);
  const runCard = (run) => {
    const tone = runTone(run); const isOpen = s.openRun === run.id;
    return `<div class="aux-card gh-run" data-run="${Number(run.id)}" style="padding:8px 11px;gap:4px">
      <div class="gh-run-head" data-toggle role="button" tabindex="0" aria-expanded="${isOpen}" style="display:flex;align-items:center;gap:8px;cursor:pointer">${toneIcon(tone)}<span class="notranslate" style="flex:1;min-width:0;font-weight:600;font-size:13px;overflow-wrap:anywhere">${esc(run.name || '')}</span>${badge(esc, runLabel(T, run), tone)}<span class="muted" style="display:inline-flex${isOpen ? ';transform:rotate(180deg)' : ''}">${ic('chev')}</span></div>
      <div class="muted" style="font-size:11.5px;display:flex;gap:var(--gap-5);align-items:center;flex-wrap:wrap">${ICON.branch(12)}<span class="mono notranslate">${esc(run.branch || '')}</span>·<span class="mono notranslate">${esc(run.sha || '')}</span>·<span class="notranslate">${esc(run.event || '')}</span>·<span>${esc(ago(run.created))}</span></div>
      <div class="gh-jobs"></div></div>`;
  };
  const fillJobs = async (card, run) => {
    const box = card.querySelector('.gh-jobs');
    if (s.openRun !== run.id) { box.innerHTML = ''; return; }
    box.innerHTML = loadingHtml(ctx);
    const r = await cached(s, `jobs:${run.id}`, () => gget(ctx, 'actions/jobs', { runId: run.id }), run.status !== 'completed');
    if (!box.isConnected || s.openRun !== run.id) return;
    if (r.error) { box.innerHTML = errHtml(esc, r.error); return; }
    const jobs = r.jobs || [];
    const failed = run.status === 'completed' && ['failure', 'cancelled', 'timed_out', 'startup_failure'].includes(run.conclusion);
    box.innerHTML = `<div class="aux-actions" style="margin:4px 0">${failed ? `<button type="button" class="aux-mini" data-rx="rerun" style="gap:var(--gap-5)">${ic('refresh')}${esc(T('Rerun Failed Jobs'))}</button>` : ''}<button type="button" class="aux-mini" data-rx="web" style="gap:var(--gap-5)">${ic('external')}${esc(T('Open on GitHub'))}</button></div>
      ${jobs.map((j) => {
        const jt = j.status === 'completed' ? checkTone(j.conclusion || 'success') : 'wait';
        return `<div class="gh-job" data-job="${Number(j.id)}" style="border-top:1px solid var(--line);padding-top:6px;margin-top:4px">
          <div style="display:flex;align-items:center;gap:var(--gap-7);flex-wrap:wrap">${toneIcon(jt)}<span class="notranslate" style="flex:1;min-width:0;font-size:12.5px">${esc(j.name || '')}</span><button type="button" class="aux-mini" data-jx="log">${esc(s.openJob === j.id ? T('Hide Log') : T('View Log'))}</button>${jt === 'bad' ? `<button type="button" class="aux-mini primary" data-jx="fix" style="gap:var(--gap-5)">${ic('sparkles')}${esc(T('Ask AI to Fix'))}</button>` : ''}</div>
          ${(j.steps || []).map((x) => `<div class="muted" style="font-size:11.5px;margin-left:21px">${esc(x.conclusion === 'failure' ? T('Failed Step:') : T('Running Step:'))} <span class="notranslate">${esc(x.name)}</span></div>`).join('')}
          <div class="gh-log-slot"></div></div>`;
      }).join('') || `<div class="muted" style="font-size:12px">${esc(T('No jobs in this run'))}</div>`}`;
    const rr = box.querySelector('[data-rx=rerun]');
    if (rr) rr.onclick = async () => {
      if (await ask(ctx, s, T('Rerun the failed jobs of {0}?', run.name), T('GitHub starts the failed jobs of this run again.'), T('Rerun'))) {
        const res = await gpost(ctx, 'actions/rerun', { runId: run.id });
        ctx.toast(res.error || T('The failed jobs are running again.'), !!res.error);
        drop(s, 'runs:', `jobs:${run.id}`);
      }
      remount();
    };
    box.querySelector('[data-rx=web]').onclick = () => openSafeUrl(run.url);
    const logOf = (j) => cached(s, `log:${j.id}`, () => gget(ctx, 'actions/job-logs', { jobId: j.id }), j.status !== 'completed');
    const showLog = async (jobEl, j) => {
      const slot = jobEl.querySelector('.gh-log-slot');
      if (s.openJob !== j.id) { slot.innerHTML = ''; return; }
      slot.innerHTML = loadingHtml(ctx);
      const lr = await logOf(j);
      if (!slot.isConnected || s.openJob !== j.id) return;
      if (lr.error) { slot.innerHTML = errHtml(esc, lr.error); return; }
      slot.innerHTML = `<pre class="task-log gh-log notranslate" style="max-height:42vh;margin:6px 0 2px">${esc(String(lr.logs || '').replace(/\r/g, '') || T('The log is empty.'))}</pre>`;
      const pre = slot.querySelector('pre'); pre.scrollTop = pre.scrollHeight;
    };
    box.querySelectorAll('.gh-job').forEach((jobEl) => {
      const j = jobs.find((x) => Number(x.id) === Number(jobEl.dataset.job)); if (!j) return;
      jobEl.querySelector('[data-jx=log]').onclick = (e) => { s.openJob = s.openJob === j.id ? null : j.id; e.target.textContent = s.openJob === j.id ? T('Hide Log') : T('View Log'); showLog(jobEl, j); };
      const fx = jobEl.querySelector('[data-jx=fix]');
      if (fx) fx.onclick = async () => {
        fx.disabled = true;
        const lr = await logOf(j);
        if (!fx.isConnected) return;
        fx.disabled = false;
        if (lr.error) { ctx.toast(lr.error, true); return; }
        const steps = (j.steps || []).filter((x) => x.conclusion === 'failure').map((x) => x.name);
        ctx.attachText(`ci-log-${j.id}.txt`, [`Workflow: ${run.name}`, `Job: ${j.name} (${j.conclusion || j.status})`, `Branch: ${run.branch} @ ${run.sha}`, `Run: ${run.url}`, ...(steps.length ? [`Failed steps: ${steps.join(', ')}`] : []), '', String(lr.logs || '').replace(/\r/g, '').slice(-20000)].join('\n'));
        ctx.setInput(T('This CI job failed. Read the attached log, find the cause in the code, fix it, and tell me what was wrong.'));
        ctx.closeModal();
      };
      if (s.openJob === j.id) showLog(jobEl, j);
    });
  };
  const load = async (f = false) => {
    const mine = ++s.seq;
    list.innerHTML = loadingHtml(ctx);
    const branch = s.runsMine ? s.branch : '';
    const r = await cached(s, `runs:${branch}`, () => gget(ctx, 'actions/runs', { branch, limit: 20 }), f);
    if (!live(s, mine, list)) return;
    setRepo(r.repo);
    if (r.error) { renderGhError(ctx, s, list, r); return; }
    const runs = r.runs || [];
    list.innerHTML = runs.map(runCard).join('') || `<div class="aux-empty">${esc(branch ? T('No workflow runs on this branch yet') : T('No workflow runs yet'))}</div>`;
    const cards = () => [...list.querySelectorAll('.gh-run')].map((c) => [c, runs.find((x) => Number(x.id) === Number(c.dataset.run))]).filter(([, x]) => x);
    // One run open at a time: its head (chevron) is redrawn and its jobs loaded; the others close.
    const wireHeads = () => cards().forEach(([c, x]) => clickable(c.querySelector('[data-toggle]'), () => {
      s.openRun = s.openRun === x.id ? null : x.id; s.openJob = null;
      cards().forEach(([c2, y]) => {
        const fresh = document.createElement('div'); fresh.innerHTML = runCard(y);
        c2.querySelector('.gh-run-head').replaceWith(fresh.querySelector('.gh-run-head'));
        fillJobs(c2, y);
      });
      wireHeads();
    }));
    wireHeads();
    cards().forEach(([c, x]) => { if (s.openRun === x.id) fillJobs(c, x); });
    restoreScroll(s);
  };
  const mineBox = body.querySelector('#gh-runs-mine');
  if (mineBox) mineBox.onchange = () => { s.runsMine = mineBox.checked; s.openRun = null; s.openJob = null; load(); };
  body.querySelector('[data-refresh]').onclick = () => { drop(s, 'runs:', 'jobs:', 'log:'); load(true); };
  load(force);
}

// -- repositories
async function ghRepos(ctx, s, body, force = false) {
  const { esc, T } = ctx;
  body.innerHTML = `<div class="gh-toolbar" style="${toolbarCss}">${searchHtml(esc, 'gh-repo-q', s.repoQ, T('Search GitHub Repositories'))}</div><div class="gh-list" style="display:flex;flex-direction:column;gap:var(--gap-6)"></div>`;
  const list = body.querySelector('.gh-list');
  const load = async (f = false) => {
    const my = ++s.seq;
    list.innerHTML = loadingHtml(ctx);
    const r = await cached(s, `repos:${s.repoQ}`, () => gget(ctx, 'repos', { q: s.repoQ, limit: 30 }), f);
    if (!live(s, my, list)) return;
    if (r.error) { renderGhError(ctx, s, list, r); return; }
    const repos = r.repos || [];
    list.innerHTML = repos.map((x, idx) => `<div class="aux-card gh-repo" data-i="${idx}" style="flex-direction:row;align-items:flex-start;gap:var(--gap-9);padding:9px 11px"><span class="muted" style="display:inline-flex;margin-top:2px">${ic('box', 14)}</span>
      <div style="flex:1;min-width:0"><div style="font-weight:600;font-size:13px;display:flex;gap:var(--gap-6);align-items:center;flex-wrap:wrap"><span class="notranslate" style="overflow-wrap:anywhere">${esc(x.fullName)}</span>${x.private ? `<span class="cust-badge" style="gap:var(--gap-3)">${ic('lock')}${esc(T('Private'))}</span>` : ''}</div>
      ${x.description ? `<div class="muted notranslate" style="font-size:12px;margin-top:2px">${esc(x.description)}</div>` : ''}
      <div class="muted" style="font-size:11.5px;margin-top:2px;display:flex;gap:var(--gap-5);align-items:center;flex-wrap:wrap">${ICON.branch(12)}<span class="mono notranslate">${esc(x.defaultBranch || '')}</span>·<span>${esc(ago(x.updated))}</span></div></div>
      <div class="aux-actions" style="margin:0;flex:none"><button type="button" class="aux-mini" data-rp="web" title="${esc(T('Open on GitHub'))}" aria-label="${esc(T('Open on GitHub'))}">${ic('external')}</button><button type="button" class="aux-mini primary" data-rp="clone" style="gap:var(--gap-5)">${ic('download')}${esc(T('Clone…'))}</button></div></div>`).join('') || `<div class="aux-empty">${esc(s.repoQ ? T('No repositories match') : T('No repositories found for your account'))}</div>`;
    list.querySelectorAll('.gh-repo').forEach((card) => {
      const repo = repos[Number(card.dataset.i)];
      card.querySelector('[data-rp=web]').onclick = () => openSafeUrl(repo.url);
      card.querySelector('[data-rp=clone]').onclick = async () => {
        s.keepScroll = document.querySelector('#modal')?.scrollTop || 0;
        const v = await ctx.formDialog(T('Clone {0}', repo.fullName), [
          { key: 'dest', label: T('Destination Folder'), value: `~/Documents/${repo.name}`, required: true, browse: 'clone', under: repo.name },
          { key: 'branch', label: T('Branch (empty: the default branch)'), placeholder: repo.defaultBranch || 'main' },
          { key: 'project', label: T('Add It as a Project'), value: 'yes', options: [['yes', T('Yes')], ['no', T('No')]] },
        ], T('Clone'));
        if (!v) return ghMount(ctx, s);
        ctx.toast(T('Cloning {0}…', repo.fullName));
        const res = await gpost(ctx, 'clone', { url: repo.cloneUrl, dest: v.dest.trim(), branch: v.branch.trim() });
        if (res.code === 'GH_CLI_SETUP_REQUIRED') return openGhSetupModal(ctx, res.ghSetup || null, { onDone: () => { s.cache.clear(); s.auth = null; ghMount(ctx, s); } });
        if (res.error) { ctx.toast(res.error, true); return ghMount(ctx, s); }
        let msg = T('Cloned to {0}', res.path);
        if (v.project === 'yes') {
          const proj = await ctx.api('/api/projects', { method: 'POST', body: JSON.stringify({ path: res.path, name: repo.name }) }).catch((e) => ({ error: e.message }));
          if (proj?.error) ctx.toast(proj.error, true);
          else { msg = T('Cloned to {0} and added it as a project.', res.path); ctx.onProjectAdded?.(proj); }
        }
        ctx.toast(msg);
        ghMount(ctx, s);
      };
    });
    restoreScroll(s);
  };
  wireSearch(body.querySelector('#gh-repo-q'), (v) => { s.repoQ = v; load(); });
  load(force);
}
