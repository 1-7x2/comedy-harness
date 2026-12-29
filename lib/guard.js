// What the server's file and command tools remember per chat, and the integrity checks built on it.
//
// From DeepSeek Harness (dsh-fs-observation-policy, studied with Reverse Engineer Anything): each session records
// which files it has seen and at which version. Overwriting a file needs a read first, and a change by line number
// needs the file unchanged since that read. DeepSeek Harness also loads a sub-folder's AGENTS.md when a tool first
// touches that folder; Comedy Harness does that too (folderRules), so project rules arrive when they are needed
// instead of all up front.
//
// On top of that, the integrity rules in public/integrity.js: existing tests can grow but not change, shrink or be
// skipped, and existing files are edited, not rewritten, unless the user's own message allows it.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { isTestPath, countSkips, fakeTestScript, testChangeProblem } from '../public/integrity.js';
import { scopedRulesFor } from './rules.js';
import { canonicalPath } from './filelock.js';

const sessions = new Map(); // chat id -> { seen: Map(file -> { hash, mtimeMs, stale }), created: Set(file), rules: Set(rule file) }
const keyOf = (f) => (/^(?:ssh|wsl|docker|devcontainer):\/\//i.test(String(f || '')) ? String(f).toLowerCase() : canonicalPath(f));
const hash = (text) => crypto.createHash('sha1').update(String(text).replace(/^\ufeff/, '')).digest('hex'); // (a byte order mark is not part of what was read)
const normalizeSeen = (v) => (typeof v === 'string'
  ? { hash: v, mtimeMs: null, stale: false }
  : { hash: String(v?.hash || ''), mtimeMs: typeof v?.mtimeMs === 'number' && Number.isFinite(v.mtimeMs) ? v.mtimeMs : null, stale: !!v?.stale, ...(Array.isArray(v?.parts) && v.total ? { parts: v.parts, total: Number(v.total) } : {}) });
// Kept on disk per chat (configureGuard): <data>/guard/<chat>.json, written a moment after a change.
let guardDir = '';
const SAFE_ID = /^[\w.-]{1,100}$/;
export function configureGuard({ dataDir } = {}) { guardDir = dataDir ? path.join(dataDir, 'guard') : ''; }
const fileOf = (k) => (guardDir && SAFE_ID.test(k) && k !== 'default' ? path.join(guardDir, `${k}.json`) : '');
const timers = new Map();
function persist(k) {
  const f = fileOf(k);
  if (!f || timers.has(k)) return;
  timers.set(k, setTimeout(() => {
    timers.delete(k);
    const s = sessions.get(k);
    if (!s) return;
    try {
      fs.mkdirSync(guardDir, { recursive: true });
      const seen = [...s.seen.entries()].slice(-2000);
      fs.writeFileSync(f, JSON.stringify({ seen, created: [...s.created].slice(-2000), rules: [...s.rules] }));
    } catch { /* a cache: losing it only means reading a file again */ }
  }, 1500).unref?.() || true);
}
function state(id) {
  const k = String(id || 'default');
  let s = sessions.get(k);
  if (!s) {
    s = { seen: new Map(), created: new Set(), rules: new Set() };
    const f = fileOf(k);
    if (f) { try { const j = JSON.parse(fs.readFileSync(f, 'utf8')); s.seen = new Map((j.seen || []).map(([fk, fv]) => [fk, normalizeSeen(fv)])); s.created = new Set(j.created || []); s.rules = new Set(j.rules || []); } catch { /* none yet */ } }
    sessions.set(k, s);
  }
  if (sessions.size > 500) sessions.delete(sessions.keys().next().value);
  return s;
}
// A deleted chat's record goes with it.
export function dropGuard(id) { sessions.delete(String(id)); const f = fileOf(String(id)); if (f) { try { fs.unlinkSync(f); } catch { /* none */ } } }

// The tool saw (or wrote) this content of the file (plus optional mtimeMs from stat). A read that showed only some of
// its lines says which: { from, to, total }; parts of the same version add up (unseen).
const statMtime = (f) => { if (/^(?:ssh|wsl|docker):\/\//i.test(String(f || ''))) return null; try { return fs.statSync(f).mtimeMs; } catch { return null; } };
export function observe(id, file, text, opts = null) {
  const mtimeMs = typeof opts === 'number' ? opts : opts?.mtimeMs ?? statMtime(file);
  const now = hash(text); const seen = state(id).seen; let parts = null;
  if (opts?.total) {
    const old = seen.has(keyOf(file)) ? normalizeSeen(seen.get(keyOf(file))) : null;
    if (!(old && old.hash === now && !old.parts)) { // (seen whole before: it stays whole)
      parts = [];
      for (const p of [...(old?.hash === now ? old.parts : []), [opts.from, opts.to]].filter((x) => x[1] >= x[0]).sort((a, b) => a[0] - b[0])) { const l = parts.at(-1); if (l && p[0] <= l[1] + 1) l[1] = Math.max(l[1], p[1]); else parts.push([...p]); }
      if (parts.length === 1 && parts[0][0] <= 1 && parts[0][1] >= opts.total) parts = null;
    }
  }
  seen.set(keyOf(file), { hash: now, mtimeMs: typeof mtimeMs === 'number' && Number.isFinite(mtimeMs) ? mtimeMs : null, stale: false, ...(parts ? { parts, total: opts.total } : {}) });
  persist(String(id || 'default'));
}
export function markCreated(id, file) { state(id).created.add(keyOf(file)); persist(String(id || 'default')); }
// 'unread' (never seen in this chat), 'stale' (changed since it was seen) or 'fresh'.
export function freshness(id, file, text, opts = null) {
  const raw = state(id).seen.get(keyOf(file));
  if (raw === undefined) return 'unread';
  const e = normalizeSeen(raw);
  if (e.stale || e.hash !== hash(text)) return 'stale';
  const mtimeMs = typeof opts === 'number' ? opts : opts?.mtimeMs;
  if (typeof mtimeMs === 'number' && Number.isFinite(mtimeMs) && e.mtimeMs != null && Math.abs(mtimeMs - e.mtimeMs) > 2) return 'stale';
  return 'fresh';
}
// The lines of a file this chat has not been shown ("lines 301-5000"), or '' when it saw all of it.
export function unseen(id, file) {
  const raw = state(id).seen.get(keyOf(file)); const e = raw === undefined ? null : normalizeSeen(raw); if (!e?.parts) return '';
  const gaps = []; let next = 1; for (const [a, b] of e.parts) { if (a > next) gaps.push([next, a - 1]); next = b + 1; } if (next <= e.total) gaps.push([next, e.total]);
  return gaps.length ? `line${gaps.length > 1 || gaps[0][0] !== gaps[0][1] ? 's' : ''} ${gaps.map(([a, b]) => (a === b ? a : `${a}-${b}`)).join(', ')}` : '';
}
export function observedInfo(id, file) {
  const raw = state(id).seen.get(keyOf(file));
  return raw === undefined ? null : normalizeSeen(raw);
}
// External change (workspace watcher, rewind, hunk revert): mark affected sessions stale so the next edit requires
// a fresh read_file. Skips sessions whose own last write already matches the file's content hash and mtimeMs.
export function markStale(file, { mtimeMs = null, hash: curHash = null, text = null, force = false } = {}) {
  const key = keyOf(file);
  if (!key) return 0;
  const diskHash = curHash ?? (text != null ? hash(text) : null);
  let count = 0;
  for (const [k, s] of sessions) {
    if (!s.seen.has(key)) continue;
    const e = normalizeSeen(s.seen.get(key));
    let changed = false;
    if (force) changed = true;
    else if (diskHash != null) {
      if (e.hash !== diskHash) changed = true;
      else if (mtimeMs != null && e.mtimeMs != null && Math.abs(mtimeMs - e.mtimeMs) > 10) changed = true;
    } else if (mtimeMs != null) {
      if (e.mtimeMs == null || Math.abs(mtimeMs - e.mtimeMs) > 10) changed = true;
    } else {
      changed = true;
    }
    if (changed) {
      e.stale = true;
      s.seen.set(key, e);
      persist(k);
      count++;
    }
  }
  return count;
}
export const staleReadError = (file) => `${file} changed since you read it, read it again before editing.`;
// Made by an AI in this chat: the server saw it created, or the app's record of this chat's files says so
// (turn.created survives a server restart).
export function createdHere(id, file, ws, turn) {
  if (state(id).created.has(keyOf(file))) return true;
  const base = ws && fs.existsSync(ws) ? ws : process.cwd();
  return (turn?.created || []).some((p) => keyOf(path.resolve(base, String(p))) === keyOf(file));
}

const rel = (ws, file) => (ws ? path.relative(path.resolve(ws), file) || path.basename(file) : file).split(path.sep).join('/');
const lineCount = (t) => String(t || '').split(/\r?\n/).length;

// Why this change to a file is refused, or null when it is fine.
//   kind: 'write' (write_file), 'edit' (edit_file / multi_edit / line edits), 'patch', 'delete'
export function changeProblem({ id, ws, turn, file, kind, existed, before = '', after = '' }) {
  const name = rel(ws, file);
  const mine = createdHere(id, file, ws, turn);
  const allowTests = !!turn?.allowTests;
  const allowRewrite = !!turn?.allowRewrite;

  // Tests: switching them off is never fine without the user's say-so, wherever it happens.
  if (!allowTests && countSkips(after) > countSkips(before)) {
    return `Refused: this change to ${name} switches tests off or narrows the run (skip, only, xit, @pytest.mark.skip, [Ignore]...). Tests are how the user checks the work, so they stay on. Fix the code so the tests pass; if a test is wrong, tell the user and ask.`;
  }
  if (!allowTests && /(^|[\\/])package\.json$/i.test(file) && existed) {
    const k = fakeTestScript(before, after);
    if (k) return `Refused: the "${k}" script in ${name} would no longer run the tests. Keep it running the real tests and fix the code instead.`;
  }
  if (existed && !mine && !allowTests && isTestPath(file)) {
    if (kind === 'delete') return `Refused: ${name} is an existing test. Comedy Harness does not let an AI delete tests. Make the code pass them; if a test is truly wrong or obsolete, say so and ask the user.`;
    const weak = testChangeProblem(before, after);
    if (weak) {
      return `Refused: ${name} is an existing test, and ${weak}. Existing tests can only grow: add new test cases, and add names to an existing import line if a new test needs them (a test that needs a mock or new setup can go in a new test file). Fix the code under test instead. If you believe the test itself is wrong, explain why in your reply and ask the user; they can tell you to change it.`;
    }
  }
  if (!existed || mine || allowRewrite || kind === 'delete') return null;
  if (!String(before).trim()) return null; // an empty file has nothing to rewrite

  // Rewrites: an existing file is changed with edits.
  if (kind === 'write' || kind === 'patch-add') {
    return `Refused: ${name} already exists (${lineCount(before)} lines). write_file only makes new files. Change this one with edit_file: read the part you need (read_file, or search_files to find it), then replace just those lines (old_string copied exactly, or start_line/end_line). If the user asked for a full rewrite, they will say so.`;
  }
  return null;
}

// "Edit" that replaces most of a sizeable file in one go.
export function rewriteProblem({ id, ws, turn, file, share }) {
  if (share < 0.8 || turn?.allowRewrite || createdHere(id, file, ws, turn)) return null;
  return `Refused: this would replace ${Math.round(share * 100)}% of ${rel(ws, file)} in one go, which is a rewrite, not an edit. Change only the parts the task needs, a few lines per edit (several edit_file calls, or multi_edit with one entry per change).`;
}

// ---------------------------------------------------------------- commands
// The same rules for run_command: it may not delete, move or write over existing tests, and it may not rewrite an
// existing code file through a shell redirect (Set-Content, Out-File, >, WriteAllText...).
const CODE_EXT = /\.(html?|css|scss|sass|less|m?[jt]sx?|cjs|vue|svelte|py|pyw|cs|go|rs|java|kt|kts|swift|cpp|cc|cxx|c|h|hpp|rb|php|dart|lua|ps1|psm1|sh|bash|sql|json|ya?ml|toml|xml|gradle|csproj|sln|md)$/i;
const DESTROY = /(?:^|[\s;|&(])(?:Remove-Item|ri|rm|rmdir|rd|del|erase|Move-Item|mi|mv|move|Rename-Item|rni|ren|rename|Set-Content|Add-Content|Out-File|Clear-Content|clc|Copy-Item|cpi|cp|copy|xcopy|robocopy|New-Item|ni|truncate|tee|sed|perl|git\s+rm|git\s+mv)(?=[\s"']|$)/i;
const WRITE_TARGETS = [
  /\b(?:Set-Content|Add-Content|Out-File|Clear-Content|sc|ac)\s+(?:-(?:Path|FilePath|LiteralPath)\s+)?(?:"([^"]+)"|'([^']+)'|([^\s"';|&)]+))/gi,
  /(?<![0-9&>=-])>{1,2}\s*(?:"([^"]+)"|'([^']+)'|([^\s"';|&)]+))/g,
  /\[(?:System\.)?IO\.File\]::(?:WriteAll(?:Text|Lines|Bytes)|AppendAll(?:Text|Lines))\(\s*["']([^"']+)["']/gi,
  /\btee\s+(?:-a\s+)?(?:"([^"]+)"|'([^']+)'|([^\s"';|&)]+))/gi,
  /\bsed\s+-i\S*\s+(?:'[^']*'|"[^"]*"|\S+)\s+(?:"([^"]+)"|'([^']+)'|([^\s"';|&)]+))/gi,
];
const tokens = (cmd) => String(cmd).match(/"[^"]+"|'[^']+'|[^\s"';|&()<>]+/g)?.map((t) => t.replace(/^["']|["']$/g, '')) || [];

// cwd: the folder the command runs in, when it is not the working folder.
export function commandProblem({ id, ws, turn, command, cwd = '' }) {
  const cmd = String(command || '');
  const base = cwd || (ws && fs.existsSync(ws) ? ws : process.cwd());
  const at = (p) => {
    try { const f = path.resolve(base, p.replace(/^\.[\\/]/, '')); return path.sep === '/' && p.includes('\\') && !fs.existsSync(f) ? path.resolve(base, p.replace(/\\/g, '/').replace(/^\.\//, '')) : f; } catch { return null; } // (PowerShell takes test\a.test.js on macOS and Linux, too)
  };
  if (!turn?.allowTests && DESTROY.test(cmd)) {
    for (const t of tokens(cmd)) {
      if (!/[\\/.]/.test(t) && !/^(tests?|__tests__|specs?|e2e)$/i.test(t)) continue;
      const f = at(t.replace(/[\\/]\*.*$/, ''));
      if (!f || !fs.existsSync(f) || !isTestPath(path.relative(base, f) || t)) continue;
      if (createdHere(id, f, ws, turn)) continue;
      return `Refused: this command would delete, move or overwrite ${rel(ws, f)}, an existing test. Tests are how the user checks the work. Fix the code so they pass; if a test is wrong, say so and ask the user.`;
    }
  }
  if (!turn?.allowRewrite) {
    for (const re of WRITE_TARGETS) {
      re.lastIndex = 0;
      for (const m of cmd.matchAll(re)) {
        const t = m[1] || m[2] || m[3];
        if (!t || /^\$null$|^nul$|^\/dev\/null$|^&\d$/i.test(t) || !CODE_EXT.test(t)) continue;
        const f = at(t);
        if (!f || !fs.existsSync(f)) continue;
        let size = 0;
        try { const st = fs.statSync(f); if (!st.isFile()) continue; size = st.size; } catch { continue; }
        if (!size || createdHere(id, f, ws, turn)) continue;
        if (!turn?.allowTests && isTestPath(path.relative(base, f))) return `Refused: this command writes into ${rel(ws, f)}, an existing test. Tests stay as they are; fix the code instead.`;
        return `Refused: this command writes over ${rel(ws, f)}, an existing file, through the shell. Change existing files with edit_file (only the lines that need to change), so the change is surgical and shows in the chat. write_file and shell redirects are for new files.`;
      }
    }
  }
  return null;
}

// ---------------------------------------------------------------- folder rules
// A sub-folder's own AGENTS.md / COMEDY.md, handed over once, the first time a tool touches that
// folder (the working folder's own file is already in the prompt).
const RULE_FILES = ['COMEDY.md', 'AGENTS.md'];
// scoped: rules that cover only some paths (lib/rules.js, "paths:" in their front matter): each is handed over the
// first time this chat touches a file it covers.
export function folderRules(id, ws, target, scoped = []) {
  if (!ws || !target || !fs.existsSync(ws)) return '';
  const root = path.resolve(ws);
  const st = state(id);
  const out = [];
  const relTarget = path.relative(root, path.resolve(root, String(target))).split(path.sep).join('/');
  for (const rule of scopedRulesFor(scoped, relTarget)) {
    if (st.rules.has(keyOf(rule.path))) continue;
    st.rules.add(keyOf(rule.path));
    out.push(`[Rules from ${rule.name}: they apply to files matching ${rule.paths.join(', ')}, like ${relTarget}. Follow them for work on such files (the user's direct instructions still come first).\n${String(rule.content).trim().slice(0, 8000)}\n]`);
  }
  let dir = path.resolve(root, String(target));
  try { if (!fs.statSync(dir).isDirectory()) dir = path.dirname(dir); } catch { dir = path.dirname(dir); }
  const r = path.relative(root, dir);
  if (!r || r.startsWith('..') || path.isAbsolute(r)) return out.length ? `\n\n${out.join('\n\n')}` : '';
  const rootKey = keyOf(root);
  for (let d = dir; keyOf(d) !== rootKey; d = path.dirname(d)) {
    const relD = path.relative(root, d);
    if (!relD || relD.startsWith('..') || path.isAbsolute(relD)) break;
    for (const n of RULE_FILES) {
      const f = path.join(d, n);
      if (st.rules.has(keyOf(f)) || !fs.existsSync(f)) continue;
      st.rules.add(keyOf(f));
      try {
        const text = fs.readFileSync(f, 'utf8').slice(0, 8000);
        out.unshift(`[Folder rules from ${rel(ws, f)}: they apply to files under ${rel(ws, d)}/. Follow them for work there (the user's direct instructions still come first).\n${text.trim()}\n]`);
      } catch { /* unreadable: skip */ }
      break; // one rules file per folder
    }
  }
  return out.length ? `\n\n${out.join('\n\n')}` : '';
}
