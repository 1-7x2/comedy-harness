// Chess against the chat's model (public/chess/rules.js, engine.js, game.js): the rules are the official ones (move
// generation counted against the standard perft numbers), every way a game ends, the game's flow (sides, clocks,
// turns, take back, End match), reading a model's answer, and the words that start, soften or leave a game alone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { START_FEN, parseFen, toFen, legalMoves, makeMove, perft, toSan, parseMove, replay, status, insufficientMaterial, toPgn } from '../../public/chess/rules.js';
import { bestMove } from '../../public/chess/engine.js';
import * as G from '../../public/chess/game.js';
import { reviewMove, gamePositions, classify, winChance, moveAccuracy, accuracy, classCounts } from '../../public/chess/review.js';
import { moveSound } from '../../public/chess/sound.js';
import fs from 'node:fs';

test('chess rules: move counts match the standard perft positions', () => {
  const cases = [
    [START_FEN, [20, 400, 8902]],
    ['r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', [48, 2039]], // castling, pins, en passant
    ['8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', [14, 191, 2812]], // en passant that would leave the king in check
    ['r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', [6, 264]], // promotions, checks
    ['rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', [44, 1486]],
    ['r4rk1/1pp1qppp/p1np1n2/2b1p1B1/2B1P1b1/P1NP1N2/1PP1QPPP/R4RK1 w - - 0 10', [46, 2079]],
  ];
  for (const [fen, counts] of cases) counts.forEach((n, i) => assert.equal(perft(parseFen(fen), i + 1), n, `${fen} depth ${i + 1}`));
});

