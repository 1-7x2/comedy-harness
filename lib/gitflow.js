// The branch the AI's work goes on (the user's rule: never change a repo on its default branch). Before the first
// write into a repo on its default branch, a new branch is made in the repo's own naming style; before a pull
// request it must be renamed to a proper name (rename_branch). The harness remembers what it made in
// <data>/gitflow.json, so a branch it made is held to the rename before a push or a PR, and the user's own branches
// are left alone. Also: reading a shell line well enough to find the git commit / push / gh pr create in it.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { git, remoteUrl, status } from './git.js';
import { branchStyle, slugBranch, branchProblem, validBranchName } from '../public/branchstyle.js';

let DATA = '';
export function configureGitflow({ dataDir } = {}) { DATA = dataDir || ''; }
const fileOf = () => (DATA ? path.join(DATA, 'gitflow.json') : '');
const keyOf = (p) => path.resolve(String(p || '')).replace(/[\\/]+$/, '').toLowerCase();

function records() {
  try { const v = JSON.parse(fs.readFileSync(fileOf(), 'utf8')); return Array.isArray(v) ? v : []; } catch { return []; }
}
async function saveRecords(list) {
  const f = fileOf();
  if (!f) return;
  try { await fs.promises.mkdir(path.dirname(f), { recursive: true }); await fs.promises.writeFile(f, JSON.stringify(list.slice(-500), null, 1)); } catch { /* the record is a memory, never a blocker */ }
}
const recordFor = (root, branch) => records().find((r) => keyOf(r.repo) === keyOf(root) && r.branch === branch);
// The branches that say how this repository names things: not the ones Comedy Harness named by itself.
const styleNames = (root, names, except = '') => { const own = new Set(records().filter((r) => keyOf(r.repo) === keyOf(root) && r.named === false).map((r) => r.branch)); return names.filter((n) => n !== except && !own.has(n)); };
const HELPER_BRANCH = /^comedy\/helper-/; // a helper's own Git copy (lib/worktrees.js): a machine's name
// A branch the AI made with a command of its own (git switch -c, git checkout -b): remembered like one made here. It
// has its name already when that fits the repository's other branches.
export async function noteAiBranch(cwd, name, chat = '') {
  const root = await repoRootOf(cwd);
  if (!root || !name || recordFor(root, name)) return;
  const names = await branchNames(root);
  if (!names.local.includes(name)) return; // the command did not make it
  const fits = !branchProblem(name, { style: branchStyle(styleNames(root, names.all, name)) });
  await saveRecords([...records(), { repo: root, branch: name, base: await defaultBranch(root), chat: String(chat || ''), named: fits, at: Date.now() }]);
}

export async function repoRootOf(dir) {
  let d = path.resolve(String(dir || ''));
  while (d && !fs.existsSync(d)) { const up = path.dirname(d); if (up === d) return ''; d = up; } // a file about to be written: its folder's repo
  const r = await git(d, ['rev-parse', '--show-toplevel']);
  return r.code === 0 ? r.out.trim() : '';
}

