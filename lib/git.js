// Git for the Files pane: the working tree (staged and not), a file's diff as hunks, staging, unstaging or throwing
// away one hunk or a whole file, committing, the log, pull and push. Every command is git itself, run in the
// project folder with arguments (never a shell line).
import { spawn } from 'node:child_process';

export function git(cwd, args, { input, timeout = 60000 } = {}) {
  return new Promise((resolve) => {
    const ch = spawn('git', ['-c', 'core.quotepath=off', '-c', 'color.ui=never', ...args], { cwd, windowsHide: true, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_OPTIONAL_LOCKS: '0' } });
    let out = ''; let err = '';
    const t = setTimeout(() => { ch.kill(); err += '\n(timed out)'; }, timeout);
    ch.stdout.on('data', (d) => { out += d; if (out.length > 8e6) ch.kill(); });
    ch.stderr.on('data', (d) => { err += d; });
    ch.on('error', (e) => { clearTimeout(t); resolve({ code: -1, out: '', err: e.message }); });
    ch.on('close', (code) => { clearTimeout(t); resolve({ code, out, err: err.trim() }); });
    if (input != null) { ch.stdin.on('error', () => {}); ch.stdin.end(input); }
  });
}
const must = (r, what) => { if (r.code !== 0) throw new Error(`${what} failed: ${(r.err || r.out).split('\n').filter(Boolean).slice(-3).join(' ')}`); return r.out; };
const safePath = (p) => { const s = String(p || ''); if (!s || s.startsWith('-') || /\0/.test(s)) throw new Error('Not a file path.'); return s; };

// { isRepo, branch, upstream, ahead, behind, files: [{ path, from, x, y, staged, unstaged, untracked, code }] }
export async function status(cwd) {
  const r = await git(cwd, ['status', '--porcelain=v1', '-b', '-z']);
  if (r.code !== 0) return { isRepo: false, files: [] };
  const parts = r.out.split('\0').filter(Boolean);
  const out = { isRepo: true, branch: '', upstream: '', ahead: 0, behind: 0, files: [] };
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (p.startsWith('## ')) {
      const m = /^## (?:No commits yet on )?([^.\s]+)(?:\.\.\.(\S+))?(?: \[(?:ahead (\d+))?(?:, )?(?:behind (\d+))?\])?/.exec(p);
      if (m) Object.assign(out, { branch: m[1], upstream: m[2] || '', ahead: Number(m[3] || 0), behind: Number(m[4] || 0) });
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
export async function fileDiff(cwd, file, { staged = false, untracked = false } = {}) {
  const f = safePath(file);
  const r = untracked
    ? await git(cwd, ['diff', '--no-index', '--no-color', '--', process.platform === 'win32' ? 'NUL' : '/dev/null', f])
    : await git(cwd, ['diff', '--no-color', '--no-ext-diff', ...(staged ? ['--cached'] : []), '--', f]);
  if (r.code !== 0 && !(untracked && r.code === 1)) throw new Error(r.err || 'git diff failed');
  return parseDiff(r.out);
}
export function parseDiff(text) {
  const lines = String(text).replace(/\r/g, '').split('\n');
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
  if (!h) throw new Error('No such part of the change.');
  const header = diff.header.filter((l) => /^(diff --git|--- |\+\+\+ |new file mode|deleted file mode|old mode|new mode|index )/.test(l));
  return `${[...header, h.head, ...h.lines].join('\n')}\n`;
}
// action: stage (index gets it), unstage (index loses it), discard (the working tree loses it).
export async function applyHunk(cwd, file, i, action) {
  const staged = action === 'unstage';
  const d = await fileDiff(cwd, file, { staged });
  const patch = hunkPatch(d, Number(i));
  const args = action === 'stage' ? ['apply', '--cached', '--whitespace=nowarn', '-'] : action === 'unstage' ? ['apply', '--cached', '--reverse', '--whitespace=nowarn', '-'] : ['apply', '--reverse', '--whitespace=nowarn', '-'];
  must(await git(cwd, args, { input: patch }), `git apply (${action})`);
  return true;
}
export async function stageFile(cwd, file) { must(await git(cwd, ['add', '--', safePath(file)]), 'git add'); return true; }
export async function unstageFile(cwd, file) { const r = await git(cwd, ['restore', '--staged', '--', safePath(file)]); if (r.code !== 0) must(await git(cwd, ['rm', '--cached', '--quiet', '--', safePath(file)]), 'git restore --staged'); return true; }
export async function discardFile(cwd, file, { untracked = false } = {}) {
  if (untracked) must(await git(cwd, ['clean', '-f', '--', safePath(file)]), 'git clean');
  else must(await git(cwd, ['restore', '--', safePath(file)]), 'git restore');
  return true;
}
export async function stagedDiff(cwd) { return (await git(cwd, ['diff', '--cached', '--no-color', '--stat', '--patch'])).out; }
export async function commit(cwd, message) {
  const msg = String(message || '').trim();
  if (!msg) throw new Error('A commit needs a message.');
  return must(await git(cwd, ['commit', '-F', '-'], { input: msg }), 'git commit').trim();
}
export async function log(cwd, n = 20) {
  const r = await git(cwd, ['log', `-n${Math.min(Number(n) || 20, 200)}`, '--date=relative', '--pretty=format:%h%x09%an%x09%ad%x09%s']);
  return r.code !== 0 ? [] : r.out.split('\n').filter(Boolean).map((l) => { const [hash, author, when, ...s] = l.split('\t'); return { hash, author, when, subject: s.join('\t') }; });
}
export async function pull(cwd) { return must(await git(cwd, ['pull', '--ff-only'], { timeout: 180000 }), 'git pull').trim() || 'Up to date.'; }
export async function push(cwd) { const r = await git(cwd, ['push'], { timeout: 180000 }); if (r.code !== 0 && /no upstream branch/i.test(r.err)) { const b = (await git(cwd, ['rev-parse', '--abbrev-ref', 'HEAD'])).out.trim(); return must(await git(cwd, ['push', '-u', 'origin', b], { timeout: 180000 }), 'git push').trim() || `Pushed ${b}.`; } return (must(r, 'git push').trim() || r.err || 'Pushed.'); }
// The GitHub repository of the origin remote: { owner, repo } or null.
export async function githubRepo(cwd) {
  const r = await git(cwd, ['remote', 'get-url', 'origin']);
  const m = /github\.com[/:]([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/i.exec(r.out.trim());
  return m ? { owner: m[1], repo: m[2] } : null;
}
// A pull request's branch, checked out locally as pr-<n>.
export async function checkoutPr(cwd, n) {
  const num = Number(n);
  if (!Number.isInteger(num) || num <= 0) throw new Error('Not a pull request number.');
  must(await git(cwd, ['fetch', 'origin', `pull/${num}/head:pr-${num}`], { timeout: 180000 }), 'git fetch');
  must(await git(cwd, ['checkout', `pr-${num}`]), 'git checkout');
  return `pr-${num}`;
}
