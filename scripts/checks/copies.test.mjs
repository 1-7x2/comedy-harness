// Copies of old files (lib/oldcopies.js) and throwaway copies for testing (lib/testcopy.js), 2026-12-09.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { importantFile, wantsCopy, keepOldCopy, sweepOldCopies, createOldCopies, COPY_NOTE } from '../../lib/oldcopies.js';
import { makeTestCopy, listTestCopies, removeTestCopy, testCopyText } from '../../lib/testcopy.js';
import { reportFacts, missingCopies, copySentence } from '../../public/report.js';

const tmp = (n) => fs.mkdtempSync(path.join(os.tmpdir(), `ch-${n}-`));

test('important files: notes, documents, data and settings; code only outside Git', () => {
  for (const f of ['a/notes.md', 'Plan.docx', 'budget.xlsx', 'data.csv', 'settings.json', '.env', '.env.local', 'config.yaml', 'README', 'todo.txt', 'x.ipynb']) assert.ok(importantFile(f), f);
  for (const f of ['main.js', 'app.py', 'style.css', 'logo.png']) assert.ok(!importantFile(f), f);
  const repo = tmp('git'); fs.mkdirSync(path.join(repo, '.git'));
  fs.writeFileSync(path.join(repo, 'main.js'), 'x'); fs.writeFileSync(path.join(repo, 'notes.md'), '# n');
  const loose = tmp('loose'); fs.writeFileSync(path.join(loose, 'main.js'), 'x');
  assert.equal(wantsCopy(path.join(repo, 'main.js')), false, 'Git has the code');
  assert.equal(wantsCopy(path.join(repo, 'notes.md')), true, 'notes always');
  assert.equal(wantsCopy(path.join(loose, 'main.js')), true, 'nothing else could bring it back');
  assert.equal(wantsCopy(path.join(loose, 'missing.md')), false, 'a new file has nothing old');
  assert.equal(wantsCopy(path.join(loose, 'main.js'), { skip: [loose] }), false, 'skipped folders');
  const vault = tmp('vault'); fs.mkdirSync(path.join(vault, '.obsidian')); fs.mkdirSync(path.join(vault, '.git'));
  fs.writeFileSync(path.join(vault, 'idea.canvas'), '{}'); fs.writeFileSync(path.join(vault, 'script.js'), 'x');
  assert.equal(wantsCopy(path.join(vault, 'script.js')), true, 'everything in a vault');
});

test('keepOldCopy: Backups/<date>/<name>, a free name, and where it came from', async () => {
  const root = tmp('out');
  const when = new Date(2026, 11, 9, 14, 3);
  const a = await keepOldCopy('C:/proj/notes.md', Buffer.from('one'), { root, when });
  const b = await keepOldCopy('C:/other/notes.md', Buffer.from('two'), { root, when });
  assert.equal(a, path.join(root, 'Backups', '2026-12-09', 'notes.md'));
  assert.equal(b, path.join(root, 'Backups', '2026-12-09', 'notes (2).md'));
  assert.equal(fs.readFileSync(b, 'utf8'), 'two');
  const index = fs.readFileSync(path.join(root, 'Backups', '2026-12-09', 'Where these came from.txt'), 'utf8');
  assert.match(index, /14:03 {2}notes \(2\)\.md {2}<- {2}.*other.notes\.md/);
  assert.equal(COPY_NOTE(a), `A copy of the old file is at ${a} in case you want anything back.`);
});

test('sweepOldCopies removes days older than 30, keeps the rest', async () => {
  const root = tmp('sweep');
  for (const d of ['2026-10-01', '2026-11-20', '2026-12-09', 'not-a-date']) fs.mkdirSync(path.join(root, 'Backups', d), { recursive: true });
  const n = await sweepOldCopies(root, { now: new Date(2026, 11, 9).getTime() });
  assert.equal(n, 1);
  assert.deepEqual(fs.readdirSync(path.join(root, 'Backups')).sort(), ['2026-11-20', '2026-12-09', 'not-a-date']);
});

