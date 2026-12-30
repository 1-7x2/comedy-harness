import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

import { pieceSvg } from '../../public/chess/pieces.js';
import { START_FEN, parseFen, toPgn, replay, positionKey } from '../../public/chess/rules.js';
import * as G from '../../public/chess/game.js';
import { gamePositions, reviewStep } from '../../public/chess/review.js';
import { openingAt } from '../../public/chess/openings.js';
import { playSound } from '../../public/chess/sound.js';

const ROOT = process.cwd();

test('chess/pieces: pieceSvg rejects Object.prototype keys like constructor', () => {
  assert.equal(pieceSvg('constructor'), '');
  assert.equal(pieceSvg('toString'), '');
  assert.equal(pieceSvg('__proto__'), '');
  assert.match(pieceSvg('K'), /^<svg /);
});

test('chess/rules: parseFen rejects invalid en passant squares and clamps bad move counters', () => {
  assert.throws(
    () => parseFen('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq z9 0 1'),
    /en passant/i,
  );
  assert.throws(
    () => parseFen('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq e9 0 1'),
    /en passant/i,
  );
  const clamped = parseFen('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - -5 -2');
  assert.equal(clamped.half, 0);
  assert.equal(clamped.full, 1);
});

test('chess/rules & game: toPgn escapes newlines and trailing backslashes so readPgn round-trips', () => {
  const pgnText = toPgn({
    white: 'Model\\v1\nInjected',
    black: 'Trailing\\',
    result: '*',
    sans: ['e4', 'e5'],
    fen0: `  ${START_FEN}  `,
  });
  const tags = G.pgnTags(pgnText);
  assert.equal(tags.White, 'Model\\v1 Injected');
  assert.equal(tags.Black, 'Trailing\\');
  const parsed = G.readPgn(pgnText);
  assert.deepEqual(parsed.sans, ['e4', 'e5']);
});

test('chess/game: pgnTags ignores prototype keys, clocks ignore backward clock jumps, and resultLine ignores prototype reasons', () => {
  const tags = G.pgnTags('[Event "Test"]\n[constructor "evil"]\n[__proto__ "evil"]\n[prototype "evil"]\n\n1. e4 *\n');
  assert.equal(tags.Event, 'Test');
  assert.equal(Object.hasOwn(tags, 'constructor'), false);
  assert.equal(Object.hasOwn(tags, '__proto__'), false);
  assert.equal(Object.hasOwn(tags, 'prototype'), false);

  const g = G.startGame(G.newGame({ time: '10|0' }), { now: 10000 });
  G.play(g, 'e4', 'user', 11000);
  G.play(g, 'e5', 'model', 12000);
  // System clock jumps backwards by 30 seconds: must not grant White free time.
  const c = G.clocks(g, 12000 - 30000);
  assert.equal(c.w, 600000);
  G.play(g, 'Nf3', 'user', 12000 - 30000);
  assert.equal(g.clock.w, 600000);

  const bogusWin = { ...g, result: { winner: 'w', reason: 'toString' } };
  assert.equal(G.resultLine(bogusWin, 'bot'), 'You won');
  const bogusDraw = { ...g, result: { winner: null, reason: 'constructor' } };
  assert.equal(G.resultLine(bogusDraw, 'bot'), 'Draw');
});

test('chess/review: reviewStep recognizes a threefold repetition draw via seen positions', () => {
  // Eight moves return to the starting position a third time (index 0, index 4, index 8).
  const sans = ['Nf3', 'Nf6', 'Ng1', 'Ng8', 'Nf3', 'Nf6', 'Ng1', 'Ng8'];
  const { steps } = gamePositions(START_FEN, sans);
  const plies = new Array(steps.length).fill(null);
  const last = reviewStep(steps, steps.length - 1, plies, { book: 0 });
  assert.deepEqual(last.e, { cp: 0, draw: true });
});

test('chess/sound: playSound recreates AudioContext if the previous one was closed', () => {
  let created = 0;
  let lastInstance = null;
  let startedOscillators = 0;
  class FakeAudioContext {
    constructor() {
      created++;
      this.state = 'running';
      this.sampleRate = 8000;
      this.currentTime = 0;
      this.destination = {};
      lastInstance = this;
    }
    createGain() {
      return {
        gain: { value: 1, setValueAtTime() {}, exponentialRampToValueAtTime() {} },
        connect() {},
      };
    }
    createBuffer(_ch, len) {
      return { getChannelData: () => new Float32Array(len) };
    }
    createBufferSource() {
      return { buffer: null, connect() {}, start() {}, stop() {} };
    }
    createBiquadFilter() {
      return { type: '', frequency: { value: 0 }, Q: { value: 0 }, connect() {} };
    }
    createOscillator() {
      return {
        type: '',
        frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
        connect() {},
        start() { startedOscillators++; },
        stop() {},
      };
    }
    resume() { return Promise.resolve(); }
  }

  const prevAC = globalThis.AudioContext;
  const prevLS = globalThis.localStorage;
  globalThis.AudioContext = FakeAudioContext;
  globalThis.localStorage = { getItem: () => '1', setItem() {} };
  try {
    playSound('move');
    assert.equal(created, 1);
    const before = startedOscillators;
    // Close the existing context; next sound must create a fresh AudioContext instead of reusing the closed one.
    lastInstance.state = 'closed';
    playSound('move');
    assert.equal(created, 2);
    assert.ok(startedOscillators > before);
  } finally {
    if (prevAC === undefined) delete globalThis.AudioContext;
    else globalThis.AudioContext = prevAC;
    if (prevLS === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = prevLS;
  }
});

test('chess/review-worker: checks staleness right after ready and reports errors instead of hanging', async () => {
  const posted = [];
  const prevSelf = globalThis.self;
  const fakeSelf = { postMessage(msg) { posted.push(msg); }, onmessage: null };
  globalThis.self = fakeSelf;
  try {
    await import('../../public/chess/review-worker.js');
    assert.equal(typeof fakeSelf.onmessage, 'function');
    // Invalid FEN in hint mode must post { move: null } instead of rejecting silently.
    await fakeSelf.onmessage({ data: { hint: true, fen0: 'not a fen', sans: [] } });
    assert.deepEqual(posted.pop(), { move: null });
    // Invalid FEN in review mode must post an error/done reply with matching id instead of rejecting silently.
    await fakeSelf.onmessage({ data: { id: 42, fen0: 'not a fen', sans: [] } });
    const msg = posted.pop();
    assert.equal(msg?.id, 42);
    assert.ok(msg?.error || msg?.done, 'expected error or done reply on bad review input');
  } finally {
    if (prevSelf === undefined) delete globalThis.self;
    else globalThis.self = prevSelf;
  }
});

test('chess/openings: openingAt tolerates non-string or empty entries without throwing', () => {
  assert.deepEqual(openingAt([null, undefined]), { name: '', plies: 0 });
});
