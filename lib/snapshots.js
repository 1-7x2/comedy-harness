// Whole-workspace shadow Git snapshots (lib/snapshots.js): stores content-addressed Git trees in
// DATA/snapshots/<hash-of-workspace>/ using GIT_DIR + GIT_WORK_TREE without ever touching the user's real .git
// directory (works on non-Git folders too as long as git is on PATH). Respects .gitignore and lib/scan.js skip lists,
// skips giant/binary files over a size cap, captures turn start/end and pre/post-command trees, computes net
// turn-start->turn-end diffs (Deliverables) via lib/diff.js, and supports single-hunk revert.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { skipDirReason, gitignoreTest, BINARY_FILE } from './scan.js';
import { lineDiff, unifiedDiff } from './diff.js';
import { canonicalPath, withFileLock } from './filelock.js';
import { markStale } from './guard.js';
import { ask } from './ask.js';

export const EMPTY_TREE = '4b825dc642cb6eb9a060e54bf8d69288fbee4904';
export const DEFAULT_MAX_FILE_BYTES = 2 * 1024 * 1024;    // 2 MB cap per file
export const DEFAULT_MAX_BINARY_BYTES = 256 * 1024;       // 256 KB cap for binary files
const MAX_SNAPSHOT_FILES = 20000;
const MAX_TURNS_PER_SESSION = 80;
const SAFE_ID = /^[A-Za-z0-9_-]{1,80}$/;

let ROOT = '';
let cachedGitOk = null;
const wsQueues = new Map();
const metaQueues = new Map();
// What the last snapshot of a folder saw: all its files' sizes and times as one fingerprint, and the tree they gave. While
// they are the same, so is the tree, and Git needn't be started to find that out: three programs, a third to half a second,
// before every message and around every command. (Git trusts the same sizes and times.) Kept beside the shadow repository
// too, for the next start and for the terminal.
const lastSeen = new Map(); // shadow repository -> { print, tree }
const lastFile = (gitDir) => path.join(gitDir, 'last-seen.json');
const hasTree = (gitDir, tree) => /^[0-9a-f]{40,64}$/.test(String(tree)) && fs.existsSync(path.join(gitDir, 'objects', tree.slice(0, 2), tree.slice(2)));
// A file changed only just now could change again within the same tick of the file system's clock and look the same, so a
// folder with one isn't remembered. (Times in whole seconds: a drive that counts in steps of up to two seconds, FAT.)
const justChanged = (st, now) => Math.max(st.mtimeMs, st.ctimeMs) > now - (st.mtimeMs % 1000 ? 50 : 2500);

export function configureSnapshots({ dataDir } = {}) {
  ROOT = dataDir ? path.join(dataDir, 'snapshots') : '';
}

export function resetGitCache() { cachedGitOk = null; }

export function gitAvailable() {
  if (cachedGitOk === null) cachedGitOk = ask({ file: 'git', args: ['--version'] }).status === 0;
  return cachedGitOk;
}

export function workspaceHash(ws) {
  return crypto.createHash('sha1').update(canonicalPath(ws)).digest('hex').slice(0, 16);
}

export function shadowDirFor(ws) {
  if (!ROOT || !ws) return '';
  return path.join(ROOT, workspaceHash(ws));
}

function sessionsDir() { return ROOT ? path.join(ROOT, 'sessions') : ''; }
function sessionDir(sessionId) { return path.join(sessionsDir(), String(sessionId)); }
function turnMetaFile(sessionId, turn) { return path.join(sessionDir(sessionId), `${turn}.json`); }
const validId = (v) => SAFE_ID.test(String(v || ''));

async function locked(map, key, fn) {
  const prev = map.get(key) || Promise.resolve();
  let release;
  const mine = new Promise((r) => { release = r; });
  const tail = prev.catch(() => {}).then(() => mine);
  map.set(key, tail);
  await prev.catch(() => {});
  try { return await fn(); } finally { release(); if (map.get(key) === tail) map.delete(key); }
}

async function readJson(f) { try { return JSON.parse(await fsp.readFile(f, 'utf8')); } catch { return null; } }
async function writeJson(f, v) {
  await fsp.mkdir(path.dirname(f), { recursive: true });
  const tmp = `${f}.${process.pid}.${Date.now()}.tmp`;
  await fsp.writeFile(tmp, JSON.stringify(v));
  await fsp.rename(tmp, f);
}

