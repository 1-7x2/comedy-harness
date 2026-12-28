// Git for the Files pane: the working tree (staged and not), a file's diff as hunks, staging, unstaging or throwing
// away one hunk or a whole file, committing, the log, pull and push. Every command is git itself, run in the
// project folder with arguments (never a shell line).
import path from 'node:path';
import { spawn } from 'node:child_process';
import { probeGhCli, ghGitArgs, ghSetupRequiredError, withDirOnPath } from './github.js';

export function git(cwd, args, { input, timeout = 60000, env = null } = {}) {
  return new Promise((resolve) => {
    const ch = spawn('git', ['-c', 'core.quotepath=off', '-c', 'color.ui=never', ...args], {
      cwd,
      windowsHide: true,
      env: { ...(env || process.env), GIT_TERMINAL_PROMPT: '0', GIT_OPTIONAL_LOCKS: '0' },
    });
    let out = ''; let err = ''; ch.stdout.setEncoding('utf8'); ch.stderr.setEncoding('utf8'); // (a letter can arrive in two pieces, and a part of a diff goes back into Git)
    const t = setTimeout(() => { ch.kill(); err += '\n(timed out)'; }, timeout);
    ch.stdout.on('data', (d) => { out += d; if (out.length > 8e6) ch.kill(); });
    ch.stderr.on('data', (d) => { err += d; });
    ch.on('error', (e) => { clearTimeout(t); resolve({ code: -1, out: '', err: e.message }); });
    ch.on('close', (code) => { clearTimeout(t); resolve({ code, out, err: err.trim() }); });
    if (input != null) { ch.stdin.on('error', () => {}); ch.stdin.end(input); }
  });
}

export function isGitHubHttpsUrl(url) {
  return /^https?:\/\/(?:[^/@]+@)?github\.com\//i.test(String(url || '').trim());
}

export async function remoteUrl(cwd, remote = 'origin') {
  const r = await git(cwd, ['remote', 'get-url', remote]);
  return r.code === 0 ? r.out.trim() : '';
}

export async function ghGitAuth(cwd, { useGhCli = false, url = '', probe = probeGhCli, platform = process.platform } = {}) {
  if (!useGhCli) return { prefixArgs: [], env: null };
  const target = url || (cwd ? await remoteUrl(cwd) : '');
  if (!isGitHubHttpsUrl(target)) return { prefixArgs: [], env: null };
  const gh = await probe();
  if (!gh?.installed || !gh?.token) throw ghSetupRequiredError(gh || {}, { platform, action: 'git' });
  return {
    prefixArgs: ghGitArgs(gh.bin || 'gh'),
    env: gh.bin && path.isAbsolute(gh.bin) ? withDirOnPath(process.env, path.dirname(gh.bin)) : null,
  };
}
const must = (r, what) => { if (r.code !== 0) throw new Error(`${what} failed: ${(r.err || r.out).split('\n').filter(Boolean).slice(-3).join(' ')}`); return r.out; };
const safePath = (p) => { const s = String(p || ''); if (!s || s.startsWith('-') || /\0/.test(s)) throw new Error('Not a file path.'); return s; };

// Git names a changed file from the top of the repository, also when the project is a folder further down. And it reads [id] and *
// in a name as a pattern: throwing away app/[id]/page.js took app/i/page.js along. So: from the top, and to the letter.
export const fileSpec = (p) => { const s = String(p || ''); if (!s || /\0/.test(s)) throw new Error('Not a file path.'); return `:(top,literal)${s}`; };
export async function topOf(cwd) { const r = await git(cwd, ['rev-parse', '--show-toplevel']); return r.code === 0 && r.out.trim() ? path.resolve(r.out.replace(/\r?\n$/, '')) : cwd; }

