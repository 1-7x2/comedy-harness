// A long file attached to a message: a small model gave no answer at all, only "the prompt is longer than the context length", and what came after the
// first 120,000 letters was gone for every model (2026-12-30). Now it gets what fits, and looks up the rest (public/attachedtext.js).
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { asksAttached, attachedHint, attachedRoom, attachedTexts, fitText, laterPlaces, longTexts, readAttachment, READ_ATTACHMENT } from '../../public/attachedtext.js';
import { cutText } from '../../public/cuttext.js';
import { createSender, MARK } from '../../public/photosonce.js';
import { dropFalseCopies } from '../../public/report.js';
import { searchFirstQuery } from '../../public/turnloop.js';

const ROOT = path.join(import.meta.dirname, '..', '..'); const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'ch-long-'))); const closers = []; after(() => { for (const c of closers) c(); fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); });
const PAGES = Array.from({ length: 400 }, (_, i) => `--- Page ${i + 1} ---\n${Array.from({ length: 12 }, (_, k) => `Paragraph ${k} talks about ordinary office matters, chairs, lamps and the weather outside, number ${i * 12 + k}.`).join('\n')}${i === 199 ? '\nThe cafeteria closes at 15:40 on Fridays.' : ''}${i === 316 ? '\nEmployees may cancel their contract with a notice period of 47 days.' : ''}`).join('\n\n');
const file = (text = PAGES, name = 'handbook.pdf') => ({ kind: 'text', name, mime: 'text/plain', text }); const shown = (ask, limit = 24576, o = {}) => attachedTexts({ content: ask, attachments: [file()] }, limit, { canRead: true, ...o })[0][1];

