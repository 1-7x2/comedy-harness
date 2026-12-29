// Seeing and marking up pictures. Click a picture to see it whole (fit to the window; click it again for full size).
// The arrow keys, the arrows at the sides and a swipe go to the next and the previous picture of the chat.
// A picture in a sent message can only be looked at. One in the message box (before sending, or after Edit on a
// message, which puts its pictures back in the box) can also be marked up: pen, line, arrow, rectangle, ellipse,
// numbered steps, redact (a solid box over something private), text, colours, line weights, undo / redo, clear,
// and Save. Marks are kept as shapes in the picture's own pixels and drawn onto it at full size on Save, so the
// screen's scaling never blurs them. Comedy Harness's own design (dark, the pink accent), made from the user's
// reference screenshots; no other app's code.

const ic = (n) => `<svg class="ic"><use href="#i-${n}"/></svg>`;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const COLORS = [['Pink', '#ed2553'], ['Red', '#e5383b'], ['Green', '#2fbf71'], ['Blue', '#3a86ff'], ['Black', '#111111'], ['White', '#ffffff']];
export const WEIGHTS = [['Thin', 2], ['Medium', 4], ['Thick', 8], ['Extra Thick', 14]]; // screen pixels at the size it is shown
export const SHAPES = [['line', 'Line', 'shape-line'], ['arrow', 'Arrow', 'shape-arrow'], ['rect', 'Rectangle', 'shape-rect'], ['ellipse', 'Ellipse', 'shape-ellipse'], ['step', 'Step', 'shape-step'], ['redact', 'Redact', 'redact']];
const MAX_SIDE = 6000; // bigger photos are marked up (and saved) at this size, so the canvas stays in memory
const prefs = { tool: 'pen', shape: 'arrow', color: COLORS[0][1], weight: 4, custom: '' }; // remembered while the app is open

// ---- colours for the custom picker: a field with every hue left to right, white at the top, the pure colour in the
// middle and black at the bottom (HSL at full saturation, which is exactly what the drawn gradients show)
export function hslHex(h, s, l) {
  s /= 100; l /= 100;
  const k = (n) => (n + h / 30) % 12; const a = s * Math.min(l, 1 - l);
  const f = (n) => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))));
  return `#${[f(0), f(8), f(4)].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}
export function hexHsl(hex) {
  const m = String(hex).trim().match(/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i); if (!m) return null;
  const x = m[1].length === 3 ? m[1].split('').map((c) => c + c).join('') : m[1];
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(x.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b); const min = Math.min(r, g, b); const l = (max + min) / 2; const d = max - min;
  let h = 0;
  if (d) h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: (h * 60 + 360) % 360, s: d ? (d / (1 - Math.abs(2 * l - 1))) * 100 : 0, l: l * 100, hex: `#${x.toLowerCase()}` };
}
const FIELD_W = 240; const FIELD_H = 144; // 300 × 180 screen pixels at 125%

