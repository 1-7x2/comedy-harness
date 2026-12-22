// Parts that were made quicker give the same as before: the closest lines after an edit that didn't match, the built-in
// search, the smaller picture for colours, and the version a Git checkout says without asking Git at every start.
// Run: node --test scripts/checks.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync, execFileSync } from 'node:child_process';
import { closestRegion } from '../../lib/edit.js';
import { searchHere, countHits, wordsOf } from '../../lib/searchfiles.js';
import { nearestResize } from '../../lib/vision/image.js';
import { rankFiles } from '../../lib/repomap.js';
import { gitVersion, appVersion, checkoutState } from '../../lib/selfupdate.js';

const ROOT = path.join(import.meta.dirname, '..', '..'); const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-speedups-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
let seed = 1222; const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; }; const int = (a, b) => a + Math.floor(rnd() * (b - a + 1)); const pick = (l) => l[int(0, l.length - 1)];

test('the closest lines of a failed edit are the same as when every line is compared with every line', () => {
  // The plain way: each pair of letters of each line counted, each place in the file added up.
  const clean = (s) => s.replace(/[‘’‚‛′]/g, "'").replace(/[“”„‟″]/g, '"').replace(/[‐-―−]/g, '-').replace(/[\u00a0\u2002-\u200a\u202f\u205f\u3000]/g, ' ').replace(/…/g, '...').trim().replace(/\s+/g, ' ').toLowerCase();
  const pairs = (s) => { const t = clean(s); const m = new Map(); for (let i = 0; i < t.length - 1; i++) m.set(t.slice(i, i + 2), (m.get(t.slice(i, i + 2)) || 0) + 1); return { t, m, n: Math.max(0, t.length - 1) }; };
  const like = (a, b) => { if (a.t === b.t) return 1; if (!a.n || !b.n) return 0; let both = 0; for (const [g, c] of a.m) both += Math.min(c, b.m.get(g) || 0); return (2 * both) / (a.n + b.n); };
  const plain = (text, old) => {
    const file = text.replace(/\r\n/g, '\n').split('\n'); const pat = old.split('\n'); while (pat.length && !pat[0].trim()) pat.shift(); while (pat.length && !pat.at(-1).trim()) pat.pop(); if (!pat.length) return null;
    const f = file.map(pairs); const p = pat.map(pairs); const L = Math.min(pat.length, file.length); let best = null;
    for (let i = 0; i + L <= file.length; i++) { let sum = 0; for (let k = 0; k < L; k++) sum += like(f[i + k], p[k]); if (!best || sum / pat.length > best.score) best = { start: i + 1, end: i + L, score: sum / pat.length }; }
    if (!best || best.score < 0.35) return null; const k = pat.slice(0, L).findIndex((l, j) => l !== file[best.start - 1 + j]); if (k >= 0) best.firstDiff = { line: best.start + k, file: file[best.start - 1 + k], yours: pat[k] }; return best;
  };
  const code = fs.readFileSync(path.join(ROOT, 'lib', 'edit.js'), 'utf8').replace(/\r\n/g, '\n').split('\n').slice(0, 160); const odd = ['Σίσυφος ΣΑΣ', 'İstanbul ıI', '“quotes” – ‘x’…', 'a\u00a0b\u2003c', '\t\ttab\tin  side', '😀😀 emoji', '', ' ', 'a', '}', 'A', 'ﬁ ŉ ß']; let found = 0;
  for (let n = 0; n < 150; n++) {
    const real = n % 3; const line = () => (rnd() < 0.5 ? pick(odd) : Array.from({ length: int(0, 12) }, () => pick(['a', 'b', 'Ab', ' ', '  ', 'é', '(', ')', '"', '”', 'Σ', '\t'])).join('')); const at = int(0, 140);
    const text = (real ? code : Array.from({ length: int(0, 40) }, line)).join(n % 2 ? '\r\n' : '\n'); const old = (real ? code.slice(at, at + int(1, 14)).map((l) => (rnd() < 0.2 ? l.replace(/\w+/, pick(['foo', 'BAR', ''])) : rnd() < 0.1 ? pick(odd) : rnd() < 0.2 ? l.trim() : l)) : Array.from({ length: int(1, 12) }, line)).join('\n');
    const want = plain(text, old); assert.deepEqual(closestRegion(text, old), want, JSON.stringify(old)); if (want) found++;
  }
  assert.ok(found > 80, `${found} of 150 had something alike`);
});

