// What a PDF says about its letters, as browsers on a Mac and with variable fonts write it (lib/pdftext.js). The checks on macOS found it on 2027-01-02: every word of a
// slide stood on a line of its own.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import zlib from 'node:zlib';
import { closeRenderHost, printPage } from '../../lib/media/renderhost.js';
import { pdfParts } from '../../lib/pdftext.js';
import { findBrowser } from '../../lib/shot.js';

// A PDF of one page with one font. letters: code -> what the table in the file says it means (hex), widths by code, pieces: [x, codes]
function pdf({ letters, widths, pieces, size = 20, type = 'Type3', matrix = '[.00048828125 0 0 -.00048828125 0 0]' }) {
  const hex = (n) => n.toString(16).padStart(2, '0'); const codes = Object.keys(letters).map(Number); const first = Math.min(...codes); const last = Math.max(...codes);
  const cmap = `/CIDInit /ProcSet findresource begin 12 dict begin begincmap 1 begincodespacerange <00> <FF> endcodespacerange ${codes.length} beginbfchar\n${codes.map((c) => `<${hex(c)}> <${letters[c]}>`).join('\n')}\nendbfchar endcmap end end`;
  const text = `BT /F1 ${size} Tf 1 0 0 1 0 700 Tm\n${pieces.map(([x, c], i) => `${x - (i ? pieces[i - 1][0] : 0)} 0 Td <${c.map(hex).join('')}> Tj`).join('\n')}\nET`; const stream = (s) => `<< /Length ${s.length} >>\nstream\n${s}\nendstream`;
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>', stream(text), `<< /Type /Font /Subtype /${type} ${type === 'Type3' ? `/FontMatrix ${matrix} ` : ''}/FirstChar ${first} /LastChar ${last} /Widths [${Array.from({ length: last - first + 1 }, (_, i) => widths[first + i] ?? 0).join(' ')}] /ToUnicode 6 0 R >>`, stream(cmap)];
  return Buffer.from(`%PDF-1.4\n${objects.map((o, i) => `${i + 1} 0 obj\n${o}\nendobj\n`).join('')}trailer << /Root 1 0 R >>\n%%EOF`, 'latin1');
}
const read = (o) => pdfParts(pdf(o)).parts.map((p) => p.text).join('\n'); const u = (s) => [...s].map((c) => c.charCodeAt(0).toString(16).padStart(4, '0')).join('');
// A text, letter by letter, as a browser places a variable font. Every letter is half as wide as it is high, a space a quarter.
function typed(text, spaceSign, { unit = 2048, ...more } = {}) {
  const letters = {}; const widths = {}; const pieces = []; const code = new Map(); let x = 0; for (const ch of text) { if (!code.has(ch)) { const c = code.size + 1; code.set(ch, c); letters[c] = ch === ' ' ? spaceSign : u(ch); widths[c] = (ch === ' ' ? 0.25 : 0.5) * unit; } pieces.push([x, [code.get(ch)]]); x += (ch === ' ' ? 0.25 : 0.5) * 20; } return { letters, widths, pieces, ...more };
}

test('a space that the PDF calls a line break is a space: the words of a line stay together', () => {
  for (const sign of ['000d', '000a', '000b', '2028', '0085', '0009', '0020']) assert.equal(read(typed('What you need', sign)), 'What you need', sign);
  for (const sign of ['000d', '000a', '0009']) assert.equal(read(typed('2 / 2', sign, { unit: 1000, type: 'TrueType' })), '2 / 2', `${sign}, another kind of font`);
});

test('a tab stays one in a font that has a space, too, and a new line is where the next piece stands lower', () => {
  const t = typed('a b', '0020'); t.letters[9] = '0009'; t.widths[9] = 512; t.pieces.push([30, [9]], [35, [1]]); assert.equal(read(t), 'a b\ta');
  const two = pdf(typed('What you', '000d')).toString('latin1').replace('\nET', '\n-60 -24 Td <01> Tj\nET').replace(/\/Length \d+ >>\nstream\nBT/, '/Length 99999 >>\nstream\nBT'); assert.match(pdfParts(Buffer.from(two, 'latin1')).parts[0].text, /^What you\nW$/);
});

test('the widths of a variable font count in its own scale: words without a space between them don’t stick together', () => {
  const letters = { 1: u('F'), 2: u('r'), 3: u('2') }; const widths = { 1: 1024, 2: 1024, 3: 1024 }; // (half an em each, of 2048)
  assert.equal(read({ letters, widths, pieces: [[0, [1, 2]], [26, [3]]] }), 'Fr 2', 'a third of an em behind the word'); assert.equal(read({ letters, widths, pieces: [[0, [1, 2]], [48, [3]]] }), 'Fr\t2', 'the next column'); assert.equal(read({ letters, widths, pieces: [[0, [1]], [10, [2]]] }), 'Fr', 'the next letter');
  assert.equal(read({ letters, widths: { 1: 500, 2: 500, 3: 500 }, matrix: '[0.001 0 0 0.001 0 0]', pieces: [[0, [1, 2]], [26, [3]]] }), 'Fr 2', 'a scale of a thousandth'); assert.equal(read({ letters, widths: { 1: 500, 2: 500, 3: 500 }, type: 'TrueType', pieces: [[0, [1, 2]], [26, [3]]] }), 'Fr 2', 'every other font');
});

// What the file itself says about its letters, for the log: a system nobody here can look at tells it that way
function tables(buf) {
  const src = buf.toString('latin1'); const out = []; for (const m of src.matchAll(/\/Length (\d+)[^>]*>>\s*stream\r?\n/g)) { let d = buf.subarray(m.index + m[0].length, m.index + m[0].length + Number(m[1])); try { d = zlib.inflateSync(d); } catch { /* as it is */ } const t = d.toString('latin1'); if (/beginbf/.test(t)) out.push(t.replace(/^[\s\S]*?(?=\d+ beginbf)/, '').slice(0, 260)); else if (/\bBT\b/.test(t)) out.push(t.slice(0, 500)); } return out.slice(0, 8).join('\n---\n');
}
test('a page that the browser of this computer prints reads as it was written, in every font it may take', { timeout: 120000, skip: !findBrowser() && 'no browser to print with' }, async () => {
  const fonts = ['system-ui', 'Helvetica Neue', 'Helvetica', 'Arial', 'Avenir Next', 'Menlo', 'Segoe UI', 'Segoe UI Variable Text', 'Bahnschrift', 'Ubuntu', 'DejaVu Sans', 'Calibri', 'serif', 'monospace']; const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-pdf-fonts-')), 'page.html');
  try {
    fs.writeFileSync(file, `<!doctype html><meta charset="utf-8"><body style="font-size:20px">${fonts.map((n, i) => `<p style="font-family:${/[ A-Z]/.test(n) ? `'${n}'` : n}">What you need, number ${i + 1} / ${fonts.length}</p>`).join('')}`); const got = await printPage(pathToFileURL(file).href, { paper: {} }); const buf = Buffer.isBuffer(got) ? got : Buffer.from(got.pdf ?? got.data ?? got, 'base64'); const text = pdfParts(buf).parts.map((p) => p.text).join('\n');
    const lines = text.split('\n').filter(Boolean); assert.deepEqual(lines, fonts.map((_, i) => `What you need, number ${i + 1} / ${fonts.length}`), tables(buf));
  } finally { await closeRenderHost(); fs.rmSync(path.dirname(file), { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); }
});
