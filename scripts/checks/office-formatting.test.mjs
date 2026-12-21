// The formatting a chat message knows, in the files the AI makes too (roadmap item 94): crossed out, underlined,
// marked, small, raised and low text, footnotes and aligned table columns in Word files, PowerPoint slides and the
// Artifacts pane's slides, all read by one reader (lib/mdformat.js, the rules of public/markdown.js). PowerPoint was
// also opened by hand on 2026-12-21 with these slides; Word can't be automated on that PC (see the vault note).
import test from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { parseInline, flattenRuns, extractFootnotes, parseTableSeparator } from '../../lib/mdformat.js';
import { buildDocx, DOC_GUIDE } from '../../lib/office/docx.js';
import { buildPptx } from '../../lib/office/pptx.js';
import { miniMarkdown } from '../../lib/artifactkit.js';

// One file out of a .docx / .pptx (stored or deflated).
function part(buf, want) {
  let i = 0;
  while ((i = buf.indexOf(Buffer.from([0x50, 0x4b, 3, 4]), i)) >= 0) {
    const method = buf.readUInt16LE(i + 8); const size = buf.readUInt32LE(i + 18); const nl = buf.readUInt16LE(i + 26); const el = buf.readUInt16LE(i + 28);
    const name = buf.slice(i + 30, i + 30 + nl).toString(); const data = buf.slice(i + 30 + nl + el, i + 30 + nl + el + size);
    if (name === want) return (method === 8 ? zlib.inflateRawSync(data) : data).toString();
    i += 4;
  }
  return '';
}
const wordRuns = (xml) => [...xml.matchAll(/<w:r>(?:<w:rPr>(.*?)<\/w:rPr>)?<w:t[^>]*>(.*?)<\/w:t><\/w:r>/g)].map((m) => ({ text: m[2], pr: m[1] || '' }));
const slideRuns = (xml) => [...xml.matchAll(/<a:r><a:rPr([^>]*)>(.*?)<\/a:rPr><a:t>(.*?)<\/a:t><\/a:r>/g)].map((m) => ({ text: m[3], attrs: m[1], inner: m[2] }));
const SAMPLE = 'Water is H~2~O, E = mc^2^, ~~old~~ new, ++under++, ==marked==, <small>fine print</small> and **bold**.[^a] Again[^b], and once more[^a].';

test('one reader: the marks of a chat message', () => {
  const runs = flattenRuns(parseInline(SAMPLE, { footnotes: new Set(['a', 'b']) }));
  const has = (text, flag) => runs.some((r) => r.text === text && r[flag]);
  assert.ok(has('2', 'sub') && has('2', 'sup') && has('old', 'strike') && has('under', 'underline') && has('marked', 'mark') && has('fine print', 'small') && has('bold', 'bold'));
  assert.deepEqual(runs.filter((r) => r.footnote).map((r) => r.footnote), ['a', 'b', 'a']);
  // Not formatting: snake_case, a range, C++ twice, x^2+y^2
  for (const plain of ['snake_case_name', '3~5 days', 'C++ and C++', 'x^2+y^2']) assert.deepEqual(flattenRuns(parseInline(plain)).map((r) => r.text).join(''), plain, plain);
  const fn = extractFootnotes('Text[^1]\n\n```\n[^2]: in code stays\n```\n[^1]: The note\n  goes on.\n');
  assert.equal(fn.footnotes.get('1'), 'The note\ngoes on.');
  assert.ok(!fn.footnotes.has('2'), 'a footnote line inside a code block is code');
  assert.deepEqual(parseTableSeparator('|:--|--:|:-:|---|', 4), ['left', 'right', 'center', null]);
});

