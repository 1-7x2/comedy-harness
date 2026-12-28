// Export All and Import All between Comedy Harness and Comedy Chat, in all four directions: what a chat shows is there on the
// other side, too. A phone takes only the files its chats show (it has no folder to look into), and a chat whose file had to be
// put beside another one shows its own, not the one that was there. Run: node --test scripts/checks/export-all-both-ways.test.mjs
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'ch-ways-')));
after(() => { try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch { /* a moment longer */ } });
const { createEverything } = await import('../../lib/everything.js'); const { createZipWriter } = await import('../../lib/ziparchive.js');

// A PC or a phone: folders of its own, and a server that only does Export All and Import All
let count = 0;
function make(kind) {
  const dir = path.join(tmp, `${kind}${++count}`); const phone = kind === 'phone'; const home = path.join(dir, 'home'); const dataDir = phone ? path.join(home, 'data') : path.join(dir, 'data'); const files = phone ? path.join(home, 'files') : path.join(home, 'Documents', 'Comedy Harness');
  fs.mkdirSync(path.join(dataDir, 'sessions'), { recursive: true }); fs.mkdirSync(files, { recursive: true }); let settings = {}; const chats = new Map(); const known = [];
  const e = createEverything({ dataDir, version: '1.0.0', home, filesRoot: () => files, getSettings: () => settings, defaults: {}, replaceSettings: async (s) => { settings = s; }, saveSettings: async () => {}, registerMedia: (f) => known.push(f), mediaKnown: () => known,
    chats: { allSessions: async () => [...chats.values()], importBundle: async (l) => { for (const s of l) chats.set(s.id, s); return { added: l.length, updated: 0, skipped: 0, invalid: 0 }; } }, memory: { exportFile: () => ({ savedInfo: [], memories: [] }), mergeLists: async () => ({}) }, project: { importNotes: async () => ({}) }, plugins: { list: () => [], marketplaces: () => [], addMarket: () => {} } });
  const as = async (f) => { const was = process.env.COMEDY_PHONE; if (phone) process.env.COMEDY_PHONE = '1'; else delete process.env.COMEDY_PHONE; try { return await f(); } finally { if (was === undefined) delete process.env.COMEDY_PHONE; else process.env.COMEDY_PHONE = was; } };
  const put = (rel, text) => { const f = path.join(files, ...rel.split('/')); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); return f; };
  return { e, files, chats, known, put, at: (rel) => path.join(files, ...rel.split('/')), has: (rel) => fs.existsSync(path.join(files, ...rel.split('/'))),
    chat: (id, ...parts) => fs.writeFileSync(path.join(dataDir, 'sessions', `${id}.json`), JSON.stringify({ id, title: id, updated: 1, messages: parts })), media: (l) => fs.writeFileSync(path.join(dataDir, 'media-files.json'), JSON.stringify(l)),
    save: () => as(async () => { const { url, job } = await e.prepare({}); const zip = path.join(dir, `${Date.now()}-${++count}.zip`); const out = fs.createWriteStream(zip); out.writeHead = () => out; assert.ok(await e.send(url.split('/').pop(), out)); assert.equal(e.status(job).state, 'done'); return zip; }),
    look: (zip) => as(async () => { const { id } = await e.receive({ size: fs.statSync(zip).size }); await e.piece(id, 0, fs.createReadStream(zip)); return e.inspect(id); }),
    take: (id) => as(async () => { const run = await e.start({ id, parts: ['settings', 'memory', 'chats', 'files'] }); for (let i = 0; i < 400; i++) { const j = e.status(run.job); if (j.state !== 'running') { assert.equal(j.state, 'done', j.error); assert.deepEqual(j.result.problems, []); return j.result; } await new Promise((r) => { setTimeout(r, 25); }); } throw new Error('still running'); }) };
}
// An export of a real phone: its paths are Android's, whatever system this runs on
const APP = '/data/user/0/comedy.harness.chat/files'; const REAL = { at: (rel) => `${APP}/files/${rel}` };
async function fromPhone(files, chat, media = []) {
  const zip = path.join(tmp, `android${++count}.zip`); const z = createZipWriter(fs.createWriteStream(zip)); for (const [rel, text] of Object.entries(files)) await z.add({ name: `files/${rel}`, data: text });
  await z.add({ name: 'chats/sessions/one.json', data: JSON.stringify({ id: 'one', title: 'one', updated: 1, messages: chat }) }); await z.add({ name: 'chats/media-files.json', data: JSON.stringify(media) });
  await z.add({ name: 'comedy-harness.json', data: JSON.stringify({ format: 'comedy-harness-everything', version: 1, app: 'Comedy Chat 1.0.0', exportedAt: new Date().toISOString(), from: { platform: 'android', home: APP, files: `${APP}/files`, data: `${APP}/data` }, parts: ['chats', 'files'] }) }); await z.end(); return zip;
}
// A chat that shows files in every way there is: the path as it is, in what a tool was given (JSON inside JSON), and in a sentence
const showing = (from, a, b, c) => [{ id: 'q', role: 'user', content: 'Please' }, { id: 't', role: 'assistant', content: '', toolCalls: [{ id: '1', name: 'create_image', args: JSON.stringify({ path: from.at(a) }), media: [{ path: from.at(a), name: path.basename(a) }] }] }, { id: 'r', role: 'tool', content: `Word document saved: ${from.at(b)} (12 KB). Tell them.` }, { id: 's', role: 'assistant', content: `It is in \`${from.at(c)}\`, as you asked.` }];

