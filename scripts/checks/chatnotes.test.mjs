// Chat notes: context.md in each chat's scratchpad (lib/workfolders.js), the guide that tells every AI to keep it,
// finding a compacted message and a chat's summary (public/textrules.js recallChats), and the /api/chat-notes routes.
// Every server here is a throwaway on its own data folder: the real Documents folder is never touched.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ch-chatnotes-'));
process.env.COMEDY_OUTPUT_DIR = path.join(tmp, 'Comedy Harness');
process.env.COMEDY_SCRATCH_DIR = path.join(tmp, 'scratch');
const w = await import('../../lib/workfolders.js');
const { recallChats } = await import('../../public/textrules.js');
test.after(() => { try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { /* a server just stopped may still hold a file (Windows): later */ } });

test('notes: written atomically, read back with the folder\'s other files, cut when long', async () => {
  const dir = path.join(tmp, 'chat-a');
  const empty = await w.readChatNotes(dir);
  assert.equal(empty.path, path.join(dir, w.NOTES_FILE));
  assert.equal(empty.text, '');
  assert.equal(empty.mtime, 0);
  assert.deepEqual(empty.files, []);

  const text = '# Chat context\n\n## Goal\n\nA cheese site.\n';
  assert.deepEqual(await w.writeChatNotes(dir, text), { path: path.join(dir, w.NOTES_FILE), written: true });
  const read = await w.readChatNotes(dir);
  assert.equal(read.text, text);
  assert.ok(read.mtime > 0);
  assert.equal(read.size, Buffer.byteLength(text));

  // The other files of the scratchpad, newest first; the notes themselves are not in the list.
  fs.writeFileSync(path.join(dir, 'old.png'), 'x');
  const old = Date.now() / 1000 - 100;
  fs.utimesSync(path.join(dir, 'old.png'), old, old);
  fs.mkdirSync(path.join(dir, 'sub'));
  fs.writeFileSync(path.join(dir, 'sub', 'draft.md'), 'y');
  assert.deepEqual((await w.readChatNotes(dir)).files, ['sub/draft.md', 'old.png']);

  const cut = await w.readChatNotes(dir, { max: 10 });
  assert.equal(cut.text, `${text.slice(0, 10)}\n…(cut: the file is longer)`);
});

test('onlyIfMissing keeps notes a chat already wrote, but writes over the bare template', async () => {
  const dir = path.join(tmp, 'chat-b');
  const mine = '# Chat context\n\n## Goal\n\nMine.\n';
  await w.writeChatNotes(dir, mine);
  assert.deepEqual(await w.writeChatNotes(dir, '# Chat context\n\n## Goal\n\nOther.\n', { onlyIfMissing: true }), { path: path.join(dir, w.NOTES_FILE), written: false });
  assert.equal((await w.readChatNotes(dir)).text, mine);
  // A copy that is still the template is not a chat's notes yet.
  const fresh = path.join(tmp, 'chat-c');
  await w.writeChatNotes(fresh, w.NOTES_TEMPLATE);
  assert.equal((await w.writeChatNotes(fresh, mine, { onlyIfMissing: true })).written, true);
  assert.equal((await w.readChatNotes(fresh)).text, mine);
  // An empty file counts as nothing written.
  const blank = path.join(tmp, 'chat-d');
  fs.mkdirSync(blank, { recursive: true });
  fs.writeFileSync(path.join(blank, w.NOTES_FILE), '');
  assert.equal((await w.writeChatNotes(blank, mine, { onlyIfMissing: true })).written, true);
});

test('hasNotes and the listing excerpt: the goal and the state, or the first lines, never the bare template', () => {
  assert.equal(w.hasNotes(w.NOTES_TEMPLATE), false);
  assert.equal(w.hasNotes('# Chat context\n\n<!-- a note to self -->\n\n## Goal\n'), false);
  assert.equal(w.hasNotes('# Chat context\n\n## Goal\n\nA cheese site.\n'), true);
  assert.equal(w.notesExcerpt(w.NOTES_TEMPLATE), '');
  assert.equal(w.notesExcerpt(''), '');
  assert.equal(w.notesExcerpt('# Chat context\n\n## Goal\n\nA cheese site.\n\n## State and next steps\n\nColors done, next the menu.'),
    'Goal: A cheese site. State: Colors done, next the menu.');
  assert.equal(w.notesExcerpt('# Chat context\n\n## Decisions\n\nUse warm colors.\n'), 'Use warm colors.');
  const long = w.notesExcerpt(`# Chat context\n\n## Goal\n\n${'x'.repeat(500)}`, 40);
  assert.equal(long.length, 40);
  assert.ok(long.endsWith('…'));
});

