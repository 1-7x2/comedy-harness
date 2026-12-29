// What an undo of a command gives back is what was there, byte for byte (2026-12-28). The copies of a folder went through the
// project's .gitattributes: "* text=auto" took the Windows line ends away, a file under Git LFS came back as its pointer, UTF-16 as
// UTF-8. And when .gitignore was changed in the turn, the files it had listed counted as new, so an undo deleted them.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as s from '../../lib/snapshots.js';

const skip = spawnSync('git', ['--version']).status !== 0 && 'git is not on PATH';
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-undo-'))); after(() => { try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }); } catch { /* in use */ } });
s.configureSnapshots({ dataDir: path.join(tmp, 'data') });
const folder = (n) => { const ws = path.join(tmp, n); fs.mkdirSync(ws, { recursive: true }); return { ws, put: (p, t) => { fs.mkdirSync(path.dirname(path.join(ws, p)), { recursive: true }); fs.writeFileSync(path.join(ws, p), t); } }; };
const turn = async (ws, id, work) => { await new Promise((r) => setTimeout(r, 150)); await s.recordTurnSnapshot({ sessionId: 'c1', ws, turn: id, phase: 'start' }); await work(); await s.recordTurnSnapshot({ sessionId: 'c1', ws, turn: id, phase: 'end' }); return Object.fromEntries((await s.turnChanges('c1', id)).map((c) => [c.relPath, c])); };

test('line ends, Git LFS and other encodings come back as they were', { skip }, async () => {
  const { ws, put } = folder('attributes'); const was = { 'w.txt': Buffer.from('one\r\ntwo\r\n'), 'a.big': Buffer.from('REAL '.repeat(200)), 't.u16': Buffer.from('hällo\n', 'utf16le'), 'app/[id]/p.js': Buffer.from('a') };
  // (a filter of our own in the place of Git LFS: it leaves only "pointer")
  const home = path.join(tmp, 'home'); fs.mkdirSync(home, { recursive: true }); fs.writeFileSync(path.join(home, '.gitconfig'), '[filter "lfs"]\n\tclean = echo pointer\n\trequired = true\n'); const before = process.env.GIT_CONFIG_GLOBAL; process.env.GIT_CONFIG_GLOBAL = path.join(home, '.gitconfig');
  try {
    put('.gitattributes', '* text=auto\n*.big filter=lfs -text\n*.u16 working-tree-encoding=UTF-16LE text\n'); for (const [p, t] of Object.entries(was)) put(p, t);
    const got = await turn(ws, 't1', () => { for (const p of Object.keys(was)) put(p, 'other'); }); for (const [p, t] of Object.entries(was)) assert.ok(got[p]?.before?.equals(t), `${p}: ${got[p]?.before}`);
  } finally { if (before === undefined) delete process.env.GIT_CONFIG_GLOBAL; else process.env.GIT_CONFIG_GLOBAL = before; }
});

test('a folder whose copies an older version took is taken anew', { skip }, async () => {
  const { ws, put } = folder('older'); put('.gitattributes', '* text=auto\n'); put('w.txt', 'one\r\n'); await s.captureSnapshot(ws);
  const git = fs.readdirSync(path.join(tmp, 'data', 'snapshots'), { recursive: true }).map((f) => path.join(tmp, 'data', 'snapshots', f)).filter((f) => f.endsWith(path.join('info', 'attributes'))); assert.ok(git.length); for (const f of git) fs.rmSync(f); // as it was before
  const got = await turn(ws, 't2', () => put('w.txt', 'x')); assert.equal(String(got['w.txt'].before), 'one\r\n');
});

test('a file that was there before is not "new" when .gitignore stops listing it, and a renamed or new one is', { skip }, async () => {
  const { ws, put } = folder('ignored'); put('.gitignore', 'secret.json\nlogs/\n'); put('secret.json', 'my keys'); put('logs/a.log', 'l'); put('old.js', 'code'); put('kept.js', 'k');
  const got = await turn(ws, 't3', () => { put('.gitignore', '# nothing\nkept.js\n'); put('made.js', 'n'); fs.renameSync(path.join(ws, 'old.js'), path.join(ws, 'new.js')); });
  assert.deepEqual(Object.values(got).map((c) => [c.relPath, c.status]).sort(), [['.gitignore', 'modified'], ['made.js', 'added'], ['new.js', 'added'], ['old.js', 'deleted']], 'never secret.json or logs/a.log (an undo would delete them), and kept.js is not gone');
  assert.deepEqual((await s.getNetTurnDiff({ sessionId: 'c1', turn: 't3' })).files.map((f) => f.relPath).sort(), ['.gitignore', 'made.js', 'new.js', 'old.js']);
  assert.ok(execFileSync('git', ['--version']));
});

// A file that is open in another program or read-only can't be written back. The undo said so, and threw its old content away.
test('a file that could not be written back can be tried again', async () => {
  const c = await import('../../lib/checkpoints.js'); c.configureCheckpoints({ dataDir: path.join(tmp, 'data2') }); const { ws, put } = folder('stuck'); const ctx = { turn: { chat: 'c9', id: 't1' } };
  const [a, b] = ['a.txt', 'b.txt'].map((n) => { put(n, `old ${n}`); return path.join(ws, n); }); for (const f of [a, b]) { await c.beforeChange(ctx, f); fs.writeFileSync(f, 'new'); await c.afterChange(ctx, f); }
  fs.chmodSync(a, 0o444); let r; try { fs.writeFileSync(a, 'x'); fs.writeFileSync(a, 'new'); return; } catch { /* it is really shut (root on Linux may write everywhere) */ }
  try { r = await c.restore('c9', { turn: 't1' }); } finally { fs.chmodSync(a, 0o666); }
  assert.deepEqual([r.restored.map((f) => path.basename(f)), r.failed.map((f) => path.basename(f.path))], [['b.txt'], ['a.txt']]); assert.equal(fs.readFileSync(b, 'utf8'), 'old b.txt');
  assert.deepEqual((await c.listCheckpoints('c9')).filter((t) => t.kind === 'turn').map((t) => t.files.map((f) => path.basename(f.path))), [['a.txt']], 'only what is left to do is still there');
  const again = await c.restore('c9', { turn: 't1' }); assert.equal(again.done, true); assert.equal(fs.readFileSync(a, 'utf8'), 'old a.txt'); assert.deepEqual((await c.listCheckpoints('c9')).filter((t) => t.kind === 'turn'), []);
});
