// Formulas that models write into an Excel file (roadmap item T91 found it, 2027-01-02). One that Excel can't read makes it refuse the WHOLE file:
// "=B{row}*C{row}", "=IF(A1>1;2;3)" and "=ROUND(A2)" did, and the user had a spreadsheet that doesn't open. What Excel takes and refuses was asked
// of Excel 16 itself (lib/sheetfunctions.js), and so were the lists here.
import assert from 'node:assert/strict';
import test from 'node:test';
import { changeDocument } from '../../lib/office/edit.js';
import { buildXlsx } from '../../lib/office/xlsx.js';
import { unzip } from '../../lib/extract.js';
import { fileFormula, filled, readable } from '../../lib/sheetformulas.js';

const sheet = (buf, n = 1) => String(unzip(buf).get(`xl/worksheets/sheet${n}.xml`)()).replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const formulas = (buf, n = 1) => Object.fromEntries([...sheet(buf, n).matchAll(/<c r="([A-Z]+\d+)"[^>]*><f>([\s\S]*?)<\/f>/g)].map((m) => [m[1], m[2]]));
const shown = (buf, n = 1) => Object.fromEntries([...sheet(buf, n).matchAll(/<c r="([A-Z]+\d+)"[^>]*><is><t[^>]*>([\s\S]*?)<\/t>/g)].map((m) => [m[1], m[2]]));

test('1. it reads what Excel reads, and refuses what Excel refuses the whole file for', () => {
  const fine = ['A2*B2', 'SUM(A2:A3)', 'SUM(A:A)', "'My Costs'!B2*2", 'VLOOKUP("x",\'My Costs\'!$A$1:$B$9,2,FALSE)', 'SUMPRODUCT((A2:A9=1)*B2:B9)', 'SUM({1,2;3,4})', 'INDEX(A1:B2,,1)', '50%*A2', '-A2^2', '"a"&"b"', '#N/A', 'SUM(A2:INDEX(A:A,3))', 'IFERROR(A2/0,"")', 'SUM(,)', '@A2', '1.5E+3*A2', 'TRUE', '$A2', 'A2+-B2', '--A2', '"it""s"', 'IF(A2>1,,2)', 'NOSUCH(1)', 'SUM(One!A2:One!A3)', 'SUM(A2:A3)%', 'SUM(1:1)', 'COUNTIF(A2:A9,">1")', 'COUNTIF(IF(A2,A2,A3),1)', 'SUM((A2:A3,B2))', 'A2=B2=C2', 'NOW()', 'PI()*A2^2', 'RANK(A2,$A$2:$A$9)', 'Table1[[#This Row],[Price]]*2', '.5', 'LOG10(A2)', 'ROW()', 'SUMIFS(C2:C9,A2:A9,"x",B2:B9,">1")', '_xlfn.LET(_xlpm.x,5,_xlpm.x+1)', '_xlfn.LET(_xlpm.x,5,_xlpm.y,2,_xlpm.x+_xlpm.y)', 'Table1[[#This Row],[Price]:[Count]]', 'SUM(_xlfn.MAP(A2:A3,_xlfn.LAMBDA(_xlpm.x,_xlpm.x*2)))'];
  const broken = ['B{row}*C{row}', 'IF(A2>1;2;3)', '(A2+B2', 'A2+', 'A2="x', 'SUM()', 'ROUND(A2)', 'ROUND(A2,1,2,3)', 'A2#', 'A2=<B2', 'A2><B2', 'RC[-1]*2', 'R2C1', '1 2', 'AVERAGE(A2:A3', 'A2)', '=A2', '€5', '5€', '$5', 'A2*$5', '10k', 'B2 * 1.19 €', '{=SUM(A2:A3)}', 'A2 == B2', 'A2 != B2', 'COUNTIF(LEFT(A2:A9,3),"abc")', 'SUMIF(MONTH(A2:A9),1,B2:B9)', 'COUNTIF("x",A2:A9)', 'COUNTIFS(A2:A9,1,B2:B9)', 'IF(A2)', 'NOW(1)', 'RANK(A2,{1,2,3})', 'SUBTOTAL(9,A2*1)', 'A2""', '2A2', 'SUM(A2:A9)B2', '()', '$A$2:$B', 'Sheet1!', '!A2', '2(3)', '1,5', '', '[@[Unit Price]]*2', 'Table1[@[Price]:[Count]]', 'LET(5,x,x+1)'];
  for (const f of fine) assert.equal(readable(f), true, `Excel takes ${f}`); for (const f of broken) assert.equal(readable(f), false, `Excel refuses ${f}`);
  assert.equal(readable('('.repeat(5000)), false, 'nothing hangs or breaks on nonsense'); assert.equal(readable(`A2${'+A2'.repeat(3000)}`), false, 'longer than Excel allows');
});