function runShadowGit(args, { gitDir, workTree = null, cwd = null, input = null, timeout = 60000, binary = false } = {}) {
  return new Promise((resolve) => {
    const env = {
      ...process.env,
      GIT_DIR: gitDir,
      GIT_INDEX_FILE: path.join(gitDir, 'index'),
      GIT_TERMINAL_PROMPT: '0',
      GIT_OPTIONAL_LOCKS: '0',
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_LITERAL_PATHSPECS: '1', // (app/[id]/page.js is that file, not a pattern)
    };
    if (workTree) env.GIT_WORK_TREE = workTree;
    else delete env.GIT_WORK_TREE;
    let ch;
    try {
      ch = spawn('git', ['-c', 'core.quotepath=off', '-c', 'core.autocrlf=false', '-c', 'core.longpaths=true', ...args], {
        cwd: cwd || workTree || gitDir,
        windowsHide: true,
        env,
      });
    } catch (e) {
      resolve({ code: -1, out: binary ? Buffer.alloc(0) : '', err: e.message });
      return;
    }
    const outChunks = [];
    const errChunks = [];
    let outLen = 0;
    const timer = setTimeout(() => { try { ch.kill(); } catch { /* gone */ } }, timeout);
    ch.stdout.on('data', (d) => { outChunks.push(d); outLen += d.length; if (outLen > 64 * 1024 * 1024) try { ch.kill(); } catch { /* cap */ } });
    ch.stderr.on('data', (d) => { errChunks.push(d); });
    ch.on('error', (e) => { clearTimeout(timer); resolve({ code: -1, out: binary ? Buffer.alloc(0) : '', err: e.message }); });
    ch.on('close', (code) => {
      clearTimeout(timer);
      const buf = Buffer.concat(outChunks);
      const err = Buffer.concat(errChunks).toString('utf8').trim();
      resolve({ code, out: binary ? buf : buf.toString('utf8'), err });
    });
    if (input != null) {
      ch.stdin.on('error', () => {});
      ch.stdin.end(input);
    }
  });
}

// A copy is every file as it is, byte for byte. The project's own .gitattributes would change it on the way in ("* text=auto" takes
// the Windows line ends away, Git LFS leaves only a pointer), and an undo would write that back over the real file.
const AS_IT_IS = '* -text -eol -filter -ident -working-tree-encoding\n';
async function keepBytes(gitDir) {
  const file = path.join(gitDir, 'info', 'attributes'); try { if (await fsp.readFile(file, 'utf8') === AS_IT_IS) return; } catch { /* not yet */ }
  await fsp.mkdir(path.dirname(file), { recursive: true }); await fsp.writeFile(file, AS_IT_IS);
  lastSeen.delete(gitDir); await Promise.all([path.join(gitDir, 'index'), lastFile(gitDir)].map((f) => fsp.rm(f, { force: true }).catch(() => {}))); // (what an older version took is taken anew)
}
async function ensureShadowRepo(ws) {
  const gitDir = shadowDirFor(ws);
  if (!gitDir) return '';
  if (fs.existsSync(path.join(gitDir, 'HEAD'))) { await keepBytes(gitDir); return gitDir; }
  await fsp.mkdir(gitDir, { recursive: true });
  // Initialize inside shadowDir ONLY (never pass GIT_WORK_TREE during init so the workspace is never touched).
  const init = await new Promise((resolve) => {
    const ch = spawn('git', ['init', '--bare', '-q', gitDir], { cwd: gitDir, windowsHide: true, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_CONFIG_NOSYSTEM: '1' } });
    let err = '';
    ch.stderr.on('data', (d) => { err += d; });
    ch.on('error', (e) => resolve({ code: -1, err: e.message }));
    ch.on('close', (code) => resolve({ code, err }));
  });
  if (init.code !== 0) return '';
  // (at once: five times "git config" took half a second of the first message in a project)
  await fsp.appendFile(path.join(gitDir, 'config'), '[core]\n\tbare = false\n\tautocrlf = false\n\tquotepath = false\n\tlongpaths = true\n[gc]\n\tauto = 0\n');
  await keepBytes(gitDir);
  return gitDir;
}

async function looksBinaryFile(fullPath, size) {
  if (BINARY_FILE.test(fullPath)) return true;
  if (size <= 0) return false;
  let fh;
  try {
    fh = await fsp.open(fullPath, 'r');
    const len = Math.min(4096, size);
    const buf = Buffer.alloc(len);
    const { bytesRead } = await fh.read(buf, 0, len, 0);
    for (let i = 0; i < bytesRead; i++) if (buf[i] === 0) return true;
    return false;
  } catch {
    return false;
  } finally {
    await fh?.close().catch(() => {});
  }
}