test('the search only leaves out a file that can’t have a match', () => {
  assert.deepEqual(wordsOf('foo'), ['foo']); assert.deepEqual(wordsOf('colou?r'), ['colo']); assert.deepEqual(wordsOf('import .* from'), ['import ']); assert.deepEqual(wordsOf('(^|[^\\w$])name($|[^\\w$])'), ['name']); assert.deepEqual(wordsOf('foo|bar\\.js'), ['foo', 'bar.js']); assert.deepEqual(wordsOf('ab{0}cd{2,}ef'), ['cd']);
  for (const x of ['', '.*', '(foo)', 'a', 'foo|', 'foo|\\w+', '\\u0041bcd', '\\x41bcd', '[foo]', 'a*b*c*', '^$', '(a)\\1foo']) assert.equal(wordsOf(new RegExp(x).source), null, x);
  // Random patterns on random lines: whatever matches has one of the words.
  const LET = 'aAbBc_1 .-(é"'; const atom = (d) => pick([() => pick([...LET]).replace(/[.()]/g, '\\$&'), () => pick([...'abcAB']), () => pick([...'abcAB']), () => pick(['\\w', '\\s', '\\d', '\\b', '.', '^', '$', '\\W', '\\B', '\\t', '\\/', '\\-']), () => pick(['[abc]', '[^a]', '[\\]b]', '[^\\w]', '[(|)]', '[]', '[^]']), () => (d > 2 ? 'a' : `(${pick(['', '?:', '?=', '?!', '?<=', '?<!', '?<n>'])}${pattern(d + 1)})`), () => pick(['{', 'a{2', '\\e'])])();
  function pattern(d = 0) { let s = ''; for (let n = int(1, d ? 3 : 7); n > 0; n--) { const a = atom(d); s += a + (/^(\^|\$|\\b|\\B|\(\?[<=!])/.test(a) || rnd() > 0.3 ? '' : pick(['*', '+', '?', '*?', '+?', '??', '{0}', '{0,2}', '{1}', '{2}', '{1,}', '{0,}?', '{1,2}?'])); } return rnd() < 0.2 ? `${s}|${rnd() < 0.9 ? pattern(d + 1) : ''}` : s; }
  let hits = 0;
  for (let n = 0; n < 20000; n++) {
    let re; try { re = new RegExp(pattern(), n % 2 ? 'i' : ''); } catch { continue; } const words = wordsOf(re.source); if (!words) continue;
    for (let k = 0; k < 12; k++) { const line = Array.from({ length: int(0, 14) }, () => pick([...LET, 'a', 'b', 'c', 'A', '\t'])).join(''); if (re.test(line)) { hits++; assert.ok(words.some((w) => (re.flags ? line.toUpperCase().includes(w.toUpperCase()) : line.includes(w))), `${re} (${words}) in ${JSON.stringify(line)}`); } }
  }
  assert.ok(hits > 300, `${hits} matches`);
});

test('the built-in search reads files ahead, but answers in order and counts the same', async () => {
  const dir = path.join(tmp, 'project'); const files = [];
  for (const d of ['a', 'a/deep', 'b', 'b/node_modules', 'c', '.']) { fs.mkdirSync(path.join(dir, d), { recursive: true }); for (let i = 0; i < 9; i++) { const f = path.posix.join(d, `f${i}.js`); fs.writeFileSync(path.join(dir, f), `// file ${f}\n${i % 2 ? 'const needle = 1;\n'.repeat(i) : 'nothing\n'}`); if (!f.includes('node_modules') && i % 2) files.push([f.replace(/^\.\//, ''), i]); } }
  fs.writeFileSync(path.join(dir, 'picture.js'), Buffer.from([1, 0, 2, 110, 101, 101])); fs.writeFileSync(path.join(dir, 'package-lock.json'), 'needle');
  const want = files.sort((a, b) => { const x = a[0].split('/'); const y = b[0].split('/'); for (let i = 0; ; i++) if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1; }); // each folder by name, files and folders mixed
  assert.deepEqual([...await countHits(dir, { pattern: 'NEEDLE' })], want);
  const text = await searchHere(dir, { pattern: 'needle = \\d', output: 'files' }); assert.deepEqual(text.split('\n').slice(1, -1), want.map((f) => f[0])); assert.match(text, /Skipped: folders node_modules; 1 binary; 1 generated/);
  const lines = await searchHere(dir, { pattern: 'needle', limit: 3, offset: 2 }); assert.deepEqual(lines.split('\n').slice(0, 3), want.flatMap(([f, n]) => Array.from({ length: n }, (_, i) => `${f}:${i + 2}: const needle = 1;`)).slice(2, 5));
  assert.match(await searchHere(dir, { pattern: 'needle', case_sensitive: true, context: 1, glob: 'a/f1.js' }), /^a\/f1\.js-1- \/\/ file a\/f1\.js\na\/f1\.js:2: const needle = 1;/); assert.match(await searchHere(dir, { pattern: 'NEEDLE', case_sensitive: true }), /^No matches/);
  // A minified file: one endless line. "a.*b" without a b used to take more than 30 seconds in it.
  fs.writeFileSync(path.join(dir, 'c', 'mini.js'), `${'var a=1,aa=2;'.repeat(60000)}\nPromise\n`); const from = Date.now();
  assert.match(await searchHere(path.join(dir, 'c'), { pattern: 'a.*Promise' }), /^No matches/); assert.match(await searchHere(path.join(dir, 'c', 'mini.js'), { pattern: 'a.*Promise' }), /^No matches/); assert.ok(Date.now() - from < 10_000, `${Date.now() - from} ms`);
});

test('a picture made smaller without mixing has the pixels it always had, wherever its data lies in memory', () => {
  for (const [w, h, dw, dh] of [[7, 5, 3, 2], [40, 30, 13, 29], [1, 1, 4, 3], [9, 9, 9, 9]]) for (const off of [0, 1]) {
    const data = new Uint8ClampedArray(new ArrayBuffer(w * h * 4 + off), off); for (let i = 0; i < data.length; i++) data[i] = int(0, 255);
    const out = nearestResize({ w, h, data }, dw, dh); assert.deepEqual([out.w, out.h, out.data.length], [dw, dh, dw * dh * 4]);
    for (let y = 0; y < dh; y++) for (let x = 0; x < dw; x++) { const from = (Math.min(h - 1, Math.floor((y + 0.5) * h / dh)) * w + Math.min(w - 1, Math.floor((x + 0.5) * w / dw))) * 4; assert.deepEqual([...out.data.subarray((y * dw + x) * 4, (y * dw + x) * 4 + 4)], [...data.subarray(from, from + 4)]); }
  }
});

test('the project map: a name that is written in many files is an ordinary word, not a use', async () => {
  const dir = path.join(tmp, 'map'); fs.mkdirSync(dir); fs.writeFileSync(path.join(dir, 'core.go'), 'package x\nfunc rareThing() {}\nfunc commonWord() {}\n');
  for (let i = 0; i < 20; i++) fs.writeFileSync(path.join(dir, `f${i}.go`), `package x\nfunc own${i}() { ${i < 3 ? 'rareThing();' : ''} commonWord() }\n`);
  const core = (await rankFiles(dir)).find((f) => f.rel === 'core.go'); assert.equal(core.refs, 3); assert.deepEqual(core.defs.map((d) => d.name), ['rareThing', 'commonWord']);
});

test('the version of a Git checkout is remembered until the commit or the tags change', () => {
  const dir = path.join(tmp, 'checkout'); const cache = path.join(tmp, 'version.json'); fs.mkdirSync(dir); let asked = 0; const run = (...a) => { asked++; return execFileSync(...a); };
  const git = (...a) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', '-c', 'tag.gpgsign=false', ...a], { cwd: dir, encoding: 'utf8' }); const commit = (name) => { fs.writeFileSync(path.join(dir, name), name); git('add', '.'); return git('commit', '-q', '-m', name); };
  assert.equal(checkoutState(dir), '', 'not a checkout'); assert.equal(gitVersion(dir, { run, cache }), ''); if (git('init', '-q').status !== 0) return; // no Git here
  fs.writeFileSync(path.join(dir, 'package.json'), '{"version":"1.0.0"}'); commit('one'); git('tag', 'v1.0.5'); commit('two'); asked = 0; const version = () => gitVersion(dir, { run, cache });
  assert.deepEqual([version(), asked > 0], ['1.0.5', true]); asked = 0; assert.deepEqual([version(), version(), asked], ['1.0.5', '1.0.5', 0], 'the second start doesn’t ask');
  git('tag', 'v1.0.6'); assert.equal(version(), '1.0.6', 'a new tag'); assert.ok(asked > 0); asked = 0; assert.deepEqual([version(), asked], ['1.0.6', 0]);
  commit('three'); asked = 0; assert.deepEqual([version(), asked > 0], ['1.0.6', true], 'a new commit'); git('tag', 'v1.1.0'); assert.equal(version(), '1.1.0'); git('checkout', '-q', '-b', 'old', 'v1.0.6'); assert.equal(version(), '1.0.6', 'another branch'); git('pack-refs', '--all'); asked = 0; assert.equal(version(), '1.0.6', 'packed tags'); assert.ok(asked > 0);
  assert.equal(appVersion(dir, { cache }), '1.0.6'); fs.writeFileSync(cache, '{broken'); assert.equal(version(), '1.0.6', 'an unreadable file is written again'); asked = 0; version(); assert.equal(asked, 0);
  const other = path.join(tmp, 'other'); git('clone', '-q', dir, other); fs.writeFileSync(cache, JSON.stringify({ root: other, state: checkoutState(dir), version: '9.9.9' })); assert.equal(version(), '1.0.6', 'the answer for another folder doesn’t count');
});