test('createOldCopies: one copy per file per turn, only when the file really changed, deleted files too', async () => {
  const root = tmp('oc'); const proj = tmp('proj');
  const f = path.join(proj, 'notes.md'); fs.writeFileSync(f, 'v1');
  const g = path.join(proj, 'same.md'); fs.writeFileSync(g, 'same');
  const oc = createOldCopies({ root });
  let p = await oc.before([f, g], 'chat/t1');
  fs.writeFileSync(f, 'v2');
  let kept = await oc.after(p, 'chat/t1');
  assert.equal(kept.length, 1, 'same.md did not change');
  assert.equal(fs.readFileSync(kept[0].copy, 'utf8'), 'v1');
  p = await oc.before([f], 'chat/t1');
  assert.equal(p.length, 0, 'the turn already has its copy (the state before its first change)');
  p = await oc.before([f], 'chat/t2');
  fs.rmSync(f);
  kept = await oc.after(p, 'chat/t2');
  assert.equal(fs.readFileSync(kept[0].copy, 'utf8'), 'v2', 'a deleted file is kept');
});

test('report: the copy sentences a reply leaves out are added', () => {
  const copy = 'C:\\Users\\me\\Documents\\Comedy Harness\\Backups\\2026-12-09\\notes.md';
  const f = reportFacts([{ name: 'edit_file', args: { path: 'notes.md' }, content: `Edited notes.md: 1 change.\n\n${copySentence(copy)}`, ok: true }]);
  assert.deepEqual(f.copies, [copy]);
  assert.deepEqual(missingCopies('I changed the title.', f), [copySentence(copy)]);
  assert.deepEqual(missingCopies(`Done. ${copySentence(copy)}`, f), []);
  assert.deepEqual(missingCopies(`Done. Copy at ${copy.replace(/\\/g, '\\\\')}`, f), [], 'a doubled backslash still counts');
});

test('throwaway copy: files as they are, links for dependencies, caches and .git left out, removed safely', async () => {
  const proj = tmp('tc-proj'); const scratch = tmp('tc-scratch');
  fs.mkdirSync(path.join(proj, 'src')); fs.writeFileSync(path.join(proj, 'src', 'app.js'), 'console.log(1)');
  fs.writeFileSync(path.join(proj, 'data.db'), 'real data');
  fs.mkdirSync(path.join(proj, 'node_modules', 'lib'), { recursive: true }); fs.writeFileSync(path.join(proj, 'node_modules', 'lib', 'index.js'), 'module');
  fs.mkdirSync(path.join(proj, '.git')); fs.writeFileSync(path.join(proj, '.git', 'HEAD'), 'ref');
  fs.mkdirSync(path.join(proj, '__pycache__')); fs.writeFileSync(path.join(proj, '__pycache__', 'x.pyc'), 'c');
  const r = await makeTestCopy(proj, scratch, { name: 'risky test' });
  assert.equal(path.dirname(r.path), path.join(scratch, 'throwaway'));
  assert.equal(fs.readFileSync(path.join(r.path, 'src', 'app.js'), 'utf8'), 'console.log(1)');
  assert.ok(!fs.existsSync(path.join(r.path, '.git')) && !fs.existsSync(path.join(r.path, '__pycache__')));
  assert.ok(fs.lstatSync(path.join(r.path, 'node_modules')).isSymbolicLink(), 'node_modules is a link (a junction on Windows)');
  assert.equal(fs.readFileSync(path.join(r.path, 'node_modules', 'lib', 'index.js'), 'utf8'), 'module');
  assert.ok(fs.existsSync(r.data) && r.data.endsWith('-data'));
  assert.deepEqual(r.links, ['node_modules']);
  // what the test does to the copy stays there
  fs.writeFileSync(path.join(r.path, 'data.db'), 'wiped');
  assert.equal(fs.readFileSync(path.join(proj, 'data.db'), 'utf8'), 'real data');
  const r2 = await makeTestCopy(proj, scratch, { name: 'risky test', link: false });
  assert.ok(r2.path.endsWith('-2') && !fs.lstatSync(path.join(r2.path, 'node_modules')).isSymbolicLink(), 'link: false copies it');
  assert.equal((await listTestCopies(scratch)).length, 2);
  const text = testCopyText(r, { platform: 'win32' });
  assert.match(text, /throwaway copy/); assert.ok(text.includes(r.path) && text.includes(r.data));
  assert.deepEqual((await removeTestCopy(scratch, '*')).sort(), ['risky-test', 'risky-test-2']);
  assert.equal(fs.readFileSync(path.join(proj, 'node_modules', 'lib', 'index.js'), 'utf8'), 'module', 'the real node_modules is untouched');
  assert.equal((await listTestCopies(scratch)).length, 0);
  await assert.rejects(makeTestCopy(path.join(proj, 'src', 'app.js'), scratch), /is a file/);
  await assert.rejects(makeTestCopy(scratch, path.join(scratch, 'inner')), /inside that folder/);
});