test('an untouched old AGENTS.md is upgraded, an edited one is kept', async () => {
  // A folder made by an earlier version: the old guide, written with Windows line endings.
  const root = path.join(tmp, 'folders');
  fs.mkdirSync(root, { recursive: true });
  fs.writeFileSync(path.join(root, 'AGENTS.md'), w.OLD_AGENTS_MD[0].replace(/\n/g, '\r\n'));
  const first = await w.ensureWorkFolders(root);
  assert.equal(first.agentsUpdated, true);
  const upgraded = fs.readFileSync(path.join(root, 'AGENTS.md'), 'utf8');
  assert.equal(upgraded, w.AGENTS_MD.replace(/\n/g, os.EOL));
  assert.ok(upgraded.includes('## Chat notes (context.md)'));
  assert.equal((await w.ensureWorkFolders(root)).agentsUpdated, false, 'nothing left to upgrade');
  // What the user wrote stays as it is.
  fs.writeFileSync(path.join(root, 'AGENTS.md'), 'my own\n');
  assert.equal((await w.ensureWorkFolders(root)).agentsUpdated, false);
  assert.equal(fs.readFileSync(path.join(root, 'AGENTS.md'), 'utf8'), 'my own\n');
  // A new folder gets the new guide.
  const fresh = path.join(tmp, 'fresh-folders');
  assert.equal((await w.ensureWorkFolders(fresh)).agentsUpdated, false);
  assert.equal(fs.readFileSync(path.join(fresh, 'AGENTS.md'), 'utf8'), w.AGENTS_MD.replace(/\n/g, os.EOL));
});

test('recall: a compacted message is found, a hidden one without compacted is not', () => {
  const compacted = { id: 'a', title: 'Old', updated: 1, messages: [{ role: 'user', content: 'The cheese website needs warm colors', hidden: true, compacted: 'auto' }] };
  const hidden = { id: 'b', title: 'Other', updated: 2, messages: [{ role: 'user', content: 'The cheese website needs warm colors', hidden: true }] };
  const found = recallChats([compacted, hidden], 'cheese website colors');
  assert.deepEqual(found.map((r) => r.id), ['a']);
  assert.equal(found[0].role, 'user');
  assert.match(found[0].snippet, /cheese website/);
  assert.equal(found[0].workspace, '');
});

test('recall: the compaction summary counts as a hit', () => {
  const s = { id: 's', title: 'Untitled', updated: 5, summary: 'We picked warm colors for the cheese website.', messages: [{ role: 'user', content: 'hello there' }] };
  const found = recallChats([s], 'cheese website colors');
  assert.equal(found.length, 1);
  assert.equal(found[0].role, 'summary');
  assert.match(found[0].snippet, /warm colors/);
});

test('recall: the chat in the same folder comes first, and the no-terms order is unchanged', () => {
  const messages = [{ role: 'user', content: 'The cheese website colors are warm' }];
  const same = { id: 'same', title: 'Cheese site', updated: 1, workspace: 'C:\\Work\\Cheese', messages };
  const other = { id: 'other', title: 'Cheese site', updated: 9, workspace: 'C:\\Other', messages };
  const found = recallChats([other, same], 'cheese website colors', { workspace: 'c:/work/cheese/' });
  assert.deepEqual(found.map((r) => r.id), ['same', 'other']);
  assert.equal(found[0].workspace, 'C:\\Work\\Cheese');
  // Without the folder, the newer chat is first.
  assert.deepEqual(recallChats([other, same], 'cheese website colors').map((r) => r.id), ['other', 'same']);
  // "What's my previous conversation?" is still the latest chats, newest first.
  const latest = recallChats([{ ...other, messages: [{ role: 'user', content: 'hi' }] }, { ...same, messages: [{ role: 'user', content: 'hi' }] }],
    "what's my previous conversation?", { workspace: 'c:/work/cheese/' });
  assert.deepEqual(latest.map((r) => r.id), ['other', 'same']);
});

