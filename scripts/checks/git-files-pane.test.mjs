// Git in the Files tab, on real repositories (2026-12-28). Throwing away the changes of app/[id]/page.js threw away those of
// app/i/page.js as well (Git reads [id] as a pattern); nothing worked for a file when the project is a folder inside a bigger
// repository; release/1.2 was called release/1; a part of a file with Windows line ends could not be staged; and a part of a big
// file could put broken letters into the commit.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as g from '../../lib/git.js';
import { branchChanges, branchFileDiff, filesDiff } from '../../lib/projectpanel.js';
import { asText } from '../../lib/cmdoutput.js';

const skip = spawnSync('git', ['--version']).status !== 0 && 'git is not on PATH'; const made = [];
after(() => { for (const d of made) try { fs.rmSync(d, { recursive: true, force: true, maxRetries: 5 }); } catch { /* in use */ } });
function repo(crlf = 'false') {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-gitpane-'))); made.push(dir); const run = (...a) => execFileSync('git', a, { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  run('init', '-q', '-b', 'main'); for (const [k, v] of [['user.name', 'x'], ['user.email', 'x@x.test'], ['core.autocrlf', crlf]]) run('config', k, v);
  const put = (p, t) => { const f = path.join(dir, p); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); }; return { dir, run, put, text: (p) => fs.readFileSync(path.join(dir, p), 'utf8'), has: (p) => fs.existsSync(path.join(dir, p)), save: (m = 'one') => { run('add', '-A'); run('commit', '-qm', m); } };
}

test('a name with [ ] in it is only that file, never another one that fits the pattern', { skip }, async () => {
  const r = repo(); r.put('app/[id]/p.js', '1\n'); r.put('app/i/p.js', '1\n'); r.save(); r.put('app/[id]/p.js', '2\n'); r.put('app/i/p.js', 'mine\n'); r.put('app/[id]/new.js', 'x'); r.put('app/d/new.js', 'mine');
  await g.stageFile(r.dir, 'app/[id]/p.js'); assert.deepEqual((await g.status(r.dir)).files.filter((f) => f.staged).map((f) => f.path), ['app/[id]/p.js']); await g.unstageFile(r.dir, 'app/[id]/p.js');
  await g.discardFile(r.dir, 'app/[id]/p.js'); await g.discardFile(r.dir, 'app/[id]/new.js', { untracked: true });
  assert.deepEqual([r.text('app/[id]/p.js'), r.has('app/[id]/new.js')], ['1\n', false]); assert.deepEqual([r.text('app/i/p.js'), r.text('app/d/new.js')], ['mine\n', 'mine'], 'the other files keep what was written into them');
});

test('a project that is a folder inside a repository: every action finds its file', { skip }, async () => {
  const r = repo(); r.put('pkg/a.txt', '1\n'); r.put('top.txt', '1\n'); r.save(); r.put('pkg/a.txt', '2\n'); r.put('pkg/new.txt', 'n\n'); const ws = path.join(r.dir, 'pkg');
  assert.deepEqual((await g.status(ws)).files.map((f) => f.path), ['pkg/a.txt', 'pkg/new.txt']); assert.equal((await g.fileDiff(ws, 'pkg/a.txt')).hunks.length, 1); assert.equal((await g.fileDiff(ws, 'pkg/new.txt', { untracked: true })).hunks.length, 1);
  await g.applyHunk(ws, 'pkg/a.txt', 0, 'stage'); assert.equal((await g.fileDiff(ws, 'pkg/a.txt', { staged: true })).hunks.length, 1); await g.unstageFile(ws, 'pkg/a.txt');
  assert.deepEqual((await branchChanges(ws)).files.map((f) => [f.path, f.add]), [['pkg/a.txt', 1], ['pkg/new.txt', 1]]); assert.equal((await branchFileDiff(ws, 'pkg/a.txt')).hunks.length, 1); assert.equal((await branchFileDiff(ws, 'pkg/new.txt', { untracked: true })).hunks.length, 1);
  const both = await filesDiff(ws, ['pkg/a.txt', 'pkg/new.txt']); assert.match(both, /\+2/); assert.match(both, /\+n/);
  await g.commitFiles(ws, ['pkg/new.txt'], 'new'); assert.deepEqual((await g.status(ws)).files.map((f) => f.path), ['pkg/a.txt']); await g.discardFile(ws, 'pkg/a.txt'); assert.equal(r.text('pkg/a.txt'), '1\n');
});

test('a branch with a dot in its name, what it follows and how far it is ahead', { skip }, async () => {
  const r = repo(); r.put('a', '1'); r.save(); r.run('checkout', '-q', '-b', 'release/1.2'); const o = repo(); o.run('config', 'receive.denyCurrentBranch', 'ignore'); r.run('remote', 'add', 'origin', o.dir); r.run('push', '-q', '-u', 'origin', 'release/1.2'); r.put('b', '2'); r.save('two');
  const s = await g.status(r.dir); assert.deepEqual([s.branch, s.upstream, s.ahead, s.behind], ['release/1.2', 'origin/release/1.2', 1, 0]);
  const n = await g.status(repo().dir); assert.equal(n.branch, 'main', 'before the first commit'); r.run('checkout', '-q', '--detach'); assert.equal((await g.status(r.dir)).branch, 'HEAD');
});

test('a part of a file with Windows line ends is staged, unstaged and thrown away, and the rest stays as it was', { skip }, async () => {
  const lines = (m = {}) => `${Array.from({ length: 40 }, (_, i) => m[i] || `line ${i}`).join('\r\n')}\r\n`;
  for (const crlf of ['false', 'true']) {
    const r = repo(crlf); r.put('w.txt', lines()); r.save(); r.put('w.txt', lines({ 2: 'first', 30: 'second' })); assert.equal((await g.fileDiff(r.dir, 'w.txt')).hunks.length, 2);
    await g.applyHunk(r.dir, 'w.txt', 0, 'stage'); assert.equal((await g.fileDiff(r.dir, 'w.txt', { staged: true })).hunks.length, 1, crlf); await g.applyHunk(r.dir, 'w.txt', 0, 'unstage'); await g.applyHunk(r.dir, 'w.txt', 1, 'discard'); assert.equal(r.text('w.txt'), lines({ 2: 'first' }), crlf);
  }
});

test('a part of a big file is staged letter by letter as it is', { skip }, async () => {
  const r = repo(); r.put('big.txt', '1\n'); r.save(); const text = Array.from({ length: 30000 }, (_, i) => `ä€日 ${i}`).join('\n') + '\n'; r.put('big.txt', text);
  await g.applyHunk(r.dir, 'big.txt', 0, 'stage'); assert.ok(execFileSync('git', ['show', ':big.txt'], { cwd: r.dir, maxBuffer: 64e6 }).equals(Buffer.from(text)), 'what is staged is what the file says');
  const child = asText(spawn(process.execPath, ['-e', 'process.stdout.write("日".repeat(200000))'])); let out = ''; child.stdout.on('data', (d) => { out += d; }); await new Promise((done) => { child.on('close', done); }); assert.equal(out, '日'.repeat(200000));
});