test('2. what models write is put right where the meaning is clear', () => {
  const column = (n) => ({ price: 'B', quantity: 'C', q1: 'D', row: 'E' })[n.toLowerCase()] || ''; const is = (f, o, want) => assert.equal(fileFormula(f, { column, ...o }), want, `${f} ${JSON.stringify(o)}`);
  is('=B{row}*C{row}', { row: 7, each: true }, 'B7*C7'); is('=B[row]*2', { row: 4, each: true }, 'B4*2'); is('= [Price] * [Quantity]', { row: 4, moved: 2 }, 'B4 * C4'); is('=[Q1]*2', { row: 4, moved: 2 }, 'D4*2');
  is('=IF(A2>1;"a;b";"x")', {}, 'IF(A2>1,"a;b","x")'); is('={1;2}', {}, '{1;2}'); is('=“a”&B2', {}, '"a"&B2'); is('＝SUM（B2：B4）', {}, 'SUM(B2:B4)'); is('=SUM(A2\u00a0+B2)', {}, 'SUM(A2 +B2)'); is('=B2×C2÷2−1', {}, 'B2*C2/2-1'); is('=A2=="x"', {}, 'A2="x"'); is('=A2!=3', {}, 'A2<>3'); is('==A2', {}, 'A2'); is('= (A2', {}, '');
  is('=SUM(My Costs!B2:B4)', { sheets: ['My Costs', 'One'] }, "SUM('My Costs'!B2:B4)"); is("=SUM('My Costs'!B2:B4)", { sheets: ['My Costs'] }, "SUM('My Costs'!B2:B4)");
  is('=XLOOKUP(A2,B:B,C:C)', {}, '_xlfn.XLOOKUP(A2,B:B,C:C)'); is('=_xlfn.XLOOKUP(A2,B:B,C:C)', {}, '_xlfn.XLOOKUP(A2,B:B,C:C)'); is('=SUM(filter(A2:A9,B2:B9>1))', {}, 'SUM(_xlfn._xlws.FILTER(A2:A9,B2:B9>1))'); is('=ROUND(STDEV.S(A2:A9),2)', {}, 'ROUND(_xlfn.STDEV.S(A2:A9),2)'); is('="XLOOKUP(x)"&A2', {}, '"XLOOKUP(x)"&A2');
});

test('3. written once for a whole column, it means each row’s own cells', () => {
  const is = (f, o, want) => assert.equal(fileFormula(f, { each: true, ...o }), want, `${f} ${JSON.stringify(o)}`);
  is('=B2*C2', { row: 7 }, 'B7*C7'); is('=B3*C3', { row: 7, moved: 1 }, 'B7*C7'); is('=C2-C1', { row: 5 }, 'C5-C4'); is('=D1+B2-C2', { row: 6 }, 'D5+B6-C6'); is('=SUM(B2:D2)', { row: 7 }, 'SUM(B7:D7)'); is('=SUM(B$2:B2)', { row: 7 }, 'SUM(B$2:B7)'); is('=B2/SUM(B$2:B$9)', { row: 7, moved: 1 }, 'B7/SUM(B$3:B$10)'); is('=B2/SUM(B2:B9)', { row: 7, moved: 1 }, 'B7/SUM(B3:B10)'); is('=$B$2*C2', { row: 6, moved: 1 }, '$B$3*C6'); is('="B2 stays"&B2', { row: 9 }, '"B2 stays"&B9'); is('=ROUND(LOG10(A2),1)', { row: 4 }, 'ROUND(LOG10(A4),1)'); is('=TODAY()', { row: 4 }, 'TODAY()');
  assert.equal(filled('=B2*$C$1+D$3&"A1"', 3, 1), '=C5*$C$1+E$3&"A1"'); assert.equal(filled('=LOG10(Z9)', 1, 1), '=LOG10(AA10)'); assert.equal(filled('=B2', 0, 0), '=B2');
});

