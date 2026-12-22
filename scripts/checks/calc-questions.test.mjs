// Questions the calculator answers by itself, so no model searches the web for a sum (public/calc.js, public/textrules.js,
// server.js web_search), and the kinds of math added on 2026-12-22.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { calculate, solveAll, sumInSearch, sumInSearchText, timesAsked, CALC_FAILED } from '../../public/calc.js';
import { needsFacts } from '../../public/textrules.js';
import { searchFirstQuery } from '../../public/turnloop.js';
import { showCalc } from '../../public/calclang.js';
import { messageSteps, lineTitle } from '../../public/thoughtline.js';

const answer = (q) => { const r = calculate(q); return r.ok ? r.result : `error: ${r.error}`; };
const asked = (q) => solveAll(q, { app: 'en' }).map((r) => r.result);
const T = (s, ...a) => a.reduce((x, v, i) => x.replaceAll(`{${i}}`, v), s);

test('a sum in a sentence is worked out, not searched', () => {
  for (const [q, a] of [['what is 236x231 equals', '54,516'], ['what is 236x231', '54,516'], ['whats 236x231 equal to', '54,516'], ['what is 236 x 231 equals?', '54,516'], ['what is 12 divided by 4 equals to', '3'], ['what is 3x4x5', '60'], ['what is x if 2x+3=11', 'x = 4'], ['how many km in 5 miles', '8.04672 kilometers'], ['what is 0xff in decimal', '255'], ['what is 5!', '120'], ['What is the 10th fibonacci number', '55'], ['berapa 236x231', '54,516']]) {
    assert.deepEqual(asked(q), [a], q);
    assert.equal(searchFirstQuery({ typed: q }), '', q);
  }
});

test('a size is still a size, and a question about a thing is still searched', () => {
  for (const q of ['my screen is 1920x1080', 'what is 1920x1080', 'make a 512x512 icon', 'what is a 3x3 matrix', 'a wallpaper of 1000x2000 please']) { assert.equal(timesAsked(q), false, q); assert.deepEqual(asked(q), [], q); }
  assert.deepEqual(asked('what does 1920x1080 equal'), ['2,073,600']);
  for (const q of ['who won the world cup in 2022', 'what is h264', 'what is the iphone 15 price', 'what is windows 11 24h2']) assert.ok(searchFirstQuery({ typed: q }), q);
  assert.equal(needsFacts('what is 2x+3=11'), false);
});

test('a second question beside the sum is not taken for part of it', () => {
  const [r] = solveAll('what is 2+2 and who is the president of france', { app: 'en' });
  assert.equal(r.result, '4'); assert.equal(r.question, '2+2');
  assert.equal(solveAll('what is 12-1 and why', { app: 'en' })[0].result, '11');
});

test('a model that searches the web for a sum gets the calculator’s answer; a formula it lacks may be looked up', () => {
  assert.match(sumInSearchText(sumInSearch('236x231 equals')), /^Not searched: this is a sum[\s\S]*236 × 231 = 54,516/);
  assert.match(sumInSearchText(sumInSearch('what is 15% of 240')), /= 36/);
  for (const q of ['USD to IDR rate 2026', 'iphone 15 price', 'formula for the volume of a torus', 'python 3.14 release date', '5 km run plan for beginners', 'who won 2022 world cup']) assert.equal(sumInSearch(q), null, q);
  assert.match(CALC_FAILED, /web_search/);
  assert.match(fs.readFileSync(path.join(import.meta.dirname, '..', '..', 'server.js'), 'utf8'), /const sum = type \? null : sumInSearch\(query\);/);
  const steps = messageSteps({ role: 'assistant', toolCalls: [{ id: '1', name: 'web_search', args: { query: '2+2' } }] }, { result: () => ({ ok: true, content: sumInSearchText(sumInSearch('2+2')) }) });
  assert.equal(lineTitle(steps, { T }), 'Worked out “2+2” with the calculator'); // (not "Searched the web")
});

test('number bases', () => {
  for (const [q, a] of [['255 in binary', '11111111'], ['0xff to decimal', '255'], ['hex of 255', 'FF'], ['ff in base 10', '255'], ['1010 to decimal', '10'], ['1010 binary to hex', 'A'], ['255 to base 7', '513'], ['-10 in binary', '-1010'], ['0b1010 + 0x1f', '41']]) assert.equal(answer(q), a, q);
  assert.equal(answer('0x10'), '0'); // zero times ten, as before
});

test('equations: higher powers, several at once, the unknown in an exponent or a root', () => {
  for (const [q, a] of [['x^3 - 6x^2 + 11x - 6 = 0', 'x = 1 or x = 2 or x = 3'], ['x^3 = 27', 'x = 3'], ['x^4 - 5x^2 + 4 = 0', 'x = -2 or x = -1 or x = 1 or x = 2'], ['x^5 - x - 1 = 0', 'x = 1.16730397826'], ['2^x = 8', 'x = 3'], ['sqrt(x) + 1 = 5', 'x = 16'], ['1/x = 4', 'x = 0.25'], ['x + y = 10, x - y = 2', 'x = 6, y = 4'], ['x + y + z = 6, x - y = 0, z = 2', 'x = 2, y = 2, z = 2'], ['x + y = 2, x + y = 3', 'No solution'], ['x + y = 2, 2x + 2y = 4', 'Endless solutions'], ['solve for y: 3y - 9 = 0', 'y = 3']]) assert.equal(answer(q), a, q);
  assert.match(answer('x^2 + 1 = 0'), /^No real solutions/); // as before
});

test('functions a pocket calculator has', () => {
  for (const [q, a] of [['sec(60)', '2'], ['csc(30)', '2'], ['cot(45)', '1'], ['sin^2(30)', '0.25'], ['sin^-1(0.5)', '30'], ['arctan(1)', '45'], ['|3-10|', '7'], ['trunc(-2.7)', '-2'], ['sign(-4)', '-1'], ['hypotenuse of 3 and 4', '5'], ['product of 2, 3 and 4', '24'], ['mode of 1, 2, 2, 3', '2'], ['mode of 1, 2, 3', 'No mode'], ['range of 5, 9, 1', '8']]) assert.equal(answer(q), a, q);
  assert.equal(answer('standard deviation of 2, 4, 4, 4, 5, 5, 7, 9'), '2 (population) or 2.1380899353 (sample)');
  for (const q of ['acos(2)', 'sec(90)', 'ln(-1)']) assert.match(answer(q), /^error/, q); // said plainly, never NaN
});

test('angles, two amounts of one kind, and more units', () => {
  for (const [q, a] of [['45 degrees in radians', '0.785398163397 radians'], ['pi/4 radians to degrees', '45 degrees'], ['how many degrees in 2 turns', '720 degrees'], ['5 feet 10 inches to cm', '177.8 centimeters'], ['5\'10" in cm', '177.8 centimeters'], ['100 kpa to psi', '14.503773773 psi'], ['1 atm to pascals', '101,325 pascals'], ['100 hp to kw', '74.5699871582 kilowatts'], ['2 ghz to mhz', '2,000 megahertz']]) assert.equal(answer(q), a, q);
  for (const lang of ['de', 'ja', 'ru']) { const c = showCalc(calculate('100 kpa to psi'), lang); assert.match(`${c.input} ${c.result}`, /100 kPa.*14[.,]503773773 psi/, lang); }
});
