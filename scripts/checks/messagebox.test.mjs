// 2026-12-10, the message box round: drafts kept on disk (lib/drafts.js, /api/drafts), quotes ("Ask about this",
// public/messagebox.js), the visible queue, ask_user with several questions (public/turnend.js askSpecs), looking back
// at a chat's pictures (public/lookback.js, wire.js oldPics) and the prompt rail's lit row (public/railspot.js).
// Every server here is a throwaway on its own data folder.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { configureDrafts, putDraft, listDrafts, getDraft, dropDraft, cleanDraft } from '../../lib/drafts.js';
import { cleanQuote, quoteLabel, quotesNote, queueRowsHtml, MAX_QUOTES } from '../../public/messagebox.js';
import { askSpecs, askAnswersText, ASK_USER_PARAMS, MAX_ASK_QUESTIONS } from '../../public/turnend.js';
import { chatPictures, findPicture, pictureListText, oldPictureNote, VIEW_IMAGE_TOOL } from '../../public/lookback.js';
import { numberImages } from '../../public/plugins/imagetags.js';
import { buildAttachmentParts } from '../../public/wire.js';
import { railSpot } from '../../public/railspot.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ch-msgbox-'));
test.after(() => { try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { /* still held */ } });

test('drafts: kept on disk per chat, attachments kept when a save leaves them out, empty ones removed', async () => {
  configureDrafts({ dataDir: path.join(tmp, 'lib') });
  const img = { id: 'a1', kind: 'image', name: 'cat.png', mime: 'image/png', data: 'iVBORw0K' };
  await putDraft('chat-1', { text: 'half a thought', attachments: [img, { id: 'a2', name: 'big.mp4', loading: true }], quotes: [{ text: 'the blue one', msg: 'm9', role: 'assistant' }], queued: ['and then this'], at: 5, chat: { workspace: 'C:\\Work', model: { provider: 'ollama', name: 'gemma4:e4b' }, mode: 'plan' } });
  let d = await getDraft('chat-1');
  assert.equal(d.text, 'half a thought');
  assert.deepEqual(d.attachments.map((a) => a.id), ['a1'], 'a file still being read is not kept');
  assert.equal(d.quotes[0].text, 'the blue one');
  assert.deepEqual(d.queued, ['and then this']);
  assert.equal(d.chat.mode, 'plan');
  // The text is saved far more often than files change: a save without attachments keeps the ones on disk.
  await putDraft('chat-1', { text: 'half a thought, more', at: 6 });
  d = await getDraft('chat-1');
  assert.equal(d.text, 'half a thought, more');
  assert.deepEqual(d.attachments.map((a) => a.id), ['a1']);
  assert.deepEqual(d.queued, ['and then this']);
  // Two saves at once: the later one wins (one after another per chat).
  await Promise.all([putDraft('chat-2', { text: 'one', attachments: [], quotes: [], queued: [] }), putDraft('chat-2', { text: 'two', attachments: [], quotes: [], queued: [] })]);
  assert.equal((await getDraft('chat-2')).text, 'two');
  assert.deepEqual((await listDrafts()).map((x) => x.id).sort(), ['chat-1', 'chat-2']);
  // Emptied: the file goes.
  assert.equal((await putDraft('chat-2', { text: '  ', attachments: [], quotes: [], queued: [] })).removed, true);
  await dropDraft('chat-1');
  assert.deepEqual(await listDrafts(), []);
  await assert.rejects(putDraft('../x', { text: 'no' }), /bad id/);
  assert.equal(cleanDraft({ text: 'x', quotes: [{ text: '' }, { text: 'q', role: 'nobody' }] }).quotes[0].role, 'assistant');
});

