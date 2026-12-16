// What a reply can be formatted with: in the app (public/markdown.js), the terminal (lib/cli-ui.js) and an exported chat
// (lib/exporthtml.js, which draws with the app's own reader). Also what must stay plain text.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { EMOJI } from '../../public/emoji.js';
import { exportHtml } from '../../lib/exporthtml.js';
import { renderMarkdown as cli, createMarkdownStream, setColorEnabled, stripAnsi, visLen } from '../../lib/cli-ui.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const ctx = { window: { EMOJI_NAMES: EMOJI }, document: { addEventListener: () => {} }, console: { ...console, warn: () => {} }, setTimeout: () => 0, clearTimeout: () => {} };
vm.createContext(ctx);
for (const f of ['vendor/richmd.js', 'markdown.js']) vm.runInContext(fs.readFileSync(path.join(ROOT, 'public', f), 'utf8'), ctx);
const md = (s) => ctx.window.renderMarkdown(s).trim();
const line = (s) => md(s).replace(/^<p>|<\/p>$/g, '');

test('tilted, bold, small, big, raised, low, underlined, struck out', () => {
  assert.equal(line('*a* _b_ **c** ***d*** ~~e~~ ==f=='), '<em>a</em> <em>b</em> <strong>c</strong> <em><strong>d</strong></em> <del>e</del> <mark>f</mark>');
  assert.equal(line('<small>a</small> <big>b</big> <u>c</u> ++d++ <kbd>e</kbd>'), '<small>a</small> <big>b</big> <u>c</u> <u>d</u> <kbd>e</kbd>');
  assert.equal(line('H~2~O SO~4~^2-^ x^2^ 1^st^ f^-1^'), 'H<sub>2</sub>O SO<sub>4</sub><sup>2-</sup> x<sup>2</sup> 1<sup>st</sup> f<sup>-1</sup>');
  assert.equal(md('a\n-# one\n-# two\nb').replace(/\n/g, ''), '<p>a</p><p class="md-fine"><small>one<br>two</small></p><p>b</p>');
});

test('ranges, sums and code are not formatting', () => {
  for (const s of ['3~5 days, then 6~8 days', '3~5일, 6~8일', '約3~5日、6~8日', '10~20~30', 'London~Paris~Rome', 'x^2+y^2 = z^2', 'C++ and C++', 'i++ and ++j', 'use ++i or i++', 'a || b || c', '||v|| = 5', '[^a-z] and [^x]', '10:30:45', 'a:b:c', '5%% off', 'snake_case_name', '2 * 3 * 4']) assert.equal(line(s), s);
  assert.equal(line('~one~'), '<del>one</del>', 'as on GitHub');
  assert.equal(line('`H~2~O` `:tada:` `||x||`'), '<code>H~2~O</code> <code>:tada:</code> <code>||x||</code>');
});

test('footnotes: a number in the text, the note at the end, one number per note', () => {
  const html = md('Sun[^1] and water[^w], sun[^1] again.\n\n[^w]: Twice a **week**.\n[^1]: https://example.com/a\n  and more\n\nAfter.');
  assert.equal([...html.matchAll(/class="md-fn" data-fn="([^"]+)" title="([^"]+)">(\d)</g)].map((m) => `${m[1]}:${m[3]}:${m[2]}`).join('|'), '1:1:https://example.com/a\nand more|w:2:Twice a week.|1:1:https://example.com/a\nand more');
  assert.match(html, /<p>After\.<\/p>\s*<section class="md-notes"><ol><li data-note="1"><a href="https:\/\/example\.com\/a"[\s\S]*<li data-note="w">Twice a <strong>week<\/strong>\./);
  assert.equal(line('No note here[^9].'), 'No note here[^9].');
  assert.doesNotMatch(md('a\n\nb'), /md-notes/, 'the notes of one message are not in the next');
});

