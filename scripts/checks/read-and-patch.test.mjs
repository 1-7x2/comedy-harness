// What the tools read is really what is there, and what they change keeps its form: Excel, Word, PowerPoint and
// LibreOffice files with their cells, sheets and pages (lib/extract.js, lib/docread.js), text files in older formats
// (lib/textfile.js), a long file and a long command with their end (lib/readlines.js, lib/cmdoutput.js), patches that move
// files (lib/patch.js), and pages and files from the web (lib/webread.js).
// Run: node --test scripts/checks/read-and-patch.test.mjs. Not packaged.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { zip } from '../../lib/zip.js';
import { extractText } from '../../lib/extract.js';
import { pageList } from '../../lib/docread.js';
import { decodeText, encodeLike } from '../../lib/textfile.js';
import { clipEnds, createByteOutput, createOutput, textDecoder } from '../../lib/cmdoutput.js';
import { numberedLines } from '../../lib/readlines.js';
import { buildXlsx } from '../../lib/office/xlsx.js';
import { buildDocx } from '../../lib/office/docx.js';
import { buildPptx } from '../../lib/office/pptx.js';
import { pageText } from '../../lib/webread.js';
import { startServer } from './fixtures/app-server.mjs';

const app = await startServer('read'); const { srv, ws, ctx, text, file, has } = app; after(() => app.stop());
const T = async (name, args, c = ctx()) => text(await srv.tools[name](args, ws, c));
const bytes = (made) => made.buffer; // (what the app's own builders give: { buffer, … })
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'; const BOOK = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
// An Excel file as Excel writes it: shared texts, an empty cell that only has a colour, more than nine sheets.
function excel(sheets) {
  const strings = []; const s = (t) => { const i = strings.indexOf(t); return i >= 0 ? i : strings.push(t) - 1; };
  const xml = sheets.map(([, rows]) => `${X}<worksheet ${BOOK}><sheetData>${rows.map((r, y) => `<row r="${y + 1}">${r.map((v, x) => { const at = `${String.fromCharCode(65 + x)}${y + 1}`; return v === null ? `<c r="${at}" s="4"/>` : typeof v === 'number' ? `<c r="${at}"><v>${v}</v></c>` : `<c r="${at}" t="s"><v>${s(v)}</v></c>`; }).join('')}</row>`).join('')}</sheetData></worksheet>`);
  return zip([
    { name: '[Content_Types].xml', data: `${X}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>` },
    { name: 'xl/workbook.xml', data: `${X}<workbook ${BOOK}><sheets>${sheets.map(([n], i) => `<sheet name="${n}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>` },
    { name: 'xl/_rels/workbook.xml.rels', data: `${X}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}</Relationships>` },
    { name: 'xl/sharedStrings.xml', data: `${X}<sst ${BOOK}>${strings.map((t) => `<si><t>${t}</t></si>`).join('')}</sst>` },
    ...xml.map((data, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, data })),
  ]);
}

test('Excel: every cell in its own column with its text, the sheets by name and in order', async () => {
  file('book.xlsx', excel([['Cities', [['City', 'Note', 'People'], ['Paris', null, 4], ['Rome', 'warm', 5]]], ...Array.from({ length: 11 }, (_, i) => [`Part ${i + 2}`, [[`only ${i + 2}`]]])]));
  const t = await T('read_file', { path: 'book.xlsx' }); const row = t.split('\n').find((l) => /Paris/.test(l));
  assert.deepEqual(row.split(/\t|\s\|\s/).map((x) => x.trim()).filter((x, i, a) => x || i < a.length - 1).slice(-3), ['Paris', '', '4'], row);
  assert.match(t, /12 sheets: Cities, Part 2, Part 3, .*Part 12/); assert.ok(t.indexOf('only 2') < t.indexOf('only 10') && t.indexOf('only 10') < t.indexOf('only 12'));
  const one = await T('read_file', { path: 'book.xlsx', sheet: 'part 7' }); assert.match(one, /only 7/); assert.doesNotMatch(one, /Paris|only 8/);
  await assert.rejects(T('read_file', { path: 'book.xlsx', sheet: 'Nope' }), /No sheet "Nope".*Cities, Part 2/);
  file('own.xlsx', bytes(buildXlsx({ title: 'T', sheets: [{ name: 'One', columns: [{ name: 'City' }, { name: 'Count', type: 'integer' }], rows: [['Oslo', 3]] }] }))); assert.match(await T('read_file', { path: 'own.xlsx' }), /Oslo.*3/, 'the ones the app makes itself');
});

