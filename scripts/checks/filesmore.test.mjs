// The Deliverables card (public/filesmore.js): what a turn changed in the project folder, the files the AI handed
// over marked, from the server's net turn diff.
import test from 'node:test';
import assert from 'node:assert/strict';
import { deliverablesOf, deliverablesHtml } from '../../public/filesmore.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const T = (s, ...a) => s.replace(/\{(\d+)\}/g, (_, i) => a[i]);
const ic = () => '';

test('deliverables: nothing changed gives no card', () => {
  assert.equal(deliverablesOf(null), null);
  assert.equal(deliverablesOf({ files: [] }), null);
  assert.equal(deliverablesHtml(null, { esc, T, ic }), '');
});

test('deliverables: handed-over files are marked (any slash or case) and listed first; totals from the summary', () => {
  const net = { turn: 'u1', summary: { files: 3, additions: 12, deletions: 4 }, files: [
    { path: 'C:\\p\\src\\a.js', relPath: 'src/a.js', status: 'modified', additions: 2, deletions: 4 },
    { path: 'C:\\p\\out\\report.md', relPath: 'out/report.md', status: 'added', additions: 10, deletions: 0 },
    { path: 'C:\\p\\logo.png', relPath: 'logo.png', status: 'added', binary: true },
  ] };
  const d = deliverablesOf(net, [{ path: 'c:/P/out/REPORT.md' }, 'C:\\elsewhere\\x.txt']);
  assert.equal(d.count, 3);
  assert.equal(d.additions, 12); assert.equal(d.deletions, 4);
  assert.deepEqual(d.files.map((f) => f.relPath), ['out/report.md', 'src/a.js', 'logo.png']);
  assert.equal(d.files[0].presented, true);
  assert.equal(d.files[2].binary, true);
  const html = deliverablesHtml(d, { esc, T, ic });
  assert.match(html, /3 file\(s\) changed in this turn/);
  assert.match(html, /Handed over/);
  assert.match(html, /data-dlv-view=""/, 'View changes opens every change of the turn');
  assert.ok(html.includes('data-dlv-view="src/a.js"'), 'each row opens its own file');
  assert.doesNotMatch(html, /data-dlv-undo/, 'Undo only on the latest turn, while nothing runs');
  assert.match(deliverablesHtml(d, { esc, T, ic, undo: true }), /data-dlv-undo/);
});

test('deliverables: at most 30 files kept, six shown, the rest counted', () => {
  const files = Array.from({ length: 40 }, (_, i) => ({ path: `/p/f${i}.txt`, relPath: `f${i}.txt`, status: 'modified', additions: 1, deletions: 0 }));
  const d = deliverablesOf({ files, summary: { additions: 40, deletions: 0 } });
  assert.equal(d.files.length, 30);
  assert.equal(d.count, 40);
  const html = deliverablesHtml(d, { esc, T, ic });
  assert.equal(html.match(/class="dlv-row"/g).length, 6);
  assert.match(html, /\+34 more/);
});

test('deliverables: names are escaped', () => {
  const d = deliverablesOf({ files: [{ path: '/p/<b>.txt', relPath: '<b>.txt', status: 'added', additions: 1 }], summary: {} });
  assert.doesNotMatch(deliverablesHtml(d, { esc, T, ic }), /<b>\.txt/);
});