async function collectWorkspaceFiles(root, { maxFileBytes = DEFAULT_MAX_FILE_BYTES, maxBinaryBytes = DEFAULT_MAX_BINARY_BYTES, maxFiles = MAX_SNAPSHOT_FILES } = {}) {
  const ignored = gitignoreTest(root);
  const files = [];
  const skipped = { large: 0, binary: 0, ignored: 0, cap: false };
  const began = Date.now(); let settled = true; const marks = []; // (for lastSeen)

  async function walk(dir, prefix, depth) {
    if (files.length >= maxFiles) { skipped.cap = true; return; }
    if (depth > 16) return;
    let entries;
    try { entries = await fsp.readdir(dir, { withFileTypes: true }); } catch { return; }
    // (all files of a folder are looked at together, their results in order)
    const stats = await Promise.all(entries.map((e) => (e.isFile() && !ignored(prefix ? `${prefix}/${e.name}` : e.name, false) ? fsp.lstat(path.join(dir, e.name)).catch(() => null) : false)));
    for (const [i, e] of entries.entries()) {
      if (files.length >= maxFiles) { skipped.cap = true; return; }
      if (e.name === '.git') continue;
      const full = path.join(dir, e.name);
      const rel = prefix ? `${prefix}/${e.name}` : e.name;
      if (e.isSymbolicLink()) continue;
      if (e.isDirectory()) {
        if (skipDirReason(dir, e.name) || ignored(rel, true)) { skipped.ignored++; continue; }
        // Do not recurse into nested git repositories (prevents gitlink failures).
        if (fs.existsSync(path.join(full, '.git'))) { skipped.ignored++; continue; }
        await walk(full, rel, depth + 1);
        continue;
      }
      if (!e.isFile()) continue;
      const st = stats[i];
      if (st === false) { skipped.ignored++; continue; }
      if (!st?.isFile()) continue;
      if (st.size > maxFileBytes) { skipped.large++; continue; }
      if (st.size > maxBinaryBytes && await looksBinaryFile(full, st.size)) { skipped.binary++; continue; }
      if (BINARY_FILE.test(e.name) && st.size > maxBinaryBytes) { skipped.binary++; continue; }
      files.push(rel);
      marks.push([rel, st.size, st.mtimeMs, st.ctimeMs, st.ino, st.mode].join('\0'));
      if (justChanged(st, began)) settled = false;
    }
  }
  await walk(root, '', 0);
  files.sort();
  return { files, skipped, settled, print: crypto.createHash('sha1').update(marks.sort().join('\n')).digest('hex') };
}

