// Slips of small models that a person sees (2027-01-01, gemma4:e4b with real questions): "[Link to recipe]" without an address, a
// heading at the end with nothing under it, and "`<div`>" with the last sign outside of the code.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fillLinks } from '../../public/linkslots.js';
import { cleanAnswer, cleanLeaks } from '../../public/leaks.js';
process.env.FORCE_COLOR = '1'; delete process.env.NO_COLOR; const { renderInlineMarkdown, stripAnsi } = await import('../../lib/cli-ui.js');

const FOUND = '[1] The Best Pizza Dough Recipe - Sugar Spun Run\nhttps://sugarspunrun.com/the-best-pizza-dough-recipe/\nx\n\n[2] Best Pizza Dough Recipe | RecipeTin Eats\nhttps://www.recipetineats.com/pizza-dough/\nx\n\n[3] A (round) dough\nhttps://sallysbakingaddiction.com/dough_(round)/\nx';
test('a link the model left open gets the address of the page whose name stands beside it', () => {
  const t = '1.  **Sugar Spun Run:** Claims to be easy.\n    *   [Link to recipe]\n2.  **Recipetineats:** Offers more: [insert link].\n3.  **Sally\'s Baking Addiction** [link here]\n4.  **Somebody else:** Nothing.\n    *   [Link to recipe]';
  const out = fillLinks(t, FOUND); assert.match(out, /Claims to be easy\.\n {4}\* {3}\[Link to recipe\]\(https:\/\/sugarspunrun\.com\/the-best-pizza-dough-recipe\/\)/); assert.match(out, /Offers more: \[Link\]\(https:\/\/www\.recipetineats\.com\/pizza-dough\/\)/); assert.match(out, /\[Link here\]\(https:\/\/sallysbakingaddiction\.com\/dough_%28round%29\/\)/); assert.match(out, /Nothing\.\n {4}\* {3}\[Link to recipe\]$/, 'not sure: left alone');
  for (const same of ['Dear Ana, see [Link to our website].', 'Read [this link](https://x.example.org/).', '`[link]`', '- [x] link done', 'See [1] and [2].']) assert.equal(fillLinks(same, FOUND), same); assert.equal(fillLinks(t, ''), t, 'nothing was searched');
});
test('a heading at the very end with nothing under it goes', () => {
  assert.equal(cleanAnswer('It is 330 m.\n\n**Summary:**'), 'It is 330 m.'); assert.equal(cleanAnswer('Ok.\n\n## Notes\n'), 'Ok.');
  for (const same of ['**Yes:**', 'A\n\n**Done**', 'List\n\n**Steps:**\n1. a', 'Like this:\n\n```\na\n\n# x\n```']) assert.equal(cleanAnswer(same), same);
  assert.match(cleanLeaks('It is 330 m.\n\n**Summary:**', [], { hold: true }), /Summary/, 'while it is written, something may still follow');
});
test('"`<div`>" is "`<div>`", in the window and the terminal', () => {
  const ctx = { window: {}, document: { querySelectorAll: () => [], getElementById: () => null, addEventListener: () => {} }, console, setTimeout: () => 0, clearTimeout: () => {} }; vm.createContext(ctx);
  for (const f of ['vendor/richmd.js', 'markdown.js']) vm.runInContext(fs.readFileSync(path.join(import.meta.dirname, '..', '..', 'public', f), 'utf8'), ctx);
  assert.equal(ctx.window.renderMarkdown('The `<div`> tag and `</p`>.'), '<p>The <code>&lt;div&gt;</code> tag and <code>&lt;/p&gt;</code>.</p>\n');
  assert.match(stripAnsi(renderInlineMarkdown('The `<div`> tag')), /<div>/);
});

// A /loop's message begins with "[Loop <its name> · run 2/20]". With a name without digits that was taken for a sum (found by a check that failed now and then).
test('the head of a loop is no sum, and a sum a loop asks for still is', async () => {
  const { solveAll } = await import('../../public/calc.js');
  for (const name of ['loop-mydecorw-pcrq', 'loop-myderpyq-zlad', 'loop-k3k4k5k6-ab12']) { assert.deepEqual(solveAll(`[Loop ${name} · run 2/20] say hi`), [], name); assert.equal(solveAll(`[Loop ${name} · run 2/20] what is 12 * 12?`)[0]?.result, '144', name); }
  assert.equal(solveAll('what is 2/20?')[0]?.result, '0.1');
});
