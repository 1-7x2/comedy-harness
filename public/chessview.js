// The chess board in a chat message (a card like a chess site's "play a bot" page): before the game the time and
// colour choices and Play; during it the board, both clocks, the model's chat bubble, the moves, End match, Take
// back and Hint; after it the result, Rematch and the game as PGN. The user moves by clicking or dragging; the
// chat's model moves on its turn (public/chess/game.js asks it and checks the answer against the rules).
// app.js gives it a host: { chatOf(msgId) -> { s, m } | null, save(s), askModel(s, messages, { signal, game }),
// modelName(s, game), model(s), langLine(s), toast(text, bad), confirm(title, body, ok), busy(s), newBoard(s, game) }.
import { t as T } from '/i18n.js';
import { pieceSvg } from '/chess/pieces.js';
import { replay, legalMoves, sqName, sqIndex, colorOf, toSan, other, inCheck, kingSquare } from '/chess/rules.js';
import { bestMove, material } from '/chess/engine.js';
import * as G from '/chess/game.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ic = (n, cls = '') => `<svg class="ic ${cls}"><use href="#i-${n}"/></svg>`;
const FLAG = '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 21V4M5 4h11l-2 4 2 4H5"/></svg>';
const BULB = '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.6 10.8c.7.5 1.1 1.3 1.1 2.2h5c0-.9.4-1.7 1.1-2.2A6 6 0 0 0 12 3z"/></svg>';
const FLIP = '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 4v16M7 20l-3-3M7 20l3-3M17 20V4M17 4l-3 3M17 4l3 3"/></svg>';
const RANDOM = '<svg class="cc-q" viewBox="0 0 45 45" aria-hidden="true"><rect x="4" y="4" width="37" height="37" rx="6" class="cc-q-b"/><text x="22.5" y="31" text-anchor="middle">?</text></svg>';

let host = null;
// Per game, only in this window: the square picked, a hint, a promotion waiting for its piece, the model's request.
const ui = new Map(); // game id -> { sel, hint, promo, flipped, thinking: AbortController|null, error, live }
const uiOf = (g) => ui.get(g.id) || ui.set(g.id, { sel: -1, hint: null, promo: null, flipped: null, thinking: null, error: '', live: false }).get(g.id);