// Drawing one mark (shared by the screen and the saved picture). All sizes are in the picture's pixels.
export function drawOp(ctx, op) {
  ctx.save();
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.strokeStyle = op.c; ctx.fillStyle = op.c; ctx.lineWidth = op.w || 1;
  const [ax, ay] = op.a || [0, 0]; const [bx, by] = op.b || [0, 0];
  switch (op.t) {
    case 'pen': {
      const p = op.pts || [];
      if (p.length === 1) { ctx.beginPath(); ctx.arc(p[0][0], p[0][1], op.w / 2, 0, Math.PI * 2); ctx.fill(); break; }
      ctx.beginPath(); ctx.moveTo(p[0][0], p[0][1]);
      for (let i = 1; i < p.length - 1; i++) { const mx = (p[i][0] + p[i + 1][0]) / 2; const my = (p[i][1] + p[i + 1][1]) / 2; ctx.quadraticCurveTo(p[i][0], p[i][1], mx, my); }
      ctx.lineTo(p.at(-1)[0], p.at(-1)[1]); ctx.stroke();
      break;
    }
    case 'line': case 'arrow': {
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
      if (op.t === 'arrow') {
        const ang = Math.atan2(by - ay, bx - ax); const h = op.h || op.w * 4;
        ctx.beginPath();
        ctx.moveTo(bx - h * Math.cos(ang - 0.5), by - h * Math.sin(ang - 0.5)); ctx.lineTo(bx, by); ctx.lineTo(bx - h * Math.cos(ang + 0.5), by - h * Math.sin(ang + 0.5));
        ctx.stroke();
      }
      break;
    }
    case 'rect': ctx.strokeRect(Math.min(ax, bx), Math.min(ay, by), Math.abs(bx - ax), Math.abs(by - ay)); break;
    case 'ellipse': ctx.beginPath(); ctx.ellipse((ax + bx) / 2, (ay + by) / 2, Math.abs(bx - ax) / 2, Math.abs(by - ay) / 2, 0, 0, Math.PI * 2); ctx.stroke(); break;
    case 'redact': ctx.fillStyle = '#000'; ctx.fillRect(Math.min(ax, bx), Math.min(ay, by), Math.abs(bx - ax), Math.abs(by - ay)); break;
    case 'step': {
      // The digits themselves go in the middle, not their line (measured 8 times as large: a canvas gives whole pixels). A "1" goes a
      // twentieth of its size further left, 10 to 19 half of that: an eye goes by its thick stroke (public/center.js). A canvas starts
      // text on a whole row and a quarter of a column, so the circle is drawn around where the digits stand: half a pixel at most.
      const [x, y] = op.p; const text = String(op.n); const size = Math.round(op.r * 1.15); const font = (px) => `700 ${px}px "Segoe UI", system-ui, sans-serif`;
      ctx.font = font(size * 8); const m = ctx.measureText(text); const down = (m.actualBoundingBoxDescent - m.actualBoundingBoxAscent) / 16;
      const right = (m.actualBoundingBoxRight - m.actualBoundingBoxLeft) / 16 + (text[0] === '1' ? size * (text === '1' ? 0.05 : 0.025) : 0);
      const tx = Math.round((x - right) * 4) / 4; const ty = Math.round(y - down);
      ctx.beginPath(); ctx.arc(tx + right, ty + down, op.r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = inkOn(op.c); ctx.font = font(size); ctx.fillText(text, tx, ty);
      break;
    }
    case 'text': {
      ctx.font = `600 ${op.size}px "Segoe UI", system-ui, sans-serif`; ctx.textBaseline = 'top';
      String(op.s).split('\n').forEach((line, i) => ctx.fillText(line, op.p[0], op.p[1] + i * op.size * 1.25));
      break;
    }
    default: break;
  }
  ctx.restore();
}
// Black or white text on a coloured step circle, whichever reads better.
function inkOn(hex) {
  let s = String(hex || '').trim().replace(/^#/, '');
  if (s.length === 3) s = s.split('').map((c) => c + c).join('');
  const n = parseInt(s, 16);
  if (!Number.isFinite(n)) return '#fff';
  const r = (n >> 16) & 255; const g = (n >> 8) & 255; const b = n & 255;
  return 0.299 * r + 0.587 * g + 0.114 * b > 160 ? '#111' : '#fff';
}

// What the app does with the picture on show: copy(src, size), save(src, name), link(url). Their buttons are there once it says so.
export const viewerActs = { copy: null, save: null, link: null, share: null }; // (share: on a phone, public/phoneways.js)
let open = null;
const NARROW = 560; // px: a phone, or a narrow window (the same number as in style.css)
let turning = 0; // counts the turns to another picture, so a slow one never replaces a later one
export const viewerOpen = () => !!open;
export function closeImageViewer() { turning++; open?.close(true); }
// Only for pictures in a message the user sent: the AI's own pictures have no message to edit.
export const SENT_HINT = 'Sent pictures can only be looked at. To change one, press Edit on your message.';
const loadPicture = (src) => new Promise((ok) => { const im = new Image(); im.onload = () => ok(im.naturalWidth ? im : null); im.onerror = () => ok(null); im.src = src; });
// The picture `step` places on from `from` (round from the last to the first); one that cannot be shown is passed over.
export async function turnTo(list, from, step, load = loadPicture) {
  const n = list.length;
  for (let i = 1; i <= n; i++) { const at = (((from + step * i) % n) + n) % n; if (await load(list[at].src)) return at; }
  return from;
}

// src: a data: or http(s) address. editable: the picture is in the message box. onSave({ data, mime }) gets the
// marked-up picture (base64, no data: prefix). size: [width, height] for an SVG, which has no pixels of its own (a
// browser calls it 150 × 150 when the file gives no size). hint: a line under it (SENT_HINT). source: { url, text }, the
// page a web picture is from. list, at: the pictures to go through ([{ src, name, … }], the same fields) and this one's
// place among them.
export async function openImageViewer({ src, name = 'Picture', mime = 'image/png', editable = false, onSave, size = null, hint = '', source = null, list = null, at: place = 0, focus = '' }) {
  const turned = !!focus && !!open; // from the picture next to it: that one stays until this one is there
  if (!turned) closeImageViewer();
  const seq = turned ? turning : ++turning;
  const img = new Image();
  // The load event, not img.decode(): decode waits for the page to be drawn, and never settles in a window that is
  // hidden or minimised.
  const loaded = new Promise((res, rej) => { img.onload = res; img.onerror = rej; });
  img.src = src;
  try { if (!(img.complete && img.naturalWidth)) await loaded; } catch { return false; }
  if (!img.naturalWidth || seq !== turning) return false;
  if (turned) open?.close(true);
  const many = (list?.length || 0) > 1;
  const W0 = size?.[0] || img.naturalWidth; const H0 = size?.[1] || img.naturalHeight;
  const k = Math.min(1, MAX_SIDE / Math.max(W0, H0));
  const W = Math.max(1, Math.round(W0 * k)); const H = Math.max(1, Math.round(H0 * k));
  const el = document.createElement('div');
  el.id = 'img-viewer'; if (turned) el.className = 'turned'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', name === 'Picture' ? name : `Picture: ${name}`);
  el.innerHTML = `<div class="iv-top"><span class="iv-cap" title="${esc(name)}">${esc(name)}<small>${W0} × ${H0}</small></span>
      <span class="iv-top-acts">${editable ? `<button class="iv-btn" data-do="annotate" title="Mark Up the Picture">${ic('pencil')}</button>` : ''}${viewerActs.copy ? `<button class="iv-btn iv-pic" data-do="copypic" title="Copy Picture">${ic('copy')}</button>` : ''}${viewerActs.save ? `<button class="iv-btn iv-pic" data-do="savepic" title="Save Picture">${ic('download')}</button>` : ''}${viewerActs.share ? `<button class="iv-btn iv-pic" data-do="share" title="Share…">${ic('external')}</button>` : ''}${viewerActs.link && /^https?:\/\//i.test(source?.url || '') ? `<button class="iv-btn iv-pic" data-do="link" title="Copy Link Address">${ic('link')}</button>` : ''}<button class="iv-btn" data-do="close" title="Close (Esc)">${ic('x')}</button></span></div>
    ${many ? `<button class="iv-btn iv-turn prev" data-do="prev" title="Previous Picture (←)">${ic('arrow-left')}</button><button class="iv-btn iv-turn next" data-do="next" title="Next Picture (→)">${ic('arrow-right')}</button><span class="iv-count notranslate">${place + 1} / ${list.length}</span>` : ''}
    <div class="iv-stage"><img class="iv-img" alt="${esc(name)}" draggable="false"></div>
    ${/^https?:\/\//i.test(source?.url || '') ? `<div class="iv-hint"><a class="notranslate" href="${esc(source.url)}" target="_blank" rel="noopener" title="${esc(source.url)}">${esc(source.text || source.url)}</a></div>` : editable || !hint ? '' : `<div class="iv-hint">${esc(hint)}</div>`}`;
  document.body.append(el);
  const stage = el.querySelector('.iv-stage'); const view = el.querySelector('.iv-img');
  view.src = src;
  const st = { el, stage, img, W, H, k, editing: false, full: false, ops: [], past: [], future: [], draft: null, text: null, menu: null, dirty: false, disp: 1, onSave, mime };

  // ---- sizes: fit inside the window, leaving room for the bar
  const fit = () => {
    const bar = el.querySelector('.iv-bar'); const room = bar ? Math.max(132, bar.offsetHeight + 83) : 104; // (the bar has two rows on a narrow screen)
    const disp = Math.min(1, (innerWidth - (many && innerWidth > 700 ? 144 : !many && innerWidth <= NARROW ? 24 : 96)) / W, (innerHeight - room - 64) / H); // (beside the arrows)
    st.disp = disp;
    const target = st.editing ? st.canvas : view;
    if (!st.full || st.editing) { target.style.width = `${Math.round(W * disp)}px`; target.style.height = `${Math.round(H * disp)}px`; stage.classList.remove('full'); }
    else { view.style.width = `${W0}px`; view.style.height = `${H0}px`; stage.classList.add('full'); }
    view.classList.toggle('zoomable', !st.editing && (W0 > W * disp + 1 || H0 > H * disp + 1));
  };
  // ---- view mode: click the picture for full size, again to fit
  view.addEventListener('click', () => { if (!view.classList.contains('zoomable') && !st.full) return; st.full = !st.full; fit(); });

  // ---- editing
  const redraw = () => {
    const ctx = st.ctx; if (!ctx) return;
    ctx.clearRect(0, 0, W, H); ctx.drawImage(img, 0, 0, W, H);
    for (const op of st.ops) drawOp(ctx, op);
    if (st.draft) drawOp(ctx, st.draft);
  };
  let frame = 0; const later = () => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; redraw(); }); };
  const commit = (ops) => { st.past.push(st.ops); st.ops = ops; st.future = []; st.dirty = true; syncBar(); redraw(); };
  const undo = () => { if (!st.past.length) return; st.future.push(st.ops); st.ops = st.past.pop(); st.dirty = true; syncBar(); redraw(); };
  const redo = () => { if (!st.future.length) return; st.past.push(st.ops); st.ops = st.future.pop(); st.dirty = true; syncBar(); redraw(); };
  const px = (screen) => screen / st.disp; // screen pixels -> picture pixels
  const at = (e) => { const r = st.canvas.getBoundingClientRect(); return [(e.clientX - r.left) * (W / r.width), (e.clientY - r.top) * (H / r.height)]; };
  const nextStep = () => 1 + st.ops.filter((o) => o.t === 'step').length;

  const startEditing = () => {
    if (st.editing) return;
    st.editing = true; st.full = false; el.classList.add('editing'); // (no turning while there are marks to keep)
    const canvas = document.createElement('canvas');
    canvas.width = W; canvas.height = H; canvas.className = 'iv-canvas';
    stage.replaceChildren(canvas);
    st.canvas = canvas; st.ctx = canvas.getContext('2d');
    for (const b of el.querySelectorAll('[data-do="annotate"], .iv-pic')) b.remove(); // (the picture without the marks: not what you want to copy now)
    el.querySelector('.iv-hint')?.remove();
    el.insertAdjacentHTML('beforeend', `<div class="iv-bar" role="toolbar" aria-label="Mark-Up Tools">
      <button class="iv-btn" data-tool="pen" title="Pen">${ic('draw')}</button>
      <button class="iv-btn" data-tool="shape" data-menu="shape" title="Shapes"><span class="iv-shape-ic">${ic(SHAPES.find((x) => x[0] === prefs.shape)[2])}</span></button>
      <button class="iv-btn" data-tool="text" title="Text">${ic('text')}</button>
      <span class="iv-sep"></span>
      <button class="iv-btn" data-menu="color" title="Color"><span class="iv-swatch"></span></button>
      <button class="iv-btn" data-menu="weight" title="Line Weight">${ic('weight')}</button>
      <span class="iv-sep"></span>
      <button class="iv-btn" data-do="undo" title="Undo (Ctrl+Z)">${ic('undo')}</button>
      <button class="iv-btn" data-do="redo" title="Redo (Ctrl+Y)">${ic('redo')}</button>
      <button class="iv-btn" data-do="clear" title="Remove All Marks">${ic('trash')}</button>
      <span class="iv-sep"></span>
      <button class="iv-save" data-do="save">Save</button>
      <button class="iv-btn" data-do="discard" title="Stop Marking Up (your marks aren’t kept)">${ic('x')}</button>
    </div>`);
    canvas.addEventListener('pointerdown', down); canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
    syncBar(); fit(); redraw();
  };
  const syncBar = () => {
    const bar = el.querySelector('.iv-bar'); if (!bar) return;
    bar.querySelectorAll('[data-tool]').forEach((b) => b.classList.toggle('on', b.dataset.tool === prefs.tool));
    bar.querySelector('.iv-shape-ic').innerHTML = ic(SHAPES.find((x) => x[0] === prefs.shape)[2]);
    bar.querySelector('.iv-swatch').style.setProperty('--c', prefs.color);
    bar.querySelector('[data-do="undo"]').disabled = !st.past.length;
    bar.querySelector('[data-do="redo"]').disabled = !st.future.length;
    bar.querySelector('[data-do="clear"]').disabled = !st.ops.length;
    bar.querySelector('[data-do="save"]').disabled = !st.ops.length; // nothing marked (or all undone): nothing to save
    if (st.canvas) st.canvas.style.cursor = prefs.tool === 'text' ? 'text' : 'crosshair';
  };

  // ---- drawing with the pointer
  function down(e) {
    if (e.button !== 0) return;
    closeMenu();
    if (st.text) { finishText(); return; } // a click outside the text box finishes it
    const p = at(e);
    if (prefs.tool === 'text') { startText(p); return; }
    try { st.canvas.setPointerCapture(e.pointerId); } catch { /* drawing still works; it just stops at the picture's edge */ }
    const w = px(prefs.weight);
    if (prefs.tool === 'pen') st.draft = { t: 'pen', c: prefs.color, w, pts: [p] };
    else if (prefs.shape === 'step') { commit([...st.ops, { t: 'step', c: prefs.color, n: nextStep(), p, r: px(9 + prefs.weight * 1.4) }]); return; }
    else st.draft = { t: prefs.shape, c: prefs.color, w, a: p, b: p, h: px(Math.max(12, prefs.weight * 4)) };
    later();
  }
  function move(e) {
    if (!st.draft) return;
    const p = at(e);
    if (st.draft.t === 'pen') { const l = st.draft.pts.at(-1); if (Math.hypot(p[0] - l[0], p[1] - l[1]) >= px(1.5)) st.draft.pts.push(p); }
    else st.draft.b = p;
    later();
  }
  function up() {
    const d = st.draft; st.draft = null;
    if (!d) return;
    const big = d.t === 'pen' || Math.hypot(d.b[0] - d.a[0], d.b[1] - d.a[1]) >= px(3);
    if (big) commit([...st.ops, d]); else redraw();
  }
  // ---- text: typed in a box over the picture; Enter places it (Shift+Enter: a new line), Esc drops it
  function startText(p) {
    const size = px(14 + prefs.weight * 2.2);
    const box = document.createElement('textarea');
    box.className = 'iv-text'; box.rows = 1; box.spellcheck = false;
    box.style.left = `${p[0] * st.disp}px`; box.style.top = `${p[1] * st.disp}px`;
    box.style.fontSize = `${size * st.disp}px`; box.style.color = prefs.color;
    stage.append(box);
    const grow = () => { box.style.height = 'auto'; box.style.height = `${box.scrollHeight}px`; box.style.width = 'auto'; box.style.width = `${Math.max(40, box.scrollWidth + 4)}px`; };
    box.addEventListener('input', grow);
    box.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); finishText(); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); dropText(); }
    });
    box.addEventListener('blur', () => setTimeout(() => { if (st.text?.box === box) finishText(); }, 0));
    st.text = { box, p, size, c: prefs.color };
    setTimeout(() => { box.focus(); grow(); }, 0);
  }
  function finishText() {
    const t = st.text; if (!t) return; st.text = null;
    const s = t.box.value.replace(/\s+$/, ''); t.box.remove();
    if (s.trim()) commit([...st.ops, { t: 'text', c: t.c, size: t.size, p: t.p, s }]);
  }
  function dropText() { const t = st.text; if (!t) return; st.text = null; t.box.remove(); }

  // ---- the little menus above the bar (shapes, colours, line weights)
  function closeMenu() { st.menu?.remove(); st.menu = null; }
  function openMenu(btn, kind) {
    const same = st.menu?.dataset.kind === kind; closeMenu(); if (same) return;
    const preset = COLORS.some(([, c]) => c === prefs.color);
    const items = kind === 'shape' ? SHAPES.map(([key, label, icon]) => ({ key, label, icon: ic(icon), on: prefs.tool === 'shape' && prefs.shape === key }))
      : kind === 'color' ? [...COLORS.map(([label, c]) => ({ key: c, label, icon: `<span class="iv-dot" style="--c:${c}"></span>`, on: prefs.color === c })),
        { key: 'custom', label: 'Custom…', icon: prefs.custom ? `<span class="iv-dot" style="--c:${prefs.custom}"></span>` : '<span class="iv-dot iv-rainbow"></span>', on: !preset }] // any colour, from the picker
        : WEIGHTS.map(([label, w]) => ({ key: w, label, icon: `<span class="iv-line" style="--w:${Math.max(1.6, Math.min(w, 10))}px"></span>`, on: prefs.weight === w }));
    const m = document.createElement('div');
    m.className = 'iv-menu'; m.dataset.kind = kind; m.setAttribute('role', 'menu');
    m.innerHTML = items.map((it, i) => `<button class="iv-mi${it.on ? ' on' : ''}" role="menuitemradio" aria-checked="${it.on}" data-i="${i}"><span class="iv-mi-ic">${it.icon}</span><span>${esc(it.label)}</span>${it.on ? `<span class="iv-check">${ic('tick')}</span>` : ''}</button>`).join('');
    el.append(m);
    const r = btn.getBoundingClientRect();
    m.style.left = `${Math.max(8, Math.min(r.left + r.width / 2 - m.offsetWidth / 2, innerWidth - m.offsetWidth - 8))}px`;
    m.style.top = `${r.top - m.offsetHeight - 8}px`;
    m.addEventListener('click', (e) => {
      const b = e.target.closest('[data-i]'); if (!b) return;
      const it = items[+b.dataset.i];
      if (it.key === 'custom') { openPicker(btn); return; }
      if (kind === 'shape') { prefs.shape = it.key; prefs.tool = 'shape'; } else if (kind === 'color') prefs.color = it.key; else prefs.weight = it.key;
      closeMenu(); syncBar();
    });
    st.menu = m;
  }
  // ---- the custom colour picker: drag in the field, or type a colour code (#33ceff, #3cf); it is used right away
  function openPicker(btn) {
    closeMenu();
    const m = document.createElement('div');
    m.className = 'iv-menu iv-picker'; m.dataset.kind = 'picker'; m.setAttribute('role', 'dialog'); m.setAttribute('aria-label', 'Custom Color');
    m.innerHTML = `<div class="iv-field"><canvas></canvas><span class="iv-knob"></span></div>
      <div class="iv-pick-row"><span class="iv-dot iv-pick-dot"></span><input class="iv-hex" spellcheck="false" maxlength="7" autocomplete="off" aria-label="Color Code"></div>`;
    el.append(m);
    const cv = m.querySelector('canvas'); const knob = m.querySelector('.iv-knob'); const dot = m.querySelector('.iv-pick-dot'); const hex = m.querySelector('.iv-hex');
    const dpr = window.devicePixelRatio || 1;
    cv.width = Math.round(FIELD_W * dpr); cv.height = Math.round(FIELD_H * dpr); cv.style.width = `${FIELD_W}px`; cv.style.height = `${FIELD_H}px`;
    const g = cv.getContext('2d'); g.scale(dpr, dpr);
    const hue = g.createLinearGradient(0, 0, FIELD_W, 0);
    for (let i = 0; i <= 6; i++) hue.addColorStop(i / 6, `hsl(${i * 60}, 100%, 50%)`);
    g.fillStyle = hue; g.fillRect(0, 0, FIELD_W, FIELD_H);
    const shade = g.createLinearGradient(0, 0, 0, FIELD_H);
    shade.addColorStop(0, 'rgba(255,255,255,1)'); shade.addColorStop(0.5, 'rgba(255,255,255,0)'); shade.addColorStop(0.5, 'rgba(0,0,0,0)'); shade.addColorStop(1, 'rgba(0,0,0,1)');
    g.fillStyle = shade; g.fillRect(0, 0, FIELD_W, FIELD_H);
    const show = (c, fx, fy, typing) => {
      knob.style.left = `${fx * FIELD_W}px`; knob.style.top = `${fy * FIELD_H}px`;
      knob.style.setProperty('--c', c); dot.style.setProperty('--c', c);
      if (!typing) hex.value = c.toUpperCase();
      prefs.color = prefs.custom = c; syncBar();
    };
    const fromHex = (value, typing) => { const c = hexHsl(value); if (c) show(c.hex, c.h / 360, 1 - c.l / 100, typing); return !!c; };
    const pickAt = (e) => {
      const r = cv.getBoundingClientRect();
      if (!r.width || !r.height) return;
      const fx = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)); const fy = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
      show(hslHex(fx * 360 % 360, 100, (1 - fy) * 100), fx, fy);
    };
    let held = false;
    cv.addEventListener('pointerdown', (e) => { held = true; try { cv.setPointerCapture(e.pointerId); } catch { /* still picks */ } pickAt(e); });
    cv.addEventListener('pointermove', (e) => { if (held) pickAt(e); });
    cv.addEventListener('pointerup', () => { held = false; });
    cv.addEventListener('pointercancel', () => { held = false; });
    hex.addEventListener('input', () => { const v = hex.value.trim(); fromHex(v.startsWith('#') ? v : `#${v}`, true); });
    if (!fromHex(prefs.custom || prefs.color)) fromHex('#33ceff');
    const r = btn.getBoundingClientRect();
    m.style.left = `${Math.max(8, Math.min(r.left + r.width / 2 - m.offsetWidth / 2, innerWidth - m.offsetWidth - 8))}px`;
    m.style.top = `${r.top - m.offsetHeight - 8}px`;
    st.menu = m;
  }

  // ---- asking before marks are thrown away
  function ask(question, yes, then) {
    el.querySelector('.iv-ask')?.remove();
    const a = document.createElement('div');
    a.className = 'iv-ask'; a.setAttribute('role', 'alertdialog');
    a.innerHTML = `<span>${esc(question)}</span><button class="iv-save" data-a="yes">${esc(yes)}</button><button class="iv-plain" data-a="no">Keep Editing</button>`;
    el.append(a);
    const bar = el.querySelector('.iv-bar'); if (bar?.offsetHeight > 60) a.style.bottom = `${innerHeight - Math.round(bar.getBoundingClientRect().top) + 8}px`; // (above both rows)
    a.querySelector('[data-a="no"]').focus();
    a.addEventListener('click', (e) => { const b = e.target.closest('[data-a]'); if (!b) return; a.remove(); if (b.dataset.a === 'yes') then(); });
  }
  const save = () => {
    finishText();
    if (!st.ops.length) return; // the button is off too: nothing changed
    const out = document.createElement('canvas'); out.width = W; out.height = H;
    const ctx = out.getContext('2d'); ctx.drawImage(img, 0, 0, W, H); for (const op of st.ops) drawOp(ctx, op);
    const type = /jpe?g/i.test(st.mime) ? 'image/jpeg' : 'image/png';
    const url = out.toDataURL(type, 0.92);
    close(true);
    st.onSave?.({ data: url.slice(url.indexOf(',') + 1), mime: type });
  };
  const discard = () => {
    const leave = () => { st.ops = []; st.past = []; st.future = []; st.dirty = false; st.editing = false; el.classList.remove('editing'); st.canvas = null; st.ctx = null; dropText(); closeMenu(); el.querySelector('.iv-bar')?.remove(); stage.replaceChildren(view); if (editable) el.querySelector('.iv-top-acts').insertAdjacentHTML('afterbegin', `<button class="iv-btn" data-do="annotate" title="Mark Up the Picture">${ic('pencil')}</button>`); fit(); };
    if (st.dirty && st.ops.length) ask('Throw away your marks?', 'Throw Away', leave); else leave();
  };
  function close(force) {
    if (!force && st.dirty && st.ops.length) { ask('Close without saving your marks?', 'Close', () => close(true)); return; }
    removeEventListener('keydown', onKey, true); removeEventListener('resize', fit);
    el.remove(); if (open === st) open = null;
  }
  st.close = close;

  // ---- to the next or the previous picture
  async function turn(step) {
    if (!many || st.editing) return;
    const mine = ++turning; st.at = st.at ?? place;
    st.at = await turnTo(list, st.at, step);
    if (mine !== turning || open !== st || st.at === place) return;
    await openImageViewer({ ...list[st.at], list, at: st.at, focus: step > 0 ? 'next' : 'prev' });
  }
  let finger = null;
  stage.addEventListener('pointerdown', (e) => { finger = e.pointerType === 'mouse' || st.full ? null : [e.clientX, e.clientY]; });
  stage.addEventListener('pointerup', (e) => {
    if (!finger) return;
    const dx = e.clientX - finger[0]; const dy = e.clientY - finger[1]; finger = null;
    if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.5) turn(dx < 0 ? 1 : -1);
  });

  // ---- clicks and keys
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b || b.disabled) { if (!st.editing && e.target === el) close(); else if (!b && !e.target.closest('.iv-menu')) closeMenu(); return; }
    if (b.closest('.iv-menu') || b.closest('.iv-ask')) return;
    const what = b.dataset.do; const menu = b.dataset.menu; const tool = b.dataset.tool;
    if (menu) { if (tool && menu !== 'shape') prefs.tool = tool; openMenu(b, menu); syncBar(); return; }
    closeMenu();
    if (tool) { prefs.tool = tool; syncBar(); return; }
    if (what === 'close') close();
    else if (what === 'next' || what === 'prev') turn(what === 'next' ? 1 : -1);
    else if (what === 'annotate') startEditing();
    else if (what === 'copypic') viewerActs.copy(src, size);
    else if (what === 'savepic') viewerActs.save(src, name);
    else if (what === 'share') viewerActs.share(src, name);
    else if (what === 'link') viewerActs.link(source.url);
    else if (what === 'undo') undo();
    else if (what === 'redo') redo();
    else if (what === 'clear') { if (st.ops.length) commit([]); }
    else if (what === 'save') save();
    else if (what === 'discard') discard();
  });
  function onKey(e) {
    if (e.target === st.text?.box) return; // typing in the text box
    if (e.target.closest?.('.iv-hex') && e.key !== 'Escape') { // typing a colour code (Ctrl+Z there is the box's own); Enter: done
      e.stopPropagation();
      if (e.key === 'Enter') { e.preventDefault(); if (!hexHsl(e.target.value)) e.target.value = prefs.color.toUpperCase(); closeMenu(); }
      return;
    }
    const mod = e.ctrlKey || e.metaKey;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (el.querySelector('.iv-ask')) el.querySelector('.iv-ask').remove(); else if (st.menu) closeMenu(); else if (st.editing) discard(); else close(); return; }
    if (st.editing && mod && e.key.toLowerCase() === 'z') { e.preventDefault(); e.stopPropagation(); if (e.shiftKey) redo(); else undo(); return; }
    if (st.editing && mod && e.key.toLowerCase() === 'y') { e.preventDefault(); e.stopPropagation(); redo(); return; }
    if (st.editing && mod && e.key.toLowerCase() === 's') { e.preventDefault(); e.stopPropagation(); save(); return; }
    if (!st.editing && many && !mod && !e.altKey && ['ArrowRight', 'ArrowLeft'].includes(e.key)) { e.preventDefault(); turn(e.key === 'ArrowRight' ? 1 : -1); }
    if (e.key === 'Tab') return; // moving between the buttons
    e.stopPropagation(); // the app's own shortcuts wait until the picture is closed
  }
  addEventListener('keydown', onKey, true);
  addEventListener('resize', fit);
  open = st;
  fit();
  el.querySelector(`[data-do="${focus || 'close'}"]`)?.focus({ focusVisible: false });
  if (many) for (const i of [place + 1, place - 1]) loadPicture(list[(i + list.length) % list.length].src); // the two beside it are ready then
  return true;
}
