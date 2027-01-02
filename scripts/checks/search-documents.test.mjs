// search_files looks inside PDF, Word, Excel and PowerPoint files, too (roadmap item T72): "which of my documents is about the warranty?"
// found nothing, because they were skipped as no text. A hit says its page, slide or sheet, and the second search is fast.
// Run: node --test scripts/checks/search-documents.test.mjs
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { buildDocx } from '../../lib/office/docx.js';
import { buildPptx } from '../../lib/office/pptx.js';
import { buildXlsx } from '../../lib/office/xlsx.js';
import { configureDocs, searchDocuments } from '../../lib/searchdocs.js';
import { searchHere } from '../../lib/searchfiles.js';
import { rgPath } from '../../lib/workcheck.js';

const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'ch-docs-'))); after(() => { try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch { /* in use */ } });
const data = path.join(tmp, 'data'); configureDocs(data); const root = path.join(tmp, 'papers'); const put = (rel, buf) => { const f = path.join(root, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, buf); return f; };
const office = (make, spec) => Object.values(make(spec)).find((v) => Buffer.isBuffer(v));
// A PDF with one line of text on each page
function pdf(pages) {
  const objs = [null, '<</Type/Catalog/Pages 2 0 R>>', '']; const kids = []; for (const t of pages) { const body = zlib.deflateSync(Buffer.from(`BT /F1 12 Tf 72 700 Td (${t.replace(/[()\\]/g, '\\$&')}) Tj ET`, 'latin1')); objs.push({ body }, `<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Contents ${objs.length} 0 R/Resources<</Font<</F1 3 0 R>>>>>>`); kids.push(`${objs.length - 1} 0 R`); } objs[2] = `<</Type/Pages/Count ${pages.length}/Kids[${kids.join(' ')}]>>`;
  const all = [...objs]; const font = '<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>'; all.push(font); const fontNo = all.length - 1; const parts = [Buffer.from('%PDF-1.4\n')]; const at = []; let pos = parts[0].length;
  for (let i = 1; i < all.length; i++) { const o = all[i]; const b = typeof o === 'string' ? Buffer.from(`${i} 0 obj\n${o.replace('/F1 3 0 R', `/F1 ${fontNo} 0 R`)}\nendobj\n`) : Buffer.concat([Buffer.from(`${i} 0 obj\n<</Length ${o.body.length}/Filter/FlateDecode>>\nstream\n`), o.body, Buffer.from('\nendstream\nendobj\n')]); at[i] = pos; pos += b.length; parts.push(b); }
  parts.push(Buffer.from(`xref\n0 ${all.length}\n0000000000 65535 f \n${at.slice(1).map((n) => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<</Size ${all.length}/Root 1 0 R>>\nstartxref\n${pos}\n%%EOF`)); return Buffer.concat(parts);
}
put('bills/kettle.pdf', pdf(['Invoice 4711 for one kettle', 'The warranty lasts 24 months', 'Thank you'])); put('bills/old/notes.txt', 'warranty card is in the drawer\n'); put('Käse & mehr/plan.docx', office(buildDocx, { title: 'Plan', content: '# Plan\n\nAsk about the warranty before Friday.\n' })); put('talk.pptx', office(buildPptx, { title: 'Talk', slides: [{ title: 'Hello', bullets: ['one'] }, { title: 'Costs', bullets: ['A warranty of 24 months'] }] })); put('sums.xlsx', office(buildXlsx, { sheets: [{ name: 'Costs 2026', rows: [['What', 'Until'], ['warranty kettle', 2028]] }] })); put('broken.pdf', '%PDF-1.4 this is none'); put('~$plan.docx', 'x'); put('node_modules/x/readme.pdf', pdf(['warranty'])); put('scan.pdf', pdf(['']));
const rg = rgPath() || ''; const both = rg ? [rg, ''] : [''];

