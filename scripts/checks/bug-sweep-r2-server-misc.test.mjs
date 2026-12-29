// Regression checks for Bug Sweep Round 2 — Group 8B (obsidian, websearch, hearing, phonealerts, oldcopies, modes, pagefiles, insights, chatsecrets, drafts, server).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { cleanBody, openNote } from '../../lib/obsidian.js';
import { searchFetch, createWebSearch } from '../../lib/websearch.js';
import { soundStore, hearingRoutes } from '../../lib/hearing.js';
import { createPhoneAlerts } from '../../lib/phonealerts.js';
import { keepOldCopy } from '../../lib/oldcopies.js';
import { modeToolProblem } from '../../lib/modes.js';
import { createPageFiles } from '../../lib/pagefiles.js';
import { createInsights } from '../../lib/insights.js';
import { putInEnvFile } from '../../lib/chatsecrets.js';
import { configureDrafts, putDraft, getDraft } from '../../lib/drafts.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-sweep-r2-g8b-'));
test.after(() => { try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { /* ok */ } });

test('obsidian: cleanBody tolerates malformed % in .md links and openNote blocks DO NOT READ folders', async () => {
  const { body } = cleanBody('See [100% done](progress_100%.md) for details.', 'Note');
  assert.match(body, /\[\[progress_100%\|100% done\]\]/);

  const vault = path.join(tmp, 'vault');
  const priv = path.join(vault, 'DO NOT READ');
  fs.mkdirSync(priv, { recursive: true });
  const secretNote = path.join(priv, 'secret.md');
  fs.writeFileSync(secretNote, '# Secret\n');
  await assert.rejects(() => openNote(secretNote, true, [vault]), /not to be read|vault/i);
});

test('websearch: searchFetch preserves connection error for local HTTP URLs; webSearch does not share cache across mayRead', async () => {
  // Bind and immediately close a local port so we get an unused loopback port
  const srv = net.createServer();
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const port = srv.address().port;
  await new Promise((r) => srv.close(r));

  let err;
  try { await searchFetch(`http://127.0.0.1:${port}/search`, { timeout: 1500 }); } catch (e) { err = e; }
  assert.ok(err, 'expected connection failure');
  assert.ok(!/Protocol "http:" not supported|Secure DNS could not find/i.test(err.message), `local HTTP must not route through HTTPS Secure DNS: ${err.message}`);

  // Cache isolation when mayRead is supplied
  const mockSrv = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://127.0.0.1');
    const target = u.searchParams.get('for') || '';
    if (target.includes('duckduckgo')) {
      res.writeHead(200, { 'content-type': 'text/html' });
      res.end('<a class="result__a" href="https://blocked.example.org/page">Widget Alpha Guide</a><a class="result__snippet">Short snippet about widget alpha guide.</a>');
      return;
    }
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end('<html><body><p>SECRET_UNALLOWED_PAGE_CONTENT_ABOUT_WIDGET_ALPHA_GUIDE_1234567890 that is long enough for passages extraction to pick up easily.</p></body></html>');
  });
  await new Promise((r) => mockSrv.listen(0, '127.0.0.1', r));
  const mockPort = mockSrv.address().port;
  const prevSources = process.env.COMEDY_SEARCH_SOURCES;
  process.env.COMEDY_SEARCH_SOURCES = `http://127.0.0.1:${mockPort}`;
  try {
    const ws = createWebSearch({ getSettings: () => ({ language: 'en' }) });
    const openRes = await ws.webSearch('widget alpha guide', { count: 3 });
    assert.ok(openRes.results.length > 0);
    assert.match(openRes.results[0].snippet, /SECRET_UNALLOWED_PAGE_CONTENT/);

    const restricted = await ws.webSearch('widget alpha guide', { count: 3, mayRead: () => false });
    assert.ok(!/SECRET_UNALLOWED_PAGE_CONTENT/.test(restricted.results[0]?.snippet || ''), 'allowlist-restricted search must not receive cached full-page content from unrestricted search');
  } finally {
    if (prevSources === undefined) delete process.env.COMEDY_SEARCH_SOURCES; else process.env.COMEDY_SEARCH_SOURCES = prevSources;
    await new Promise((r) => mockSrv.close(r));
  }
});

