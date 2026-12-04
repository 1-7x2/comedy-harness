// Rich messages (public/markdown.js with public/vendor/richmd.js) and the calculator working unseen for every AI
// (public/calc.js findExpressions / wrongArithmetic, Big Brain's note and check, quickMath).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findExpressions, wrongArithmetic } from '../../public/calc.js';
import { exactFacts, brainFix, brainNote } from '../../public/plugins/bigbrain.js';
import { quickMath } from '../../public/quickask.js';

const pub = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'public');
function loadRenderer() {
  const ctx = { window: {}, document: { querySelectorAll: () => [], getElementById: () => null, addEventListener: () => {} }, console: { ...console, warn: () => {} }, setTimeout: () => 0, clearTimeout: () => {} };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(pub, 'vendor', 'richmd.js'), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(pub, 'markdown.js'), 'utf8'), ctx);
  return ctx.window;
}

test('math renders: $…$, $$…$$, \\(…\\), \\[…\\] and ```math', () => {
  const { renderMarkdown: md } = loadRenderer();
  for (const src of [String.raw`$1425 \times 5 = 7125$.`, '$$\nx^2\n$$', String.raw`a \(x^2\) b`, String.raw`\[` + '\nx^2\n' + String.raw`\]`, '```math\nx^2\n```']) {
    const html = md(src);
    assert.match(html, /class="katex/, src);
    assert.doesNotMatch(html, /\$|\\\(|\\\[/, src);
  }
  assert.match(md(String.raw`$1425 \times 5 = 7125$.`), /<annotation encoding="application\/x-tex">1425 \\times 5 = 7125<\/annotation>/);
});

test('dollar amounts and code stay text', () => {
  const { renderMarkdown: md } = loadRenderer();
  assert.equal(md('It costs $5 and $10. Or $5/$10. Between $100 and $200.'), '<p>It costs $5 and $10. Or $5/$10. Between $100 and $200.</p>\n');
  assert.doesNotMatch(md('`$x$` and \\$5'), /katex/);
});

test('HTML stays text except formatting tags; only http(s)/mailto links', () => {
  const { renderMarkdown: md } = loadRenderer();
  const html = md('use <div onclick="x()"> and <script>alert(1)</script>, H<sub>2</sub>O<br>[a](javascript:alert(1)) [b](https://example.com)');
  assert.doesNotMatch(html, /<script|<div|onclick="|href="javascript/);
  assert.match(html, /<sub>2<\/sub>/);
  assert.match(html, /<br>/);
  assert.match(html, /href="https:\/\/example\.com"/);
});

test('code colours, callouts, task boxes, highlight, tables, diagrams', () => {
  const { renderMarkdown: md } = loadRenderer();
  assert.match(md('```js\nconst a = 1;\n```'), /class="code-wrap".*copy-code i18n-ui.*hljs-keyword/s);
  assert.match(md('> [!warning]\n> careful'), /class="callout" data-tone="warn".*<span class="i18n-ui">Warning<\/span>/s);
  assert.match(md('> [!tip]- Custom **title**\n> body'), /<details class="callout".*<strong>title<\/strong>/s);
  assert.match(md('- [x] a\n- [ ] b'), /md-box on.*md-box"/s);
  assert.match(md('==hi=='), /<mark>hi<\/mark>/);
  assert.match(md('| a | b |\n|:-|-:|\n| 1 | 2 |'), /<td style="text-align:right">2<\/td>/);
  assert.match(md('```mermaid\ngraph TD; A-->B\n```'), /class="diagram pending"/);
  assert.match(md('```mermaid\ngraph TD; A-->B'), /class="code-wrap"/); // still being written: shown as code
  assert.match(md('| a | b |\n|-|-|\n| 1 | 2 |'), /^<div class="table-wrap"><table>/);
});

test('note-style pieces: a lone formula sits left, real ones centre; text blocks are plain boxes; chemistry', () => {
  const { renderMarkdown: md } = loadRenderer();
  assert.match(md('The sum is:\n\n$$7125$$'), /class="math-display short"/);
  assert.match(md('$$x = 4$$'), /class="math-display short"/);
  assert.match(md('$$\\Delta t\' = \\frac{\\Delta t}{\\sqrt{1 - v^2/c^2}}$$'), /class="math-display"/);
  assert.doesNotMatch(md('$$\\Delta t\' = \\frac{\\Delta t}{\\sqrt{1 - v^2/c^2}}$$'), /short/);
  const art = md('```\n  / \\\n ( o )\n```');
  assert.match(art, /class="code-wrap plain"><button class="icon-btn copy-code i18n-ui"/);
  assert.doesNotMatch(art, /code-head/);
  assert.match(md('```text\nA ──> B\n```'), /code-wrap plain/);
  assert.match(md('```python\nx = 1\n```'), /code-head/);
  assert.match(md('Water is $\\ce{H2O}$.'), /class="katex"/);
});

test('small-model slips are tidied where drawn; emoji are left as they are (in colour); code is left alone', () => {
  const w = loadRenderer();
  assert.equal(w.renderMarkdown('### ### Python: The Pick').trim(), '<h3>Python: The Pick</h3>');
  assert.match(w.renderMarkdown('*   **Simplicity:** **Its syntax** is short.'), /<strong>Simplicity:<\/strong> Its syntax is short\./);
  assert.match(w.renderMarkdown('| a |\n|-|\n| 🟢 Easy |'), /<td>🟢 Easy<\/td>/);
  assert.doesNotMatch(w.renderMarkdown('Nice 😊 work'), /class="emo"/);
  assert.doesNotMatch(w.renderMarkdown('[l](https://x.com "t 🚀")'), /title="t <span/);
  const code = w.renderMarkdown('```md\n### ### keep\n```');
  assert.match(code, /### ### keep/);
});

test('flowchart labels mermaid cannot read are quoted; arrow text and shapes are kept', () => {
  const { fixMermaid } = loadRenderer();
  const src = 'graph TD\n  E --> F[Floor Vote (Chamber 1)];\n  J -- Passes --> K{Conference (if needed)};\n  X(["ok"]) --> Y((circle)) --> Z[[sub]]\n  P[A "q" here] -->|yes (sure)| Q(round (x))';
  assert.equal(fixMermaid(src), 'graph TD\n  E --> F["Floor Vote (Chamber 1)"];\n  J -- Passes --> K{"Conference (if needed)"};\n  X(["ok"]) --> Y((circle)) --> Z[[sub]]\n  P["A #quot;q#quot; here"] -->|yes (sure)| Q("round (x)")');
  assert.equal(fixMermaid('sequenceDiagram\n  A->>B: hi (there)'), 'sequenceDiagram\n  A->>B: hi (there)');
});

test('the calculator finds math inside a sentence, not dates, ranges or screen sizes', () => {
  const said = (t) => findExpressions(t).map((r) => `${r.input} = ${r.result}`);
  assert.deepEqual(said('is 1425 x 5 more than 7000?'), ['1425 × 5 = 7,125']);
  assert.deepEqual(said('what is 15% of 240 and why does it matter'), ['15% of 240 = 36']);
  assert.deepEqual(said('meeting on 2026-11-27 for 5-10 minutes, 11/27, my screen is 1920x1080, ratio 16:9'), []);
});

test('a reply\'s wrong sums are found; right, rounded and code ones are not', () => {
  assert.deepEqual(wrongArithmetic(String.raw`$1425 \times 5 = 7135$.`), [{ input: '1425 × 5', result: '7,125', said: '7135' }]);
  assert.deepEqual(wrongArithmetic('1425 × 5 = 7,125, 10 / 3 = 3.33, 2/3 = 0.66, 2x + 3 = 11, `7 * 7 = 48`, 2026-11-27 = Friday'), []);
  assert.equal(wrongArithmetic('3 * 4 = 13').length, 1);
});

test('Big Brain carries the calculator: hidden note, check, fix', () => {
  assert.match(brainNote('What is 1425 times 5?'), /Worked out exactly by Comedy Harness.*1425 × 5 = 7,125/);
  assert.match(brainNote('Is 1425 x 5 more than 7000? Explain.'), /1425 × 5 = 7,125/);
  const [fact] = exactFacts('what is 1425 times 5');
  assert.ok(fact.check('It is 7,125.') && fact.check('7125') && !fact.check('7135'));
  const fixed = brainFix('hi', String.raw`So $1425 \times 5 = 7135$.`);
  assert.match(fixed, /Checked by Comedy Harness: 1425 × 5 = 7,125 \(not 7135\)/);
  assert.equal(brainFix('hi', fixed), fixed); // not added twice
});

test('a worked-out math question skips the thinking pass unless it asks for work', () => {
  assert.equal(quickMath('what is 1425 times 5?'), true);
  assert.equal(quickMath('calculate 17 * 23 please'), true);
  assert.equal(quickMath('what is 17 * 23? explain why step by step'), false);
  assert.equal(quickMath('write me a poem'), false);
});