const rows = [['Flour', 2.5, 4, ''], ['Oven', 350, 1, ''], ['Salt', 0.5, 3, '']]; const cols = (formula) => [{ name: 'Item' }, { name: 'Price', type: 'number' }, { name: 'Count', type: 'number' }, { name: 'Sum', type: 'number', formula }];
test('4. a spreadsheet: every formula in it can be read, a title above the table is counted, and what can’t be read is a text the model hears of', () => {
  for (const f of ['=B{row}*C{row}', '=B2*C2', '= [Price] * [Count]']) assert.deepEqual(formulas(buildXlsx({ title: 'x', sheets: [{ name: 'One', columns: cols(f), rows, totals: false }] }).buffer), { D2: f.includes('[') ? 'B2 * C2' : 'B2*C2', D3: f.includes('[') ? 'B3 * C3' : 'B3*C3', D4: f.includes('[') ? 'B4 * C4' : 'B4*C4' }, f);
  const titled = buildXlsx({ title: 'x', style: 'executive', sheets: [{ name: 'One', subtitle: 'a line', columns: cols('=B2*C2'), rows: [...rows, ['All', '', '=SUM(C2:C4)', '=SUM(D2:D4)']], totals: false }, { name: 'My Two', columns: [{ name: 'What' }, { name: 'Value', type: 'number' }], rows: [['sum', '=SUM(One!D2:D4)'], ['twice', '=B2*2'], ['own', '=SUM(My Two!B2:B3)']], totals: false }] }).buffer;
  assert.deepEqual(formulas(titled), { D4: 'B4*C4', D5: 'B5*C5', D6: 'B6*C6', C7: 'SUM(C4:C6)', D7: 'SUM(D4:D6)' }); assert.deepEqual(formulas(titled, 2), { B3: 'SUM(One!D4:D6)', B4: 'B3*2', B5: "SUM('My Two'!B3:B4)" }, 'the other sheet means the same cells');
  const knows = buildXlsx({ title: 'x', style: 'technical', sheets: [{ name: 'One', columns: [{ name: 'A', type: 'number' }, { name: 'B', type: 'number' }, { name: 'C', type: 'number' }], rows: [[1, 2, '=A3*B3'], [3, 4, '=A4*B4']], totals: false }] }).buffer; assert.deepEqual(formulas(knows), { C3: 'A3*B3', C4: 'A4*B4' }, 'who counted the title already is not corrected');
  const bad = buildXlsx({ title: 'x', sheets: [{ name: 'One', columns: cols('=ROUND(B2)'), rows, totals: false }] }); assert.deepEqual(formulas(bad.buffer), {}); assert.equal(shown(bad.buffer).D3, '=ROUND(B2)', 'its own words, not the number in it'); assert.deepEqual(bad.unread, [{ sheet: 'One', cell: 'D2', formula: '=ROUND(B2)', unsafe: false }]);
  const unsafe = buildXlsx({ title: 'x', sheets: [{ name: 'One', columns: cols('=WEBSERVICE("http://x/1")'), rows, totals: false }] }); assert.deepEqual(formulas(unsafe.buffer), {}); assert.equal(unsafe.unread[0].unsafe, true);
});

