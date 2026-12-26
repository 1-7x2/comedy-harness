// Roadmap steps 1-3, 7 and 8 (server side): the live event stream (lib/runtime/event-bus.js, GET /api/events), the
// SQLite chat index behind recall (lib/chatindex.js), one change at a time per file (lib/filelock.js), stale reads
// (lib/guard.js), the workspace watcher (lib/watcher.js), whole-workspace snapshots so /rewind also undoes what
// commands changed (lib/snapshots.js + lib/checkpoints.js), one-hunk revert, and worktree .worktreeinclude / diff /
// merge (lib/worktrees.js). A real server on a free port with its own data folder. Run: node --test scripts/checks.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createEventBus } from '../../lib/runtime/event-bus.js';
import { withFileLock, canonicalPath } from '../../lib/filelock.js';
import { createHelperWorktree, finishHelperWorktree, worktreeDiff, mergeWorktreeBranch } from '../../lib/worktrees.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-runtime-'));
const hasGit = spawnSync('git', ['--version'], { windowsHide: true }).status === 0;
const children = [];
after(() => { for (const c of children) { try { c.kill(); } catch { /* gone */ } } try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch { /* busy */ } });

const freePort = () => new Promise((resolve, reject) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); }); s.on('error', reject); });
let base = '';
const H = { 'x-comedy': '1', 'content-type': 'application/json' };
const get = async (p) => (await fetch(`${base}${p}`, { headers: H })).json();
const post = async (p, body) => (await fetch(`${base}${p}`, { method: 'POST', headers: H, body: JSON.stringify(body) })).json();
const tool = (name, args, extra = {}) => post(`/api/tools/${name}`, { args, preset: 'all', ...extra });
async function startServer() {
  if (base) return;
  const port = await freePort();
  const home = path.join(tmp, 'home'); fs.mkdirSync(home, { recursive: true });
  const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], { cwd: ROOT, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, COMEDY_DATA: path.join(tmp, 'data'), COMEDY_PORT: String(port), COMEDY_LSP_AUTO: '0', COMEDY_PLAIN_KEYS: '1', COMEDY_NO_OLLAMA_START: '1', COMEDY_OUTPUT_DIR: path.join(tmp, 'out'), USERPROFILE: home, HOME: home } });
  children.push(child);
  base = `http://127.0.0.1:${port}`;
  for (const end = Date.now() + 20000; Date.now() < end;) {
    try { if ((await fetch(`${base}/api/info`, { headers: H })).ok) return; } catch { /* not yet */ }
    await new Promise((r) => setTimeout(r, 120));
  }
  throw new Error('server did not start');
}
const gitIn = (cwd, ...args) => { const r = spawnSync('git', args, { cwd, windowsHide: true, encoding: 'utf8' }); if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`); return r.stdout.trim(); };
const newRepo = (name) => {
  const repo = path.join(tmp, name); fs.mkdirSync(repo, { recursive: true });
  gitIn(repo, 'init', '-q', '-b', 'main'); gitIn(repo, 'config', 'user.name', 'Test'); gitIn(repo, 'config', 'user.email', 't@example.com'); gitIn(repo, 'config', 'core.autocrlf', 'false');
  return repo;
};

test('event bus: numbered events, replay since a number, filters, and a slow client is dropped without blocking', () => {
  const bus = createEventBus({ maxBuffer: 4, maxQueue: 2 });
  const a = bus.publish('tool.start', { sessionId: 's1' }); bus.publish('tool.end', { sessionId: 's2' }); bus.publish('session.saved', { id: 's1' });
  assert.equal(a.seq, 1);
  assert.deepEqual(bus.replay(1).events.map((e) => e.seq), [2, 3]);
  assert.deepEqual(bus.replay(0, { sessionId: 's1' }).events.map((e) => e.type), ['tool.start', 'session.saved'], 'a session.* event belongs to the chat it names');
  assert.deepEqual(bus.replay(0, { types: 'tool.end' }).events.map((e) => e.seq), [2]);
  for (let i = 0; i < 4; i++) bus.publish('x', {});
  assert.equal(bus.replay(1).missed, true, 'events older than the ring are reported missed');
  let dropped = '';
  const slow = bus.subscribe(() => false, { onDrop: (why) => { dropped = why; } }); // never ready again
  for (let i = 0; i < 4; i++) bus.publish('y', {});
  assert.equal(dropped, 'slow-client'); assert.equal(slow.closed, true);
  assert.equal(bus.stats().clients, 0);
});

test('file lock: calls on the same file run one at a time, whatever the path spelling', async () => {
  const f = path.join(tmp, 'Lock.txt');
  const order = [];
  const job = (tag, ms) => withFileLock(tag.endsWith('lower') ? f.toLowerCase() : f, async () => { order.push(`${tag}+`); await new Promise((r) => setTimeout(r, ms)); order.push(`${tag}-`); });
  await Promise.all([job('a', 30), job('b-lower', 5), job('c', 1)]);
  if (process.platform === 'win32') assert.deepEqual(order, ['a+', 'a-', 'b-lower+', 'b-lower-', 'c+', 'c-']);
  assert.equal(canonicalPath(path.join(tmp, 'x', '..', 'Lock.txt')), canonicalPath(f));
});

test('twenty edit_file calls at once on one file lose no edit; stale reads are caught', async () => {
  await startServer();
  const ws = path.join(tmp, 'edits'); fs.mkdirSync(ws, { recursive: true });
  const file = path.join(ws, 'slots.txt');
  fs.writeFileSync(file, Array.from({ length: 20 }, (_, i) => `slot ${i}: old`).join('\n') + '\n');
  const res = await Promise.all(Array.from({ length: 20 }, (_, i) => tool('edit_file', { path: 'slots.txt', old_string: `slot ${i}: old`, new_string: `slot ${i}: new` }, { workspace: ws, sessionId: 'edits1' })));
  assert.ok(res.every((r) => r.ok), JSON.stringify(res.find((r) => !r.ok)));
  assert.equal(fs.readFileSync(file, 'utf8'), Array.from({ length: 20 }, (_, i) => `slot ${i}: new`).join('\n') + '\n');
  // Read, then the file changes outside the chat: replacing it whole is refused until it is read again.
  const page = path.join(ws, 'page.txt'); fs.writeFileSync(page, 'one\ntwo\n');
  assert.ok((await tool('read_file', { path: 'page.txt' }, { workspace: ws, sessionId: 'edits2' })).ok);
  fs.writeFileSync(page, 'one\ntwo\nthree (by the user)\n');
  const w = await tool('write_file', { path: 'page.txt', content: 'all new\n' }, { workspace: ws, sessionId: 'edits2', turn: { allowRewrite: true } });
  assert.equal(w.ok, false); assert.match(w.output, /changed since you read it, read it again/);
  const e = await tool('edit_file', { path: 'page.txt', old_string: 'two', new_string: 'TWO' }, { workspace: ws, sessionId: 'edits2' });
  assert.ok(e.ok); assert.match(e.output, /changed outside this chat since you last read it/);
  assert.equal(fs.readFileSync(page, 'utf8'), 'one\nTWO\nthree (by the user)\n', 'the user\'s line is kept');
});

test('the event stream carries tool calls and saved chats; recall finds a chat through the SQLite index', async () => {
  await startServer();
  const ac = new AbortController();
  const r = await fetch(`${base}/api/events?types=tool.end,session.saved`, { headers: H, signal: ac.signal });
  assert.equal(r.headers.get('content-type'), 'text/event-stream; charset=utf-8');
  const reader = r.body.getReader(); let text = '';
  const until = async (re) => { const end = Date.now() + 8000; while (!re.test(text) && Date.now() < end) { const { value, done } = await reader.read(); if (done) break; text += new TextDecoder().decode(value); } return re.test(text); };
  await until(/: connected/);
  const ws = path.join(tmp, 'evws'); fs.mkdirSync(ws, { recursive: true }); fs.writeFileSync(path.join(ws, 'a.txt'), 'hi');
  await tool('read_file', { path: 'a.txt' }, { workspace: ws, sessionId: 'ev1' });
  const sid = 'recall_sql_1';
  await fetch(`${base}/api/sessions/${sid}`, { method: 'PUT', headers: H, body: JSON.stringify({ id: sid, title: 'Trip', updated: Date.now(), messages: [{ role: 'user', content: 'plan the zanzibar marmalade tasting' }, { role: 'assistant', content: 'Sure.' }] }) });
  assert.ok(await until(/event: tool\.end[\s\S]*"tool":"read_file"/), text);
  assert.ok(await until(/event: session\.saved[\s\S]*recall_sql_1/), text);
  ac.abort();
  const found = await post('/api/recall', { query: 'what did we say about zanzibar marmalade?' });
  assert.ok(found.results.some((x) => x.id === sid), JSON.stringify(found));
  const stats = await get('/api/events/stats');
  assert.equal(stats.chatIndex.sqlite, true);
  assert.ok(stats.seq >= 2);
});

test('the watcher reports a file changed outside the chat', async () => {
  await startServer();
  const ws = path.join(tmp, 'watchws'); fs.mkdirSync(ws, { recursive: true }); fs.writeFileSync(path.join(ws, 'start.txt'), '1');
  const first = await get(`/api/workspace/changes?ws=${encodeURIComponent(ws)}`);
  const waiting = get(`/api/workspace/changes?ws=${encodeURIComponent(ws)}&since=${first.seq}&wait=8000`);
  await new Promise((r) => setTimeout(r, 400));
  fs.writeFileSync(path.join(ws, 'outside.txt'), 'made by an editor');
  const got = await waiting;
  assert.ok(got.changes.some((c) => JSON.stringify(c).includes('outside.txt')), JSON.stringify(got));
});

test('snapshots: /rewind also undoes what a command made and changed; net turn diff; one hunk back', { skip: !hasGit && 'git is not on PATH' }, async () => {
  await startServer();
  const ws = path.join(tmp, 'snapws'); fs.mkdirSync(ws, { recursive: true });
  fs.writeFileSync(path.join(ws, 'keep.txt'), 'before\n');
  const sid = 'snap1'; const turn = { chat: sid, id: 'u1' };
  assert.equal((await post('/api/snapshots/turn', { sessionId: sid, ws, turn: 'u1', phase: 'start' })).skipped, false);
  const cmd = await tool('run_command', { command: 'node -e "require(\'fs\').writeFileSync(\'gen.txt\',\'made\');require(\'fs\').writeFileSync(\'keep.txt\',\'after\')"' }, { workspace: ws, sessionId: sid, turn });
  assert.ok(cmd.ok, cmd.output);
  const end = await post('/api/snapshots/turn', { sessionId: sid, ws, turn: 'u1', phase: 'end' });
  assert.equal(end.commandFiles, 2, JSON.stringify(end));
  const net = await get(`/api/snapshots/net?sessionId=${sid}&turn=u1`);
  assert.deepEqual(net.files.map((f) => `${f.status} ${f.relPath}`).sort(), ['added gen.txt', 'modified keep.txt']);
  const list = await get(`/api/checkpoints?sessionId=${sid}`);
  assert.equal(list.commandsCovered, true);
  assert.equal(list.checkpoints[0].files.length, 2);
  const done = await post('/api/checkpoints/restore', { sessionId: sid, turn: 'u1', force: true });
  assert.equal(done.done, true, JSON.stringify(done));
  assert.equal(fs.existsSync(path.join(ws, 'gen.txt')), false, 'the made file is gone');
  assert.equal(fs.readFileSync(path.join(ws, 'keep.txt'), 'utf8'), 'before\n', 'the changed file is back');
  assert.equal((await get(`/api/checkpoints?sessionId=${sid}`)).checkpoints.filter((c) => c.kind !== 'rewind').length, 0, 'the undone turn is not added back');
  // One hunk of a two-hunk change goes back; the other stays.
  const lines = Array.from({ length: 30 }, (_, i) => `line ${i}`);
  fs.writeFileSync(path.join(ws, 'two.txt'), `${lines.join('\n')}\n`);
  await post('/api/snapshots/turn', { sessionId: sid, ws, turn: 'u2', phase: 'start' });
  const t2 = { chat: sid, id: 'u2' };
  assert.ok((await tool('edit_file', { path: 'two.txt', old_string: 'line 2\n', new_string: 'LINE TWO\n' }, { workspace: ws, sessionId: sid, turn: t2 })).ok);
  assert.ok((await tool('edit_file', { path: 'two.txt', old_string: 'line 27\n', new_string: 'LINE 27\n' }, { workspace: ws, sessionId: sid, turn: t2 })).ok);
  await post('/api/snapshots/turn', { sessionId: sid, ws, turn: 'u2', phase: 'end' });
  const rv = await post('/api/snapshots/revert-hunk', { ws, file: 'two.txt', hunkIndex: 0, sessionId: sid, turn: 'u2' });
  assert.equal(rv.ok, true, JSON.stringify(rv));
  const now = fs.readFileSync(path.join(ws, 'two.txt'), 'utf8');
  assert.match(now, /^line 2$/m); assert.match(now, /^LINE 27$/m);
  // The Files tab's live view (turn start -> now) has one part left; the turn's own record (the Deliverables card) keeps both.
  const live = await get(`/api/snapshots/net?sessionId=${sid}&live=1`);
  assert.deepEqual(live.files.map((f) => f.hunks.length), [1], JSON.stringify(live.files));
  assert.equal((await get(`/api/snapshots/net?sessionId=${sid}&turn=u2`)).files[0].hunks.length, 2);
  // A part picked by index must still have the header it was shown with: a stale one is refused, the file untouched.
  const stale = await post('/api/snapshots/revert-hunk', { ws, file: 'two.txt', hunkIndex: 0, hunkHeader: '@@ -1,6 +1,6 @@', sessionId: sid, turn: 'u2' });
  assert.match(String(stale.error), /Hunk not found/);
  assert.equal(fs.readFileSync(path.join(ws, 'two.txt'), 'utf8'), now);
  const ok = await post('/api/snapshots/revert-hunk', { ws, file: 'two.txt', hunkIndex: 0, hunkHeader: live.files[0].hunks[0].header, sessionId: sid, turn: 'u2' });
  assert.equal(ok.ok, true, JSON.stringify(ok));
  assert.equal(fs.readFileSync(path.join(ws, 'two.txt'), 'utf8'), `${lines.join('\n')}\n`);
});

test('worktrees: .worktreeinclude copies ignored local files; a branch\'s diff; merge, and a conflict is aborted', { skip: !hasGit && 'git is not on PATH' }, async () => {
  const repo = newRepo('wtrepo');
  fs.writeFileSync(path.join(repo, '.gitignore'), '.env.local\nbuild/\n');
  fs.writeFileSync(path.join(repo, '.worktreeinclude'), '.env.local\n');
  fs.writeFileSync(path.join(repo, 'app.txt'), 'a\nb\nc\n');
  gitIn(repo, 'add', '-A'); gitIn(repo, 'commit', '-q', '-m', 'first');
  fs.writeFileSync(path.join(repo, '.env.local'), 'SECRET=local');
  fs.mkdirSync(path.join(repo, 'build')); fs.writeFileSync(path.join(repo, 'build', 'out.js'), 'x');
  const wt = await createHelperWorktree(repo, 'inc');
  assert.deepEqual(wt.included, ['.env.local']);
  assert.equal(fs.readFileSync(path.join(wt.root, '.env.local'), 'utf8'), 'SECRET=local');
  assert.equal(fs.existsSync(path.join(wt.root, 'build', 'out.js')), false, 'only what .worktreeinclude names');
  fs.writeFileSync(path.join(wt.root, 'app.txt'), 'a\nB from helper\nc\n');
  const fin = await finishHelperWorktree({ ...wt, message: 'helper edit' });
  const d = await worktreeDiff(repo, fin.branch);
  assert.deepEqual(d.files.map((f) => [f.path, f.status, f.additions, f.deletions]), [['app.txt', 'modified', 1, 1]]);
  assert.match(d.diff, /\+B from helper/);
  const m = await mergeWorktreeBranch(repo, fin.branch);
  assert.equal(m.merged, true, JSON.stringify(m));
  assert.equal(fs.readFileSync(path.join(repo, 'app.txt'), 'utf8'), 'a\nB from helper\nc\n');
  // Both sides change the same line: the merge is aborted and the project is as it was.
  const wt2 = await createHelperWorktree(repo, 'clash');
  fs.writeFileSync(path.join(wt2.root, 'app.txt'), 'a\nhelper side\nc\n');
  const fin2 = await finishHelperWorktree({ ...wt2, message: 'clash' });
  fs.writeFileSync(path.join(repo, 'app.txt'), 'a\nmain side\nc\n'); gitIn(repo, 'commit', '-qam', 'main edit');
  const c = await mergeWorktreeBranch(repo, fin2.branch);
  assert.deepEqual([c.merged, c.aborted, c.conflicts], [false, true, ['app.txt']]);
  assert.equal(fs.readFileSync(path.join(repo, 'app.txt'), 'utf8'), 'a\nmain side\nc\n');
  assert.equal(gitIn(repo, 'status', '--porcelain'), '', 'nothing half-merged is left');
  fs.writeFileSync(path.join(repo, 'dirty.txt'), 'x');
  assert.match((await mergeWorktreeBranch(repo, fin2.branch)).error, /uncommitted change/);
});
