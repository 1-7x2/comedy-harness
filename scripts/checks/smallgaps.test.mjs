// 2026-12-09, roadmap Round E: old copies for files a command changes (lib/oldcopies.js fromSnapshot), and a throwaway
// copy with its Git history (lib/testcopy.js, git: true). Git is only run on folders made here: no network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createOldCopies, copyWorthy } from '../../lib/oldcopies.js';
import { makeTestCopy, testCopyText, removeTestCopy } from '../../lib/testcopy.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ch-gaps-'));
const hasGit = (() => { try { execFileSync('git', ['--version'], { stdio: 'ignore' }); return true; } catch { return false; } })();
const git = (cwd, ...a) => execFileSync('git', a, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();

test('copies for files a command changed: from the snapshot before it, once per turn', async () => {
  const proj = path.join(tmp, 'notes-folder'); fs.mkdirSync(proj, { recursive: true }); // no Git: every file gets a copy
  fs.writeFileSync(path.join(proj, 'plan.md'), 'new text');
  const out = path.join(tmp, 'out');
  const oc = createOldCopies({ root: out, skip: () => [] });
  const old = { 'plan.md': Buffer.from('the old plan'), 'dist/app.js': Buffer.from('built'), 'gone.txt': Buffer.from('deleted by the command') };
  const changes = [
    { path: path.join(proj, 'plan.md'), relPath: 'plan.md', status: 'modified' },
    { path: path.join(proj, 'dist', 'app.js'), relPath: 'dist/app.js', status: 'modified' },
    { path: path.join(proj, 'gone.txt'), relPath: 'gone.txt', status: 'deleted' },
  ];
  const kept = await oc.fromSnapshot(changes, async (rel) => old[rel] || null, 'chat/t1');
  assert.deepEqual(kept.map((k) => path.basename(k.file)).sort(), ['gone.txt', 'plan.md'], 'dist/ is made again by tools: no copy');
  assert.equal(fs.readFileSync(kept.find((k) => k.file.endsWith('plan.md')).copy, 'utf8'), 'the old plan');
  assert.equal(fs.readFileSync(kept.find((k) => k.file.endsWith('gone.txt')).copy, 'utf8'), 'deleted by the command', 'a deleted file still gets its copy');
  const again = await oc.fromSnapshot(changes, async (rel) => old[rel] || null, 'chat/t1');
  assert.equal(again.length, 0, 'once per file per turn (the state before its first change)');
  assert.equal(copyWorthy(path.join(proj, 'node_modules', 'x', 'package.json')), false);
});

test('a throwaway copy with its Git history: uncommitted changes over it, no remote', { skip: !hasGit && 'git is not installed' }, async () => {
  const repo = path.join(tmp, 'My Repo'); // a space in the path, like "Epik Project"
  fs.mkdirSync(path.join(repo, 'src'), { recursive: true });
  git(repo, 'init', '-q');
  git(repo, 'config', 'user.email', 'test@example.com'); git(repo, 'config', 'user.name', 'Test');
  fs.writeFileSync(path.join(repo, 'a.txt'), 'committed');
  fs.writeFileSync(path.join(repo, 'c.txt'), 'will be deleted');
  fs.writeFileSync(path.join(repo, 'src', 'main.js'), 'console.log(1)');
  git(repo, 'add', '.'); git(repo, 'commit', '-qm', 'first');
  git(repo, 'remote', 'add', 'origin', 'https://example.com/never-used.git');
  fs.writeFileSync(path.join(repo, 'a.txt'), 'changed, not committed');
  fs.writeFileSync(path.join(repo, 'b.txt'), 'new file');
  fs.rmSync(path.join(repo, 'c.txt'));
  const scratch = path.join(tmp, 'scratch');
  const r = await makeTestCopy(path.join(repo, 'src'), scratch, { git: true });
  assert.equal(r.git, true);
  assert.equal(r.path, path.join(r.root, 'src'), 'a folder of the project: the clone is the whole project, the path that folder');
  assert.equal(fs.readFileSync(path.join(r.root, 'a.txt'), 'utf8'), 'changed, not committed');
  assert.equal(fs.readFileSync(path.join(r.root, 'b.txt'), 'utf8'), 'new file');
  assert.equal(fs.existsSync(path.join(r.root, 'c.txt')), false, 'deleted in the project, deleted in the copy');
  assert.match(git(r.root, 'log', '--oneline'), /first/, 'the history is there');
  assert.equal(git(r.root, 'remote'), '', 'no remote: a push can never reach the user\'s repository');
  assert.match(git(r.root, 'status', '--porcelain'), /a\.txt/, 'the uncommitted change shows as a change in the copy too');
  assert.equal(git(repo, 'remote'), 'origin', 'the user\'s repository is untouched');
  assert.match(testCopyText(r), /Git clone with the history, on the branch/);
  assert.deepEqual(await removeTestCopy(scratch, '*'), [path.basename(r.root)]);
  assert.equal(fs.existsSync(path.join(repo, 'a.txt')), true);
  // Not a Git project: a clear message.
  const plain = path.join(tmp, 'plain'); fs.mkdirSync(plain, { recursive: true });
  await assert.rejects(makeTestCopy(plain, scratch, { git: true }), /not in a Git project/);
});

test.after(() => { try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* in use */ } });