test('what goes along fits the model, and has the places the question is about', () => {
  for (const limit of [8192, 24576, 131072]) assert.ok(shown('How long is the notice period?', limit).length <= attachedRoom(limit) + 400, String(limit)); assert.ok(attachedRoom(1e6) <= 120000); assert.equal(fitText('short', 4000), 'short');
  assert.match(shown('How long is the notice period?'), /notice period of 47 days/); assert.match(shown('How long is the notice period?'), /\[lines [\d-]+\]/); assert.match(shown('How long is the notice period?'), new RegExp(READ_ATTACHMENT)); assert.doesNotMatch(shown('How long is the notice period?', 24576, { canRead: false }), new RegExp(READ_ATTACHMENT));
  for (const ask of ['What is on page 200?', 'Was steht auf Seite 200?', 'apa isi halaman 200?', '¿Qué dice la página 200?', '200ページには何が書いてありますか', '第200页写了什么', '200쪽에 뭐라고 쓰여 있어?', 'что на странице 200?']) assert.match(shown(ask), /closes at 15:40/, ask);
  const two = attachedTexts({ content: 'compare', attachments: [file('tiny', 'a.txt'), file()] }, 8192); assert.equal(two[0][1], 'tiny', 'a short one stays whole beside a long one'); assert.ok(two[1][1].length > 5000);
});
test('the rest is read or searched, by line, by word, and in one long line', () => {
  const chat = [{ role: 'user', content: 'here', attachments: [file()] }]; const say = (a) => readAttachment(chat, a).output;
  assert.match(say({ query: 'notice period' }), /occurs 1 time, on line 4,439[\s\S]*47 days/); assert.match(say({ query: 'cafeteria Friday' }), /these places fit best[\s\S]*15:40/); assert.match(say({ query: 'unicorn' }), /nothing in it fits "unicorn"/); assert.match(say({ offset: 2800, limit: 2 }), /2800 {2}The cafeteria closes/); assert.match(say({ name: 'x.txt' }), /No attached file is called/); assert.match(say({ offset: 5601 }), /the end of the file/);
  const one = [{ role: 'user', content: '', attachments: [file(JSON.stringify(Array.from({ length: 9000 }, (_, i) => ({ id: i, v: i === 7777 ? 'needle' : 'hay' }))), 'a.json')] }]; assert.match(readAttachment(one, { query: 'needle' }).output, /at letter [\d,]+[\s\S]*"id":7777,"v":"needle"/); assert.match(readAttachment(one, { offset: 150000 }).output, /from letter 150,000/);
  assert.equal(readAttachment([], {}).ok, false); assert.match(attachedHint(chat, 'docs/Handbook.pdf'), /is attached to this chat/); assert.equal(attachedHint(chat, 'other.txt'), '');
});
test('a later question brings its places along; one about something else doesn’t, and the web isn’t asked first about a file', () => {
  const first = { role: 'user', content: 'here', attachments: [file()] }; const chat = [first, { role: 'assistant', content: 'ok' }]; assert.match(laterPlaces(chat, 24576, 'and the notice period?'), /47 days/); assert.equal(laterPlaces(chat, 24576, 'thanks, tell me a joke'), ''); assert.equal(laterPlaces([{ role: 'user', content: '', attachments: [file('short text about the notice period')] }], 24576, 'notice period?'), '', 'a short one is there already');
  assert.equal(longTexts(chat, 24576).length, 1); assert.equal(longTexts([{ role: 'user', attachments: [file('short')] }], 24576).length, 0); assert.equal(longTexts([{ role: 'user', hidden: true, attachments: [file('short')] }], 24576).length, 1, 'one that a summary took the place of');
  assert.ok(asksAttached(chat, first, 'who signed it?')); assert.ok(!asksAttached(chat, { role: 'user' }, 'who made minecraft?')); const q = { typed: 'Who made Minecraft?', raw: 'Who made Minecraft?', local: true }; assert.ok(searchFirstQuery(q)); assert.equal(searchFirstQuery({ ...q, attached: true }), '');
});
test('the chat keeps all of a long file, and the page sends it to the server once', async () => {
  assert.equal(cutText(PAGES).text.length, PAGES.length); assert.ok(PAGES.length > 120000); const s = createSender(); const chat = { messages: [{ role: 'user', attachments: [file()] }] }; const sent = []; const go = async (body) => { sent.push(body); return { ok: true, status: 200, headers: new Map() }; };
  await s.send(go, chat); await s.send(go, chat); assert.ok(sent[0].length > PAGES.length); assert.ok(sent[1].length < 2000, `${sent[1].length} letters the second time`); assert.ok(JSON.parse(sent[1]).messages[0].attachments[0].text.startsWith(MARK)); assert.ok(JSON.stringify({ text: 'x'.repeat(200000) }).length < s.pack({ text: 'the answer being written '.repeat(8000) }).body.length + 1e6, 'another long text still travels along');
});
test('“A copy of the old file is at …” only when a tool kept one', () => {
  assert.equal(dropFalseCopies('At 15:40.\n\nA copy of the old file is at C:\\x\\bench.', [], 'when?'), 'At 15:40.'); const real = 'Done.\n\nA copy of the old file is at C:/a.txt in case you want anything back.'; assert.equal(dropFalseCopies(real, [{ output: real }], 'x'), real); assert.equal(dropFalseCopies('A copy of the old file is at C:/a', [], 'where is the backup?'), 'A copy of the old file is at C:/a');
});

