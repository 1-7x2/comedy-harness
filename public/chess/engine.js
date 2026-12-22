// A small chess engine for Comedy Harness's board: the Hint button (a move for the user), and the move the harness
// plays only when the model could not give a legal one three times in a row (so a game never stalls). It never plays
// for a model that answers. Also the plain facts the model gets with each position (what is attacked, what hangs,
// which moves give check or mate), so it plays its best instead of blundering what is in plain sight.
// Alpha-beta search with quiescence on captures, material and piece-square tables. Pure functions (rules.js).
import { legalMoves, makeMove, inCheck, attacked, colorOf, other, sqName, toSan, PIECE_VALUES, PIECE_NAMES } from './rules.js';

const VAL = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };
// Piece-square tables from White's side, a8..h8 first (the common "simplified evaluation" values).
export const PST = {
  p: [0, 0, 0, 0, 0, 0, 0, 0, 50, 50, 50, 50, 50, 50, 50, 50, 10, 10, 20, 30, 30, 20, 10, 10, 5, 5, 10, 25, 25, 10, 5, 5, 0, 0, 0, 20, 20, 0, 0, 0, 5, -5, -10, 0, 0, -10, -5, 5, 5, 10, 10, -20, -20, 10, 10, 5, 0, 0, 0, 0, 0, 0, 0, 0],
  n: [-50, -40, -30, -30, -30, -30, -40, -50, -40, -20, 0, 0, 0, 0, -20, -40, -30, 0, 10, 15, 15, 10, 0, -30, -30, 5, 15, 20, 20, 15, 5, -30, -30, 0, 15, 20, 20, 15, 0, -30, -30, 5, 10, 15, 15, 10, 5, -30, -40, -20, 0, 5, 5, 0, -20, -40, -50, -40, -30, -30, -30, -30, -40, -50],
  b: [-20, -10, -10, -10, -10, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 10, 10, 5, 0, -10, -10, 5, 5, 10, 10, 5, 5, -10, -10, 0, 10, 10, 10, 10, 0, -10, -10, 10, 10, 10, 10, 10, 10, -10, -10, 5, 0, 0, 0, 0, 5, -10, -20, -10, -10, -10, -10, -10, -10, -20],
  r: [0, 0, 0, 0, 0, 0, 0, 0, 5, 10, 10, 10, 10, 10, 10, 5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, 0, 0, 0, 5, 5, 0, 0, 0],
  q: [-20, -10, -10, -5, -5, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 5, 5, 5, 0, -10, -5, 0, 5, 5, 5, 5, 0, -5, 0, 0, 5, 5, 5, 5, 0, -5, -10, 5, 5, 5, 5, 5, 0, -10, -10, 0, 5, 0, 0, 0, 0, -10, -20, -10, -10, -5, -5, -10, -10, -20],
  k: [-30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -20, -30, -30, -40, -40, -30, -30, -20, -10, -20, -20, -20, -20, -20, -20, -10, 20, 20, 0, 0, 0, 0, 20, 20, 20, 30, 10, 0, 0, 10, 30, 20],
  ke: [-50, -40, -30, -20, -20, -30, -40, -50, -30, -20, -10, 0, 0, -10, -20, -30, -30, -10, 20, 30, 30, 20, -10, -30, -30, -10, 30, 40, 40, 30, -10, -30, -30, -10, 30, 40, 40, 30, -10, -30, -30, -10, 20, 30, 30, 20, -10, -30, -30, -30, 0, 0, 0, 0, -30, -30, -50, -30, -30, -30, -30, -30, -30, -50],
};
// The table index of square sq for a piece of colour c (tables are written from White's side, rank 8 first).
const pstAt = (sq, c) => (c === 'w' ? (7 - (sq >> 3)) * 8 + (sq & 7) : (sq >> 3) * 8 + (sq & 7));

