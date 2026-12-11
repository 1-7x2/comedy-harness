// Buttons that open a small menu (popMenu in public/app.js). A click anywhere else closes an open menu, and the button
// itself only counts as "not elsewhere" with data-pop: without it the menu closes in the same click that opened it
// (that's how the arrow beside Retry did nothing). Run: node --test scripts/checks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (f) => fs.readFileSync(new URL(`../../public/${f}`, import.meta.url), 'utf8');

test('buttons that open a menu keep it open: they carry data-pop', () => {
  const app = read('app.js'); const html = read('index.html');
  assert.match(app, /closest\('\[data-pop\]'\)\) closePop\(\)/, 'the rule this is about');
  const arrow = app.match(/<button[^>]*data-act="regen-with"[^>]*>/)?.[0] || '';
  assert.match(arrow, /\sdata-pop(\s|>)/, 'the arrow beside Retry');
  for (const id of ['workspace-chip', 'checkout-btn', 'mode-btn', 'ratio-chip', 'perm-btn']) assert.match(html.match(new RegExp(`<button[^>]*id="${id}"[^>]*>`))?.[0] || '', /\sdata-pop(\s|>)/, id);
});
