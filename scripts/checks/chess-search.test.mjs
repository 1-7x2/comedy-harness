// The search behind the game review and the Hint (public/chess/search.js), and the ratings that rest on it: Brilliant,
// Great and Miss (public/chess/review.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { analyse, countMoves } from '../../public/chess/search.js';
import { parseFen, START_FEN, perft, legalMoves, toSan } from '../../public/chess/rules.js';
import { MATE_SCORE } from '../../public/chess/engine.js';
import { gamePositions, reviewMove, reviewStep, startEval, classify, classCounts, CLASSES, CLASS_NAMES } from '../../public/chess/review.js';
import { bookPlies } from '../../public/chess/game.js';

const read = (f) => fs.readFileSync(path.join(import.meta.dirname, '..', '..', f), 'utf8');
const best = (fen, o) => { const pos = parseFen(fen); const r = analyse(pos, o).best; const legal = legalMoves(pos); return { san: toSan(pos, legal.find((m) => m.from === r.move.from && m.to === r.move.to && (m.promo || '').toLowerCase() === r.move.promo), legal), score: r.score, depth: r.depth }; };
const review = (text) => { const sans = text.split(' '); const { steps } = gamePositions('', sans); assert.equal(steps.length, sans.length, 'every move is legal'); const plies = []; const book = bookPlies(sans); steps.forEach((_, i) => plies.push(reviewStep(steps, i, plies, { book }))); return plies; };

