// The page's half of interactive replies (public/genui.js) and of web pictures in answers (public/webpics.js): turns a
// message's ```ui blocks into live interface, remembers what was picked or typed in the message (m.ui), keeps the live
// numbers up to date, sends answers back as the user's next message, and draws found pictures with their source.
import { readUi, uiHtml, isUiFence, fill, evaluate, showValue, firstValues, formsIn, controlsIn, formMessage, sortKey, SERIES_COLORS, escapeHtml as esc } from '/genui.js';
import { cleanPicture } from '/webpics.js';
import { textHash } from '/chatnotes.js';

const blocks = new Map(); // key -> { r, live, when, values, sent, view, m, i, s }
const KEEP = 300;
let ctx = null; // the message being drawn: { s, m, i (its next block), typing }
let api = {}; // what app.js gives: { md, inline, T, lang(), send(s, text), save(s), toast, viewer, paintRange }
let nested = false;

export function setupUiView(given) {
  api = given;
  window.renderUi = renderBlock; // public/markdown.js calls these while it draws a reply
  window.webPicture = pictureHtml;
  window.webPictureRow = rowHtml;
  wire();
}
// Draws a message's Markdown with its blocks tied to the message.
export function withMessage(s, m, typing, draw) {
  const was = ctx; ctx = { s, m, i: 0, typing };
  try { return draw(); } finally { ctx = was; }
}