const CATS = [['bullet', 'Bullet'], ['blitz', 'Blitz'], ['rapid', 'Rapid']];
const fmtClock = (ms) => {
  const s = Math.max(0, ms) / 1000;
  if (s < 10) return `0:0${s.toFixed(1)}`.replace(/^0:0(\d\d)/, '0:$1');
  const m = Math.floor(s / 60); const r = Math.floor(s % 60);
  return m >= 60 ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`;
};
const timeWords = (id) => { const t = G.timeOf(id); if (!t || !t[1]) return T('No timer'); return t[2] ? `${t[1]} | ${t[2]}` : T('{0} min', t[1]); };

// ---------------------------------------------------------------- drawing
export function chessCardHtml(m, s) {
  const g = m.chess;
  if (!g) return '';
  const u = uiOf(g);
  // A game left on from before this window opened (the app closed mid-game) waits: its clocks stopped where the
  // last move left them, and Resume goes on. Nothing is taken off for the time the app was closed.
  if (g.phase === 'play' && !u.live && !g.paused) { g.paused = true; if (g.clock) g.clock.at = 0; }
  const name = host?.modelName(s, g) || 'AI';
  return `<div class="chess-card" data-chess-msg="${esc(m.id)}" translate="no">${boardColumn(g, u, name)}${sidePanel(g, u, name)}</div>`;
}
function boardColumn(g, u, name) {
  const r = replay(g.fen0, g.sans);
  const pos = r.pos;
  const flipped = u.flipped ?? ((g.user || (g.pick.color === 'b' ? 'b' : 'w')) === 'b');
  const legal = g.phase === 'play' ? legalMoves(pos) : [];
  const mine = g.phase === 'play' && !g.paused && pos.turn === g.user;
  const targets = mine && u.sel >= 0 ? legal.filter((mv) => mv.from === u.sel) : [];
  const last = r.moves.at(-1);
  const checkSq = inCheck(pos) ? kingSquare(pos.board, pos.turn) : -1;
  const order = [];
  for (let row = 0; row < 8; row++) for (let col = 0; col < 8; col++) order.push(flipped ? row * 8 + (7 - col) : (7 - row) * 8 + col);
  const squares = order.map((sq, i) => {
    const light = ((sq & 7) + (sq >> 3)) % 2 === 1;
    const p = pos.board[sq];
    const t = targets.find((mv) => mv.to === sq);
    const cls = ['cb-sq', light ? 'l' : 'd', last && (last.from === sq || last.to === sq) ? 'last' : '', u.sel === sq ? 'sel' : '', u.hint && (u.hint.from === sq || u.hint.to === sq) ? 'hint' : '', sq === checkSq ? 'check' : ''].filter(Boolean).join(' ');
    const dot = t ? `<span class="${p || t.flags === 'e' ? 'cb-ring' : 'cb-dot'}"></span>` : '';
    const mov = p && mine && colorOf(p) === g.user ? ' data-mine="1"' : '';
    return `<div class="${cls}" data-sq="${sq}"${mov}>${p ? pieceSvg(p) : ''}${dot}</div>`;
  }).join('');
  const promo = u.promo ? promoHtml(u.promo, g.user, flipped) : '';
  const shade = g.phase === 'setup' ? '<div class="cb-veil"></div>' : g.phase === 'play' && g.paused ? `<div class="cb-veil"><button class="btn primary" data-chess="resume">${esc(T('Resume'))}</button></div>` : '';
  const top = flipped ? 'w' : 'b';
  const bottom = other(top);
  const you = g.user || (g.pick.color === 'b' ? 'b' : 'w');
  const player = (side) => playerBar(g, side, side === you ? T('You') : name, side !== you, pos);
  // The frame: the files above and below, the ranks on both sides, as they lie from the user's side.
  const files = order.slice(0, 8).map((sq) => `<span>${'ABCDEFGH'[sq & 7]}</span>`).join('');
  const ranks = [0, 1, 2, 3, 4, 5, 6, 7].map((row) => `<span>${(order[row * 8] >> 3) + 1}</span>`).join('');
  const frame = `<i class="cb-gem" style="grid-area:1/1"></i><div class="cb-files" style="grid-area:1/2">${files}</div><i class="cb-gem" style="grid-area:1/3"></i>`
    + `<div class="cb-ranks" style="grid-area:2/1">${ranks}</div><div class="cb-ranks" style="grid-area:2/3">${ranks}</div>`
    + `<i class="cb-gem" style="grid-area:3/1"></i><div class="cb-files" style="grid-area:3/2">${files}</div><i class="cb-gem" style="grid-area:3/3"></i>`;
  return `<div class="chess-left">${player(top)}<div class="cb-frame">${frame}<div class="cb-board${flipped ? ' flipped' : ''}" style="grid-area:2/2">${squares}${promo}${shade}</div></div>${player(bottom)}</div>`;
}
function capturedOf(board, side) {
  // The other side's pieces that are gone (as a chess site shows them next to the name), and the material lead.
  const full = { p: 8, n: 2, b: 2, r: 2, q: 1 };
  const enemy = other(side);
  const have = { p: 0, n: 0, b: 0, r: 0, q: 0 };
  for (const p of board) if (p && colorOf(p) === enemy && have[p.toLowerCase()] !== undefined) have[p.toLowerCase()]++;
  const gone = [];
  for (const t of ['p', 'n', 'b', 'r', 'q']) for (let i = have[t]; i < full[t]; i++) gone.push(enemy === 'w' ? t.toUpperCase() : t);
  const mat = material(board);
  const lead = mat[side] - mat[enemy];
  return `<span class="cp-taken">${gone.map((p) => pieceSvg(p, 'mini')).join('')}${lead > 0 ? `<b>+${lead}</b>` : ''}</span>`;
}
function playerBar(g, side, label, isBot, pos) {
  const c = G.clocks(g);
  const clock = c ? `<span class="cb-clock${c.side === side ? ' on' : ''}${c[side] < 20000 ? ' low' : ''}" data-clock="${side}">${fmtClock(c[side])}</span>` : '';
  const avatar = `<span class="cb-av">${pieceSvg(isBot ? (side === 'w' ? 'N' : 'n') : (side === 'w' ? 'P' : 'p'))}</span>`;
  return `<div class="cb-player">${avatar}<span class="cb-name${isBot ? ' notranslate' : ''}">${esc(label)}</span>${g.phase !== 'setup' ? capturedOf(pos.board, side) : ''}${clock}</div>`;
}
function promoHtml(pr, side, flipped) {
  const col = flipped ? 7 - (pr.to & 7) : pr.to & 7;
  const top = (pr.to >> 3) === (flipped ? 0 : 7);
  const pieces = ['q', 'r', 'b', 'n'].map((t) => `<button class="cb-promo-p" data-promo="${t}" title="${esc(T({ q: 'Queen', r: 'Rook', b: 'Bishop', n: 'Knight' }[t]))}">${pieceSvg(side === 'w' ? t.toUpperCase() : t)}</button>`);
  return `<div class="cb-promo" style="left:${col * 12.5}%;${top ? 'top:0' : 'bottom:0'}">${(top ? pieces : pieces.reverse()).join('')}</div>`;
}
function bubble(text, cls = '') {
  return `<div class="cb-bot"><span class="cb-av big">${pieceSvg('N')}</span><div class="cb-bubble ${cls}">${text}</div></div>`;
}
function sidePanel(g, u, name) {
  const head = `<div class="cs-head">${pieceSvg('N', 'head')}<span>${esc(T('Play chess'))}</span></div>`;
  if (g.phase === 'setup') {
    const tbtn = (id) => `<button class="cs-time${g.pick.time === id ? ' on' : ''}" data-chess-time="${esc(id)}">${esc(timeWords(id))}</button>`;
    const cbtn = (c, inner, tip) => `<button class="cs-color${g.pick.color === c ? ' on' : ''}" data-chess-color="${c}" title="${esc(tip)}">${inner}</button>`;
    return `<div class="chess-side">${head}
      ${bubble(esc(T('Hi, I’m {0}. Pick a time and your colour, then press Start game.', name)))}
      <div class="cs-opts">
        <div class="cs-row">${tbtn('0')}</div>
        ${CATS.map(([k, label]) => `<div class="cs-cat">${esc(T(label))}</div><div class="cs-grid">${G.TIME_CONTROLS[k].map((x) => tbtn(x[0])).join('')}</div>`).join('')}
        <div class="cs-cat">${esc(T('Your colour'))}</div>
        <div class="cs-colors">${cbtn('w', pieceSvg('K'), T('White'))}${cbtn('random', RANDOM, T('Random'))}${cbtn('b', pieceSvg('k'), T('Black'))}</div>
      </div>
      <button class="cs-play" data-chess="play">${esc(T('Start game'))}</button></div>`;
  }
  const said = u.thinking ? `<span class="cb-dots"><i></i><i></i><i></i></span>`
    : u.error ? `${esc(u.error)}<br><button class="btn small" data-chess="retry">${esc(T('Try again'))}</button>`
      : g.phase === 'over' ? esc(T('Good game!'))
        : g.say ? `<span class="notranslate">${esc(g.say)}</span>` : esc(T(g.user === 'w' && !g.sans.length ? 'Your move. Good luck!' : g.mercy ? 'Let’s have a relaxed game.' : 'I’m playing to win.'));
  const rows = [];
  for (let i = 0; i < g.sans.length; i += 2) {
    const cell = (k) => (g.sans[k] ? `<span class="cs-mv${k === g.sans.length - 1 ? ' now' : ''}${g.by[k] === 'harness' ? ' auto' : ''}"${g.by[k] === 'harness' ? ` title="${esc(T('Comedy Harness played this move because the model did not give a legal one.'))}"` : ''}>${esc(g.sans[k])}</span>` : '<span></span>');
    rows.push(`<div class="cs-moverow"><span class="cs-no">${i / 2 + 1}.</span>${cell(i)}${cell(i + 1)}</div>`);
  }
  const status = g.phase === 'over' ? `<div class="cs-result">${esc(resultText(g, name))}</div>` : g.mercy ? `<div class="cs-note">${esc(T('Going easy on you, as you asked.'))}</div>` : '';
  const acts = g.phase === 'play'
    ? `<div class="cs-acts"><button class="cs-act" data-chess="resign" title="${esc(T('End match'))}">${FLAG}</button><button class="cs-act" data-chess="takeback" title="${esc(T('Take back'))}"${g.by.includes('user') ? '' : ' disabled'}>${ic('undo')}</button><button class="cs-act" data-chess="hint" title="${esc(T('Hint'))}"${G.isUserTurn(g) ? '' : ' disabled'}>${BULB}</button></div>`
    : `<div class="cs-acts two"><button class="cs-act wide" data-chess="rematch">${esc(T('Rematch'))}</button><button class="cs-act wide" data-chess="new">${esc(T('New game'))}</button></div>`;
  return `<div class="chess-side">${head}${bubble(said, u.thinking ? 'wait' : '')}
    ${status}<div class="cs-moves">${rows.join('') || `<div class="cs-empty">${esc(T('No moves yet.'))}</div>`}</div>
    ${acts}<div class="cs-tools"><button class="cs-tool" data-chess="copy" title="${esc(T('Copy the game (PGN)'))}">${ic('copy')}</button><button class="cs-tool" data-chess="save" title="${esc(T('Download the game (PGN)'))}">${ic('download')}</button><button class="cs-tool" data-chess="flip" title="${esc(T('Flip the board'))}">${FLIP}</button></div></div>`;
}
function resultText(g, name) {
  const line = G.resultLine(g, '{0}');
  return line.includes('{0}') ? T(line, name) : T(line);
}

// ---------------------------------------------------------------- updating
function cardEl(mid) { return document.querySelector(`.chess-card[data-chess-msg="${CSS.escape(mid)}"]`); }
function refresh(mid) {
  const el = cardEl(mid); const c = host?.chatOf(mid);
  if (!el || !c) return;
  const tmp = document.createElement('div');
  tmp.innerHTML = chessCardHtml(c.m, c.s);
  el.replaceWith(tmp.firstElementChild);
}
function changed(mid, c) { refresh(mid); host.save(c.s); }
// The clocks, a few times a second, without drawing the board again; a flag that falls ends the game.
function tick() {
  for (const el of document.querySelectorAll('.chess-card')) {
    const c = host?.chatOf(el.dataset.chessMsg);
    const g = c?.m.chess;
    if (!g || g.phase !== 'play' || !g.clock) continue;
    if (G.checkFlag(g)) { stopThinking(g); changed(c.m.id, c); continue; }
    const now = G.clocks(g);
    for (const side of ['w', 'b']) {
      const box = el.querySelector(`[data-clock="${side}"]`);
      if (!box) continue;
      const txt = fmtClock(now[side]);
      if (box.textContent !== txt) box.textContent = txt;
      box.classList.toggle('on', now.side === side);
      box.classList.toggle('low', now[side] < 20000);
    }
  }
}
function stopThinking(g) { const u = uiOf(g); u.thinking?.abort(); u.thinking = null; }

// ---------------------------------------------------------------- the model's turn
async function drive(mid) {
  const c = host?.chatOf(mid);
  const g = c?.m.chess;
  if (!g) return;
  const u = uiOf(g);
  if (!G.isModelTurn(g) || u.thinking) return;
  const ac = new AbortController();
  u.thinking = ac; u.error = '';
  const at = g.sans.length;
  refresh(mid);
  const stale = () => ac.signal.aborted || g.phase !== 'play' || g.sans.length !== at || !G.isModelTurn(g);
  try {
    const tries = [];
    let pick = null; let say = '';
    for (let k = 0; k < G.MAX_MODEL_TRIES && !pick; k++) {
      const text = await host.askModel(c.s, G.movePrompt(g, { langLine: host.langLine(c.s), tries }), { signal: ac.signal, game: g });
      if (stale()) return;
      const a = G.readAnswer(g, text);
      if (a.say) say = a.say;
      if (a.move) pick = a.move; else tries.push({ text, why: a.why });
    }
    if (stale()) return;
    let who = 'model';
    if (!pick) { // three answers and no legal move: the harness plays one so the game goes on (marked on the move)
      const r = replay(g.fen0, g.sans);
      pick = bestMove(r.pos, { depth: 2, ms: 600 })?.move;
      who = 'harness';
      say = '';
    }
    if (!pick) return;
    G.play(g, pick, who);
    g.say = who === 'harness' ? T('Comedy Harness played this move because the model did not give a legal one.') : say;
    u.thinking = null;
    changed(mid, c);
  } catch (e) {
    if (ac.signal.aborted || e.name === 'AbortError') return;
    G.pause(g);
    u.error = T('Could not get a move from the model: {0}', String(e.message || e).slice(0, 160));
    u.thinking = null;
    changed(mid, c);
  } finally {
    if (u.thinking === ac) { u.thinking = null; refresh(mid); }
  }
}

// ---------------------------------------------------------------- the user's moves
function tryMove(mid, from, to, promo = '') {
  const c = host.chatOf(mid); const g = c?.m.chess; if (!g || !G.isUserTurn(g)) return false;
  const u = uiOf(g);
  const r = replay(g.fen0, g.sans);
  const options = legalMoves(r.pos).filter((m) => m.from === from && m.to === to);
  if (!options.length) return false;
  if (options.some((m) => m.promo) && !promo) { u.promo = { from, to }; u.sel = -1; refresh(mid); return true; }
  const mv = promo ? options.find((m) => m.promo && m.promo.toLowerCase() === promo) : options[0];
  try { G.play(g, mv, 'user'); } catch (e) { host.toast(T(e.message), true); refresh(mid); return false; }
  u.sel = -1; u.hint = null; u.promo = null;
  changed(mid, c);
  if (G.isModelTurn(g)) drive(mid);
  return true;
}
function clickSquare(mid, sq) {
  const c = host.chatOf(mid); const g = c?.m.chess; if (!g || !G.isUserTurn(g)) return;
  const u = uiOf(g);
  const p = replay(g.fen0, g.sans).pos.board[sq];
  if (u.sel >= 0 && u.sel !== sq && tryMove(mid, u.sel, sq)) return;
  u.sel = p && colorOf(p) === g.user && u.sel !== sq ? sq : -1;
  refresh(mid);
}

async function act(mid, what, btn) {
  const c = host.chatOf(mid); const g = c?.m.chess; if (!g) return;
  const u = uiOf(g);
  const name = host.modelName(c.s, g);
  if (what === 'play') {
    if (host.busy?.(c.s)) { host.toast(T('Wait for the reply to finish, then press Start game.'), true); return; }
    G.startGame(g, { opponent: host.model?.(c.s) || null });
    u.live = true; u.sel = -1; u.hint = null; u.error = '';
    changed(mid, c);
    if (G.isModelTurn(g)) drive(mid);
    return;
  }
  if (what === 'resume') { u.live = true; G.resume(g); u.error = ''; changed(mid, c); if (G.isModelTurn(g)) drive(mid); return; }
  if (what === 'retry') { u.live = true; G.resume(g); u.error = ''; refresh(mid); drive(mid); return; }
  if (what === 'resign') {
    if (!(await host.confirm(T('End the match?'), T('The game ends here and counts as a win for {0}.', name), T('End match')))) return;
    stopThinking(g); G.resign(g); changed(mid, c); return;
  }
  if (what === 'takeback') { stopThinking(g); if (G.takeback(g)) { u.sel = -1; u.hint = null; u.promo = null; u.error = ''; changed(mid, c); } return; }
  if (what === 'hint') {
    if (!G.isUserTurn(g)) return;
    const b = bestMove(replay(g.fen0, g.sans).pos, { depth: 3, ms: 900 });
    if (b) { u.hint = { from: b.move.from, to: b.move.to }; g.hints = (g.hints || 0) + 1; changed(mid, c); }
    return;
  }
  if (what === 'flip') { u.flipped = !(u.flipped ?? (g.user || 'w') === 'b'); refresh(mid); return; }
  if (what === 'copy') { navigator.clipboard.writeText(G.pgn(g, name)); host.toast(T('Copied the game (PGN).')); return; }
  if (what === 'save') {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([G.pgn(g, name)], { type: 'application/x-chess-pgn' }));
    a.download = `chess-${new Date(g.started || Date.now()).toISOString().slice(0, 10)}.pgn`;
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    return;
  }
  if (what === 'rematch' || what === 'new') {
    const keep = { time: g.pick.time, color: what === 'rematch' && g.user ? other(g.user) : g.pick.color };
    const fresh = G.newGame(keep);
    fresh.mercy = !!g.mercy; // ("go easy on me" holds for the next game too)
    // Rematch starts at once with the colours swapped (as on a chess site); New game waits for the choices again.
    if (what === 'rematch') { G.startGame(fresh, { opponent: g.opponent || host.model?.(c.s) || null }); uiOf(fresh).live = true; }
    const m = host.newBoard(c.s, fresh);
    if (m && G.isModelTurn(fresh)) drive(m.id);
  }
}

// ---------------------------------------------------------------- dragging a piece
let drag = null; // { mid, from, ghost, startX, startY, moved }
function onDown(e) {
  const sqEl = e.target.closest?.('.cb-sq[data-mine]');
  if (!sqEl || e.button !== 0) return;
  const card = sqEl.closest('.chess-card');
  const svg = sqEl.querySelector('svg.cp');
  if (!svg) return;
  e.preventDefault();
  const rect = sqEl.getBoundingClientRect();
  const ghost = svg.cloneNode(true);
  ghost.classList.add('cb-ghost');
  Object.assign(ghost.style, { width: `${rect.width}px`, height: `${rect.height}px`, left: `${e.clientX - rect.width / 2}px`, top: `${e.clientY - rect.height / 2}px` });
  drag = { mid: card.dataset.chessMsg, from: Number(sqEl.dataset.sq), ghost, svg, startX: e.clientX, startY: e.clientY, moved: false, size: rect.width };
}
function onMove(e) {
  if (!drag) return;
  if (!drag.moved && Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) < 4) return;
  if (!drag.moved) {
    drag.moved = true;
    document.body.appendChild(drag.ghost);
    drag.svg.style.opacity = '.35';
    const c = host.chatOf(drag.mid); const g = c?.m.chess;
    if (g) { const u = uiOf(g); if (u.sel !== drag.from) { u.sel = drag.from; refresh(drag.mid); drag.svg = cardEl(drag.mid)?.querySelector(`.cb-sq[data-sq="${drag.from}"] svg.cp`) || drag.svg; drag.svg.style.opacity = '.35'; } }
  }
  drag.ghost.style.left = `${e.clientX - drag.size / 2}px`;
  drag.ghost.style.top = `${e.clientY - drag.size / 2}px`;
}
function onUp(e) {
  if (!drag) return;
  const d = drag; drag = null;
  d.ghost.remove();
  if (d.svg) d.svg.style.opacity = '';
  if (!d.moved) { clickSquare(d.mid, d.from); return; }
  const under = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('.cb-sq');
  const to = under && under.closest('.chess-card')?.dataset.chessMsg === d.mid ? Number(under.dataset.sq) : -1;
  if (to >= 0 && to !== d.from && tryMove(d.mid, d.from, to)) return;
  refresh(d.mid);
}

// ---------------------------------------------------------------- set up (app.js calls this once)
export function setupChess(h) {
  host = h;
  document.addEventListener('pointerdown', onDown);
  document.addEventListener('pointermove', onMove);
  document.addEventListener('pointerup', onUp);
  document.addEventListener('click', (e) => {
    const card = e.target.closest?.('.chess-card');
    if (!card) return;
    const mid = card.dataset.chessMsg;
    const c = host.chatOf(mid); const g = c?.m.chess; if (!g) return;
    const t = e.target.closest('[data-chess-time]');
    if (t && g.phase === 'setup') { g.pick.time = t.dataset.chessTime; changed(mid, c); return; }
    const col = e.target.closest('[data-chess-color]');
    if (col && g.phase === 'setup') { g.pick.color = col.dataset.chessColor; changed(mid, c); return; }
    const pr = e.target.closest('[data-promo]');
    if (pr) { const u = uiOf(g); if (u.promo) tryMove(mid, u.promo.from, u.promo.to, pr.dataset.promo); return; }
    const a = e.target.closest('[data-chess]');
    if (a && !a.disabled) { act(mid, a.dataset.chess, a); return; }
    if (e.target.closest('.cb-sq') && !e.target.closest('[data-mine]')) { const sq = Number(e.target.closest('.cb-sq').dataset.sq); clickSquare(mid, sq); }
  });
  setInterval(tick, 200);
}
// The game in a chat that is on and the model's to move (after a reload, a chat switch): drive it again.
export function wakeChess(mid) { const c = host?.chatOf(mid); if (c?.m.chess && uiOf(c.m.chess).live) drive(mid); }
// The chat's model changed its mind about mercy (the user asked): the board says so.
export function chessRefresh(mid) { refresh(mid); }
export const chessUi = (g) => uiOf(g);
export { G as chessGame };
