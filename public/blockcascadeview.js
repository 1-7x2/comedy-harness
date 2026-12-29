// Block Cascade in the app, to play while a reply is being written: a button beside Stop, and a small window over the chat that
// can be moved by its top bar. The rules are in public/blockcascade/game.js; the terminal has the same game
// (lib/blockcascade-cli.js). Its keys work only while it is chosen, and Esc closes the game, never the reply. It pauses by
// itself when you click elsewhere, when the reply is ready and when the AI waits for you; a closed game goes on where
// it was the next time.
import { newGame, move, rotate, down, drop, keep, tick, picture, cellsOf, COLS, ROWS } from './blockcascade/game.js';

const ic = (n) => `<svg class="ic"><use href="#i-${n}"/></svg>`;
export const COLORS = { I: '#ffc8d4', O: '#e2e2e2', T: '#ed2553', S: '#3ccf82', Z: '#a01c3c', J: '#8a8a8a', L: '#ff8f70' };
const CELL = 20; // CSS px: 25 screen px at 125%
const SHOW_AFTER = 1200; // a reply that is there at once needs no game
const BEST = 'ch-blockcascade-best';
const best = () => { try { return Number(localStorage.getItem(BEST)) || 0; } catch { return 0; } };

let host = null; // { T, esc, num, chat: () => the chat on screen, status: (chat) => 'running' | 'ask' | 'idle' }
let chat = ''; // the chat whose reply the game waits for
let el = null; let g = null; let note = null; let told = 'idle'; let raf = 0; let last = 0; let showTimer = 0;
let place = null; // where it was moved to
const $ = (s) => el?.querySelector(s);
export const blockCascadeOpen = () => !!el;

export function setupBlockCascade(h) {
  host = h;
  const b = document.getElementById('block-cascade-btn');
  if (b) b.onclick = () => (el ? closeBlockCascade() : openBlockCascade());
}
// Called when a reply starts or ends in the chat on screen (updateComposer in app.js).
export function blockCascadeButton(running) {
  const b = document.getElementById('block-cascade-btn'); if (!b) return;
  const want = running || !!el;
  if (!want) { clearTimeout(showTimer); showTimer = 0; b.classList.add('hidden'); return; }
  if (!b.classList.contains('hidden') || showTimer) return;
  if (el) { b.classList.remove('hidden'); return; }
  showTimer = setTimeout(() => { showTimer = 0; b.classList.remove('hidden'); }, SHOW_AFTER);
}

