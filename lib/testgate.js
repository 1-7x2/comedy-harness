// The full test suite before a commit or a pull request (the user's rule: no model ships untested work). A run
// only counts when it is the WHOLE suite (npm test, pytest, cargo test…, not one file or a -k filter), and it is
// remembered with the content of the working tree at its end (<data>/testgate.json, newest 200): the same tree
// that passed stays passed, a later edit needs a new run. Long suites run as background tasks (manage_task), so
// their close is recorded too. The user's own actions (the Git pane, !command) are never gated.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { git } from './git.js';
import { captureSnapshot } from './snapshots.js';
import { canonicalPath } from './filelock.js';
import { shellSegments } from './gitflow.js';

let DATA = '';
export function configureTestgate({ dataDir } = {}) { DATA = dataDir || ''; }
const fileOf = () => (DATA ? path.join(DATA, 'testgate.json') : '');
const keyOf = (p) => canonicalPath(path.resolve(String(p || ''))).replace(/[\\/]+$/, '').toLowerCase(); // (one folder can have two names: a link, RUNNER~1; Git answers with the real one)

function runs() {
  try { const v = JSON.parse(fs.readFileSync(fileOf(), 'utf8')); return Array.isArray(v) ? v : []; } catch { return []; }
}
export function runsFor(root) { const key = keyOf(root); return runs().filter((r) => keyOf(r.root) === key); }

