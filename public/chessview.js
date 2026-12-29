// The chess board in a chat message (a card like a chess site's "play a bot" page): before the game the time and
// colour choices and Play; during it the board, both clocks, the model's chat bubble, the moves, End match, Take
// back and Hint; after it the result, the game review (a pop-up that replays the game and grades every move),
// Rematch and the game as PGN. The user moves by clicking or dragging; the chat's model moves on its turn
// (public/chess/game.js asks it and checks the answer against the rules). Pieces slide to their square (a dragged
// piece is simply dropped) and every move has its sound (public/chess/sound.js).
// app.js gives it a host: { chatOf(msgId) -> { s, m } | null, save(s), askModel(s, messages, { signal, game, reply }),
//   say(text) (to a screen reader), readyModel(s, messages, { signal, game }) (loads the model first),
// modelName(s, game), model(s), langLine(s), toast(text, bad), confirm(title, body, ok), busy(s), newBoard(s, game) }.
import { t as T, dec } from '/i18n.js';
import { saveFile, openFiles } from '/savefile.js';
import { pieceSvg } from '/chess/pieces.js';
import { replay, legalMoves, colorOf, other, inCheck, kingSquare, parseMove, PIECE_VALUES } from '/chess/rules.js';
import { analyse } from '/chess/search.js';
import { figures, withPawn } from '/chess/figures.js';
import * as G from '/chess/game.js';
import { modelTurn, MOVE_MS } from '/chess/turn.js';
import { playSound, moveSound, soundOn, setSoundOn } from '/chess/sound.js';
import { CLASSES, CLASS_NAMES, gamePositions, reviewStep, startEval, accuracy, classCounts, winChance } from '/chess/review.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ic = (n, cls = '') => `<svg class="ic ${cls}"><use href="#i-${n}"/></svg>`;
const svgIc = (d) => `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const FLAG = svgIc('<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>');
const BULB = svgIc('<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.6 10.8c.7.5 1.1 1.3 1.1 2.2h5c0-.9.4-1.7 1.1-2.2A6 6 0 0 0 12 3z"/>');
const FLIP = svgIc('<path d="M7 4v16M7 20l-3-3M7 20l3-3M17 20V4M17 4l-3 3M17 4l3 3"/>');
const SPEAKER = svgIc('<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>');
const MUTED = svgIc('<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>');
const REVIEW = svgIc('<path d="M12 4.2l2.5 5.2 5.7.8-4.1 4 1 5.6-5.1-2.7-5.1 2.7 1-5.6-4.1-4 5.7-.8z"/>');
const FIRST = svgIc('<path d="M6 5v14M18 6l-7 6 7 6"/>');
const PREV = svgIc('<path d="M15 6l-6 6 6 6"/>');
const NEXT = svgIc('<path d="M9 6l6 6-6 6"/>');
const LAST = svgIc('<path d="M18 5v14M6 6l7 6-7 6"/>');
const RANDOM = '<svg class="cc-q" viewBox="0 0 45 45" aria-hidden="true"><rect x="4" y="4" width="37" height="37" rx="6" class="cc-q-b"/><text x="22.5" y="31" text-anchor="middle">?</text></svg>';
// The marks of the review's move classes (like a chess site's: a star for the best move, ?? for a blunder).
// Each mark is one SVG, the coloured circle and the shape together: drawn as a CSS round box with the shape on top,
// the two were rounded to screen pixels apart (at 125% display scaling 15 px is 18.75 pixels) and the shape could sit
// half a pixel to a pixel off the middle; as text (?, ??, ?!) the font's line height put it even further off.
// The 20 x 20 box: the circle fills it; the icons are drawn on 16 x 16 at 75% from (4, 4); ?, ?? and ?! are centred on
// (0, 0), drawn at 87.5% from the middle, two side by side at 80% of that.
const QUESTION = '<path d="M-2.4 -2.3C-2.4 -3.8 -1.3 -4.8 0 -4.8C1.4 -4.8 2.4 -3.9 2.4 -2.6C2.4 -1.5 1.7 -.9 1 -.4C.4 0 0 .5 0 1.3V1.8" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/><circle cy="4.5" r="1.3" fill="currentColor"/>';
const BANG = '<path d="M0 -4.8V1.6" stroke="currentColor" stroke-width="2.3" stroke-linecap="round"/><circle cy="4.5" r="1.3" fill="currentColor"/>';
const ALONE = '<path d="M0 -5V.9" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><circle cy="4.8" r="1.4" fill="currentColor"/>'; // ! without a ? beside it: more room above its dot, which closes up at 15 px
const qMark = (parts) => `<g transform="translate(10 10) scale(.875)">${parts.map(([shape, x, k = 0.8]) => `<g transform="translate(${x} 0) scale(${k})">${shape}</g>`).join('')}</g>`;
const icon16 = (d) => `<g transform="translate(4 4) scale(.75)">${d}</g>`;
const GLYPH = {
  brilliant: qMark([[ALONE, -2.2, 0.95], [ALONE, 2.2, 0.95]]), great: qMark([[ALONE, 0, 1]]),
  tricky: qMark([[BANG, -3.45], [QUESTION, 1.75]]),
  miss: icon16('<path d="M4.2 4.2l7.6 7.6M11.8 4.2l-7.6 7.6" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>'),
  book: icon16('<path d="M2.5 3.4C4.6 2.8 6.4 3.1 7.6 4.2v9.1c-1.2-1-3-1.3-5.1-.8zM13.5 3.4c-2.1-.6-3.9-.3-5.1.8v9.1c1.2-1 3-1.3 5.1-.8z" fill="currentColor"/>'),
  forced: icon16('<path d="M3.5 8h9M9 4.5L12.5 8 9 11.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>'),
  best: icon16('<path d="M8 2l1.9 4 4.4.5-3.3 3 .9 4.4L8 11.4l-3.9 2.3.9-4.4-3.3-3 4.4-.5z" fill="currentColor"/>'),
  excellent: icon16('<path transform="translate(-.24 -.42) scale(1.03)" d="M2 6.95h2.4v6.8H2zM5.6 13.75v-6.7l2.5-4.5c.4-.6 1.7-.4 1.7.8v2.4h3c.8 0 1.4.8 1.2 1.6l-1.2 5.4c-.2.6-.8 1-1.4 1z" fill="currentColor"/>'),
  good: icon16('<path d="M3.4 8.4l3 3 6.2-6.6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>'),
  inaccuracy: qMark([[QUESTION, -1.75], [BANG, 3.45]]), mistake: qMark([[QUESTION, 0, 1]]), blunder: qMark([[QUESTION, -3.3], [QUESTION, 3.3]]),
};
const classMark = (c, cls = '') => (c ? `<span class="cr-ic cr-${c} ${cls}" title="${esc(T(CLASS_NAMES[c]))}"><svg viewBox="0 0 20 20" aria-hidden="true"><circle class="cr-bg" cx="10" cy="10" r="10"/>${GLYPH[c]}</svg></span>` : '');

let host = null;
// Per game, only in this window: the square picked, a hint, a promotion waiting for its piece, the model's request,
// and what the board last showed (so a new move slides and sounds once, and the end of a game is noticed).
const ui = new Map(); // game id -> { sel, hint, promo, flipped, thinking: AbortController|null, until: when its time for this move is over, error, live, seen, seenPhase, anim, dropped, lowWarned }
const uiOf = (g) => ui.get(g.id) || ui.set(g.id, { sel: -1, hint: null, promo: null, flipped: null, thinking: null, until: null, error: '', live: false, seen: g.sans.length, seenPhase: g.phase, anim: null, dropped: false, lowWarned: false }).get(g.id);

const CATS = [['bullet', 'Bullet'], ['blitz', 'Blitz'], ['rapid', 'Rapid']];
const fmtClock = (ms) => {
  const s = Math.max(0, ms) / 1000;
  if (s < 10) return `0:0${s.toFixed(1)}`.replace(/^0:0(\d\d)/, '0:$1');
  const m = Math.floor(s / 60); const r = Math.floor(s % 60);
  return m >= 60 ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`;
};
const timeWords = (id) => { const t = G.timeOf(id); if (!t || !t[1]) return T('No Timer'); return t[2] ? `${t[1]} | ${t[2]}` : T('{0}min', t[1]); };

