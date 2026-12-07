// Checks for chat tags and archive (roadmap Step 12.3, server.js): the session fields in the list, the tag and
// archive routes, the bulk route (archive | unarchive | delete | export | tag), the archived filter, and Ctrl+K
// search still finding an archived chat.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-sessiontags-'));
// (Windows can hold the folder for a moment after the server exits: retry, and a leftover temp folder is not a failure.)
test.after(() => { try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { /* left in temp */ } });

test('the server: tags, archive, bulk actions, the list filter, and search', { timeout: 60000 }, async () => {
  const home = path.join(tmp, 'home');
  const port = 7940 + Math.floor(Math.random() * 60);
  const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], { env: { ...process.env, USERPROFILE: home, HOME: home, COMEDY_PORT: String(port), COMEDY_DATA: path.join(tmp, 'data'), COMEDY_NO_REVEAL: '1', COMEDY_LSP_AUTO: '0', COMEDY_OBSIDIAN_DATA_BASE: path.join(tmp, 'obs'), COMEDY_POLICY_FILE: path.join(tmp, 'nopolicy.json'), COMEDY_MANAGED_DIR: path.join(tmp, 'nomanaged') }, stdio: ['ignore', 'pipe', 'pipe'] });
  try {
    await new Promise((resolve, reject) => { const t = setTimeout(() => reject(new Error('server did not start')), 20000); child.stdout.on('data', (d) => { if (/127\.0\.0\.1/.test(String(d))) { clearTimeout(t); resolve(); } }); child.on('exit', () => reject(new Error('server exited'))); });
    const base = `http://127.0.0.1:${port}`;
    const H = { 'x-comedy': '1', 'content-type': 'application/json' };
    const post = async (p, body) => (await fetch(`${base}${p}`, { method: 'POST', headers: H, body: JSON.stringify(body) })).json();
    const put = async (p, body) => (await fetch(`${base}${p}`, { method: 'PUT', headers: H, body: JSON.stringify(body) })).json();
    const get = async (p) => (await fetch(`${base}${p}`, { headers: H })).json();
    const del = async (p) => (await fetch(`${base}${p}`, { method: 'DELETE', headers: H })).json();
    const now = Date.now();
    for (const id of ['chat-one', 'chat-two', 'chat-three']) {
      await put(`/api/sessions/${id}`, { id, title: `Title ${id}`, created: now, updated: now, workspace: '', messages: [{ role: 'user', content: `about ${id} widgets`, ts: now }] });
    }
    // Tags: trimmed, lowercased, deduped; the list carries them.
    let r = await post('/api/sessions/tag', { id: 'chat-one', tags: ['  Work ', 'work', 'URGENT', ''] });
    assert.deepEqual(r.tags, ['work', 'urgent']);
    let list = await get('/api/sessions');
    assert.deepEqual(list.find((s) => s.id === 'chat-one').tags, ['work', 'urgent']);
    assert.equal(list.find((s) => s.id === 'chat-one').archived, false);
    assert.deepEqual(list.find((s) => s.id === 'chat-two').tags, []);
    // Archive one chat: the default list still includes it (the page filters), with its flag.
    r = await post('/api/sessions/archive', { id: 'chat-one', archived: true });
    assert.equal(r.archived, true);
    list = await get('/api/sessions');
    assert.equal(list.find((s) => s.id === 'chat-one').archived, true);
    assert.equal(list.length, 3);
    assert.deepEqual((await get('/api/sessions?archived=1')).map((s) => s.id), ['chat-one']);
    assert.deepEqual((await get('/api/sessions?archived=0')).map((s) => s.id).sort(), ['chat-three', 'chat-two']);
    // Ctrl+K's route still finds the archived chat.
    const hits = await get('/api/search?q=widgets');
    assert.ok(hits.some((s) => s.id === 'chat-one'), 'archived chats stay searchable');
    // Bulk: archive two, tag them, unarchive one.
    r = await post('/api/sessions/bulk', { ids: ['chat-two', 'chat-three'], action: 'archive' });
    assert.equal(r.ok, true);
    assert.deepEqual(r.results.map((x) => x.archived), [true, true]);
    r = await post('/api/sessions/bulk', { ids: ['chat-two', 'chat-three'], action: 'tag', tag: 'later' });
    assert.deepEqual(r.results.map((x) => x.tags), [['later'], ['later']]);
    r = await post('/api/sessions/bulk', { ids: ['chat-two'], action: 'unarchive' });
    assert.equal(r.results[0].archived, false);
    assert.deepEqual((await get('/api/sessions?archived=1')).map((s) => s.id).sort(), ['chat-one', 'chat-three']);
    // Bulk export: the existing export JSON format, only the named chats.
    r = await post('/api/sessions/bulk', { ids: ['chat-one', 'chat-three'], action: 'export' });
    assert.equal(r.format, 'comedy-harness-export');
    assert.equal(r.sessionCount, 2);
    assert.deepEqual(r.sessions.map((s) => s.id).sort(), ['chat-one', 'chat-three']);
    assert.equal(r.sessions[0].messages.length, 1);
    // Bulk delete: the existing delete path (the chat is gone, its file too).
    r = await post('/api/sessions/bulk', { ids: ['chat-three'], action: 'delete' });
    assert.equal(r.ok, true);
    assert.equal((await fetch(`${base}/api/sessions/chat-three`, { headers: H })).status, 404);
    assert.ok(!fs.existsSync(path.join(tmp, 'data', 'sessions', 'chat-three.json')));
    // Bad requests are answered, not run.
    assert.equal((await fetch(`${base}/api/sessions/tag`, { method: 'POST', headers: H, body: JSON.stringify({ id: '../evil', tags: [] }) })).status, 400);
    assert.equal((await fetch(`${base}/api/sessions/archive`, { method: 'POST', headers: H, body: JSON.stringify({ id: 'no-such-chat', archived: true }) })).status, 404);
    assert.equal((await fetch(`${base}/api/sessions/bulk`, { method: 'POST', headers: H, body: JSON.stringify({ ids: [], action: 'archive' }) })).status, 400);
    assert.equal((await fetch(`${base}/api/sessions/bulk`, { method: 'POST', headers: H, body: JSON.stringify({ ids: ['chat-one'], action: 'nope' }) })).status, 400);
    assert.equal((await fetch(`${base}/api/sessions/bulk`, { method: 'POST', headers: H, body: JSON.stringify({ ids: ['chat-one'], action: 'tag' }) })).status, 400);
    // The single DELETE route still works after the refactor.
    r = await del('/api/sessions/chat-two');
    assert.equal(r.ok, true);
    assert.equal((await fetch(`${base}/api/sessions/chat-two`, { headers: H })).status, 404);
  } finally {
    child.kill();
  }
});