test('Word: a row of a table stays one row. PowerPoint: one slide. LibreOffice sheets and slides', async () => {
  file('a.docx', bytes(buildDocx({ title: 'Report', content: '# Intro\n\nHello there.\n\n| City | People |\n|---|---|\n| Paris | 2 |\n| Rome | 3 |' })));
  const w = await T('read_file', { path: 'a.docx' }); assert.match(w, /Hello there\./); assert.match(w, /Paris[^\n]*2/); assert.match(w, /Rome[^\n]*3/);
  file('a.pptx', bytes(buildPptx({ title: 'Deck', slides: [{ title: 'First', bullets: ['one'] }, { title: 'Second', bullets: ['two'] }] })));
  const p = await T('read_file', { path: 'a.pptx', pages: '2' }); assert.doesNotMatch(p, /Second[\s\S]*First/); assert.match(p, /slide/i);
  const cell = (v, n = 1) => `<table:table-cell${n > 1 ? ` table:number-columns-repeated="${n}"` : ''}>${v ? `<text:p>${v}</text:p>` : ''}</table:table-cell>`;
const row = (cells, more = '') => `<table:table-row${more}>${cells}</table:table-row>`; const body = (kind, xml) => zip([{ name: 'content.xml', data: `${X}<office:document-content><office:body><office:${kind}>${xml}</office:${kind}></office:body></office:document-content>` }]);
  const o = await extractText('x.ods', body('spreadsheet', `<table:table table:name="Plan"><table:table-header-rows>${row(cell('Day') + cell('', 2) + cell('Who'))}</table:table-header-rows><table:table-row-group>${row(cell('Monday') + cell('', 2) + cell('Ann'), ' table:number-rows-repeated="2"')}</table:table-row-group></table:table><table:table table:name="Two">${row(cell('x'))}</table:table>`));
  assert.match(o, /Sheet "Plan" \(1 of 2/); assert.match(o, /Sheet "Two" \(2 of 2/); assert.deepEqual(o.split('\n').filter((l) => /Monday/.test(l)), ['2\tMonday\t\t\tAnn', '3\tMonday\t\t\tAnn']);
  const page = (n, xml, notes = '') => `<draw:page draw:name="p${n}"><draw:frame><draw:text-box><text:p>${xml}</text:p></draw:text-box></draw:frame>${notes}</draw:page>`;
  const s = await extractText('x.odp', body('presentation', page(1, 'One', '<presentation:notes><draw:page-thumbnail draw:page-number="1"/><draw:frame><draw:text-box><text:p>say hi</text:p></draw:text-box></draw:frame></presentation:notes>') + page(2, 'Two'))); assert.match(s, /Slide 1 ---\nOne\nsay hi/); assert.match(s, /Slide 2 ---\nTwo/); assert.doesNotMatch(s, /Slide 3/);
});

test('which pages: one, a range, several, from there to the end', () => {
  assert.deepEqual(pageList('2-4', 9), [2, 3, 4]); assert.deepEqual(pageList('1, 4-6', 5), [1, 4, 5]); assert.deepEqual(pageList('8-', 9), [8, 9]); assert.deepEqual(pageList(3, 9), [3]); assert.equal(pageList('', 9), null); assert.deepEqual(pageList(99, 9), []); assert.throws(() => pageList('two', 9), /not a page/);
});

test('older text formats are read right, and an edit keeps the format', async () => {
  const win = Buffer.from('caf\xe9 one\r\nM\xfcnchen two\r\n', 'latin1'); file('old.txt', win);
  assert.match(await T('read_file', { path: 'old.txt' }), /café one/); const c = ctx(); await T('read_file', { path: 'old.txt' }, c); await T('edit_file', { path: 'old.txt', old_string: 'two', new_string: 'drei' }, c);
  assert.ok(fs.readFileSync(file('old.txt')).equals(Buffer.from('caf\xe9 one\r\nM\xfcnchen drei\r\n', 'latin1')));
  const u16 = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('Привет\r\nworld\r\n', 'utf16le')]); file('ps.txt', u16); assert.match(await T('read_file', { path: 'ps.txt' }), /Привет/);
  await T('edit_file', { path: 'ps.txt', old_string: 'world', new_string: 'мир' }, c); assert.ok(fs.readFileSync(file('ps.txt')).equals(Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('Привет\r\nмир\r\n', 'utf16le')])));
  const bom = Buffer.from('\ufeff{"a":1}\n'); file('bom.json', bom); await T('edit_file', { path: 'bom.json', old_string: '{"a":1}', new_string: '{"a":2}' }, c); assert.ok(fs.readFileSync(file('bom.json')).equals(Buffer.from('\ufeff{"a":2}\n')));
  const ru = Buffer.from([0xcf, 0xf0, 0xe8, 0xe2, 0xe5, 0xf2, 0x20, 0xec, 0xe8, 0xf0]); assert.equal(decodeText(ru).text, 'Привет мир'); assert.ok(encodeLike('Привет мир', decodeText(ru)).equals(ru));
  assert.throws(() => encodeLike('漢字', decodeText(win)), /has no "漢", "字"/); assert.equal(decodeText(Buffer.from([1, 0, 2, 0, 0, 0])), null);
});