// origin/HEAD when it is set, else the first of main/master/trunk/develop that exists, else init.defaultBranch.
export async function defaultBranch(cwd) {
  const sym = await git(cwd, ['symbolic-ref', '--short', 'refs/remotes/origin/HEAD']);
  if (sym.code === 0 && sym.out.trim()) return sym.out.trim().replace(/^origin\//, '');
  for (const b of ['main', 'master', 'trunk', 'develop']) {
    if ((await git(cwd, ['rev-parse', '--verify', '--quiet', `refs/heads/${b}`])).code === 0) return b;
    if ((await git(cwd, ['rev-parse', '--verify', '--quiet', `refs/remotes/origin/${b}`])).code === 0) return b;
  }
  const cfg = await git(cwd, ['config', 'init.defaultBranch']);
  return (cfg.code === 0 && cfg.out.trim()) || 'main';
}

async function branchNames(cwd) {
  const [loc, rem] = await Promise.all([
    git(cwd, ['for-each-ref', '--format=%(refname:short)', 'refs/heads']),
    git(cwd, ['for-each-ref', '--format=%(refname:short)', 'refs/remotes/origin']),
  ]);
  const local = loc.code === 0 ? loc.out.split('\n').map((s) => s.trim()).filter(Boolean) : [];
  const remote = rem.code === 0 ? rem.out.split('\n').map((s) => s.trim()).filter((s) => s && s !== 'origin' && !s.endsWith('/HEAD')).map((s) => s.replace(/^origin\//, '')) : [];
  return { local, remote, all: [...new Set([...local, ...remote])] };
}

// { isRepo, root, branch, base, onDefault, auto, named, pushed, ahead, dirty, remote, style, suggestion }
// auto: the harness made this branch; named: it has a proper name (a branch the user made always counts as named).
export async function branchInfo(cwd) {
  const empty = { isRepo: false, root: '', branch: '', base: '', onDefault: false, auto: false, named: true, pushed: false, ahead: 0, dirty: false, remote: '', style: branchStyle([]), suggestion: '' };
  const root = await repoRootOf(cwd);
  if (!root) return empty;
  // What doesn't need another answer first is asked at the same time: a turn that changed files ends after this, and one
  // after the other these ten Git programs took over a second.
  const [head, base, names, st, remote] = await Promise.all([git(root, ['rev-parse', '--abbrev-ref', 'HEAD']), defaultBranch(root), branchNames(root), status(root), remoteUrl(root)]);
  const branch = head.code === 0 ? head.out.trim() : '';
  const [onOrigin, aheadR] = branch && branch !== 'HEAD'
    ? await Promise.all([git(root, ['rev-parse', '--verify', '--quiet', `refs/remotes/origin/${branch}`]), git(root, ['rev-list', '--count', `${base}..HEAD`])])
    : [{ code: 1 }, { code: 1, out: '' }];
  const rec = recordFor(root, branch);
  const auto = !!rec || HELPER_BRANCH.test(branch);
  const named = auto ? rec?.named === true : true;
  const style = branchStyle(styleNames(root, names.all, named ? '' : branch)); // (a name of its own making is no example)
  const pushed = onOrigin.code === 0;
  const slug = branch && branch !== 'HEAD' ? slugBranch(branch.replace(/[-_/]+/g, ' '), style) : '';
  let suggestion = slug;
  for (let i = 2; suggestion && suggestion !== branch && names.all.includes(suggestion); i++) suggestion = `${slug}-${i}`;
  return {
    isRepo: true, root, branch, base: rec?.base || base, onDefault: !!branch && branch === base, auto, named, pushed,
    ahead: aheadR.code === 0 ? Number(aheadR.out.trim()) || 0 : 0, dirty: st.files.length > 0, remote, style,
    suggestion,
  };
}

// One repo at a time: two parallel writes into the same repo never race to make two branches.
const repoLocks = new Map();
export async function ensureWorkBranch({ file = '', cwd = '', chat = '', asked = '', turn = null, enabled = true } = {}) {
  if (enabled === false || turn?.allowMain) return null;
  const start = String(file || cwd || '');
  if (!start || /^(?:ssh|wsl|docker):\/\//i.test(start)) return null;
  let dir = start;
  try { if (fs.existsSync(start) && fs.statSync(start).isFile()) dir = path.dirname(start); } catch { return null; }
  if (stays(dir)) return null;
  const root = await repoRootOf(dir);
  if (!root) return null;
  const prev = (repoLocks.get(root) || Promise.resolve()).catch(() => {});
  const job = prev.then(() => workBranchIn(root, start, chat, asked));
  const tail = job.catch(() => {});
  repoLocks.set(root, tail);
  try { return await job; } finally { if (repoLocks.get(root) === tail) repoLocks.delete(root); }
}

// Asking Git takes a moment, and an agent edits many files in a row: a folder whose repository was on a branch of its
// own is not asked about again while its HEAD file says the same branch.
const settled = new Map(); // folder -> { head: the HEAD file, text }
function stays(dir) {
  const k = settled.get(keyOf(dir)); if (!k) return false;
  try { if (fs.readFileSync(k.head, 'utf8') === k.text) return true; } catch { /* moved or gone */ }
  settled.delete(keyOf(dir));
  return false;
}
function settle(target, gitDir) {
  try {
    const dir = fs.existsSync(target) && fs.statSync(target).isFile() ? path.dirname(target) : target;
    const head = path.join(gitDir, 'HEAD'); settled.set(keyOf(dir), { head, text: fs.readFileSync(head, 'utf8') });
    if (settled.size > 2000) settled.delete(settled.keys().next().value);
  } catch { /* asked again next time */ }
}

async function workBranchIn(root, target, chat, asked) {
  // No commit yet, detached HEAD, or a merge/rebase/cherry-pick in progress: the repo is left exactly as it is.
  if ((await git(root, ['rev-parse', '--verify', '--quiet', 'HEAD'])).code !== 0) return null;
  const head = (await git(root, ['rev-parse', '--abbrev-ref', 'HEAD'])).out.trim();
  if (!head || head === 'HEAD') return null;
  const gd = await git(root, ['rev-parse', '--git-dir']);
  const gitDir = gd.code === 0 ? path.resolve(root, gd.out.trim()) : path.join(root, '.git');
  if (['MERGE_HEAD', 'REBASE_HEAD', 'CHERRY_PICK_HEAD', 'rebase-merge', 'rebase-apply'].some((f) => fs.existsSync(path.join(gitDir, f)))) return null;
  const base = await defaultBranch(root);
  if (head !== base) { settle(target, gitDir); return null; } // already on a branch of its own: stay there
  // A git-ignored target (build output, a vendored file) is not the user's work: no branch for it.
  if (target && (await git(root, ['check-ignore', '--quiet', '--', target])).code === 0) return null;
  const names = await branchNames(root);
  const style = branchStyle(styleNames(root, names.all));
  let name = slugBranch(asked, style);
  for (let i = 2; names.all.includes(name); i++) name = `${slugBranch(asked, style)}-${i}`;
  const baseSha = (await git(root, ['rev-parse', 'HEAD'])).out.trim();
  // Uncommitted changes simply come along with the switch.
  const sw = await git(root, ['switch', '-c', name]);
  if (sw.code !== 0) return null;
  const list = records();
  list.push({ repo: root, branch: name, base, baseSha, chat: String(chat || ''), named: false, at: Date.now() });
  await saveRecords(list);
  return { name, from: base, repo: root, base, baseSha };
}

// The user's (or the model's) rename. A name that only misses the STYLE is allowed with force; an invalid or
// existing name never is. A pushed branch loses its upstream, and the caller is told what stays on the remote.
export async function renameBranch(cwd, { from = '', to = '', force = false } = {}) {
  const root = await repoRootOf(cwd);
  if (!root) throw new Error('This folder is not a Git repository.');
  const names = await branchNames(root);
  const head = (await git(root, ['rev-parse', '--abbrev-ref', 'HEAD'])).out.trim();
  const src = String(from || head || '').trim();
  const dst = String(to || '').trim();
  if (!src || src === 'HEAD') throw new Error('No branch to rename.');
  if (!names.local.includes(src)) throw new Error(`There is no local branch "${src}".`);
  if (!validBranchName(dst)) throw new Error(branchProblem(dst, { style: null, existing: names.all }));
  if (names.all.includes(dst) && dst !== src) throw new Error(`A branch named "${dst}" already exists.`);
  const problem = branchProblem(dst, { style: branchStyle(styleNames(root, names.all, src)), existing: names.all.filter((n) => n !== src) });
  if (problem && !force) throw new Error(problem);
  const pushed = (await git(root, ['rev-parse', '--verify', '--quiet', `refs/remotes/origin/${src}`])).code === 0;
  const r = await git(root, ['branch', '-m', src, dst]);
  if (r.code !== 0) throw new Error(`git branch -m failed: ${(r.err || r.out).trim()}`);
  let note = '';
  if (pushed) {
    await git(root, ['branch', '--unset-upstream', dst]).catch(() => {});
    note = `The old name "${src}" is still on the remote: push "${dst}" and delete the old remote branch when you are ready. If a pull request was open for "${src}", renaming the branch closes that PR on GitHub — open a new one from "${dst}".`;
  }
  const list = records();
  const rec = list.find((x) => keyOf(x.repo) === keyOf(root) && x.branch === src);
  if (rec) { rec.branch = dst; rec.named = true; await saveRecords(list); }
  return { branch: dst, from: src, pushed, note };
}

// ---------------------------------------------------------------- reading a shell line
// Split on the unquoted separators (&&, ||, ;, |, &, newlines). Quotes keep their contents together, so a commit
// message with a ";" in it is not a second command.
export function shellSegments(command) {
  const s = String(command || '');
  const out = []; let cur = ''; let q = '';
  const flush = () => { const t = cur.trim(); if (t) out.push(t); cur = ''; };
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) { cur += ch; if (ch === q && (q === "'" || s[i - 1] !== '\\')) q = ''; continue; }
    if (ch === '"' || ch === "'") { q = ch; cur += ch; continue; }
    if (ch === '&' && s[i + 1] === '&') { i++; flush(); continue; }
    if (ch === '|' && s[i + 1] === '|') { i++; flush(); continue; }
    if (ch === '&' && (s[i - 1] === '>' || s[i + 1] === '>')) { cur += ch; continue; } // 2>&1, &>: a redirect
    if (ch === '\n' || ch === '\r' || ch === ';' || ch === '|' || ch === '&') { flush(); continue; }
    cur += ch;
  }
  flush();
  return out;
}

function tokensOf(seg) {
  const out = []; let cur = ''; let q = ''; let has = false;
  for (let i = 0; i < seg.length; i++) {
    const ch = seg[i];
    if (q) { if (ch === q && (q === "'" || seg[i - 1] !== '\\')) q = ''; else cur += ch; has = true; continue; }
    if (ch === '"' || ch === "'") { q = ch; has = true; continue; }
    if (/\s/.test(ch)) { if (has) out.push(cur); cur = ''; has = false; continue; }
    cur += ch; has = true;
  }
  if (has) out.push(cur);
  return out;
}
const binName = (t) => String(t || '').replace(/\\/g, '/').split('/').pop().toLowerCase().replace(/\.exe$/, '');

// The git acts in a command line: [{ kind: 'commit'|'push'|'pr'|'mr'|'branch', dir, dry, refs?, name? }]. Handles &&, ;, |, newlines,
// quotes, `git -C dir commit`, git.exe, the PowerShell `& "C:\...\gh.exe"` form, and a shell wrapped in a shell.
export function gitCommandActs(command, depth = 0) {
  const acts = [];
  if (depth > 3) return acts;
  for (const seg of shellSegments(command)) {
    let toks = tokensOf(seg);
    while (toks.length && (toks[0] === '&' || /^\w+=/.test(toks[0]) || ['sudo', 'command', 'env', 'nohup'].includes(binName(toks[0])))) toks = toks.slice(/^\w+=/.test(toks[0]) && toks[0].includes(' ') ? 2 : 1);
    if (!toks.length) continue;
    const bin = binName(toks[0]);
    if (['powershell', 'pwsh', 'bash', 'sh', 'cmd'].includes(bin)) {
      const rest = toks.slice(1);
      const ci = rest.findIndex((t) => /^-(?:command|c|lc|lc)$/i.test(t) || /^\/c$/i.test(t));
      const inner = ci >= 0 ? rest.slice(ci + 1).join(' ') : '';
      if (inner) acts.push(...gitCommandActs(inner, depth + 1));
      continue;
    }
    if (bin === 'git') {
      let dir = ''; let sub = ''; let dry = false;
      for (let i = 1; i < toks.length; i++) {
        const t = toks[i];
        if (t === '-C') { dir = toks[++i] || ''; continue; }
        if (t === '-c' || t === '--git-dir' || t === '--work-tree' || t === '--namespace') { if (!t.includes('=')) i++; continue; }
        if (t.startsWith('--git-dir=') || t.startsWith('--work-tree=') || t.startsWith('--namespace=')) continue;
        if (t.startsWith('-')) { if (/^(?:--dry-run|--help|-h)$/.test(t)) dry = true; continue; }
        sub = t.toLowerCase();
        const rest = toks.slice(i + 1);
        if (sub === 'commit' || sub === 'push') {
          if (rest.some((x) => /^(?:--dry-run|--help|-h)$/.test(x))) dry = true;
          // refs: where a push goes ("git push origin HEAD:main" lands on main from any branch)
          acts.push({ kind: sub, dir, dry, ...(sub === 'push' ? { refs: rest.filter((x) => !x.startsWith('-')).slice(1).map((x) => x.replace(/^\+/, '').split(':').pop().replace(/^refs\/heads\//, '')) } : {}) });
        }
        // The AI's own new branch: git switch -c name, git checkout -b name.
        const at = rest.findIndex((x) => (sub === 'switch' && /^(?:-c|-C|--create|--force-create)$/.test(x)) || (sub === 'checkout' && /^-[bB]$/.test(x)));
        if (at >= 0 && rest[at + 1]) acts.push({ kind: 'branch', dir, dry: false, name: rest[at + 1] });
        break;
      }
      continue;
    }
    if (bin === 'gh' || bin === 'glab') {
      const words = toks.slice(1).filter((t) => !t.startsWith('-')).map((t) => t.toLowerCase());
      if (bin === 'gh' && words[0] === 'pr' && words.includes('create')) acts.push({ kind: 'pr', dir: '', dry: false });
      if (bin === 'glab' && words[0] === 'mr' && words.includes('create')) acts.push({ kind: 'mr', dir: '', dry: false });
    }
  }
  return acts;
}

// Synchronous, for the approval check (public/approval.js ctx.renamePushed): is this branch on the origin remote?
export function currentBranchSync(cwd) {
  try { const r = spawnSync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { cwd, encoding: 'utf8', timeout: 5000, windowsHide: true }); return r.status === 0 ? String(r.stdout || '').trim() : ''; } catch { return ''; }
}
export function pushedSync(cwd, branch) {
  if (!branch || branch === 'HEAD') return false;
  try { const r = spawnSync('git', ['rev-parse', '--verify', '--quiet', `refs/remotes/origin/${branch}`], { cwd, encoding: 'utf8', timeout: 5000, windowsHide: true }); return r.status === 0; } catch { return false; }
}
