// Checks for the same thing said in other words (roadmap 97): search_chats takes several wordings (queries), the
// results are merged and ranked with duplicates removed (public/textrules.js recallChatsMulti), and an Ollama
// embedding model ALREADY on the PC re-ranks them by meaning (lib/recallembed.js) — here a stand-in Ollama on a free
// local port, never the real one. Without an embedding model, or with Ollama not running, the plain search stands.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { recallChats, recallChatsMulti, SEARCH_CHATS_DESCRIPTION } from '../../public/textrules.js';
import { createRecallEmbed } from '../../lib/recallembed.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ch-wordings-'));
test.after(() => { try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { /* a server just stopped may still hold a file (Windows) */ } });

const chat = (id, text, updated, more = {}) => ({ id, title: `Chat ${id}`, updated, workspace: '', messages: [{ role: 'user', content: text, ts: updated }], ...more });

test('several wordings at once: merged, ranked, duplicates removed', () => {
  const a = chat('a', 'we fixed the car engine', 200);
  const b = chat('b', 'the automobile engine was fixed', 300);
  const c = chat('c', 'mobil itu sudah diperbaiki', 100);
  const d = chat('d', 'the car and the automobile both', 400);
  const found = recallChatsMulti([a, b, c, d], ['car', 'automobile', 'mobil']);
  assert.deepEqual(found.map((r) => r.id).sort(), ['a', 'b', 'c', 'd'], 'every wording finds its chat');
  assert.equal(new Set(found.map((r) => r.id)).size, 4, 'no duplicates');
  assert.deepEqual(found.slice(0, 2).map((r) => r.id), ['d', 'b'], 'a chat two wordings find comes first');
  assert.ok(!('score' in found[0]), 'the score stays internal');
  // The same wording twice (or in other capital letters) is one search.
  const once = recallChatsMulti([a, b], ['car', 'CAR', ' car ']);
  assert.deepEqual(once.map((r) => r.id), ['a']);
  // One wording is the plain search; none is the latest chats.
  assert.deepEqual(recallChatsMulti([a, b], ['automobile']).map((r) => r.id), ['b']);
  assert.deepEqual(recallChatsMulti([a, b], []).map((r) => r.id), recallChats([a, b], '').map((r) => r.id));
  // withScore keeps the score for the meaning re-rank.
  const scored = recallChats([a], 'car', { withScore: true });
  assert.equal(typeof scored[0].score, 'number');
});