// ------------------------------------------------------------------ blocks
// info: the words after ```; closed: is the block's end there. null: not a ui block (it is drawn as code); so is one
// outside a message (the thought process, a plan, an artifact).
function renderBlock(body, info, closed) {
  const c = ctx;
  if (!isUiFence(info) || nested || !c) return null;
  const i = c.i++;
  const open = !closed && c.typing;
  if (open) { // still being written: what is there so far, not clickable yet
    const r = readUi(body, { partial: true });
    return `<div class="gu building" inert>${r.parts.length ? draw(r, { values: firstValues(r.controls) }).html : ''}<div class="gu-wait"><span class="spin"></span>${esc(api.T('Building…'))}</div></div>`;
  }
  let r = readUi(body, { partial: !closed });
  if (!r.ok || !r.parts.length) {
    if (/[{[]/.test(body)) return null; // JSON nobody can read: shown as it was written
    if (!body.trim()) return '';
    r = { ok: true, parts: [{ type: 'text', text: body }], controls: [] }; // plain words in a ui block
  }
  const hash = textHash(body);
  const key = `${c.m.id}:${i}:${hash}`;
  const saved = c.m.ui?.[i]; const mine = saved && saved.h === hash ? saved : null;
  const old = blocks.get(key);
  const b = { r, i, h: hash, m: c.m, s: c.s, values: { ...firstValues(r.controls), ...(old?.values || mine?.values || {}) }, sent: { ...(old?.sent || mine?.sent || {}) }, view: { ...(old?.view || mine?.view || {}) } }; // (old: what is on screen, also a slider still being moved)
  const { html, live, when } = draw(r, b);
  Object.assign(b, { live, when });
  blocks.delete(key); blocks.set(key, b);
  if (blocks.size > KEEP) blocks.delete(blocks.keys().next().value);
  return `<div class="gu notranslate" data-gu="${esc(key)}" data-nk="gu:${esc(key)}">${html}</div>`;
}
function draw(r, b) {
  nested = true;
  try { return uiHtml(r.parts, { values: b.values, sent: b.sent || {}, view: b.view || {}, md: api.md, inline: api.inline, picture: (src, alt, kind) => partPicture(src, alt, kind), T: api.T, locale: api.lang() }); }
  finally { nested = false; }
}
const rootOf = (el) => el?.closest?.('.gu[data-gu]');
const blockOf = (root) => (root ? blocks.get(root.dataset.gu) : null);

function keep(b) {
  (b.m.ui ||= {})[b.i] = { h: b.h, values: b.values, sent: b.sent, view: b.view };
  api.save(b.s);
}
// Values changed: the live places are filled again where they stand, so a control being moved stays as it is.
function refresh(root, b) {
  nested = true;
  try {
    for (const el of root.querySelectorAll('[data-gu-live]')) { const f = b.live[+el.dataset.guLive]; if (f) { const html = f(b.values); if (el.guWas !== html) { el.innerHTML = html; el.guWas = html; } } }
    for (const el of root.querySelectorAll('[data-gu-when]')) el.classList.toggle('hidden', !b.when[+el.dataset.guWhen]?.(b.values));
  } finally { nested = false; }
}
// Two controls with the same id show the same value (a slider and the number beside it).
function mirror(root, b, id, except) {
  const v = b.values[id];
  for (const el of root.querySelectorAll('[data-gu-id]')) {
    if (el === except || el.dataset.guId !== id) continue;
    if (el.type === 'checkbox') el.checked = !!v; else { el.value = v; if (el.type === 'range') api.paintRange(el); }
  }
  for (const el of root.querySelectorAll('[data-gu-out]')) if (el.dataset.guOut === id) el.textContent = showValue(Number(v), el.dataset.guFormat, api.lang());
  for (const box of root.querySelectorAll('[data-gu-choices]')) {
    if (box.dataset.guChoices !== id) continue;
    for (const o of box.querySelectorAll('[data-gu-pick]')) { let parsed; try { parsed = JSON.parse(o.dataset.guValue); } catch { continue; } const x = String(parsed); const on = Array.isArray(v) ? v.map(String).includes(x) : v !== '' && String(v) === x; o.classList.toggle('on', on); o.setAttribute('aria-checked', on ? 'true' : 'false'); }
  }
}
function setValue(root, b, id, v, el, done = true) {
  b.values[id] = v; mirror(root, b, id, el); refresh(root, b); if (done) keep(b);
}
function redraw(root, b) {
  const { html, live, when } = draw(b.r, b);
  Object.assign(b, { live, when }); root.innerHTML = html;
}
// An answer goes out as the user's next message, in the open, so the chat says what was picked.
function answer(b, id, text) {
  const t = String(text || '').trim(); if (!t || !api.send(b.s, t)) return false;
  if (id) { b.sent[id] = true; keep(b); }
  return true;
}
const labelOf = (control, v) => control?.options?.find((o) => String(o.value) === String(v))?.label ?? String(v);

async function click(e) {
  const root = rootOf(e.target); const b = blockOf(root); if (!b) return;
  const at = (sel) => e.target.closest(sel);
  let el;
  if ((el = at('[data-gu-tab]'))) {
    const box = el.closest('[data-gu-tabs]'); const i = +el.dataset.guTab;
    b.view[box.dataset.guTabs] = i;
    [...box.firstElementChild.children].forEach((x, k) => { x.classList.toggle('on', k === i); x.setAttribute('aria-selected', k === i ? 'true' : 'false'); });
    [...box.children].slice(1).forEach((x, k) => x.classList.toggle('hidden', k !== i));
    box.querySelectorAll('.gu-car').forEach(navState); keep(b); return;
  }
  if ((el = at('[data-gu-fold] > summary'))) { const d = el.parentElement; b.view[d.dataset.guFold] = !d.open; keep(b); return; } // (the click opens or closes it right after)
  if ((el = at('[data-gu-nav]'))) { const track = el.parentElement.querySelector('.gu-track'); track.scrollBy({ left: +el.dataset.guNav * Math.max(160, track.clientWidth * 0.8), behavior: 'smooth' }); return; }
  if ((el = at('[data-gu-view]'))) { const box = el.closest('[data-gu-chart]'); const id = box.dataset.guChart; b.view[id] = b.view[id] !== true; keep(b); redraw(root, b); return; }
  if ((el = at('[data-gu-copy]'))) { try { await navigator.clipboard.writeText(fill(el.dataset.guCopy, b.values, api.lang())); api.toast(api.T('Copied')); } catch { api.toast(api.T('Couldn’t copy'), true); } return; }
  if ((el = at('[data-gu-set]'))) { let set = {}; try { set = JSON.parse(el.dataset.guSet); } catch { /* nothing to set */ } if (set && typeof set === 'object' && !Array.isArray(set)) for (const [id, v] of Object.entries(set)) { if (id === '__proto__' || id === 'constructor' || id === 'prototype') continue; const known = b.r.controls.find((c) => c.id === id); const f = typeof v === 'string' && known && typeof known.value === 'number' ? evaluate(v, b.values) : v; b.values[id] = f ?? v; mirror(root, b, id, null); } refresh(root, b); keep(b); return; }
  if ((el = at('[data-gu-send]'))) { answer(b, '', fill(el.dataset.guSend, b.values, api.lang())); return; }
  if ((el = at('[data-gu-guess]'))) { const q = el.closest('[data-gu-quiz]').dataset.guQuiz; const [i, j] = el.dataset.guGuess.split(':').map(Number); b.view[q] = { ...(b.view[q] || {}), [i]: j }; keep(b); redraw(root, b); return; }
  if ((el = at('[data-gu-restart]'))) { delete b.view[el.closest('[data-gu-quiz]').dataset.guQuiz]; keep(b); redraw(root, b); return; }
  if ((el = at('[data-gu-again]'))) { const box = el.closest('[data-gu-form], [data-gu-choices]'); delete b.sent[box.dataset.guForm || box.dataset.guChoices]; keep(b); redraw(root, b); return; }
  if ((el = at('[data-gu-pick]'))) {
    const box = el.closest('[data-gu-choices]'); const id = box.dataset.guChoices; const many = /many/.test(box.dataset.guMode); const asks = /asks/.test(box.dataset.guMode);
    let v; try { v = JSON.parse(el.dataset.guValue); } catch { return; } const now = b.values[id];
    const next = many ? ((Array.isArray(now) ? now : []).map(String).includes(String(v)) ? now.filter((x) => String(x) !== String(v)) : [...(Array.isArray(now) ? now : []), v]) : v;
    setValue(root, b, id, next, null);
    if (asks && !many && answer(b, id, fill(el.dataset.guSays || labelOf(b.r.controls.find((c) => c.id === id), v), b.values, api.lang()))) redraw(root, b);
    return;
  }
  if ((el = at('[data-gu-submit]'))) {
    const form = el.closest('[data-gu-form]');
    if (form) {
      const f = formsIn(b.r.parts)[[...root.querySelectorAll('[data-gu-form]')].indexOf(form)]; if (!f) return;
      if (answer(b, form.dataset.guForm, formMessage(controlsIn(f.items), f.message, b.values, api.lang()))) redraw(root, b);
      return;
    }
    const id = el.closest('[data-gu-choices]').dataset.guChoices; const control = b.r.controls.find((c) => c.id === id); const now = Array.isArray(b.values[id]) ? b.values[id] : [];
    if (!now.length) { api.toast(api.T('Pick at least one first.')); return; }
    if (answer(b, id, now.map((v) => labelOf(control, v)).join(', '))) redraw(root, b);
  }
}
function input(e) {
  const el = e.target; const root = rootOf(el); const b = blockOf(root); if (!b) return;
  if (el.matches('[data-gu-filter]')) { filterTable(el); return; }
  if (!el.dataset.guId) return;
  const v = el.type === 'checkbox' ? el.checked : el.type === 'range' || el.type === 'number' ? (el.value === '' ? 0 : Number(el.value)) : el.tagName === 'SELECT' ? (b.r.controls.find((c) => c.id === el.dataset.guId)?.options?.[el.selectedIndex]?.value ?? el.value) : el.value;
  setValue(root, b, el.dataset.guId, v, el, e.type === 'change');
}
function filterTable(box) {
  const q = box.value.trim().toLowerCase(); const table = box.parentElement.querySelector('.gu-filter ~ .table-wrap table') || box.nextElementSibling?.querySelector('table');
  for (const tr of table?.tBodies[0]?.rows || []) tr.hidden = !!q && !tr.textContent.toLowerCase().includes(q);
}

// ------------------------------------------------------------------ tables sort by a click on a heading
// Every table in a reply, also a plain Markdown one: numbers and amounts as numbers, the rest as words; the third
// click puts the rows back as they were written.
function sortTable(th) {
  const table = th.closest('table'); const body = table?.tBodies[0]; if (!body || body.rows.length < 2) return;
  const i = th.cellIndex; const was = th.dataset.sort || ''; const dir = was === 'up' ? 'down' : was === 'down' ? '' : 'up';
  const rows = [...body.rows]; rows.forEach((r, k) => { r.guAt ??= k; });
  for (const h of th.parentElement.cells) { delete h.dataset.sort; h.removeAttribute('aria-sort'); }
  if (dir) { th.dataset.sort = dir; th.setAttribute('aria-sort', dir === 'up' ? 'ascending' : 'descending'); }
  const text = (r) => r.cells[i]?.textContent.trim() || ''; const nums = rows.map((r) => sortKey(text(r))); const numeric = nums.filter((n) => n !== null).length > rows.length / 2;
  const key = new Map(rows.map((r, k) => [r, numeric ? nums[k] : text(r)])); const s = dir === 'down' ? -1 : 1;
  const empty = (v) => v === null || v === '';
  rows.sort((a, b) => { if (!dir) return a.guAt - b.guAt; const x = key.get(a); const y = key.get(b); if (empty(x) || empty(y)) return empty(x) - empty(y) || a.guAt - b.guAt; return (numeric ? x - y : x.localeCompare(y, undefined, { numeric: true, sensitivity: 'base' })) * s || a.guAt - b.guAt; });
  body.append(...rows);
}

// ------------------------------------------------------------------ line charts: the values under the pointer
function hoverChart(e) {
  const area = e.target.closest?.('.gu-area');
  for (const other of document.querySelectorAll('.gu-tip:not(.hidden)')) if (!area?.contains(other)) { other.classList.add('hidden'); other.previousElementSibling?.classList.add('hidden'); }
  if (!area) return;
  const box = area.parentElement; let d = box.guData; if (!d) { try { d = box.guData = JSON.parse(box.dataset.guLine); } catch { return; } } const n = d?.l?.length || 0; if (!n) return;
  const r = area.getBoundingClientRect(); if (!r.width) return; const i = Math.max(0, Math.min(n - 1, Math.round(((e.clientX - r.left) / r.width) * (n - 1)))); const x = n > 1 ? (i / (n - 1)) * 100 : 50;
  const cross = area.querySelector('.gu-cross'); const tip = area.querySelector('.gu-tip');
  cross.style.left = `${x}%`; cross.innerHTML = d.s.map(([, v], k) => (v[i] ? `<b class="gu-dot" style="top:${v[i][0]}%;background:${SERIES_COLORS[k % SERIES_COLORS.length]}"></b>` : '')).join('');
  tip.innerHTML = `<div class="gu-tip-x">${esc(d.l[i])}</div>${d.s.map(([name, v], k) => (v[i] ? `<div><i style="background:${SERIES_COLORS[k % SERIES_COLORS.length]}"></i>${d.s.length > 1 ? `<span>${esc(name)}</span>` : ''}<b>${esc(v[i][1])}</b></div>` : '')).join('')}`;
  tip.classList.toggle('flip', x > 60); tip.style.left = `${x}%`;
  cross.classList.remove('hidden'); tip.classList.remove('hidden');
}

// ------------------------------------------------------------------ carousels: the arrows show only where there is more
function navState(car) {
  const t = car.querySelector('.gu-track'); if (!t) return;
  car.classList.toggle('at-start', t.scrollLeft < 4); car.classList.toggle('at-end', t.scrollLeft + t.clientWidth > t.scrollWidth - 4);
}
export const paintCarousels = (root) => root.querySelectorAll?.('.gu-car').forEach(navState);

// ------------------------------------------------------------------ pictures found on the web
// name (web:frog-hat-k3-1) -> { key, title, page, site, w, h, by, license }. Filled from the chats' messages: the
// picture itself is always loaded from this PC (/web-image/<key>), never from the site it came from.
const pictures = new Map();
// (an imported chat is someone else's file: every field is checked, a page only ever is a web address)
export function learnPictures(images) {
  for (const x of Array.isArray(images) ? images : []) {
    const p = cleanPicture(x); if (p) pictures.set(p.id, p);
  }
}
export function learnFromChat(s) { for (const m of s?.messages || []) { if (m.webImages) learnPictures(m.webImages.images); if (m.pics) learnPictures(m.pics); } }
export const pictureInfo = (id) => pictures.get(String(id || '').toLowerCase()) || null;
const srcOf = (x) => `/web-image/${x.key}`;
const shape = (x) => (x.w && x.h ? ` width="${x.w}" height="${x.h}"` : '');
const credit = (x) => [x.by, x.license].filter(Boolean).join(', ');
const img = (x, alt) => `<img src="${srcOf(x)}" alt="${esc(alt || x.title)}"${shape(x)} decoding="sync" data-wp-img>`;
const site = (x, cls = 'wp-site') => `<a class="${cls}" href="${esc(x.page)}" target="_blank" rel="noopener" title="${esc([x.page, credit(x)].filter(Boolean).join('\n'))}">${esc(x.site)}</a>`;

// One picture in a reply: large, its caption and source under it.
function pictureHtml(id, alt) {
  const x = pictureInfo(id); if (!x) return '';
  const cap = alt || x.title;
  return `<figure class="wp notranslate" data-nk="wp:${esc(x.id)}:${esc(textHash(cap))}"><button type="button" class="wp-pic" data-wp="${esc(x.id)}" aria-label="${esc(cap)}">${img(x, cap)}</button><figcaption>${cap ? `<span class="wp-cap">${esc(cap)}</span> ` : ''}<span class="wp-from">${esc(api.T('Source:'))} ${site(x, 'wp-link')}${credit(x) ? ` <span class="wp-by">(${esc(credit(x))})</span>` : ''}</span></figcaption></figure>`;
}
// Several next to each other: a row of equal height, each with its site on it; more than fit scroll sideways.
function rowHtml(list) {
  const have = list.map(({ id, alt }) => ({ x: pictureInfo(id), alt })).filter((p) => p.x);
  if (!have.length) return '';
  if (have.length === 1) return pictureHtml(have[0].x.id, have[0].alt);
  return `<div class="wp-row notranslate" data-nk="wpr:${esc(have.map((p) => p.x.id).join(','))}"><div class="gu-car"><button type="button" class="gu-nav prev" data-wp-nav="-1" aria-label="${esc(api.T('Previous'))}"><svg class="gu-ic" viewBox="0 0 24 24"><path d="m15 18-6-6 6-6"/></svg></button><div class="gu-track">${have.map(({ x, alt }) => `<figure class="wp tile" style="--ar:${(x.w && x.h ? Math.min(1.7, Math.max(0.62, x.w / x.h)) : 1).toFixed(3)}"><button type="button" class="wp-pic" data-wp="${esc(x.id)}" title="${esc(alt || x.title)}" aria-label="${esc(alt || x.title)}">${img(x, alt)}</button>${site(x)}</figure>`).join('')}</div><button type="button" class="gu-nav next" data-wp-nav="1" aria-label="${esc(api.T('Next'))}"><svg class="gu-ic" viewBox="0 0 24 24"><path d="m9 18 6-6-6-6"/></svg></button></div><div class="wp-foot">${esc(api.T('Results from the Web'))}</div></div>`;
}
// A picture inside a ui block. kind: one, slide, card (with its site on it), thumb (small: the site is in the viewer).
function partPicture(src, alt, kind) {
  const x = pictureInfo(src);
  if (x) {
    if (kind === 'one') return pictureHtml(src, alt);
    if (kind === 'thumb') return `<span class="wp-thumb" data-wp="${esc(x.id)}" title="${esc([alt || x.title, x.site].filter(Boolean).join(' · '))}">${img(x, alt)}</span>`;
    return `<figure class="wp tile ${kind}" style="--ar:${(x.w && x.h ? Math.min(1.7, Math.max(0.62, x.w / x.h)) : 1.4).toFixed(3)}"><button type="button" class="wp-pic" data-wp="${esc(x.id)}" title="${esc(alt || x.title)}" aria-label="${esc(alt || x.title)}">${img(x, alt)}</button>${site(x)}</figure>`;
  }
  if (/^web:/i.test(src)) return ''; // a name no search gave
  // A picture of the project, or one on the web that waits for a click (public/markdown.js image).
  if (/^https?:\/\//i.test(src) || (!/^[a-z][a-z0-9+.-]*:/i.test(src) && /\.(?:png|jpe?g|gif|webp|avif|bmp|svg)$/i.test(src))) return `<span class="gu-pic ${esc(kind)}">${api.inline(`![${String(alt || '').replace(/[[\]]/g, '')}](<${src.replace(/[<>\n]/g, '')}>)`)}</span>`;
  return kind === 'thumb' && [...src].length <= 3 ? `<span class="gu-emoji">${esc(src)}</span>` : ''; // an emoji as a logo
}
// A web picture as the viewer shows it (public/annotate.js): with the page it is from under it.
export function webPictureItem(id) {
  const x = pictureInfo(id); if (!x) return null;
  return { src: srcOf(x), name: x.title || x.site, mime: 'image/*', source: { url: x.page, text: [`${api.T('Source:')} ${x.site}`, credit(x)].filter(Boolean).join(' · ') } };
}
// The numbered sheet a model looks at before it chooses: up to 8 pictures, each with its number and a label.
export async function pictureSheet(images) {
  const list = images.slice(0, 8); if (!list.length) return '';
  const load = (x) => new Promise((ok) => { const im = new Image(); const t = setTimeout(() => ok(null), 8000); im.onload = () => { clearTimeout(t); ok(im); }; im.onerror = () => { clearTimeout(t); ok(null); }; im.src = srcOf(x); });
  const pics = await Promise.all(list.map(load));
  const cols = list.length <= 2 ? list.length : list.length <= 4 ? 2 : list.length <= 6 ? 3 : 4; const W = cols >= 4 ? 300 : 360; const H = Math.round(W * 0.8); const gap = 8; const rows = Math.ceil(list.length / cols);
  const c = document.createElement('canvas'); c.width = cols * (W + gap) + gap; c.height = rows * (H + gap) + gap;
  const g = c.getContext('2d'); if (!g) return ''; g.fillStyle = '#1f1f1f'; g.fillRect(0, 0, c.width, c.height);
  pics.forEach((im, i) => {
    const x = gap + (i % cols) * (W + gap); const y = gap + Math.floor(i / cols) * (H + gap);
    g.fillStyle = '#2a2a2a'; g.fillRect(x, y, W, H);
    if (im && im.naturalWidth && im.naturalHeight) { const k = Math.min(W / im.naturalWidth, H / im.naturalHeight); const w = im.naturalWidth * k; const h = im.naturalHeight * k; g.drawImage(im, x + (W - w) / 2, y + (H - h) / 2, w, h); }
    g.fillStyle = '#ed2553'; g.fillRect(x, y, 40, 34); g.fillStyle = '#fff'; g.font = '700 22px "Segoe UI", system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(i + 1), x + 20, y + 18);
  });
  try { return c.toDataURL('image/jpeg', 0.82); } catch { return ''; }
}

// ------------------------------------------------------------------ the page's events
function wire() {
  document.addEventListener('click', (e) => {
    if (e.button !== 0 || !e.target.closest) return;
    const nav = e.target.closest('[data-wp-nav]'); if (nav) { const t = nav.parentElement.querySelector('.gu-track'); t.scrollBy({ left: +nav.dataset.wpNav * Math.max(160, t.clientWidth * 0.8), behavior: 'smooth' }); return; }
    const pic = e.target.closest('[data-wp]'); if (pic && !pic.closest('[data-gu-pick]')) { e.preventDefault(); api.view(pic); return; } // (a choice's picture picks it)
    const th = e.target.closest('.md th'); if (th && !e.target.closest('a, button') && !String(getSelection?.() || '').trim()) { sortTable(th); return; }
    click(e);
  });
  document.addEventListener('input', input); document.addEventListener('change', input);
  document.addEventListener('keydown', (e) => {
    const root = rootOf(e.target); if (!root) return;
    if (e.key === 'Enter' && !e.isComposing && e.target.matches('input.gu-input:not(.gu-filter)')) { const go = e.target.closest('[data-gu-form]')?.querySelector('[data-gu-submit]:not(:disabled)'); if (go) { e.preventDefault(); go.click(); } }
    if (/^Arrow(Left|Right)$/.test(e.key) && e.target.matches('[data-gu-tab]')) { const to = e.target.parentElement.children[+e.target.dataset.guTab + (e.key === 'ArrowRight' ? 1 : -1)]; if (to) { e.preventDefault(); to.click(); to.focus(); } }
  });

  document.addEventListener('pointermove', hoverChart, { passive: true });
  document.addEventListener('scroll', (e) => { if (e.target.classList?.contains('gu-track')) navState(e.target.parentElement); }, { capture: true, passive: true });
  // A picture that is gone (another PC's chat, a tidied file whose site is down): its place keeps the link to the source.
  document.addEventListener('error', (e) => { if (e.target.matches?.('img[data-wp-img]')) e.target.closest('.wp, .wp-thumb')?.classList.add('gone'); }, true);
}