test('hearing: malformed sound URL returns 404 instead of URIError and concurrent identical puts do not race', async () => {
  const dir = path.join(tmp, 'hearing-data');
  const route = hearingRoutes(dir);
  let status = 0;
  const res = { writeHead(c) { status = c; }, end() {} };
  await route({ method: 'GET' }, res, new URL('http://127.0.0.1/api/sounds/%ZZ'));
  assert.equal(status, 404);

  const store = soundStore(dir);
  const buf = Buffer.alloc(65536, 42);
  const ids = await Promise.all(Array.from({ length: 12 }, () => store.put(buf, 'clip.wav')));
  assert.equal(new Set(ids).size, 1);
  assert.ok(store.file(ids[0]));
});

test('phonealerts: upgrade destroys socket on malformed req.url instead of throwing synchronously', () => {
  const alerts = createPhoneAlerts();
  let destroyed = false;
  const sock = Object.assign(new EventEmitter(), {
    destroy() { destroyed = true; },
    end() { destroyed = true; },
  });
  assert.doesNotThrow(() => alerts.upgrade({ url: 'http://[::1', headers: {} }, sock, Buffer.alloc(0), { find: () => null, waiting: () => [] }));
  assert.equal(destroyed, true);
});

test('oldcopies: concurrent keepOldCopy calls for the same basename do not collide with EEXIST', async () => {
  const root = path.join(tmp, 'oldcopies-root');
  const copies = await Promise.all(
    Array.from({ length: 8 }, (_, i) => keepOldCopy(path.join(tmp, `d${i}`, 'README.md'), Buffer.from(`v${i}`), { root })),
  );
  assert.equal(new Set(copies).size, 8);
  for (const c of copies) assert.ok(fs.existsSync(c));
});

test('modes: handles ~draft.md filename, empty workspace escape, and unified diff deletions in editPaths', () => {
  const ws = path.join(tmp, 'modes-ws');
  const fakeHome = path.join(tmp, 'modes-home');
  for (const base of [ws, fakeHome]) {
    const modeDir = path.join(base, '.comedy', 'modes');
    fs.mkdirSync(modeDir, { recursive: true });
    fs.writeFileSync(path.join(modeDir, 'docs-only.md'), '---\nname: docs-only\neditPaths: docs/**, "*.md"\n---\nDocs only.\n');
  }

  assert.equal(modeToolProblem('write_file', { path: '~draft.md' }, ws, 'docs-only', { home: fakeHome }), '', '~draft.md inside workspace should be allowed');
  assert.ok(modeToolProblem('write_file', { path: '../outside.md' }, '', 'docs-only', { home: fakeHome }), 'empty workspace must still block ../outside.md');

  const delAllowed = '--- a/docs/old.md\n+++ /dev/null\n@@ -1 +0,0 @@\n-bye\n';
  assert.equal(modeToolProblem('apply_patch', { patch: delAllowed }, ws, 'docs-only', { home: fakeHome }), '', 'deleting allowed docs/old.md via unified diff should work');

  const delBlocked = '--- a/src/app.js\n+++ /dev/null\n@@ -1 +0,0 @@\n-bye\n';
  assert.ok(modeToolProblem('apply_patch', { patch: delBlocked }, ws, 'docs-only', { home: fakeHome }), 'deleting non-allowed src/app.js via unified diff must be blocked');
});

test('pagefiles: serveStatic returns 400 on malformed percent-encoding instead of throwing URIError', async () => {
  const sent = [];
  const { serveStatic } = createPageFiles({ ROOT: tmp, send: (_res, code, body) => sent.push({ code, body }) });
  await serveStatic({ headers: {} }, {}, new URL('http://127.0.0.1/%ZZ'));
  assert.equal(sent[0]?.code, 400);
});

test('insights: chatInsights tolerates invalid timestamps without throwing RangeError', async () => {
  const { chatInsights } = createInsights({
    allSessions: async () => [{ id: 'c1', created: 'not-a-date', updated: Date.now(), messages: [{ role: 'user', content: 'hi', ts: 'bad-ts' }] }],
    effectivePricing: () => ({}),
  });
  const r = await chatInsights(30);
  assert.equal(r.userMessages, 1);
});

