// Kaomoji and the "~" of a voice that sings are no Markdown (public/faces.js). "~>//ω//~" was shown as a crossed-out ">//ω//",
// "(>_<)" lost its mouth, ">///<" became a quote, and one "~♡ … ~" crossed out a whole sentence: in the window, on the phone, in
// the terminal, in an exported chat and in office files.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { hideFaces, showFaces } from '../../public/faces.js';
import { flattenRuns, parseInline } from '../../lib/mdformat.js';

const pub = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'public');
const ctx = { window: {}, document: { querySelectorAll: () => [], getElementById: () => null, addEventListener: () => {} }, console: { ...console, warn: () => {} }, setTimeout: () => 0, clearTimeout: () => {} };
vm.createContext(ctx);
for (const f of ['vendor/richmd.js', 'markdown.js']) vm.runInContext(fs.readFileSync(path.join(pub, f), 'utf8'), ctx);
ctx.window.FACES = { hideFaces, showFaces };
const md = ctx.window.renderMarkdown;
const seen = (html) => html.replace(/<br\s*\/?>/g, '\n').replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
process.env.FORCE_COLOR = '1'; delete process.env.NO_COLOR;
const { renderMarkdown: term, stripAnsi } = await import('../../lib/cli-ui.js');

const FACES = ['~//ω//~', '~>//ω//~', '>//ω//<', '(>//ω//<)', '>///<', '(>_<)', '>_<', '(｡>﹏<｡)', '(*´▽｀*)', '(*>ω<*)', '(*^_^*)', '(^_^)', '^_^', '(=^･ω･^=)', '(ﾉ◕ヮ◕)ﾉ*:･ﾟ✧', '¯\\_(ツ)_/¯', '\\(^o^)/', '(；一_一)', '(-_-)', '(¬_¬)', '(T_T)', 'T_T', '(;_;)', '_(:3」∠)_', '<(_ _)>',
  'm(_ _)m', '┐(￣ヘ￣)┌', '(`・ω・´)', '(´･_･`)', '~♡', '♡~', '~♪~', '>:3', '>:(', '<3', '$_$', '(@_@)', '(*_*)', '>.<', '>w<', '(=_=)', '(눈_눈)'];
test('a face stays whole, alone, twice in a sentence and in a list', () => {
  for (const f of FACES) for (const src of [f, `Well ${f} okay? ${f}`, `What is it? ${f}\n\nAsk me ${f} now`, `- one ${f}\n- two ${f}`]) {
    const n = src.split(f).length - 1; const html = md(src);
    assert.equal(seen(html).split(f).length - 1, n, `window: ${JSON.stringify(src)} → ${html}`); assert.doesNotMatch(html, /<(?:del|em|strong|blockquote|sup|sub|mark|code)\b/, src);
    assert.equal(stripAnsi(term(src, { cols: 100 })).split(f).length - 1, n, `terminal: ${JSON.stringify(src)}`);
    assert.equal(flattenRuns(parseInline(src.split('\n')[0])).map((r) => r.text).join(''), src.split('\n')[0], `office: ${src}`);
  }
});

test('an answer that sings is not crossed out', () => {
  const src = 'Leaves are green because of a pigment called **chlorophyll**~♡ That is all there is to it. It turns light into food for the plant~♪~\n\nAnything else you want to know, okay? ~>//ω//~';
  const html = md(src); assert.doesNotMatch(html, /<del>/); assert.match(html, /<strong>chlorophyll<\/strong>~♡ That/); assert.match(html, /okay\? ~&gt;\/\/ω\/\/~/);
  for (let i = 1; i < src.length; i += 3) assert.doesNotMatch(md(src.slice(0, i)), /<del>|[\uFDD0-\uFDEF]/, 'also while it is written');
});

test('what is formatting stays formatting', () => {
  const same = { '~one~': /<del>one<\/del>/, 'He said ~never mind~, then left.': /<del>never mind<\/del>/, '**★ Title**': /<strong>★ Title<\/strong>/, 'velocity (*v*)': /\(<em>v<\/em>\)/, 'below (*see* there)': /<em>see<\/em>/, '> quote': /<blockquote>/, '>quote': /<blockquote>/, 'H~2~O and x^2^': /H<sub>2<\/sub>O and x<sup>2<\/sup>/,
    '`(>_<) ~a~`': /<code>\(&gt;_&lt;\) ~a~<\/code>/, '$x^2 + y_1$': /katex/, 'a ||secret thing|| b': /spoiler|md-hide|<button/, '[a](https://x.y/~me/_x_)': /href="https:\/\/x\.y\/~me\/_x_"/, '```\n(>_<) ~a~ *b*\n```': /\(&gt;_&lt;\) ~a~ \*b\*/ };
  for (const [src, want] of Object.entries(same)) assert.match(md(src), want, src);
  for (const s of ['3~5 days, then 6~8 days', '~/Documents and ~/Pictures', 'about ~5 or ~6', 'snake_case (a_b)', '(**kwargs, *args)', 'C++ and a < b > c']) assert.equal(showFaces(hideFaces(s)), s);
});

test('nothing of the stand-ins ever comes out, and a long text is quick', () => {
  for (const s of ['(', '(>', '>_', '~♡', '(*', '\\(', '$_', '(`']) { const t = performance.now(); const html = md(s.repeat(4000)); assert.doesNotMatch(html, /[\uFDD0-\uFDEF]/); assert.ok(performance.now() - t < 5000, JSON.stringify(s)); }
});