test('a file that is no text says which tool can do something with it', async () => {
  const db = new DatabaseSync(file('x.db')); db.exec('create table t(a)'); db.close(); file('p.png', PNG); file('s.mp3', Buffer.from([0xff, 0xfb, 0, 0, 0, 1])); file('z.zip', zip([{ name: 'a', data: 'b' }]));
  for (const [f, re] of [['x.db', /read_database/], ['p.png', /look_at_image/], ['s.mp3', /edit_media/], ['z.zip', /tar -tf/]]) { const t = await T('read_file', { path: f }).catch((e) => e.message); assert.match(t, re, f); }
});

test('a long file ends at a whole line and says where to go on', async () => {
  file('long.txt', Array.from({ length: 1500 }, (_, i) => `${i + 1} ${'x'.repeat(100)}`).join('\n'));
  const t = await T('read_file', { path: 'long.txt' }); const m = /this ends at line ([\d,]+), read on with offset (\d+)/.exec(t); assert.ok(m, t.slice(-200)); assert.equal(Number(m[2]), Number(m[1].replace(/,/g, '')) + 1);
  assert.match(await T('read_file', { path: 'long.txt', offset: Number(m[2]) }), new RegExp(`${m[2]} x`)); assert.equal(numberedLines('a\nb').all, true); assert.match(numberedLines('a\nb', { offset: 9 }).text, /nothing at line 9/);
});

test('a long command keeps its beginning and its end, and letters that arrive in two pieces stay whole', async () => {
  file('print.mjs', 'for (let i = 1; i <= 9000; i++) console.log(`line ${i} ${"y".repeat(40)}`); console.log("3 tests failed"); process.exitCode = 1;\n');
  const t = await T('run_command', { command: 'node print.mjs' }); assert.match(t, /line 1 y/); assert.match(t, /3 tests failed/); assert.match(t, /\[?exit code 1\]?/);
  const kept = /(?:saved|full output|whole output)[^\n]*?([A-Za-z]:\\[^\s"')]+|\/[^\s"')]+)/i.exec(t); if (kept) assert.match(fs.readFileSync(kept[1].replace(/[.,]$/, ''), 'utf8'), /line 5000 y/);
  const d = textDecoder(); const b = Buffer.from('日本語'); assert.equal(d(b.subarray(0, 4)) + d(b.subarray(4)), '日本語');
  const o = createOutput({ max: 20 }); for (let i = 0; i < 30; i++) o.add('ab'); o.add('END'); assert.match(o.text(), /^ab.*characters in the middle not kept.*END$/s); assert.match(o.recent(3), /END/);
  const y = createByteOutput(12); for (const x of ['日本語日本語', '終わり']) y.add(Buffer.from(x)); assert.doesNotMatch(y.buffer().toString('utf8'), /\ufffd/); assert.match(clipEnds('a'.repeat(50) + 'Z', 20), /31 characters not shown here[^]*Z$/);
});

test('a command runs in the folder that was asked for', async () => {
  file('sub/here.txt', 'x'); const t = await T('run_command', { command: 'node -e "console.log(require(\'fs\').readdirSync(\'.\').join())"', cwd: 'sub' }); assert.match(t, /here\.txt/); assert.doesNotMatch(t, /book\.xlsx/);
  await assert.rejects(async () => { const r = await T('run_command', { command: 'node -v', cwd: 'not-there' }); if (/not-there/.test(r)) throw new Error(r); }, /not-there/);
});

test('a patch: a move is a real move, never over another file, all or nothing', async () => {
  const pic = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0xff, 0xfe, 1, 2]); file('pic.png', pic); file('one.txt', 'one\n'); file('two.txt', 'two\n');
  await T('apply_patch', { patch: '*** Begin Patch\n*** Update File: pic.png\n*** Move to: art/pic.png\n*** End Patch' }); assert.ok(fs.readFileSync(file('art/pic.png')).equals(pic)); assert.equal(has('pic.png'), false);
  await assert.rejects(T('apply_patch', { patch: '*** Begin Patch\n*** Update File: one.txt\n*** Move to: two.txt\n*** End Patch' }), /two\.txt/); assert.equal(fs.readFileSync(file('two.txt'), 'utf8'), 'two\n');
  await assert.rejects(T('apply_patch', { patch: '*** Begin Patch\n*** Add File: new.txt\n+hi\n*** Update File: gone.txt\n@@\n-a\n+b\n*** End Patch' }), /does not exist.*Nothing in the patch was applied/s); assert.equal(has('new.txt'), false);
  await T('apply_patch', { patch: '*** Begin Patch\n*** Update File: one.txt\n*** Move to: moved/one.txt\n@@\n-one\n+eins\n*** End Patch' }); assert.equal(fs.readFileSync(file('moved/one.txt'), 'utf8'), 'eins\n');
  await T('apply_patch', { patch: '--- a/two.txt\n+++ b/two.txt\n@@ -1 +1 @@\n-two\n+zwei\n' }); assert.equal(fs.readFileSync(file('two.txt'), 'utf8'), 'zwei\n');
});