test('spoilers, definition lists, short forms, emoji names, boxes, links to a heading', () => {
  assert.match(line('It was ||the *gardener*||.'), /^It was <label class="md-spoiler"><input type="checkbox"[^>]*><span>the <em>gardener<\/em><\/span><\/label>\.$/);
  assert.match(line('>!gone!<'), /md-spoiler.*gone/); assert.match(line('and >!gone!<'), /md-spoiler.*gone/);
  assert.equal(md('Before\nRose\n: A flower\n: A *colour*\n\nAfter').replace(/\n/g, ''), '<p>Before</p><dl><dt>Rose</dt><dd>A flower</dd><dd>A <em>colour</em></dd></dl><p>After</p>');
  assert.equal(md('*[CSS]: Style "Sheets"\n\nCSS, not CSSX'), '<p><abbr title="Style &quot;Sheets&quot;">CSS</abbr>, not CSSX</p>');
  assert.equal(line(':warning: :no_such_thing:'), '⚠️ :no_such_thing:');
  for (const s of [':::tip Do *this*\nbody\n:::\nafter', ':::tip[Do *this*]\nbody\n:::\nafter']) assert.match(md(s), /data-tone="accent".*Do <em>this<\/em>.*<p>body<\/p>\n<\/div><\/div><p>after<\/p>/s);
  assert.match(line('[there](#the-part)'), /<button type="button" class="md-jump" data-jump="the-part">there<\/button>/);
});

