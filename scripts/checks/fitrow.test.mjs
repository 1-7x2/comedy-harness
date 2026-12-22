// The row under the message box stays inside it, however narrow the chat is and however long the words are
// (public/fitrow.js counts the steps, public/style.css says what goes at each).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fitRow, LAST_STEP } from '../../public/fitrow.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');

// A row as the page lays it out: round buttons, the model's name (natural width `name`), the game's button and the permission's.
function page(width, { name = 52, game = true, words = { game: 153, perm: 90 }, effort = 36 } = {}) {
  const box = { dataset: {} }; const gap = 5;
  const lay = () => {
    const step = Number(box.dataset.fit); const parts = [33, ...(game && step < 4 ? [step < 1 ? words.game : 33] : []), step < 3 ? words.perm : 52, 34];
    const rest = parts.reduce((n, x) => n + x + gap, 0) + 31 + (step < 2 ? effort : 0); // (31: the name's button without the name)
    const shown = step < 2 ? name : Math.max(0, Math.min(name, width - rest)); return { right: Math.max(width, rest + shown), shown };
  };
  const label = { get clientWidth() { return lay().shown; }, get scrollWidth() { return name; } };
  const row = { lastElementChild: { getBoundingClientRect: () => ({ right: lay().right }) }, getBoundingClientRect: () => ({ right: width }) };
  return { step: fitRow(row, box, label), out: lay().right - width, name: lay().shown, fit: box.dataset.fit };
}

test('with room every word is there, and without it they go one after the other', () => {
  assert.deepEqual([page(700).step, page(400).step, page(300).step], [0, 1, 2]);
  assert.equal(page(400, { game: false }).step, 0, 'without the game nothing has to go');
  assert.equal(page(400, { name: 180 }).name >= 64, true); assert.equal(page(700, { name: 180 }).name, 180, 'a long name is whole where there is room');
  const german = { game: 190, perm: 170 }; assert.equal(page(460, { words: german }).step, 1); assert.equal(page(460).step, 0, 'the same width is enough for shorter words');
});

test('Send and Stop never stick out, from a wide window down to the narrowest chat', () => {
  let last = 0;
  for (let width = 900; width >= 210; width -= 1) for (const name of [52, 180, 420]) for (const words of [{ game: 153, perm: 90 }, { game: 200, perm: 190 }]) {
    const r = page(width, { name, words }); assert.ok(r.out <= 0.05, `${width}px, a name of ${name}px: ${r.out}px outside at step ${r.step}`); assert.ok(r.step <= LAST_STEP); assert.equal(r.fit, String(r.step));
    if (name === 52 && words.game === 153) { assert.ok(r.step >= last, 'a narrower box never brings words back'); last = r.step; }
  }
  assert.equal(last, LAST_STEP);
});

test('the page uses it: every step has its rule, the round buttons keep their size, and nothing depends on the window’s width', () => {
  const css = read('public/style.css'); const app = read('public/app.js'); const html = read('public/index.html');
  assert.match(html, /<div class="composer" data-fit="0">/); assert.match(app, /keepFitting\(\$\('\.composer-bar'\), \$\('\.composer'\), \$\('#model-label'\), \(\) => autosize\(\)\)/);
  assert.match(css, /\.composer:not\(\[data-fit="0"\]\) \.block-cascade-btn > span/); for (const step of [2, 3, 4]) assert.ok(css.includes(`[data-fit="${step}"]`), `step ${step}`);
  assert.doesNotMatch(css, /@media[^{]*\{ \.block-cascade-btn > span/); assert.ok(html.indexOf('id="send-btn"') > html.indexOf('id="perm-btn"'), 'Send is the last one of the row');
  assert.match(css, /\.round-btn, \.send-btn,[^{]*\{[^}]*flex: none; \}/);
});
