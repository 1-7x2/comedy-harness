// Round 6 bug sweep — lib/office/ (lang.js, xlsx.js, docx.js, pptx.js, edit.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { langTag, eaFont, isCjk, normDocLang, labels, longDate } from '../../lib/office/lang.js';
import { buildXlsx, pickSheetStyle } from '../../lib/office/xlsx.js';
import { buildDocx, pickDocStyle } from '../../lib/office/docx.js';
import { buildPptx, pickTheme, mix, parseNum } from '../../lib/office/pptx.js';
import { editKind, openPackage, listDocument, changeDocument } from '../../lib/office/edit.js';
import { unzip } from '../../lib/extract.js';
import { zip } from '../../lib/zip.js';

const ROOT = path.resolve(import.meta.dirname, '../..');
const readPart = (buf, name) => unzip(buf).get(name)?.().toString('utf8') || '';

test('office/lang: prototype keys never leak functions, and invalid dates do not throw', () => {
  for (const key of ['constructor', 'toString', '__proto__', 'valueOf']) {
    assert.equal(langTag(key), 'en-US', `langTag(${key})`);
    assert.equal(eaFont(key), '', `eaFont(${key})`);
    assert.equal(isCjk(key), false, `isCjk(${key})`);
    assert.equal(normDocLang(key), '', `normDocLang(${key})`);
    assert.equal(labels(key), labels('en'), `labels(${key})`);
  }
  assert.doesNotThrow(() => longDate('en', new Date('invalid')));
  assert.equal(longDate('en', new Date('invalid')), '');
});

test('office/xlsx: ISO dates keep their exact calendar date in timezones west of UTC', () => {
  const xlsxUrl = pathToFileURL(path.join(ROOT, 'lib/office/xlsx.js')).href;
  const extractUrl = pathToFileURL(path.join(ROOT, 'lib/extract.js')).href;
  const script = `
    import { buildXlsx } from ${JSON.stringify(xlsxUrl)};
    import { unzip } from ${JSON.stringify(extractUrl)};
    const out = buildXlsx({
      sheets: [{ name: 'Dates', columns: [{ name: 'Date', type: 'date' }], rows: [['2026-03-31']] }],
    });
    const xml = unzip(out.buffer).get('xl/worksheets/sheet1.xml')().toString('utf8');
    const m = /<c r="A2"[^>]*><v>([^<]+)<\\/v>/.exec(xml);
    process.stdout.write(m ? m[1] : 'MISSING');
  `;
  const serial = execFileSync(process.execPath, ['--input-type=module', '-e', script], {
    env: { ...process.env, TZ: 'EST5EDT' },
    encoding: 'utf8',
  }).trim();
  // 2026-03-31 UTC = 46112 (2026-03-30 would be 46111).
  assert.equal(serial, '46112');
});

test('office/xlsx: prototype keys, sheet quotes, currency backslash, Infinity numbers, and empty definedNames', () => {
  // Prototype keys in style/type and object rows
  assert.equal(pickSheetStyle('constructor').id, 'modern');
  assert.equal(pickSheetStyle('', 'toString').id, 'modern');
  const out = buildXlsx({
    style: 'constructor',
    currency: 'A\\',
    sheets: [{
      name: "'Budget'",
      columns: [{ name: 'Item' }, { name: 'toString' }, { name: 'Amount', type: 'currency' }],
      rows: [{ Item: 'Milk', Amount: '9'.repeat(400) }],
    }],
  });
  const wbXml = readPart(out.buffer, 'xl/workbook.xml');
  const sheetXml = readPart(out.buffer, 'xl/worksheets/sheet1.xml');
  const stylesXml = readPart(out.buffer, 'xl/styles.xml');
  assert.equal(out.style, 'Modern');
  assert.doesNotMatch(out.sheets[0].name, /^'|'$/, 'sheet name must not start or end with apostrophe');
  assert.doesNotMatch(sheetXml, /native code|function toString/, 'object rows must not read prototype keys');
  assert.doesNotMatch(sheetXml, /Infinity|NaN/, 'huge numeric strings must not write Infinity into XML');
  assert.doesNotMatch(stylesXml, /formatCode="[^"]*\\"/, 'backslash in currency must not escape closing quote');

  // Empty rows workbook must not emit invalid empty <definedNames></definedNames>
  const emptyRows = buildXlsx({
    sheets: [{ name: 'Empty', columns: ['A', 'B'], rows: [] }],
  });
  const emptyWb = readPart(emptyRows.buffer, 'xl/workbook.xml');
  assert.doesNotMatch(emptyWb, /<definedNames>\s*<\/definedNames>/, 'empty definedNames violates OOXML');
});