test('server: /api/drafts keeps the box through a restart, and goes with its chat', { timeout: 90000 }, async () => {
  const port = 8300 + Math.floor(Math.random() * 100);
  const data = path.join(tmp, `srv-${port}`);
  fs.mkdirSync(path.join(data, 'sessions'), { recursive: true });
  fs.writeFileSync(path.join(data, 'sessions', 'chat-cheese.json'), JSON.stringify({ id: 'chat-cheese', title: 'Cheese', updated: 1, messages: [{ role: 'user', content: 'hi' }] }));
  const start = () => {
    const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
      env: { ...process.env, COMEDY_OUTPUT_DIR: path.join(tmp, `out-${port}`), COMEDY_SCRATCH_DIR: path.join(tmp, `scratch-${port}`), COMEDY_PORT: String(port), COMEDY_DATA: data, COMEDY_NO_REVEAL: '1', COMEDY_LSP_AUTO: '0', COMEDY_CODETOOLS_AUTO: '0', COMEDY_NO_OLLAMA_START: '1',
        COMEDY_OBSIDIAN_DATA_BASE: path.join(tmp, 'obs'), COMEDY_POLICY_FILE: path.join(tmp, 'nopolicy.json'), COMEDY_MANAGED_DIR: path.join(tmp, 'nomanaged') },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const ready = new Promise((resolve, reject) => { const t = setTimeout(() => reject(new Error('server did not start')), 30000); child.stdout.on('data', (b) => { if (/127\.0\.0\.1/.test(String(b))) { clearTimeout(t); resolve(); } }); child.on('exit', () => reject(new Error('server exited'))); });
    return { child, ready };
  };
  const call = async (method, p, body) => {
    const r = await fetch(`http://127.0.0.1:${port}${p}`, { method, headers: { 'x-comedy': '1', 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: r.status, body: await r.json() };
  };
  let srv = start();
  try {
    await srv.ready;
    assert.deepEqual((await call('GET', '/api/drafts')).body, { drafts: [] });
    assert.equal((await call('PUT', '/api/drafts/chat-cheese', { text: 'unsent words', attachments: [{ id: 'x', kind: 'text', name: 'a.txt', text: 'abc' }], quotes: [], queued: ['later'] })).status, 200);
    assert.equal((await call('PUT', '/api/drafts/new-chat-7', { text: 'a new chat', attachments: [], quotes: [], queued: [], chat: { workspace: '', noFolder: true, mode: 'agent' } })).status, 200);
    assert.equal((await call('PUT', '/api/drafts/..%2Fevil', { text: 'x' })).status, 400);
    srv.child.kill();
    await new Promise((r) => srv.child.once('exit', r));
    // The app (and the computer) restarted: everything is still there.
    srv = start();
    await srv.ready;
    const got = (await call('GET', '/api/drafts')).body.drafts;
    const cheese = got.find((x) => x.id === 'chat-cheese');
    assert.equal(cheese.text, 'unsent words');
    assert.equal(cheese.attachments[0].text, 'abc');
    assert.deepEqual(cheese.queued, ['later']);
    assert.equal(got.find((x) => x.id === 'new-chat-7').chat.noFolder, true);
    // Deleting the chat deletes its draft.
    assert.equal((await call('DELETE', '/api/sessions/chat-cheese')).status, 200);
    assert.deepEqual((await call('GET', '/api/drafts')).body.drafts.map((x) => x.id), ['new-chat-7']);
    assert.equal((await call('DELETE', '/api/drafts/new-chat-7')).status, 200);
    assert.deepEqual((await call('GET', '/api/drafts')).body.drafts, []);
  } finally { srv.child.kill(); }
});

test('quotes: tidy text, one line to show, and the note the AI reads before the words', () => {
  assert.equal(cleanQuote('  Want to keep   the\r\n\r\n\r\n\nshitpost going?  '), 'Want to keep the\n\nshitpost going?');
  assert.equal(cleanQuote('x'.repeat(3000)).length, 2000);
  assert.equal(quoteLabel({ text: 'a\nb   c' }), 'a b c');
  assert.equal(quotesNote([]), '');
  const part = quotesNote([{ text: 'Want to keep the shit', role: 'assistant' }]);
  assert.match(part, /quoted this part of your earlier answer:\n> Want to keep the shit/);
  assert.match(part, /Their message below is about this part\.\]$/);
  const whole = quotesNote([{ text: 'Make the header blue and the footer red', role: 'user', whole: true }, { text: 'two', role: 'assistant' }]);
  assert.match(whole, /replying to their own earlier message that starts: "Make the header blue/);
  assert.match(whole, /about these parts/);
  assert.equal(MAX_QUOTES, 4);
});

test('the queue: one row per message, Send says what it does while the AI works', () => {
  const esc = (x) => String(x).replace(/</g, '&lt;');
  assert.equal(queueRowsHtml([]), '');
  const idle = queueRowsHtml(['first  one', '<b>two</b>'], { esc });
  assert.equal((idle.match(/class="q-row"/g) || []).length, 2);
  assert.match(idle, /data-q="1"/);
  assert.match(idle, /&lt;b>two/);
  assert.match(idle, /title="Send"/);
  assert.match(queueRowsHtml(['x'], { esc, running: true }), /Send now: the AI reads it at its next step/);
});

test('ask_user: several questions in one card, each with a header, answered in order', () => {
  assert.equal(ASK_USER_PARAMS.properties.questions.type, 'array');
  assert.equal(askSpecs({}).length, 0, 'nothing to ask');
  const one = askSpecs({ question: 'Which DB?', options: ['SQLite', 'Postgres'] });
  assert.equal(one.length, 1); assert.equal(one[0].header, '');
  const many = askSpecs({ questions: [
    { header: 'Database', question: 'Which database?', options: ['SQLite', 'Postgres'], recommended: 'SQLite' },
    { question: 'Add login now?', options: ['Yes', 'Later'] },
    { question: 'Which features?', options: ['Search', 'Tags', 'Export'], multi_select: true },
    { question: 'four' }, { question: 'five is too many' },
  ] });
  assert.equal(many.length, MAX_ASK_QUESTIONS);
  assert.equal(many[0].header, 'Database');
  assert.equal(many[1].header, 'Add login…', 'the question\'s first words');
  assert.ok(many[0].options[0].recommended);
  assert.ok(many[2].multi);
  assert.equal(askSpecs({ questions: JSON.stringify([{ question: 'A?' }, { question: 'B?' }]) }).length, 2, 'a list sent as a string');
  const text = askAnswersText(many.slice(0, 3), ['SQLite', '', 'Picked these: Search; Tags']);
  assert.match(text, /^1\. Which database\?\n {3}Answer: SQLite/);
  assert.match(text, /2\. Add login now\?\n {3}Answer: \(not answered\)/);
  assert.equal(askAnswersText(one, ['SQLite']), 'SQLite');
});

test('looking back: every picture of the chat, by number, name or "last", and the note for an older one', () => {
  const pic = (name, no) => ({ id: name, kind: 'image', name, mime: 'image/png', data: `data-${name}`, ...(no ? { no } : {}) });
  const messages = [
    { id: 'u1', role: 'user', content: 'look at this', attachments: [pic('cat.png', 1)] },
    { id: 'a1', role: 'assistant', content: '', toolCalls: [{ id: 't1', name: 'computer' }, { id: 't2', name: 'web_interact' }] },
    { id: 'r1', role: 'tool', toolCallId: 't1', toolName: 'computer', content: 'ok', media: [{ kind: 'image', path: 'C:\\data\\screenshots\\c\\Screenshot 2026-12-09 16.55.12.png', name: 'Screenshot 2026-12-09 16.55.12.png' }] },
    { id: 'r2', role: 'tool', toolCallId: 't2', content: 'ok', shot: 'data:image/jpeg;base64,QUJD' },
    { id: 'u2', role: 'user', content: 'and these', hidden: true, attachments: [pic('dog.jpg', 2), pic('bird.png', 3)] },
  ];
  const list = chatPictures(messages, numberImages(messages));
  assert.deepEqual(list.map((p) => p.ref), ['Image 1', 'Shot 1', 'Shot 2', 'Image 2', 'Image 3']);
  assert.equal(list[1].path.endsWith('16.55.12.png'), true);
  assert.equal(list[2].mime, 'image/jpeg'); assert.equal(list[2].data, 'QUJD'); assert.equal(list[2].tool, 'web_interact');
  assert.equal(findPicture(list, 'Image 3').name, 'bird.png', 'also from a folded message');
  assert.equal(findPicture(list, '2').name, 'dog.jpg');
  assert.equal(findPicture(list, 'shot 1').kind, 'tool');
  assert.equal(findPicture(list, 'cat').name, 'cat.png');
  assert.equal(findPicture(list, 'Screenshot 2026-12-09 16.55.12.png').ref, 'Shot 1');
  assert.equal(findPicture(list, 'last').ref, 'Image 3');
  assert.equal(findPicture(list, 'last screenshot').ref, 'Shot 2');
  assert.equal(findPicture(list, 'Image 9'), null);
  assert.match(pictureListText(list), /- Image 1: cat\.png, attached by the user with "look at this"/);
  assert.match(pictureListText([]), /no pictures/);
  assert.match(oldPictureNote(4, 'x.png'), new RegExp(`call ${VIEW_IMAGE_TOOL} with image "Image 4"`));
});

test('older pictures on request: an older message sends a note instead of the picture', () => {
  const a = { kind: 'image', name: 'cat.png', mime: 'image/png', data: 'AAAA' };
  const numbers = new Map([[a, 2]]);
  const model = { caps: ['vision', 'tools'] };
  const now = buildAttachmentParts([a], model, { numbers });
  assert.equal(now.parts.filter((p) => p.type === 'image_url').length, 1);
  const old = buildAttachmentParts([a], model, { numbers, oldPics: true });
  assert.equal(old.parts.length, 0);
  assert.match(old.textNotes[0], /Image 2 \(cat\.png\) was attached here\. It is not sent again/);
});

test('prompt rail: short messages at the end light in turn, the last one at the very end', () => {
  // A long first exchange, then two short ones that fit in the last screen (view 600, chat 2000 tall).
  const view = 600; const max = 1400;
  const tops = [16, 1500, 1700];
  assert.equal(railSpot(tops, { scrollTop: 0, view, max }), 0);
  assert.equal(railSpot(tops, { scrollTop: max, view, max }), 2, 'the very end: the last one');
  // Before, the middle one could never be lit; now it is, part way through the last stretch.
  const seen = new Set();
  for (let st = 0; st <= max; st += 10) seen.add(railSpot(tops, { scrollTop: st, view, max }));
  assert.deepEqual([...seen].sort(), [0, 1, 2]);
  // The case from the screenshot: two messages, the second with a short reply, the view at the end with the first at
  // its top. The end is the second, but a little above the end it is the first.
  assert.equal(railSpot([16, 520], { scrollTop: 0, view: 600, max: 10 }), 0);
  assert.equal(railSpot([16, 520], { scrollTop: 10, view: 600, max: 10 }), 1);
  // Everything fits: the last one.
  assert.equal(railSpot([16, 200, 300], { scrollTop: 0, view: 800, max: 0 }), 2);
  // Rows whose message isn't drawn are skipped.
  assert.equal(railSpot([null, 16, null], { scrollTop: 0, view: 800, max: 0 }), 1);
  assert.equal(railSpot([], { view: 800 }), 0);
});