// The score from the side to move's view, in centipawns.
export function evaluate(pos) {
  let score = 0; let heavy = 0;
  for (const p of pos.board) if (p && 'qQ'.includes(p)) heavy += 2; else if (p && 'rRbBnN'.includes(p)) heavy += 1;
  const endgame = heavy <= 6;
  for (let sq = 0; sq < 64; sq++) {
    const p = pos.board[sq];
    if (!p) continue;
    const t = p.toLowerCase(); const c = colorOf(p);
    const v = VAL[t] + (t === 'k' ? PST[endgame ? 'ke' : 'k'][pstAt(sq, c)] : PST[t][pstAt(sq, c)]);
    score += c === 'w' ? v : -v;
  }
  return pos.turn === 'w' ? score : -score;
}

const MATE = 100000;
const order = (moves) => moves.map((m) => ({ m, k: (m.captured ? 10 * VAL[m.captured.toLowerCase()] - VAL[m.piece.toLowerCase()] / 10 : 0) + (m.promo ? 800 : 0) })).sort((a, b) => b.k - a.k).map((x) => x.m);

function quiesce(pos, alpha, beta, ctx, depth = 0) {
  ctx.nodes++;
  const stand = evaluate(pos);
  if (stand >= beta) return beta;
  if (alpha < stand) alpha = stand;
  if (depth > 6 || ctx.nodes > ctx.limit) return alpha;
  for (const m of order(legalMoves(pos).filter((x) => x.captured || x.promo))) {
    const s = -quiesce(makeMove(pos, m), -beta, -alpha, ctx, depth + 1);
    if (s >= beta) return beta;
    if (s > alpha) alpha = s;
  }
  return alpha;
}
function negamax(pos, depth, alpha, beta, ctx, ply) {
  ctx.nodes++;
  const moves = legalMoves(pos);
  if (!moves.length) return inCheck(pos) ? -MATE + ply : 0;
  if (pos.half >= 100) return 0;
  if (depth <= 0) return quiesce(pos, alpha, beta, ctx);
  let best = -Infinity;
  for (const m of order(moves)) {
    const s = -negamax(makeMove(pos, m), depth - 1, -beta, -alpha, ctx, ply + 1);
    if (s > best) best = s;
    if (s > alpha) alpha = s;
    if (alpha >= beta || ctx.nodes > ctx.limit) break;
  }
  return best;
}
// The best move found: { move, score } (score in centipawns for the side to move). Deeper while it has the time.
export function bestMove(pos, { depth = 3, nodes = 60000, ms = 1500, now = () => Date.now() } = {}) {
  const moves = order(legalMoves(pos));
  if (!moves.length) return null;
  const until = now() + ms;
  let best = { move: moves[0], score: -Infinity };
  for (let d = 1; d <= depth; d++) {
    const ctx = { nodes: 0, limit: nodes };
    let alpha = -Infinity; let pick = null;
    // The best move of the last depth first, so a search cut short still has it.
    const list = [best.move, ...moves.filter((m) => m !== best.move)];
    for (const m of list) {
      const s = -negamax(makeMove(pos, m), d - 1, -Infinity, -alpha, ctx, 1);
      if (!pick || s > alpha) { alpha = s; pick = { move: m, score: s }; }
      if (now() > until) break;
    }
    if (pick) best = pick;
    if (now() > until || Math.abs(best.score) > MATE - 100) break;
  }
  return best;
}

// The score of one given move for the side to move (centipawns), searched to the same depth as bestMove: the game
// review compares the move that was played with the best one (public/chess/review.js).
export function moveScore(pos, mv, { depth = 3, nodes = 60000 } = {}) {
  const ctx = { nodes: 0, limit: nodes };
  return -negamax(makeMove(pos, mv), depth - 1, -Infinity, Infinity, ctx, 1);
}
export const MATE_SCORE = MATE;

