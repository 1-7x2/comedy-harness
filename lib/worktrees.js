// Git worktrees for Comedy Harness: a separate copy of a project, on a branch of its own, for a helper agent that
// works in parallel (delegate_task isolation "worktree") and for the Git Worktree checkout mode. They live in
// %TEMP%\comedy-worktrees\. A helper's copy starts from the last commit; when it is done, its changes are committed
// on its branch and the copy is removed (the branch stays, to merge or delete). Every one is listed and can be
// removed (listWorktrees, removeWorktree), and the folder's own uncommitted changes are reported before a checkout.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { asText } from './cmdoutput.js';

export const WORKTREE_ROOT = () => path.join(os.tmpdir(), 'comedy-worktrees');
export const HELPER_PREFIX = 'comedy/helper-';

export function git(args, cwd, { timeout = 60000 } = {}) {
  return new Promise((resolve) => {
    let ch;
    try { ch = spawn('git', args, { cwd, windowsHide: true, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } }); } catch (e) { resolve({ code: 1, out: e.message }); return; }
    let out = '';
    const timer = setTimeout(() => { try { ch.kill(); } catch { /* gone */ } }, timeout);
    asText(ch);
    ch.stdout.on('data', (d) => { out += d; });
    ch.stderr.on('data', (d) => { out += d; });
    ch.on('error', (e) => { clearTimeout(timer); resolve({ code: 1, out: e.code === 'ENOENT' ? 'Git isn’t installed on this PC.' : e.message }); });
    ch.on('close', (code) => { clearTimeout(timer); resolve({ code, out: out.trim() }); });
  });
}
export async function repoRoot(ws) {
  if (!ws || !fs.existsSync(ws)) return '';
  const r = await git(['rev-parse', '--show-toplevel'], ws);
  return r.code === 0 ? path.resolve(r.out.split(/\r?\n/)[0]) : '';
}
// Which folder of its repository this is ("src/", '' for the top one), as Git sees it. Comparing the two paths goes wrong when the
// project was opened through a link (/var on a Mac, a junction, a short name like RUNNER~1): Git answers with the real path.
export const inRepo = async (ws) => { const r = await git(['rev-parse', '--show-prefix'], ws); return r.code === 0 ? path.normalize(r.out.split(/\r?\n/)[0] || '.').replace(/^\.$|[\\/]+$/, '') : ''; };
// The working folder's uncommitted changes (git status --short lines).
export async function dirtyFiles(ws) {
  const r = await git(['status', '--porcelain'], ws);
  return r.code === 0 ? r.out.split(/\r?\n/).filter(Boolean) : [];
}

// Folders linked into a worktree instead of copied (symlinkDirectories), kept beside it in <root>.links.json, are
// unlinked before the worktree is removed, so removing it never reaches into the project's own folders.
const linksFile = (root) => `${root}.links.json`;
function unlinkLinks(root) {
  let links = [];
  try { links = JSON.parse(fs.readFileSync(linksFile(root), 'utf8')); } catch { return; }
  for (const l of links) { try { if (fs.lstatSync(l).isSymbolicLink()) fs.unlinkSync(l); } catch { /* gone */ } }
  try { fs.unlinkSync(linksFile(root)); } catch { /* gone */ }
}
// A new copy for a helper: { path, branch, base, repo, dirty }. Throws with a plain reason when it cannot be made.
// opts.sparsePaths: only these paths are checked out (git sparse-checkout); opts.symlinkDirectories: these folders
// of the project (node_modules, .venv…) are linked in instead of being missing.
// .worktreeinclude at the repository root (gitignore-style patterns): local files Git ignores, like .env.local or a
// dev config, that a new worktree needs too. Each untracked file that matches and is ignored is copied in (never over
// a file that is there; at most 2000 files and 200 MB). Returns the relative paths copied.
export async function copyWorktreeIncludes(repo, dir, { maxFiles = 2000, maxBytes = 200 * 1024 * 1024 } = {}) {
  const inc = path.join(repo, '.worktreeinclude');
  if (!repo || !dir || !fs.existsSync(inc)) return [];
  const listed = await git(['ls-files', '--others', '--ignored', '-z', `--exclude-from=${inc}`], repo, { timeout: 30000 });
  if (listed.code !== 0 || !listed.out) return [];
  const cands = listed.out.split('\0').filter(Boolean).slice(0, maxFiles * 4);
  // Only what Git itself ignores: a tracked or plainly untracked file is not this list's business.
  const ignored = await new Promise((resolve) => {
    let ch; try { ch = spawn('git', ['check-ignore', '--stdin', '-z'], { cwd: repo, windowsHide: true }); } catch { resolve(new Set()); return; }
    let out = '';
    asText(ch);
    ch.stdout.on('data', (d) => { out += d; });
    ch.on('error', () => resolve(new Set()));
    ch.on('close', () => resolve(new Set(out.split('\0').filter(Boolean))));
    ch.stdin.on('error', () => { /* Git ended early: close says so */ });
    ch.stdin.end(`${cands.join('\0')}\0`);
  });
  const copied = []; let bytes = 0;
  for (const rel of cands) {
    if (!ignored.has(rel) || copied.length >= maxFiles || rel.includes('..')) continue;
    const src = path.join(repo, rel); const dst = path.join(dir, rel);
    try {
      const st = fs.statSync(src);
      if (!st.isFile() || fs.existsSync(dst) || bytes + st.size > maxBytes) continue;
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      fs.copyFileSync(src, dst, fs.constants.COPYFILE_EXCL);
      bytes += st.size; copied.push(rel.replace(/\\/g, '/'));
    } catch { /* gone or not copyable */ }
  }
  return copied;
}