test('chess rules: FEN round trip, SAN out, and moves read the ways people and models write them', () => {
  for (const fen of [START_FEN, 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1']) assert.equal(toFen(parseFen(fen)), fen);
  const pos = parseFen(START_FEN);
  for (const w of ['e4', 'e2e4', 'e2-e4']) assert.equal(toSan(pos, parseMove(pos, w)), 'e4', w);
  for (const w of ['Nf3', 'nf3', 'g1f3', 'Ng1f3']) assert.equal(toSan(pos, parseMove(pos, w)), 'Nf3', w);
  assert.equal(parseMove(pos, 'e5'), null, 'a black move is not White’s');
  assert.equal(parseMove(pos, 'Ke2'), null, 'the king cannot go through its own pawn');
  const castle = parseFen('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
  for (const w of ['O-O', '0-0', 'o-o', 'e1g1']) assert.equal(toSan(castle, parseMove(castle, w)), 'O-O', w);
  assert.equal(toSan(castle, parseMove(castle, '0-0-0')), 'O-O-O');
  const promo = parseFen('8/4P3/8/8/8/8/k7/4K3 w - - 0 1');
  assert.equal(toSan(promo, parseMove(promo, 'e8=Q')), 'e8=Q');
  assert.equal(toSan(promo, parseMove(promo, 'e7e8n')), 'e8=N');
  // No castling through check: the f1 square is attacked by the rook on f8.
  const through = parseFen('5r1k/8/8/8/8/8/8/4K2R w K - 0 1');
  assert.equal(parseMove(through, 'O-O'), null);
});

test('chess rules: every way a game ends', () => {
  const mate = replay(START_FEN, ['f3', 'e5', 'g4', 'Qh4#']);
  assert.deepEqual(status(mate.pos, mate.keys), { over: true, winner: 'b', reason: 'checkmate' });
  assert.equal(mate.moves.at(-1).san, 'Qh4#');
  assert.deepEqual(status(parseFen('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1')), { over: true, winner: null, reason: 'stalemate' });
  assert.equal(insufficientMaterial(parseFen('8/8/4k3/8/8/2B5/4K3/8 w - - 0 1').board), true, 'K+B v K');
  assert.equal(insufficientMaterial(parseFen('8/8/4k3/8/8/2R5/4K3/8 w - - 0 1').board), false, 'K+R v K can mate');
  const rep = replay(START_FEN, ['Nf3', 'Nf6', 'Ng1', 'Ng8', 'Nf3', 'Nf6', 'Ng1', 'Ng8']);
  assert.equal(status(rep.pos, rep.keys).reason, 'repetition');
  assert.equal(status(parseFen('8/8/4k3/8/8/2R5/4K3/8 w - - 100 80')).reason, 'fifty');
  assert.throws(() => replay(START_FEN, ['e4', 'e4']), /Illegal move/, 'a tampered game does not come back');
});

test('chess engine: takes a mate in one and the free queen', () => {
  const m1 = parseFen('6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1');
  assert.equal(toSan(m1, bestMove(m1, { depth: 2 }).move), 'Rd8#');
  const q = parseFen('4k3/8/8/3q4/8/8/8/3QK3 w - - 0 1');
  assert.equal(toSan(q, bestMove(q, { depth: 2 }).move), 'Qxd5');
});

test('chess game: sides, turns, take back, End match and the result in words', () => {
  const g = G.newGame();
  assert.deepEqual(g.pick, { time: '10|0', color: 'w' }, 'ten minutes and White unless picked');
  assert.equal(G.newGame({ time: 'nope', color: 'green' }).pick.time, '10|0');
  G.startGame(G.newGame({ color: 'random' }), { random: () => 0.9 });
  assert.equal(G.startGame(G.newGame({ color: 'random' }), { random: () => 0.9 }).user, 'b');
  assert.equal(G.startGame(G.newGame({ color: 'random' }), { random: () => 0.1 }).user, 'w');
  G.startGame(g, { now: 1000 });
  assert.equal(G.isUserTurn(g), true);
  assert.equal(G.isModelTurn(g), false);
  assert.throws(() => G.play(g, 'e4', 'model', 1100), /isn’t that side/, 'the model waits for its turn');
  assert.throws(() => G.play(g, 'e5', 'user', 1100), /isn’t legal/);
  assert.throws(() => G.play(g, 'Ke2', 'user', 1100), /isn’t legal/);
  assert.equal(G.play(g, 'e2e4', 'user', 1200), 'e4');
  assert.equal(G.isModelTurn(g), true);
  assert.equal(G.play(g, 'e5', 'model', 1300), 'e5');
  assert.equal(G.play(g, 'Nf3', 'user', 1400), 'Nf3');
  assert.equal(G.play(g, 'Nc6', 'model', 1500), 'Nc6');
  assert.equal(G.takeback(g, 1600), true);
  assert.deepEqual(g.sans, ['e4', 'e5'], 'the user’s move and the answer to it go');
  assert.equal(G.isUserTurn(g), true);
  G.resign(g, 1700);
  assert.equal(g.phase, 'over');
  assert.deepEqual(g.result, { winner: 'b', reason: 'resign' });
  assert.equal(G.resultLine(g, 'gemma'), 'gemma won by resignation');
  assert.equal(G.resultScore(g), '0-1');
  assert.throws(() => G.play(g, 'Nf3', 'user', 1800), /isn’t on/);
  assert.match(G.pgn(g, 'gemma'), /\[White "Player"\][\s\S]*\[Black "gemma"\][\s\S]*1\. e4 e5 0-1/);
  // A mate on the board ends the game by itself.
  const m = G.startGame(G.newGame({ color: 'b' }));
  for (const [mv, who] of [['f3', 'model'], ['e5', 'user'], ['g4', 'model'], ['Qh4', 'user']]) G.play(m, mv, who);
  assert.deepEqual(m.result, { winner: 'b', reason: 'checkmate' });
  assert.equal(G.resultLine(m, 'gemma'), 'You won by checkmate');
  assert.equal(toPgn({ sans: ['e4'], result: '*' }).trim().endsWith('1. e4 *'), true);
});

test('chess game: the clocks start after both first moves, add the increment, pause, and flag', () => {
  const g = G.startGame(G.newGame({ time: '3|2' }), { now: 0 });
  assert.deepEqual(G.clocks(g, 50000), { w: 180000, b: 180000, side: '' }, 'no clock before the first moves');
  G.play(g, 'e4', 'user', 10000);
  G.play(g, 'e5', 'model', 20000);
  assert.equal(G.clocks(g, 25000).side, 'w');
  assert.equal(G.clocks(g, 25000).w, 175000);
  G.play(g, 'Nf3', 'user', 30000);
  assert.equal(g.clock.w, 180000 - 10000 + 2000, 'ten seconds used, two back');
  G.pause(g, 40000);
  assert.equal(G.clocks(g, 99999).b, 170000, 'a paused clock stands still');
  G.resume(g, 100000);
  assert.equal(G.checkFlag(g, 100000 + 169999), false);
  assert.equal(G.checkFlag(g, 100000 + 170001), true);
  assert.deepEqual(g.result, { winner: 'w', reason: 'timeout' });
  // Out of time against a lone king: a draw, nothing is left to mate with.
  const d = G.startGame(G.newGame({ time: '1|0' }), { now: 0 });
  d.fen0 = '8/8/4k3/8/8/8/4K3/7R w - - 0 1'; // (the user, White, has a rook; Black only a king)
  G.play(d, 'Rh2', 'user', 1000); G.play(d, 'Kd5', 'model', 2000);
  assert.equal(G.checkFlag(d, 2000 + 60001), true);
  assert.deepEqual(d.result, { winner: null, reason: 'timeout-material' }, 'Black has only its king: a draw');
  assert.equal(G.timeLabel('0'), 'No Timer');
  assert.equal(G.timeLabel('10|0'), '10min');
  assert.equal(G.newGame({ time: '0' }).pick.time, '0');
  assert.equal(G.startGame(G.newGame({ time: '0' })).clock, null);
});

test('chess game: what the model is asked, and its answers read', () => {
  const g = G.startGame(G.newGame({ color: 'b' }));
  const prompt = G.movePrompt(g);
  assert.match(prompt[0].content, /White/);
  assert.match(prompt[1].content, /Legal moves \(20\):/);
  assert.equal(toSan(parseFen(START_FEN), G.readAnswer(g, 'MOVE: e4\nSAY: Let’s go!').move), 'e4');
  assert.equal(G.readAnswer(g, 'MOVE: e4\nSAY: Let’s go!').say, 'Let’s go!');
  assert.equal(toSan(parseFen(START_FEN), G.readAnswer(g, '<think>e4 or d4?</think>**MOVE:** d4').move), 'd4');
  assert.equal(toSan(parseFen(START_FEN), G.readAnswer(g, 'I will play Nf3 here.').move), 'Nf3', 'one legal move in plain words');
  assert.match(G.readAnswer(g, 'MOVE: e5').why, /not a legal move/);
  assert.match(G.readAnswer(g, 'e4 or d4, hard to say').why, /more than one/);
  assert.match(G.readAnswer(g, 'I resign.').why, /no MOVE line/);
  assert.equal(G.MAX_MODEL_TRIES, 3);
  const retry = G.movePrompt(g, { tries: [{ text: 'MOVE: e5', why: 'That is not legal.' }] });
  assert.equal(retry.length, 4);
  assert.match(retry[3].content, /Pick exactly one move from this list/);
});

test('chess game: openings named, and the note the chat’s model gets while a game is on', () => {
  assert.equal(G.openingName(['e4', 'e5', 'Nf3', 'Nf6']), 'Petrov\'s Defense');
  assert.equal(G.openingName(['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'a6']), 'Sicilian Defense, Najdorf Variation');
  assert.equal(G.openingName(['a3']), '');
  assert.equal(G.openingName([]), '');
  const g = G.startGame(G.newGame());
  G.play(g, 'e4', 'user'); G.play(g, 'e5', 'model');
  const note = G.chatNote(g, 'gemma');
  assert.match(note, /you \(gemma\) play Black/);
  assert.match(note, /Moves so far: 1\. e4 e5/);
  assert.match(note, /Opening: King's Pawn Game/);
  assert.match(note, /never write moves/);
  assert.match(note, /playing to win/);
  g.mercy = true;
  assert.match(G.chatNote(g, 'gemma'), /go easy/);
  G.resign(g);
  assert.match(G.chatNote(g, 'gemma'), /is over: gemma won by resignation/);
});

test('chess words: talk, asks to play, mercy, and tasks that only mention chess', () => {
  assert.equal(G.chessTalk('what is a good chess opening for a beginner?'), true);
  assert.equal(G.chessTalk('what is a good pasta recipe?'), false);
  assert.equal(G.playAsk('wanna play chess?'), true);
  assert.equal(G.playAsk('let’s play a game of chess'), true);
  assert.equal(G.playAsk('ayo main catur'), true);
  assert.equal(G.playAsk('how do you play chess?'), false, 'a question about the rules is not an ask to play');
  assert.equal(G.playAsk('write a chess game in python'), false);
  assert.equal(G.mercyWords('haha ok go easy on me please'), 'mercy');
  assert.equal(G.mercyWords('don’t be too serious'.replace('’', '\'')), 'mercy');
  assert.equal(G.mercyWords('no more mercy, play for real'), 'serious');
  assert.equal(G.mercyWords('nice move'), '');
  assert.equal(G.gameTalk('haha ok go easy on me please, I\'m new to chess'), true);
  assert.equal(G.gameTalk('nice move!'), true);
  assert.equal(G.gameTalk('write a chess engine in python'), false);
  assert.equal(G.gameTalk('The build fails on Windows with an error about a missing module in the server folder, can you look?'), false);
  assert.match(G.CHESS_OFFER_RULE, /only this once/);
  assert.match(G.CHESS_TEXT_RULE, /\/chess/);
});

test('chess review: winning chances, accuracy and the move classes', () => {
  assert.equal(Math.round(winChance(0)), 50);
  assert.ok(winChance(300) > 70 && winChance(-300) < 30);
  assert.equal(Math.round(winChance(99990)), Math.round(winChance(5000)), 'a mate counts as a won position');
  assert.ok(moveAccuracy(0) > 99.9 && moveAccuracy(30) < 30);
  assert.equal(classify({ drop: 40, best: false }), 'blunder');
  assert.equal(classify({ drop: 12, best: false }), 'mistake');
  assert.equal(classify({ drop: 6, best: false }), 'inaccuracy');
  assert.equal(classify({ drop: 1, best: false }), 'excellent');
  assert.equal(classify({ drop: 40, best: false, book: true }), 'book');
  assert.equal(classify({ drop: 0, best: false, forced: true }), 'forced');
  // Hanging the queen is a blunder, and the review names the move that was better; taking it was forced.
  const { steps } = gamePositions(START_FEN, ['e4', 'e5', 'Qh5', 'Nc6', 'Qxf7+', 'Kxf7']);
  const hang = reviewMove(steps[4].pos, steps[4].move, { legal: steps[4].legal });
  assert.equal(hang.c, 'blunder');
  assert.ok(hang.b && hang.b !== 'Qxf7+', 'a better move is named');
  assert.ok(hang.a < 30);
  const take = reviewMove(steps[5].pos, steps[5].move, { legal: steps[5].legal });
  assert.equal(take.c, 'forced', 'Kxf7 is the only legal move there');
  assert.ok(take.e.cp < -300, 'Black is far ahead after taking the queen (the bar is from White\'s side)');
  // A mate on the board: the bar says who won; the only legal move is Forced.
  const mate = gamePositions(START_FEN, ['f3', 'e5', 'g4', 'Qh4#']).steps[3];
  assert.deepEqual(reviewMove(mate.pos, mate.move, { legal: mate.legal }).e, { mate: 0, won: 'b' });
  const only = gamePositions('k7/8/1Q6/8/8/8/8/7K b - - 0 1', ['Ka7'])?.steps;
  assert.equal(only.length, 0, 'the replay stops at a move that is not legal (b6 guards a7)');
  const forced = gamePositions('R6k/6p1/8/8/8/8/8/7K b - - 0 1', ['Kh7']).steps[0];
  assert.equal(forced.legal.length, 1);
  assert.equal(reviewMove(forced.pos, forced.move, { legal: forced.legal }).c, 'forced');
  // Each side's accuracy and counts, in the order the moves were made.
  const plies = [{ c: 'best', a: 100 }, { c: 'blunder', a: 10 }, { c: 'good', a: 80 }];
  assert.deepEqual(accuracy(plies, 'w'), { w: 90, b: 10 });
  assert.equal(classCounts(plies, 'b', 'w').blunder, 1);
  assert.equal(G.bookPlies(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'c3']), 6);
  assert.equal(G.bookPlies(['a3']), 0);
});

test('chess bubble: the model is told the position in words, and lines the board shows are false are not shown', () => {
  const g = G.startGame(G.newGame({ color: 'w', time: '0' }));
  for (const [m, w] of [['e4', 'user'], ['e5', 'model'], ['Nf3', 'user'], ['d5', 'model'], ['exd5', 'user']]) G.play(g, m, w);
  const asked = G.movePrompt(g)[1].content;
  assert.match(asked, /The user just played exd5: their pawn from e4 to d5, taking your pawn\./);
  assert.match(asked, /Pieces on the board: you have king, queen, 2 rooks, 2 bishops, 2 knights, 7 pawns; the user has king, queen, 2 rooks, 2 bishops, 2 knights, 8 pawns\./);
  assert.match(asked, /The game is still going/);
  assert.match(G.movePrompt(g)[0].content, /must be true on this board/);
  G.play(g, 'Qxd5', 'model');
  assert.equal(G.sayProblem(g, 'That was a messy game! You have so many queens you\'re a bit dangerous too, mate?'), 'over');
  assert.equal(G.sayProblem(g, 'You have so many queens!'), 'piece', 'one queen each is not many');
  assert.equal(G.sayProblem(g, 'Check!'), 'check');
  assert.equal(G.sayProblem(g, 'You took the queen\'s mate!'), 'mate');
  assert.equal(G.sayProblem(g, 'Your rook is mine next, you just captured nothing.'), '');
  assert.equal(G.sayProblem(g, 'Blocking the knight stops the attack on my pawn.'), 'claim');
  assert.equal(G.sayProblem(g, 'I took your pawn back!'), '');
  assert.equal(G.sayProblem(g, 'Time to bring the queen in and swap that pawn for some action!'), '');
  assert.equal(G.sayProblem(g, '¡Mi dama entra al juego!'), '', 'another language passes');
  assert.equal(G.botReaction(g), 'I’ll take that, thank you.');
  G.play(g, 'Nc3', 'user');
  G.play(g, 'Qe6', 'model');
  assert.equal(G.sayProblem(g, 'You took my pawn!'), 'capture', 'Nc3 took nothing');
  assert.equal(G.botReaction(g), '', 'a quiet move');
  assert.ok(G.quietLine(g));
  G.play(g, 'Bb5+', 'user'); G.play(g, 'c6', 'model');
  assert.equal(G.botReaction(g), 'Out of check. Phew.');
  assert.equal(G.sayProblem(g, 'You put me in check, but I blocked it.'), 'claim');
  assert.equal(G.sayProblem(g, 'You put me in check!'), '');
  assert.equal(G.overLine({ ...g, result: { winner: g.user, reason: 'checkmate' } }), 'Well played, you got me!');
  assert.equal(G.overLine({ ...g, result: { winner: null, reason: 'stalemate' } }), 'A draw. Well fought!');
  assert.equal(G.piecesWords(['K', 'Q', 'P', 'P', 'k'], 'w'), 'king, queen, 2 pawns');
  const note = G.chatNote(g, 'qwen');
  assert.match(note, /Pieces on the board now: you have king, queen/);
  assert.match(note, /never call it over/);
});

test('chess board: move sounds, and the check square keeps clear of the Settings checkbox class', () => {
  assert.equal(moveSound({ captured: '' }, false), 'move');
  assert.equal(moveSound({ captured: 'p' }, false), 'capture');
  assert.equal(moveSound({ flags: 'k' }, false), 'castle');
  assert.equal(moveSound({ promo: 'Q', captured: 'r' }, false), 'promote');
  assert.equal(moveSound({ captured: 'p' }, true), 'check');
  // .check is the app's checkbox row (display flex, margins): on a square it squashed it to a band (the "weird" check).
  const view = fs.readFileSync(new URL('../../public/chessview.js', import.meta.url), 'utf8');
  const css = fs.readFileSync(new URL('../../public/style.css', import.meta.url), 'utf8');
  assert.doesNotMatch(view, /\? 'check' :/);
  assert.match(view, /'cb-check'/);
  assert.doesNotMatch(css, /\.cb-sq\.check\b/);
  assert.match(css, /\.cb-sq\.cb-check\.l/);
});

test('chess review pop-up: each move is listed once, two to a row, and the worker loads from a file that exists', () => {
  const view = fs.readFileSync(new URL('../../public/chessview.js', import.meta.url), 'utf8');
  // movesHtml() on its own, with stand-ins for what it uses from the module.
  const src = view.match(/function movesHtml\(\) \{[\s\S]*?\n\}/)[0];
  const movesHtml = new Function('rv', 'esc', 'classMark', 'T', `${src}\nreturn movesHtml();`);
  const rv = { steps: ['e4', 'e5', 'Nf3'].map((san) => ({ san })), plies: [null, null, null], at: 0 };
  const html = movesHtml(rv, String, () => '', (s) => s);
  assert.deepEqual([...html.matchAll(/data-crv-at="(\d+)"/g)].map((m) => m[1]), ['1', '2', '3']);
  assert.deepEqual([...html.matchAll(/class="cs-no">(\d+)\./g)].map((m) => m[1]), ['1', '2']);
  // public/ is served at the site root; a relative worker address resolves against the page (/), not public/chess/.
  const url = view.match(/new Worker\('([^']+)'/)[1];
  assert.ok(url.startsWith('/'), `the review worker's address should start at the site root: ${url}`);
  assert.ok(fs.existsSync(new URL(`../../public${url}`, import.meta.url)), `no file for the review worker at ${url}`);
});

test('chess board: both sides show what they took and its points, the last taken piece isn\'t cut, and ?, ?? and ?! are drawn', async () => {
  const R = await import('../../public/chess/rules.js');
  const view = fs.readFileSync(new URL('../../public/chessview.js', import.meta.url), 'utf8');
  const css = fs.readFileSync(new URL('../../public/style.css', import.meta.url), 'utf8');
  // capturedOf() on its own, with the real rules and a stand-in for the piece pictures.
  const src = view.match(/const TAKEN_ORDER = [^\n]*\n[\s\S]*?function capturedOf\([\s\S]*?\n\}/)[0];
  const capturedOf = new Function('colorOf', 'PIECE_VALUES', 'pieceSvg', `${src}\nreturn capturedOf;`)(R.colorOf, R.PIECE_VALUES, (p) => `[${p}]`);
  const strip = (moves, side) => capturedOf(moves, side).replace(/<[^>]+>/g, '');
  // White took a pawn and two knights (+7), Black a pawn and a knight (+4): both show a number, not only the one ahead.
  const { moves } = R.replay(R.START_FEN, ['e4', 'e5', 'Nf3', 'Nc6', 'd4', 'exd4', 'Nxd4', 'Nxd4', 'Qxd4', 'Nf6', 'e5', 'Nd5', 'Qxd5']);
  assert.equal(strip(moves, 'w'), '[p][n][n]+7');
  assert.equal(strip(moves, 'b'), '[P][N]+4');
  assert.equal(strip(moves.slice(0, 4), 'w'), '');
  // Level material still shows each side's captures.
  const level = R.replay(R.START_FEN, ['e4', 'd5', 'exd5', 'Qxd5']).moves;
  assert.equal(strip(level, 'w'), '[p]+1');
  assert.equal(strip(level, 'b'), '[P]+1');
  // A pawn that promoted wasn't taken by anyone.
  const promo = R.replay('4k3/P7/8/8/8/8/8/4K3 w - - 0 1', ['a8=Q']).moves;
  assert.equal(strip(promo, 'b'), '');
  // The taken pieces overlap by a negative margin; the last one has none, or the strip's overflow crops it.
  assert.match(css, /\.cp-taken \.cp\.mini:last-of-type \{ margin-right: 0; \}/);
  assert.match(css, /\.cp-taken \{[^}]*overflow: hidden/);
  // ?, ?? and ?! are shapes, not text (a font's ? sat off the middle of the small circle), and every mark is one SVG,
  // circle and shape together, so the two aren't rounded to different screen pixels (125% display scaling).
  assert.doesNotMatch(view, /'<b>\?\?<\/b>'|'<b>\?<\/b>'|'<b>\?!<\/b>'/);
  assert.match(view, /inaccuracy: qMark\(/);
  assert.match(view, /mistake: qMark\(/);
  assert.match(view, /blunder: qMark\(/);
  assert.ok(view.includes('<svg viewBox="0 0 20 20" aria-hidden="true"><circle class="cr-bg" cx="10" cy="10" r="10"/>${GLYPH[c]}</svg>'));
  assert.match(css, /\.cr-ic \.cr-bg \{ fill: var\(--cr/);
  for (const c of ['inaccuracy', 'mistake', 'blunder']) assert.doesNotMatch(css, new RegExp(`\\.cr-${c} \\{ background`));
  // The circle fills the SVG's box: the SVG must not crop it (its box is rounded to screen pixels; the sides came out flat).
  assert.match(css, /\.cr-ic svg \{[^}]*overflow: visible/);
});