// { isRepo, branch, upstream, ahead, behind, files: [{ path, from, x, y, staged, unstaged, untracked, code }] }
export async function status(cwd) {
  const r = await git(cwd, ['status', '--porcelain=v1', '-b', '-z']);
  if (r.code !== 0) return { isRepo: false, files: [] };
  const parts = r.out.split('\0').filter(Boolean);
  const out = { isRepo: true, branch: '', upstream: '', ahead: 0, behind: 0, files: [] };
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (p.startsWith('## ')) {
      const m = /^## (?:No commits yet on )?(\S+?)(?:\.\.\.(\S+))?(?: (.*))?$/.exec(p); // (a name can have dots: release/1.2)
      if (m) Object.assign(out, { branch: m[1], upstream: m[2] || '', ahead: Number(/\bahead (\d+)/.exec(m[3])?.[1] || 0), behind: Number(/\bbehind (\d+)/.exec(m[3])?.[1] || 0) });
      continue;
    }
    const x = p[0]; const y = p[1]; const path = p.slice(3);
    let from = '';
    if (x === 'R' || x === 'C') from = parts[++i] || '';
    out.files.push({ path, from, x, y, code: `${x}${y}`.trim() || 'M', staged: x !== ' ' && x !== '?', unstaged: y !== ' ' && y !== '?' ? true : x === '?', untracked: x === '?' });
  }
  return out;
}