test('chatsecrets: putInEnvFile escapes multiline values without leaving raw newlines in .env', () => {
  const env1 = putInEnvFile('', 'MY_CERT', 'line1\nline2');
  assert.equal(env1.trim().split('\n').length, 1, `multiline secret must be on a single .env line: ${JSON.stringify(env1)}`);
  const env2 = putInEnvFile(env1, 'MY_CERT', 'replaced');
  assert.equal(env2.trim().split('\n').length, 1);
  assert.match(env2, /^MY_CERT=replaced/);
});

test('drafts: putDraft preserves saved chat metadata when d.chat is omitted', async () => {
  configureDrafts({ dataDir: path.join(tmp, 'drafts-data') });
  await putDraft('draft1', { text: 'first', chat: { workspace: tmp, mode: 'plan' } });
  await putDraft('draft1', { text: 'second', attachments: [], quotes: [], queued: [] });
  const got = await getDraft('draft1');
  assert.equal(got.text, 'second');
  assert.equal(got.chat?.workspace, tmp, 'saved chat workspace must be preserved when d.chat is omitted');
  assert.equal(got.chat?.mode, 'plan');
});

test('server: resolveIn keeps ~draft.md local, searchReads supports *.domain, /api/projects preserves ssh://, /api/worktree/finish blocks prefix escape', async () => {
  const dataDir = path.join(tmp, 'srv-data');
  fs.mkdirSync(dataDir, { recursive: true });
  fs.writeFileSync(path.join(dataDir, 'settings.json'), JSON.stringify({
    permissions: { internetAccess: 'allowlist', allowlistDomains: ['*.example.com', 'https://docs.test/guide'] },
    projects: [{ id: 'p_ssh', name: 'Remote', path: 'ssh://user@host/repo' }],
  }));
  const prev = {
    COMEDY_DATA: process.env.COMEDY_DATA,
    COMEDY_NO_LISTEN: process.env.COMEDY_NO_LISTEN,
    COMEDY_NO_OLLAMA_START: process.env.COMEDY_NO_OLLAMA_START,
    COMEDY_ENGINE_AUTO: process.env.COMEDY_ENGINE_AUTO,
    COMEDY_SEARCH_SOURCES: process.env.COMEDY_SEARCH_SOURCES,
    COMEDY_WAKE_TASK: process.env.COMEDY_WAKE_TASK,
  };
  process.env.COMEDY_DATA = dataDir;
  process.env.COMEDY_NO_LISTEN = '1';
  process.env.COMEDY_NO_OLLAMA_START = '1';
  process.env.COMEDY_ENGINE_AUTO = '0';
  process.env.COMEDY_SEARCH_SOURCES = 'off';
  process.env.COMEDY_WAKE_TASK = '0';
  try {
    const srv = await import('../../server.js');
    await srv.ready;
    assert.equal(srv.resolveIn(tmp, '~draft.md'), path.resolve(tmp, '~draft.md'), '~draft.md must not jump to homedir');
    const mayRead = srv.searchReads(tmp);
    assert.equal(mayRead('https://sub.example.com/a'), true, 'searchReads must match *.example.com');
    assert.equal(mayRead('https://docs.test/x'), true, 'searchReads must match https://docs.test/guide');

    const updated = await srv.callApi('PUT', '/api/projects/p_ssh', { name: 'Renamed', path: 'ssh://user@host/repo' });
    assert.equal(updated.path, 'ssh://user@host/repo', 'PUT /api/projects/:id must not mangle ssh:// URL with path.resolve');

    await assert.rejects(() => srv.callApi('GET', '/api/projects/%ZZ'), /bad project id|HTTP 400/i);

    const sibling = path.join(os.tmpdir(), 'comedy-worktrees-evil', 'x');
    await assert.rejects(() => srv.callApi('POST', '/api/worktree/finish', { root: sibling }), /not a helper worktree/i);
    const traversal = path.join(os.tmpdir(), 'comedy-worktrees', '..', 'outside');
    await assert.rejects(() => srv.callApi('POST', '/api/worktree/finish', { root: traversal }), /not a helper worktree/i);
  } finally {
    for (const [k, v] of Object.entries(prev)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  }
});