// A stand-in Ollama: /api/tags lists what it has, /api/show answers capabilities, /api/embed gives a vector per text.
// The vectors here are a tiny meaning space: anything about zebras is [1, 0], everything else [0, 1].
function standinOllama({ models, showCaps = null, embed = null, slowTags = false }) {
  const calls = { tags: 0, show: 0, embed: 0, inputs: [] };
  const vec = (t) => (String(t).toLowerCase().includes('zebra') ? [1, 0] : [0, 1]);
  const server = http.createServer(async (req, res) => {
    let b = ''; for await (const c of req) b += c; const j = b ? JSON.parse(b) : {};
    const send = (o) => { if (res.destroyed || res.writableEnded) return; res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (req.url === '/api/tags') { calls.tags++; if (slowTags) return setTimeout(() => send({ models }), 5000).unref(); return send({ models }); }
    if (req.url === '/api/show') { calls.show++; return send({ capabilities: showCaps || [] }); }
    if (req.url === '/api/embed') {
      calls.embed++; calls.inputs.push(j.input);
      if (embed === 'fail') { res.writeHead(500); return res.end('{}'); }
      return send({ embeddings: (j.input || []).map(vec) });
    }
    res.writeHead(404); res.end('{}');
  });
  return { server, calls, listen: () => new Promise((r) => server.listen(0, '127.0.0.1', () => r(server.address().port))) };
}
const EMBED_MODEL = { name: 'nomic-embed-text:latest', details: { family: 'nomic-bert' } };
const results2 = [{ id: 'x', title: 'X', updated: 20 }, { id: 'y', title: 'Y', updated: 10 }];
const sessions2 = [chat('x', 'engine zebra stripes', 20), chat('y', 'engine apple pie', 10)];

test('an embedding model already on the PC re-ranks by meaning; vectors are cached, bounded, renewed on change', async () => {
  const o = standinOllama({ models: [EMBED_MODEL] });
  const port = await o.listen();
  const data = path.join(tmp, `embed-${port}`); fs.mkdirSync(data, { recursive: true });
  try {
    const e = createRecallEmbed({ baseUrl: `http://127.0.0.1:${port}`, dataDir: data });
    assert.equal(await e.detectModel(), 'nomic-embed-text:latest', 'a known embedding family is recognized');
    // The word search put x first (newer); the meaning of the query puts y first.
    const ranked = await e.rerank(results2, sessions2, 'apple pie');
    assert.deepEqual(ranked.map((r) => r.id), ['y', 'x']);
    assert.equal(o.calls.embed, 1);
    assert.deepEqual(o.calls.inputs[0], ['apple pie', 'Chat x engine zebra stripes', 'Chat y engine apple pie']);
    // The vectors are kept small in DATA, and the next look embeds only the query.
    const saved = JSON.parse(fs.readFileSync(path.join(data, 'recall-vectors.json'), 'utf8'));
    assert.equal(saved.model, 'nomic-embed-text:latest');
    assert.deepEqual(Object.keys(saved.chats).sort(), ['x', 'y']);
    const again = await e.rerank(results2, sessions2, 'apple pie');
    assert.deepEqual(again.map((r) => r.id), ['y', 'x']);
    assert.equal(o.calls.embed, 2);
    assert.deepEqual(o.calls.inputs[1], ['apple pie'], 'the chats come from the cache');
    // A changed chat is embedded again.
    const changed = [chat('x', 'engine zebra stripes', 21), sessions2[1]];
    await e.rerank(results2, changed, 'apple pie');
    assert.equal(o.calls.embed, 3);
    assert.equal(o.calls.inputs[2].length, 2, 'only the changed chat and the query');
    // The cache stays bounded: the least recently used go.
    const full = { model: 'nomic-embed-text:latest', chats: {} };
    for (let i = 0; i < 150; i++) full.chats[`old${i}`] = { updated: 1, used: 1, vec: [0, 1] };
    fs.writeFileSync(path.join(data, 'recall-vectors.json'), JSON.stringify(full));
    const e2 = createRecallEmbed({ baseUrl: `http://127.0.0.1:${port}`, dataDir: data });
    await e2.rerank(results2, sessions2, 'apple pie');
    const kept = JSON.parse(fs.readFileSync(path.join(data, 'recall-vectors.json'), 'utf8'));
    assert.equal(Object.keys(kept.chats).length, 150);
    assert.ok(kept.chats.x && kept.chats.y, 'the chats just looked at stay');
  } finally { o.server.close(); }
});

test('detection: capabilities say embedding, or a name hint is checked with /api/show; a chat model is not one', async () => {
  const byCaps = standinOllama({ models: [{ name: 'embed-x', capabilities: ['embedding'] }] });
  const p1 = await byCaps.listen();
  const byName = standinOllama({ models: [{ name: 'my-embed-model' }], showCaps: ['embedding'] });
  const p2 = await byName.listen();
  const chatOnly = standinOllama({ models: [{ name: 'gemma4:e4b', capabilities: ['completion', 'tools'], details: { family: 'gemma4' } }] });
  const p3 = await chatOnly.listen();
  try {
    assert.equal(await createRecallEmbed({ baseUrl: `http://127.0.0.1:${p1}`, dataDir: tmp }).detectModel(), 'embed-x');
    assert.equal(await createRecallEmbed({ baseUrl: `http://127.0.0.1:${p2}`, dataDir: tmp }).detectModel(), 'my-embed-model');
    assert.equal(byName.calls.show, 1);
    assert.equal(await createRecallEmbed({ baseUrl: `http://127.0.0.1:${p3}`, dataDir: tmp }).detectModel(), null);
    assert.equal(chatOnly.calls.show, 0, 'a chat model is not asked about');
  } finally { byCaps.server.close(); byName.server.close(); chatOnly.server.close(); }
});

test('no embedding model, Ollama not running, a slow or failing embed: the plain order stands, fast and silent', async () => {
  const chatOnly = standinOllama({ models: [{ name: 'gemma4:e4b', capabilities: ['completion'], details: { family: 'gemma4' } }] });
  const p1 = await chatOnly.listen();
  const failing = standinOllama({ models: [EMBED_MODEL], embed: 'fail' });
  const p2 = await failing.listen();
  const slow = standinOllama({ models: [EMBED_MODEL], slowTags: true });
  const p3 = await slow.listen();
  try {
    const plain = createRecallEmbed({ baseUrl: `http://127.0.0.1:${p1}`, dataDir: tmp });
    assert.deepEqual((await plain.rerank(results2, sessions2, 'apple pie')).map((r) => r.id), ['x', 'y']);
    assert.equal(chatOnly.calls.embed, 0, 'nothing is embedded without an embedding model');
    // Not running: a port nothing listens on.
    const closed = await new Promise((r) => { const s = http.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
    const gone = createRecallEmbed({ baseUrl: `http://127.0.0.1:${closed}`, dataDir: tmp });
    const t0 = Date.now();
    assert.deepEqual((await gone.rerank(results2, sessions2, 'apple pie')).map((r) => r.id), ['x', 'y']);
    assert.ok(Date.now() - t0 < 2000, 'a refused connection falls back at once');
    // A slow Ollama is not waited for past the short timeout.
    const sleepy = createRecallEmbed({ baseUrl: `http://127.0.0.1:${p3}`, dataDir: tmp });
    const t1 = Date.now();
    assert.deepEqual((await sleepy.rerank(results2, sessions2, 'apple pie')).map((r) => r.id), ['x', 'y']);
    assert.ok(Date.now() - t1 < 3000, 'the detection timeout is short');
    // An embed that fails keeps the word search's order.
    const bad = createRecallEmbed({ baseUrl: `http://127.0.0.1:${p2}`, dataDir: tmp });
    assert.deepEqual((await bad.rerank(results2, sessions2, 'apple pie')).map((r) => r.id), ['x', 'y']);
    // One result, or no query: nothing to re-rank.
    assert.deepEqual((await bad.rerank(results2.slice(0, 1), sessions2, 'apple pie')).map((r) => r.id), ['x']);
    assert.deepEqual((await bad.rerank(results2, sessions2, '')).map((r) => r.id), ['x', 'y']);
  } finally { chatOnly.server.close(); failing.server.close(); slow.server.close(); }
});

test('server: /api/recall merges queries and re-ranks with the stand-in embedding Ollama; plain without one', { timeout: 120000 }, async () => {
  const port = 8400 + Math.floor(Math.random() * 100);
  const data = path.join(tmp, `srv-${port}`);
  fs.mkdirSync(path.join(data, 'sessions'), { recursive: true });
  const put = (s) => fs.writeFileSync(path.join(data, 'sessions', `${s.id}.json`), JSON.stringify(s));
  put(chat('x', 'the engine zebra stripes', 2000));
  put(chat('y', 'the engine apple pie', 1000));
  put(chat('z', 'the automobile was fixed', 500));
  const env = { ...process.env, COMEDY_DATA: data, COMEDY_NO_REVEAL: '1', COMEDY_LSP_AUTO: '0', COMEDY_CODETOOLS_AUTO: '0', COMEDY_NO_OLLAMA_START: '1',
    COMEDY_OBSIDIAN_DATA_BASE: path.join(tmp, 'obs'), COMEDY_POLICY_FILE: path.join(tmp, 'nopolicy.json'), COMEDY_MANAGED_DIR: path.join(tmp, 'nomanaged') };
  const startServer = (p) => {
    const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], { env: { ...env, COMEDY_PORT: String(p) }, stdio: ['ignore', 'pipe', 'pipe'] });
    const ready = new Promise((resolve, reject) => { const t = setTimeout(() => reject(new Error('server did not start')), 30000); child.stdout.on('data', (d) => { if (/127\.0\.0\.1/.test(String(d))) { clearTimeout(t); resolve(); } }); child.on('exit', () => reject(new Error('server exited'))); });
    return { child, ready };
  };
  const recall = async (p, body) => (await fetch(`http://127.0.0.1:${p}/api/recall`, { method: 'POST', headers: { 'x-comedy': '1', 'content-type': 'application/json' }, body: JSON.stringify(body) })).json();
  const settingsWith = (url) => fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ ollamaUrl: url, updateCheck: false, modelsCatalogSync: false, autoTitle: false }));
  const o = standinOllama({ models: [EMBED_MODEL] });
  const oport = await o.listen();
  settingsWith(`http://127.0.0.1:${oport}`);
  const first = startServer(port);
  const plain = standinOllama({ models: [{ name: 'gemma4:e4b', capabilities: ['completion'], details: { family: 'gemma4' } }] });
  const pport = await plain.listen();
  let second = null;
  try {
    await first.ready;
    // "engine" finds x and y (a tie, newer x first); the meaning of the query puts y first.
    const ranked = await recall(port, { query: 'engine' });
    assert.deepEqual(ranked.results.map((r) => r.id), ['y', 'x']);
    // Another wording finds the chat the first words never would.
    const merged = await recall(port, { query: 'engine', queries: ['automobile'] });
    assert.deepEqual(merged.results.map((r) => r.id).sort(), ['x', 'y', 'z']);
    assert.equal(merged.results[2].id, 'x', 'the zebra chat is last by meaning');
    // Without an embedding model the plain order stands (a fresh process: the detection cache is per process).
    first.child.kill();
    await new Promise((r) => first.child.on('exit', r));
    settingsWith(`http://127.0.0.1:${pport}`);
    second = startServer(port + 1);
    await second.ready;
    const plainOrder = await recall(port + 1, { query: 'engine' });
    assert.deepEqual(plainOrder.results.map((r) => r.id), ['x', 'y'], 'newest first without a meaning model');
    assert.equal(plain.calls.embed, 0);
  } finally { first.child.kill(); second?.child.kill(); o.server.close(); plain.server.close(); }
});

test('the app and the CLI offer queries and pass them through; the description tells the model to use wordings', () => {
  const app = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
  const cli = fs.readFileSync(path.join(ROOT, 'cli.js'), 'utf8');
  for (const [src, marker] of [[app, 'search_chats: { description:'], [cli, "{ name: 'search_chats',"]]) {
    const i = src.indexOf(marker);
    const def = src.slice(i, src.indexOf('\n', i));
    assert.ok(def.includes('queries:'), 'search_chats offers queries');
  }
  assert.match(app, /queries: Array\.isArray\(a\.queries\) \? a\.queries\.map\(String\) : undefined/);
  assert.match(cli, /queries: Array\.isArray\(a\.queries\) \? a\.queries\.map\(String\) : undefined/);
  assert.match(SEARCH_CHATS_DESCRIPTION, /2-4 wordings/);
  assert.match(SEARCH_CHATS_DESCRIPTION, /other languages/);
});
