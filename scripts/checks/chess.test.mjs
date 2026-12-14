// Chess against the chat's model (public/chess/rules.js, engine.js, game.js): the rules are the official ones (move
// generation counted against the standard perft numbers), every way a game ends, the game's flow (sides, clocks,
// turns, take back, End match), reading a model's answer, and the words that start, soften or leave a game alone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { START_FEN, parseFen, toFen, legalMoves, makeMove, perft, toSan, parseMove, replay, status, insufficientMaterial, toPgn } from '../../public/chess/rules.js';
import { bestMove } from '../../public/chess/engine.js';
import * as G from '../../public/chess/game.js';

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
  assert.throws(() => G.play(g, 'e4', 'model', 1100), /not that side/, 'the model waits for its turn');
  assert.throws(() => G.play(g, 'e5', 'user', 1100), /not legal/);
  assert.throws(() => G.play(g, 'Ke2', 'user', 1100), /not legal/);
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
  assert.throws(() => G.play(g, 'Nf3', 'user', 1800), /not on/);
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
  assert.equal(G.timeLabel('0'), 'No timer');
  assert.equal(G.timeLabel('10|0'), '10 min');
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
