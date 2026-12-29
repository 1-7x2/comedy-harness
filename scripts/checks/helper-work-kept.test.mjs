// A helper works in a copy of the project (a Git worktree). When it committed there itself, the app found nothing left to commit, said
// "no changes" and deleted the branch with the work in it. And View Diff listed a renamed file as three files without a name (2026-12-28).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHelperWorktree, finishHelperWorktree, worktreeDiff } from '../../lib/worktrees.js';

const skip = spawnSync('git', ['--version']).status !== 0 && 'git is not on PATH';
const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-helper-'))); after(() => { try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }); } catch { /* in use */ } });
const git = (args, cwd = dir) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const put = (root, p, t) => fs.writeFileSync(path.join(root, p), t); const branches = () => git(['branch', '--list', 'comedy/*', '--format=%(refname:short)']).split('\n').filter(Boolean);
if (!skip) { git(['init', '-q', '-b', 'main']); git(['config', 'user.name', 'x']); git(['config', 'user.email', 'x@x.test']); put(dir, 'old name.txt', 'enough text to be found again\n'.repeat(5)); put(dir, 'b.txt', 'b\n'); git(['add', '.']); git(['commit', '-qm', 'one']); }

test('what a helper committed itself is kept, on its own branch', { skip, timeout: 60000 }, async () => {
  const one = await createHelperWorktree(dir, 'one'); put(one.root, 'work.txt', 'done'); git(['add', '.'], one.root); git(['commit', '-qm', 'mine'], one.root);
  const a = await finishHelperWorktree(one); assert.deepEqual([a.changed, a.branch], [true, one.branch]); assert.match(a.stat, /work\.txt/); assert.equal(git(['show', `${one.branch}:work.txt`]), 'done'); assert.equal(fs.existsSync(one.root), false);
  // on a branch of its own making, with something left uncommitted
  const two = await createHelperWorktree(dir, 'two'); git(['checkout', '-q', '-b', 'side-work'], two.root); put(two.root, 'x.txt', '1'); git(['add', '.'], two.root); git(['commit', '-qm', 'mine'], two.root); put(two.root, 'y.txt', '2');
  const b = await finishHelperWorktree(two); assert.equal(b.changed, true); assert.deepEqual([git(['show', `${b.branch}:x.txt`]), git(['show', `${b.branch}:y.txt`])], ['1', '2']);
  // and one that changed nothing leaves nothing behind
  const three = await createHelperWorktree(dir, 'three'); assert.equal((await finishHelperWorktree(three)).changed, false); assert.ok(!branches().includes(three.branch));
});

test('a renamed file has its names in the diff of a branch', { skip, timeout: 60000 }, async () => {
  const h = await createHelperWorktree(dir, 'rename'); fs.renameSync(path.join(h.root, 'old name.txt'), path.join(h.root, 'new näme.txt')); put(h.root, 'b.txt', 'c\n'); const r = await finishHelperWorktree(h);
  assert.deepEqual((await worktreeDiff(dir, r.branch)).files.map((f) => [f.path, f.status, f.additions, f.deletions]).sort(), [['b.txt', 'modified', 1, 1], ['new näme.txt', 'added', 5, 0], ['old name.txt', 'deleted', 0, 5]]);
});