test('more than ten calls at once all run', async () => {
  for (let i = 1; i <= 13; i++) file(`many/${i}.txt`, `text ${i}\n`);
  const t = await T('batch_tools', { calls: Array.from({ length: 13 }, (_, i) => ({ name: 'read_file', args: { path: `many/${i + 1}.txt` } })) }); for (let i = 1; i <= 13; i++) assert.match(t, new RegExp(`text ${i}\\b`));
});

test('a guide is not replaced without being asked to', async () => {
  const make = (more) => T('create_skill', { name: 'my-guide', description: 'How we do it here', instructions: 'Step one.', content: 'Step one.', body: 'Step one.', ...more });
  await make(); await assert.rejects(async () => { const r = await make(); if (/taken|already|replace/i.test(r)) throw new Error(r); }, /taken|already/i); await make({ replace: true });
});

test('a task: the newest lines, older ones on request, and a wait ends when the task has', async () => {
  file('task.mjs', 'for (let i = 1; i <= 3000; i++) console.log(`row ${i} ${"z".repeat(20)}`); console.log("the end"); process.exitCode = 3;\n'); const c = ctx();
  const id = /task[_ ]?(?:id)?[^\w]*([\w-]+)/i.exec(await T('manage_task', { action: 'start', command: 'node task.mjs' }, c))[1]; for (let i = 0; i < 80 && /\[running\]/.test(await T('manage_task', { action: 'status', task_id: id }, c)); i++) await new Promise((r) => setTimeout(r, 250));
  const now = await T('manage_task', { action: 'status', task_id: id }, c); assert.match(now, /the end/); assert.doesNotMatch(now, /row 1 z/);
  const at = Date.now(); const m = await T('monitor', { task_id: id, until: 'never this', timeout_seconds: 60 }, c); assert.match(m, /the task has ended/); assert.ok(Date.now() - at < 20000);
});

test('from the web: a PDF and an Excel file as text, a page in its own alphabet, a picture with the right tool, a limit', async () => {
  assert.equal(pageText(Buffer.from([0xcf, 0xf0, 0xe8]), 'text/html; charset=windows-1251'), 'При'); assert.equal(pageText(Buffer.from('<meta charset="koi8-r">\xf0', 'latin1')), '<meta charset="koi8-r">П');
  const book = excel([['S', [['Berlin', 7]]]]);
  const web = http.createServer((q, a) => {
    if (q.url === '/ru') { a.setHeader('content-type', 'text/html; charset=windows-1251'); return a.end(Buffer.concat([Buffer.from('<html><body><p>'), Buffer.from([0xcf, 0xf0, 0xe8, 0xe2, 0xe5, 0xf2]), Buffer.from('</p></body></html>')])); }
    if (q.url === '/book.xlsx') { a.setHeader('content-type', 'application/octet-stream'); return a.end(book); }
    if (q.url === '/p.png') { a.setHeader('content-type', 'image/png'); return a.end(PNG); }
    a.setHeader('content-type', 'text/plain'); return a.end('ok');
  }); await new Promise((r) => web.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${web.address().port}`;
  try {
    const get = (u) => T('web_fetch', { url: `${base}${u}` }).catch((e) => `ERROR ${e.message}`);
    assert.match(await get('/ru'), /Привет/); assert.match(await get('/book.xlsx'), /Berlin.*7/); const p = await get('/p.png'); assert.match(p, /picture/); assert.match(p, /look_at_image/); assert.doesNotMatch(p, /IHDR/);
  } finally { web.close(); web.closeAllConnections?.(); }
});