export function openBlockCascade() {
  if (el) { focus(); return; }
  const { T } = host;
  if (!g || g.over) g = newGame();
  el = document.createElement('section');
  el.id = 'block-cascade'; el.className = 'block-cascade'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Block Cascade'); el.tabIndex = -1;
  el.innerHTML = `<header class="bc-head"><b class="notranslate">Block Cascade</b><span class="bc-hint">${host.esc(T('Drag to move'))}</span><span class="spacer"></span>
      <button class="icon-btn bc-ib" type="button" data-bc="pause"></button><button class="icon-btn bc-ib" type="button" data-bc="close" title="${host.esc(T('Close (Esc)'))}" aria-label="${host.esc(T('Close (Esc)'))}">${ic('x')}</button></header>
    <div class="bc-body"><div class="bc-well"><canvas class="bc-board" aria-hidden="true"></canvas><div class="bc-note hidden" role="status"></div></div>
      <div class="bc-side"><span class="bc-l">${host.esc(T('Up Next'))}</span><canvas class="bc-next" aria-hidden="true"></canvas><span class="bc-l">${host.esc(T('Kept'))}</span><canvas class="bc-kept" aria-hidden="true"></canvas>
        <span class="bc-l">${host.esc(T('Score'))}</span><b class="bc-n notranslate" data-n="score"></b><span class="bc-l">${host.esc(T('High Score'))}</span><b class="bc-n notranslate" data-n="best"></b><span class="bc-l">${host.esc(T('Level'))}</span><b class="bc-n notranslate" data-n="level"></b><span class="bc-l">${host.esc(T('Lines'))}</span><b class="bc-n notranslate" data-n="lines"></b></div></div>
    <footer class="bc-keys">${host.esc(T('← → ↓ move · ↑ turn · Space drop · C keep · P pause'))}</footer>`;
  document.body.append(el);
  el.addEventListener('keydown', onKey);
  el.addEventListener('focusout', (e) => { if (el && !note && !el.contains(e.relatedTarget)) pause('paused'); });
  el.addEventListener('click', (e) => { const b = e.target.closest('[data-bc]'); if (!b) return; if (b.dataset.bc === 'close') closeBlockCascade(); else if (note) go(); else pause('paused'); });
  drag(el.querySelector('.bc-head')); touch($('.bc-well'));
  $('.bc-kept').addEventListener('click', () => { if (!note && g && !g.over) { keep(g); paint(); focus(); } }); // (a finger has no C key)
  document.addEventListener('visibilitychange', onHide); window.addEventListener('resize', onSize);
  chat = host.chat(); told = host.status(chat); document.getElementById('block-cascade-btn')?.setAttribute('aria-pressed', 'true');
  onSize(); note = null; go(); watch();
}
export function closeBlockCascade() {
  if (!el) return;
  keepBest(); cancelAnimationFrame(raf); clearInterval(watcher); document.removeEventListener('visibilitychange', onHide); window.removeEventListener('resize', onSize);
  const had = el.contains(document.activeElement); el.remove(); el = null; note = null;
  document.getElementById('block-cascade-btn')?.setAttribute('aria-pressed', 'false'); blockCascadeButton(host.status(host.chat()) !== 'idle');
  if (had) document.getElementById('input')?.focus();
}
const focus = () => el?.focus({ preventScroll: true });
const onHide = () => { if (document.hidden && !note) pause('paused'); };
function keepBest() { if (g && g.score > best()) try { localStorage.setItem(BEST, String(g.score)); } catch { /* storage off */ } }

// ---- going on and pausing
let watcher = 0;
function watch() { // the reply is ready, or the AI asks something: the game waits, so nothing is missed
  clearInterval(watcher);
  watcher = setInterval(() => {
    if (told === 'idle') chat = host.chat();
    const st = host.status(chat); if (st === told) return;
    const was = told; told = st;
    if (st === 'ask') pause('ask'); else if (st === 'idle' && was !== 'idle') pause('ready');
  }, 300);
}
// The window is chosen first, while the game still counts as paused: the button that was clicked goes away with the note, and
// a button that goes away while it is chosen looks like a click elsewhere, which pauses (Keep Playing did, 2026-12-22).
function go() { if (g.over) g = newGame(); focus(); note = null; last = performance.now(); cancelAnimationFrame(raf); raf = requestAnimationFrame(frame); paint(); }
function pause(why) { note = why; cancelAnimationFrame(raf); paint(); }
function frame(t) {
  if (!el || note) return;
  const changed = tick(g, Math.max(0, t - last)); last = t;
  if (g.over) { keepBest(); pause('over'); return; }
  if (changed) paint();
  raf = requestAnimationFrame(frame);
}
function onKey(e) {
  if (e.key === 'Tab') return;
  e.stopPropagation(); // Esc stops the reply and the arrows scroll the chat everywhere else
  if (e.ctrlKey || e.altKey || e.metaKey) return;
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (k === 'Escape') { e.preventDefault(); closeBlockCascade(); return; }
  if (e.target.closest('button') && (k === ' ' || k === 'Enter')) return; // the button's own
  if (k === 'p') { e.preventDefault(); if (e.repeat) return; if (note) go(); else pause('paused'); return; }
  if (note) return;
  const onceMap = { ' ': () => drop(g), ArrowUp: () => rotate(g, 1), x: () => rotate(g, 1), z: () => rotate(g, -1), c: () => keep(g), Shift: () => keep(g) };
  const oftenMap = { ArrowLeft: () => move(g, -1), ArrowRight: () => move(g, 1), ArrowDown: () => down(g) };
  const once = Object.hasOwn(onceMap, k) ? onceMap[k] : null;
  const often = Object.hasOwn(oftenMap, k) ? oftenMap[k] : null;
  if (!once && !often) return;
  e.preventDefault(); if (once && e.repeat && k !== 'ArrowUp') return;
  (once || often)();
  if (g.over) { keepBest(); pause('over'); } else paint();
}
// By touch: a tap turns it, a finger to the side or down moves it, a quick one down drops it. A paused game stays paused:
// only its button (or P) goes on.
function touch(well) {
  let at = null;
  well.addEventListener('pointerdown', (e) => { if (e.target.closest('button')) return; e.preventDefault(); if (note) return; focus(); if (e.pointerType !== 'mouse') { at = { x: e.clientX, y: e.clientY, t: e.timeStamp, y0: e.clientY, moved: false }; well.setPointerCapture(e.pointerId); } });
  well.addEventListener('pointermove', (e) => {
    if (!at || note) return;
    while (Math.abs(e.clientX - at.x) >= CELL) { const d = Math.sign(e.clientX - at.x); move(g, d); at.x += d * CELL; at.moved = true; }
    while (e.clientY - at.y >= CELL) { down(g); at.y += CELL; at.moved = true; }
    paint();
  });
  well.addEventListener('pointerup', (e) => { if (!at || note) { at = null; return; } const far = e.clientY - at.y0; if (far > 60 && e.timeStamp - at.t < 220) drop(g); else if (!at.moved) rotate(g, 1); at = null; if (g.over) { keepBest(); pause('over'); } else paint(); });
  well.addEventListener('pointercancel', () => { at = null; });
}

