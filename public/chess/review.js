// The game review after a game (public/chessview.js shows it, public/chess/review-worker.js runs it off the page):
// every move is searched by the built-in engine (search.js) and compared with the best move it finds in that position.
// The difference, turned into a winning chance, gives each move its class (Best, Excellent, Good, Inaccuracy, Mistake,
// Blunder, plus Book for known opening moves and Forced when there was only one legal move), each side an accuracy
// in %, and the bar beside the board its evaluation. Three classes say more than the difference (since 2026-12-22):
// Brilliant, a sacrifice that works; Great, the one move that holds or wins the game; Miss, a chance the other side
// gave that was not taken. The engine is small (some moves deep): the review says what it can see, not what a full
// engine would. Pure functions, no DOM.
import { parseFen, START_FEN, legalMoves, parseMove, toSan, makeMove, status } from './rules.js';
import { MATE_SCORE } from './engine.js';
import { analyse } from './search.js';

export const CLASSES = ['brilliant', 'great', 'best', 'excellent', 'good', 'book', 'forced', 'inaccuracy', 'mistake', 'miss', 'blunder']; // as the review lists them
// The English names the page translates.
export const CLASS_NAMES = { brilliant: 'Brilliant', great: 'Great', miss: 'Miss', book: 'Book', forced: 'Forced', best: 'Best', excellent: 'Excellent', good: 'Good', inaccuracy: 'Inaccuracy', mistake: 'Mistake', blunder: 'Blunder' };
export const REVIEW_DEPTH = 12; // at most: the count of positions looked at ends it before (about 8 in a middle game)

// A score (centipawns for the side to move; mates are near MATE_SCORE) as the side's winning chance, 0..100 (the
// curve lichess uses for its accuracy).
export function winChance(cp) {
  const c = Math.abs(cp) > MATE_SCORE - 1000 ? Math.sign(cp) * 1000 : Math.max(-1000, Math.min(1000, cp));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * c)) - 1);
}
// A move's accuracy from how much winning chance it gave away (lichess's formula), 0..100.
export const moveAccuracy = (drop) => Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * Math.max(0, drop)) - 3.1669));
export function classify({ drop, best, forced, book, brilliant, great, miss }) {
  if (book) return 'book';
  if (forced) return 'forced';
  if (brilliant) return 'brilliant';
  if (great) return 'great';
  if (miss) return 'miss';
  if (best || drop <= 0.5) return 'best';
  if (drop < 2) return 'excellent';
  if (drop < 5) return 'good';
  if (drop < 10) return 'inaccuracy';
  if (drop < 20) return 'mistake';
  return 'blunder';
}
// A score from White's side, for the bar: { cp } or { mate: moves to mate, + for White }.
export function whiteEval(score, turn) {
  const s = turn === 'w' ? score : -score;
  if (Math.abs(s) > MATE_SCORE - 1000) { const plies = MATE_SCORE - Math.abs(s); return { mate: Math.sign(s) * Math.max(1, Math.ceil(plies / 2)) }; }
  return { cp: Math.round(s) };
}

// The positions of a game: [{ pos (before the move), move, san, legal }...] and the last position.
export function gamePositions(fen0, sans) {
  let pos = parseFen(fen0 || START_FEN);
  const out = [];
  for (const san of sans) {
    const legal = legalMoves(pos);
    const mv = parseMove(pos, san, legal);
    if (!mv) break;
    out.push({ pos, move: mv, san: toSan(pos, mv, legal), legal });
    pos = makeMove(pos, mv);
  }
  return { steps: out, last: pos };
}