test('HTML: colours, sizes, centred text, links, tables; comments are hidden', () => {
  assert.match(line('<span style="color:red">a</span>'), /^<span style="color:oklch\(from red max\(l, \.68\) c h \/ 1\)">a<\/span>$/);
  assert.match(line('<font color="#00f" size="5">a</font>'), /from #00f.*font-size:1\.35em/);
  assert.match(line('<span style="background:yellow;color:black">a</span>'), /background:yellow;color:black/);
  assert.match(line('<span style="font-size:400px">a</span>'), /font-size:2\.00em/);
  assert.equal(md('<p align="center">**a**</p>'), '<div style="text-align:center"><strong>a</strong></div>');
  assert.equal(line('<a href="https://example.com">a</a>'), '<a href="https://example.com" target="_blank" rel="noopener">a</a>');
  assert.equal(md('<table><tr><td colspan="2">**a**</td></tr></table>'), '<div class="table-wrap"><table><tr><td colspan="2"><strong>a</strong></td></tr></table></div>');
  assert.equal(line('a<!-- b -->c'), 'ac');
  assert.equal(line('use the <div> tag, the <table> tag, <ul> and </ul>'), 'use the &lt;div&gt; tag, the &lt;table&gt; tag, &lt;ul&gt; and &lt;/ul&gt;');
});

test('nothing a reply writes can run, reach the web by itself or touch the page around it', () => {
  const bad = ['<a href="javascript:alert(1)">x</a>', '<a href="https://x.com" onclick="alert(1)">x</a>', '<img src=x onerror=alert(1)>', '<p style="position:fixed;top:0">x</p>', '<details ontoggle="alert(1)" open>x</details>', '<iframe src="https://x.com"></iframe>', '<svg onload=alert(1)>', '<script>alert(1)</script>', '<style>*{display:none}</style>',
    '<span style="color:red;background:url(https://x.com/a.png)">x</span>', '<span style="color:expression(alert(1))">x</span>', '<abbr title="&quot; onmouseover=alert(1)">x</abbr>', 'x[^1]\n\n[^1]: <img src=x onerror=alert(1)> " onclick="y', '*[A]: x" onclick="y\n\nA', '[a](#x"onclick="y)', '<font color="red onclick=alert(1)">x</font>', ':::tip <img src=x onerror=alert(1)>\nx\n:::', '||<img src=x onerror=alert(1)> abc||', '<table><tr><td onclick="x()">x</td></tr></table>'];
  for (const s of bad) {
    const tags = md(s).match(/<[a-z][^>]*>/gi) || [];
    for (const t of tags) { assert.doesNotMatch(t, /^<(?:script|iframe|style|img|object|embed|form)\b/i, s); assert.doesNotMatch(t.replace(/"[^"]*"/g, '""'), /\son\w+\s*=/i, s); assert.doesNotMatch(t, /javascript:|url\(|position|expression/i, s); }
  }
  for (const s of ['<div align="center">open', '<b>open', '<font color="red">open', '<details><summary>a</summary>b', '</div></div>after', '</span>x']) {
    const h = md(s); for (const t of ['div', 'b', 'font', 'details', 'span']) assert.equal((h.match(new RegExp(`<${t}[\\s>]`, 'g')) || []).length, (h.match(new RegExp(`</${t}>`, 'g')) || []).length, `${s} closes its ${t}`);
  }
});

test('a long message with one character over and over is still drawn quickly', () => {
  for (const s of ['~a', '^a', '++a', '||a', ':a', '[^', '\n: a', '<a "x" ']) { const t = performance.now(); md(s.repeat(4000)); assert.ok(performance.now() - t < 5000, JSON.stringify(s)); }
});

const FULL = '# Title\n\nA *tilted* **bold with *tilt* in it** ~~gone~~ ==hi== snake_case_name 3~5 days, then 6~8. H~2~O, x^2^ <small>fine</small><br>next <kbd>Ctrl</kbd> :warning: use the <div> tag\n-# a side note\nRose\n: A flower\n\n> [!tip] Look\n> here\n\n- [x] done\n- [ ] not\n\n| Name | Cost |\n|:--|--:|\n| **Rose** | 12 |\n| 日本語 | 1,200 |\n\n~~~js\nconst n = 42; // a "word" 7\n~~~\n<!-- gone -->\nSun[^1]\n\n[^1]: The guide';

test('the terminal: the same formatting, as close as a terminal can', () => {
  setColorEnabled(true, 'truecolor');
  const out = cli(FULL, { cols: 100 }); const text = stripAnsi(out); const lines = text.split('\n');
  assert.match(out, /\x1b\[3m[^\n]*tilted/); assert.match(text, /H₂O, x² fine\nnext  Ctrl  ⚠️ use the <div> tag\na side note\nRose\n {4}A flower\n/);
  assert.match(text, /3~5 days, then 6~8\./); assert.match(text, /snake_case_name/); assert.match(text, /│ Look\n│ here\n\n☑ done\n☐ not\n/);
  const at = lines.findIndex((l) => /^Name/.test(l)); assert.deepEqual(lines.slice(at, at + 4), ['Name     Cost', '──────  ─────', 'Rose       12', '日本語  1,200']);
  assert.ok(lines.includes('│ const n = 42; // a "word" 7'), 'the colours of code leave no codes behind'); assert.doesNotMatch(text, /\x1b|\x00|gone -->/);
  for (const n of [1, 5, 40]) { let typed = ''; const s = createMarkdownStream((x) => { typed += x; }, { color: true, cols: 100 }); for (let i = 0; i < FULL.length; i += n) s.push(FULL.slice(i, i + n)); s.flush(); assert.equal(typed, out, `typed ${n} at a time`); }
  const wide = stripAnsi(cli('| Name | About |\n|-|-|\n| Rose | a flower that people give to each other |\n| Lily | another |', { cols: 30 }));
  assert.equal(wide, '• Name: Rose\n  About: a flower that people give to each other\n\n• Name: Lily\n  About: another', 'too wide for the window: row by row, nothing cut');
  assert.ok(lines.slice(at, at + 4).every((l) => visLen(l) <= 100));
  let end = ''; const s = createMarkdownStream((x) => { end += x; }, { color: true, cols: 100 }); s.push('| a |\n|-|\n| 1 |'); s.flush(); assert.equal(end, cli('| a |\n|-|\n| 1 |', { cols: 100 }), 'a table at the very end is printed');
});

test('an exported chat looks like the app, without buttons or links to click', () => {
  const html = exportHtml({ title: 't', messages: [{ role: 'assistant', content: `${FULL}\n\n[l](https://example.com/a) https://example.com ![p](https://example.com/p.png) ||hidden||` }] });
  for (const re of [/<table><thead>/, /<td style="text-align:right">1,200<\/td>/, /class="callout" data-tone="accent"/, /md-box on/, /H<sub>2<\/sub>O/, /<small>a side note<\/small>/, /<dl><dt>Rose/, /Sun<sup class="md-ref">1<\/sup>/, /class="md-notes"/, /md-spoiler/, /<pre><code>const n = 42; \/\/ a &quot;word&quot; 7<\/code><\/pre>/, /<span class="md-link">l <span class="md-url">https:\/\/example\.com\/a<\/span><\/span>/]) assert.match(html, re);
  assert.doesNotMatch(html, /<button|<a href|<script|<img/i);
});

test('the models are told what they can use', () => {
  const app = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
  const rule = /- Also drawn, for when[^\n]+/.exec(app)?.[0] || '';
  for (const s of ['~~', '<u>', '<small>', '-# ', '<sub>', '<sup>', '<kbd>', 'color:', 'align="center"', '[^1]', '||a spoiler||', '<details>', '(#heading)']) assert.ok(rule.includes(s), s);
});