// ---- drawing: every cell a whole number of screen pixels
const dpr = () => window.devicePixelRatio || 1;
function fit(canvas, cols, rows, cell) {
  const d = dpr(); const px = Math.max(4, Math.round(cell * d));
  const w = Math.round(px * cols); const h = Math.round(px * rows);
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  canvas.style.width = `${w / d}px`; canvas.style.height = `${h / d}px`;
  const c = canvas.getContext('2d'); if (!c) return [null, px]; c.clearRect(0, 0, canvas.width, canvas.height); return [c, px];
}
function block(c, x, y, px, kind, ghost) {
  const line = Math.max(1, Math.round(px / 25));
  if (ghost) { c.strokeStyle = COLORS[kind]; c.globalAlpha = 0.45; c.lineWidth = line; c.strokeRect(x + line * 1.5, y + line * 1.5, px - line * 3, px - line * 3); c.globalAlpha = 1; return; }
  c.fillStyle = COLORS[kind]; c.fillRect(x + line, y + line, px - line, px - line);
  c.fillStyle = 'rgba(255, 255, 255, .22)'; c.fillRect(x + line, y + line, px - line, line * 2);
  c.fillStyle = 'rgba(0, 0, 0, .22)'; c.fillRect(x + line, y + px - line * 2, px - line, line * 2);
}
// A piece in the middle of its box, for Next and Kept.
function pieceIn(canvas, kinds) {
  const [c, px] = fit(canvas, 4.5, kinds.length * 2.5 + 0.5, CELL * 0.72);
  if (!c) return;
  kinds.forEach((kind, i) => {
    if (!kind) return;
    const cells = cellsOf(kind); const xs = cells.map((p) => p[0]); const ys = cells.map((p) => p[1]);
    const w = Math.max(...xs) - Math.min(...xs) + 1; const h = Math.max(...ys) - Math.min(...ys) + 1;
    const x0 = Math.round((canvas.width - w * px) / 2); const y0 = Math.round(px * (i * 2.5 + 0.25) + (2.5 * px - h * px) / 2);
    for (const [x, y] of cells) block(c, x0 + (x - Math.min(...xs)) * px, y0 + (y - Math.min(...ys)) * px, px, kind);
  });
}
function paint() {
  if (!el) return;
  const { T, num, esc } = host;
  const [c, px] = fit($('.bc-board'), COLS, ROWS, cellSize());
  if (c) {
    c.fillStyle = 'rgba(255, 255, 255, .045)'; const line = Math.max(1, Math.round(px / 25));
    for (let x = 1; x < COLS; x++) c.fillRect(x * px, 0, line, ROWS * px);
    for (let y = 1; y < ROWS; y++) c.fillRect(0, y * px, COLS * px, line);
    picture(g).forEach((row, y) => row.forEach((x, i) => { if (x) block(c, i * px, y * px, px, x.kind, x.ghost); }));
  }
  pieceIn($('.bc-next'), g.next.slice(0, 3)); pieceIn($('.bc-kept'), [g.kept]);
  $('.bc-kept').style.opacity = g.canKeep ? '' : '.45';
  for (const [k, v] of Object.entries({ score: g.score, best: Math.max(best(), g.score), level: g.level, lines: g.lines })) { const n = $(`[data-n="${k}"]`); const t = num(v); if (n.textContent !== t) n.textContent = t; }
  const p = $('[data-bc="pause"]'); const label = note ? T('Play (P)') : T('Pause (P)');
  if (p.title !== label) { p.title = label; p.setAttribute('aria-label', label); p.innerHTML = ic(note ? 'play' : 'pause'); }
  const box = $('.bc-note'); if (box.dataset.why === (note || '')) return;
  box.dataset.why = note || ''; box.classList.toggle('hidden', !note);
  const sayMap = { paused: T('Paused'), over: T('Game Over'), ready: T('The reply is ready'), ask: T('The AI is waiting for you') };
  const say = Object.hasOwn(sayMap, note) ? sayMap[note] : '';
  box.innerHTML = note ? `<b>${esc(say)}</b><button class="btn small primary" type="button" data-bc="pause">${esc(note === 'over' ? T('Play Again') : T('Keep Playing'))}</button>${note === 'ready' || note === 'ask' ? `<button class="btn small" type="button" data-bc="close">${esc(T('Back to the Chat'))}</button>` : ''}` : '';
}
// It stays below the top bar: in the desktop app that is the window's title bar, with its own buttons at the right.
const roof = () => Math.max(0, ...['topbar', 'win-ctl'].map((id) => document.getElementById(id)?.getBoundingClientRect().bottom || 0)) + 8;
// Smaller cells in a low window, so the whole board is always there.
const cellSize = () => Math.max(12, Math.min(CELL, Math.floor((window.innerHeight - roof() - 98) / ROWS)));