test('the terminal: the request fits, and the model’s own look finds what wasn’t shown', { timeout: 90000 }, async () => {
  const seen = []; const M = { name: 'small:4b', model: 'small:4b', size: 1e9, details: { parameter_size: '4B', family: 'fake', context_length: 16384 }, capabilities: ['completion', 'tools'] };
  const o = http.createServer(async (q, r) => { let b = ''; for await (const c of q) b += c; const json = (x) => { r.writeHead(200, { 'content-type': 'application/json' }); r.end(JSON.stringify(x)); }; if (q.url === '/api/tags') return json({ models: [M] }); if (q.url === '/api/show') return json({ ...M, model_info: { 'fake.context_length': 16384 } }); if (q.url !== '/api/chat') return json({ version: '0.9.0', models: [] }); const j = JSON.parse(b || '{}'); if (!j.messages) return json({ done: true }); seen.push(j); const done = j.messages.some((m) => m.role === 'tool'); r.writeHead(200, { 'content-type': 'application/x-ndjson' }); r.end(`${JSON.stringify({ message: done ? { role: 'assistant', content: 'In 47 days.' } : { role: 'assistant', content: '', tool_calls: [{ function: { name: READ_ATTACHMENT, arguments: { query: 'notice period' } } }] } })}\n${JSON.stringify({ done: true, message: { role: 'assistant', content: '' } })}\n`); });
  await new Promise((ok) => { o.listen(0, '127.0.0.1', ok); }); closers.push(() => { o.closeAllConnections(); o.close(); }); const data = path.join(tmp, 'd'); fs.mkdirSync(data); fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ ollamaUrl: `http://127.0.0.1:${o.address().port}`, updateCheck: false, modelsCatalogSync: false, localEngineScan: false, autoTitle: false, autoMemory: false })); fs.writeFileSync(path.join(tmp, 'handbook.txt'), PAGES);
  const env = { ...process.env, NO_COLOR: '1', COMEDY_DATA: data, COMEDY_OUTPUT_DIR: path.join(tmp, 'out'), COMEDY_OBSIDIAN_DATA_BASE: path.join(tmp, 'obs'), COMEDY_CODETOOLS_AUTO: '0', COMEDY_LSP_AUTO: '0', COMEDY_ENGINE_AUTO: '0', COMEDY_BRIDGE_AUTO: '0', COMEDY_IDE_AUTO: '0', COMEDY_NO_REVEAL: '1', COMEDY_SEARCH_SOURCES: 'off' };
  const p = spawn(process.execPath, [path.join(ROOT, 'cli.js'), 'run', 'what does this handbook say about leaving?', '--attach', path.join(tmp, 'handbook.txt'), '--mode', 'chat', '--model', 'ollama:small:4b', '--dir', tmp, '--no-save'], { env, cwd: tmp, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }); let out = ''; p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { out += d; }); await new Promise((ok) => { p.on('close', ok); });
  assert.match(out, /In 47 days\./, out.slice(-900)); assert.ok(JSON.stringify(seen[0]).length < 16384 * 3.4, `${JSON.stringify(seen[0]).length} letters`); assert.ok(seen[0].tools.some((t) => t.function.name === READ_ATTACHMENT)); assert.match(String(seen[1].messages.find((m) => m.role === 'tool').content), /47 days/); assert.doesNotMatch(String(seen[0].messages.at(-1).content), /Web search results/);
});

// "A copy of this answer is saved to your notes if needed!" (qwen3.5:4b, 2027-01-02): no tool had run.
test('a question about an attached sound or picture is not for the web', () => {
  for (const kind of ['sound', 'image', 'video', 'text']) assert.equal(asksAttached([], { role: 'user', attachments: [{ kind, name: 'x', text: 'y' }] }, 'What is this? Listen to the middle.'), true, kind);
  assert.equal(asksAttached([], { role: 'user', attachments: [{ kind: 'image', name: 'x' }] }, 'search the web for this building'), false); assert.equal(asksAttached([], { role: 'user' }, 'who made minecraft?'), false);
});
test('a search for nothing but a quotation mark ends, and shows the beginning', () => {
  const m = [{ role: 'user', content: 'x', attachments: [{ kind: 'text', name: 'a.txt', text: 'one "two"\nthree\nfour\nfive\nsix' }] }]; for (const query of ['"', '""', '“”', '  ']) assert.match(readAttachment(m, { query }).output, /from line 1:\n\s+1 {2}one "two"/, query); assert.match(readAttachment(m, { query: '"two"' }).output, /"two" occurs 1 time/);
});
test('a copy of the answer that nobody saved is not claimed', () => {
  assert.equal(dropFalseCopies('Use ">".\n\nA copy of this answer is saved to your notes if needed!', [], 'how do i quote?'), 'Use ">".'); assert.equal(dropFalseCopies('Use ">".\n\n*I\'ve saved a copy of this answer in your notes.*', [], 'how do i quote?'), 'Use ">".');
  const t = 'Done.\n\nA copy of this answer is saved in notes.md.'; assert.equal(dropFalseCopies(t, [{ name: 'write_file', output: 'ok' }], 'x'), t); assert.equal(dropFalseCopies(t, [], 'save this answer'), t, 'asked for'); for (const same of ['A copy of this book costs 5 euros.', 'A copy of the message is stored on the server, in your Sent folder.', 'Export:\n\nA copy of this chat can be sent to another PC.']) assert.equal(dropFalseCopies(same, [], 'x'), same);
});