// A file's diff (staged: what is staged; else the working tree against the index) as hunks:
// { header: ['diff --git …', '--- a/…', '+++ b/…'], hunks: [{ head: '@@ -1,3 +1,4 @@', lines: [' x', '-y', '+z'] }], binary }
// raw: with the line ends as they are, for a patch.
export async function fileDiff(cwd, file, { staged = false, untracked = false, raw = false } = {}) {
  const spec = fileSpec(file);
  const r = untracked
    ? await git(await topOf(cwd), ['diff', '--no-index', '--no-color', '--', process.platform === 'win32' ? 'NUL' : '/dev/null', String(file)])
    : await git(cwd, ['diff', '--no-color', '--no-ext-diff', ...(staged ? ['--cached'] : []), '--', spec]);
  if (r.code !== 0 && !(untracked && r.code === 1)) throw new Error(r.err || 'git diff failed');
  return parseDiff(r.out, { raw });
}
export function parseDiff(text, { raw = false } = {}) {
  const lines = (raw ? String(text) : String(text).replace(/\r/g, '')).split('\n');
  const out = { header: [], hunks: [], binary: /^Binary files /m.test(text) };
  let cur = null;
  for (const l of lines) {
    if (l.startsWith('@@')) { cur = { head: l, lines: [] }; out.hunks.push(cur); continue; }
    if (!cur) { if (l) out.header.push(l); continue; }
    if (l === '' ) continue;
    if (/^[ +\-\\]/.test(l)) cur.lines.push(l);
  }
  return out;
}
// One hunk as a patch git apply takes.
export function hunkPatch(diff, i) {
  const h = diff.hunks[i];
  if (!h) throw new Error('This part of the change isn’t there anymore.');
  const header = diff.header.filter((l) => /^(diff --git|--- |\+\+\+ |new file mode|deleted file mode|old mode|new mode|index )/.test(l));
  return `${[...header, h.head, ...h.lines].join('\n')}\n`;
}
// action: stage (index gets it), unstage (index loses it), discard (the working tree loses it).
export async function applyHunk(cwd, file, i, action) {
  const staged = action === 'unstage';
  const d = await fileDiff(cwd, file, { staged, raw: true });
  const patch = hunkPatch(d, Number(i));
  const args = action === 'stage' ? ['apply', '--cached', '--whitespace=nowarn', '-'] : action === 'unstage' ? ['apply', '--cached', '--reverse', '--whitespace=nowarn', '-'] : ['apply', '--reverse', '--whitespace=nowarn', '-'];
  must(await git(await topOf(cwd), args, { input: patch }), `git apply (${action})`); // (in a folder further down, git apply leaves out what is above it)
  return true;
}
export async function stageFile(cwd, file) { must(await git(cwd, ['add', '--', fileSpec(file)]), 'git add'); return true; }
// Everything at once. Files in a merge conflict are left out both ways: staging one calls it resolved, and taking it
// out again throws the two sides away. (The others are named one by one: "everything except this file" still made
// Git 2.56 mark that file as resolved.)
const UNMERGED = /^(DD|AU|UD|UA|DU|AA|UU)$/;
async function onAll(cwd, args, pick) {
  const files = (await status(cwd)).files.filter((f) => !UNMERGED.test(`${f.x}${f.y}`) && pick(f));
  const input = [...new Set(files.flatMap((f) => [f.path, f.from]).filter(Boolean))].map((f) => `:(top,literal)${f}`).join('\0');
  if (input) must(await git(cwd, [...args, '--pathspec-from-file=-', '--pathspec-file-nul'], { input }), `git ${args[0]}`);
  return true;
}
export const stageAll = (cwd) => onAll(cwd, ['add', '-A'], (f) => f.unstaged || f.untracked);
export async function unstageAll(cwd) {
  const born = (await git(cwd, ['rev-parse', '--verify', '--quiet', 'HEAD'])).code === 0; // (before the first commit there is nothing to go back to)
  return onAll(cwd, born ? ['restore', '--staged'] : ['rm', '-r', '--cached', '--quiet'], (f) => f.staged);
}
export async function unstageFile(cwd, file) { const r = await git(cwd, ['restore', '--staged', '--', fileSpec(file)]); if (r.code !== 0) must(await git(cwd, ['rm', '-r', '--cached', '--quiet', '--', fileSpec(file)]), 'git restore --staged'); return true; }
export async function discardFile(cwd, file, { untracked = false } = {}) {
  if (untracked) must(await git(cwd, ['clean', '-f', ...(/[\\/]$/.test(String(file)) ? ['-d'] : []), '--', fileSpec(file)]), 'git clean');
  else must(await git(cwd, ['restore', '--', fileSpec(file)]), 'git restore');
  return true;
}
export async function stagedDiff(cwd) { return (await git(cwd, ['diff', '--cached', '--no-color', '--stat', '--patch'])).out; }
export async function commit(cwd, message) {
  const msg = String(message || '').trim();
  if (!msg) throw new Error('A commit needs a message.');
  return must(await git(cwd, ['commit', '-F', '-'], { input: msg }), 'git commit').trim();
}
// Commit only these files (new, changed or deleted), whatever else is staged: the project panel's commit dialog.
// The paths go through stdin, so a long list never meets the command-line limit.
export async function commitFiles(cwd, files, message) {
  const msg = String(message || '').trim();
  if (!msg) throw new Error('A commit needs a message.');
  const list = [...new Set((Array.isArray(files) ? files : []).map(String).filter((f) => f && !/\0/.test(f)))];
  if (!list.length) throw new Error('Pick at least one file to commit.');
  const input = list.map(fileSpec).join('\0');
  must(await git(cwd, ['add', '-A', '--pathspec-from-file=-', '--pathspec-file-nul'], { input }), 'git add');
  return must(await git(cwd, ['commit', '-m', msg, '--pathspec-from-file=-', '--pathspec-file-nul'], { input }), 'git commit').trim();
}
export async function log(cwd, n = 20) {
  const r = await git(cwd, ['log', `-n${Math.min(Number(n) || 20, 200)}`, '--pretty=format:%h%x09%an%x09%ar%x09%at%x09%s']);
  return r.code !== 0 ? [] : r.out.split('\n').filter(Boolean).map((l) => { const [hash, author, when, at, ...s] = l.split('\t'); return { hash, author, when, at: Number(at) * 1000 || 0, subject: s.join('\t') }; });
}
export async function pull(cwd, opts = {}) {
  const { prefixArgs, env } = await ghGitAuth(cwd, opts);
  return must(await git(cwd, [...prefixArgs, 'pull', '--ff-only'], { timeout: 180000, env }), 'git pull').trim() || 'Up to date.';
}
export async function push(cwd, opts = {}) {
  const { prefixArgs, env } = await ghGitAuth(cwd, opts);
  const r = await git(cwd, [...prefixArgs, 'push'], { timeout: 180000, env });
  if (r.code !== 0 && /no upstream branch/i.test(r.err)) {
    const b = (await git(cwd, ['rev-parse', '--abbrev-ref', 'HEAD'])).out.trim();
    return must(await git(cwd, [...prefixArgs, 'push', '-u', 'origin', b], { timeout: 180000, env }), 'git push').trim() || `Pushed ${b}`;
  }
  return (must(r, 'git push').trim() || r.err || 'Pushed');
}
// The GitHub repository of the origin remote: { owner, repo } or null.
export async function githubRepo(cwd) {
  const r = await git(cwd, ['remote', 'get-url', 'origin']);
  const m = /github\.com(?::\d+)?[/:]([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/i.exec(r.out.trim());
  return m ? { owner: m[1], repo: m[2] } : null;
}
// A pull request's branch, checked out locally as pr-<n>.
export async function checkoutPr(cwd, n, opts = {}) {
  const num = Number(n);
  if (!Number.isInteger(num) || num <= 0) throw new Error('Not a pull request number.');
  const { prefixArgs, env } = await ghGitAuth(cwd, opts);
  must(await git(cwd, [...prefixArgs, 'fetch', 'origin', `pull/${num}/head:pr-${num}`], { timeout: 180000, env }), 'git fetch');
  must(await git(cwd, ['checkout', `pr-${num}`]), 'git checkout');
  return `pr-${num}`;
}

const safeRef = (b) => {
  const s = String(b || '').trim();
  if (!s || s.startsWith('-') || /[\s~^:?*[\]\\@{}\0]/.test(s) || s.includes('..')) throw new Error('Invalid branch name.');
  return s;
};

export async function headSha(cwd) {
  const r = await git(cwd, ['rev-parse', 'HEAD']);
  return r.code === 0 ? r.out.trim() : '';
}

export async function branches(cwd) {
  const [cur, def, loc, rem] = await Promise.all([
    git(cwd, ['rev-parse', '--abbrev-ref', 'HEAD']),
    git(cwd, ['symbolic-ref', '--short', 'refs/remotes/origin/HEAD']),
    git(cwd, ['for-each-ref', '--sort=-committerdate', '--format=%(refname:short)%09%(upstream:short)%09%(committerdate:relative)%09%(committerdate:unix)', 'refs/heads']),
    git(cwd, ['for-each-ref', '--sort=-committerdate', '--format=%(refname:short)', 'refs/remotes/origin']),
  ]);
  const current = cur.code === 0 ? cur.out.trim() : '';
  const defaultBranch = def.code === 0 ? def.out.trim().replace(/^origin\//, '') : (['main', 'master'].find((b) => loc.out.includes(`${b}\t`)) || 'main');
  const local = loc.code === 0 ? loc.out.split('\n').filter(Boolean).map((l) => {
    const [name, upstream = '', when = '', at = ''] = l.split('\t');
    return { name, upstream, when, at: Number(at) * 1000 || 0, current: name === current }; // (when: Git's own words, English; at: for the page's)
  }) : [];
  const remote = rem.code === 0 ? rem.out.split('\n').filter((l) => l && l !== 'origin' && !l.endsWith('/HEAD')).map((l) => l.replace(/^origin\//, '')) : [];
  return { current, defaultBranch, local, remote: [...new Set(remote)] };
}

export async function switchBranch(cwd, name) {
  const b = safeRef(name);
  const r = await git(cwd, ['checkout', b]);
  if (r.code !== 0) {
    // Try tracking remote branch origin/<b> if not local yet
    const r2 = await git(cwd, ['checkout', '-t', `origin/${b}`]);
    if (r2.code !== 0) must(r, `git checkout ${b}`);
  }
  return b;
}

export async function createBranch(cwd, name, base = '') {
  const b = safeRef(name);
  const args = ['checkout', '-b', b];
  if (base) args.push(safeRef(base));
  must(await git(cwd, args), `git checkout -b ${b}`);
  return b;
}

export async function deleteBranch(cwd, name, { force = false } = {}) {
  const b = safeRef(name);
  must(await git(cwd, ['branch', force ? '-D' : '-d', b]), `git branch delete ${b}`);
  return b;
}

export async function conflicts(cwd) {
  const r = await git(cwd, ['diff', '--name-only', '--diff-filter=U']);
  return r.code === 0 ? r.out.split('\n').map((s) => s.trim()).filter(Boolean) : [];
}

export async function mergeBase(cwd, base = '', opts = {}) {
  const target = base ? safeRef(base) : (await branches(cwd)).defaultBranch;
  const { prefixArgs, env } = await ghGitAuth(cwd, opts);
  await git(cwd, [...prefixArgs, 'fetch', 'origin', target], { timeout: 120000, env });
  const ref = (await git(cwd, ['rev-parse', '--verify', `origin/${target}`])).code === 0 ? `origin/${target}` : target;
  const r = await git(cwd, ['merge', '--no-edit', ref]);
  const conf = await conflicts(cwd);
  if (r.code !== 0) {
    if (conf.length) return { ok: false, conflicts: conf, message: `Merge conflicts in ${conf.length} file${conf.length === 1 ? '' : 's'}: ${conf.join(', ')}` };
    must(r, `git merge ${ref}`);
  }
  return { ok: true, conflicts: [], message: (r.out || '').trim() || `Merged ${ref}.` };
}

export async function abortMerge(cwd) {
  must(await git(cwd, ['merge', '--abort']), 'git merge --abort');
  return true;
}

export async function stashList(cwd) {
  const r = await git(cwd, ['stash', 'list', '--pretty=format:%cr%x09%ct%x09%H%x09%gs']);
  if (r.code !== 0) return [];
  return r.out.split('\n').filter(Boolean).map((l, idx) => {
    const [when = '', at = '', hash = '', ...message] = l.split('\t');
    return { index: idx, ref: `stash@{${idx}}`, when, at: Number(at) * 1000 || 0, message: message.join('\t'), hash };
  });
}
// Stashes are numbered from the newest, so one made meanwhile (a terminal, another window) moves them all by one. With
// the stash's own hash the right one is found again, and never another one popped or dropped in its place.
async function stashAt(cwd, index, hash) {
  if (!hash) return `stash@{${Math.max(0, Number(index) || 0)}}`;
  const s = (await stashList(cwd)).find((x) => x.hash === hash);
  if (!s) throw new Error('That stash is gone.');
  return s.ref;
}
// What is in a stash, new files included: [{ path, hunks, binary }] (the hunks as in fileDiff). more: files left out.
export async function stashShow(cwd, index = 0, { hash = '', max = 60 } = {}) {
  const ref = await stashAt(cwd, index, hash);
  const args = ['stash', 'show', '-p', '--no-color', '--no-ext-diff'];
  let r = await git(cwd, [...args, '--include-untracked', ref]);
  if (r.code !== 0) r = await git(cwd, [...args, ref]); // (Git older than 2.32 can't show the new files)
  const files = filesOfDiff(must(r, 'git stash show'));
  return { files: files.slice(0, max), more: Math.max(0, files.length - max) };
}
// A diff of several files, file by file.
export function filesOfDiff(text) {
  return String(text || '').replace(/\r/g, '').split(/^(?=diff --git )/m).filter((p) => p.startsWith('diff --git ')).map((p) => {
    const d = parseDiff(p);
    const named = (re) => { const l = d.header.find((h) => re.test(h)); const f = l ? l.replace(re, '').replace(/\t$/, '') : ''; return f && f !== '/dev/null' ? f.replace(/^"|"$/g, '').replace(/^[ab]\//, '') : ''; };
    return { path: named(/^\+\+\+ /) || named(/^--- /) || named(/^rename to /) || /^diff --git "?a\/(.+?)"? "?b\/\1"?$/.exec(d.header[0] || '')?.[1] || '', hunks: d.hunks, binary: d.binary };
  });
}

export async function stashPush(cwd, { message = '', includeUntracked = true } = {}) {
  const args = ['stash', 'push'];
  if (includeUntracked) args.push('-u');
  if (String(message || '').trim()) args.push('-m', String(message).trim().slice(0, 200));
  return must(await git(cwd, args), 'git stash push').trim() || 'Saved stash.';
}

export async function stashPop(cwd, index = 0, hash = '') {
  return must(await git(cwd, ['stash', 'pop', await stashAt(cwd, index, hash)]), 'git stash pop').trim() || 'Restored stash.';
}

// Brings the changes back and keeps the stash.
export async function stashApply(cwd, index = 0, hash = '') {
  return must(await git(cwd, ['stash', 'apply', await stashAt(cwd, index, hash)]), 'git stash apply').trim() || 'Restored stash.';
}

export async function stashDrop(cwd, index = 0, hash = '') {
  return must(await git(cwd, ['stash', 'drop', await stashAt(cwd, index, hash)]), 'git stash drop').trim() || 'Dropped stash.';
}

export async function cloneRepo(url, dest, { branch = '', ...ghOpts } = {}) {
  const u = String(url || '').trim();
  if (!u || !/^(https?:\/\/|git@|ssh:\/\/)/i.test(u)) throw new Error('Only https:// or ssh:// Git repository URLs can be cloned.');
  const target = safePath(dest);
  const { prefixArgs, env } = await ghGitAuth('', { ...ghOpts, url: u });
  const args = [...prefixArgs, 'clone', ...(branch ? ['-b', safeRef(branch)] : []), '--', u, target];
  const r = await git(process.cwd(), args, { timeout: 300000, env });
  must(r, 'git clone');
  return { path: target, output: (r.out || r.err || 'Cloned.').trim() };
}
