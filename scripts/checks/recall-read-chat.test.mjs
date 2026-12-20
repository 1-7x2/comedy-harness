// Checks for reading an earlier chat, not only a scrap of it (roadmap 95): search_chats names each hit's chat id and
// message number (public/textrules.js recallChats), read_chat opens the chat around that message and pages through it
// (readChatWindow / formatChatWindow), the /api/chat-read route, and one real `cli.js run` where a stand-in Ollama
// calls search_chats then read_chat. Every server here is a throwaway on its own data folder.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { recallChats, chatReadList, readChatWindow, formatChatWindow } from '../../public/textrules.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ch-readchat-'));
test.after(() => { try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { /* a server just stopped may still hold a file (Windows) */ } });

const chat = (id, messages, more = {}) => ({ id, title: `Chat ${id}`, updated: 1000, workspace: '', messages, ...more });
const u = (content, more = {}) => ({ role: 'user', content, ...more });
const a = (content, more = {}) => ({ role: 'assistant', content, ...more });

test('search_chats hits carry the chat id and the message number, numbered as read_chat shows them', () => {
  const s = chat('c1', [u('hello'), { role: 'tool', content: 'a tool result' }, u('the cheese website needs warm colors'), a('warm colors it is'), { role: 'event', content: 'x' }, u('and the menu?')]);
  const found = recallChats([s], 'cheese website colors');
  assert.equal(found.length, 1);
  assert.equal(found[0].id, 'c1');
  assert.equal(found[0].at, 2, 'the tool message between them is not numbered');
  assert.equal(found[0].role, 'user');
  // The same numbering read_chat uses.
  assert.deepEqual(chatReadList(s).map((m) => m.content), ['hello', 'the cheese website needs warm colors', 'warm colors it is', 'and the menu?']);
  // A summary hit has no message number (it is not one of the messages).
  const summed = chat('c2', [u('hi')], { summary: 'We picked warm colors for the cheese website.' });
  const hit = recallChats([summed], 'cheese website colors');
  assert.equal(hit[0].role, 'summary');
  assert.equal(hit[0].at, undefined);
  // The latest-chats list names its first message too.
  const latest = recallChats([chat('c3', [u('first question'), a('an answer')])], "what's my previous conversation?");
  assert.equal(latest[0].at, 1);
});

test('a tree chat is searched and read on its active branch', () => {
  const s = {
    id: 'tree', title: 'Tree', updated: 5, workspace: '', activeLeaf: 'm4',
    messages: [
      { id: 'm1', parentId: null, role: 'user', content: 'start the cheese plan' },
      { id: 'm2', parentId: 'm1', role: 'assistant', content: 'the abandoned branch answer' },
      { id: 'm3', parentId: 'm1', role: 'user', content: 'the cheese website needs warm colors' },
      { id: 'm4', parentId: 'm3', role: 'assistant', content: 'warm colors on the active branch' },
    ],
  };
  const found = recallChats([s], 'cheese website colors');
  assert.equal(found[0].at, 2);
  const w = readChatWindow(s, { at: 2, before: 1, after: 1 });
  assert.deepEqual(w.messages.map((m) => m.n), [1, 2, 3]);
  assert.equal(w.total, 3);
});