// ---------------------------------------------------------------- drawing a board (the card's and the review's)
const orderOf = (flipped) => { const o = []; for (let row = 0; row < 8; row++) for (let col = 0; col < 8; col++) o.push(flipped ? row * 8 + (7 - col) : (7 - row) * 8 + col); return o; };
// A square in words, for a screen reader: "Knight, White, g1", "e4, Possible Move".
const PIECES = { p: 'Pawn', n: 'Knight', b: 'Bishop', r: 'Rook', q: 'Queen', k: 'King' };
const squareName = (sq) => `${'abcdefgh'[sq & 7]}${(sq >> 3) + 1}`;
const squareWords = (sq, p, can) => [p && T(PIECES[p.toLowerCase()]), p && T(colorOf(p) === 'w' ? 'White' : 'Black'), squareName(sq), can && T('Possible Move')].filter(Boolean).join(', ');
// The 64 squares as they lie from one side. cur: the square the keyboard is on (only while a game is played). o: { last (move), sel, hint, targets, checkSq, mine (the side whose pieces
// can be picked up, or ''), mark: { sq, c } (a review class on a square) }.
function squaresHtml(pos, order, o = {}) {
  return order.map((sq) => {
    const light = ((sq & 7) + (sq >> 3)) % 2 === 1;
    const p = pos.board[sq];
    const t = o.targets?.find((mv) => mv.to === sq);
    const cls = ['cb-sq', light ? 'l' : 'd', o.last && (o.last.from === sq || o.last.to === sq) ? 'last' : '', o.sel === sq ? 'sel' : '', o.hint && (o.hint.from === sq || o.hint.to === sq) ? 'hint' : '', sq === o.checkSq ? 'cb-check' : ''].filter(Boolean).join(' ');
    const dot = t ? `<span class="${p || t.flags === 'e' ? 'cb-ring' : 'cb-dot'}"></span>` : '';
    const mov = p && o.mine && colorOf(p) === o.mine ? ' data-mine="1"' : '';
    const mark = o.mark && o.mark.sq === sq ? classMark(o.mark.c, 'cb-mark') : '';
    const keys = o.cur >= 0 ? ` role="button" tabindex="${sq === o.cur ? 0 : -1}" aria-label="${esc(squareWords(sq, p, !!t))}"${o.sel === sq ? ' aria-pressed="true"' : ''}` : '';
    return `<div class="${cls}" data-sq="${sq}"${mov}${keys}>${p ? pieceSvg(p) : ''}${dot}${mark}</div>`;
  }).join('');
}
// The frame: the files above and below, the ranks on both sides, as they lie from the user's side.
function frameHtml(order) {
  const files = order.slice(0, 8).map((sq) => `<span>${'ABCDEFGH'[sq & 7]}</span>`).join('');
  const ranks = [0, 1, 2, 3, 4, 5, 6, 7].map((row) => `<span>${(order[row * 8] >> 3) + 1}</span>`).join('');
  return `<i class="cb-gem" style="grid-area:1/1"></i><div class="cb-files" style="grid-area:1/2">${files}</div><i class="cb-gem" style="grid-area:1/3"></i>`
    + `<div class="cb-ranks" style="grid-area:2/1">${ranks}</div><div class="cb-ranks" style="grid-area:2/3">${ranks}</div>`
    + `<i class="cb-gem" style="grid-area:3/1"></i><div class="cb-files" style="grid-area:3/2">${files}</div><i class="cb-gem" style="grid-area:3/3"></i>`;
}
// An arrow over the board (the hint, the review's better move): squares from and to.
function arrowSvg(from, to, flipped, cls = '') {
  const xy = (sq) => [(flipped ? 7 - (sq & 7) : sq & 7) + 0.5, (flipped ? sq >> 3 : 7 - (sq >> 3)) + 0.5];
  const [x1, y1] = xy(from); const [x2, y2] = xy(to);
  const len = Math.hypot(x2 - x1, y2 - y1) || 1; const ux = (x2 - x1) / len; const uy = (y2 - y1) / len;
  const px = -uy; const py = ux; const w = 0.1; const hw = 0.27;
  const sx = x1 + ux * 0.2; const sy = y1 + uy * 0.2; const tx = x2 - ux * 0.12; const ty = y2 - uy * 0.12;
  const hx = tx - ux * 0.38; const hy = ty - uy * 0.38;
  const pts = [[sx + px * w, sy + py * w], [hx + px * w, hy + py * w], [hx + px * hw, hy + py * hw], [tx, ty], [hx - px * hw, hy - py * hw], [hx - px * w, hy - py * w], [sx - px * w, sy - py * w]];
  return `<svg class="cb-arrow ${cls}" viewBox="0 0 8 8" aria-hidden="true"><polygon points="${pts.map((p) => p.map((n) => n.toFixed(3)).join(',')).join(' ')}"/></svg>`;
}