// ---- where it is: at the bottom right over the chat, or where it was moved to
function onSize() {
  if (!el) return; paint();
  const w = el.offsetWidth; const h = el.offsetHeight; const d = dpr(); const snap = (v) => Math.round(v * d) / d;
  const bar = document.getElementById('composer-wrap')?.getBoundingClientRect(); const col = document.getElementById('chat-col')?.getBoundingClientRect();
  const x = place ? place.x : (col ? col.right : window.innerWidth) - w - 16; const y = place ? place.y : (bar ? bar.top : window.innerHeight) - h - 8;
  el.style.left = `${snap(Math.max(8, Math.min(x, window.innerWidth - w - 8)))}px`; el.style.top = `${snap(Math.max(roof(), Math.min(y, window.innerHeight - h - 8)))}px`;
}
function drag(head) {
  let at = null;
  head.addEventListener('pointerdown', (e) => { if (e.target.closest('button')) return; e.preventDefault(); const r = el.getBoundingClientRect(); at = { dx: e.clientX - r.left, dy: e.clientY - r.top }; head.setPointerCapture(e.pointerId); if (!note) focus(); });
  head.addEventListener('pointermove', (e) => { if (!at) return; place = { x: e.clientX - at.dx, y: e.clientY - at.dy }; onSize(); });
  for (const n of ['pointerup', 'pointercancel']) head.addEventListener(n, () => { at = null; });
}