test('its own board follows the rules: the same number of positions as rules.js', () => {
  for (const [fen, depth] of [[START_FEN, 3], ['r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', 3], ['8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', 4], ['r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', 3], ['rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', 3]]) assert.equal(countMoves(parseFen(fen), depth), perft(parseFen(fen), depth), fen);
});
test('it finds mates and wins that need several moves', () => {
  assert.deepEqual(best('4kb1r/p2n1ppp/4q3/4p1B1/4P3/1Q6/PPP2PPP/2KR4 w k - 1 16'), { san: 'Qb8+', score: MATE_SCORE - 3, depth: 3 }); // Morphy
  assert.equal(best('r1bq2r1/b4pk1/p1pp1p2/1p2pP2/1P2P1PB/3P4/1PPQ2P1/R3K2R w - - 0 1').san, 'Qh6+');
  assert.equal(best('2rr3k/pp3pp1/1nnqbN1p/3pN3/2pP4/2P3Q1/PPB4P/R4RK1 w - - 0 1').san, 'Qg6');
  assert.ok(best(START_FEN).depth >= 6, 'it looks at least 6 half-moves ahead at the start');
});
test('the same position always gets the same answer, and a draw by repetition counts as one', () => {
  const fen = 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3'; assert.deepEqual(best(fen), best(fen));
  const { steps } = gamePositions('6k1/5ppp/8/8/8/8/q4PPP/3Q2K1 w - - 0 1', ['h3', 'Qb2', 'Qd8#']); assert.equal(steps.length, 3);
  const many = gamePositions('7k/8/8/8/8/1r6/8/K6Q w - - 0 1', ['Qh2+', 'Kg7', 'Qg2+', 'Kh7', 'Qh2+', 'Kg7', 'Qg2+', 'Kh7', 'Qh2+']).steps;
  const again = reviewStep(many, 8, []); assert.deepEqual(again.e, { cp: 0 }); // the third time
});
test('Brilliant is a sacrifice that works: Morphy’s queen, Fischer’s knight, Anderssen’s queen', () => {
  const opera = review('e4 e5 Nf3 d6 d4 Bg4 dxe5 Bxf3 Qxf3 dxe5 Bc4 Nf6 Qb3 Qe7 Nc3 c6 Bg5 b5 Nxb5 cxb5 Bxb5+ Nbd7 O-O-O Rd8 Rxd7 Rxd7 Rd1 Qe6 Bxd7+ Nxd7 Qb8+ Nxb8 Rd8#');
  assert.equal(opera[30].c, 'brilliant'); assert.equal(opera[32].c, 'best'); assert.equal(opera[31].c, 'forced');
  assert.equal(opera[26].c, 'great', '14.Rd1 brings the last piece, and nothing else keeps the attack');
  assert.ok(!['mistake', 'blunder', 'miss'].includes(opera[28].c), 'taking on d7 wins (the review used to call it a blunder)');
  const fischer = gamePositions('', 'Nf3 Nf6 c4 g6 Nc3 Bg7 d4 O-O Bf4 d5 Qb3 dxc4 Qxc4 c6 e4 Nbd7 Rd1 Nb6 Qc5 Bg4 Bg5 Na4'.split(' ')).steps;
  assert.equal(reviewStep(fischer, 21, []).c, 'brilliant');
  // Giving a piece away for nothing, and taking a queen back, are not.
  const gift = gamePositions('', 'e4 e5 Nf3 Nc6 Nxe5'.split(' ')).steps; assert.ok(['mistake', 'blunder', 'inaccuracy'].includes(reviewStep(gift, 4, []).c));
  const back = gamePositions('', 'd4 d5 c4 dxc4 e4 e5 dxe5 Qxd1+ Kxd1'.split(' ')).steps; assert.notEqual(reviewStep(back, 8, [null, null, null, null, null, null, null, { d: 0 }]).c, 'great');
});
test('Great is the only good move, and never just taking back or taking what hangs', () => {
  const only = gamePositions('6k1/5ppp/8/8/8/8/5PPP/r2R2K1 w - - 0 1', ['Rxa1']).steps[0]; assert.notEqual(reviewMove(only.pos, only.move, { legal: only.legal }).c, 'great');
  // The one move that stops the mate on h7 and keeps the game.
  const pos = parseFen('r4rk1/ppp2ppp/8/8/8/3B4/PPq2PPP/R3Q1K1 w - - 0 1'); const r = analyse(pos, { second: true }); assert.ok(r.second && r.best.score >= r.second.score - 60);
  const flags = { drop: 0, best: true }; assert.equal(classify({ ...flags, great: true }), 'great'); assert.equal(classify({ ...flags, brilliant: true, great: true }), 'brilliant'); assert.equal(classify({ ...flags, brilliant: true, book: true }), 'book');
});
test('Miss is a chance the other side gave that was not taken; the mate it missed is counted', () => {
  // 3...Nf6 allows mate at once. White plays 4.d3 and is not worse than before.
  const g = review('e4 e5 Qh5 Nc6 Bc4 Nf6 d3'); const [allowed, missed] = g.slice(-2);
  assert.equal(allowed.c, 'blunder'); assert.equal(allowed.ml, 1); assert.equal(allowed.r, 'Qxf7#');
  assert.equal(missed.mm, 1); assert.equal(missed.b, 'Qxf7#'); assert.ok(['miss', 'blunder'].includes(missed.c));
  assert.equal(review('e4 e5 Qh5 Nc6 Bc4 Nf6 Qf3').at(-1).c, 'miss', 'the mate is gone, but nothing is lost');
  const quiet = parseFen('6k1/5ppp/8/8/8/8/1Q3PPP/6K1 w - - 0 1'); const slow = legalMoves(quiet).find((m) => toSan(quiet, m) === 'h3');
  const late = reviewMove(quiet, slow, {}); assert.ok(late.c !== 'blunder' || late.d >= 20);
  assert.equal(classify({ drop: 25, best: false, miss: true }), 'miss');
});
test('the classes in their order: Brilliant above Great above Tricky above Best, Miss below Mistake', () => {
  assert.deepEqual(CLASSES, ['brilliant', 'great', 'tricky', 'best', 'excellent', 'good', 'book', 'forced', 'inaccuracy', 'mistake', 'miss', 'blunder']);
  for (const c of CLASSES) { assert.ok(CLASS_NAMES[c]); assert.match(read('public/chessview.js'), new RegExp(`\\b${c}: (?:icon16|qMark)\\(`), `${c} has a mark`); assert.match(read('public/style.css'), new RegExp(`\\.cr-${c} \\{ --cr:`)); assert.match(read('public/style.css'), new RegExp(`\\.cr-t-${c} \\{ color:`)); }
  assert.equal(classCounts([{ c: 'brilliant', a: 100 }, { c: 'miss', a: 40 }], 'b').miss, 1);
  const e = startEval(''); assert.ok(Math.abs(e.cp) < 80);
});
test('Tricky is a move that is not the best, but gives something up or threatens something the other side has to answer right', () => {
  const at = (fen, san) => { const pos = parseFen(fen); const legal = legalMoves(pos); return reviewMove(pos, legal.find((m) => toSan(pos, m, legal) === san), { legal }); };
  const two = gamePositions('', 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5'.split(' ')).steps; const ng5 = reviewStep(two, 6, []); assert.equal(ng5.c, 'tricky', 'the knight and the bishop look at f7, and only 4...d5 is good'); assert.ok(ng5.d >= 2 && ng5.d < 10 && ng5.b && ng5.r === 'd5', JSON.stringify(ng5));
  assert.equal(at('r5k1/1p3ppp/4b3/2bp2P1/P2N3P/1Pn1r3/2PR2Q1/6KR b - - 3 31', 'Re1+').c, 'tricky', 'a check with one good answer'); assert.equal(at('6k1/r1p2qp1/1bp5/3p1b1p/5P2/P1P1B3/1P2R1P1/R6K b - - 4 28', 'Rxa3').c, 'tricky', 'it gives up a rook and is nearly as good as the best move');
  // Never the best move, a bad one, or a threat that is easy to answer (3.Qh5 wants mate on f7, and many moves stop it).
  const flags = { drop: 5, best: false, tricky: true }; assert.equal(classify(flags), 'tricky'); assert.equal(classify({ ...flags, best: true }), 'best'); assert.equal(classify({ ...flags, drop: 12 }), 'mistake'); assert.equal(classify({ ...flags, drop: 1 }), 'excellent'); assert.equal(classify({ ...flags, book: true }), 'book'); assert.equal(classify({ ...flags, great: true }), 'great');
  const easy = gamePositions('', 'e4 e5 Bc4 Nc6 Qh5'.split(' ')).steps; assert.notEqual(reviewStep(easy, 4, []).c, 'tricky');
  const quiet = review('e4 e5 Nf3 d6 d4 Bg4 dxe5 Bxf3 Qxf3 dxe5 Bc4 Nf6 Qb3'); assert.ok(!quiet.some((p) => p.c === 'tricky'));
  assert.match(read('public/chessview.js'), /g\.review\.tricky && g\.review\.done/, 'a review from before it is done again');
});
test('a review saved before this one is done again, and the Hint uses the same search', () => {
  const view = read('public/chessview.js'); assert.match(view, /g\.review\?\.v === 2/); assert.match(view, /g\.review = \{ v: 2/); assert.match(view, /analyse\(replay\(g\.fen0, g\.sans\)\.pos/);
});