// ---------------------------------------------------------------- the card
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
  const order = orderOf(flipped);
  const squares = squaresHtml(pos, order, {
    last: r.moves.at(-1), sel: u.sel, hint: u.hint, targets: mine && u.sel >= 0 ? legal.filter((mv) => mv.from === u.sel) : [],
    checkSq: inCheck(pos) ? kingSquare(pos.board, pos.turn) : -1, mine: mine ? g.user : '',
    cur: g.phase === 'play' && !g.paused ? u.cur ?? kingSquare(pos.board, g.user) : -1,
  });
  const hint = u.hint && mine ? arrowSvg(u.hint.from, u.hint.to, flipped, 'hint') : '';
  const promo = u.promo ? promoHtml(u.promo, g.user, flipped) : '';
  const shade = g.phase === 'setup' ? '<div class="cb-veil"></div>' : g.phase === 'play' && g.paused ? `<div class="cb-veil"><button class="btn primary" data-chess="resume">${esc(T('Resume'))}</button></div>` : '';
  const top = flipped ? 'w' : 'b';
  const bottom = other(top);
  const you = g.user || (g.pick.color === 'b' ? 'b' : 'w');
  const player = (side) => playerBar(g, side, side === you ? T('You') : name, side !== you, r.moves);
  return `<div class="chess-left">${player(top)}<div class="cb-frame">${frameHtml(order)}<div class="cb-board${flipped ? ' flipped' : ''}" style="grid-area:2/2" role="application" aria-label="${esc(T('Chess board: the arrow keys move over it, Enter picks a piece up and puts it down.'))}">${squares}${hint}${promo}${shade}</div></div>${player(bottom)}</div>`;
}
// The pieces one side has taken (next to its name, cheapest first) and what they are worth: "+4" for a knight and a
// pawn. Both sides show theirs. Counted from the moves, so a pawn that promoted isn't counted as taken.
const TAKEN_ORDER = 'pnbrq';
function capturedOf(moves, side) {
  const taken = moves.filter((mv) => mv.captured && colorOf(mv.piece) === side).map((mv) => mv.captured);
  taken.sort((a, b) => TAKEN_ORDER.indexOf(a.toLowerCase()) - TAKEN_ORDER.indexOf(b.toLowerCase()));
  const points = taken.reduce((n, p) => n + (PIECE_VALUES[p.toLowerCase()] || 0), 0);
  return `<span class="cp-taken">${taken.map((p) => pieceSvg(p, 'mini')).join('')}${points > 0 ? `<b>+${points}</b>` : ''}</span>`;
}
function playerBar(g, side, label, isBot, moves, clocks = true) {
  const c = clocks ? G.clocks(g) : null;
  const clock = c ? `<span class="cb-clock${c.side === side ? ' on' : ''}${c[side] < 20000 ? ' low' : ''}" data-clock="${side}">${fmtClock(c[side])}</span>` : '';
  const avatar = `<span class="cb-av">${pieceSvg(isBot ? (side === 'w' ? 'N' : 'n') : (side === 'w' ? 'P' : 'p'))}</span>`;
  return `<div class="cb-player">${avatar}<span class="cb-name${isBot ? ' notranslate' : ''}" title="${esc(label)}">${esc(label)}</span>${g.phase !== 'setup' ? capturedOf(moves, side) : ''}${clock}</div>`;
}
function promoHtml(pr, side, flipped) {
  const col = flipped ? 7 - (pr.to & 7) : pr.to & 7;
  const top = (pr.to >> 3) === (flipped ? 0 : 7);
  const pieces = ['q', 'r', 'b', 'n'].map((t) => `<button class="cb-promo-p" data-promo="${t}" title="${esc(T({ q: 'Queen', r: 'Rook', b: 'Bishop', n: 'Knight' }[t]))}">${pieceSvg(side === 'w' ? t.toUpperCase() : t)}</button>`);
  return `<div class="cb-promo" style="left:${col * 12.5}%;${top ? 'top:0' : 'bottom:0'}">${(top ? pieces : pieces.reverse()).join('')}</div>`;
}
// Beside the dots: that the model is loading, then the last ten seconds it has for its move.
function leftText(u) {
  if (!u.thinking || u.until === null) return '';
  if (!u.until) return Date.now() - u.since > 700 ? T('Loading the model…') : ''; // (one that is there already answers at once)
  const s = Math.ceil((u.until - Date.now()) / 1000);
  return s > 0 && s <= 10 ? T('{0}s left', s) : '';
}
function bubble(text, cls = '') {
  return `<div class="cb-bot"><span class="cb-av big">${pieceSvg('N')}</span><div class="cb-bubble ${cls}">${text}</div></div>`;
}
function sidePanel(g, u, name) {
  const head = `<div class="cs-head">${pieceSvg('N', 'head')}<span>${esc(T('Play Chess'))}</span></div>`;
  if (g.phase === 'setup') {
    const tbtn = (id) => `<button class="cs-time${g.pick.time === id ? ' on' : ''}" data-chess-time="${esc(id)}">${esc(timeWords(id))}</button>`;
    const cbtn = (c, inner, tip) => `<button class="cs-color${g.pick.color === c ? ' on' : ''}" data-chess-color="${c}" title="${esc(tip)}">${inner}</button>`;
    return `<div class="chess-side">${head}
      ${bubble(esc(T('Hi, I’m {0}. Pick a time and your color, then press Start Game.', name)))}
      <div class="cs-opts">
        <div class="cs-row">${tbtn('0')}</div>
        ${CATS.map(([k, label]) => `<div class="cs-cat">${esc(T(label))}</div><div class="cs-grid">${G.TIME_CONTROLS[k].map((x) => tbtn(x[0])).join('')}</div>`).join('')}
        <div class="cs-cat">${esc(T('Your Color'))}</div>
        <div class="cs-colors">${cbtn('w', pieceSvg('K'), T('White'))}${cbtn('random', RANDOM, T('Random'))}${cbtn('b', pieceSvg('k'), T('Black'))}</div>
      </div>
      <button class="cs-play" data-chess="play">${esc(T('Start Game'))}</button>
      <button class="cs-act cs-open" data-chess="open">${ic('upload')}<span>${esc(T('Open a Game (PGN)…'))}</span></button></div>`;
  }
  const said = u.thinking ? `<span class="cb-dots"><i></i><i></i><i></i></span><span class="cb-left">${esc(leftText(u))}</span>`
    : u.error ? `${esc(u.error)}<br><button class="btn small" data-chess="retry">${esc(T('Try Again'))}</button>`
      : g.phase === 'over' ? esc(T(G.overLine(g)))
        : g.say ? `<span class="notranslate">${esc(g.say)}</span>` : esc(T(g.user === 'w' && !g.sans.length ? 'Your move. Good luck!' : g.mercy ? 'Let’s have a relaxed game.' : 'I’m playing to win.'));
  const rows = [];
  for (let i = 0; i < g.sans.length; i += 2) {
    const cell = (k) => (g.sans[k] ? `<span class="cs-mv${k === g.sans.length - 1 ? ' now' : ''}${g.by[k] === 'harness' ? ' auto' : ''}" data-ply="${k + 1}"${g.by[k] === 'harness' ? ` title="${esc(whyOurs(g, k))}"` : ''}>${esc(withPawn(figures(g.sans[k])))}</span>` : '<span></span>');
    rows.push(`<div class="cs-moverow"><span class="cs-no">${i / 2 + 1}.</span>${cell(i)}${cell(i + 1)}</div>`);
  }
  const opening = G.openingName(g.sans);
  const status = g.phase === 'over' ? `<div class="cs-result">${esc(resultText(g, name))}</div>` : g.mercy ? `<div class="cs-note">${esc(T('Going easy on you, as you asked.'))}</div>` : '';
  const acts = g.phase === 'play'
    ? `<div class="cs-acts"><button class="cs-act" data-chess="resign" title="${esc(T('End Match'))}">${FLAG}</button><button class="cs-act" data-chess="takeback" title="${esc(T('Take Back'))}"${g.by.includes('user') ? '' : ' disabled'}>${ic('undo')}</button><button class="cs-act" data-chess="hint" title="${esc(T('Hint'))}"${G.isUserTurn(g) ? '' : ' disabled'}>${BULB}</button></div>`
    : `<div class="cs-acts over"><button class="cs-review" data-chess="review">${REVIEW}<span>${esc(T('Game Review'))}</span></button><button class="cs-act wide" data-chess="rematch">${esc(T('Rematch'))}</button><button class="cs-act wide" data-chess="new">${esc(T('New Game'))}</button></div>`;
  const sound = soundOn();
  return `<div class="chess-side">${head}${bubble(said, u.thinking ? 'wait' : '')}
    ${status}${opening ? `<div class="cs-opening notranslate" title="${esc(T('Chess Opening'))}">${esc(opening)}</div>` : ''}<div class="cs-moves${g.phase === 'over' ? ' over' : ''}">${rows.join('') || `<div class="cs-empty">${esc(T('No moves yet'))}</div>`}</div>
    ${acts}<div class="cs-tools"><button class="cs-tool" data-chess="copy" title="${esc(T('Copy the Game (PGN)'))}">${ic('copy')}</button><button class="cs-tool" data-chess="save" title="${esc(T('Download the Game (PGN)'))}">${ic('download')}</button><button class="cs-tool" data-chess="open" title="${esc(T('Open a Game (PGN)…'))}">${ic('upload')}</button><button class="cs-tool" data-chess="flip" title="${esc(T('Flip the Board'))}">${FLIP}</button><button class="cs-tool" data-chess="sound" title="${esc(T(sound ? 'Turn the Sounds Off' : 'Turn the Sounds On'))}" aria-pressed="${sound}">${sound ? SPEAKER : MUTED}</button></div></div>`;
}
function resultText(g, name) {
  const line = G.resultLine(g, '{0}');
  return line.includes('{0}') ? T(line, name) : T(line);
}

