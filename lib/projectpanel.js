// The project panel at the top of the Tasks tab (public/projectpanel.js; after T3 Code's thread details panel, MIT):
// where the chat runs, Open in <editor>, project scripts, the branch, its pull requests, Commit & push and
// "Changes vs origin/main". This file is the server's half: the facts the rows show, in one call.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileSpec, git, parseDiff, topOf } from './git.js';

const EMPTY_TREE = '4b825dc642cb6eb9a060e54bf8d69288fbee4904';

// This computer's name, as the system shows it (DESKTOP-ABC123 on Windows, the host name elsewhere).
export const hostLabel = () => String(process.env.COMPUTERNAME || os.hostname() || 'This PC');

// The folder project scripts belong to: a Git repository's main checkout, so its worktrees share one list; else the
// folder itself.
export async function projectRoot(ws) {
  const dir = path.resolve(ws);
  const r = await git(dir, ['rev-parse', '--path-format=absolute', '--git-common-dir']);
  if (r.code === 0) {
    const d = r.out.trim().split(/\r?\n/)[0];
    if (path.basename(d).toLowerCase() === '.git') return path.dirname(path.resolve(d));
  }
  const t = await git(dir, ['rev-parse', '--show-toplevel']);
  return t.code === 0 ? path.resolve(t.out.trim().split(/\r?\n/)[0]) : dir;
}
export const projectKey = (root, platform = process.platform) => (platform === 'win32' || platform === 'darwin' ? String(root).toLowerCase() : String(root));

// ---------------------------------------------------------------- project scripts
export const SCRIPT_ICONS = ['play', 'test', 'lint', 'build', 'debug', 'configure'];
export const scriptIconFor = (name) => (/test|spec|e2e/i.test(name) ? 'test' : /lint|format|prettier|eslint|check|typecheck/i.test(name) ? 'lint'
  : /build|package|dist|compile|bundle/i.test(name) ? 'build' : /debug|inspect/i.test(name) ? 'debug' : /setup|install|config|init|bootstrap/i.test(name) ? 'configure' : 'play');

// One script as stored: { id, name, command, icon, onWorktree } (onWorktree: run it in every new worktree).
export function normalizeScript(raw = {}, i = 0) {
  const name = String(raw.name ?? '').replace(/\s+/g, ' ').trim().slice(0, 60);
  const command = String(raw.command ?? '').replace(/\r\n?/g, '\n').trim().slice(0, 2000);
  if (!name || !command) return null;
  const id = String(raw.id || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40) || `s${Date.now().toString(36)}${i}`;
  return { id, name, command, icon: SCRIPT_ICONS.includes(raw.icon) ? raw.icon : scriptIconFor(name), onWorktree: raw.onWorktree === true };
}
export function normalizeScripts(list) {
  const out = []; const ids = new Set();
  for (const [i, raw] of (Array.isArray(list) ? list : []).entries()) {
    const s = normalizeScript(raw, i);
    if (!s) continue;
    while (ids.has(s.id)) s.id = `${s.id}x`;
    ids.add(s.id); out.push(s);
    if (out.length >= 40) break;
  }
  return out;
}