// Reviews one move: the position before it and the move played. book: the move is still in a known opening line.
// prev: { ply: what this gave for the move before, move: that move }, seen: the positions before this one (a draw by
// repetition). Returns { c: class, a: accuracy, d: the winning chance given away, b: the best move's SAN when another
// move was better, r: the strongest answer to a bad move, mm / ml: the mate in so many moves it missed / allows, e: the
// evaluation after the move from White's side ({ cp }, { mate } with + for White, or { mate: 0, won: 'w'|'b' } for a
// mate on the board) }.
export function reviewMove(pos, move, { legal = legalMoves(pos), book = false, prev = null, seen = [], depth = REVIEW_DEPTH, nodes = 60000, ms = 2500 } = {}) {
  const forced = legal.length === 1;
  const after = makeMove(pos, move);
  // The position after the move: a mate or a draw by the rules is its own score. A forced move and a book move are
  // still searched, for the bar.
  const st = status(after, []); const quick = forced || book;
  const r = analyse(pos, { played: move, second: !quick, depth, count: quick ? nodes / 3 : nodes, ms, seen });
  const mate = st.over && st.reason === 'checkmate';
  const played = st.over ? (mate ? MATE_SCORE - 1 : 0) : r.played.score;
  const same = sameMove(r.best.move, move) || mate;
  const top = forced ? played : Math.max(r.best.score, played); // (a deeper look at the played move can find more)
  const drop = winChance(top) - winChance(played);
  const now = winChance(played); const isMate = (s) => s > MATE_SCORE - 1000; const inMoves = (s) => Math.max(1, Math.ceil((MATE_SCORE - Math.abs(s)) / 2));
  // What it would have been without this move: the next best one, or the best when this one only came close.
  const without = same ? (r.second ? winChance(r.second.score) : now) : winChance(r.best.score);
  const brilliant = !quick && !st.over && (same || drop <= 2) && r.offer >= 150 && now >= 45 && without < 88;
  const takesBack = !!move.captured && !!prev?.move?.captured && prev.move.to === move.to;
  const great = !quick && !st.over && same && now >= 40 && now - without >= 15 && legal.length > 3 && !takesBack && r.won < 100;
  const miss = !quick && !same && drop >= 10 && now >= 40 && winChance(top) >= 65 && (isMate(top) || (prev?.ply?.d || 0) >= 10);
  const c = classify({ drop, best: same, forced, book, brilliant, great, miss });
  const e = st.over ? (mate ? { mate: 0, won: pos.turn } : { cp: 0, draw: true }) : whiteEval(played, pos.turn);
  const out = { c, a: quick ? 100 : Math.round(moveAccuracy(drop) * 10) / 10, d: quick ? 0 : Math.round(drop * 10) / 10, b: '', e };
  if (!same && !quick && ['inaccuracy', 'mistake', 'miss', 'blunder'].includes(c)) {
    out.b = toSan(pos, full(legal, r.best.move), legal);
    if (isMate(r.best.score) && !isMate(played)) out.mm = inMoves(r.best.score);
    if (isMate(-played) && !isMate(-r.best.score)) out.ml = inMoves(played);
    const next = legalMoves(after); const answer = !st.over && r.played.line[0] && full(next, r.played.line[0]);
    if (answer) out.r = toSan(after, answer, next);
  }
  return out;
}
const sameMove = (a, b) => a.from === b.from && a.to === b.to && (a.promo || '').toLowerCase() === (b.promo || '').toLowerCase();
const full = (legal, m) => legal.find((x) => sameMove(x, m));
// Move i of a game's steps (gamePositions), with what the moves before it say. plies: the reviews so far.
export function reviewStep(steps, i, plies, { book = 0 } = {}) {
  const s = steps[i]; const back = Math.max(0, i - (s.pos.half || 0));
  return reviewMove(s.pos, s.move, { legal: s.legal, book: i < book, prev: i ? { ply: plies[i - 1], move: steps[i - 1].move } : null, seen: steps.slice(back, i).map((x) => x.pos) });
}

// Each side's accuracy (the mean of its moves'), 0..100 with one decimal; null for a side with no moves.
export function accuracy(plies, firstTurn = 'w') {
  const sum = { w: 0, b: 0 }; const n = { w: 0, b: 0 };
  plies.forEach((p, i) => { if (!p) return; const side = (i % 2 === 0) === (firstTurn === 'w') ? 'w' : 'b'; sum[side] += p.a; n[side]++; });
  return { w: n.w ? Math.round((sum.w / n.w) * 10) / 10 : null, b: n.b ? Math.round((sum.b / n.b) * 10) / 10 : null };
}
// How many moves of each class a side made.
export function classCounts(plies, side, firstTurn = 'w') {
  const out = Object.fromEntries(CLASSES.map((c) => [c, 0]));
  plies.forEach((p, i) => { if (p && ((i % 2 === 0) === (firstTurn === 'w') ? 'w' : 'b') === side) out[p.c]++; });
  return out;
}
// The evaluation of the start position (White's side), for the bar before the first move.
export function startEval(fen0, { depth = REVIEW_DEPTH } = {}) {
  const pos = parseFen(fen0 || START_FEN);
  const { best } = analyse(pos, { depth });
  return best ? whiteEval(best.score, pos.turn) : { cp: 0 };
}
