// The names of chess openings (public/chess/openings.js): every line can be played, and a game is named by its position
// too, not only by the order of its moves.
import test from 'node:test';
import assert from 'node:assert/strict';
import { OPENINGS, openingAt, step } from '../../public/chess/openings.js';
import { parseFen, START_FEN, legalMoves, parseMove, toSan, makeMove } from '../../public/chess/rules.js';
import * as G from '../../public/chess/game.js';

const at = (text) => openingAt(text.split(' '));

test('every line is legal, written as the board writes it, and there once', () => {
  assert.ok(OPENINGS.length > 800, `${OPENINGS.length} lines`);
  const places = new Map([['', parseFen(START_FEN)]]); const seen = new Set();
  for (const [line, name] of OPENINGS) {
    const text = line.join(' '); assert.ok(name && !seen.has(text), `twice, or without a name: ${text}`); seen.add(text);
    let path = '';
    for (const san of line) {
      const next = `${path} ${san}`.trim();
      if (!places.has(next)) {
        const pos = places.get(path); const legal = legalMoves(pos); const mv = parseMove(pos, san, legal);
        assert.ok(mv, `${text}: ${san} is not legal`); assert.equal(toSan(pos, mv, legal).replace(/[+#]$/, ''), san, text);
        assert.deepEqual(step(pos, san), makeMove(pos, mv), text); // the quick reader says the same
        places.set(next, makeMove(pos, mv));
      }
      path = next;
    }
  }
});
test('every first move has a name, at the latest once Black has answered', () => {
  const start = parseFen(START_FEN); const legal = legalMoves(start);
  for (const mv of legal) {
    const san = toSan(start, mv, legal); const pos = makeMove(start, mv); const answers = legalMoves(pos);
    for (const a of answers) assert.ok(openingAt([san, toSan(pos, a, answers)]).name, `${san} ${toSan(pos, a, answers)}`);
  }
});
test('the same position in another order has the same name', () => {
  assert.deepEqual(at('Nf3 d5 d4 Nf6 c4 c6'), { name: 'Slav Defense, Modern Line', plies: 6 });
  assert.equal(at('Nf3 Nc6 e4 e5 Bb5 a6').name, 'Ruy Lopez, Morphy Defense');
  assert.equal(at('d4 e6 e4 d5 Nc3 Bb4').name, 'French Defense, Winawer Variation');
  assert.equal(at('e4 e5 Bc4 Nc6 Nf3 Bc5').plies, 6);
  assert.deepEqual(at('Nf3 Nf6 c4 g6 Nc3 Bg7 d4 O-O Bf4 d5'), { name: 'Grünfeld Defense, Three Knights Variation, Hungarian Variation', plies: 10 }); // Byrne against Fischer, 1956
  assert.equal(at('e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Rg1 h6').plies, 10); // after the last named position it is no book move
  assert.deepEqual(openingAt(['e4'], '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1'), { name: '', plies: 0 }); // not from the usual start
});
test('names the checks and the chat’s model relied on before stay', () => {
  assert.equal(G.openingName(['e4', 'e5']), "King's Pawn Game"); assert.equal(G.openingName(['d4', 'Nf6', 'c4', 'g6', 'Nc3', 'd5']), 'Grünfeld Defense');
  assert.equal(G.openingName(['a3']), ''); assert.equal(G.openingName(['a3', 'e5']), "Anderssen's Opening");
});