// Which pieces of colour by attack square sq (their squares).
export function attackersOf(board, sq, by) {
  const out = [];
  for (let i = 0; i < 64; i++) {
    const p = board[i];
    if (!p || colorOf(p) !== by) continue;
    // Is sq attacked by this one piece? Put it alone on an otherwise identical board's view: try the pseudo-attack.
    if (attacksFrom(board, i, sq)) out.push(i);
  }
  return out;
}
function attacksFrom(board, from, to) {
  const p = board[from]; const t = p.toLowerCase(); const c = colorOf(p);
  const df = (to & 7) - (from & 7); const dr = (to >> 3) - (from >> 3);
  if (t === 'p') return Math.abs(df) === 1 && dr === (c === 'w' ? 1 : -1);
  if (t === 'n') return (Math.abs(df) === 1 && Math.abs(dr) === 2) || (Math.abs(df) === 2 && Math.abs(dr) === 1);
  if (t === 'k') return Math.max(Math.abs(df), Math.abs(dr)) === 1;
  const straight = df === 0 || dr === 0; const diag = Math.abs(df) === Math.abs(dr);
  if ((t === 'r' && !straight) || (t === 'b' && !diag) || (t === 'q' && !straight && !diag) || (!df && !dr)) return false;
  const sf = Math.sign(df); const sr = Math.sign(dr);
  for (let f = (from & 7) + sf, r = (from >> 3) + sr; f !== (to & 7) || r !== (to >> 3); f += sf, r += sr) if (board[r * 8 + f]) return false;
  return true;
}

const name = (p, sq) => `${PIECE_NAMES[p.toLowerCase()]} on ${sqName(sq)}`;
// Plain facts about the position for the side to move (the model): what of theirs is under attack, what of the
// opponent's can be taken for free, and which moves give check or checkmate. No advice on what to play.
export function positionFacts(pos, legal = legalMoves(pos)) {
  const me = pos.turn;
  const lines = [];
  if (inCheck(pos)) lines.push('You are in check: only moves that get out of check are legal (they are the only ones listed).');
  const mates = legal.filter((m) => toSan(pos, m, legal).endsWith('#'));
  if (mates.length) lines.push(`Checkmate in one is available: ${mates.map((m) => toSan(pos, m, legal)).join(', ')}.`);
  const danger = []; const chances = [];
  for (let sq = 0; sq < 64; sq++) {
    const p = pos.board[sq];
    if (!p || p.toLowerCase() === 'k') continue;
    const c = colorOf(p);
    const enemy = other(c);
    const hitters = attackersOf(pos.board, sq, enemy);
    if (!hitters.length) continue;
    const defended = attacked(pos.board, sq, c); // another piece of its own side covers the square
    const cheapest = Math.min(...hitters.map((i) => PIECE_VALUES[pos.board[i].toLowerCase()] || 0));
    const worth = PIECE_VALUES[p.toLowerCase()];
    if (!defended || cheapest < worth) {
      const by = hitters.map((i) => name(pos.board[i], i)).slice(0, 3).join(', ');
      (c === me ? danger : chances).push(`${c === me ? 'your' : 'their'} ${name(p, sq)} (${defended ? 'defended, but attacked by a cheaper piece' : 'undefended'}; attacked by ${c === me ? 'their' : 'your'} ${by})`);
    }
  }
  if (danger.length) lines.push(`Under threat: ${danger.slice(0, 6).join('; ')}.`);
  if (chances.length) lines.push(`You can attack material: ${chances.slice(0, 6).join('; ')}.`);
  const checks = legal.filter((m) => /\+$/.test(toSan(pos, m, legal)));
  if (checks.length && !mates.length) lines.push(`Moves that give check: ${checks.map((m) => toSan(pos, m, legal)).slice(0, 12).join(', ')}.`);
  return lines;
}

// Material count, for the board's "+3" and the model's notes.
export function material(board) {
  const m = { w: 0, b: 0 };
  for (const p of board) if (p) m[colorOf(p)] += PIECE_VALUES[p.toLowerCase()];
  return m;
}