test('Word: every mark becomes its own run property, footnotes are numbered and listed, columns aligned', () => {
  const md = `${SAMPLE}\n\n| Name | Qty | Note |\n|:-----|----:|:----:|\n| ~~a~~ | 1 | x^2^ |\n\n[^a]: First **note**.\n[^b]: Second note.\n`;
  const doc = buildDocx({ title: 'Check', content: md, cover: false, toc: false });
  const xml = part(doc.buffer, 'word/document.xml');
  const runs = wordRuns(xml);
  const pr = (text) => runs.find((r) => r.text === text)?.pr || '';
  assert.match(pr('old'), /<w:strike\/>/);
  assert.match(pr('under'), /<w:u w:val="single"\/>/);
  assert.match(pr('marked'), /<w:highlight w:val="yellow"\/>/);
  assert.match(pr('fine print'), /<w:sz w:val="\d+"\/>/, 'small text is smaller');
  assert.ok(runs.some((r) => r.text === '2' && /<w:vertAlign w:val="subscript"\/>/.test(r.pr)), 'low');
  assert.ok(runs.some((r) => r.text === '2' && /<w:vertAlign w:val="superscript"\/>/.test(r.pr)), 'raised');
  // run properties in the order Word's schema wants them: ... strike, color, sz, highlight, u, shd, vertAlign
  for (const r of runs) {
    const order = ['rFonts', 'b', 'i', 'caps', 'strike', 'color', 'spacing', 'sz', 'szCs', 'highlight', 'u', 'shd', 'vertAlign'];
    const seen = [...r.pr.matchAll(/<w:(\w+)/g)].map((m) => order.indexOf(m[1])).filter((n) => n >= 0);
    assert.deepEqual(seen, [...seen].sort((x, y) => x - y), `run “${r.text}”: ${r.pr}`);
  }
  // footnotes: [^a] is 1 both times, [^b] is 2; their texts under "Notes" in the order first used
  // (raised, in order: mc^2^, then a, b, a in the text, x^2^ in the table, then the list's 1 and 2)
  const raised = runs.filter((r) => /superscript/.test(r.pr) && /^\d$/.test(r.text)).map((r) => r.text);
  assert.deepEqual(raised, ['2', '1', '2', '1', '2', '1', '2']);
  assert.ok(xml.includes('>Notes<'), 'the notes heading');
  const after = xml.slice(xml.indexOf('>Notes<'));
  assert.ok(after.indexOf('First ') < after.indexOf('Second note.'), 'in the order they were first used');
  assert.ok(!xml.includes('[^a]') && !xml.includes('[^b]:'), 'no raw footnote marks left');
  assert.deepEqual([...xml.matchAll(/<w:jc w:val="(\w+)"\/>/g)].map((m) => m[1]).slice(0, 6), ['left', 'right', 'center', 'left', 'right', 'center']);
  assert.match(DOC_GUIDE, /~~crossed out~~/, 'the models are told they can use it');
  const id = part(buildDocx({ title: 'Catatan Belajar', content: 'Air adalah H~2~O dan ini catatan untuk kamu yang sedang belajar kimia di rumah.[^a]\n\n[^a]: Rumus air.' }).buffer, 'word/document.xml');
  assert.ok(id.includes('>Catatan<') && id.includes('Rumus air.'), 'the notes heading in the document’s own language (Indonesian)');
});

test('PowerPoint: bullets, cards and table cells keep their marks', () => {
  const deck = buildPptx({
    title: 'Check',
    slides: [
      { layout: 'bullets', variant: 'list', title: 'List', bullets: ['H~2~O and mc^2^', '~~gone~~ ++under++', '==marked== word', '**Bold** and *italic*', 'Fifth item'] },
      { layout: 'bullets', variant: 'cards', title: 'Cards', bullets: ['**Speed:** ~~slow~~ fast', 'A ==marked== word', 'Plain item', 'Fourth one'] },
      { layout: 'table', title: 'Table', columns: ['Name', 'Qty'], rows: [['~~old~~ new', '1'], ['H~2~O', '2']] },
    ],
  });
  const slide = (n) => slideRuns(part(deck.buffer, `ppt/slides/slide${n}.xml`));
  const list = slide(2); const cards = slide(3); const table = slide(4);
  const at = (runs, text) => runs.find((r) => r.text === text) || {};
  assert.match(at(list, '2').attrs, /baseline="-25000"/);
  assert.ok(list.some((r) => r.text === '2' && /baseline="30000"/.test(r.attrs)));
  assert.match(at(list, 'gone').attrs, /strike="sngStrike"/);
  assert.match(at(list, 'under').attrs, /u="sng"/);
  assert.match(at(list, 'marked').inner, /<a:highlight>/);
  assert.match(at(list, 'Bold').attrs, /b="1"/);
  assert.match(at(list, 'italic').attrs, /i="1"/);
  assert.match(at(cards, 'slow').attrs, /strike="sngStrike"/, 'a card’s detail keeps its marks');
  assert.ok(cards.some((r) => r.text === 'Speed'), 'and its label is split off as before');
  assert.match(at(table, 'old').attrs, /strike="sngStrike"/, 'a table cell keeps its marks');
  for (const runs of [list, cards, table]) assert.ok(!runs.some((r) => /~~|==|\+\+|\^\d\^/.test(r.text)), 'no raw marks on a slide');
});

test('Artifacts pane slides: tags, a table with aligned columns, footnotes, and nothing unsafe', () => {
  const html = miniMarkdown(`${SAMPLE}\n\n| A | B |\n|:-:|--:|\n| **x** | 1 |\n\n[l](https://x.org) [bad](javascript:alert(1)) <script>x</script>\n\n[^a]: Note A.\n[^b]: Note B.`);
  for (const tag of ['<sub>2</sub>', '<sup>2</sup>', '<s>old</s>', '<u>under</u>', '<mark>marked</mark>', '<small>fine print</small>', '<b>bold</b>']) assert.ok(html.includes(tag), tag);
  assert.match(html, /<th style="text-align:center">A<\/th><th style="text-align:right">B<\/th>/);
  assert.match(html, /<sup class="fn">1<\/sup>[\s\S]*<sup class="fn">2<\/sup>[\s\S]*<sup class="fn">1<\/sup>/);
  assert.match(html, /<ol class="fns"><li>Note A\.<\/li><li>Note B\.<\/li><\/ol>/);
  assert.match(html, /<a href="https:\/\/x\.org" target="_blank" rel="noopener">l<\/a>/);
  assert.doesNotMatch(html, /javascript:|<script>/);
});