test('a word is found in every kind of document, with its page, slide or sheet', async () => {
  for (const bin of both) {
    const r = await searchHere(root, { pattern: 'warranty' }, { rg: bin }); const where = bin ? 'ripgrep' : 'built in';
    for (const re of [/^bills\/old\/notes\.txt:1: warranty card/m, /^bills\/kettle\.pdf:page 2: The warranty lasts 24 months$/m, /^Käse & mehr\/plan\.docx:text: Ask about the warranty before Friday\.$/m, /^talk\.pptx:slide \d+: .*warranty of 24 months/m, /^sums\.xlsx:sheet "Costs 2026": .*warranty kettle/m, /Looked inside \d documents/, /No text in (?:broken\.pdf, scan\.pdf|scan\.pdf, broken\.pdf): scanned pages/]) assert.match(r, re, `${where}\n${r}`); assert.doesNotMatch(r, /^(?:node_modules|~\$)/m);
  }
});

test('the other ways to ask: one file, file names only, counts, a pattern of files, and the next hits', async () => {
  const ask = (a) => searchHere(root, a, { rg }); assert.match(await searchHere(path.join(root, 'bills/kettle.pdf'), { pattern: 'kettle' }), /^kettle\.pdf:page 1: Invoice 4711 for one kettle/); assert.match(await searchHere(path.join(root, 'bills/kettle.pdf'), { pattern: 'zebra' }), /^No matches for \/zebra\//); const files = await ask({ pattern: 'warranty', output: 'files' }); for (const f of ['bills/kettle.pdf', 'talk.pptx', 'sums.xlsx', 'bills/old/notes.txt']) assert.ok(files.split('\n').includes(f), files);
  assert.match(await ask({ pattern: 'warranty', output: 'count' }), /^bills\/kettle\.pdf: 1$/m); const only = await ask({ pattern: 'warranty', glob: '*.pdf' }); assert.match(only, /kettle\.pdf:page 2/); assert.doesNotMatch(only, /docx|notes\.txt/); assert.doesNotMatch(await ask({ pattern: 'warranty', glob: '*.txt' }), /kettle|Looked inside/, 'no document is opened for that'); assert.match(await ask({ pattern: '24 (months|weeks)', case_sensitive: true }), /kettle\.pdf:page 2/); assert.match(await ask({ pattern: 'warranty', limit: 1, offset: 1 }), /:/); assert.match(await ask({ pattern: 'WARRANTY', case_sensitive: true }), /^No matches/);
});

test('what was read is remembered until the file changes, and a search that runs out of time says so', async () => {
  const store = path.join(data, 'doc-text'); const had = fs.readdirSync(store).length; assert.ok(had >= 5, `${had}`); const f = put('fresh.pdf', pdf(['alpha'])); const one = [{ rel: 'fresh.pdf', full: f }]; const look = async (re, more = {}) => { const got = []; const r = await searchDocuments(one, re, { hit: (...a) => { got.push(a.join('|')); }, ...more }); return { got, ...r }; };
  assert.deepEqual((await look(/alpha/)).got, ['fresh.pdf|page 1|alpha']); const kept = fs.readdirSync(store).filter((x) => !x.endsWith('.tmp')); assert.equal(kept.length, had + 1); assert.deepEqual((await look(/alpha/, { ms: -1 })).got, ['fresh.pdf|page 1|alpha'], 'without reading it again'); fs.writeFileSync(f, pdf(['beta beta'])); const later = new Date(Date.now() + 5000); fs.utimesSync(f, later, later); const none = await look(/beta/, { ms: -1 }); assert.deepEqual(none.got, []); assert.match(none.note, /1 more document was not read yet: search once more/); assert.deepEqual((await look(/beta/)).got, ['fresh.pdf|page 1|beta beta']); assert.deepEqual((await look(/alpha/)).got, []);
  for (const x of fs.readdirSync(store)) fs.writeFileSync(path.join(store, x), 'damaged'); assert.deepEqual((await look(/beta/)).got, ['fresh.pdf|page 1|beta beta']); configureDocs(''); assert.deepEqual((await look(/beta/)).got, ['fresh.pdf|page 1|beta beta'], 'and without a place to remember it'); configureDocs(data); let n = 0; await searchDocuments([{ rel: 'a', full: path.join(root, 'bills/kettle.pdf') }, { rel: 'b', full: f }], /./, { hit: () => { n++; return n < 2; } }); assert.equal(n, 2, 'it stops when there is enough');
});