export async function createHelperWorktree(ws, label = 'helper', { sparsePaths = [], symlinkDirectories = [] } = {}) {
  const repo = await repoRoot(ws);
  if (!repo) throw new Error('This folder is not a Git repository, so a helper cannot get a separate copy of it. Run the helper without isolation, or make it a Git repository first (git init, then a first commit).');
  const head = await git(['rev-parse', 'HEAD'], repo);
  if (head.code !== 0) throw new Error('This Git repository has no commit yet, so there is nothing to copy for a helper. Make a first commit, or run the helper without isolation.');
  const id = `${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`;
  const slug = String(label).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24) || 'helper';
  const branch = `${HELPER_PREFIX}${slug}-${id}`;
  const dir = path.join(WORKTREE_ROOT(), `${path.basename(repo)}-${slug}-${id}`);
  await fsp.mkdir(WORKTREE_ROOT(), { recursive: true });
  const sparse = (Array.isArray(sparsePaths) ? sparsePaths : []).map(String).filter((p) => p && !p.startsWith('-') && !p.includes('..')).slice(0, 50);
  const r = await git(['worktree', 'add', ...(sparse.length ? ['--no-checkout'] : []), '-b', branch, dir, 'HEAD'], repo, { timeout: 120000 });
  if (r.code !== 0) throw new Error(`git worktree add failed: ${r.out.split('\n').slice(-2).join(' ')}`);
  if (sparse.length) {
    await git(['sparse-checkout', 'set', '--no-cone', ...sparse], dir);
    const co = await git(['checkout', branch], dir, { timeout: 120000 });
    if (co.code !== 0) throw new Error(`git checkout of the sparse paths failed: ${co.out.split('\n').slice(-2).join(' ')}`);
  }
  const links = [];
  for (const d of (Array.isArray(symlinkDirectories) ? symlinkDirectories : []).map(String).filter((x) => x && !x.includes('..') && !path.isAbsolute(x)).slice(0, 20)) {
    const src = path.join(repo, d); const dst = path.join(dir, d);
    if (!fs.existsSync(src) || fs.existsSync(dst)) continue;
    try { fs.mkdirSync(path.dirname(dst), { recursive: true }); fs.symlinkSync(src, dst, 'junction'); links.push(dst); } catch { /* not linkable here */ }
  }
  if (links.length) fs.writeFileSync(linksFile(dir), JSON.stringify(links));
  const included = await copyWorktreeIncludes(repo, dir).catch(() => []);
  // The helper works in the same place inside the copy as the agent does in the project (a sub-folder of the repo).
  const sub = await inRepo(ws);
  return { path: path.join(dir, sub), root: dir, branch, base: head.out.trim(), repo, dirty: (await dirtyFiles(repo)).length, included };
}