export async function captureSnapshot(ws, opts = {}) {
  if (!ROOT || !gitAvailable() || !ws || /^(?:ssh|wsl|docker|devcontainer):\/\//i.test(String(ws))) return null;
  const root = path.resolve(String(ws));
  try { if (!(await fsp.stat(root)).isDirectory()) return null; } catch { return null; }
  const key = canonicalPath(root);
  return locked(wsQueues, key, async () => {
    const gitDir = await ensureShadowRepo(root);
    if (!gitDir) return null;
    const { files, skipped, print, settled } = await collectWorkspaceFiles(root, opts);
    const last = lastSeen.get(gitDir) || (await readJson(lastFile(gitDir)));
    if (last?.print === print && hasTree(gitDir, last.tree)) {
      lastSeen.set(gitDir, last);
      return { tree: last.tree, ws: root, shadowDir: gitDir, count: files.length, skipped };
    }
    const eligibleSet = new Set(files);

    // Prune any previously indexed paths that are gone or now excluded/oversized.
    const ls = await runShadowGit(['ls-files', '-z'], { gitDir, workTree: root });
    if (ls.code === 0 && ls.out) {
      const stale = ls.out.split('\0').filter((p) => p && !eligibleSet.has(p));
      if (stale.length) {
        await runShadowGit(['update-index', '--force-remove', '-z', '--stdin'], { gitDir, workTree: root, input: `${stale.join('\0')}\0` });
      }
    }

    if (files.length) {
      const add = await runShadowGit(['add', '-f', '--pathspec-from-file=-', '--pathspec-file-nul'], {
        gitDir,
        workTree: root,
        input: `${files.join('\0')}\0`,
      });
      if (add.code !== 0) return null;
    }

    const wt = await runShadowGit(['write-tree'], { gitDir, workTree: root });
    if (wt.code !== 0) return null;
    const tree = wt.out.trim();
    if (settled) { lastSeen.set(gitDir, { print, tree }); await writeJson(lastFile(gitDir), { print, tree }).catch(() => {}); }
    return { tree, ws: root, shadowDir: gitDir, count: files.length, skipped };
  });
}

export async function diffTrees(ws, fromTree, toTree) {
  if (!ROOT || !gitAvailable() || !ws || !fromTree || !toTree) return [];
  const root = path.resolve(String(ws));
  const gitDir = shadowDirFor(root);
  if (!gitDir || !fs.existsSync(path.join(gitDir, 'HEAD'))) return [];
  if (fromTree === toTree) return [];
  const r = await runShadowGit(['diff-tree', '-r', '-z', '--no-renames', '--name-status', fromTree, toTree], { gitDir, cwd: gitDir });
  if (r.code !== 0 || !r.out) return [];
  const parts = r.out.split('\0');
  const out = [];
  for (let i = 0; i + 1 < parts.length; i += 2) {
    const code = parts[i];
    const relPath = parts[i + 1];
    if (!code || !relPath) continue;
    const status = code.startsWith('A') ? 'added' : code.startsWith('D') ? 'deleted' : 'modified';
    out.push({ relPath, path: path.join(root, ...relPath.split('/')), status, code });
  }
  return out;
}

// The changes between two copies that really are some. A copy leaves out what .gitignore lists and what is too big, so a file can come
// into it, or go out of it, without having been made or deleted: when .gitignore was changed, for instance. Such a file was there
// before, and an undo must not delete it. since: when the first copy was taken.
async function realChanges(ws, fromTree, toTree, since) {
  const list = await diffTrees(ws, fromTree, toTree); let moved = null; const out = [];
  for (const c of list) {
    if (c.status !== 'modified') {
      const st = await fsp.lstat(c.path).catch(() => null);
      if (c.status === 'added' && since && st?.birthtimeMs && st.birthtimeMs < since - 50) {
        // (older than the turn: unless a command only renamed it, which is a file that is gone with the same content)
        moved ||= await (async () => { const [was, now] = await Promise.all([listTreeBlobs(ws, fromTree), listTreeBlobs(ws, toTree)]); return { now, gone: new Set(list.filter((x) => x.status === 'deleted').map((x) => was.get(x.relPath))) }; })();
        if (!moved.gone.has(moved.now.get(c.relPath))) continue;
      }
      if (c.status === 'deleted' && st?.isFile()) { const was = await readTreeFile(ws, fromTree, c.relPath); if (was && was.length === st.size && was.equals(await fsp.readFile(c.path).catch(() => Buffer.alloc(0)))) continue; }
    }
    out.push(c);
  }
  return out;
}

export async function listTreeBlobs(ws, tree) {
  const map = new Map();
  if (!ROOT || !gitAvailable() || !ws || !tree || tree === EMPTY_TREE) return map;
  const root = path.resolve(String(ws));
  const gitDir = shadowDirFor(root);
  if (!gitDir || !fs.existsSync(path.join(gitDir, 'HEAD'))) return map;
  const r = await runShadowGit(['ls-tree', '-r', '-z', tree], { gitDir, cwd: gitDir });
  if (r.code !== 0 || !r.out) return map;
  for (const entry of r.out.split('\0')) {
    if (!entry) continue;
    const tab = entry.indexOf('\t');
    if (tab < 0) continue;
    const meta = entry.slice(0, tab).split(' ');
    const rel = entry.slice(tab + 1);
    const sha = meta[2];
    if (rel && sha) map.set(rel, sha);
  }
  return map;
}

export async function readTreeFile(ws, tree, relPath) {
  if (!ROOT || !gitAvailable() || !ws || !tree || tree === EMPTY_TREE || !relPath) return null;
  const root = path.resolve(String(ws));
  const gitDir = shadowDirFor(root);
  if (!gitDir || !fs.existsSync(path.join(gitDir, 'HEAD'))) return null;
  const rel = String(relPath).replace(/\\/g, '/').replace(/^\.\//, '');
  const r = await runShadowGit(['cat-file', 'blob', `${tree}:${rel}`], { gitDir, cwd: gitDir, binary: true });
  return r.code === 0 ? r.out : null;
}

// ---- session turn snapshot records
// mid: with the ones taken when a message sent while the AI worked was read ({ kind: 'mid', of: <turn> }), for going back to that message.
export async function listSessionSnapshots(sessionId, { mid = false } = {}) {
  if (!ROOT || !validId(sessionId)) return [];
  let names = [];
  try { names = (await fsp.readdir(sessionDir(sessionId))).filter((n) => n.endsWith('.json')); } catch { return []; }
  const out = [];
  for (const n of names) {
    const rec = await readJson(path.join(sessionDir(sessionId), n));
    if (rec?.turn && (mid || rec.kind !== 'mid')) out.push(rec);
  }
  return out.sort((a, b) => (a.at || 0) - (b.at || 0));
}

async function pruneSessionSnapshots(sessionId) {
  const list = await listSessionSnapshots(sessionId, { mid: true });
  for (const r of list.slice(0, Math.max(0, list.length - MAX_TURNS_PER_SESSION))) {
    await fsp.rm(turnMetaFile(sessionId, r.turn), { force: true }).catch(() => {});
  }
}

export async function saveSnapshotRecord(rec) {
  if (!ROOT || !validId(rec?.sessionId) || !validId(rec?.turn)) return null;
  await locked(metaQueues, `${rec.sessionId}/${rec.turn}`, async () => {
    await writeJson(turnMetaFile(rec.sessionId, rec.turn), rec);
  });
  await pruneSessionSnapshots(rec.sessionId);
  return rec;
}

export async function removeSnapshotTurns(sessionId, turns) {
  if (!ROOT || !validId(sessionId)) return;
  const theirs = (await listSessionSnapshots(sessionId, { mid: true })).filter((r) => r.kind === 'mid' && (turns || []).includes(r.of)).map((r) => r.turn);
  for (const t of [...(turns || []), ...theirs]) {
    if (!validId(t)) continue;
    await fsp.rm(turnMetaFile(sessionId, t), { force: true }).catch(() => {});
  }
}

export async function dropSnapshots(sessionId) {
  if (!ROOT || !validId(sessionId)) return;
  await fsp.rm(sessionDir(sessionId), { recursive: true, force: true }).catch(() => {});
}

// Called at turn start/end (POST /api/snapshots/turn and CLI doTurn).
export async function recordTurnSnapshot({ sessionId, ws, turn, of = '', phase = 'start', opts = {} } = {}) {
  if (!ROOT || !gitAvailable() || !validId(sessionId) || !ws || /^(?:ssh|wsl|docker|devcontainer):\/\//i.test(String(ws))) {
    return { ok: true, skipped: true, phase, turn: turn || '' };
  }
  const ph = phase === 'end' ? 'end' : 'start';
  const root = path.resolve(String(ws));
  let turnId = validId(turn) ? String(turn) : '';
  if (!turnId) {
    const existing = await listSessionSnapshots(sessionId);
    const open = [...existing].reverse().find((r) => r.kind !== 'rewind' && !r.endTree);
    turnId = ph === 'end' && open ? open.turn : `turn-${Date.now().toString(36)}`;
  }
  const snap = await captureSnapshot(root, opts);
  if (!snap) return { ok: true, skipped: true, phase: ph, turn: turnId };
  let saved = null;
  await locked(metaQueues, `${sessionId}/${turnId}`, async () => {
    const cur = (await readJson(turnMetaFile(sessionId, turnId))) || {
      sessionId,
      turn: turnId,
      ws: root,
      at: Date.now(),
      ...(validId(of) ? { kind: 'mid', of } : { kind: 'turn' }),
      startTree: null,
      endTree: null,
      preCommands: [],
    };
    cur.ws = root;
    if (ph === 'start') {
      if (!cur.startTree) cur.startTree = snap.tree;
    } else {
      if (!cur.startTree) cur.startTree = snap.tree;
      cur.endTree = snap.tree;
      cur.endedAt = Date.now();
    }
    await writeJson(turnMetaFile(sessionId, turnId), cur);
    saved = cur;
  });
  await pruneSessionSnapshots(sessionId);
  return { ok: true, skipped: false, phase: ph, turn: turnId, tree: snap.tree, ws: root, record: saved };
}

// Called right before run_command executes in server.js.
export async function recordBeforeCommand({ sessionId, ws, turn, command = '', opts = {} } = {}) {
  if (!ROOT || !gitAvailable() || !validId(sessionId) || !ws || /^(?:ssh|wsl|docker|devcontainer):\/\//i.test(String(ws))) return null;
  const turnId = validId(turn) ? String(turn) : '';
  if (!turnId) return null;
  const root = path.resolve(String(ws));
  const snap = await captureSnapshot(root, opts);
  if (!snap) return null;
  await locked(metaQueues, `${sessionId}/${turnId}`, async () => {
    const cur = (await readJson(turnMetaFile(sessionId, turnId))) || {
      sessionId,
      turn: turnId,
      ws: root,
      at: Date.now(),
      kind: 'turn',
      startTree: snap.tree,
      endTree: null,
      preCommands: [],
    };
    if (!cur.startTree) cur.startTree = snap.tree;
    cur.ws = root;
    cur.preCommands = [...(cur.preCommands || []).slice(-49), { at: Date.now(), command: String(command).slice(0, 200), tree: snap.tree }];
    await writeJson(turnMetaFile(sessionId, turnId), cur);
  });
  await pruneSessionSnapshots(sessionId);
  return snap;
}

// Called right after run_command finishes so post-command state is known for conflict detection even before turn end.
export async function recordAfterCommand({ sessionId, ws, turn, opts = {} } = {}) {
  if (!ROOT || !gitAvailable() || !validId(sessionId) || !ws || /^(?:ssh|wsl|docker|devcontainer):\/\//i.test(String(ws))) return null;
  const turnId = validId(turn) ? String(turn) : '';
  if (!turnId) return null;
  const root = path.resolve(String(ws));
  const snap = await captureSnapshot(root, opts);
  if (!snap) return null;
  await locked(metaQueues, `${sessionId}/${turnId}`, async () => {
    const cur = await readJson(turnMetaFile(sessionId, turnId));
    if (!cur) return;
    cur.lastCommandTree = snap.tree;
    cur.endTree = snap.tree;
    await writeJson(turnMetaFile(sessionId, turnId), cur);
  });
  return snap;
}

// ---- hunk helpers (built on lib/diff.js so hunk indices & headers match unifiedDiff 1-to-1)
const splitLines = (t) => {
  const s = String(t ?? '').replace(/\r\n/g, '\n');
  if (!s) return [];
  const l = s.split('\n');
  if (l.at(-1) === '') l.pop();
  return l;
};

const detectEol = (text) => (/\r\n/.test(text) && !/(^|[^\r])\n/.test(text) ? '\r\n' : '\n');

export function computeHunks(before, after, { context = 3 } = {}) {
  const ops = lineDiff(splitLines(before), splitLines(after));
  const changed = ops.map((o, i) => (o.op !== ' ' ? i : -1)).filter((i) => i >= 0);
  if (!changed.length) return { ops, hunks: [] };
  const ranges = [];
  for (const i of changed) {
    const lo = Math.max(0, i - context);
    const hi = Math.min(ops.length - 1, i + context);
    if (ranges.length && lo <= ranges.at(-1)[1] + 1) ranges.at(-1)[1] = Math.max(ranges.at(-1)[1], hi);
    else ranges.push([lo, hi]);
  }
  const oldAt = []; const newAt = [];
  let on = 1; let nn = 1;
  for (const o of ops) { oldAt.push(on); newAt.push(nn); if (o.op !== '+') on++; if (o.op !== '-') nn++; }
  const hunks = ranges.map(([lo, hi], index) => {
    const part = ops.slice(lo, hi + 1);
    const oldLen = part.filter((o) => o.op !== '+').length;
    const newLen = part.filter((o) => o.op !== '-').length;
    const oldStart = oldLen ? oldAt[lo] : oldAt[lo] - 1;
    const newStart = newLen ? newAt[lo] : newAt[lo] - 1;
    return {
      index,
      lo,
      hi,
      oldStart,
      oldLen,
      newStart,
      newLen,
      header: `@@ -${oldStart},${oldLen} +${newStart},${newLen} @@`,
      lines: part.map((o) => `${o.op}${o.line}`),
    };
  });
  return { ops, hunks };
}

export function revertHunkInText(beforeText, currentText, { hunkIndex = null, hunkHeader = '', context = 3 } = {}) {
  const { ops, hunks } = computeHunks(beforeText, currentText, { context });
  if (!hunks.length) throw new Error('This file has no changes left to revert.');
  let picked = null;
  if (hunkIndex != null && hunkIndex !== '' && Number.isInteger(Number(hunkIndex))) {
    const idx = Number(hunkIndex);
    picked = hunks[idx] || null;
    // With a header too, the part at that index must still be that one (the file may have changed since it was shown).
    const want = String(hunkHeader || '').trim().replace(/^(@@[^@]*@@).*/, '$1');
    if (picked && want && picked.header !== want) picked = hunks.find((h) => h.header === want) || null;
  } else if (hunkHeader) {
    const want = String(hunkHeader).trim().replace(/^(@@[^@]*@@).*/, '$1');
    picked = hunks.find((h) => h.header === want) || null;
  }
  if (!picked) throw new Error(`Hunk not found (available: ${hunks.length} hunk${hunks.length === 1 ? '' : 's'}).`);

  const outLines = [];
  for (let i = 0; i < ops.length; i++) {
    const o = ops[i];
    if (i >= picked.lo && i <= picked.hi) {
      // Revert this hunk: keep old side (' ' and '-'), drop '+'.
      if (o.op !== '+') outLines.push(o.line);
    } else {
      // Keep current side (' ' and '+'), drop '-'.
      if (o.op !== '-') outLines.push(o.line);
    }
  }
  const ref = currentText || beforeText || '';
  const eol = detectEol(ref);
  const trailing = ref.endsWith('\n') || (outLines.length > 0 && beforeText.endsWith('\n'));
  const nextText = outLines.length ? outLines.join(eol) + (trailing ? eol : '') : '';
  return { nextText, reverted: picked, remainingHunks: hunks.length - 1 };
}

function isBinaryBuf(buf) {
  if (!buf || !buf.length) return false;
  const n = Math.min(buf.length, 4096);
  for (let i = 0; i < n; i++) if (buf[i] === 0) return true;
  return false;
}

// What one turn changed in the workspace (start tree -> end tree, or -> now while it runs), each file with its
// content from before the turn: [{ path, relPath, status, existed, before: Buffer|null }]. The server adds these to
// the turn's file checkpoints (lib/checkpoints.js recordShellChanges), so /rewind also undoes what commands did.
export async function turnChanges(sessionId, turn, { maxFiles = 400 } = {}) {
  if (!validId(sessionId) || !validId(turn)) return [];
  const rec = (await listSessionSnapshots(sessionId, { mid: true })).find((r) => r.turn === turn && r.kind !== 'rewind');
  if (!rec?.startTree || !rec.ws) return [];
  let end = rec.endTree || rec.lastCommandTree;
  if (!end) end = (await captureSnapshot(rec.ws))?.tree;
  if (!end) return [];
  const out = [];
  for (const c of (await realChanges(rec.ws, rec.startTree, end, rec.at)).slice(0, maxFiles)) {
    const before = c.status === 'added' ? null : await readTreeFile(rec.ws, rec.startTree, c.relPath);
    if (c.status !== 'added' && !before) continue; // its old content was not kept
    out.push({ path: c.path, relPath: c.relPath, status: c.status, existed: c.status !== 'added', before });
  }
  return out;
}

// Net workspace changes (Deliverables): turn-start -> turn-end changed files with unified diffs (lib/diff.js).
// live: up to the folder as it is now (the Files tab, where parts are reverted), not the turn's end.
export async function getNetTurnDiff({ sessionId, turn = '', maxLines = 400, context = 3, live = false } = {}) {
  if (!validId(sessionId)) throw new Error('Invalid sessionId.');
  const list = await listSessionSnapshots(sessionId);
  const turns = list.filter((r) => r.kind !== 'rewind');
  const rec = turn ? list.find((r) => r.turn === turn) : turns.at(-1);
  if (!rec) return { sessionId, turn: turn || '', ws: '', startTree: '', endTree: '', files: [], summary: { files: 0, additions: 0, deletions: 0 } };
  const startTree = rec.startTree || EMPTY_TREE;
  let endTree = live ? '' : rec.endTree;
  if (!endTree && rec.ws) {
    const now = await captureSnapshot(rec.ws);
    endTree = now?.tree || startTree;
  }
  const changed = await realChanges(rec.ws, startTree, endTree || startTree, rec.startTree ? rec.at : 0);
  const files = [];
  let totalAdd = 0; let totalDel = 0;
  for (const item of changed) {
    const beforeBuf = item.status === 'added' ? null : await readTreeFile(rec.ws, startTree, item.relPath);
    const afterBuf = item.status === 'deleted' ? null : await readTreeFile(rec.ws, endTree, item.relPath);
    const binary = isBinaryBuf(beforeBuf) || isBinaryBuf(afterBuf) || BINARY_FILE.test(item.relPath);
    if (binary) {
      files.push({ path: item.path, relPath: item.relPath, status: item.status, additions: 0, deletions: 0, diff: '', hunks: [], truncated: false, binary: true });
      continue;
    }
    const beforeText = beforeBuf ? beforeBuf.toString('utf8') : '';
    const afterText = afterBuf ? afterBuf.toString('utf8') : '';
    const u = unifiedDiff(beforeText, afterText, { context, maxLines, name: item.relPath });
    const { hunks } = computeHunks(beforeText, afterText, { context });
    totalAdd += u.additions;
    totalDel += u.deletions;
    files.push({
      path: item.path,
      relPath: item.relPath,
      status: item.status,
      additions: u.additions,
      deletions: u.deletions,
      diff: u.text,
      hunks: hunks.map((h) => ({ index: h.index, header: h.header, oldStart: h.oldStart, oldLen: h.oldLen, newStart: h.newStart, newLen: h.newLen, lines: h.lines })),
      truncated: u.truncated,
      binary: false,
    });
  }
  return {
    sessionId,
    turn: rec.turn,
    ws: rec.ws,
    startTree,
    endTree: endTree || startTree,
    files,
    summary: { files: files.length, additions: totalAdd, deletions: totalDel },
  };
}

// Resolve baseline ("before") text for a file from shadow snapshots (or fallback callback).
export async function baselineTextForFile({ ws, file, sessionId = '', turn = '', fallbackBefore = null } = {}) {
  const root = path.resolve(String(ws));
  const abs = path.isAbsolute(file) ? path.resolve(file) : path.resolve(root, file);
  const rel = path.relative(root, abs).replace(/\\/g, '/');
  if (rel.startsWith('..') || path.isAbsolute(rel)) throw new Error('File path is outside the workspace.');

  if (validId(sessionId)) {
    const list = await listSessionSnapshots(sessionId);
    const candidates = turn
      ? list.filter((r) => r.turn === turn)
      : list.filter((r) => r.kind !== 'rewind' && r.ws && canonicalPath(r.ws) === canonicalPath(root));
    // Prefer earliest turn's startTree that differs from disk (or the specified turn's startTree).
    const picked = turn ? candidates[0] : candidates[0];
    if (picked?.startTree) {
      const buf = await readTreeFile(root, picked.startTree, rel);
      if (buf !== null) return { abs, rel, beforeText: buf.toString('utf8'), existedBefore: true, source: 'snapshot' };
      return { abs, rel, beforeText: '', existedBefore: false, source: 'snapshot' };
    }
  }
  if (fallbackBefore) {
    const fb = await fallbackBefore(abs);
    if (fb) return { abs, rel, beforeText: fb.text, existedBefore: fb.existed, source: 'checkpoint' };
  }
  // Fallback for real Git repositories when no snapshot/checkpoint exists for this file yet.
  if (gitAvailable() && fs.existsSync(path.join(root, '.git'))) {
    const r = await new Promise((resolve) => {
      const ch = spawn('git', ['show', `HEAD:${rel}`], { cwd: root, windowsHide: true, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } });
      const chunks = [];
      ch.stdout.on('data', (d) => chunks.push(d));
      ch.on('error', () => resolve({ code: -1, buf: null }));
      ch.on('close', (code) => resolve({ code, buf: Buffer.concat(chunks) }));
    });
    if (r.code === 0 && r.buf) return { abs, rel, beforeText: r.buf.toString('utf8'), existedBefore: true, source: 'git-head' };
  }
  throw new Error(`There is no earlier version of ${rel} to go back to.`);
}

// Revert a single hunk of `file` against its turn/session baseline, wrapped in filelock and checkpoints so it is undoable.
export async function revertHunk({
  ws,
  file,
  hunkIndex = null,
  hunkHeader = '',
  sessionId = '',
  turn = '',
  beforeChangeFn = null,
  afterChangeFn = null,
  fallbackBefore = null,
  context = 3,
} = {}) {
  if (!ws) throw new Error('ws (workspace) is required.');
  if (!file) throw new Error('file is required.');
  const root = path.resolve(String(ws));
  const abs = path.isAbsolute(file) ? path.resolve(file) : path.resolve(root, file);
  const rel = path.relative(root, abs).replace(/\\/g, '/');
  if (rel.startsWith('..') || path.isAbsolute(rel)) throw new Error('File path is outside the workspace.');

  return withFileLock(abs, async () => {
    const base = await baselineTextForFile({ ws: root, file: rel, sessionId, turn, fallbackBefore });
    let currentText = '';
    try { currentText = await fsp.readFile(abs, 'utf8'); } catch { currentText = ''; }
    const { nextText, reverted, remainingHunks } = revertHunkInText(base.beforeText, currentText, { hunkIndex, hunkHeader, context });

    const undoId = `rewind-hunk-${Date.now().toString(36)}`;
    const ckCtx = validId(sessionId) ? { turn: { chat: sessionId, id: undoId, kind: 'rewind' } } : null;
    if (ckCtx && beforeChangeFn) await beforeChangeFn(ckCtx, abs);
    if (!base.existedBefore && nextText === '' && !fs.existsSync(abs)) {
      // already absent
    } else if (!base.existedBefore && nextText === '') {
      await fsp.rm(abs, { force: true });
    } else {
      await fsp.mkdir(path.dirname(abs), { recursive: true });
      await fsp.writeFile(abs, nextText, 'utf8');
    }
    if (ckCtx && afterChangeFn) await afterChangeFn(ckCtx, abs);
    markStale(abs, { force: true });

    const u = unifiedDiff(base.beforeText, nextText, { context, name: rel });
    return {
      ok: true,
      file: abs,
      relPath: rel,
      source: base.source,
      revertedHunk: { index: reverted.index, header: reverted.header },
      remainingHunks,
      diff: u.text,
      additions: u.additions,
      deletions: u.deletions,
      undoId: ckCtx ? undoId : '',
    };
  });
}
