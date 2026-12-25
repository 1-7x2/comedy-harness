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
import { tr, usePack } from '../../public/i18n.js';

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

// 2026-12-24: "1 miles = 1.609344 kilometers", "100 years = 1 centuries", and "(-3)!" was answered with “Unexpected “)””.
test('one of a unit is written as one, and an error says what is wrong with the sum', () => {
  for (const [q, input, result, step] of [['1 mile to km', '1 mile to kilometers', '1.609344 kilometers', '1 mile = 1.609344 kilometers'], ['12 inches to feet', '12 inches to feet', '1 foot', '12 inches = 1 foot'], ['1 foot to inches', '1 foot to inches', '12 inches', '1 foot = 12 inches'],
    ['100 years to centuries', '100 years to centuries', '1 century', '1 year = 0.01 centuries'], ['1 mph to km/h', '1 mile per hour to kilometers per hour', '1.609344 kilometers per hour', '1 mile per hour = 1.609344 kilometers per hour'], ['1 c to f', '1 Celsius to Fahrenheit', '33.8 Fahrenheit', '1 Celsius = 33.8 Fahrenheit']]) {
    const r = calculate(q); assert.deepEqual([r.input, r.result], [input, result], q); assert.ok(r.steps.includes(step), `${q}: ${r.steps.join(' | ')}`); assert.equal(new Set(r.steps).size, r.steps.length, `${q}: a step comes twice`);
  }
  assert.equal(answer('(-3)!'), 'error: Factorial isn’t defined for negative whole numbers');
  for (const q of ['x + 2 > 3', '3x + 2 >= 8', 'x < 5']) assert.equal(answer(q), 'error: I can solve equations, not inequalities with an unknown.', q);
  assert.equal(answer('e > 2'), 'True'); // (Euler's number is no unknown)
});

// The card said "True", "No real solutions", "Discriminant: 1", "5 kilometers" and "average of 4, 8 and 15" in every language. The
// four languages here are written with letters of their own, so a word in English letters is one that has no translation.
test('the calculator\'s card is in the app\'s language to the last word', () => {
  const cards = ['12*7.5', '20% off 80', '18% tip on 64', '18% tip on 64 split by 4 people', 'percent change from 80 to 100', 'percent change from 100 to 80', '25 is what percent of 200', 'increase 80 by 15%', 'x^2 - 5x + 6 = 0', '2x + 3 = 11', 'x^2 + 1 = 0', 'x^2 - 4x + 4 = 0', 'x^4 + 1 = 0', 'x^3 - 1 = 0', 'x^4 - 1 = 0', 'x = x', '0x = 5', 'is 97 prime', 'is 91 prime', 'is 1 prime', 'prime factors of 60', '5 km to miles', '1 mile to km', '180 degrees to radians', '0xff to binary',
    'average of 4, 8, 15', 'median of 4, 8, 15', 'mode of 1, 2, 2', 'mode of 1, 2, 3', 'range of 1, 2, 9', 'standard deviation of 2, 4, 4, 5', 'variance of 2, 4, 4, 5', '10th prime', '10th fibonacci', 'sin(30)', 'sin(pi/6)', 'x + y = 5, x - y = 1', 'x + y = 5, 2x + 2y = 10', 'x + y = 5, x + y = 6', '3 > 2', '2 + 2 = 5', '2^x = 8', 'x^7 - x = 0',
    'sqrt(-4)', '1/0', '(-3)!', 'x + 2 > 3', 'hello', '2 +', '3 kg to km', '5 @ 3', '(2 + 3', 'ncr(5, 2.5)', 'npr(5, 2.5)', 'gcd(2.5, 3)', 'foo(3)', 'sec(90)', 'cot(0)', 'acos(2)', 'acosh(0)', 'atanh(5)', 'stdev(5)', 'sin()', '2^x! = 5', '1/(x + 1)! = 3', 'solve x + 2', '10^400000', '5000!', '1'.repeat(500)];
  const english = (s) => /[A-Za-z]{3,}/.test(String(s).replace(/\b(?:sin|cos|sec|cot|acos|acosh|atanh|gcd|sqrt|cbrt|rad)\b|[“「«"][^”」»"]*[”」»"]/g, '')); // (names of functions and what was typed)
  for (const lang of ['ja', 'ko', 'ru', 'zh-CN']) {
    usePack(lang, JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '..', '..', 'public', 'i18n', `${lang}.json`), 'utf8')).strings);
    try {
      const left = cards.flatMap((q) => { const r = calculate(q); if (!r.ok) return english(tr(r.error)) ? [`${q}: ${tr(r.error)}`] : []; const c = showCalc(r, lang, (w) => tr(w)); return [tr(r.kind), c.input, c.result, ...c.steps].filter(english).map((s) => `${q}: ${s}`); });
      assert.deepEqual(left, [], `${lang}: add the words to scripts/i18n`);
    } finally { usePack('en'); }
  }
});