test('read_chat: the window around a hit, paging, totals, long messages cut with a note, tool calls shortened', () => {
  const msgs = [];
  for (let i = 1; i <= 30; i++) msgs.push(i % 2 ? u(`question ${i}`) : a(`answer ${i}`));
  const s = chat('big', msgs, { title: 'Big chat', workspace: 'C:\\Work\\Cheese' });
  const w = readChatWindow(s, { at: 10, before: 2, after: 3 });
  assert.deepEqual(w.messages.map((m) => m.n), [8, 9, 10, 11, 12, 13]);
  assert.equal(w.total, 30);
  assert.equal(w.moreBefore, 7);
  assert.equal(w.moreAfter, 17);
  const text = formatChatWindow(s, { at: 10, before: 2, after: 3 });
  assert.match(text, /Chat "Big chat" \(id big, folder C:\\Work\\Cheese/);
  assert.match(text, /Messages 8-13 of 30 \(7 more before\) \(17 more after\)\./);
  assert.match(text, /\[10\] assistant: answer 10/);
  assert.match(text, /offset 14 for the next page/);
  // Paging without at.
  const page = formatChatWindow(s, { offset: 21, limit: 5 });
  assert.match(page, /Messages 21-25 of 30/);
  assert.match(page, /\[21\] user: question 21/);
  assert.match(page, /20 more before/);
  // The last page: nothing after, no next-page hint.
  const last = readChatWindow(s, { offset: 28, limit: 50 });
  assert.equal(last.end, 30);
  assert.equal(last.moreAfter, 0);
  // A long message is cut with a clear note.
  const long = chat('long', [u('x'.repeat(2000))]);
  const cut = formatChatWindow(long, {});
  assert.match(cut, /\[cut: 800 more characters in this message\]/);
  // Tool calls are shortened, the assistant turn that only called tools still shows.
  const called = chat('calls', [u('read it'), { role: 'assistant', content: '', toolCalls: [{ name: 'read_file', args: { path: `${'deep/'.repeat(40)}a.js` } }] }, a('done')]);
  const shown = formatChatWindow(called, {});
  assert.match(shown, /\[2\] assistant:.*\[called: read_file\(/);
  assert.ok(shown.includes('…') && !shown.includes('a.js"}'), 'the long args are cut short');
  // The compaction summary comes with it.
  const compacted = chat('comp', [u('now')], { summary: 'The early part was about cheese.' });
  assert.match(formatChatWindow(compacted, {}), /Its earlier compacted part, summarized: The early part was about cheese\./);
  // An empty chat.
  assert.match(formatChatWindow(chat('empty', []), {}), /It has no messages yet\./);
  // at beyond the end is clamped, not an error.
  assert.equal(readChatWindow(s, { at: 999 }).end, 30);
});

test('server: /api/chat-read reads the chat around the hit; bad ids and other chats are refused', { timeout: 90000 }, async () => {
  const port = 8200 + Math.floor(Math.random() * 100);
  const data = path.join(tmp, `srv-${port}`);
  fs.mkdirSync(path.join(data, 'sessions'), { recursive: true });
  const put = (s) => fs.writeFileSync(path.join(data, 'sessions', `${s.id}.json`), JSON.stringify(s));
  put(chat('chatread1', [u('plan the zanzibar marmalade tasting'), a('Sure, here is the plan.'), u('what about the jars?'), a('Use 250 ml jars.')], { title: 'Zanzibar' }));
  put(chat('sub1', [u('helper words about zanzibar')], { subagent: true }));
  const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
    env: { ...process.env, COMEDY_PORT: String(port), COMEDY_DATA: data, COMEDY_NO_REVEAL: '1', COMEDY_LSP_AUTO: '0', COMEDY_CODETOOLS_AUTO: '0', COMEDY_NO_OLLAMA_START: '1',
      COMEDY_OBSIDIAN_DATA_BASE: path.join(tmp, 'obs'), COMEDY_POLICY_FILE: path.join(tmp, 'nopolicy.json'), COMEDY_MANAGED_DIR: path.join(tmp, 'nomanaged') },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const ready = new Promise((resolve, reject) => { const t = setTimeout(() => reject(new Error('server did not start')), 30000); child.stdout.on('data', (d) => { if (/127\.0\.0\.1/.test(String(d))) { clearTimeout(t); resolve(); } }); child.on('exit', () => reject(new Error('server exited'))); });
  const call = async (p) => { const r = await fetch(`http://127.0.0.1:${port}${p}`, { headers: { 'x-comedy': '1' } }); return { status: r.status, body: await r.json() }; };
  try {
    await ready;
    const ok = await call('/api/chat-read?id=chatread1&at=2&before=1&after=1');
    assert.equal(ok.status, 200);
    assert.match(ok.body.output, /Messages 1-3 of 4/);
    assert.match(ok.body.output, /\[2\] assistant: Sure, here is the plan\./);
    const page = await call('/api/chat-read?id=chatread1&offset=3&limit=2');
    assert.match(page.body.output, /Messages 3-4 of 4/);
    assert.equal((await call('/api/chat-read?id=..%2Fx')).status, 400);
    assert.equal((await call('/api/chat-read?id=nosuchchat')).status, 404);
    assert.equal((await call('/api/chat-read?id=sub1')).status, 404, 'a helper chat is not the user\'s own');
    // search_chats through the index names the hit's message number too.
    const rec = await fetch(`http://127.0.0.1:${port}/api/recall`, { method: 'POST', headers: { 'x-comedy': '1', 'content-type': 'application/json' }, body: JSON.stringify({ query: 'zanzibar marmalade tasting' }) });
    const results = (await rec.json()).results;
    assert.equal(results[0].id, 'chatread1');
    assert.equal(results[0].at, 1);
  } finally { child.kill(); }
});

test('the real thing: `cli.js run` with a stand-in Ollama searches, then reads around the hit', { timeout: 120000 }, async () => {
  const data = path.join(tmp, 'clidata'); const ws = path.join(tmp, 'cliws');
  fs.mkdirSync(path.join(data, 'sessions'), { recursive: true }); fs.mkdirSync(ws, { recursive: true });
  fs.writeFileSync(path.join(data, 'sessions', 'chatread1.json'), JSON.stringify(chat('chatread1', [u('plan the zanzibar marmalade tasting'), a('Sure, here is the plan.'), u('what about the jars?'), a('Use 250 ml jars.')], { title: 'Zanzibar', updated: Date.now() })));
  const steps = [
    { name: 'search_chats', arguments: { query: 'zanzibar marmalade' } },
    { name: 'read_chat', arguments: { chat: 'chatread1', at: 2, before: 1, after: 1 } },
  ];
  const said = [];
  const ollama = http.createServer(async (req, res) => {
    let b = ''; for await (const c of req) b += c; const j = b ? JSON.parse(b) : {};
    const send = (o) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (req.url === '/api/tags') return send({ models: [{ name: 'fake:1b', model: 'fake:1b' }] });
    if (req.url === '/api/show') return send({ capabilities: ['completion', 'tools'], model_info: { 'general.context_length': 32768 } });
    if (req.url !== '/api/chat') return send({});
    said.push(j);
    const results = (j.messages || []).filter((m) => m.role === 'tool');
    const step = j.tools?.length ? steps[results.length] : null;
    res.writeHead(200, { 'content-type': 'application/x-ndjson' });
    return res.end(`${JSON.stringify({ message: { role: 'assistant', content: step ? '' : 'Done reading.', ...(step ? { tool_calls: [{ function: step }] } : {}) }, done: false })}\n${JSON.stringify({ message: { role: 'assistant', content: '' }, done: true })}\n`);
  });
  await new Promise((r) => ollama.listen(0, '127.0.0.1', r));
  fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ ollamaUrl: `http://127.0.0.1:${ollama.address().port}`, updateCheck: false, modelsCatalogSync: false, autoTitle: false }));
  const env = { ...process.env, COMEDY_DATA: data, HOME: tmp, USERPROFILE: tmp, COMEDY_ENGINE_AUTO: '0', COMEDY_CODETOOLS_AUTO: '0', COMEDY_LSP_AUTO: '0', COMEDY_IDE_AUTO: '0', COMEDY_WAKE_TASK: '0', COMEDY_NO_OLLAMA_START: '1', COMEDY_ENGINE_APPS: '0', COMEDY_NO_REVEAL: '1', COMEDY_CODEGRAPH_BIN: '', COMEDY_OBSIDIAN_DATA_BASE: path.join(tmp, 'obs'), COMEDY_POLICY_FILE: path.join(tmp, 'nopolicy.json'), COMEDY_MANAGED_DIR: path.join(tmp, 'nomanaged') };
  const child = spawn(process.execPath, [path.join(ROOT, 'cli.js'), 'run', 'Find the zanzibar chat with search_chats, then read around the hit with read_chat.', '--model', 'ollama:fake:1b', '--perm', 'reads'], { cwd: ws, env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  let log = ''; child.stdout.on('data', (d) => { log += d; }); child.stderr.on('data', (d) => { log += d; });
  try {
    await new Promise((r) => { const t = setTimeout(() => { child.kill(); r(); }, 100000); child.on('exit', () => { clearTimeout(t); r(); }); });
    const toolTexts = said.flatMap((j) => (j.messages || []).filter((m) => m.role === 'tool').map((m) => String(m.content)));
    const search = toolTexts.find((t) => t.includes('Chat "Zanzibar"'));
    assert.ok(search, `search_chats result came back\n${log.slice(-1500)}`);
    assert.match(search, /id chatread1/);
    assert.match(search, /message 1/);
    const read = toolTexts.find((t) => t.includes('Messages 1-3 of 4'));
    assert.ok(read, `read_chat result came back\n${log.slice(-1500)}`);
    assert.match(read, /\[2\] assistant: Sure, here is the plan\./);
    assert.match(log, /Done reading\./);
  } finally { child.kill(); ollama.close(); }
});
