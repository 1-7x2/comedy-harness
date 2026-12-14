// The game review after a game (public/chessview.js shows it, public/chess/review-worker.js runs it off the page):
// every move is searched by the small engine (engine.js) and compared with the best move it finds in that position.
// The difference, turned into a winning chance, gives each move its class (Best, Excellent, Good, Inaccuracy, Mistake,
// Blunder, plus Book for known opening moves and Forced when there was only one legal move), each side an accuracy
// in %, and the bar beside the board its evaluation. The engine is small (a few moves deep): the review says what it
// can see, not what a full engine would. Pure functions, no DOM.
import { parseFen, START_FEN, legalMoves, parseMove, toSan, makeMove, status } from './rules.js';
import { bestMove, moveScore, MATE_SCORE } from './engine.js';

export const CLASSES = ['book', 'forced', 'best', 'excellent', 'good', 'inaccuracy', 'mistake', 'blunder'];
// The English names the page translates.
export const CLASS_NAMES = { book: 'Book', forced: 'Forced', best: 'Best', excellent: 'Excellent', good: 'Good', inaccuracy: 'Inaccuracy', mistake: 'Mistake', blunder: 'Blunder' };
export const REVIEW_DEPTH = 3;

// A score (centipawns for the side to move; mates are near MATE_SCORE) as the side's winning chance, 0..100 (the
// curve lichess uses for its accuracy).
export function winChance(cp) {
  const c = Math.abs(cp) > MATE_SCORE - 1000 ? Math.sign(cp) * 1000 : Math.max(-1000, Math.min(1000, cp));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * c)) - 1);
}
// A move's accuracy from how much winning chance it gave away (lichess's formula), 0..100.
export const moveAccuracy = (drop) => Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * Math.max(0, drop)) - 3.1669));
export function classify({ drop, best, forced, book }) {
  if (book) return 'book';
  if (forced) return 'forced';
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
// Returns { c: class, a: accuracy, b: the best move's SAN when another move was better, e: the evaluation after the
// move from White's side ({ cp }, { mate } with + for White, or { mate: 0, won: 'w'|'b' } for a mate on the board) }.
export function reviewMove(pos, move, { legal = legalMoves(pos), book = false, depth = REVIEW_DEPTH, nodes = 150000, ms = 900 } = {}) {
  const forced = legal.length === 1;
  const after = makeMove(pos, move);
  // The position after the move: a mate or a draw by the rules is its own score. A forced move is still searched,
  // for the bar.
  let played;
  const st = status(after, []);
  if (st.over) played = st.reason === 'checkmate' ? MATE_SCORE - 1 : 0;
  else if (forced) played = moveScore(pos, move, { depth, nodes });
  const best = forced ? { move, score: played } : bestMove(pos, { depth, nodes, ms });
  const same = best && best.move.from === move.from && best.move.to === move.to && (best.move.promo || '') === (move.promo || '');
  if (played === undefined) played = same ? best.score : moveScore(pos, move, { depth, nodes });
  const bestScore = forced ? played : Math.max(best.score, played); // (a deeper look at the played move can find more)
  const drop = winChance(bestScore) - winChance(played);
  const c = classify({ drop, best: same, forced, book });
  const e = st.over ? (st.reason === 'checkmate' ? { mate: 0, won: pos.turn } : { cp: 0, draw: true }) : whiteEval(played, pos.turn);
  return { c, a: book || forced ? 100 : Math.round(moveAccuracy(drop) * 10) / 10, b: !same && !forced && !book && ['inaccuracy', 'mistake', 'blunder'].includes(c) ? toSan(pos, best.move, legal) : '', e };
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
  if (!legalMoves(pos).length) return { cp: 0 };
  const b = bestMove(pos, { depth, nodes: 150000, ms: 900 });
  return b ? whiteEval(b.score, pos.turn) : { cp: 0 };
}