// The project's own full-suite command, or null when it has no tests: { command, kind } (script: the "test" script's
// text, for isFullSuite). npm/pnpm/yarn/bun by lockfile; then pytest, cargo, go, dotnet, maven, gradle, make.
export async function suiteOf(root) {
  if (!root || !fs.existsSync(root)) return null;
  let pj = null;
  try { pj = JSON.parse((await fsp.readFile(path.join(root, 'package.json'), 'utf8')).replace(/^\uFEFF/, '')); } catch { /* none */ }
  const test = pj?.scripts?.test;
  if (typeof test === 'string' && test.trim() && !/no test specified/i.test(test)) {
    const has = (f) => fs.existsSync(path.join(root, f));
    const runner = has('pnpm-lock.yaml') ? 'pnpm' : has('yarn.lock') ? 'yarn' : (has('bun.lockb') || has('bun.lock')) ? 'bun' : 'npm';
    return { command: `${runner} test`, kind: runner, script: test.trim() };
  }
  const has = (f) => fs.existsSync(path.join(root, f));
  const pyproject = has('pyproject.toml') ? await fsp.readFile(path.join(root, 'pyproject.toml'), 'utf8').catch(() => '') : '';
  const testsDir = ['tests', 'test'].find((d) => { try { return fs.readdirSync(path.join(root, d)).some((f) => /^test_.*\.py$/.test(f)); } catch { return false; } });
  if (has('pytest.ini') || has('setup.cfg') && /\[tool:pytest\]/.test(await fsp.readFile(path.join(root, 'setup.cfg'), 'utf8').catch(() => '')) || /\[tool\.pytest/.test(pyproject) || testsDir) return { command: 'pytest', kind: 'pytest' };
  if (has('Cargo.toml')) return { command: 'cargo test', kind: 'cargo' };
  if (has('go.mod') && await hasGoTest(root)) return { command: 'go test ./...', kind: 'go' };
  if (await hasDotnetTest(root)) return { command: 'dotnet test', kind: 'dotnet' };
  if (has('pom.xml')) return { command: 'mvn test', kind: 'maven' };
  if (has('build.gradle') || has('build.gradle.kts') || has('settings.gradle') || has('settings.gradle.kts')) return { command: 'gradle test', kind: 'gradle' };
  if (has('Makefile') && /^test\s*:/m.test(await fsp.readFile(path.join(root, 'Makefile'), 'utf8').catch(() => ''))) return { command: 'make test', kind: 'make' };
  return null;
}
async function hasGoTest(root) {
  const skip = new Set(['.git', 'node_modules', 'vendor', 'dist', 'build']);
  async function walk(dir, depth) {
    if (depth > 4) return false;
    let entries; try { entries = await fsp.readdir(dir, { withFileTypes: true }); } catch { return false; }
    for (const e of entries) {
      if (e.isFile() && e.name.endsWith('_test.go')) return true;
      if (e.isDirectory() && !skip.has(e.name) && !e.name.startsWith('.') && await walk(path.join(dir, e.name), depth + 1)) return true;
    }
    return false;
  }
  return walk(root, 0);
}
async function hasDotnetTest(root) {
  const skip = new Set(['.git', 'node_modules', 'bin', 'obj']);
  async function walk(dir, depth) {
    if (depth > 3) return false;
    let entries; try { entries = await fsp.readdir(dir, { withFileTypes: true }); } catch { return false; }
    for (const e of entries) {
      if (e.isFile() && (/\.sln$/.test(e.name) || (/\.csproj$/.test(e.name) && /test/i.test(e.name)))) return true;
      if (e.isFile() && /\.(cs|fs)proj$/.test(e.name)) {
        const text = await fsp.readFile(path.join(dir, e.name), 'utf8').catch(() => '');
        if (/<IsTestProject>true|Microsoft\.NET\.Test\.Sdk/i.test(text)) return true;
      }
      if (e.isDirectory() && !skip.has(e.name) && !e.name.startsWith('.') && await walk(path.join(dir, e.name), depth + 1)) return true;
    }
    return false;
  }
  return walk(root, 0);
}

// The folder whose suite counts for work in cwd: the nearest one with a suite, from cwd up to the repository's root (a
// package of its own in a bigger repository has its own tests).
export async function suiteDirOf(cwd, root = '') {
  const top = path.resolve(root || cwd);
  for (let d = path.resolve(cwd); ; d = path.dirname(d)) {
    if (await suiteOf(d)) return d;
    if (keyOf(d) === keyOf(top) || path.dirname(d) === d) return '';
  }
}

// Flags that do not narrow a run: concurrency, reporters, verbosity. Anything else (a file, a folder, -k, --grep,
// -t, --filter, -run…) narrows it, and a narrowed run is not the full suite.
const HARMLESS = /^(?:-v|--verbose|--silent|--ci|--runInBand|--forceExit|--detectOpenHandles|--no-colors?|--colors?|--test-concurrency=\d+|--test-reporter(?:=\S+)?|--reporter(?:=\S+)?|--test-timeout=\d+)$/i;
const RUNNER = /^(npm|pnpm|yarn|bun)(?:\.cmd|\.exe)?\s+(?:run\s+)?(test|t)(?=\s|$)/i;
// Where the output goes says nothing about what ran: 2>&1, *>&1, > out.txt, > "my log.txt".
const noRedirects = (c) => c.replace(/(?:^|\s)(?:\d|\*|&)?>>?\s*(?:"[^"]*"|'[^']*'|&\d|[^\s&|;]+)/g, ' ').trim();
const bare = (c) => c.split(/\s+/).filter((t) => t && !HARMLESS.test(t)).join(' '); // without the harmless flags, wherever they stand
function tailIsFull(tail) {
  const toks = tail.trim().split(/\s+/).filter(Boolean);
  const afterDashDash = toks.indexOf('--');
  const list = afterDashDash >= 0 ? toks.slice(afterDashDash + 1) : toks;
  if (afterDashDash >= 0 && toks.slice(0, afterDashDash).some((t) => !HARMLESS.test(t))) return false;
  return list.every((t) => HARMLESS.test(t));
}
function oneIsFull(cmd, suite) {
  const c = noRedirects(cmd.trim().replace(/\s+/g, ' ')).replace(/^(?:\w+=(?:"(?:\\.|[^"])*"|'[^']*'|\S*)\s+)+/, '').replace(/^&\s+/, '');
  const m = RUNNER.exec(c);
  if (m && !(m[2].toLowerCase() === 't' && m[1].toLowerCase() !== 'npm')) return tailIsFull(c.slice(m[0].length));
  const script = String(suite?.script || '').trim().replace(/\s+/g, ' ');
  if (script && (c === script || bare(c) === bare(script) || (c.startsWith(`${script} `) && tailIsFull(c.slice(script.length))))) return true;
  const full = String(suite?.command || '').trim().replace(/\s+/g, ' ');
  if (full && (c === full || (c.startsWith(`${full} `) && tailIsFull(c.slice(full.length))))) return true;
  return false;
}
// Returns the shell operator immediately before the last non-empty command segment (quote-aware).
function lastSegmentOp(cmd) {
  const s = String(cmd || '');
  let q = ''; let prevOp = ''; let lastOp = ''; let buf = '';
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) { buf += ch; if (ch === '\\' && q === '"' && i + 1 < s.length) buf += s[++i]; else if (ch === q) q = ''; continue; }
    if (ch === '"' || ch === "'") { q = ch; buf += ch; continue; }
    if ((ch === '&' && s[i + 1] === '&') || (ch === '|' && s[i + 1] === '|')) {
      if (buf.trim()) lastOp = prevOp;
      prevOp = ch + ch; buf = ''; i++; continue;
    }
    if (ch === ';' || ch === '|' || ch === '\n') {
      if (buf.trim()) lastOp = prevOp;
      prevOp = ch; buf = ''; continue;
    }
    buf += ch;
  }
  if (buf.trim()) lastOp = prevOp;
  return lastOp;
}
// True for the whole suite: npm test / npm run test / npm t (pnpm, yarn, bun too), or the test script's own text,
// with harmless flags. In a compound line it has to be the last command and not guarded by "||":
// "npm test | tail" and "npm test; echo done" end with the other command's exit code, and "echo ok || npm test"
// exits 0 without running npm test at all.
export function isFullSuite(command, suite) {
  if (!suite || !String(command || '').trim()) return false;
  if (lastSegmentOp(command) === '||') return false;
  return oneIsFull(shellSegments(command).at(-1) || '', suite);
}

// The content of the working tree right now: the shadow-Git tree hash when snapshots are on (lib/snapshots.js),
// else a hash of HEAD + git status (-uall) plus the changed files' content. '' when it cannot be read (no git, no folder).
export async function treeHash(root) {
  if (!root || !fs.existsSync(root)) return '';
  const snap = await captureSnapshot(root).catch(() => null);
  if (snap?.tree) return snap.tree;
  const [head, st] = await Promise.all([
    git(root, ['rev-parse', '--verify', 'HEAD']),
    git(root, ['status', '--porcelain=v1', '-z', '-uall']),
  ]);
  if (st.code !== 0) return '';
  const h = crypto.createHash('sha256');
  h.update(`head:${head.code === 0 ? head.out.trim() : 'unborn'}\0`);
  h.update(st.out);
  const parts = st.out.split('\0').filter(Boolean);
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    const rel = p.slice(3);
    if (p[0] === 'R' || p[0] === 'C') i++;
    const full = path.join(root, rel);
    let stat = null; try { stat = await fsp.stat(full); } catch { h.update(`\0gone:${rel}`); continue; }
    if (stat.isDirectory()) { h.update(`\0dir:${rel}`); continue; }
    if (stat.size > 2 * 1024 * 1024) { h.update(`\0big:${rel}:${stat.size}:${stat.mtimeMs}`); continue; }
    h.update(`\0file:${rel}`);
    h.update(await fsp.readFile(full).catch(() => Buffer.alloc(0)));
  }
  return h.digest('hex');
}