test('5. changing a file: a formula Excel can’t read is refused before anything is written, and one for several cells is filled down', () => {
  const buf = buildXlsx({ title: 'x', sheets: [{ name: 'One', columns: cols('=B2*C2'), rows, totals: false }] }).buffer;
  const r = changeDocument('xlsx', buf, [{ cell: 'F2:F4', formula: '=B2*2' }, { cell: 'G2:H2', value: '=B2+$C2' }, { cell: 'I2', value: '=IFS(B2>1;"dear";TRUE;"cheap")' }, { row: ['Yeast', 1, 2, '=B{row}*C{row}'] }]); const f = formulas(r.buffer);
  assert.deepEqual([f.F2, f.F3, f.F4, f.G2, f.H2, f.I2, f.D5], ['B2*2', 'B3*2', 'B4*2', 'B2+$C2', 'C2+$C2', '_xlfn.IFS(B2>1,"dear",TRUE,"cheap")', 'B5*C5']);
  for (const bad of ['=ROUND(B2)', '=SUM(B2:B4', '=COUNTIF(LEFT(A2:A4,1),"F")']) assert.throws(() => changeDocument('xlsx', buf, [{ cell: 'F2', value: 1 }, { cell: 'F3', value: bad }]), (e) => /Excel can't read the formula/.test(e.message) && e.message.includes(bad) && /nothing was changed/.test(e.message));
});

test('6. names a formula gives to something itself, and the cell of this row as people type it (asked of Excel: without the mark it refuses the file)', () => {
  const column = (n) => ({ price: 'B', 'unit price': 'D' })[n.toLowerCase()] || null; const is = (f, o, want) => assert.equal(fileFormula(f, o), want, f);
  is('=LET(x,5,x+1)', {}, '_xlfn.LET(_xlpm.x,5,_xlpm.x+1)'); is('=LET(total;SUM(B2:B9);n;COUNT(B2:B9);total/n)', {}, '_xlfn.LET(_xlpm.total,SUM(B2:B9),_xlpm.n,COUNT(B2:B9),_xlpm.total/_xlpm.n)'); is('=LET(Tax, 0.19, "Tax "&Tax*B2)', {}, '_xlfn.LET(_xlpm.Tax, 0.19, "Tax "&_xlpm.Tax*B2)'); is('=_xlfn.LET(_xlpm.x,5,_xlpm.x+1)', {}, '_xlfn.LET(_xlpm.x,5,_xlpm.x+1)'); is('=SUM(MAP(A2:A9,LAMBDA(x,x*2)))', {}, 'SUM(_xlfn.MAP(A2:A9,_xlfn.LAMBDA(_xlpm.x,_xlpm.x*2)))'); is('=LET(x,5)', {}, '');
  for (const f of ['=[@Price]*2', '=Sales[@Price]*2', '=Sales[[#This Row],[Price]]*2', '=[Price]*2']) is(f, { column, row: 7 }, 'B7*2'); is('=[@[Unit Price]]*2', { column, row: 7 }, 'D7*2'); is('="[Prise]"&[Price]', { column, row: 7 }, '"[Prise]"&B7'); for (const f of ['=[Prise]*2', '=[@Prise]*2', '=SUM(Sales[Price])']) is(f, { column, row: 7 }, '');
  is('=Sales[@Price]*2', {}, 'Sales[[#This Row],[Price]]*2'); is('=Sales[@[Unit Price]]*2', {}, 'Sales[[#This Row],[Unit Price]]*2'); is('=SUM(Sales[Price])', {}, 'SUM(Sales[Price])'); is('=[@Price]*2', {}, '');
  const made = (f, name = 'Price') => buildXlsx({ title: 'x', sheets: [{ name: 'One', columns: [{ name: 'Item' }, { name, type: 'number' }, { name: 'Count', type: 'number' }, { name: 'Sum', type: 'number', formula: f }], rows: [['Flour', 2.5, 4, '']], totals: false }] });
  assert.equal(formulas(made('=[Price]*[Count]', 'Price (EUR)').buffer).D2, 'B2*C2', 'a short name, when only one can be meant'); const no = made('=[Prise]*[Count]'); assert.deepEqual(formulas(no.buffer), {}); assert.equal(no.unread[0].formula, '=[Prise]*[Count]', 'a column that isn’t there is said, not #REF! in every row'); assert.equal(made('=[Price]*2', 'Price net, price gross').unread.length, 0);
});

test('7. changing a file: a formula that uses its own cell is refused, with the letters of the columns (qwen3.5:4b wrote "=C2*D2" into D2, 2027-01-02)', () => {
  const buf = buildXlsx({ title: 'x', sheets: [{ name: 'One', columns: ['Name', 'Price', 'Count', 'Total'], rows: [['Flour', 2, 3, ''], ['Sugar', 1, 4, '']], totals: false }] }).buffer;
  assert.throws(() => changeDocument('xlsx', buf, [{ cell: 'D2', value: '=C2*D2' }]), /"=C2\*D2" in D2 uses D2 itself, so Excel can't work it out\. The columns: A = Name, B = Price, C = Count, D = Total\./); assert.throws(() => changeDocument('xlsx', buf, [{ cell: 'D4', value: '=SUM(D2:D4)' }]), /uses D4 itself/);
  const f = formulas(changeDocument('xlsx', buf, [{ cell: 'D2:D3', value: '=B2*C2' }, { cell: 'D4', value: '=SUM(D2:D3)' }, { cell: 'E2', value: '=ROW(E2)' }, { cell: 'E3', value: '=ROWS(E1:E3)' }]).buffer); assert.deepEqual([f.D2, f.D3, f.D4, f.E3], ['B2*C2', 'B3*C3', 'SUM(D2:D3)', 'ROWS(E1:E3)']);
});