test('office/docx: prototype keys and 1-row / empty-column table alignment', () => {
  assert.equal(pickDocStyle('constructor').id, 'modern');
  assert.equal(pickDocStyle('', 'toString').id, 'modern');
  const out = buildDocx({
    title: 'Doc',
    type: 'toString',
    style: 'constructor',
    cover: true,
    content: '| Item | Notes |\n| --- | --- |\n',
  });
  const xml = readPart(out.buffer, 'word/document.xml');
  assert.doesNotMatch(xml, /NATIVE CODE|FUNCTION TOSTRING/, 'cover type must not read Object.prototype');
  // 1-row table with no data rows should left-align headers, not right-align them as numeric
  const aligns = [...xml.matchAll(/<w:jc w:val="(\w+)"\/>/g)].map((m) => m[1]);
  assert.deepEqual(aligns, ['left', 'left']);

  // Table with an all-empty column should also default to left alignment
  const out2 = buildDocx({
    title: 'Doc 2',
    cover: false,
    content: '| Item | Notes |\n| --- | --- |\n| Milk |  |\n| Bread |  |\n',
  });
  const xml2 = readPart(out2.buffer, 'word/document.xml');
  const aligns2 = [...xml2.matchAll(/<w:jc w:val="(\w+)"\/>/g)].map((m) => m[1]);
  assert.ok(aligns2.every((a) => a === 'left'), `expected all left alignments, got ${aligns2}`);
});

test('office/pptx: prototype keys, hex/mix clamping, parseNum Infinity, and zero-dim image safety', () => {
  assert.equal(pickTheme('constructor').id, 'comedy_noir');
  assert.equal(parseNum('9'.repeat(400)), 0);
  assert.equal(mix('000000', 'FFFFFF', 2), 'FFFFFF');
  assert.equal(mix('000000', 'FFFFFF', -1), '000000');
  assert.match(mix('#xyz', '112233', 0.5), /^[0-9A-F]{6}$/);

  // Zero-width PNG header must not emit NaN/Infinity in srcRect
  const badPng = Buffer.alloc(32);
  badPng.writeUInt32BE(0x89504e47, 0);
  badPng.writeUInt32BE(0, 16); // width 0
  badPng.writeUInt32BE(10, 20); // height 10
  const deck = buildPptx({
    title: 'Check',
    theme: 'constructor',
    slides: [
      { layout: 'image', title: 'Bad image', image: 'zero.png' },
      { layout: 'chart', title: 'Huge', chart: { type: 'column', categories: ['A'], series: [{ name: 'S', values: ['9'.repeat(400)] }] } },
    ],
  }, { 'zero.png': badPng });
  for (let i = 1; i <= deck.slides.length; i++) {
    const xml = readPart(deck.buffer, `ppt/slides/slide${i}.xml`);
    assert.doesNotMatch(xml, /NaN|Infinity|undefined/, `slide ${i}`);
  }
  assert.doesNotThrow(() => buildPptx({ title: 'Null images', slides: [{ layout: 'title', title: 'Hi' }] }, null));
});

test('office/edit: empty find with paragraph number rejects immediately instead of hanging in infinite loop', () => {
  const editUrl = pathToFileURL(path.join(ROOT, 'lib/office/edit.js')).href;
  const docxUrl = pathToFileURL(path.join(ROOT, 'lib/office/docx.js')).href;
  const script = `
    import { buildDocx } from ${JSON.stringify(docxUrl)};
    import { changeDocument } from ${JSON.stringify(editUrl)};
    const buf = buildDocx({ title: 'T', content: 'Hello world' }).buffer;
    try {
      changeDocument('docx', buf, [{ paragraph: 1, find: '', replace: 'x' }]);
      process.stdout.write('NO_ERROR');
    } catch (e) {
      process.stdout.write('ERR:' + e.message);
    }
  `;
  const out = execFileSync(process.execPath, ['--input-type=module', '-e', script], {
    timeout: 2000,
    encoding: 'utf8',
  });
  assert.match(out, /^ERR:.*find is empty/i);
});

test('office/edit: editKind prototype keys, unsupported ext errors, and openPackage.bytes after drop/missing', () => {
  assert.equal(editKind('constructor'), '');
  assert.equal(editKind('toString'), '');
  const docx = buildDocx({ title: 'T', content: 'Hi' }).buffer;
  assert.throws(() => listDocument('txt', docx), /Unsupported/i);
  assert.throws(() => changeDocument('txt', docx, []), /Unsupported/i);
  assert.throws(() => changeDocument('docx', docx, null), /array/i);

  const pkg = openPackage(docx);
  assert.equal(pkg.bytes('does/not/exist.xml'), undefined);
  pkg.drop('word/footer1.xml');
  assert.equal(pkg.bytes('word/footer1.xml'), undefined);
});