test('from a PC to a phone: the files its chats show come along, and the others stay on the PC', async () => {
  const pc = make('pc'); const phone = make('phone'); pc.put('Images/Räder am Fluss.png', 'river'); pc.put('Documents/Risotto (v2).docx', 'rice'); pc.put('notes.txt', 'n'); pc.put('Videos/holiday.mp4', 'x'.repeat(5000)); pc.put('shop/index.html', '<p>'); pc.put('Images/Räder.png', 'only its name begins the same way');
  pc.chat('one', ...showing(pc, 'Images/Räder am Fluss.png', 'Documents/Risotto (v2).docx', 'notes.txt')); pc.media([pc.at('Images/Räder am Fluss.png'), pc.at('Videos/holiday.mp4')]);
  const info = await phone.look(await pc.save()); assert.deepEqual(info.parts.files, { count: 3, bytes: 5 + 4 + 1 }, 'what the window says'); const r = await phone.take(info.id); assert.equal(r.files.added, 3);
  assert.deepEqual(['Images/Räder am Fluss.png', 'Documents/Risotto (v2).docx', 'notes.txt', 'Videos/holiday.mp4', 'shop/index.html', 'Images/Räder.png'].map((f) => phone.has(f)), [true, true, true, false, false, false]);
  const text = JSON.stringify(phone.chats.get('one')); assert.equal(phone.chats.get('one').messages[1].toolCalls[0].media[0].path, phone.at('Images/Räder am Fluss.png')); assert.ok(!text.includes(JSON.stringify(pc.files).slice(1, -1)), 'no path of the PC is left'); assert.ok(phone.known.includes(phone.at('Images/Räder am Fluss.png')), 'its card may show it');
});

test('a phone says nothing about files when no chat shows one, and a PC still takes all of them', async () => {
  const pc = make('pc'); const phone = make('phone'); const other = make('pc'); pc.put('shop/index.html', '<p>'); pc.put('a.txt', 'a'); pc.chat('one', { id: 'q', role: 'user', content: 'Hello' }); const zip = await pc.save();
  assert.equal((await phone.look(zip)).parts.files, undefined); const info = await other.look(zip); assert.equal(info.parts.files.count, 2); await other.take(info.id); assert.ok(other.has('shop/index.html') && other.has('a.txt'));
});

test('from a phone to a PC, and to another phone: everything the AI made there', async () => {
  const phone = make('phone'); phone.put('Images/sale.png', 'sale'); phone.put('Sounds/old.wav', 'its chat is gone'); phone.chat('one', { id: 'q', role: 'user', content: 'Hello' }); const own = await make('pc').look(await phone.save()); assert.equal(own.platform, 'android'); assert.equal(own.parts.files.count, 2, 'its own export has all of them');
  const zip = await fromPhone({ 'Images/sale.png': 'sale', 'Documents/Risotto.docx': 'rice', 'Sounds/old.wav': 'its chat is gone' }, showing(REAL, 'Images/sale.png', 'Documents/Risotto.docx', 'Images/sale.png'), [REAL.at('Images/sale.png')]);
  for (const kind of ['pc', 'phone']) { const to = make(kind); const info = await to.look(zip); assert.equal(info.platform, 'android'); assert.equal(info.parts.files.count, 3, kind); await to.take(info.id); assert.ok(['Images/sale.png', 'Documents/Risotto.docx', 'Sounds/old.wav'].every((f) => to.has(f)), kind); const m = to.chats.get('one').messages; assert.equal(m[1].toolCalls[0].media[0].path, to.at('Images/sale.png'), kind); assert.equal(m[2].content, `Word document saved: ${to.at('Documents/Risotto.docx')} (12 KB). Tell them.`, kind); assert.ok(to.known.includes(to.at('Images/sale.png')), kind); }
});

test('a file with the same name is put beside the one here, and the chat shows its own', async () => {
  for (const [a, b] of [['pc', 'pc'], ['phone', 'pc'], ['pc', 'phone']]) {
    const to = make(b); to.put('Images/sale.png', 'mine'); const shows = (x) => showing(x, 'Images/sale.png', 'Images/sale.png', 'Images/sale.png.txt'); const theirs = { 'Images/sale.png': 'theirs', 'Images/sale.png.txt': 'about it' }; let zip;
    if (a === 'phone') zip = await fromPhone(theirs, shows(REAL), [REAL.at('Images/sale.png')]); else { const from = make('pc'); for (const [f, x] of Object.entries(theirs)) from.put(f, x); from.chat('one', ...shows(from)); from.media([from.at('Images/sale.png')]); zip = await from.save(); }
    for (const again of [false, true]) { // (the second time it is there already, under its new name)
      const info = await to.look(zip); const r = await to.take(info.id); assert.equal(r.files[again ? 'same' : 'beside'], again ? 2 : 1); assert.equal(fs.readFileSync(to.at('Images/sale.png'), 'utf8'), 'mine'); const m = to.chats.get('one').messages; const here = to.at('Images/sale (imported).png');
      assert.equal(fs.readFileSync(m[1].toolCalls[0].media[0].path, 'utf8'), 'theirs', `${a} to ${b}`); assert.equal(m[1].toolCalls[0].media[0].path, here); assert.equal(JSON.parse(m[1].toolCalls[0].args).path, here); assert.equal(m[2].content, `Word document saved: ${here} (12 KB). Tell them.`); assert.equal(m[3].content, `It is in \`${to.at('Images/sale.png.txt')}\`, as you asked.`, 'another file whose name begins the same way'); assert.ok(to.known.includes(here));
    }
  }
});