test('server: read, write and find chat notes', { timeout: 90000 }, async () => {
  const port = 8100 + Math.floor(Math.random() * 100);
  const data = path.join(tmp, `srv-${port}`);
  const scratch = path.join(tmp, `scratch-${port}`);
  const out = path.join(tmp, `out-${port}`);
  const ws = path.join(tmp, 'cheese-project');
  fs.mkdirSync(path.join(data, 'sessions'), { recursive: true });
  fs.mkdirSync(ws, { recursive: true });
  const id = 'chat-cheese-1';
  const putChat = (chat) => fs.writeFileSync(path.join(data, 'sessions', `${chat.id}.json`), JSON.stringify(chat));
  putChat({ id, title: 'Cheese site', updated: 1234, workspace: ws, messages: [{ role: 'user', content: 'The cheese website colors' }] });
  // An older chat in another folder with the same words: the one in this folder must come first, with its notes.
  putChat({ id: 'chat-recall-5', title: 'Cheese colors', updated: 99999, workspace: path.join(tmp, 'other-project'), messages: [{ role: 'user', content: 'The cheese website colors' }] });
  const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
    env: { ...process.env, COMEDY_OUTPUT_DIR: out, COMEDY_SCRATCH_DIR: scratch, COMEDY_PORT: String(port), COMEDY_DATA: data, COMEDY_NO_REVEAL: '1', COMEDY_LSP_AUTO: '0', COMEDY_CODETOOLS_AUTO: '0', COMEDY_NO_OLLAMA_START: '1',
      COMEDY_OBSIDIAN_DATA_BASE: path.join(tmp, 'obs'), COMEDY_POLICY_FILE: path.join(tmp, 'nopolicy.json'), COMEDY_MANAGED_DIR: path.join(tmp, 'nomanaged') },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const ready = new Promise((resolve, reject) => { const t = setTimeout(() => reject(new Error('server did not start')), 30000); child.stdout.on('data', (d) => { if (/127\.0\.0\.1/.test(String(d))) { clearTimeout(t); resolve(); } }); child.on('exit', () => reject(new Error('server exited'))); });
  const call = async (method, p, body) => {
    const r = await fetch(`http://127.0.0.1:${port}${p}`, { method, headers: { 'x-comedy': '1', 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: r.status, body: await r.json() };
  };
  try {
    await ready;
    // No notes yet: the chat's own file is empty, not an error.
    const empty = await call('GET', `/api/chat-notes?id=${id}`);
    assert.equal(empty.status, 200);
    assert.equal(empty.body.title, 'Cheese site');
    assert.equal(empty.body.text, '');
    assert.deepEqual(empty.body.files, []);
    // Bad ids and chats that are gone.
    assert.equal((await call('GET', '/api/chat-notes?id=..%2Fx')).status, 400);
    assert.equal((await call('GET', '/api/chat-notes?id=nosuchchat')).status, 404);
    // Writing the notes.
    const text = '# Chat context\n\n## Goal\n\nA cheese website with warm colors.\n';
    assert.deepEqual((await call('POST', '/api/chat-notes', { id, text })).body, { path: path.join(scratch, id, 'context.md'), written: true });
    const read = await call('GET', `/api/chat-notes?id=${id}`);
    assert.equal(read.body.text, text);
    assert.ok(read.body.mtime > 0);
    assert.equal(read.body.workspace, ws);
    assert.equal(read.body.updated, 1234);
    // onlyIfMissing keeps what is there; empty text and a bad id are refused.
    assert.equal((await call('POST', '/api/chat-notes', { id, text: 'other', onlyIfMissing: true })).body.written, false);
    assert.equal((await call('POST', '/api/chat-notes', { id, text: '   ' })).status, 400);
    assert.equal((await call('POST', '/api/chat-notes', { id: 'bad id!', text: 'x' })).status, 400);
    // Other chats: one in the same folder, one elsewhere, and a subagent chat that is skipped.
    const other = 'chat-cheese-2';
    const third = 'chat-other-3';
    const sub = 'chat-sub-4';
    putChat({ id: other, title: 'Old cheese', updated: 500, workspace: ws, messages: [{ role: 'user', content: 'hi' }] });
    putChat({ id: third, title: 'Garden', updated: 700, workspace: path.join(tmp, 'garden'), messages: [{ role: 'user', content: 'hi' }] });
    putChat({ id: sub, title: 'Cheese helper', updated: 900, workspace: ws, subagent: true, messages: [{ role: 'user', content: 'hi' }] });
    await call('POST', '/api/chat-notes', { id: other, text: '# Chat context\n\n## Goal\n\nThe cheese website menu page.\n' });
    await call('POST', '/api/chat-notes', { id: third, text: '# Chat context\n\n## Goal\n\nPlant the garden.\n' });
    await call('POST', '/api/chat-notes', { id: sub, text: '# Chat context\n\n## Goal\n\nCheese website helper.\n' });
    // The chat itself was written first, so the other one is the newest.
    const past = Date.now() / 1000 - 60;
    fs.utimesSync(path.join(scratch, id, 'context.md'), past, past);
    const found = await call('POST', '/api/chat-notes/find', { query: 'cheese website menu', workspace: ws, exclude: id });
    assert.deepEqual(found.body.results.map((r) => r.id), [other]);
    assert.equal(found.body.results[0].sameProject, true);
    assert.match(found.body.results[0].excerpt, /^Goal: The cheese website menu page\./);
    assert.equal(found.body.results[0].path, path.join(scratch, other, 'context.md'));
    // A word from another project's notes finds that chat without the folder.
    const garden = await call('POST', '/api/chat-notes/find', { query: 'garden' });
    assert.deepEqual(garden.body.results.map((r) => r.id), [third]);
    assert.equal(garden.body.results[0].sameProject, false);
    // No query: the same project's notes, newest first, at most max.
    assert.deepEqual((await call('POST', '/api/chat-notes/find', { workspace: ws })).body.results.map((r) => r.id), [other, id]);
    assert.deepEqual((await call('POST', '/api/chat-notes/find', { workspace: ws, max: 1 })).body.results.map((r) => r.id), [other]);
    // /api/recall: the chat in this folder comes first (the other one is newer), and its notes come with it.
    const recall = await call('POST', '/api/recall', { query: 'cheese website colors', workspace: ws });
    assert.deepEqual(recall.body.results.map((r) => r.id).slice(0, 2), [id, 'chat-recall-5']);
    assert.match(recall.body.results[0].notes, /^Goal: A cheese website with warm colors\./);
  } finally {
    child.kill();
  }
});