// The helper is done: its changes are committed on its branch, the copy is removed. Returns { changed, stat, branch }.
// No changes: the branch is deleted too.
export async function finishHelperWorktree({ repo, root, branch, base, message = 'Helper changes' }) {
  unlinkLinks(root); // linked folders (node_modules…) are never committed
  const add = await git(['add', '-A'], root);
  if (add.code !== 0) return { changed: false, error: add.out, branch };
  const staged = await git(['diff', '--cached', '--quiet'], root); // (0: nothing, 1: something)
  if (staged.code > 1) return { changed: true, error: staged.out, branch, kept: root };
  let changed = staged.code === 1;
  if (changed) {
    const c = await git(['-c', 'user.name=Comedy Harness helper', '-c', 'user.email=helper@comedy-harness.local', 'commit', '-q', '--no-verify', '-m', String(message).slice(0, 200)], root);
    if (c.code !== 0) return { changed: true, error: c.out, branch, kept: root };
  }
  // What the helper committed itself counts as well, also on another branch or on none: its own branch gets all of it.
  const tip = await git(['rev-parse', 'HEAD'], root); const mine = await git(['rev-parse', '--verify', '--quiet', `refs/heads/${branch}`], root);
  if (tip.code !== 0) return { changed: true, error: tip.out, branch, kept: root };
  if (tip.out !== mine.out) { const moved = await git(['branch', '-f', branch, tip.out], root); if (moved.code !== 0) return { changed: true, error: moved.out, branch, kept: root }; }
  changed ||= tip.out !== base;
  const stat = changed ? (await git(['diff', '--stat', `${base}..${branch}`], repo)).out : '';
  unlinkLinks(root);
  await git(['worktree', 'remove', '--force', root], repo);
  if (!changed) await git(['branch', '-D', branch], repo);
  await git(['worktree', 'prune'], repo);
  return { changed, stat, branch: changed ? branch : '' };
}