test('office/edit: Excel reversed range, row 0, grid bounds/empty grid, non-self-closing calcPr, invalid date', () => {
  const xlsx = buildXlsx({
    title: 'T',
    sheets: [{ name: 'One', columns: [{ name: 'A' }, { name: 'B' }], rows: [['x', 'y'], ['z', 'w']] }],
  }).buffer;

  // Row 0 must be rejected
  assert.throws(() => changeDocument('xlsx', xlsx, [{ cell: 'A0', value: 'bad' }]), /not a cell|outside/i);

  // Reversed range B3:A2 must normalize and write all 4 cells
  const rev = changeDocument('xlsx', xlsx, [{ cell: 'B3:A2', value: 'OK' }]);
  const revXml = readPart(rev.buffer, 'xl/worksheets/sheet1.xml');
  for (const ref of ['A2', 'B2', 'A3', 'B3']) {
    assert.match(revXml, new RegExp(`<c r="${ref}"[^>]*><is><t[^>]*>OK</t></is></c>`), `cell ${ref} written`);
  }

  // Empty grid and out-of-bounds grid must throw
  assert.throws(() => changeDocument('xlsx', xlsx, [{ cell: 'A2', value: [] }]), /empty/i);
  assert.throws(() => changeDocument('xlsx', xlsx, [{ cell: 'XFD1048576', value: [[1, 2]] }]), /outside/i);

  // Unsafe external formulas must be rejected
  assert.throws(() => changeDocument('xlsx', xlsx, [{ cell: 'A2', value: '=WEBSERVICE("https://example.com")' }]), /unsafe|external|formula/i);
  assert.throws(() => changeDocument('xlsx', xlsx, [{ cell: 'A2', formula: 'cmd|\'/C calc\'!A0' }]), /unsafe|external|formula/i);

  // Non-self-closing <calcPr></calcPr> still gets fullCalcOnLoad="1"
  const pkg = openPackage(xlsx);
  pkg.write('xl/workbook.xml', pkg.read('xl/workbook.xml').replace(/<calcPr\b[^>]*\/>/, '<calcPr calcId="191029"></calcPr>'));
  const edited = changeDocument('xlsx', pkg.save(), [{ cell: 'A2', value: 'Changed' }]);
  assert.match(readPart(edited.buffer, 'xl/workbook.xml'), /<calcPr[^>]*fullCalcOnLoad="1"[^>]*>/);
});

test('office/edit: slide delete+move_to live bounds and non-self-closing Relationship handling', () => {
  const deck = buildPptx({
    title: 'Deck',
    slides: [
      { layout: 'title', title: 'One' },
      { layout: 'bullets', title: 'Two', bullets: ['a', 'b'] },
      { layout: 'bullets', title: 'Three', bullets: ['c', 'd'] },
    ],
  }).buffer;

  // Deleting slide 1 leaves 2 slides; move_to: 3 must fail against live count (2), not original count (3)
  assert.throws(() => changeDocument('pptx', deck, [
    { slide: 1, delete: true },
    { slide: 2, move_to: 3 },
  ]), /1 to 2/);

  // Non-self-closing <Relationship ...></Relationship> in presentation.xml.rels must be removed on slide delete
  const pkg = openPackage(deck);
  pkg.write(
    'ppt/_rels/presentation.xml.rels',
    pkg.read('ppt/_rels/presentation.xml.rels').replace(/<Relationship\b([^>]*?)\/>/g, '<Relationship$1></Relationship>'),
  );
  const dropped = changeDocument('pptx', pkg.save(), [{ slide: 2, delete: true }]);
  const relsAfter = readPart(dropped.buffer, 'ppt/_rels/presentation.xml.rels');
  assert.doesNotMatch(relsAfter, /slides\/slide2\.xml/, 'deleted slide relationship must be removed even when not self-closing');

  // Corrupt table XML without <table tag must not TypeError on append
  const xpkg = openPackage(buildXlsx({
    title: 'T',
    sheets: [{ name: 'One', columns: ['A'], rows: [['x']] }],
  }).buffer);
  xpkg.write('xl/tables/table1.xml', '<broken/>');
  xpkg.write('xl/worksheets/_rels/sheet1.xml.rels', '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/table" Target="../tables/table1.xml"/></Relationships>');
  assert.doesNotThrow(() => changeDocument('xlsx', xpkg.save(), [{ row: ['y'] }]));
});
