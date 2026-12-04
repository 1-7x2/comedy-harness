// Checks for lib/diff.js (run: node --test scripts/checks). Not packaged.
import test from 'node:test';
import assert from 'node:assert/strict';
import { lineDiff, unifiedDiff } from '../../lib/diff.js';

const replay = (ops) => ({ a: ops.filter((o) => o.op !== '+').map((o) => o.line), b: ops.filter((o) => o.op !== '-').map((o) => o.line) });

test('the edit script rebuilds both files, on random edits', () => {
  let seed = 3; const r = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  for (let run = 0; run < 400; run++) {
    const a = Array.from({ length: Math.floor(r() * 60) }, () => `l${Math.floor(r() * 12)}`);
    const b = [...a];
    const edits = Math.floor(r() * 6);
    for (let e = 0; e < edits; e++) {
      const at = Math.floor(r() * (b.length + 1));
      if (r() < 0.4 && b.length) b.splice(at, 1); else if (r() < 0.5) b.splice(at, 0, `n${Math.floor(r() * 9)}`); else if (b.length) b[Math.min(at, b.length - 1)] = `c${Math.floor(r() * 9)}`;
    }
    const ops = lineDiff(a, b);
    const back = replay(ops);
    assert.deepEqual(back.a, a, `run ${run}: old file`);
    assert.deepEqual(back.b, b, `run ${run}: new file`);
  }
});

test('the diff is minimal for a one-line change', () => {
  const a = Array.from({ length: 1000 }, (_, i) => `line ${i}`);
  const b = [...a]; b[500] = 'changed';
  const d = unifiedDiff(a.join('\n'), b.join('\n'), { name: 'big.js' });
  assert.equal(d.additions, 1); assert.equal(d.deletions, 1);
  assert.match(d.text, /^--- a\/big\.js\n\+\+\+ b\/big\.js\n@@ -498,7 \+498,7 @@\n line 497\n line 498\n line 499\n-line 500\n\+changed\n line 501/);
});

test('scattered changes in a big file stay exact and fast', () => {
  const a = Array.from({ length: 5000 }, (_, i) => `row ${i}`);
  const b = a.map((l, i) => (i % 500 === 7 ? `${l} edited` : l));
  const t0 = Date.now();
  const d = unifiedDiff(a.join('\n'), b.join('\n'));
  assert.ok(Date.now() - t0 < 1000, 'under a second');
  assert.equal(d.additions, 10); assert.equal(d.deletions, 10);
});

test('a total rewrite falls back to a correct (non-minimal) diff without running out of memory', () => {
  const a = Array.from({ length: 3000 }, (_, i) => `old ${i}`);
  const b = Array.from({ length: 3000 }, (_, i) => `new ${i}`);
  const ops = lineDiff(a, b);
  const back = replay(ops);
  assert.deepEqual(back.a, a); assert.deepEqual(back.b, b);
  const d = unifiedDiff(a.join('\n'), b.join('\n'), { maxLines: 50 });
  assert.ok(d.truncated); assert.equal(d.additions, 3000);
  assert.match(d.text, /diff cut off: 3000 added and 3000 removed/);
});

test('new file, deleted file, no change, CRLF', () => {
  assert.match(unifiedDiff('', 'a\nb\n').text, /@@ -0,0 \+1,2 @@\n\+a\n\+b/);
  assert.match(unifiedDiff('a\nb\n', '').text, /@@ -1,2 \+0,0 @@\n-a\n-b/);
  assert.equal(unifiedDiff('same\n', 'same\n').text, '');
  assert.equal(unifiedDiff('a\r\nb\r\n', 'a\nb\n').text, '', 'line endings alone are not a change');
});
