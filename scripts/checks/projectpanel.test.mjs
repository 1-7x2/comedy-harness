// Checks for the project panel at the top of the Tasks tab: the server half (lib/projectpanel.js), committing only
// chosen files (lib/git.js commitFiles) and the Commit & push button's choice (public/projectpanel.js quickAction).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { normalizeScripts, fileScripts, scriptIconFor, projectRoot, projectKey, branchChanges, branchFileDiff, aheadOf, filesDiff, hostLabel } from '../../lib/projectpanel.js';
import { commitFiles } from '../../lib/git.js';
import { quickAction } from '../../public/projectpanel.js';

const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-panel-'))); // (the real path, as Git gives it)
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', '-c', 'core.autocrlf=false', ...args], { cwd, encoding: 'utf8', windowsHide: true });

test('scripts: names and commands kept, icons guessed, ids made unique, empty ones dropped', () => {
  const list = normalizeScripts([{ name: ' dev  server ', command: 'npm run dev' }, { name: 'tests', command: 'npm test', icon: 'nope' }, { name: '', command: 'x' }, { id: 'a', name: 'one', command: 'a' }, { id: 'a', name: 'two', command: 'b', onWorktree: true }]);
  assert.deepEqual(list.map((s) => [s.name, s.icon]), [['dev server', 'play'], ['tests', 'test'], ['one', 'play'], ['two', 'play']]);
  assert.equal(new Set(list.map((s) => s.id)).size, 4);
  assert.equal(list[3].onWorktree, true);
  assert.equal(scriptIconFor('lint:fix'), 'lint');
  assert.equal(scriptIconFor('build'), 'build');
  assert.equal(scriptIconFor('setup'), 'configure');
});

test('package.json scripts to import: the lock file picks the package manager, pre/post hooks left out', () => {
  const dir = path.join(tmp, 'pkg'); fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ scripts: { dev: 'vite', pretest: 'x', test: 'vitest', postbuild: 'y', build: 'vite build' } }));
  assert.deepEqual(fileScripts(dir).map((s) => s.command), ['npm run dev', 'npm run test', 'npm run build']);
  fs.writeFileSync(path.join(dir, 'pnpm-lock.yaml'), '');
  assert.equal(fileScripts(dir)[0].command, 'pnpm run dev');
  assert.deepEqual(fileScripts(path.join(tmp, 'none')), []);
  assert.ok(hostLabel().length > 0);
});

test('Changes vs origin/main, the scripts\' folder for a worktree, and committing only chosen files', async () => {
  const remote = path.join(tmp, 'remote.git'); const ws = path.join(tmp, 'ws');
  git(tmp, 'init', '-q', '--bare', remote);
  fs.mkdirSync(ws); git(ws, 'init', '-q', '-b', 'main');
  fs.writeFileSync(path.join(ws, 'a.txt'), 'one\ntwo\nthree\n');
  git(ws, 'add', '-A'); git(ws, 'commit', '-qm', 'first');
  git(ws, 'remote', 'add', 'origin', remote); git(ws, 'push', '-q', '-u', 'origin', 'main');
  git(ws, 'checkout', '-q', '-b', 'feature');
  fs.writeFileSync(path.join(ws, 'a.txt'), 'one\nTWO\nthree\nfour\n');
  git(ws, 'commit', '-qam', 'change a');
  fs.writeFileSync(path.join(ws, 'b.txt'), 'new\nfile\n');
  fs.writeFileSync(path.join(ws, 'a.txt'), 'one\nTWO\nthree\nfour\nfive\n');
  const ch = await branchChanges(ws);
  assert.equal(ch.base, 'origin/main');
  assert.deepEqual(ch.files.map((f) => [f.path, f.add, f.del, f.status]), [['a.txt', 3, 1, 'modified'], ['b.txt', 2, 0, 'new']]);
  assert.deepEqual([ch.add, ch.del], [5, 1]);
  assert.equal(await aheadOf(ws, ch.base), 1);
  const d = await branchFileDiff(ws, 'a.txt');
  assert.ok(d.hunks[0].lines.includes('+TWO') && d.hunks[0].lines.includes('-two'));
  assert.ok((await branchFileDiff(ws, 'b.txt', { untracked: true })).hunks[0].lines.includes('+new'));
  assert.match(await filesDiff(ws, ['b.txt']), /\+file/);
  // A worktree's scripts belong to the main checkout.
  const wt = path.join(tmp, 'wt'); git(ws, 'worktree', 'add', '-q', '-b', 'side', wt);
  assert.equal(projectKey(await projectRoot(wt)), projectKey(await projectRoot(ws)));
  assert.equal(projectKey(await projectRoot(ws)), projectKey(path.resolve(ws)));
  // Only b.txt is committed; a.txt stays changed. (By a Git that knows who it is for: GitHub's Linux machine has no name set)
  git(ws, 'config', 'user.name', 't'); git(ws, 'config', 'user.email', 't@t');
  await commitFiles(ws, ['b.txt'], 'add b');
  assert.equal(git(ws, 'show', '--name-only', '--pretty=format:', 'HEAD').trim(), 'b.txt');
  assert.match(git(ws, 'status', '--short'), /^ M a\.txt/m);
  await assert.rejects(commitFiles(ws, [], 'x'), /at least one file/);
  await assert.rejects(commitFiles(ws, ['a.txt'], '  '), /needs a message/);
  // No remote branch to compare with: only the uncommitted changes.
  const solo = path.join(tmp, 'solo'); fs.mkdirSync(solo); git(solo, 'init', '-q', '-b', 'trunkless');
  fs.writeFileSync(path.join(solo, 'x.txt'), 'x\n');
  const first = await branchChanges(solo);
  assert.equal(first.base, null);
  assert.deepEqual(first.files.map((f) => f.path), ['x.txt']);
});

test('Commit & push: what the button does in each state of the branch', () => {
  const base = { branch: 'feature', defaultBranch: 'main', upstream: 'origin/feature', hasOrigin: true, github: { owner: 'o', repo: 'r' }, ahead: 0, behind: 0, dirty: 0, aheadOfDefault: 2 };
  const kind = (over, prs = []) => { const q = quickAction({ ...base, ...over }, prs); return q.disabled ? `off:${q.label}` : q.kind; };
  assert.equal(kind({ dirty: 3 }), 'commit_push_pr');
  assert.equal(kind({ dirty: 3 }, [{ state: 'open', head: 'feature' }]), 'commit_push');
  assert.equal(kind({ dirty: 3, branch: 'main' }), 'commit_push');
  assert.equal(kind({ dirty: 3, behind: 1 }), 'commit');
  assert.equal(kind({ dirty: 3, hasOrigin: false, upstream: '' }), 'commit');
  assert.equal(kind({ ahead: 2 }), 'create_pr');
  assert.equal(kind({ ahead: 2 }, [{ state: 'open', head: 'feature' }]), 'push');
  assert.equal(kind({ behind: 2 }), 'pull');
  assert.equal(kind({ ahead: 1, behind: 1 }), 'off:Sync Branch');
  assert.equal(kind({}), 'create_pr');
  assert.equal(kind({}, [{ state: 'open', head: 'feature' }]), 'off:Commit');
  assert.equal(kind({ upstream: '' }), 'create_pr');
  assert.equal(kind({ upstream: '', aheadOfDefault: 0 }), 'off:Push');
  assert.equal(kind({ upstream: '', hasOrigin: false }), 'off:Commit');
  assert.equal(kind({ branch: '' }), 'off:Commit');
  assert.equal(kind({ dirty: 1, github: null }), 'commit_push');
});