// Comedy Harness's worktrees and helper branches in this repository.
export async function listWorktrees(ws) {
  const repo = await repoRoot(ws);
  if (!repo) return { repo: '', worktrees: [], branches: [] };
  const r = await git(['worktree', 'list', '--porcelain'], repo);
  const worktrees = [];
  let cur = null;
  for (const line of r.out.split(/\r?\n/)) {
    if (line.startsWith('worktree ')) { cur = { path: path.resolve(line.slice(9)) }; worktrees.push(cur); }
    else if (cur && line.startsWith('branch ')) cur.branch = line.slice(7).replace(/^refs\/heads\//, '');
    else if (cur && line === 'prunable') cur.prunable = true;
  }
  const mine = worktrees.filter((w) => w.path.toLowerCase().startsWith(WORKTREE_ROOT().toLowerCase()));
  // (for-each-ref matches whole path parts only, so the comedy/ folder is listed and the helpers' picked from it)
  const b = await git(['for-each-ref', '--format=%(refname:short)|%(committerdate:unix)', 'refs/heads/comedy/'], repo);
  const branches = b.out.split(/\r?\n/).filter((l) => l.startsWith(HELPER_PREFIX)).map((l) => { const [name, at] = l.split('|'); return { name, at: Number(at) * 1000 || 0, checkedOut: mine.some((w) => w.branch === name) }; });
  return { repo, worktrees: mine, branches };
}
const BRANCH_OK = /^(?!-)[\w./-]{1,200}$/;
// What a branch changed since it left the current one (merge-base..branch): the files, with +/- counts, and the
// unified diff (cut at maxBytes). For the Files tab's worktree list (View Diff).
export async function worktreeDiff(ws, branch, { maxBytes = 400 * 1024 } = {}) {
  const repo = await repoRoot(ws);
  if (!repo) throw new Error('This folder isn’t a Git repository.');
  if (!BRANCH_OK.test(String(branch || '')) || String(branch).includes('..')) throw new Error('Not a branch name.');
  const base = await git(['merge-base', 'HEAD', branch], repo);
  if (base.code !== 0) throw new Error(`No common history with ${branch}: ${base.out.split('\n').pop()}`);
  const from = base.out.trim();
  const num = await git(['diff', '--numstat', '-z', '--no-renames', `${from}..${branch}`], repo);
  const status = await git(['diff', '--name-status', '-z', '--no-renames', `${from}..${branch}`], repo);
  const st = new Map(); const sp = status.out.split('\0');
  for (let i = 0; i + 1 < sp.length; i += 2) if (sp[i]) st.set(sp[i + 1], sp[i][0] === 'A' ? 'added' : sp[i][0] === 'D' ? 'deleted' : 'modified');
  const files = num.out.split('\0').filter(Boolean).map((l) => { const [a, d, ...p] = l.split('\t'); const f = p.join('\t'); return { path: f, status: st.get(f) || 'modified', additions: Number(a) || 0, deletions: Number(d) || 0, binary: a === '-' }; });
  const full = await git(['diff', '--no-color', `${from}..${branch}`], repo, { timeout: 60000 });
  const diff = full.out.length > maxBytes ? `${full.out.slice(0, maxBytes)}\n…(diff cut at ${Math.round(maxBytes / 1024)} KB)` : full.out;
  return { repo, branch, base: from, files, diff, truncated: full.out.length > maxBytes };
}
// Merges a branch into the branch checked out in the project (Merge / Apply to current branch). Uncommitted changes
// stop it first. A conflict aborts the merge, so the project is never left half-merged without being told, unless
// keepConflicts: then the merge stays open with the conflicted files listed, for the user or the AI to resolve.
export async function mergeWorktreeBranch(ws, branch, { keepConflicts = false, message = '' } = {}) {
  const repo = await repoRoot(ws);
  if (!repo) throw new Error('This folder isn’t a Git repository.');
  if (!BRANCH_OK.test(String(branch || '')) || String(branch).includes('..')) throw new Error('Not a branch name.');
  const dirty = await dirtyFiles(repo);
  if (dirty.length) return { ok: false, merged: false, dirty, error: dirty.length === 1 ? 'Commit or stash your uncommitted change first, then merge.' : `Commit or stash your ${dirty.length} uncommitted changes first, then merge.` };
  const cur = (await git(['rev-parse', '--abbrev-ref', 'HEAD'], repo)).out.trim();
  const who = (await git(['config', 'user.name'], repo)).out.trim() ? [] : ['-c', 'user.name=Comedy Harness', '-c', 'user.email=merge@comedy-harness.local'];
  const r = await git([...who, 'merge', '--no-ff', '--no-edit', ...(message ? ['-m', String(message).slice(0, 200)] : []), branch], repo, { timeout: 120000 });
  if (r.code === 0) return { ok: true, merged: true, into: cur, branch, output: r.out.split('\n').slice(-6).join('\n') };
  const u = await git(['diff', '--name-only', '--diff-filter=U'], repo);
  const conflicts = u.out.split(/\r?\n/).filter(Boolean);
  if (!conflicts.length) { await git(['merge', '--abort'], repo); return { ok: false, merged: false, into: cur, branch, error: r.out.split('\n').slice(-3).join(' ') }; }
  if (!keepConflicts) { await git(['merge', '--abort'], repo); return { ok: false, merged: false, into: cur, branch, conflicts, aborted: true }; }
  return { ok: false, merged: false, into: cur, branch, conflicts, inProgress: true };
}
// Removes one of them: a worktree folder (and its branch when it is a helper's), or a helper branch.
export async function removeWorktree(ws, { worktree, branch } = {}) {
  const repo = await repoRoot(ws);
  if (!repo) throw new Error('This folder isn’t a Git repository.');
  if (worktree) {
    if (!path.resolve(worktree).toLowerCase().startsWith(WORKTREE_ROOT().toLowerCase())) throw new Error('Only Comedy Harness\'s own worktrees can be removed here.');
    unlinkLinks(worktree);
    const r = await git(['worktree', 'remove', '--force', worktree], repo);
    if (r.code !== 0 && fs.existsSync(worktree)) throw new Error(r.out);
  }
  if (branch) {
    if (!branch.startsWith(HELPER_PREFIX) && !branch.startsWith('comedy-')) throw new Error('Only Comedy Harness\'s own branches can be deleted here.');
    const r = await git(['branch', '-D', branch], repo);
    if (r.code !== 0) throw new Error(r.out);
  }
  await git(['worktree', 'prune'], repo);
  return listWorktrees(ws);
}