// ---------------------------------------------------------------- moving pieces
const reduced = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
// Slides the move's piece (and a castling rook) from where it was to where it stands now on a freshly drawn board;
// a taken piece fades under it. since: ms the slide has already run (a board drawn again mid-slide goes on).
function slideMove(boardEl, mv, since = 0) {
  if (!boardEl || !mv || reduced()) return 0;
  const sqEl = (sq) => boardEl.querySelector(`.cb-sq[data-sq="${sq}"]`);
  const dist = Math.max(Math.abs((mv.to & 7) - (mv.from & 7)), Math.abs((mv.to >> 3) - (mv.from >> 3)));
  const ms = Math.min(260, 140 + dist * 18);
  if (since >= ms) return 0;
  const slide = (from, to) => {
    const a = sqEl(from); const b = sqEl(to); const piece = b?.querySelector(':scope > svg.cp');
    if (!a || !piece) return;
    const ra = a.getBoundingClientRect(); const rb = b.getBoundingClientRect();
    b.classList.add('cb-moving');
    const an = piece.animate([{ transform: `translate(${ra.left - rb.left}px, ${ra.top - rb.top}px)` }, { transform: 'translate(0, 0)' }], { duration: ms, easing: 'cubic-bezier(.3, .7, .4, 1)' });
    an.currentTime = since;
    const done = () => b.classList.remove('cb-moving');
    an.onfinish = done; an.oncancel = done;
  };
  if (mv.captured) {
    const at = mv.flags === 'e' ? mv.to + (colorOf(mv.piece) === 'w' ? -8 : 8) : mv.to;
    const sq = sqEl(at);
    if (sq) {
      const ghost = document.createElement('span');
      ghost.className = 'cb-taken';
      ghost.innerHTML = pieceSvg(mv.captured);
      sq.prepend(ghost);
      const an = ghost.animate([{ opacity: 1 }, { opacity: 1, offset: 0.7 }, { opacity: 0 }], { duration: ms, fill: 'forwards' });
      an.currentTime = since;
      an.onfinish = () => ghost.remove();
    }
  }
  slide(mv.from, mv.to);
  if (mv.flags === 'k') slide(mv.to + 1, mv.to - 1);
  if (mv.flags === 'q') slide(mv.to - 2, mv.to + 1);
  return ms - since;
}
// The sound of a move that was just made (when its piece lands). mine: the user's own move.
function moveSoundOf(g, mv, san, mine, delay = 0) {
  const name = moveSound(mv, /[+#]$/.test(san || ''));
  if (delay > 0) setTimeout(() => playSound(name, { mine }), delay); else playSound(name, { mine });
}
function endSound(g) { const r = g.result; playSound(!r?.winner ? 'draw' : r.winner === g.user ? 'win' : 'lose'); }

// ---------------------------------------------------------------- updating
function cardEl(mid) { return document.querySelector(`.chess-card[data-chess-msg="${CSS.escape(mid)}"]`); }
function refresh(mid) {
  const c = host?.chatOf(mid);
  const g = c?.m.chess;
  if (!g) return;
  const u = uiOf(g);
  const was = { plies: u.seen, phase: u.seenPhase };
  u.seen = g.sans.length; u.seenPhase = g.phase;
  const el = cardEl(mid);
  if (el) {
    const tmp = document.createElement('div');
    tmp.innerHTML = chessCardHtml(c.m, c.s);
    const fresh = tmp.firstElementChild;
    el.replaceWith(fresh);
    const boardEl = fresh.querySelector('.cb-board');
    // A new move: it slides in (unless it was dragged there) and sounds when it lands.
    if (g.sans.length === was.plies + 1) {
      const r = replay(g.fen0, g.sans);
      const mv = r.moves.at(-1);
      const mine = g.by.at(-1) === 'user';
      const left = u.dropped ? 0 : slideMove(boardEl, mv);
      u.anim = left ? { mv, at: performance.now(), total: left } : null;
      moveSoundOf(g, mv, mv.san, mine, left ? left - 30 : 0);
      if (!mine && keyBoard === mid) host.say?.(T('{0} played {1}', host.modelName(c.s, g), mv.san));
    } else if (g.sans.length < was.plies) { u.anim = null; playSound('move'); } // taken back
    else if (u.anim && g.sans.length === was.plies) {
      // Drawn again in the middle of a slide (the bubble changed): the slide goes on where it was.
      const since = performance.now() - u.anim.at;
      if (since < u.anim.total) slideMove(boardEl, u.anim.mv, since); else u.anim = null;
    }
  }
  u.dropped = false;
  if (was.phase === 'setup' && g.phase === 'play') playSound('start');
  if (was.phase === 'play' && g.phase === 'over') {
    setTimeout(() => endSound(g), g.sans.length > was.plies ? 320 : 0);
    // The game ended here and now: its review opens by itself, once the last move has landed.
    if (u.live && el) setTimeout(() => { if (cardEl(mid) && !rv) openReview(mid, g.sans.length); }, 1100);
  }
}
function changed(mid, c) { refresh(mid); host.save(c.s); }
// The clocks, a few times a second, without drawing the board again; a flag that falls ends the game.
function tick() {
  keepKeys();
  for (const el of document.querySelectorAll('.chess-card')) {
    const c = host?.chatOf(el.dataset.chessMsg);
    const g = c?.m.chess;
    if (!g || g.phase !== 'play') continue;
    const left = el.querySelector('.cb-left'); if (left) { const t = leftText(uiOf(g)); if (left.textContent !== t) left.textContent = t; }
    if (!g.clock) continue;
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
    // Ten seconds left on the user's clock: two quick ticks, once a game.
    const u = uiOf(g);
    if (now.side === g.user && now[g.user] < 10000 && g.clock.base >= 60000 && !u.lowWarned) { u.lowWarned = true; playSound('lowtime'); }
  }
}
function stopThinking(g) { const u = uiOf(g); u.thinking?.abort(); u.thinking = null; }

// ---------------------------------------------------------------- the model's turn
// The bot's line after its move: a reaction when something happened (a check, a capture…: always true), else its own
// SAY when the board bears it out, else a line that is.
// Why Comedy Harness played a move itself. g.late: the plies of the moves the model took too long for.
const whyOurs = (g, ply) => (g.late?.includes(ply) ? T('Comedy Harness played this move because the model took longer than {0} seconds.', MOVE_MS / 1000) : T('Comedy Harness played this move because the model didn’t give a legal one.'));
function botLine(g, who, say) {
  if (who === 'harness') return whyOurs(g, g.sans.length - 1);
  const event = G.botReaction(g);
  if (event) return T(event);
  if (say && !G.sayProblem(g, say)) return say;
  return T(G.quietLine(g));
}
async function drive(mid) {
  const c = host?.chatOf(mid);
  const g = c?.m.chess;
  if (!g) return;
  const u = uiOf(g);
  if (!G.isModelTurn(g) || u.thinking) return;
  const ac = new AbortController();
  u.thinking = ac; u.error = ''; u.until = null;
  const at = g.sans.length;
  refresh(mid);
  const stale = () => ac.signal.aborted || g.phase !== 'play' || g.sans.length !== at || !G.isModelTurn(g);
  try {
    const r = await modelTurn(g, {
      langLine: host.langLine(c.s), signal: ac.signal, stale, onPhase: (until) => { u.until = until; u.since = Date.now(); }, // (tick writes it beside the dots)
      ready: host.readyModel ? (messages, o) => host.readyModel(c.s, messages, { ...o, game: g }) : null,
      ask: (messages, o) => host.askModel(c.s, messages, { ...o, game: g }),
    });
    if (!r || stale()) return;
    if (r.why === 'time') (g.late ||= []).push(at);
    G.play(g, r.move, r.who);
    g.say = botLine(g, r.who, r.say);
    u.thinking = null;
    changed(mid, c);
  } catch (e) {
    if (ac.signal.aborted || e.name === 'AbortError') return;
    G.pause(g);
    u.error = T('Couldn’t get a move from the model: {0}', String(e.message || e).slice(0, 160));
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

async function act(mid, what) {
  const c = host.chatOf(mid); const g = c?.m.chess; if (!g) return;
  const u = uiOf(g);
  const name = host.modelName(c.s, g);
  if (what === 'play') {
    if (host.busy?.(c.s)) { host.toast(T('Wait for the reply to finish, then press Start Game.'), true); return; }
    G.startGame(g, { opponent: host.model?.(c.s) || null });
    u.live = true; u.sel = -1; u.hint = null; u.error = ''; u.lowWarned = false;
    changed(mid, c);
    if (G.isModelTurn(g)) drive(mid);
    return;
  }
  if (what === 'resume') { u.live = true; G.resume(g); u.error = ''; changed(mid, c); if (G.isModelTurn(g)) drive(mid); return; }
  if (what === 'retry') { u.live = true; G.resume(g); u.error = ''; refresh(mid); drive(mid); return; }
  if (what === 'resign') {
    if (!(await host.confirm(T('End the match?'), T('The game ends here and counts as a win for {0}.', name), T('End Match')))) return;
    stopThinking(g); G.resign(g); changed(mid, c); return;
  }
  if (what === 'takeback') { stopThinking(g); if (G.takeback(g)) { u.sel = -1; u.hint = null; u.promo = null; u.error = ''; changed(mid, c); } return; }
  if (what === 'hint') {
    if (!G.isUserTurn(g)) return;
    const n = g.sans.length; const b = await bestMove(g);
    if (b && g.sans.length === n && G.isUserTurn(g)) { u.hint = { from: b.from, to: b.to }; g.hints = (g.hints || 0) + 1; changed(mid, c); }
    return;
  }
  if (what === 'flip') { u.flipped = !(u.flipped ?? (g.user || 'w') === 'b'); refresh(mid); return; }
  if (what === 'sound') { setSoundOn(!soundOn()); refresh(mid); if (soundOn()) playSound('move'); return; }
  if (what === 'review') { openReview(mid); return; }
  if (what === 'copy') { try { await navigator.clipboard.writeText(G.pgn(g, name)); host.toast(T('Copied the game (PGN)')); } catch { host.toast(T('Couldn’t copy'), true); } return; }
  if (what === 'save') {
    const r = await saveFile(new Blob([G.pgn(g, name)], { type: 'application/x-chess-pgn' }), `chess-${new Date(g.started || Date.now()).toISOString().slice(0, 10)}.pgn`);
    if (r.failed) host.toast(T('It couldn’t be saved'), true);
    return;
  }
  if (what === 'open') { // a saved game: on this board when nothing is on it yet, else on a new one
    const [file] = await openFiles('.pgn'); if (!file) return;
    let game; try { game = G.readPgn(await file.text()); } catch (e) { host.toast(T(e.message), true); return; }
    if (g.phase === 'setup') { c.m.chess = game; changed(mid, c); return; }
    if (g.phase === 'play') { stopThinking(g); G.pause(g); changed(mid, c); }
    host.newBoard(c.s, game);
    return;
  }
  if (what === 'rematch' || what === 'new') {
    const keep = { time: g.pick.time, color: what === 'rematch' && g.user ? other(g.user) : g.pick.color };
    const fresh = G.newGame(keep);
    fresh.mercy = !!g.mercy; // ("go easy on me" holds for the next game too)
    // Rematch starts at once with the colours swapped (as on a chess site); New game waits for the choices again.
    if (what === 'rematch') { G.startGame(fresh, { opponent: g.opponent || host.model?.(c.s) || null }); uiOf(fresh).live = true; playSound('start'); }
    const m = host.newBoard(c.s, fresh);
    if (m && G.isModelTurn(fresh)) drive(m.id);
  }
}

// ---------------------------------------------------------------- the board by keyboard
// Tab comes to the board once, the arrows go over its squares as they lie on screen, Enter or Space picks a piece up and
// puts it down, Esc puts it back. The card is drawn again after every move, so the square with the focus gets it back.
let keyBoard = ''; // the message whose board has the focus
function keySquare(card, u, sq) {
  u.cur = sq;
  card.querySelectorAll('.cb-sq[tabindex="0"]').forEach((x) => { x.tabIndex = -1; });
  const el = card.querySelector(`.cb-sq[data-sq="${sq}"]`); if (el) { el.tabIndex = 0; el.focus({ preventScroll: true }); el.scrollIntoView({ block: 'nearest' }); }
}
function onBoardKey(e) {
  const sqEl = e.target.closest?.('.chess-card .cb-sq[tabindex]'); if (!sqEl || e.ctrlKey || e.metaKey || e.altKey) return;
  const card = sqEl.closest('.chess-card'); const mid = card.dataset.chessMsg; const g = host?.chatOf(mid)?.m.chess; if (!g) return;
  const u = uiOf(g); const sq = Number(sqEl.dataset.sq);
  const order = [...card.querySelectorAll('.cb-sq')].map((x) => Number(x.dataset.sq)); const i = order.indexOf(sq);
  const to = { ArrowLeft: i % 8 ? i - 1 : i, ArrowRight: i % 8 < 7 ? i + 1 : i, ArrowUp: i > 7 ? i - 8 : i, ArrowDown: i < 56 ? i + 8 : i, Home: i - (i % 8), End: i - (i % 8) + 7 }[e.key];
  if (to !== undefined) keySquare(card, u, order[to]);
  else if (e.key === 'Enter' || e.key === ' ') { u.cur = sq; clickSquare(mid, sq); if (u.promo) cardEl(mid)?.querySelector('[data-promo]')?.focus(); }
  else if (e.key === 'Escape' && u.sel >= 0) { u.sel = -1; refresh(mid); }
  else return;
  e.preventDefault(); e.stopPropagation();
}
// (from the 200 ms tick: whatever drew the card again, the board keeps the keyboard)
function keepKeys() {
  if (!keyBoard || (document.activeElement && document.activeElement !== document.body)) return;
  const card = cardEl(keyBoard); if (!card) { keyBoard = ''; return; }
  (card.querySelector('[data-promo]') || card.querySelector('.cb-sq[tabindex="0"]'))?.focus({ preventScroll: true });
}

// ---------------------------------------------------------------- dragging a piece
let drag = null; // { mid, from, ghost, startX, startY, moved }
function onDown(e) {
  const sqEl = e.target.closest?.('.chess-card .cb-sq[data-mine]');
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
function onCancel() {
  if (!drag) return;
  const d = drag; drag = null;
  d.ghost.remove();
  if (d.svg) d.svg.style.opacity = '';
}
function onUp(e) {
  if (!drag) return;
  const d = drag; drag = null;
  d.ghost.remove();
  if (d.svg) d.svg.style.opacity = '';
  if (!d.moved) { clickSquare(d.mid, d.from); return; }
  const under = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('.cb-sq');
  const to = under && under.closest('.chess-card')?.dataset.chessMsg === d.mid ? Number(under.dataset.sq) : -1;
  const g = host.chatOf(d.mid)?.m.chess;
  if (g) uiOf(g).dropped = true; // (a dropped piece is already where it goes: no slide)
  if (to >= 0 && to !== d.from && tryMove(d.mid, d.from, to)) return;
  if (g) uiOf(g).dropped = false;
  if (to >= 0 && to !== d.from) playSound('illegal'); // dropped on a square it can't go to
  refresh(d.mid);
}

// ---------------------------------------------------------------- the game review (a pop-up when a game ends)
// The game replayed move by move on its own board, with each move graded by the small engine (public/chess/review.js,
// run in public/chess/review-worker.js): the accuracy of both sides, how many moves of each kind, a better move as an
// arrow, and the evaluation bar. The arrow keys, Home/End and Space step through it; Esc closes it.
let rv = null; // { mid, g, name, at, steps, last, plies, e0, done, id, flipped, timer }
let worker = null; let reviewSeq = 0;
// From the site root, like the imports at the top: a relative address resolves against the page, not this file.
const newWorker = () => new Worker('/chess/review-worker.js', { type: 'module' });
// The best move now, for the Hint: from a worker of its own, so neither the page waits for it nor it for a review; without
// one, worked out here.
function bestMove(g) {
  const here = () => analyse(replay(g.fen0, g.sans).pos, { ms: 1200 }).best?.move || null;
  return new Promise((resolve) => {
    let w = null; const end = (move) => { w?.terminate(); resolve(move); };
    try { w = newWorker(); w.onmessage = (ev) => end(ev.data.move); w.onerror = () => end(here()); w.postMessage({ hint: true, fen0: g.fen0, sans: g.sans }); } catch { end(here()); }
  });
}
const kept = new Map(); // game id -> { plies, e0, done } (a review closed half way goes on from there)
function openReview(mid, at) {
  const c = host?.chatOf(mid); const g = c?.m.chess;
  if (!g || g.phase !== 'over') return;
  closeReview();
  const { steps, last } = gamePositions(g.fen0, g.sans); for (const x of steps) x.shown = withPawn(figures(x.san)); // (♞f3 in the list)
  const u = uiOf(g);
  rv = { mid, g, name: host.modelName(c.s, g), steps, last, at: at ?? steps.length, plies: [], e0: null, done: false, id: 0, flipped: u.flipped ?? g.user === 'b', timer: 0 };
  const back = document.createElement('div');
  back.className = 'crv-back';
  back.innerHTML = `<div class="crv" role="dialog" aria-modal="true" aria-label="${esc(T('Game Review'))}" tabindex="-1" translate="no"></div>`;
  document.body.appendChild(back);
  back.addEventListener('pointerdown', (e) => { if (e.target === back) closeReview(); });
  back.addEventListener('click', onReviewClick);
  startAnalysis();
  paintReview(true);
  back.querySelector('.crv').focus({ preventScroll: true });
  document.addEventListener('keydown', onReviewKey, true);
}
function closeReview() {
  if (!rv) return;
  clearInterval(rv.timer);
  if (!rv.done && worker) { worker.terminate(); worker = null; }
  rv = null;
  document.querySelector('.crv-back')?.remove();
  document.removeEventListener('keydown', onReviewKey, true);
}
function startAnalysis() {
  const g = rv.g; const n = rv.steps.length;
  const saved = g.review?.v === 2 && g.review.tricky && g.review.done && /* (one from before Tricky is done again) */ g.review.plies?.length === n ? g.review : kept.get(g.id);
  rv.plies = saved?.plies?.length === n ? [...saved.plies] : new Array(n).fill(null);
  rv.e0 = saved?.e0 || null;
  if (saved?.done && rv.plies.every(Boolean)) { rv.done = true; return; }
  const from = Math.max(0, rv.plies.findIndex((p) => !p));
  const msg = { id: (rv.id = ++reviewSeq), fen0: g.fen0, sans: g.sans, book: G.bookPlies(g.sans, g.fen0), from, plies: rv.plies.slice(0, from) };
  try {
    worker ||= newWorker();
    worker.onmessage = (ev) => reviewResult(ev.data);
    worker.onerror = () => { worker?.terminate(); worker = null; reviewHere(msg); };
    worker.postMessage(msg);
  } catch { worker = null; reviewHere(msg); }
}
// Without a worker: the same review on the page, a move at a time.
async function reviewHere(msg) {
  const { steps } = gamePositions(msg.fen0, msg.sans);
  const e0 = startEval(msg.fen0);
  for (let i = msg.from; i < steps.length; i++) {
    await new Promise((r) => setTimeout(r, 15));
    if (!rv || rv.id !== msg.id) return;
    reviewResult({ id: msg.id, i, ply: reviewStep(steps, i, rv.plies, { book: msg.book }) });
  }
  reviewResult({ id: msg.id, done: true, e0 });
}
function reviewResult(d) {
  if (!rv || d.id !== rv.id) return;
  const g = rv.g;
  if (d.done) {
    rv.done = true; rv.e0 = d.e0;
    g.review = { v: 2, tricky: true, plies: rv.plies, e0: d.e0, done: true };
    kept.delete(g.id);
    const c = host.chatOf(rv.mid); if (c) host.save(c.s);
  } else {
    rv.plies[d.i] = d.ply;
    kept.set(g.id, { plies: rv.plies, e0: rv.e0, done: false });
  }
  paintReview(false);
}
const posAt = (i) => (i >= rv.steps.length ? rv.last : rv.steps[i].pos);
function evalOf(i) { return i === 0 ? rv.e0 : rv.plies[i - 1]?.e || null; }
function evalBar(e, flipped) {
  let pct = 50; let label = '';
  if (e?.mate === 0) { pct = e.won === 'w' ? 100 : 0; label = e.won === 'w' ? '1-0' : '0-1'; } else if (e?.mate) { pct = e.mate > 0 ? 100 : 0; label = `M${Math.abs(e.mate)}`; } else if (e?.draw) { label = '½-½'; } else if (e) { pct = winChance(e.cp); label = `${e.cp < 0 ? '−' : '+'}${dec(Math.abs(e.cp) / 100)}`; }
  return `<div class="crv-eval${flipped ? ' flipped' : ''}" title="${esc(T('Evaluation'))}"><i style="height:${pct.toFixed(1)}%"></i><span class="${pct >= 50 ? 'for-w' : 'for-b'}">${esc(label)}</span></div>`;
}
const sideOf = (i) => (rv.steps[i]?.pos.turn || '');
// How the game went, as White's winning chance after every move: a click goes to that move, a dot is a move to look at.
const DOTS = ['brilliant', 'great', 'tricky', 'mistake', 'miss', 'blunder'];
const chance = (e) => (!e ? null : e.mate === 0 ? (e.won === 'w' ? 100 : 0) : e.mate ? (e.mate > 0 ? 100 : 0) : e.draw ? 50 : winChance(e.cp));
function graphHtml() {
  const n = rv.steps.length; if (!n) return ''; const at = (i) => ((i / n) * 100).toFixed(2);
  const pts = [[0, chance(rv.e0) ?? 50]]; for (let i = 1; i <= n && rv.plies[i - 1]; i++) pts.push([i, chance(rv.plies[i - 1].e)]);
  const line = pts.map(([i, v]) => `${at(i)} ${(100 - v).toFixed(1)}`).join('L');
  const dots = pts.slice(1).filter(([i]) => DOTS.includes(rv.plies[i - 1].c)).map(([i, v]) => `<i class="crv-dot cr-${rv.plies[i - 1].c}" style="left:${at(i)}%;top:${Math.max(12, Math.min(88, 100 - v)).toFixed(1)}%"></i>`).join('');
  return `<div class="crv-graph" data-crv="graph" title="${esc(T('Evaluation'))}" aria-hidden="true"><svg viewBox="0 0 100 100" preserveAspectRatio="none"><path class="crv-area" d="M0 100L${line}L${at(pts.length - 1)} 100Z"/><path class="crv-mid" d="M0 50H100"/></svg><b style="left:${at(rv.at)}%"></b>${dots}</div>`;
}
// Why a move was not the best: the mate it missed or allows, else what the other side answers best.
function reasonFor(p) {
  const move = (san) => withPawn(figures(san)); const out = [];
  if (p.b) out.push(T('The best move was {0}.', move(p.b)));
  if (p.mm) out.push(T('It missed mate in {0}.', p.mm));
  if (p.ml) out.push(T('It allows mate in {0}.', p.ml)); else if (p.r && !p.mm) out.push(T('The strongest answer was {0}.', move(p.r)));
  return out.join(' ');
}
function commentFor(i) {
  if (i === 0) return `<span class="crv-c-text">${esc(T('The starting position. Step through the game with the arrows or press Play.'))}</span>`;
  const p = rv.plies[i - 1]; const san = rv.steps[i - 1].san;
  if (!p) return `<span class="crv-c-text muted">${esc(T('Reviewing this move…'))}</span>`;
  const say = { brilliant: '{0} is brilliant: it gives up material, and it works.', great: '{0} is a great move: nothing else came close.', tricky: '{0} is tricky: not the best move, but hard to answer.', miss: '{0} misses a better chance.', book: '{0} is a book move.', forced: '{0} was the only legal move.', best: '{0} is the best move.', excellent: '{0} is excellent.', good: '{0} is good.', inaccuracy: '{0} is an inaccuracy.', mistake: '{0} is a mistake.', blunder: '{0} is a blunder.' }[p.c];
  const who = sideOf(i - 1) === rv.g.user ? T('You') : rv.name;
  const named = p.c === 'book' ? G.openingName(rv.g.sans.slice(0, i), rv.g.fen0) : ''; // the opening as far as this move
  return `${classMark(p.c)}<span class="crv-c-text"><span class="crv-c-who${sideOf(i - 1) === rv.g.user ? '' : ' notranslate'}">${esc(who)}</span> ${esc(T(say, withPawn(figures(san))))}${p.b ? ` ${esc(reasonFor(p))}` : ''}${named ? ` <span class="crv-c-open notranslate">${esc(named)}</span>` : ''}</span>`;
}
function reviewBoard() {
  const i = rv.at; const pos = posAt(i); const flipped = rv.flipped;
  const order = orderOf(flipped);
  const step = i > 0 ? rv.steps[i - 1] : null; const p = i > 0 ? rv.plies[i - 1] : null;
  const squares = squaresHtml(pos, order, { last: step?.move, checkSq: inCheck(pos) ? kingSquare(pos.board, pos.turn) : -1, mark: step && p ? { sq: step.move.to, c: p.c } : null });
  let arrow = '';
  if (p?.b && step) { const bm = parseMove(step.pos, p.b); if (bm) arrow = arrowSvg(bm.from, bm.to, flipped, 'best'); }
  const g = rv.g; const top = flipped ? 'w' : 'b';
  const moves = rv.steps.slice(0, i).map((s) => s.move);
  const bar = (side) => playerBar({ ...g, phase: 'over' }, side, side === g.user ? T('You') : rv.name, side !== g.user, moves, false);
  return `${bar(top)}<div class="crv-boardrow">${evalBar(evalOf(i), flipped)}<div class="cb-frame">${frameHtml(order)}<div class="cb-board" style="grid-area:2/2">${squares}${arrow}</div></div></div>${bar(other(top))}${graphHtml()}`;
}
function statsHtml() {
  const g = rv.g; const first = rv.steps[0]?.pos.turn || 'w';
  const acc = accuracy(rv.plies, first);
  const n = rv.steps.length; const done = rv.plies.filter(Boolean).length;
  const you = g.user; const bot = other(you);
  const head = (side, label, isBot) => `<div class="crv-player"><span class="cb-av">${pieceSvg(isBot ? (side === 'w' ? 'N' : 'n') : (side === 'w' ? 'P' : 'p'))}</span><span class="crv-pname${isBot ? ' notranslate' : ''}">${esc(label)}</span><b class="crv-acc">${acc[side] == null ? '–' : dec(acc[side])}</b></div>`;
  const yc = classCounts(rv.plies, you, first); const bc = classCounts(rv.plies, bot, first);
  const rows = CLASSES.map((c) => `<div class="crv-row"><span class="crv-rname">${esc(T(CLASS_NAMES[c]))}</span><b class="crv-n cr-t-${c}">${yc[c]}</b>${classMark(c)}<b class="crv-n cr-t-${c}">${bc[c]}</b></div>`).join('');
  const prog = rv.done || !n ? '' : `<div class="crv-prog"><span>${esc(T('Reviewing the moves… {0} of {1}', done, n))}</span><i style="width:${((done / n) * 100).toFixed(1)}%"></i></div>`;
  return `<div class="crv-players">${head(you, T('You'), false)}<span class="crv-acc-label">${esc(T('Accuracy'))}</span>${head(bot, rv.name, true)}</div>${prog}<div class="crv-rows">${rows}</div>`;
}
function movesHtml() {
  const rows = [];
  for (let k = 0; k < rv.steps.length; k += 2) { // a row holds two moves: white's and black's
    const cell = (j) => (rv.steps[j] ? `<button class="crv-mv${rv.at === j + 1 ? ' now' : ''}" data-crv-at="${j + 1}">${rv.plies[j] ? classMark(rv.plies[j].c, 'sm') : '<span class="cr-ic sm cr-wait"></span>'}<span>${esc(rv.steps[j].shown || rv.steps[j].san)}</span></button>` : '<span></span>');
    rows.push(`<div class="crv-moverow"><span class="cs-no">${Math.floor(k / 2) + 1}.</span>${cell(k)}${cell(k + 1)}</div>`);
  }
  return rows.join('') || `<div class="cs-empty">${esc(T('No moves yet'))}</div>`;
}
// Draws the review. whole: everything (opening, a jump); else what the analysis changed (marks, numbers, the bar).
function paintReview(whole) {
  const box = document.querySelector('.crv-back .crv');
  if (!box || !rv) return;
  const g = rv.g; const n = rv.steps.length;
  const opening = G.openingName(g.sans);
  if (whole || !box.firstElementChild) {
    box.innerHTML = `<div class="crv-head">${REVIEW}<span class="crv-title">${esc(T('Game Review'))}</span><span class="crv-result">${esc(resultText(g, rv.name))}</span><button class="crv-x" data-crv="close" title="${esc(T('Close'))}">${ic('x')}</button></div>
      <div class="crv-body"><div class="crv-left">${reviewBoard()}</div>
      <div class="crv-side">${opening ? `<div class="crv-opening notranslate">${esc(opening)}</div>` : ''}<div class="crv-stats">${statsHtml()}</div>
        <div class="crv-comment">${commentFor(rv.at)}</div>
        <div class="crv-moves">${movesHtml()}</div>
        <div class="crv-nav"><button data-crv="first" title="${esc(T('First Move'))}"${rv.at ? '' : ' disabled'}>${FIRST}</button><button data-crv="prev" title="${esc(T('Previous Move'))}"${rv.at ? '' : ' disabled'}>${PREV}</button><button class="crv-playbtn" data-crv="play" title="${esc(T(rv.timer ? 'Pause' : 'Play'))}"${n ? '' : ' disabled'}>${ic(rv.timer ? 'pause' : 'play')}</button><button data-crv="next" title="${esc(T('Next Move'))}"${rv.at < n ? '' : ' disabled'}>${NEXT}</button><button data-crv="last" title="${esc(T('Last Move'))}"${rv.at < n ? '' : ' disabled'}>${LAST}</button><button data-crv="flip" title="${esc(T('Flip the Board'))}">${FLIP}</button></div>
        <div class="crv-note">${esc(T('Graded by Comedy Harness’s small built-in engine, which looks a few moves ahead.'))}</div>
      </div>
      <div class="crv-acts"><button class="cs-act wide" data-crv="rematch">${esc(T('Rematch'))}</button><button class="cs-act wide" data-crv="new">${esc(T('New Game'))}</button></div></div>`;
    // The move shown, in view in the list (the list alone scrolls: scrollIntoView would move the whole pop-up too).
    const list = box.querySelector('.crv-moves'); const now = list.querySelector('.now');
    if (now) { const top = now.offsetTop - list.offsetTop; if (top < list.scrollTop || top + now.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = top - list.clientHeight / 2; }
    return;
  }
  box.querySelector('.crv-stats').innerHTML = statsHtml();
  box.querySelector('.crv-comment').innerHTML = commentFor(rv.at);
  const list = box.querySelector('.crv-moves'); const top = list.scrollTop; list.innerHTML = movesHtml(); list.scrollTop = top;
  // The mark on the board and the bar, without drawing the board again (a slide may be running).
  const ev = box.querySelector('.crv-eval'); if (ev) ev.outerHTML = evalBar(evalOf(rv.at), rv.flipped);
  const graph = box.querySelector('.crv-graph'); if (graph) graph.outerHTML = graphHtml();
  const p = rv.at > 0 ? rv.plies[rv.at - 1] : null; const step = rv.at > 0 ? rv.steps[rv.at - 1] : null;
  const sq = step && box.querySelector(`.cb-sq[data-sq="${step.move.to}"]`);
  if (sq && p && !sq.querySelector('.cb-mark')) sq.insertAdjacentHTML('beforeend', classMark(p.c, 'cb-mark'));
  if (p?.b && !box.querySelector('.cb-arrow.best')) { const bm = parseMove(step.pos, p.b); if (bm) box.querySelector('.crv .cb-board')?.insertAdjacentHTML('beforeend', arrowSvg(bm.from, bm.to, rv.flipped, 'best')); }
}
function reviewGo(i, { sound = true } = {}) {
  if (!rv || !Number.isFinite(i)) return;
  const n = rv.steps.length;
  const to = Math.max(0, Math.min(n, i));
  const from = rv.at;
  if (to === from) return;
  rv.at = to;
  paintReview(true);
  const step = rv.steps[to - 1];
  if (to === from + 1) {
    const left = slideMove(document.querySelector('.crv .cb-board'), step.move);
    if (sound) moveSoundOf(rv.g, step.move, step.san, sideOf(to - 1) === rv.g.user, left ? left - 30 : 0);
  } else if (sound) playSound('move');
  if (to === n && from === n - 1 && rv.g.result) setTimeout(() => rv && endSound(rv.g), 450);
}
function reviewPlay() {
  if (!rv) return;
  if (rv.timer) { clearInterval(rv.timer); rv.timer = 0; paintReview(true); return; }
  if (rv.at >= rv.steps.length) rv.at = 0;
  rv.timer = setInterval(() => {
    if (!rv) return;
    if (rv.at >= rv.steps.length) { clearInterval(rv.timer); rv.timer = 0; paintReview(true); return; }
    reviewGo(rv.at + 1);
  }, 1100);
  paintReview(true);
  reviewGo(rv.at + 1);
}
function stopPlay() { if (rv?.timer) { clearInterval(rv.timer); rv.timer = 0; } }
function onReviewClick(e) {
  if (!rv) return;
  const at = e.target.closest('[data-crv-at]');
  if (at) { stopPlay(); reviewGo(Number(at.dataset.crvAt)); return; }
  const b = e.target.closest('[data-crv]');
  if (!b || b.disabled) return;
  const what = b.dataset.crv;
  if (what === 'close') { closeReview(); return; }
  if (what === 'graph') { const r = b.getBoundingClientRect(); if (!r.width) return; stopPlay(); reviewGo(Math.round(((e.clientX - r.left) / r.width) * rv.steps.length)); return; }
  if (what === 'play') { reviewPlay(); return; }
  stopPlay();
  if (what === 'first') reviewGo(0);
  else if (what === 'prev') reviewGo(rv.at - 1);
  else if (what === 'next') reviewGo(rv.at + 1);
  else if (what === 'last') reviewGo(rv.steps.length);
  else if (what === 'flip') { rv.flipped = !rv.flipped; paintReview(true); }
  else if (what === 'rematch' || what === 'new') { const mid = rv.mid; closeReview(); act(mid, what); }
}
function onReviewKey(e) {
  if (!rv) return;
  const keys = { ArrowLeft: () => reviewGo(rv.at - 1), ArrowRight: () => reviewGo(rv.at + 1), Home: () => reviewGo(0), End: () => reviewGo(rv.steps.length), ArrowUp: () => reviewGo(0), ArrowDown: () => reviewGo(rv.steps.length) };
  if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeReview(); return; }
  if (e.key === ' ' && !e.target.closest?.('button')) { e.preventDefault(); e.stopPropagation(); reviewPlay(); return; }
  if (keys[e.key]) { e.preventDefault(); e.stopPropagation(); stopPlay(); keys[e.key](); }
}

// ---------------------------------------------------------------- set up (app.js calls this once)
export function setupChess(h) {
  host = h;
  document.addEventListener('keydown', onBoardKey, true);
  document.addEventListener('focusin', (e) => { keyBoard = e.target.closest?.('.chess-card .cb-sq, .chess-card .cb-promo')?.closest('.chess-card').dataset.chessMsg || ''; });
  document.addEventListener('pointerdown', (e) => { if (!e.target.closest?.('.chess-card')) keyBoard = ''; });
  document.addEventListener('pointerdown', onDown);
  document.addEventListener('pointermove', onMove);
  document.addEventListener('pointerup', onUp);
  document.addEventListener('pointercancel', onCancel);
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
    if (a && !a.disabled) { act(mid, a.dataset.chess); return; }
    // A move in the list of a finished game: the review, at that move.
    const ply = e.target.closest('.cs-moves.over [data-ply]');
    if (ply) { openReview(mid, Number(ply.dataset.ply)); return; }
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