// Every full run lands here (run_command's end, and a background task's close): exit code, when, and the tree.
// treeRoot: the repository it is in (a suite of one package still stands for the repository's content). changed: files
// were changed while it ran, so it tested neither the old content nor the new one, and counts for nothing.
export async function recordRun({ root, treeRoot = root, command, code, via = 'command', changed = false }) {
  if (!root) return null;
  const tree = changed ? '' : await treeHash(treeRoot).catch(() => '');
  const rec = { root: path.resolve(root), command: String(command || ''), code: code == null ? null : Number(code), at: Date.now(), tree, via };
  const list = runs();
  list.push(rec);
  const f = fileOf();
  if (f) { try { await fsp.mkdir(path.dirname(f), { recursive: true }); await fsp.writeFile(f, JSON.stringify(list.slice(-200), null, 1)); } catch { /* never a blocker */ } }
  return rec;
}

const LONG_NOTE = (cmd) => `If the suite takes longer than a few minutes, start it with manage_task {"action":"start","command":"${cmd}"} and wait for it with the sleep_timer tool, then check its exit code with manage_task status.`;
// '' when a commit or PR may go ahead, or the refusal: never run since the last change, or the last full run failed.
// turn.allowUntested: the user said to commit anyway (their own words, or their answer to ask_user).
export async function gateProblem({ root, cwd = root, turn = null } = {}) {
  if (turn?.allowUntested) return '';
  const dir = await suiteDirOf(cwd, root);
  const suite = dir && await suiteOf(dir);
  if (!suite) return '';
  const tree = await treeHash(root);
  if (!tree) return '';
  const last = runsFor(dir).filter((r) => r.tree === tree).at(-1); // the newest run of exactly this content
  if (!last) {
    return `The full test suite has not run since the last change in this folder. Run it now with run_command, as a command of its own (not piped, nothing after it, so its exit code counts): ${suite.command} — and make it pass before committing or opening a pull request. ${LONG_NOTE(suite.command)}`;
  }
  if (last.code !== 0) {
    return `The last full test suite run (${suite.command}) failed with exit code ${last.code}. Fix the failures and run the whole suite again before committing or opening a pull request. If the failures are not from this work, ask the user with ask_user whether to commit anyway — once they say so, it goes through. ${LONG_NOTE(suite.command)}`;
  }
  return '';
}