// The scripts in the folder's package.json, offered to import (the way T3 Code offers its t3.json): run with the
// package manager its lock file names.
export function fileScripts(dir) {
  let pkg;
  try { pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8').replace(/^\uFEFF/, '')); } catch { return []; }
  const has = (f) => fs.existsSync(path.join(dir, f));
  const pm = has('pnpm-lock.yaml') ? 'pnpm' : has('yarn.lock') ? 'yarn' : has('bun.lockb') || has('bun.lock') ? 'bun' : 'npm';
  return Object.keys(pkg?.scripts && typeof pkg.scripts === 'object' ? pkg.scripts : {})
    .filter((n) => !/^(pre|post)[a-z]/.test(n)).slice(0, 30)
    .map((name) => ({ name, command: `${pm} run ${name}`, icon: scriptIconFor(name), source: 'package.json' }));
}

// ---------------------------------------------------------------- Changes vs the default branch
// The branch the changes are counted against: origin/<default> when it exists, else the local default branch.
export async function defaultBranch(cwd) {
  const r = await git(cwd, ['symbolic-ref', '--short', 'refs/remotes/origin/HEAD']);
  if (r.code === 0 && r.out.trim()) return r.out.trim().replace(/^origin\//, '');
  for (const b of ['main', 'master', 'trunk', 'develop']) if ((await git(cwd, ['rev-parse', '--verify', '--quiet', `refs/heads/${b}`])).code === 0 || (await git(cwd, ['rev-parse', '--verify', '--quiet', `refs/remotes/origin/${b}`])).code === 0) return b;
  return '';
}
// Where the comparison starts: { from, base } — from is the merge base with the default branch (base names it,
// "origin/main"), or HEAD when there is none (base null: only the uncommitted changes), or the empty tree before
// the first commit.
export async function changesBase(cwd) {
  const head = await git(cwd, ['rev-parse', '--verify', '--quiet', 'HEAD^{commit}']);
  if (head.code !== 0) return { from: EMPTY_TREE, base: null, def: '' };
  const def = await defaultBranch(cwd);
  for (const ref of def ? [`origin/${def}`, def] : []) {
    if ((await git(cwd, ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`])).code !== 0) continue;
    const mb = await git(cwd, ['merge-base', 'HEAD', ref]);
    if (mb.code === 0 && mb.out.trim()) return { from: mb.out.trim(), base: ref, def };
  }
  return { from: 'HEAD', base: null, def };
}
const textLines = (file) => {
  try {
    const st = fs.statSync(file);
    if (!st.isFile() || st.size > 2 * 1024 * 1024) return null;
    const buf = fs.readFileSync(file);
    if (buf.subarray(0, 8000).includes(0)) return null; // binary
    if (!buf.length) return 0;
    let n = 0; for (const b of buf) if (b === 10) n++;
    return buf[buf.length - 1] === 10 ? n : n + 1;
  } catch { return null; }
};
// Every file changed since the base, uncommitted and new files included: { base, from, add, del, files: [{ path,
// add, del, binary, status }] }.
export async function branchChanges(ws) {
  const cwd = await topOf(ws); // (Git names changed files from there, and new ones from the folder it is asked in)
  const { from, base, def } = await changesBase(cwd);
  const files = [];
  const ns = await git(cwd, ['diff', '--numstat', '--no-renames', '--no-color', from]);
  if (ns.code === 0) {
    for (const l of ns.out.split('\n')) {
      const m = /^(-|\d+)\t(-|\d+)\t(.+)$/.exec(l.replace(/\r$/, ''));
      if (!m) continue;
      files.push({ path: m[3], add: m[1] === '-' ? 0 : Number(m[1]), del: m[2] === '-' ? 0 : Number(m[2]), binary: m[1] === '-', status: 'modified' });
    }
  }
  const un = await git(cwd, ['ls-files', '--others', '--exclude-standard', '-z']);
  if (un.code === 0) {
    for (const p of un.out.split('\0').filter(Boolean).slice(0, 400)) {
      const n = textLines(path.join(cwd, p));
      files.push({ path: p, add: n ?? 0, del: 0, binary: n == null, status: 'new' });
    }
  }
  files.sort((a, b) => a.path.localeCompare(b.path));
  return { base, def, from, add: files.reduce((s, f) => s + f.add, 0), del: files.reduce((s, f) => s + f.del, 0), files };
}
// One file's diff against that base, as hunks (lib/git.js parseDiff).
export async function branchFileDiff(cwd, file, { untracked = false } = {}) {
  const spec = fileSpec(file);
  if (untracked) {
    const r = await git(await topOf(cwd), ['diff', '--no-index', '--no-color', '--', process.platform === 'win32' ? 'NUL' : '/dev/null', String(file)]);
    return parseDiff(r.out);
  }
  const { from } = await changesBase(cwd);
  const r = await git(cwd, ['diff', '--no-color', '--no-ext-diff', '--no-renames', from, '--', spec]);
  if (r.code !== 0) throw new Error(r.err || 'git diff failed');
  return parseDiff(r.out);
}
// Commits on HEAD that the base does not have (for "Create PR").
export async function aheadOf(cwd, ref) {
  if (!ref) return 0;
  const r = await git(cwd, ['rev-list', '--count', `${ref}..HEAD`]);
  return r.code === 0 ? Number(r.out.trim()) || 0 : 0;
}

// ---------------------------------------------------------------- a commit message for chosen files
// The diff of the files about to be committed (tracked against HEAD, new ones in full), for "Write with AI".
export async function filesDiff(ws, files = []) {
  const cwd = await topOf(ws); const list = (Array.isArray(files) ? files : []).map(String).filter((f) => f && !/\0/.test(f)).slice(0, 200).map(fileSpec);
  if (!list.length) return '';
  const tracked = await git(cwd, ['diff', '--no-color', '--stat', '--patch', 'HEAD', '--', ...list]);
  let out = tracked.code === 0 ? tracked.out : '';
  const un = await git(cwd, ['ls-files', '--others', '--exclude-standard', '-z', '--', ...list]);
  for (const p of (un.code === 0 ? un.out.split('\0').filter(Boolean) : []).slice(0, 20)) {
    const r = await git(cwd, ['diff', '--no-index', '--no-color', '--', process.platform === 'win32' ? 'NUL' : '/dev/null', p]);
    out += `\n${r.out}`;
    if (out.length > 30000) break;
  }
  return out;
}
